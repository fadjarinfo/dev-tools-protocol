// tests/content-intelligence/pipeline.test.js

import { describe, test, expect } from 'bun:test';
import { analyzeContent } from '../../src/content-intelligence/pipeline.js';

function makeHTML(bodyContent) {
  return `<html><body>${bodyContent}</body></html>`;
}

describe('analyzeContent', () => {

  test('should return empty structure for invalid input', () => {
    expect(analyzeContent('', '')).toEqual({ query: '', keywords: [], candidates: [] });
    expect(analyzeContent(null, null)).toEqual({ query: '', keywords: [], candidates: [] });
    expect(analyzeContent('<html></html>', '')).toEqual({ query: '', keywords: [], candidates: [] });
  });

  test('should return empty candidates when no keywords extracted', () => {
    const result = analyzeContent('<html><body>Content</body></html>', 'yang dan di');
    expect(result.keywords).toEqual([]);
    expect(result.candidates).toEqual([]);
  });

  test('should run full pipeline end-to-end', () => {
    const html = makeHTML(`
      <article>
        <h2>Resep Ikan Bakar Bumbu Lengkap</h2>
        <p>Ikan bakar adalah masakan tradisional Indonesia yang dibuat dengan cara membakar ikan di atas bara api dengan bumbu spesial yang meresap sempurna ke dalam daging.</p>
        <h3>Bahan-bahan</h3>
        <ul>
          <li>1 ekor ikan gurame segar</li>
          <li>3 sdm bumbu kuning</li>
          <li>Jeruk nipis secukupnya</li>
        </ul>
        <h3>Cara Membuat</h3>
        <ol>
          <li>Bersihkan ikan dan lumuri jeruk nipis</li>
          <li>Oleskan bumbu merata ke seluruh permukaan</li>
          <li>Bakar selama 20 menit hingga matang sempurna</li>
        </ol>
        <p>Sajikan dengan sambal terasi dan lalapan segar untuk hasil terbaik yang menggugah selera makan seluruh keluarga di rumah.</p>
      </article>
    `);

    const result = analyzeContent(html, 'resep ikan bakar bumbu lengkap');

    // Verify top-level structure
    expect(result.query).toBe('resep ikan bakar bumbu lengkap');
    expect(result.keywords.length).toBeGreaterThan(0);
    expect(result.keywords).toContain('ikan');
    expect(result.keywords).toContain('bakar');

    // Verify candidates exist
    expect(result.candidates.length).toBeGreaterThanOrEqual(1);

    // Verify winning candidate has structure
    const winner = result.candidates[0];
    expect(winner.tag).toBe('article');
    expect(winner.score).toBeGreaterThan(0);
    expect(winner.structure).toBeDefined();
    expect(winner.structure.headings.length).toBeGreaterThanOrEqual(1);
    expect(winner.structure.lists.length).toBeGreaterThanOrEqual(1);
    expect(winner.structure.paragraphs.length).toBeGreaterThanOrEqual(1);
  });

  test('should preserve candidate sort order by score', () => {
    const html = makeHTML(`
      <section id="low">
        <p>Konten umum tentang ikan goreng dan masakan nusantara yang sangat beragam dan kaya akan cita rasa tradisional.</p>
        <p>Setiap daerah memiliki ciri khas kuliner unik termasuk bakar dan bumbu spesial.</p>
      </section>
      <article id="high">
        <h2>Ikan Bakar Spesial</h2>
        <p>Resep ikan bakar bumbu lengkap dengan cara membuat yang mudah dan hasil memuaskan untuk keluarga di rumah.</p>
        <p>Tips memilih ikan segar dan teknik membakar yang benar agar matang merata dan bumbu meresap sempurna.</p>
      </article>
    `);
  
    const result = analyzeContent(html, 'ikan bakar bumbu');
    expect(result.candidates.length).toBeGreaterThanOrEqual(2);
  
    // Candidates harus sorted descending by score
    for (let i = 1; i < result.candidates.length; i++) {
      expect(result.candidates[i - 1].score).toBeGreaterThanOrEqual(result.candidates[i].score);
    }
  });
  
  test('should include structure for every candidate', () => {
    const html = makeHTML(`
      <article>
        <h2>Judul Artikel</h2>
        <p>Paragraf pembuka yang cukup panjang untuk memenuhi threshold minimum karakter yang ditentukan oleh sistem.</p>
        <ul><li>Item satu</li><li>Item dua</li></ul>
      </article>
      <section>
        <h3>Sub Bagian</h3>
        <p>Paragraf tambahan yang menjelaskan detail lebih lanjut tentang topik yang sedang dibahas dalam artikel ini.</p>
      </section>
    `);

    const result = analyzeContent(html, 'artikel pembahasan');

    for (const candidate of result.candidates) {
      expect(candidate).toHaveProperty('structure');
      expect(candidate.structure).toHaveProperty('headings');
      expect(candidate.structure).toHaveProperty('lists');
      expect(candidate.structure).toHaveProperty('paragraphs');
      expect(candidate.structure).toHaveProperty('codeBlocks');
      expect(candidate.structure).toHaveProperty('tables');
    }
  });

  test('should handle HTML with no matching candidates gracefully', () => {
    const html = makeHTML(`
      <nav><a href="/">Home</a></nav>
      <footer><p>Copyright 2024</p></footer>
    `);

    const result = analyzeContent(html, 'resep ikan bakar');
    expect(result.keywords.length).toBeGreaterThan(0);
    expect(result.candidates).toEqual([]);
  });
});