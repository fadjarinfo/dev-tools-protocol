// src/core/CDPClient.js
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

export class CDPClient extends EventEmitter {
	ws = null;
	messageId = 1;
	callbacks = new Map();
	activePlugins = new Map();
	isShuttingDown = false;
  sessions = new Map();

	constructor(options = {}) {
		super();
		const {
      proxy,
			browserPath,
			pluginPaths,
			scenariosPath,
			host = "localhost",
			port = 9222,
			globalConfig = {},
			debug = false,
      platform = 'auto',
		} = options;

		this.host = host;
		this.port = port;
		this.url = `http://${host}:${port}`;
		
		this.pluginPaths = pluginPaths || [];
		this.scenariosPath = scenariosPath
			? Array.isArray(scenariosPath)
				? scenariosPath
				: [scenariosPath]
			: [path.resolve("./src/scenarios")];
		this.globalConfig = globalConfig;
		this.debug = debug;
    this.browserArgs = this.getBrowserArgs(options.browserArgs);

    //platform detection
    this.platform = platform === 'auto' ? this.detectPlatform() : platform;
    this.browserPath = browserPath || this.getDefaultBrowserPath();
	}

  /**
   * Deteksi platform secara otomatis
   */
  detectPlatform() {
    // Cek apakah berjalan di Termux
    if (process.env.TERMUX_VERSION || 
        process.env.PREFIX?.includes('com.termux') ||
        os.platform() === 'android') {
      return 'termux';
    }
    return 'desktop';
  }

  /**
   * Default browser path berdasarkan platform
   */
  getDefaultBrowserPath() {
    if (this.platform === 'termux') {
      // Termux: cek beberapa kemungkinan path
      const termuxPaths = [
        '/data/data/com.termux/files/usr/bin/chromium',
        '/data/data/com.termux/files/usr/bin/chromium-browser',
        `${process.env.PREFIX}/bin/chromium`,
        `${process.env.PREFIX}/bin/chromium-browser`
      ];
      
      // Return path pertama yang ada, atau default
      for (const p of termuxPaths) {
        if (existsSync(p)) {return p;}
      }

      throw new Error(
        `Chromium tidak ditemukan di Termux.\n` +
        `Dicari di:\n${candidates.map(p => `  - ${p}`).join('\n')}\n` +
        `Install dengan: pkg install chromium`
      );
    }
    
    // Desktop: return null, user harus specify
    return null;
  }

  /**
   * Browser arguments berdasarkan platform
   */
  getBrowserArgs(customArgs = []) {
      const baseArgs = [
          `--remote-debugging-port=${this.port}`,
          '--no-first-run'
      ];
  
      // 🆕 Inject proxy server flag
      if (this.proxy) {
          baseArgs.push(`--proxy-server=${this.proxy}`);
          // Bypass proxy untuk localhost/CDP endpoint agar tidak mengganggu debugging
          baseArgs.push('--proxy-bypass-list=localhost,127.0.0.1,<local>');
      }
  
      if (this.platform === 'termux') {
          baseArgs.push(
              '--no-sandbox',
              '--disable-dev-shm-usage',
              '--disable-gpu',
              '--disable-software-rasterizer',
              '--disable-background-networking',
              '--disable-sync',
              '--disable-translate',
              '--metrics-recording-only',
              '--no-first-run',
              '--safebrowsing-disable-auto-update'
          );
          
          if (!process.env.DISPLAY) {
              process.env.DISPLAY = ':0';
          }
      }
  
      return [...baseArgs, ...customArgs];
  }

	/**
	 * Dynamic Plugin Loader
	 */
	async loadPlugins() {
		for (const pluginPath of this.pluginPaths) {
			try {
				const module = await import(pluginPath);
				const PluginClass = module.default;

				if (!PluginClass) {
					throw new Error("File tidak memiliki 'export default class'");
				}

				const name = PluginClass.pluginName || pluginPath;
				const instance = new PluginClass(this);

				if (typeof instance.init === "function") {
					await instance.init();
				}

				this.activePlugins.set(name, instance);
				console.log(`   ✅ [${name}] Plugin aktif.`);
			} catch (err) {
				console.error(`   ❌ Gagal memuat ${pluginPath}: ${err.message}`);
			}
		}
	}

