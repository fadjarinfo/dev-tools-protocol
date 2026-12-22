# ReadPlugin

## 1. Definisi & Tanggung Jawab

`ReadPlugin` adalah plugin inti dalam arsitektur MCP Server yang bertanggung jawab untuk **mengekstrak representasi semantik dari halaman web** melalui Chrome DevTools Protocol (CDP). Plugin ini menyediakan dua mode ekstraksi utama:

-   **Flat Semantic (`getPageSemantics`)**: Membaca seluruh Accessibility Tree (AXTree) halaman sebagai daftar node datar yang sudah difilter dan diformat.
-   **Structured Section (`getPageStructure`)**: Mengidentifikasi section-level HTML (header, nav, content, footer) via DOM query, lalu membaca AXTree parsial per section untuk menghasilkan data yang terkelompok secara kontekstual.

Plugin ini **tidak melakukan navigasi atau validasi halaman**. Keduanya adalah tanggung jawab `CDPClient.navigateAndValidate()` yang harus dipanggil sebelum plugin ini digunakan.

---

## 2. Arsitektur Konfigurasi Hierarkis

Konfigurasi plugin menggunakan sistem tiga lapis dengan prioritas yang jelas:

```
Defaults (hardcoded) < cdp.globalConfig < readPlugin.config.js < adapter.getConfig()
```

| Layer | Sumber | Sifat | Contoh Penggunaan |
| :--- | :--- | :--- | :--- |
| **Defaults** | Hardcoded di constructor | Fallback terakhir | `maxNodes: 1000`, `outputFormat: 'json'` |
| **Global Config** | `cdp.globalConfig` | Berlaku untuk semua plugin | Set format output standar proyek |
| **Plugin Config** | `readPlugin.config.js` | Spesifik ReadPlugin | Override maxNodes, filterRoles |
| **Adapter Config** | `adapter.getConfig()` | Spesifik situs/kategori | Section patterns unik AdminLTE |

File konfigurasi (`readPlugin.config.js`) di-import secara langsung (static import), bukan dibaca async dari disk. Ini menjamin zero overhead dan type safety.

### Properti Konfigurasi

| Properti | Tipe | Default | Deskripsi |
| :--- | :--- | :--- | :--- |
| `outputFormat` | `'json' \| 'markdown' \| 'custom'` | `'json'` | Format output akhir |
| `maxNodes` | `number` | `1000` | Batas maksimum node yang dikembalikan |
| `filterRoles` | `string[]` | `[]` | Hanya ambil node dengan role tertentu |
| `includeBoundingBox` | `boolean` | `false` | Sertakan koordinat visual per node |
| `timeout` | `number` | `10000` | Timeout operasi CDP (ms) |
| `customFormatter` | `Function \| null` | `null` | Formatter custom untuk output |
| `sectionPatterns` | `Object` | *(lihat §4)* | CSS selector untuk identifikasi section |

---

## 3. Mode Ekstraksi Flat: `getPageSemantics()`

### Alur Kerja

1.  Ambil full AXTree via `Accessibility.getFullAXTree`
2.  Filter node bermakna menggunakan helper `filterMeaningfulNodes()` (dari `axTreeFilter.js`)
3.  Terapkan `filterRoles` jika dikonfigurasi
4.  Potong hingga `maxNodes`
5.  Map ke objek ringkas `{ role, name, bbox? }`
6.  Format sesuai `outputFormat`

### Return Value

```javascript
// JSON mode
{ success: true, format: 'json', data: [{ role: 'heading', name: '...' }, ...] }

// Markdown mode
{ success: true, format: 'markdown', data: '# **heading**: ...\n- **link**: ...' }

// Error
{ success: false, error: 'message' }
```

### Kapan Digunakan

-   Halaman artikel/blog linear
-   Hanya butuh teks murni tanpa struktur section
-   Quick scan untuk mengetahui konten halaman
-   Fallback ketika `getPageStructure()` menemukan 0 section

---

## 4. Mode Ekstraksi Terstruktur: `getPageStructure(adapter?)`

### Alur Kerja

1.  Merge config: `this.config ← adapter.getConfig()` (jika adapter diberikan)
2.  Identifikasi section via `getPageSections(effectiveConfig)` menggunakan DOM query
3.  Untuk setiap section yang ditemukan, ambil AXTree parsial via `Accessibility.getPartialAXTree`
4.  Filter dan map node per section
5.  Kembalikan hasil terkelompok per section name

### Section Patterns Default

