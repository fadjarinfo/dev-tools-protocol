// src/content-intelligence/keywordExtractor.js

import { STOPWORDS } from './stopwords.js';

/**
 * Mengekstrak keywords dari query string.
 * 
 * Proses:
 * 1. Lowercase normalization
 * 2. Tokenisasi (split by non-alphanumeric, keep unicode letters)
 * 3. Filter single-char tokens
 * 4. Filter stopwords
 * 5. Deduplicate preserving first occurrence order
 * 
 * @param {string} query - Query string dari pengguna
 * @returns {string[]} Array of unique keywords, sorted by position in original query
 */
export function extractKeywords(query) {
  if (!query || typeof query !== 'string') return [];

  const normalized = query.toLowerCase().trim();
  
  // Tokenize: split by non-letter/non-digit characters
  // \p{L} = unicode letters (mendukung aksara non-Latin)
  // \d = digits
  const tokens = normalized.split(/[^\p{L}\d]+/u).filter(Boolean);

  const seen = new Set();
  const keywords = [];

  for (const token of tokens) {
    // Skip single-char tokens (kecuali digit seperti "5" dalam "5 bahan")
    if (token.length <= 1 && !/\d/.test(token)) continue;
    
    // Skip stopwords
    if (STOPWORDS.has(token)) continue;
    
    // Deduplicate preserving order
    if (seen.has(token)) continue;
    
    seen.add(token);
    keywords.push(token);
  }

  return keywords;
}