	/**
	 * Unload semua plugin dan bersihkan state
	 */
	async unloadPlugins() {
		if (this.activePlugins.size === 0) return;
		console.log("🧹 Melepas semua plugin...");

		for (const [name, instance] of this.activePlugins) {
			if (typeof instance.destroy === "function") {
				await instance.destroy();
			}
			console.log(`   🗑️ [${name}] Plugin dilepas.`);
		}
		this.activePlugins.clear();
	}

	/**
	 * Mendapatkan daftar tools dari semua plugin aktif
	 * Menggunakan namespace untuk menghindari konflik nama
	 */
	getAvailableTools() {
		const tools = [];
		for (const [pluginName, instance] of this.activePlugins) {
			if (typeof instance.getTools === "function") {
				const pluginTools = instance.getTools();
				const namespacedTools = pluginTools.map((tool) => ({
					...tool,
					name: `${pluginName}_${tool.name}`,
				}));
				tools.push(...namespacedTools);
			}
		}
		return tools;
	}

	/**
	 * Entry point: Launch browser dan setup koneksi
	 */
	async launchBrowser() {
    if (!this.browserPath) {
      console.log(`❌ browserPath belum diatur. Di platform "${this.platform}", silakan specify manual.`);
      return;
    }

    console.log(`🚀 Platform: ${this.platform}`);
    console.log(`🚀 Mengeksekusi ${this.browserPath}`);
    if (this.debug) console.log(`   Args: ${this.browserArgs.join(' ')}`);

    const profileDir = `${os.tmpdir()}/cdp-profile-${Date.now()}`;
    const spawnArgs = [...this.browserArgs, `--user-data-dir=${profileDir}`];

    const browserProcess = Bun.spawn(
      [this.browserPath, ...spawnArgs],
      { 
        stdout: "ignore", 
        stderr: "ignore",
        env: { ...process.env } // Pastikan DISPLAY ter-pass
      }
    );

    try {
      await this.waitForBrowserReady(browserProcess, this.host, this.port);
      await new Promise(r => setTimeout(r, 500));
      await this.detectProtocol();

      console.log("   Mengambil daftar target (tab)...");
      const listRes = await fetch(`${this.url}/json/list`);
      const targets = await listRes.json();

      const pageTarget = targets.find(t => t.type === 'page');
      if (!pageTarget) {
        throw new Error("Tab tidak ditemukan. Pastikan browser terbuka.");
      }

      console.log(`   Target ditemukan: "${pageTarget.title}" (${pageTarget.url})`);
      if (this.debug) console.log(`pageTarget:`, pageTarget);

      console.log("2. [WS] Membuka koneksi WebSocket...");
      const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

      await new Promise((resolve, reject) => {
        ws.onopen = () => {
          console.log("✅ WebSocket terhubung dan siap menerima perintah!\n");
          resolve();
        };
        ws.onerror = () => reject(new Error("Gagal membuka koneksi WebSocket"));
      });

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
      
        if (data.id) {
          // Response routing: cek apakah milik session atau default
          if (data.sessionId && this.sessions.has(data.sessionId)) {
            // Session-specific response
            const session = this.sessions.get(data.sessionId);
            const cb = session.callbacks.get(data.id);
            if (cb) {
              session.callbacks.delete(data.id);
              data.error
                ? cb.reject(new Error(`CDP Error: ${data.error.message}`))
                : cb.resolve(data.result);
            }
          } else {
            // Default session response (existing behavior — UNCHANGED)
            const cb = this.callbacks.get(data.id);
            if (cb) {
              this.callbacks.delete(data.id);
              data.error
                ? cb.reject(new Error(`CDP Error: ${data.error.message}`))
                : cb.resolve(data.result);
            }
          }
        } else {
          // Event routing
          if (data.sessionId && this.sessions.has(data.sessionId)) {
            // Session-specific event
            const session = this.sessions.get(data.sessionId);
            const handlers = session.listeners.get(data.method);
            if (handlers) {
              for (const handler of handlers) {
                handler(data.params);
              }
            }
          } else {
            // Global event (existing behavior — UNCHANGED)
            this.emit(data.method, data.params);
          }
        }
      };
      
      ws.onclose = () => {
        if (this.isShuttingDown) return;
        console.warn("⚠️ [WARNING] Koneksi WebSocket ke browser terputus secara tiba-tiba.");
        this.emit('Browser.disconnected');
      };

      this.ws = ws;

      if (this.pluginPaths.length > 0) {
        console.log(`🔌 Memuat ${this.pluginPaths.length} plugin...`);
        await this.loadPlugins();
      }

    } catch (e) {
      console.error("❌ Gagal Launch:", e.message);
      browserProcess.kill();
      process.exit(1);
    }

