// tests/content-intelligence/keywordExtractor.test.js

import { describe, test, expect } from 'bun:test';
import { extractKeywords } from '../../src/content-intelligence/keywordExtractor.js';

describe('extractKeywords', () => {

  test('should extract keywords from normal Indonesian query', () => {
    const result = extractKeywords('resep ikan bakar bumbu lengkap');
    expect(result).toEqual(['resep', 'ikan', 'bakar', 'bumbu', 'lengkap']);
  });

test('should filter Indonesian stopwords', () => {
  const result = extractKeywords('cara membuat nasi goreng yang enak');
  // ✅ 'cara' dan 'membuat' dipertahankan (action verbs = intent signals)
  // ❌ 'yang' difilter (stopword murni)
  expect(result).toEqual(['cara', 'membuat', 'nasi', 'goreng', 'enak']);
  expect(result).not.toContain('yang');
});
  
  test('should extract keywords from English query', () => {
    const result = extractKeywords('javascript async await tutorial');
    expect(result).toEqual(['javascript', 'async', 'await', 'tutorial']);
  });

  test('should filter English stopwords', () => {
    const result = extractKeywords('how to make a simple web app');
    expect(result).toEqual(['make', 'simple', 'web', 'app']);
    expect(result).not.toContain('how');
    expect(result).not.toContain('to');
    expect(result).not.toContain('a');
  });

  test('should handle mixed ID-EN query', () => {
    const result = extractKeywords('tutorial react js untuk pemula');
    expect(result).toEqual(['tutorial', 'react', 'js', 'pemula']);
    expect(result).not.toContain('untuk');
  });

  test('should deduplicate preserving first occurrence order', () => {
    const result = extractKeywords('ikan bakar resep ikan bakar enak');
    expect(result).toEqual(['ikan', 'bakar', 'resep', 'enak']);
  });

  test('should be case insensitive', () => {
    const result = extractKeywords('RESEP Ikan Bakar BUMBULengkap');
    expect(result).toEqual(['resep', 'ikan', 'bakar', 'bumbulengkap']);
  });

  test('should handle special characters and punctuation', () => {
    const result = extractKeywords('resep: ikan bakar! (bumbu lengkap)');
    expect(result).toEqual(['resep', 'ikan', 'bakar', 'bumbu', 'lengkap']);
  });

  test('should skip single-char non-digit tokens', () => {
    const result = extractKeywords('a b c vitamin C 5 bahan');
    expect(result).toEqual(['vitamin', '5', 'bahan']);
  });

  test('should return empty array for all-stopwords query', () => {
    const result = extractKeywords('yang dan di dengan untuk');
    expect(result).toEqual([]);
  });

  test('should return empty array for empty/null input', () => {
    expect(extractKeywords('')).toEqual([]);
    expect(extractKeywords(null)).toEqual([]);
    expect(extractKeywords(undefined)).toEqual([]);
  });

  test('should preserve digits as meaningful tokens', () => {
    const result = extractKeywords('5 langkah mudah membuat kue');
    expect(result).toEqual(['5', 'langkah', 'mudah', 'membuat', 'kue']);
  });

test('should handle hyphenated words as separate tokens', () => {
  const result = extractKeywords('step-by-step guide machine-learning');
  // step-by-step → ['step', 'by', 'step'] → dedup → ['step', 'by'] → filter 'by' → ['step']
  // machine-learning → ['machine', 'learning']
  expect(result).toEqual(['step', 'guide', 'machine', 'learning']);
});

});