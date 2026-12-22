// src/helpers/retryWithBackoff.js

/**
 * Retry operasi dengan exponential backoff + jitter
 * @param {Function} fn - Async function yang akan di-retry
 * @param {object} options
 * @returns {Promise<any>}
 */
export async function retryWithBackoff(fn, options = {}) {
  const {
    maxRetries = 3,
    baseDelayMs = 1000,
    maxDelayMs = 10000,
    onRetry = null // Callback untuk logging/notifikasi
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;

      // Jangan retry jika sudah mencapai batas
      if (attempt >= maxRetries) break;

      // Hitung delay dengan jitter
      const exponentialDelay = baseDelayMs * Math.pow(2, attempt);
      const jitter = Math.random() * 500;
      const delay = Math.min(exponentialDelay + jitter, maxDelayMs);

      if (onRetry) {
        onRetry({
          attempt: attempt + 1,
          maxRetries,
          delay,
          error: err.message
        });
      }

      await new Promise(r => setTimeout(r, delay));
    }
  }

  throw lastError;
}