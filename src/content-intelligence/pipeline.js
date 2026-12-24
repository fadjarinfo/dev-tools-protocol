// src/content-intelligence/pipeline.js

import { extractKeywords } from './keywordExtractor.js';
import { selectCandidates } from './candidateSelector.js';
import { extractStructure } from './structuredExtractor.js';

/**
 * Content Intelligence Pipeline — orkestrasi end-to-end.
 *
 * @param {string} html - Raw HTML halaman
 * @param {string} query - Query string dari pengguna
 * @returns {{ query: string, keywords: string[], candidates: Array }}
 */
export function analyzeContent(html, query) {
  if (!query || typeof query !== 'string') {
    return { query: '', keywords: [], candidates: [] };
  }

  const keywords = extractKeywords(query);

  if (keywords.length === 0) {
    return { query, keywords: [], candidates: [] };
  }

  if (!html || typeof html !== 'string') {
    return { query, keywords, candidates: [] };
  }

  const rawCandidates = selectCandidates(html, keywords);

  const candidates = rawCandidates.map(candidate => ({
    tag: candidate.tag,
    score: candidate.score,
    textLength: candidate.textLength,
    depth: candidate.depth,
    textPreview: candidate.textPreview,
    structure: extractStructure(candidate.html)  // ✅ Pakai HTML fragment asli
  }));

  return { query, keywords, candidates };
}