// tests/content-intelligence/structuredExtractor.test.js

import { describe, test, expect } from 'bun:test';
import { extractStructure } from '../../src/content-intelligence/structuredExtractor.js';

describe('extractStructure', () => {

  test('should return empty structure for empty input', () => {
    const result = extractStructure('');
    expect(result).toEqual({
      headings: [], lists: [], paragraphs: [], codeBlocks: [], tables: []
    });

    expect(extractStructure(null)).toEqual({
      headings: [], lists: [], paragraphs: [], codeBlocks: [], tables: []
    });
  });

  test('should extract headings with correct levels', () => {
    const html = `
      <h1>Judul Utama</h1>
      <h2>Sub Judul</h2>
      <h3>Bagian Kecil</h3>
      <h4>Detail</h4>
    `;

    const result = extractStructure(html);
    expect(result.headings).toEqual([
      { level: 1, text: 'Judul Utama' },
      { level: 2, text: 'Sub Judul' },
      { level: 3, text: 'Bagian Kecil' },
      { level: 4, text: 'Detail' }
    ]);
  });

  test('should skip empty headings', () => {
    const html = `<h2>Bahan-bahan</h2><h3></h3><h2>Cara Membuat</h2>`;
    const result = extractStructure(html);
    expect(result.headings.length).toBe(2);
    expect(result.headings.map(h => h.text)).toEqual(['Bahan-bahan', 'Cara Membuat']);
  });

  test('should extract unordered list with items', () => {
    const html = `
      <ul>
        <li>1 ekor ikan gurame</li>
        <li>2 sdm bumbu kuning</li>
        <li>Jeruk nipis secukupnya</li>
      </ul>
    `;

    const result = extractStructure(html);
    expect(result.lists.length).toBe(1);
    expect(result.lists[0].type).toBe('ul');
    expect(result.lists[0].items).toEqual([
      '1 ekor ikan gurame',
      '2 sdm bumbu kuning',
      'Jeruk nipis secukupnya'
    ]);
  });

  test('should extract ordered list', () => {
    const html = `
      <ol>
        <li>Bersihkan ikan</li>
        <li>Lumuri bumbu</li>
        <li>Bakar hingga matang</li>
      </ol>
    `;

    const result = extractStructure(html);
    expect(result.lists[0].type).toBe('ol');
    expect(result.lists[0].items.length).toBe(3);
  });

  test('should skip empty lists', () => {
    const html = `<ul></ul><ol><li>Satu-satunya item</li></ol>`;
    const result = extractStructure(html);
    expect(result.lists.length).toBe(1);
    expect(result.lists[0].items).toEqual(['Satu-satunya item']);
  });

  test('should extract paragraphs with minimum length filter', () => {
    const html = `
      <p>Pendek</p>
      <p>Ikan bakar bumbu kuning adalah masakan tradisional yang sangat populer di Indonesia dan cocok untuk acara keluarga.</p>
      <p>Tips memilih ikan segar: perhatikan insang berwarna merah cerah dan daging yang kenyal saat ditekan.</p>
    `;

    const result = extractStructure(html);
    // "Pendek" harus difilter (< 30 chars)
    expect(result.paragraphs.length).toBe(2);
    expect(result.paragraphs[0]).toContain('Ikan bakar bumbu kuning');
  });

  test('should not extract paragraphs inside list items', () => {
    const html = `
      <p>Paragraf pembuka yang cukup panjang untuk memenuhi threshold minimum karakter yang ditentukan.</p>
      <ul>
        <li><p>Item list dengan paragraf di dalamnya yang seharusnya tidak diekstrak terpisah.</p></li>
      </ul>
    `;

    const result = extractStructure(html);
    expect(result.paragraphs.length).toBe(1);
    expect(result.paragraphs[0]).toContain('Paragraf pembuka');
  });

  test('should extract code blocks with language', () => {
    const html = `
      <pre><code class="language-javascript">const greeting = "hello";
console.log(greeting);</code></pre>
    `;

    const result = extractStructure(html);
    expect(result.codeBlocks.length).toBe(1);
    expect(result.codeBlocks[0].language).toBe('javascript');
    expect(result.codeBlocks[0].text).toContain('const greeting');
  });

  test('should extract code blocks without language', () => {
    const html = `<pre><code>plain code here</code></pre>`;
    const result = extractStructure(html);
    expect(result.codeBlocks[0].language).toBeNull();
    expect(result.codeBlocks[0].text).toBe('plain code here');
  });

  test('should extract table with headers and rows', () => {
    const html = `
      <table>
        <thead>
          <tr><th>Nama</th><th>Harga</th></tr>
        </thead>
        <tbody>
          <tr><td>iPhone 16</td><td>Rp 15.000.000</td></tr>
          <tr><td>Samsung S24</td><td>Rp 13.500.000</td></tr>
        </tbody>
      </table>
    `;

    const result = extractStructure(html);
    expect(result.tables.length).toBe(1);
    expect(result.tables[0].headers).toEqual(['Nama', 'Harga']);
    expect(result.tables[0].rows).toEqual([
      ['iPhone 16', 'Rp 15.000.000'],
      ['Samsung S24', 'Rp 13.500.000']
    ]);
  });

  test('should handle complex mixed content', () => {
    const html = `
      <h2>Resep Ikan Bakar</h2>
      <p>Ikan bakar adalah masakan yang dibuat dengan cara membakar ikan di atas bara api dengan bumbu spesial yang meresap sempurna.</p>
      <h3>Bahan-bahan</h3>
      <ul>
        <li>1 ekor ikan gurame</li>
        <li>3 sdm bumbu kuning</li>
      </ul>
      <h3>Langkah Pembuatan</h3>
      <ol>
        <li>Bersihkan ikan dan lumuri jeruk nipis</li>
        <li>Oleskan bumbu merata ke seluruh permukaan ikan</li>
        <li>Bakar di atas bara api selama 20 menit hingga matang sempurna</li>
      </ol>
      <p>Sajikan dengan sambal terasi dan lalapan segar untuk hasil terbaik yang menggugah selera makan seluruh keluarga.</p>
    `;

    const result = extractStructure(html);
    expect(result.headings.length).toBe(3);
    expect(result.lists.length).toBe(2);
    expect(result.paragraphs.length).toBe(2);
    expect(result.codeBlocks.length).toBe(0);
    expect(result.tables.length).toBe(0);
  });
});