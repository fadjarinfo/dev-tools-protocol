# DocumentationScenario

## Definisi

`DocumentationScenario` adalah **unit orkestrasi logika bisnis** untuk mengekstrak konten terstruktur dari situs dokumentasi. Kelas ini bertindak sebagai *Strategy Pattern* yang mendelegasikan ekstraksi teknis ke `Adapter` yang sesuai, tanpa mengetahui detail implementasi DOM atau selector spesifik setiap situs.

**File:** `src/scenarios/documentation/documentation.js`

---

## Tanggung Jawab

| Melakukan | Tidak Melakukan |
|-----------|-----------------|
| Memilih adapter berdasarkan URL atau nama eksplisit | Navigasi browser (dilakukan oleh pemanggil via `CDPClient.navigateAndValidate`) |
| Mendelegasikan action ke method ekstraksi yang tepat | Membaca DOM secara langsung |
| Membangun struktur output yang konsisten | Menentukan selector CSS (tanggung jawab Adapter) |
| Memvalidasi keberadaan adapter | Memvalidasi halaman (tanggung jawab `CDPClient`) |
| Mengambil `ReadPlugin` dari registry plugin | Mengimplementasikan logic parsing AXTree |

---

## Relasi dengan Komponen Lain

```
CDPClient                    ScenarioManager              DocumentationScenario
├── navigateAndValidate()    ├── loadScenario()           ├── detectAdapter(url)
├── validatePage()           ├── run(name, params)  ───►  ├── execute(params)
└── activePlugins            └── unloadAll()               ├── extractDocumentationPage()
     └── "read" ◄──────────────────────────────────────────├── extractNavigation()
          ReadPlugin                                       ├── extractContent()
          ├── getPageStructure(adapter) ◄─────────────────┘
          └── getSectionSemantics(nodeId)
                                                        Adapter (Generic/Spesifik)
                                                        ├── getConfig() → sectionPatterns
                                                        └── constructor.domains → deteksi URL
```

### Ketergantungan Langsung

| Komponen | Cara Akses | Keterangan |
|----------|-----------|------------|
| `CDPClient` | `this.cdp` (constructor injection) | Digunakan hanya untuk mengakses `activePlugins` |
| `ReadPlugin` | `this.cdp.activePlugins.get("read")` | Plugin wajib aktif; error jika tidak ditemukan |
| `Adapter` | `this.adapters` Map | Didaftarkan via `registerAdapter()` oleh `ScenarioManager.loadAdapters()` |

### Kontrak dengan Pemanggil

Pemanggil (`coba-documentation.js` atau AI Agent) **harus**:
1. Memastikan halaman sudah divalidasi sebelum memanggil `execute()`
2. Memastikan `ReadPlugin` sudah dimuat di `CDPClient`
3. Memastikan adapter yang dibutuhkan sudah terdaftar

`DocumentationScenario` **tidak akan** melakukan navigasi, validasi ulang, atau auto-install plugin.

---

## API Reference

### Static Properties

| Property | Type | Keterangan |
|----------|------|-----------|
| `scenarioName` | `string` | `"documentation"` — identifier untuk `ScenarioManager` |
| `description` | `string` | Deskripsi human-readable untuk discovery |

### Constructor

```javascript
constructor(cdp: CDPClient)
```

Menerima instance `CDPClient` melalui dependency injection. Menyimpan referensi untuk akses `activePlugins`.

### `registerAdapter(name, adapter)`

Mendaftarkan adapter ke registry internal. Dipanggil otomatis oleh `ScenarioManager.loadAdapters()`.

| Parameter | Type | Keterangan |
|-----------|------|-----------|
| `name` | `string` | Key unik adapter (dari `AdapterClass.adapterName` atau nama file) |
| `adapter` | `Object` | Instance adapter yang sudah diinstansiasi |

### `detectAdapter(url): Adapter | null`

Memilih adapter berdasarkan URL dengan prioritas:

1. **Domain match** — iterasi semua adapter, cek `adapter.constructor.domains`
2. **Generic fallback** — cari adapter bernama `'generic-documentation'` atau `'generic'`
3. **Null** — jika tidak ada yang cocok

