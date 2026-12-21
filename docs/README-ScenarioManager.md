# ScenarioManager

## Definisi

`ScenarioManager` adalah **mesin orkestrasi runtime dan registri dinamis** yang berfungsi sebagai lapisan abstraksi (facade) antara inti sistem transportasi browser (`CDPClient`) dan logika domain spesifik (`Scenarios` beserta `Adapters`-nya).

Komponen ini bertanggung jawab penuh atas penemuan (*discovery*), pemuatan (*loading*), injeksi dependensi, manajemen siklus hidup (*lifecycle*), dan perutean eksekusi (*execution routing*) dari modul-modul otomasi web tanpa memerlukan konfigurasi *hardcoded* atau *recompile* pada sistem inti.

---

## Tanggung Jawab Arsitektural

### 1. Resolusi Modul Dinamis
Melakukan *asynchronous file-system traversal* pada satu atau beberapa *search paths* yang dikonfigurasi oleh pengguna. Memuat modul ES secara dinamis menggunakan `import()` pada *runtime*, memungkinkan sistem untuk menambahkan, menghapus, atau memperbarui Scenarios tanpa mengganggu proses utama (*zero-downtime extensibility*).

### 2. Injeksi Dependensi & Isolasi State
Setiap `Scenario` dan `Adapter` yang diinstansiasi secara otomatis disuntikkan (*injected*) dengan referensi ke `CDPClient`. Ini menjamin prinsip **Decoupling**: modul domain tidak perlu mengetahui detail koneksi WebSocket, manajemen port, atau protokol JSON-RPC.

### 3. Memoisasi & Manajemen Siklus Hidup
Menerapkan pola *Singleton-per-Registry*. Instans `Scenario` yang telah dimuat akan di-cache di dalam memori (`Map`). Permintaan eksekusi berikutnya untuk `Scenario` yang sama menggunakan instans yang sudah ada, mencegah kebocoran memori dan *overhead* I/O.

### 4. Introspeksi Metadata
Menyediakan mekanisme *discovery* yang aman. Sistem dapat memindai dan mengekstrak metadata statis (seperti `description`, `version`, `capabilities`, dan daftar `adapters`) dari file modul **tanpa** harus mengeksekusi atau menginstansiasi kelas tersebut.

---

## API Reference

| Method | Signature | Deskripsi |
| :--- | :--- | :--- |
| `run` | `async run(name: string, params: object): Promise<any>` | Titik masuk utama. Merutekan parameter ke `Scenario` yang tepat, memuat `Adapter` terkait, dan mengembalikan hasil eksekusi. |
| `loadScenario` | `async loadScenario(name: string): Promise<Scenario>` | Memuat dan cache scenario instance dari disk. |
| `unloadAll` | `async unloadAll(): Promise<void>` | Memicu hook `destroy()` pada seluruh instans aktif dan membersihkan registry. Wajib dipanggil pada fase *graceful shutdown*. |
| `findScenario` | `async findScenario(name: string): Promise<string>` | Mencari file scenario di semua search paths dan mengembalikan path lengkapnya. |

---

## Relasi dengan Komponen Lain

### [`CDPClient` (Dependency)](./README-CDPClient.md)
`ScenarioManager` menerima `CDPClient` melalui constructor. `CDPClient` menyediakan:
- Koneksi WebSocket ke browser
- Method `send()` untuk perintah CDP
- Event emitter untuk notifikasi browser
- Properti `scenariosPath` yang menentukan lokasi pencarian scenario

`ScenarioManager` **tidak** mengelola koneksi browser. Ia hanya mengonsumsi kemampuan yang disediakan `CDPClient`.

### `Scenario` (Managed Entity)
`Scenario` adalah unit orkestrasi logika bisnis tingkat tinggi yang mendefinisikan alur kerja abstrak untuk kategori tugas tertentu. `ScenarioManager`:
- Menemukan file `Scenario` berdasarkan nama dan search paths
- Menginstansiasi `Scenario` dengan menyuntikkan `CDPClient`
- Memuat semua `Adapter` yang berada di folder `adapters/` milik scenario tersebut
- Mendelegasikan eksekusi ke method `execute()` milik `Scenario`

### `Adapter` (Sub-Entity)
`Adapter` adalah implementasi konkret berorientasi situs yang diterjemahkan dari perintah abstrak `Scenario`. `ScenarioManager`:
- Memindai folder `adapters/` di dalam direktori scenario
- Memuat setiap file yang berakhiran `Adapter.js`
- Mendaftarkan adapter ke dalam `Scenario` melalui method `registerAdapter()`
- Adapter diinstansiasi dengan `CDPClient` yang sama seperti scenario induknya

### `Plugin` (Peer Component)
`Plugin` (seperti `ReadPlugin`) beroperasi di level yang berbeda dengan `Scenario`:
- **Plugin**: Menyediakan kemampuan generik (membaca DOM, intercept network) yang bisa digunakan oleh banyak scenario
- **Scenario**: Mengorkestrasikan plugin dan adapter untuk menyelesaikan tugas domain spesifik

`ScenarioManager` tidak mengelola plugin. Plugin dikelola langsung oleh `CDPClient` melalui `PluginManager`. Namun, `Scenario` dapat mengakses plugin yang aktif melalui `cdp.activePlugins.get('read')`.

---

## Pola Desain

1. **Service Locator**: Bertindak sebagai direktori terpusat di mana komponen lain dapat meminta eksekusi tugas tanpa mengetahui lokasi fisik file atau cara instansiasinya.
2. **Facade**: Menyembunyikan kompleksitas operasi file system (pencarian path, pembacaan direktori adapter, penanganan error ENOENT) di balik antarmuka API yang sederhana.
3. **Factory Method**: Mendelegasikan pembuatan instans `Scenario` dan `Adapter` ke kelas itu sendiri, mempertahankan prinsip Open/Closed.

---

## Catatan Implementasi

### Penggunaan `continue` pada `catch`
Pada method `findScenario()` dan `loadAdapters()`, blok `catch` menggunakan `continue` meskipun secara teknis redundant dalam `for` loop. Ini dilakukan secara sengaja untuk:
1. Kejelasan intent: Secara eksplisit menyatakan "abaikan error ini, coba alternatif berikutnya"
2. Konsistensi pola yang sama digunakan di tempat lain
3. Mencegah bug masa depan jika ada kode tambahan di bawah catch

### Search Paths Priority
Jika `scenariosPath` berisi multiple paths, scenario yang ditemukan di path pertama (prioritas lebih tinggi) akan digunakan. Path berikutnya hanya dicari jika scenario tidak ditemukan di path sebelumnya.