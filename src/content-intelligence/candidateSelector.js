// src/content-intelligence/candidateSelector.js

import { parseHTML } from 'linkedom';

/**
 * Tag dan selector yang dianggap sebagai content container candidates.
 * Domain-agnostic: tidak ada hardcoded selector per situs.
 */
const CANDIDATE_TAGS = new Set(['article', 'section', 'main']);
const CANDIDATE_SELECTORS = '[role="main"]';

/**
 * Threshold minimum agar sebuah block dianggap candidate.
 * Mencegah navigation, sidebar, footer ter-pick sebagai konten.
 */
const MIN_TEXT_LENGTH = 300;
const MIN_CHILDREN = 2;

/**
 * Mengekstrak dan menskor candidate content blocks dari HTML.
 *
 * @param {string} html - Raw HTML string
 * @param {string[]} keywords - Array of keywords dari extractKeywords()
 * @returns {Array<{tag: string, textLength: number, score: number, depth: number, textPreview: string}>}
 */
export function selectCandidates(html, keywords) {
  if (!html || !keywords || keywords.length === 0) return [];

  const { document } = parseHTML(html);

  // 1. Kumpulkan semua candidate elements
  const candidates = [];
  collectCandidates(document.body, candidates, 0);

  if (candidates.length === 0) return [];

  // 2. Deduplicate nested candidates
  const deduplicated = deduplicateNested(candidates);

  // 3. Score setiap candidate
  const scored = deduplicated.map(candidate => ({
    tag: candidate.element.tagName.toLowerCase(),
    textLength: candidate.textLength,
    score: computeScore(candidate.textContent, keywords),
    depth: candidate.depth,
    textPreview: candidate.textContent.substring(0, 100).trim(),
    html: candidate.element.outerHTML  // 🆕 HTML fragment asli
  }));
  
  // 4. Filter yang score > 0 dan sort descending
  return scored
    .filter(c => c.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * Rekursif kumpulkan candidate elements dari DOM tree.
 */
function collectCandidates(node, results, depth) {
  if (!node || node.nodeType !== 1) return; // Skip non-element nodes

  const tagName = node.tagName?.toLowerCase();
  const isCandidateTag = CANDIDATE_TAGS.has(tagName);
  const isCandidateSelector = node.matches?.(CANDIDATE_SELECTORS);
  const isDiv = tagName === 'div';

  let isCandidate = isCandidateTag || isCandidateSelector;

  // Div hanya jadi candidate jika memenuhi threshold
  if (isDiv && !isCandidate) {
    const textContent = node.textContent || '';
    const childElementCount = node.children?.length || 0;
    if (textContent.length >= MIN_TEXT_LENGTH && childElementCount >= MIN_CHILDREN) {
      isCandidate = true;
    }
  }

  if (isCandidate) {
    const textContent = node.textContent || '';
    results.push({
      element: node,
      textContent,
      textLength: textContent.length,
      depth
    });
  }

  // Rekursi ke children
  for (const child of node.children || []) {
    collectCandidates(child, results, depth + 1);
  }
}

/**
 * Deduplicate nested candidates.
 * Jika parent dan child sama-sama candidate:
 * - Ambil child (lebih spesifik) jika child punya ≥50% text length parent
 * - Ambil parent jika child terlalu kecil (kemungkinan hanya sub-section)
 */
function deduplicateNested(candidates) {
  const result = [];

  for (let i = 0; i < candidates.length; i++) {
    const current = candidates[i];
    let dominated = false;

    // Cek apakah current didominasi oleh candidate lain (parent atau child)
    for (let j = 0; j < candidates.length; j++) {
      if (i === j) continue;
      const other = candidates[j];

      // Cek nesting: current adalah descendant dari other
      if (isDescendant(current.element, other.element)) {
        // Current adalah child dari other
        // Dominated jika child punya <50% text length parent
        if (current.textLength < other.textLength * 0.5) {
          dominated = true;
          break;
        }
      }

      // Cek nesting: other adalah descendant dari current
      if (isDescendant(other.element, current.element)) {
        // Other adalah child dari current
        // Current dominated jika child punya ≥50% text length parent
        if (other.textLength >= current.textLength * 0.5) {
          dominated = true;
          break;
        }
      }
    }

    if (!dominated) {
      result.push(current);
    }
  }

  return result;
}

/**
 * Cek apakah nodeA adalah descendant dari nodeB.
 */
function isDescendant(nodeA, nodeB) {
  let current = nodeA.parentElement;
  while (current) {
    if (current === nodeB) return true;
    current = current.parentElement;
  }
  return false;
}

/**
 * Hitung skor relevance berdasarkan keyword frequency.
 * Normalized per 1000 chars agar block panjang tidak selalu menang.
 *
 * @param {string} text - Text content dari candidate
 * @param {string[]} keywords - Array of keywords
 * @returns {number} Score (higher = more relevant)
 */
function computeScore(text, keywords) {
  if (!text || text.length === 0) return 0;

  const lowerText = text.toLowerCase();
  let totalMatches = 0;

  for (const keyword of keywords) {
    // Count occurrences (non-overlapping)
    let count = 0;
    let pos = 0;
    while ((pos = lowerText.indexOf(keyword, pos)) !== -1) {
      count++;
      pos += keyword.length;
    }
    totalMatches += count;
  }

  // Normalize per 1000 chars
  const normalizedScore = (totalMatches / text.length) * 1000;

  return Math.round(normalizedScore * 100) / 100; // 2 decimal places
}