// src/content-intelligence/structuredExtractor.js

import { parseHTML } from 'linkedom';

/**
 * Minimum text length agar paragraph dianggap bermakna.
 * Mencegah caption, label, dan navigasi pendek ter-extract sebagai konten.
 */
const MIN_PARAGRAPH_LENGTH = 30;

/**
 * Mengekstrak struktur konten dari HTML fragment secara domain-agnostic.
 *
 * @param {string} html - HTML fragment dari winning candidate block
 * @returns {{ headings: Array, lists: Array, paragraphs: Array, codeBlocks: Array, tables: Array }}
 */
export function extractStructure(html) {
  const empty = { headings: [], lists: [], paragraphs: [], codeBlocks: [], tables: [] };
  if (!html || typeof html !== 'string') return empty;

  const { document } = parseHTML(`<div id="__root__">${html}</div>`);
  const root = document.getElementById('__root__');
  if (!root) return empty;

  return {
    headings: extractHeadings(root),
    lists: extractLists(root),
    paragraphs: extractParagraphs(root),
    codeBlocks: extractCodeBlocks(root),
    tables: extractTables(root)
  };
}

/**
 * Extract h1-h4 headings with level and text.
 */
function extractHeadings(root) {
  const headings = [];
  const elements = root.querySelectorAll('h1, h2, h3, h4');

  for (const el of elements) {
    const text = el.textContent?.trim();
    if (!text) continue;

    const level = parseInt(el.tagName.charAt(1), 10);
    headings.push({ level, text });
  }

  return headings;
}

/**
 * Extract ul/ol lists with type and items.
 * Skip empty lists.
 */
function extractLists(root) {
  const lists = [];
  const elements = root.querySelectorAll('ul, ol');

  for (const el of elements) {
    // Skip nested lists (akan di-extract sebagai bagian dari parent list)
    if (el.parentElement?.tagName === 'LI') continue;

    const type = el.tagName.toLowerCase();
    const items = [];

    for (const li of el.querySelectorAll(':scope > li')) {
      const text = li.textContent?.trim();
      if (text) items.push(text);
    }

    if (items.length > 0) {
      lists.push({ type, items });
    }
  }

  return lists;
}

/**
 * Extract paragraphs with minimum length filter.
 * Skip paragraphs inside lists, tables, or code blocks (sudah di-extract terpisah).
 */
function extractParagraphs(root) {
  const paragraphs = [];
  const elements = root.querySelectorAll('p');

  for (const el of elements) {
    // Skip jika parent adalah list item, table cell, atau code block
    const parentTag = el.parentElement?.tagName;
    if (['LI', 'TD', 'TH', 'PRE', 'CODE'].includes(parentTag)) continue;

    const text = el.textContent?.trim();
    if (!text || text.length < MIN_PARAGRAPH_LENGTH) continue;

    paragraphs.push(text);
  }

  return paragraphs;
}

/**
 * Extract code blocks with optional language attribute.
 */
function extractCodeBlocks(root) {
  const codeBlocks = [];
  const elements = root.querySelectorAll('pre');

  for (const el of elements) {
    const codeEl = el.querySelector('code');
    const text = (codeEl || el).textContent?.trim();
    if (!text) continue;

    // Extract language dari class (e.g., "language-javascript", "lang-js")
    const className = (codeEl || el).className || '';
    const langMatch = className.match(/(?:language|lang)-(\w+)/);
    const language = langMatch ? langMatch[1] : null;

    codeBlocks.push({ language, text });
  }

  return codeBlocks;
}

/**
 * Extract tables with headers and rows separated.
 */
function extractTables(root) {
  const tables = [];
  const elements = root.querySelectorAll('table');

  for (const el of elements) {
    const headers = [];
    const rows = [];

    // Extract headers from thead or first tr with th elements
    const headerCells = el.querySelectorAll('thead th, tr:first-child th');
    for (const th of headerCells) {
      const text = th.textContent?.trim();
      if (text) headers.push(text);
    }

    // Extract body rows
    const bodyRows = el.querySelectorAll('tbody tr, tr');
    for (const tr of bodyRows) {
      // Skip jika row ini adalah header row (sudah di-extract)
      if (tr.querySelector('th') && !tr.querySelector('td')) continue;

      const cells = [];
      for (const td of tr.querySelectorAll('td')) {
        cells.push(td.textContent?.trim() || '');
      }

      if (cells.length > 0 && cells.some(c => c.length > 0)) {
        rows.push(cells);
      }
    }

    if (headers.length > 0 || rows.length > 0) {
      tables.push({ headers, rows });
    }
  }

  return tables;
}