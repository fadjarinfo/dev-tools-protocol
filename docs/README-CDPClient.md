
# 📖 CDPClient

## 1. Definisi

`CDPClient` adalah **Micro-Kernel Transport Layer** yang berfungsi sebagai jembatan komunikasi antara aplikasi Node/Bun dengan browser Chromium melalui Chrome DevTools Protocol (CDP). 

Class ini bukan sekadar WebSocket wrapper, melainkan sebuah **Browser Lifecycle Manager** yang menangani:
- Spawn & shutdown browser secara graceful
- Koneksi WebSocket level page & level browser
- Plugin system dengan hierarchical configuration
- Platform detection & adaptasi otomatis
- Navigasi dengan validasi halaman

## 2. Arsitektur

```
┌─────────────────────────────────────────────┐
│              CDPClient (Micro-Kernel)        │
├─────────────────────────────────────────────┤
│  Transport    │ WebSocket + Event Emitter    │
│  Lifecycle    │ Spawn → Connect → Close      │
│  Plugins      │ Dynamic Load + Namespace     │
│  Platform     │ Auto-detect (Desktop/Termux) │
│  Navigation   │ Navigate + Validate          │
│  Shutdown     │ Target.closeTarget + Cleanup │
└─────────────────────────────────────────────┘
         ↕                    ↕
   Browser Process      Active Plugins
   (Thorium/Chrome)     (ReadPlugin, dll)
```

## 3. Constructor Options

```javascript
new CDPClient({
  browserPath: string,        // Path ke binary browser
  pluginPaths: string[],      // Array path file plugin
  scenariosPath: string|string[], // Path folder scenarios
  host: string,               // Default: 'localhost'
  port: number,               // Default: 9222
  globalConfig: object,       // Config global untuk semua plugin
  debug: boolean,             // Default: false
  platform: 'auto'|'desktop'|'termux', // Default: 'auto'
  browserArgs: string[]       // Custom args tambahan
})
```

### Hierarchical Configuration

Config diproses dengan prioritas:
```
Default Values → cdp.globalConfig → Plugin Config File → Adapter Config
```

Plugin mengakses config via `this.cdp.globalConfig` langsung dari constructor, tanpa parameter terpisah (Single Source of Truth).

## 4. Platform Detection

### Auto-Detection Logic
```javascript
detectPlatform() {
  if (process.env.TERMUX_VERSION || 
      process.env.PREFIX?.includes('com.termux') ||
      os.platform() === 'android') {
    return 'termux';
  }
  return 'desktop';
}
```

### Perbedaan Per Platform

| Aspek | Desktop | Termux |
|-------|---------|--------|
| Browser Path | User wajib specify | Auto-detect via `$PREFIX/bin/chromium` |
| Sandbox | Enabled | `--no-sandbox` (wajib) |
| Shared Memory | `/dev/shm` tersedia | `--disable-dev-shm-usage` (wajib) |
| Display | Native | `DISPLAY=:0` via Termux-X11 |
| GPU | Full acceleration | `--disable-gpu` (safe default) |
| RAM | Berlimpah | `--single-process` (hemat) |

### Default Browser Path (Termux)
Menggunakan `fs.existsSync()` dari Node.js fs module (bukan Bun.file API) karena kompatibilitas terjamin di semua versi Bun:
```javascript
const candidates = [
  '/data/data/com.termux/files/usr/bin/chromium',
  '/data/data/com.termux/files/usr/bin/chromium-browser',
  `${process.env.PREFIX}/bin/chromium`,
  `${process.env.PREFIX}/bin/chromium-browser`
];
```
Jika tidak ditemukan, throw error dengan instruksi install.

## 5. Core Methods

### `launchBrowser(): Promise<Subprocess>`
Entry point utama. Alur eksekusi:
1. Spawn browser dengan args sesuai platform
2. Smart Waiter: tunggu port terbuka di level OS (TCP probe)
3. Detect protocol via `/json/version`
4. Ambil target tab via `/json/list`
5. Buka WebSocket ke page target
6. Setup event handlers (onmessage, onclose)
7. Load plugins jika ada
8. Return browser process reference

### `send(method, params): Promise<any>`
Kirim perintah CDP via WebSocket. Termasuk guard clause:
```javascript
if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
  return Promise.reject(new Error("WebSocket belum terhubung atau sudah terputus."));
}
```

### `navigateAndValidate(url, options): Promise<ValidationResult>`
Method rekomendasi untuk semua navigasi. Menggabungkan navigate + wait + validasi dalam satu call:
```javascript
{
  timeout: 15000,           // Max wait time
  minContentLength: 50,     // Minimum body text length
  waitForEvent: 'Page.loadEventFired' // Event yang ditunggu
}
```

Return:
```javascript
{ success: true, url: string, title: string }
// atau
{ success: false, url: string, error: string, actualUrl?: string }
```

