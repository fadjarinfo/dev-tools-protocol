// src/content-intelligence/contentFetcher.js

const DEFAULT_MIN_CONTENT_LENGTH = 500;
const DEFAULT_TIMEOUT_MS = 15000;
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

/**
 * Pola URL yang HARUS di-fetch via CDP karena HTTP tidak bisa resolve redirect dengan benar.
 * Google membungkus hasil search dalam redirect wrapper yang menghasilkan interstitial page
 * saat diakses via HTTP fetch, bukan konten asli situs target.
 */
const FORCE_CDP_PATTERNS = [
  /google\.com\/goto/,
  /google\.com\/url\?/,
  /google\.com\/redirect/
];

/**
 * Cek apakah URL memerlukan CDP fetch (skip HTTP entirely).
 * @param {string} url
 * @returns {boolean}
 */
function requiresCdp(url) {
  return FORCE_CDP_PATTERNS.some(p => p.test(url));
}

/**
 * Fetch HTML dari URL dengan hybrid strategy:
 * - URL redirect Google → CDP first (HTTP tidak berguna)
 * - URL biasa → HTTP first, CDP fallback jika gagal/terlalu pendek
 *
 * @param {string} url - URL halaman konten
 * @param {object} options
 * @param {number} options.minContentLength - Minimum chars agar dianggap valid (default: 500)
 * @param {number} options.timeout - Timeout per attempt dalam ms (default: 15000)
 * @param {CDPClient} options.cdp - CDPClient instance untuk CDP fallback (optional)
 * @returns {Promise<{url: string, html: string, contentLength: number, fetchMethod: string, success: boolean, error?: string}>}
 */
export async function fetchContent(url, options = {}) {
  const {
    minContentLength = DEFAULT_MIN_CONTENT_LENGTH,
    timeout = DEFAULT_TIMEOUT_MS,
    cdp = null
  } = options;

  // ✅ URL redirect Google → skip HTTP, langsung CDP
  if (cdp && requiresCdp(url)) {
    const cdpResult = await tryCdpFetch(cdp, url, timeout);

    if (cdpResult.success && cdpResult.contentLength >= minContentLength) {
      return {
        url, html: cdpResult.html, contentLength: cdpResult.contentLength,
        fetchMethod: 'cdp', success: true
      };
    }

    return {
      url, html: '', contentLength: 0, fetchMethod: 'cdp', success: false,
      error: cdpResult.error || 'CDP fetch failed for redirect URL'
    };
  }

  // Normal flow: HTTP first
  const httpResult = await tryHttpFetch(url, timeout);

  if (httpResult.success && httpResult.contentLength >= minContentLength) {
    return {
      url, html: httpResult.html, contentLength: httpResult.contentLength,
      fetchMethod: 'http', success: true
    };
  }

  // CDP fallback jika tersedia
  if (cdp) {
    const cdpResult = await tryCdpFetch(cdp, url, timeout);

    if (cdpResult.success && cdpResult.contentLength >= minContentLength) {
      return {
        url, html: cdpResult.html, contentLength: cdpResult.contentLength,
        fetchMethod: 'cdp', success: true
      };
    }

    // Keduanya gagal
    return {
      url, html: '', contentLength: 0, fetchMethod: 'none', success: false,
      error: `HTTP: ${httpResult.error || 'too short'}, CDP: ${cdpResult.error || 'failed'}`
    };
  }

  // HTTP gagal/terlalu pendek, tidak ada CDP fallback
  return {
    url, html: httpResult.html || '', contentLength: httpResult.contentLength || 0,
    fetchMethod: 'http', success: false,
    error: httpResult.error || `Content too short (${httpResult.contentLength} < ${minContentLength})`
  };
}

/**
 * HTTP fetch dengan timeout dan user-agent realistis.
 */
async function tryHttpFetch(url, timeoutMs) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
      },
      redirect: 'follow'
    });

    clearTimeout(timer);

    if (!response.ok) {
      return { success: false, html: '', contentLength: 0, error: `HTTP ${response.status}` };
    }

    const html = await response.text();
    return { success: true, html, contentLength: html.length };
  } catch (err) {
    return {
      success: false, html: '', contentLength: 0,
      error: err.name === 'AbortError' ? `Timeout after ${timeoutMs}ms` : err.message
    };
  }
}

/**
 * CDP fallback via multi-session.
 * Buat tab baru independen → navigate → tunggu load → extract HTML → cleanup.
 * Tidak mengganggu search session utama.
 */
async function tryCdpFetch(cdp, url, timeoutMs) {
  let sessionId = null;

  try {
    // Create separate session
    const session = await cdp.createSession(url);
    sessionId = session.sessionId;

    // Wait for Page.loadEventFired dengan timeout
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`CDP load timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      cdp.onSession(sessionId, 'Page.loadEventFired', () => {
        clearTimeout(timer);
        resolve();
      });
    });

    // Extract full HTML
    const { result } = await cdp.sendTo(sessionId, 'Runtime.evaluate', {
      expression: 'document.documentElement.outerHTML',
      returnByValue: true
    });

    const html = result.value || '';
    return { success: html.length > 0, html, contentLength: html.length };
  } catch (err) {
    return { success: false, html: '', contentLength: 0, error: err.message };
  } finally {
    // Always cleanup session
    if (sessionId) {
      await cdp.closeSession(sessionId).catch(() => {});
    }
  }
}