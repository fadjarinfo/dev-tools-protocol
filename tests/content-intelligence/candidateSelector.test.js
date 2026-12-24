// tests/content-intelligence/candidateSelector.test.js

import { describe, test, expect } from 'bun:test';
import { selectCandidates } from '../../src/content-intelligence/candidateSelector.js';

// Helper: buat HTML sederhana untuk testing
function makeHTML(bodyContent) {
  return `<html><body>${bodyContent}</body></html>`;
}

describe('selectCandidates', () => {

  test('should return empty array for empty input', () => {
    expect(selectCandidates('', ['test'])).toEqual([]);
    expect(selectCandidates('<html><body></body></html>', [])).toEqual([]);
    expect(selectCandidates(null, null)).toEqual([]);
  });

  test('should identify article tag as candidate', () => {
    const html = makeHTML(`
      <article>
        <h2>Resep Ikan Bakar</h2>
        <p>Ikan bakar adalah masakan yang dibuat dengan cara membakar ikan di atas bara api. Bumbu yang digunakan sangat beragam tergantung daerah.</p>
        <p>Bahan-bahan yang diperlukan antara lain ikan segar, bumbu kuning, jeruk nipis, dan daun pisang untuk membungkus.</p>
      </article>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar', 'bumbu']);
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].tag).toBe('article');
    expect(results[0].score).toBeGreaterThan(0);
  });

  test('should identify section tag as candidate', () => {
    const html = makeHTML(`
      <section>
        <h3>Cara Membuat</h3>
        <p>Langkah pertama bersihkan ikan lalu lumuri dengan bumbu. Diamkan selama 30 menit agar bumbu meresap sempurna ke dalam daging ikan.</p>
        <p>Setelah itu bakar di atas bara api hingga matang merata. Jangan lupa dibalik agar kedua sisi matang sempurna.</p>
      </section>
    `);

    const results = selectCandidates(html, ['ikan', 'bumbu', 'bakar']);
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].tag).toBe('section');
  });

  test('should identify div with sufficient content as candidate', () => {
    const longText = 'Ikan bakar bumbu lengkap '.repeat(20); // >300 chars
    const html = makeHTML(`
      <div class="content">
        <h2>Resep</h2>
        <p>${longText}</p>
        <span>Extra child element</span>
      </div>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar']);
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].tag).toBe('div');
  });

  test('should NOT select small divs as candidates', () => {
    const html = makeHTML(`
      <div class="nav">Menu</div>
      <div class="sidebar"><p>Link 1</p></div>
      <article>
        <p>Konten utama yang cukup panjang tentang resep ikan bakar bumbu lengkap yang enak dan mudah dibuat di rumah.</p>
        <p>Tambahkan juga penjelasan tentang cara memilih ikan yang segar dan tips membakar yang benar agar hasilnya sempurna.</p>
      </article>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar']);
    // Nav dan sidebar harusnya tidak muncul
    const tags = results.map(r => r.tag);
    expect(tags).not.toContain('nav');
    // Article harusnya ada
    expect(tags).toContain('article');
  });

test('should score higher for more keyword matches', () => {
  const html = makeHTML(`
    <article id="relevant">
      <p>Ikan bakar bumbu ikan bakar resep ikan bakar lengkap</p>
      <p>Cara membuat ikan bakar yang enak dengan bumbu spesial</p>
    </article>
    <article id="less-relevant">
      <p>Ikan goreng juga enak tapi kali ini kita bahas masakan lain</p>
      <p>Bumbu untuk ikan goreng berbeda dengan bumbu bakar</p>
    </article>
  `);

  const results = selectCandidates(html, ['ikan', 'bakar', 'bumbu']);
  // Kedua article punya keyword → keduanya muncul
  expect(results.length).toBeGreaterThanOrEqual(2);
  // Relevant article harus punya score lebih tinggi
  expect(results[0].score).toBeGreaterThan(results[1].score);
});
  
  test('should normalize score by text length', () => {
    // Block pendek tapi dense keywords vs block panjang tapi sparse
    const shortDense = '<article>' + 'ikan bakar bumbu '.repeat(10) + '</article>'; // ~170 chars, 30 keyword matches
    const longSparse = '<article>' + 'konten umum tanpa keyword yang berarti '.repeat(20) + 'ikan bakar' + '</article>'; // ~760 chars, 2 matches

    const html = makeHTML(shortDense + longSparse);
    const results = selectCandidates(html, ['ikan', 'bakar', 'bumbu']);

    // Short dense harus menang karena normalized score lebih tinggi
    expect(results[0].score).toBeGreaterThan(results[1]?.score || 0);
  });

  test('should handle nested candidates with deduplication', () => {
    const html = makeHTML(`
      <article>
        <p>Intro artikel tentang ikan bakar yang cukup panjang untuk memenuhi threshold minimum karakter.</p>
        <section>
          <p>Bahan-bahan ikan bakar bumbu lengkap yang dibutuhkan untuk membuat masakan ini sangat mudah didapat.</p>
          <p>Langkah pembuatan ikan bakar juga sederhana dan bisa dilakukan oleh pemula di rumah.</p>
        </section>
        <p>Penutup artikel tentang tips menyajikan ikan bakar agar lebih nikmat dan menggugah selera makan.</p>
      </article>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar', 'bumbu']);
    // Tidak boleh ada duplikasi konten yang signifikan
    // Jumlah candidates harus reasonable (tidak 10+ untuk struktur sederhana)
    expect(results.length).toBeLessThanOrEqual(3);
  });

  test('should include textPreview in output', () => {
    const html = makeHTML(`
      <article>
        <p>Resep ikan bakar bumbu lengkap yang mudah dibuat di rumah dengan hasil yang memuaskan.</p>
        <p>Tips memilih ikan segar dan cara membakar yang benar agar matang merata.</p>
      </article>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar']);
    expect(results[0]).toHaveProperty('textPreview');
    expect(typeof results[0].textPreview).toBe('string');
    expect(results[0].textPreview.length).toBeLessThanOrEqual(100);
  });

  test('should return results sorted by score descending', () => {
    const html = makeHTML(`
      <section id="low"><p>Konten biasa saja tanpa banyak keyword relevan di sini.</p><p>Paragraf tambahan.</p></section>
      <section id="high"><p>Ikan bakar bumbu resep ikan bakar lengkap cara membuat ikan bakar enak.</p><p>Detail bumbu ikan bakar.</p></section>
      <section id="mid"><p>Cara memasak ikan dengan berbagai metode termasuk bakar dan goreng.</p><p>Tips memasak ikan.</p></section>
    `);

    const results = selectCandidates(html, ['ikan', 'bakar', 'bumbu']);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
    }
  });

});