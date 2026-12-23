// src/core/RateLimiter.js

/**
 * Token bucket rate limiter per-engine.
 * Mencegah IP blocking dengan membatasi request per menit.
 */
export class RateLimiter {
  /**
   * @param {Object} config - { google: { rpm: 10 }, duckduckgo: { rpm: 15 } }
   */
  constructor(config = {}) {
    this.limits = config;
    this.buckets = new Map();
  }

  /**
   * Tunggu hingga token tersedia, lalu konsumsi satu token.
   * Blocking call — resolve saat aman untuk lanjut.
   * 
   * @param {string} engine - Nama adapter (google, duckduckgo, bing)
   * @returns {Promise<void>}
   */
  async acquire(engine) {
    const limit = this.limits[engine];
    if (!limit || !limit.rpm) return; // No limit configured → pass through

    const now = Date.now();

    if (!this.buckets.has(engine)) {
      this.buckets.set(engine, {
        tokens: limit.rpm,
        lastRefill: now
      });
    }

    const bucket = this.buckets.get(engine);

    // Refill tokens berdasarkan waktu yang berlalu
    const elapsedMs = now - bucket.lastRefill;
    const refillAmount = (elapsedMs / 60000) * limit.rpm;
    bucket.tokens = Math.min(limit.rpm, bucket.tokens + refillAmount);
    bucket.lastRefill = now;

    // Jika token habis, hitung wait time dan tunggu
    if (bucket.tokens < 1) {
      const waitMs = Math.ceil((1 - bucket.tokens) * (60000 / limit.rpm));
      console.log(`   ⏳ Rate limited (${engine}, ${limit.rpm} rpm). Waiting ${waitMs}ms...`);
      await new Promise(r => setTimeout(r, waitMs));

      // Setelah menunggu, refill ulang dan pastikan ada token
      const afterWait = Date.now();
      const elapsedAfterWait = afterWait - bucket.lastRefill;
      bucket.tokens = Math.min(limit.rpm, bucket.tokens + (elapsedAfterWait / 60000) * limit.rpm);
      bucket.lastRefill = afterWait;
    }

    // Konsumsi satu token
    bucket.tokens -= 1;
  }

  /**
   * Reset bucket untuk engine tertentu (misal setelah proxy switch)
   */
  reset(engine) {
    this.buckets.delete(engine);
  }

  /**
   * Reset semua buckets
   */
  resetAll() {
    this.buckets.clear();
  }
}