```javascript
{
  header:     'header, [role="banner"], #header, .header',
  navigation: 'nav, [role="navigation"], #nav, .nav',
  sidebar:    'aside, [role="complementary"], #sidebar, .sidebar',
  content:    'main, [role="main"], article, #content, .content',
  footer:     'footer, [role="contentinfo"], #footer, .footer'
}
```

Pattern ini bisa di-override sepenuhnya oleh adapter. Adapter tidak perlu mendefinisikan ulang semua section — hanya yang berbeda dari default.

### Mengapa Hybrid DOM + AXTree?

-   **DOM** memberikan kemampuan query CSS selector untuk menemukan container section berdasarkan class/id/tag — sesuatu yang tidak dimiliki AXTree.
-   **AXTree** memberikan representasi semantik yang bersih (tanpa noise CSS/script) dan sudah difilter oleh browser untuk elemen yang bermakna bagi pengguna.
-   Kombinasi keduanya menghasilkan data yang **terstruktur secara visual** (dari DOM) sekaligus **bersih secara semantik** (dari AXTree).

### Return Value

```javascript
{
  success: true,
  sections: {
    navigation: { nodeCount: 25, data: [...] },
    content:    { nodeCount: 120, data: [...] },
    footer:     { nodeCount: 8, data: [...] }
  }
}
```

Section yang tidak ditemukan **tidak disertakan** dalam object `sections`. Caller harus mengecek keberadaan key, bukan berasumsi semua section selalu ada.

---

## 5. Method Tambahan

| Method | Deskripsi | Konsumen |
| :--- | :--- | :--- |
| `getFullTreeForVisualization()` | Return AXTree hierarkis (bukan flat) dengan metadata stats | UI tree-view, debugging |
| `getTreeStats()` | Statistik distribusi role dan jumlah node | Debugging, monitoring |
| `init()` | Enable domain `DOM` dan `Accessibility` | Dipanggil otomatis oleh CDPClient saat load plugin |
| `destroy()` | Disable domain `Accessibility` | Dipanggil otomatis saat shutdown |
| `getTools()` | Return tool descriptor untuk MCP registration | ScenarioManager / AI Router |

---

## 6. Relasi dengan Komponen Lain

### CDPClient
-   Menyediakan koneksi WebSocket dan method `send()` untuk komunikasi CDP
-   Menyediakan `globalConfig` yang di-merge ke config plugin
-   **Harus** memanggil `navigateAndValidate()` sebelum plugin digunakan
-   Memuat plugin via `loadPlugins()` dan memanggil `init()` / `destroy()` secara otomatis

### axTreeFilter.js (Helper)
-   `filterMeaningfulNodes(nodes)`: Membuang node noise (InlineTextBox, none role, empty name)
-   `buildMeaningfulSubtree(nodes)`: Membangun subtree hierarkis untuk visualisasi
-   `getTreeStats(nodes)`: Menghitung statistik tree
-   Helper ini **shared** — bisa digunakan oleh plugin lain atau scenario secara independen

### Scenario & Adapter
-   Scenario memanggil `getPageStructure(adapter)` dengan adapter yang sesuai
-   Adapter menyediakan `getConfig()` yang berisi `sectionPatterns` spesifik situs
-   Scenario **tidak boleh** memanggil navigasi atau validasi — itu tanggung jawab caller di luar scenario
-   Jika `getPageStructure()` mengembalikan 0 section, scenario bisa fallback ke `getPageSemantics()` atau heuristic extractor

### PageValidator
-   Validasi halaman dilakukan **sebelum** ReadPlugin dipanggil
-   ReadPlugin berasumsi halaman sudah valid dan siap diekstrak
-   Jika halaman tidak valid, error harus ditangani di layer scenario/caller, bukan di dalam plugin

---

## 7. Prinsip Desain

1.  **Plugin adalah tool, bukan orchestrator**: ReadPlugin tidak memutuskan kapan navigasi terjadi, apakah halaman valid, atau adapter mana yang dipilih. Ia hanya menyediakan kemampuan ekstraksi.
2.  **Explicit over implicit**: Section yang tidak ditemukan tidak disertakan dalam output. Tidak ada field kosong atau null yang menyesatkan.
3.  **Configuration as code**: Config ditulis dalam JS/TS, bukan JSON/YAML. Memungkinkan komentar, validasi runtime, dan IDE support.
4.  **Batch & serialize**: Semua data dikumpulkan dalam satu panggilan CDP per section, bukan multiple round-trips per node.
5.  **Graceful degradation**: Jika structured extraction gagal, flat extraction tetap tersedia sebagai fallback.