### `execute(params): Promise<Result>`

Entry point utama. Merutekan ke method ekstraksi berdasarkan `params.action`.

| Parameter | Type | Default | Keterangan |
|-----------|------|---------|-----------|
| `url` | `string` | — | URL halaman (untuk auto-detect adapter) |
| `adapterName` | `string` | — | Override adapter eksplisit (prioritas tertinggi) |
| `action` | `string` | `"extractPage"` | Action yang diminta |
| `...rest` | `object` | — | Parameter tambahan diteruskan ke method ekstraksi |

**Action yang didukung:**

| Action | Method | Output |
|--------|--------|--------|
| `extractPage` | `extractDocumentationPage()` | Struktur lengkap: navigation, content, header, breadcrumb |
| `extractNavigation` | `extractNavigation()` | Array link terflatten dari section navigasi |
| `extractContent` | `extractContent()` | Konten utama dengan hierarchy heading |

**Error handling:**
- Adapter tidak ditemukan → `throw Error` dengan daftar adapter tersedia
- Action tidak didukung → `throw Error`
- Ekstraksi gagal → return `{ success: false, error: "..." }`

### `extractDocumentationPage(adapter): Promise<PageResult>`

Mengekstrak seluruh struktur halaman. Hanya menyertakan section yang **benar-benar memiliki data**.

**Return format:**
```javascript
{
  success: true,
  scenario: 'documentation',
  adapter: 'adminlte',
  sectionsFound: ['navigation', 'content'],  // ← hanya yang ada
  page: {
    navigation: { nodeCount: 45, data: [...] },
    content: { nodeCount: 120, data: [...] }
  }
}
```

**Mapping section:**
- `navigation` ← `structure.sections.navigation || structure.sections.sidebar`
- `content` ← `structure.sections.content || structure.sections.main`
- `header` ← `structure.sections.header`
- `breadcrumb` ← `structure.sections.breadcrumb`

### `extractNavigation(adapter): Promise<NavResult>`

Mengekstrak dan menflatten link dari section navigasi.

**Return format:**
```javascript
{
  success: true,
  scenario: 'documentation',
  adapter: 'generic-documentation',
  navigation: [
    { text: 'Dashboard v1', url: './index.html' },
    { text: 'Installation', url: './docs/introduction.html' }
  ]
}
```

Filter: hanya node dengan `role === 'link'`, nama tidak kosong, bukan whitespace.

### `extractContent(adapter): Promise<ContentResult>`

Mengekstrak konten utama dengan struktur hierarki heading.

**Return format:**
```javascript
{
  success: true,
  scenario: 'documentation',
  adapter: 'adminlte',
  content: [
    {
      heading: 'Introduction',
      level: 1,
      content: [
        { role: 'StaticText', text: 'AdminLTE is a free...' },
        { role: 'link', text: 'Download' }
      ]
    }
  ]
}
```

### Helper Methods (Private)

| Method | Keterangan |
|--------|-----------|
| `getReadPlugin()` | Mengambil `ReadPlugin` dari `cdp.activePlugins`. Throw error jika tidak ada. |
| `flattenLinks(nodes)` | Filter + map node AXTree menjadi array `{text, url}`. |
| `structureContent(nodes)` | Kelompokkan node AXTree berdasarkan heading menjadi sections bertingkat. |
| `getHeadingLevel(name)` | Deteksi level heading dari prefix `#` atau default ke 1. |

---

## Prinsip Desain

1. **No Navigation Responsibility** — Scenario hanya membaca halaman yang sudah aktif. Navigasi dan validasi adalah kontrak pemanggil.
2. **Adapter Delegation** — Semua pengetahuan tentang struktur DOM situs tertentu hidup di Adapter, bukan di Scenario.
3. **Honest Output** — Hanya menyertakan section yang benar-benar ditemukan. Tidak membuat key kosong yang menyesatkan AI.
4. **Fail Explicitly** — Jika adapter tidak ada atau plugin tidak dimuat, throw error dengan pesan yang actionable. Lebih baik gagal jelas daripada sukses palsu.
5. **Single Entry Point** — Semua interaksi melalui `execute(params)`. Method ekstraksi individual bersifat internal.