    return browserProcess;
  }

	/**
	 * Deteksi protokol CDP
	 */
	async detectProtocol() {
		console.log(`🔍 Memindai port ${this.port}...\n`);

		try {
			const res = await fetch(`${this.url}/json/version`, {
				signal: AbortSignal.timeout(2000),
			});
			if (res.ok) {
				const data = await res.json();
				console.log(`✅ [CDP DITEMUKAN] Browser: ${data.Browser}`);
				return data;
			}
		} catch (e) {
			console.log(
				`⚠️  [HTTP] Port ${this.port} tidak merespons endpoint CDP.`,
				e.message,
			);
		}
	}

	/**
	 * Smart Waiter: Menunggu port terbuka di level OS
	 */
	async waitForPort(host, port, maxWaitMs = 60000) {
		console.log(
			`⏳ [SMART WAITER] Menunggu port ${port} terbuka di ${host}...`,
		);
		const startTime = Date.now();
		let attempts = 0;

		while (Date.now() - startTime < maxWaitMs) {
			attempts++;
			const isOpen = await new Promise((resolve) => {
				const socket = new net.Socket();

				const onError = () => {
					socket.destroy();
					resolve(false);
				};

				socket.once("error", onError);
				socket.connect(port, host, () => {
					socket.removeListener("error", onError);
					socket.end();
					resolve(true);
				});
			});

			if (isOpen) {
				console.log(
					`✅ [PORT AKTIF] Port ${port} terdeteksi terbuka oleh OS setelah ${attempts} percobaan.`,
				);
				return true;
			}

			await new Promise((resolve) => setTimeout(resolve, 200));
		}

		throw new Error(
			`Gagal: Port ${port} tidak pernah terbuka setelah ${maxWaitMs / 1000} detik.`,
		);
	}

  /**
   * Navigasi ke URL dan pastikan halaman valid sebelum return.
   * Ini adalah method REKOMENDASI untuk semua skenario.
   * 
   * @param {string} url - Target URL
   * @param {object} options - Konfigurasi tambahan
   * @returns {Promise<{success: boolean, url: string, title?: string, error?: string}>}
   */
  async navigateAndValidate(url, options = {}) {
    const {
      timeout = 15000,
      minContentLength = 50,
      waitForEvent = 'Page.loadEventFired'
    } = options;
  
    // 1. Siapkan listener SEBELUM navigate
    const loadPromise = new Promise((resolve) => {
      this.once(waitForEvent, resolve);
    });
  
    // 2. Kirim perintah navigasi
    await this.send('Page.navigate', { url });
  
    // 3. Tunggu load dengan timeout
    try {
      await Promise.race([
        loadPromise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Load timeout setelah ${timeout}ms`)), timeout)
        )
      ]);
    } catch (err) {
      return { success: false, url, error: err.message };
    }
  
    // 4. Validasi halaman
    return await this.validatePage(url, { minContentLength });
  }

    /**
   * Menunggu browser siap menerima koneksi CDP
   * Menggunakan kombinasi: process readiness + single TCP probe
   * BUKAN polling blind
   */
  async waitForBrowserReady(browserProcess, host, port, maxWaitMs = 30000) {
    console.log(`⏳ [WAIT] Menunggu browser siap di port ${port}...`);
    const startTime = Date.now();
  
    // Strategy 1: Cek apakah proses masih hidup
    // Jika proses mati sebelum port terbuka, jangan tunggu sampai timeout
    const isAlive = () => {
      try {
        // Bun subprocess: kill(0) tidak membunuh, hanya cek existence
        browserProcess.kill(0);
        return true;
      } catch {
        return false;
      }
    };
  
    // Strategy 2: Single TCP probe dengan retry cerdas
    // Bukan polling fixed-interval, tapi exponential backoff
    let delay = 300;
    const maxDelay = 2000;
    let attempts = 0;
  
    while (Date.now() - startTime < maxWaitMs) {
      attempts++;
  
      // Cek proses dulu — jika mati, abort segera
      if (!isAlive()) {
        throw new Error('Browser process exited before port became available');
      }
  
      // Single TCP probe
      const isOpen = await new Promise((resolve) => {
        const socket = new net.Socket();
        const timer = setTimeout(() => {
          socket.destroy();
          resolve(false);
        }, 1000); // 1s timeout per probe, bukan 200ms
  
        socket.once('error', () => {
          clearTimeout(timer);
          socket.destroy();
          resolve(false);
        });
  
        socket.connect(port, host, () => {
          clearTimeout(timer);
          socket.removeListener('error', () => {});
          socket.end();
          resolve(true);
        });
      });
  
      if (isOpen) {
        const elapsed = Date.now() - startTime;
        console.log(`✅ [READY] Port ${port} terbuka setelah ${elapsed}ms (${attempts} probes)`);
        return true;
      }
  
      // Exponential backoff: 300ms → 600ms → 1200ms → 2000ms (cap)
      await new Promise(r => setTimeout(r, delay));
      delay = Math.min(delay * 2, maxDelay);
    }
  
    throw new Error(`Browser tidak siap setelah ${maxWaitMs / 1000}s (${attempts} probes)`);
  }
    
  /**
   * Validasi apakah halaman yang sedang aktif layak diekstrak.
   * Dipanggil otomatis oleh navigateAndValidate(), 
   * tapi juga bisa dipanggil manual jika perlu.
   */
  async validatePage(expectedUrl, options = {}) {
    const { minContentLength = 50 } = options;
  
    // ✅ SATU round-trip, bukan tiga
    const { result } = await this.send('Runtime.evaluate', {
      expression: `
        JSON.stringify({
          url: window.location.href,
          title: document.title,
          bodyLength: document.body?.innerText?.trim().length || 0
        })
      `,
      returnByValue: true
    });
  
    const { url: actualUrl, title, bodyLength } = JSON.parse(result.value);
  
    // Validasi URL
    const normalize = (u) => u.replace(/\/+$/, '').replace(/^file:\/{2,}/, 'file:///').toLowerCase();
    if (normalize(actualUrl) !== normalize(expectedUrl)) {
      return { success: false, url: expectedUrl, actualUrl, error: `URL mismatch` };
    }
  
    // Validasi title
    const INVALID_TITLES = new Set(['', 'new tab', 'error', '404 not found', 'about:blank']);
    if (INVALID_TITLES.has(title.toLowerCase().trim())) {
      return { success: false, url: expectedUrl, title, error: `Invalid page title: "${title}"` };
    }
  
    // Validasi konten
    if (bodyLength < minContentLength) {
      return { success: false, url: expectedUrl, contentLength: bodyLength, error: `Page too short (${bodyLength} chars)` };
    }
  
    return { success: true, url: expectedUrl, title };
  }
	/**
	 * Graceful Shutdown: Tutup browser dengan aman
	 */
	async close(browserProcess) {
		this.isShuttingDown = true;
		console.log("\n🛑 [SHUTDOWN] Memulai prosedur pematian graceful...");

		try {
      if (this.sessions.size > 0) {
        console.log(`🧹 Menutup ${this.sessions.size} session aktif...`);
        for (const sessionId of Array.from(this.sessions.keys())) {
          await this.closeSession(sessionId).catch(() => {});
        }
      }

			// 1. Lepas semua plugin terlebih dahulu
			await this.unloadPlugins();

			// 2. Ambil URL WebSocket Level Browser
			const versionRes = await fetch(`${this.url}/json/version`);
			const { webSocketDebuggerUrl } = await versionRes.json();

			console.log("🔌 Terhubung ke Otak Browser (Level Browser)...");
			const ws = new WebSocket(webSocketDebuggerUrl);
			await new Promise((resolve) => {
				ws.onopen = resolve;
			});

			// Helper untuk kirim command di level browser
			let msgId = 1;
			const sendCmd = (method, params = {}) => {
				const id = msgId++;
				return new Promise((resolve, reject) => {
					const handler = (event) => {
						const data = JSON.parse(event.data);
						if (data.id === id) {
							ws.removeEventListener("message", handler);
							data.error
								? reject(new Error(data.error.message))
								: resolve(data.result);
						}
					};
					ws.addEventListener("message", handler);
					ws.send(JSON.stringify({ id, method, params }));
				});
			};

			// 3. Sensus semua tab
			console.log("📋 Mendata semua tab yang terbuka...");
			const { targetInfos } = await sendCmd("Target.getTargets");

			// 4. Hancurkan semua tab dari luar (bypass dialog & beforeunload)
			console.log(
				`🔨 Menghancurkan ${targetInfos.length} target secara paksa...`,
			);
			for (const target of targetInfos) {
				if (target.type === "page" || target.type === "background_page") {
					try {
						await sendCmd("Target.closeTarget", { targetId: target.targetId });
						console.log(`   ✅ Tab "${target.title}" berhasil dihancurkan.`);
					} catch (_e) {
						// Abaikan error jika tab sudah tertutup sendiri
					}
				}
			}

			// 5. Matikan mesin browser yang kini sudah kosong
			console.log("🔌 Mematikan mesin browser...");
			await sendCmd("Browser.close");

			ws.close();
			console.log(
				"🎉 Browser ditutup secara GRACEFUL. Port bersih, tanpa force kill OS.",
			);
		} catch (error) {
			console.error(
				"⚠️ Gagal shutdown via CDP, fallback ke OS kill:",
				error.message,
			);
			if (browserProcess) browserProcess.kill(9);
		}
	}

	/**
	 * Kirim perintah ke browser via WebSocket
	 */
	send(method, params = {}) {
		if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
			return Promise.reject(
				new Error(
					"Gagal mengirim perintah: WebSocket belum terhubung atau sudah terputus.",
				),
			);
		}

		const id = this.messageId++;
		return new Promise((resolve, reject) => {
			this.callbacks.set(id, { resolve, reject });
			const payload = JSON.stringify({ id, method, params });
			this.ws.send(payload);
		});
	}
      
  // 🆕 Proxy management helpers

    /**
     * Ganti proxy saat runtime. Browser harus di-restart agar berlaku.
     */
    setProxy(proxyUrl) {
        this.proxy = proxyUrl || null;
        this.browserArgs = this.getBrowserArgs();
        if (this.debug) {
            console.log(`   🔄 Proxy updated: ${this.proxy || '(none)'}`);
        }
    }

    /**
     * Cek apakah proxy dikonfigurasi
     */
    hasProxy() {
        return !!this.proxy;
    }

    /**
     * Ambil proxy yang sedang aktif
     */
    getProxy() {
        return this.proxy;
    }

  // === MULTI-SESSION SUPPORT ===
  
  /**
   * Buat tab baru dan attach sebagai session terpisah.
   * Tab ini independen dari search session utama.
   *
   * @param {string} url - URL awal (default: about:blank)
   * @returns {Promise<{sessionId: string, targetId: string}>}
   */
  async createSession(url = 'about:blank') {
    // Step 1: Create target via browser WS
    const versionRes = await fetch(`${this.url}/json/version`);
    const { webSocketDebuggerUrl } = await versionRes.json();
  
    const browserWs = new WebSocket(webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browserWs.onopen = resolve;
      browserWs.onerror = () => reject(new Error('Failed to connect to browser WS'));
    });
  
    let msgId = 1;
    const browserSend = (method, params = {}) => {
      const id = msgId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          browserWs.removeEventListener('message', handler);
          reject(new Error(`Timeout waiting for ${method}`));
        }, 10000);
        const handler = (event) => {
          const data = JSON.parse(event.data);
          if (data.id === id) {
            clearTimeout(timer);
            browserWs.removeEventListener('message', handler);
            data.error ? reject(new Error(data.error.message)) : resolve(data.result);
          }
        };
        browserWs.addEventListener('message', handler);
        browserWs.send(JSON.stringify({ id, method, params }));
      });
    };
  
    let targetId;
    try {
      ({ targetId } = await browserSend('Target.createTarget', { url }));
    } finally {
      browserWs.close();
    }
  
    // Step 2: Dapatkan WebSocket URL untuk target baru
    const listRes = await fetch(`${this.url}/json/list`);
    const targets = await listRes.json();
    const targetInfo = targets.find(t => t.id === targetId);
  
    if (!targetInfo || !targetInfo.webSocketDebuggerUrl) {
      // Cleanup target yang sudah dibuat tapi tidak bisa diakses
      await this.closeTargetViaBrowser(targetId).catch(() => {});
      throw new Error(`Target ${targetId} created but no WebSocket URL found`);
    }
  
    // Step 3: Buka koneksi langsung ke target baru
    const sessionWs = new WebSocket(targetInfo.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      sessionWs.onopen = resolve;
      sessionWs.onerror = () => reject(new Error('Failed to connect to session WS'));
    });
  
    // Step 4: Enable Page domain melalui koneksi session-specific
    let sessionMsgId = 1;
    const sessionSend = (method, params = {}) => {
      const id = sessionMsgId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          sessionWs.removeEventListener('message', handler);
          reject(new Error(`Timeout waiting for ${method}`));
        }, 10000);
        const handler = (event) => {
          const data = JSON.parse(event.data);
          if (data.id === id) {
            clearTimeout(timer);
            sessionWs.removeEventListener('message', handler);
            data.error ? reject(new Error(data.error.message)) : resolve(data.result);
          }
        };
        sessionWs.addEventListener('message', handler);
        sessionWs.send(JSON.stringify({ id, method, params }));
      });
    };
  
    try {
      await sessionSend('Page.enable');
    } catch (err) {
      sessionWs.close();
      await this.closeTargetViaBrowser(targetId).catch(() => {});
      throw err;
    }
  
    // Step 5: Register session — simpan WS connection untuk sendTo nanti
    const sessionId = targetId; // Gunakan targetId sebagai sessionId (simpler mapping)
    this.sessions.set(sessionId, {
      targetId,
      ws: sessionWs,
      callbacks: new Map(),
      listeners: new Map(),
      messageId: 1
    });
  
    // Setup message handler untuk session WS
    sessionWs.onmessage = (event) => {
      const data = JSON.parse(event.data);
      const session = this.sessions.get(sessionId);
      if (!session) return;
  
      if (data.id) {
        const cb = session.callbacks.get(data.id);
        if (cb) {
          session.callbacks.delete(data.id);
          data.error ? cb.reject(new Error(data.error.message)) : cb.resolve(data.result);
        }
      } else {
        const handlers = session.listeners.get(data.method);
        if (handlers) {
          for (const handler of handlers) handler(data.params);
        }
      }
    };
  
    sessionWs.onclose = () => {
      this.sessions.delete(sessionId);
    };
  
    return { sessionId, targetId };
  }

  /**
   * Helper: close target via browser-level WS (reusable)
   */
  async closeTargetViaBrowser(targetId) {
    const versionRes = await fetch(`${this.url}/json/version`);
    const { webSocketDebuggerUrl } = await versionRes.json();
    const browserWs = new WebSocket(webSocketDebuggerUrl);
    await new Promise(r => { browserWs.onopen = r; });
  
    let msgId = 1;
    const id = msgId++;
    browserWs.send(JSON.stringify({ id, method: 'Target.closeTarget', params: { targetId } }));
  
    // Fire-and-forget, tunggu response singkat lalu close
    await new Promise(r => setTimeout(r, 500));
    browserWs.close();
  }  
  
  /**
   * Kirim command ke specific session via main WebSocket.
   * Payload menyertakan sessionId agar browser route ke target yang benar.
   *
   * @param {string} sessionId
   * @param {string} method
   * @param {object} params
   * @returns {Promise<any>}
   */
  sendTo(sessionId, method, params = {}) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return Promise.reject(new Error(`Session ${sessionId} not found`));
    }
  
    if (!session.ws || session.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Session ${sessionId} WebSocket not connected`));
    }
  
    const id = session.messageId++;
    return new Promise((resolve, reject) => {
      session.callbacks.set(id, { resolve, reject });
      session.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  
  /**
   * Register event listener untuk specific session.
   *
   * @param {string} sessionId
   * @param {string} event - e.g., 'Page.loadEventFired'
   * @param {Function} handler
   */
  onSession(sessionId, event, handler) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);
  
    if (!session.listeners.has(event)) {
      session.listeners.set(event, []);
    }
    session.listeners.get(event).push(handler);
  }
  
  /**
   * Tutup session dan bersihkan resources.
   * Aman dipanggil berulang kali (idempotent).
   *
   * @param {string} sessionId
   */
  async closeSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) return;
  
    // Close session WS
    if (session.ws && session.ws.readyState === WebSocket.OPEN) {
      session.ws.close();
    }
  
    // Close target via browser WS
    await this.closeTargetViaBrowser(session.targetId).catch(() => {});
  
    this.sessions.delete(sessionId);
  }  

  /**
   * Mengambil Accessibility Tree penuh dari halaman yang sedang aktif di session.
   * AXTree memberikan representasi semantik yang sudah diproses browser engine:
   * - Roles (heading, list, main, navigation, dll)
   * - Nama/label yang sudah di-resolve
   * - Hierarki landmark yang benar
   * - Elemen hidden/dekoratif sudah dibuang
   *
   * @param {string} sessionId - Session ID target (atau null untuk main session)
   * @returns {Promise<Array<{nodeId, role, name, value, children, properties}>>}
   */
  async getFullAXTree(sessionId = null) {
    const result = sessionId
      ? await this.sendTo(sessionId, 'Accessibility.getFullAXTree')
      : await this.send('Accessibility.getFullAXTree');
  
    return result?.nodes || [];
  }  
  
}
