// src/core/SmartRetry.js

/**
 * Klasifikasi error untuk menentukan apakah retry layak dilakukan
 */
export function classifyRetryableError(error, context = 'search') {
  const msg = (error?.message || String(error)).toLowerCase();

  // Fatal: jangan pernah retry
  if (msg.includes('adapter') && (msg.includes('tidak terdaftar') || msg.includes('not registered'))) {
    return { retryable: false, category: 'fatal', reason: 'Unknown adapter' };
  }
  if (msg.includes('action') && (msg.includes('tidak didukung') || msg.includes('not supported'))) {
    return { retryable: false, category: 'fatal', reason: 'Unknown action' };
  }

  // Blocked/CAPTCHA: retry dengan backoff panjang
  if (msg.includes('captcha') || msg.includes('unusual traffic') ||
      msg.includes('blocked') || msg.includes('403') || msg.includes('429')) {
    return { retryable: true, category: 'blocked', backoffMs: 15000, reason: 'Rate limited or blocked' };
  }

  // ✅ Rendering/DOM: cek SEBELUM transient (lebih spesifik)
  // Keyword: element, content not ready, page too short, no document target, waiting for:
  if (msg.includes('content not ready') || msg.includes('page too short') ||
      msg.includes('no document target') || msg.includes('waiting for:') ||
      ((msg.includes('timeout') || msg.includes('timed out')) && msg.includes('element'))) {
    return { retryable: true, category: 'rendering', backoffMs: 3000, reason: 'Page not fully loaded' };
  }

  // ✅ Transient CDP/network: sisa timeout, navigated or closed, econnreset, websocket
  if (msg.includes('navigated or closed') || msg.includes('econnreset') ||
      msg.includes('econnrefused') || msg.includes('websocket') ||
      msg.includes('timeout') || msg.includes('timed out')) {
    return { retryable: true, category: 'transient', backoffMs: 5000, reason: 'Connection issue' };
  }

  // Unknown: jangan retry
  return { retryable: false, category: 'unknown', reason: msg.substring(0, 100) };
}

/**
 * Execute fungsi dengan smart retry + exponential backoff + jitter
 * @param {Function} fn - Async function yang menerima attempt number sebagai parameter
 * @param {Object} options - Konfigurasi retry
 * @returns {Promise<any>} Hasil dari fn jika berhasil
 */
export async function withSmartRetry(fn, options = {}) {
  const {
    maxRetries = 2,
    onRetry = null,
    onError = null
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      const classified = classifyRetryableError(err);

      if (!classified.retryable || attempt === maxRetries) {
        if (onError) onError({ attempt, error: err, classified });
        throw err;
      }

      // Exponential backoff + jitter (0.85x - 1.15x)
      const jitter = Math.random() * 0.3 + 0.85;
      const baseDelay = classified.backoffMs || 3000;
      const delay = Math.round(baseDelay * jitter * Math.pow(1.5, attempt));

      if (onRetry) onRetry({ attempt: attempt + 1, delay, classified, error: err });

      await new Promise(r => setTimeout(r, delay));
    }
  }

  throw lastError;
}