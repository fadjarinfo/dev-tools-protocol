// tests/exporters.test.js
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { createExporter, listExportFormats } from '../src/exporters/index.js';
import { existsSync, unlinkSync, readFileSync } from 'fs';

const SAMPLE_RESULTS = [
  { position: 1, title: 'JavaScript Tutorial', url: 'https://w3schools.com/js', snippet: 'Learn JS basics' },
  { position: 2, title: 'MDN Web Docs', url: 'https://developer.mozilla.org', snippet: 'Comprehensive "docs" for web' },
  { position: 3, title: 'Test, with commas', url: 'https://example.com/a,b', snippet: 'Line1\nLine2' }
];

const SAMPLE_METADATA = {
  engine: 'google',
  query: 'javascript tutorial',
  pagesVisited: 1
};

const TEST_DIR = '~/tmp/export-test';

describe('Exporters', () => {

  test('should list available formats', () => {
    const formats = listExportFormats();
    expect(formats.length).toBeGreaterThanOrEqual(2);
    expect(formats.map(f => f.name)).toContain('json');
    expect(formats.map(f => f.name)).toContain('csv');
  });

  test('should throw on unknown format', () => {
    expect(() => createExporter('xml', [], {}))
      .toThrow('Unknown export format "xml"');
  });

  // --- JSON Tests ---

  test('JSON: should export valid JSON file', async () => {
    const path = `${TEST_DIR}/results.json`;
    const exporter = createExporter('json', SAMPLE_RESULTS, SAMPLE_METADATA);
    const result = await exporter.export(path);

    expect(result.count).toBe(3);
    expect(existsSync(path)).toBe(true);

    const parsed = JSON.parse(readFileSync(path, 'utf-8'));
    expect(parsed.totalResults).toBe(3);
    expect(parsed.engine).toBe('google');
    expect(parsed.results).toHaveLength(3);
    expect(parsed.results[0].title).toBe('JavaScript Tutorial');
    expect(parsed.exportedAt).toBeDefined();

    unlinkSync(path);
  });

  test('JSON: should handle empty results', async () => {
    const path = `${TEST_DIR}/empty.json`;
    const exporter = createExporter('json', [], SAMPLE_METADATA);
    const result = await exporter.export(path);

    expect(result.count).toBe(0);
    const parsed = JSON.parse(readFileSync(path, 'utf-8'));
    expect(parsed.results).toEqual([]);
    expect(parsed.totalResults).toBe(0);

    unlinkSync(path);
  });

  // --- CSV Tests ---

test('CSV: should export valid CSV file', async () => {
  const path = `${TEST_DIR}/results.csv`;
  const exporter = createExporter('csv', SAMPLE_RESULTS, SAMPLE_METADATA);
  const result = await exporter.export(path);

  expect(result.count).toBe(3);
  expect(existsSync(path)).toBe(true);

  const content = readFileSync(path, 'utf-8');

  // ✅ Parse CSV rows dengan memperhatikan quoted fields
  // Baris yang dimulai tanpa quote dan bukan kelanjutan dari quoted field = new row
  const rows = [];
  let currentRow = '';
  let inQuotes = false;

  for (const char of content) {
    if (char === '"') {
      inQuotes = !inQuotes;
      currentRow += char;
    } else if (char === '\n' && !inQuotes) {
      if (currentRow.trim().length > 0) {
        rows.push(currentRow);
      }
      currentRow = '';
    } else {
      currentRow += char;
    }
  }
  if (currentRow.trim().length > 0) {
    rows.push(currentRow);
  }

  expect(rows.length).toBe(4); // header + 3 data rows
  expect(rows[0]).toBe('position,title,url,snippet');
  expect(rows[1]).toContain('JavaScript Tutorial');

  unlinkSync(path);
});  
  test('CSV: should properly escape special characters', async () => {
    const path = `${TEST_DIR}/escape.csv`;
    const exporter = createExporter('csv', SAMPLE_RESULTS, SAMPLE_METADATA);
    await exporter.export(path);

    const content = readFileSync(path, 'utf-8');

    // Row 2: snippet contains double quotes → escaped as ""
    expect(content).toContain('"Comprehensive ""docs"" for web"');

    // Row 3: title contains comma → wrapped in quotes
    expect(content).toContain('"Test, with commas"');

    // Row 3: snippet contains newline → wrapped in quotes
    expect(content).toContain('"Line1\nLine2"');

    unlinkSync(path);
  });

  test('CSV: should handle empty results', async () => {
    const path = `${TEST_DIR}/empty.csv`;
    const exporter = createExporter('csv', [], SAMPLE_METADATA);
    const result = await exporter.export(path);

    expect(result.count).toBe(0);
    const lines = readFileSync(path, 'utf-8').trim().split('\n');
    expect(lines.length).toBe(1); // header only
    expect(lines[0]).toBe('position,title,url,snippet');

    unlinkSync(path);
  });
})