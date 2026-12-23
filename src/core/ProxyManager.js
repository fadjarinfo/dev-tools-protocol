// src/core/ProxyManager.js

export class ProxyManager {
  constructor(proxies = [], options = {}) {
    this.proxies = proxies;
    this.options = {
      rotationStrategy: 'round-robin', // 'round-robin' | 'random' | 'sticky'
      maxFailuresBeforeRemoval: 3,
      cooldownMs: 60000, // 1 menit cooldown setelah gagal
      ...options
    };

    this.index = 0;
    this.failureCounts = new Map(); // proxy -> count
    this.cooldownUntil = new Map(); // proxy -> timestamp
  }

  /**
   * Ambil proxy berikutnya berdasarkan strategi rotasi
   * @returns {string|null} Proxy URL atau null jika tidak ada proxy
   */
  getNextProxy() {
    if (this.proxies.length === 0) return null;

    const available = this._getAvailableProxies();
    if (available.length === 0) {
      // Semua proxy dalam cooldown — tunggu yang paling cepat tersedia
      const soonest = this._getSoonestAvailable();
      if (soonest) {
        console.log(`   ⏳ All proxies in cooldown. Waiting ${soonest.waitMs}ms...`);
        return soonest.proxy; // Caller harus handle wait
      }
      throw new Error('All proxies exhausted and in cooldown');
    }

    switch (this.options.rotationStrategy) {
      case 'random':
        return available[Math.floor(Math.random() * available.length)];
      case 'sticky':
        // Sticky: gunakan proxy yang sama sampai gagal
        return available[0];
      case 'round-robin':
      default: {
        const proxy = available[this.index % available.length];
        this.index++;
        return proxy;
      }
    }
  }

  /**
   * Tandai proxy sebagai gagal
   * Setelah N kegagalan, proxy masuk cooldown
   */
  markFailed(proxy) {
    const count = (this.failureCounts.get(proxy) || 0) + 1;
    this.failureCounts.set(proxy, count);

    if (count >= this.options.maxFailuresBeforeRemoval) {
      this.cooldownUntil.set(proxy, Date.now() + this.options.cooldownMs);
      console.log(`   🚫 Proxy ${proxy.substring(0, 30)}... entered cooldown (${this.options.cooldownMs}ms)`);
    }
  }

  /**
   * Reset failure count untuk proxy (misal setelah sukses)
   */
  markSuccess(proxy) {
    this.failureCounts.delete(proxy);
    this.cooldownUntil.delete(proxy);
  }

  /**
   * Dapatkan Chrome launch args untuk proxy saat ini
   */
  getChromeArgs(proxy) {
    if (!proxy) return [];
    return [`--proxy-server=${proxy}`];
  }

  /**
   * Parse proxy URL untuk autentikasi
   * Mendukung: http://host:port, http://user:pass@host:port, socks5://host:port
   */
  static parseProxyUrl(proxyUrl) {
    try {
      const url = new URL(proxyUrl);
      return {
        protocol: url.protocol.replace(':', ''),
        host: url.hostname,
        port: parseInt(url.port) || 80,
        username: url.username || null,
        password: url.password || null,
        full: proxyUrl
      };
    } catch {
      return null;
    }
  }

  // --- Private methods ---

  _getAvailableProxies() {
    const now = Date.now();
    return this.proxies.filter(p => {
      const cooldownEnd = this.cooldownUntil.get(p);
      return !cooldownEnd || now >= cooldownEnd;
    });
  }

  _getSoonestAvailable() {
    const now = Date.now();
    let soonest = null;

    for (const [proxy, cooldownEnd] of this.cooldownUntil) {
      if (cooldownEnd > now && (!soonest || cooldownEnd < soonest.cooldownEnd)) {
        soonest = { proxy, waitMs: cooldownEnd - now, cooldownEnd };
      }
    }

    return soonest;
  }
}