// src/helpers/errorClassifier.js

/**
 * Klasifikasi error dari validasi halaman atau ekstraksi
 * @param {object} validationResult - Output dari validateSearchResultPage()
 * @param {string} context - Konteks terjadinya error ('first_page', 'pagination', 'extraction')
 * @returns {{ category: string, reason: string, retryable: boolean }}
 */
export function classifyError(validationResult, context = 'unknown') {
  const reason = validationResult?.error || validationResult?.reason || 'Unknown error';
  const lowerReason = reason.toLowerCase();

  // FATAL: Tidak ada jalan kembali
  if (lowerReason.includes('permanent ban') ||
      lowerReason.includes('account suspended') ||
      lowerReason.includes('invalid url') ||
      lowerReason.includes('browser crash')) {
    return { category: 'fatal', reason, retryable: false };
  }

  // RECOVERABLE: Bisa dicoba ulang
  if (lowerReason.includes('timeout') ||
      lowerReason.includes('network') ||
      lowerReason.includes('econnrefused') ||
      lowerReason.includes('503') ||
      lowerReason.includes('rate limit') ||
      lowerReason.includes('temporarily unavailable')) {
    return { category: 'recoverable', reason, retryable: true };
  }

  // DEGRADED: CAPTCHA atau konten tidak lengkap
  if (lowerReason.includes('captcha') ||
      lowerReason.includes('challenge') ||
      lowerReason.includes('unusual traffic') ||
      lowerReason.includes('results container not found') ||
      lowerReason.includes('page too short')) {
    return { category: 'degraded', reason, retryable: false };
  }

  // Default: degraded (aman)
  return { category: 'degraded', reason, retryable: false };
}