Validasi mencakup:
- URL match (normalized)
- Title bukan invalid ('', 'new tab', '404', dll)
- Body content length ≥ minContentLength

### `validatePage(expectedUrl, options): Promise<ValidationResult>`
Bisa dipanggil manual jika perlu validasi terpisah. Menggunakan **satu round-trip** Runtime.evaluate untuk mengambil url, title, dan bodyLength sekaligus.

### `close(browserProcess): Promise<void>`
Graceful shutdown dengan alur:
1. Set `isShuttingDown = true` (suppress onclose warning)
2. Unload semua plugins (panggil destroy())
3. Connect ke WebSocket level browser (`/json/version`)
4. Sensus semua tab via `Target.getTargets`
5. Hancurkan setiap tab via `Target.closeTarget` (bypass dialog/beforeunload)
6. Matikan mesin via `Browser.close`
7. Fallback ke `browserProcess.kill(9)` jika CDP gagal

## 6. Plugin System

### Loading
Plugins dimuat secara dinamis setelah WebSocket terhubung:
```javascript
const module = await import(pluginPath);
const PluginClass = module.default;
const instance = new PluginClass(this); // Inject CDPClient
await instance.init(); // Lifecycle hook
```

### Namespace Tools
Untuk menghindari konflik nama antar plugin:
```javascript
getAvailableTools() {
  // Format: ${pluginName}_${tool.name}
  name: `${pluginName}_${tool.name}`
}
```

### Unloading
Saat shutdown, semua plugin di-unload:
```javascript
for (const [name, instance] of this.activePlugins) {
  if (typeof instance.destroy === "function") {
    await instance.destroy();
  }
}
```

## 7. Event Emitter

CDPClient meng-extend `EventEmitter`. Events yang tersedia:

| Event | Payload | Keterangan |
|-------|---------|------------|
| `Page.loadEventFired` | `{ timestamp }` | Halaman selesai load |
| `Page.domContentEventFired` | `{ timestamp }` | DOM ready |
| `Browser.disconnected` | - | WebSocket terputus tiba-tiba |
| `[CDP.method]` | `{ params }` | Semua CDP events di-forward |

## 8. Smart Waiter

Menunggu port terbuka menggunakan **TCP probe** (bukan HTTP fetch):
```javascript
const socket = new net.Socket();
socket.connect(port, host, () => {
  socket.end();
  resolve(true);
});
```

Keuntungan:
- Lebih cepat dari HTTP request
- Tidak bergantung pada protokol CDP
- Bekerja bahkan jika server belum siap merespons HTTP

Retry interval: 200ms, max wait: 60 detik.

## 9. Error Handling Philosophy

| Situasi | Behavior |
|---------|----------|
| Plugin gagal dimuat | Log error, lanjut load plugin lain |
| Tab tidak ditemukan | Throw error dengan pesan jelas |
| WebSocket terputus saat shutdown | Suppress warning (expected) |
| WebSocket terputus tiba-tiba | Emit `Browser.disconnected` |
| Graceful shutdown gagal | Fallback ke OS kill(9) |
| Browser path tidak ditemukan (Termux) | Throw error dengan daftar path yang dicoba + instruksi install |
| send() sebelum connect | Reject dengan pesan deskriptif |

## 10. Usage Example

```javascript
import { CDPClient } from './src/core/CDPClient.js';
import path from 'node:path';

const browser = new CDPClient({
  browserPath: "D:\\thorium\\BIN\\thorium.exe",
  pluginPaths: [path.resolve('./src/plugins/readPlugin.js')],
  scenariosPath: ['./src/scenarios'],
  globalConfig: {
    outputFormat: 'markdown',
    maxNodes: 500
  },
  debug: true
});

const browserProcess = await browser.launchBrowser();

try {
  const result = await browser.navigateAndValidate('https://example.com');
  if (!result.success) throw new Error(result.error);

  const readPlugin = browser.activePlugins.get('read');
  const semantics = await readPlugin.getPageSemantics();
  
  console.log(semantics);
} finally {
  await browser.close(browserProcess);
}
```

## 11. Design Decisions & Trade-offs

| Keputusan | Alasan |
|-----------|--------|
| `fs.existsSync()` bukan `Bun.file().existsSync()` | Kompatibilitas lintas versi Bun |
| Plugin config via `cdp.globalConfig` langsung | Hindari duplikasi, single source of truth |
| Namespace tools dengan plugin name | Mencegah konflik nama di MCP router |
| TCP probe untuk port waiting | Lebih cepat & reliable dari HTTP |
| Target.closeTarget sebelum Browser.close | Bypass dialog/beforeunload yang memblokir |
| isShuttingDown flag | Membedakan planned vs unexpected disconnect |
| validatePage dalam satu Runtime.evaluate | Hemat round-trip, efisien |
| Fail-fast untuk missing browser | Lebih baik error jelas daripada silent fallback |

---
