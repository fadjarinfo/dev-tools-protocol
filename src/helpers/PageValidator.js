// src/helpers/PageValidator.js
export class PageValidator {
  constructor(cdp) {
    this.cdp = cdp;
  }

  /**
   * Validasi apakah halaman berhasil dimuat dan layak diekstrak
   * @param {string} expectedUrl - URL yang diminta
   * @returns {Promise<{valid: boolean, reason?: string}>}
   */
  async validate(expectedUrl) {
    // 1. Cek URL aktual vs yang diminta
    const { result: urlResult } = await this.cdp.send('Runtime.evaluate', {
      expression: 'window.location.href',
      returnByValue: true
    });
    const actualUrl = urlResult.value;

    // Untuk file://, pastikan path cocok (abaikan trailing slash)
    if (expectedUrl.startsWith('file://')) {
      const normalize = (u) => u.replace(/\/+$/, '').toLowerCase();
      if (normalize(actualUrl) !== normalize(expectedUrl)) {
        return {
          valid: false,
          reason: `URL mismatch: expected "${expectedUrl}", got "${actualUrl}"`
        };
      }
    }

    // 2. Cek document title
    const { result: titleResult } = await this.cdp.send('Runtime.evaluate', {
      expression: 'document.title',
      returnByValue: true
    });
    const title = titleResult.value?.trim() || '';

    const invalidTitles = [
      '', 'new tab', 'error', '404', 'not found',
      'file not found', 'cannot open file', 'about:blank'
    ];

    if (invalidTitles.some(t => title.toLowerCase().includes(t))) {
      return {
        valid: false,
        reason: `Invalid page title: "${title}"`
      };
    }

    // 3. Cek body memiliki konten
    const { result: bodyResult } = await this.cdp.send('Runtime.evaluate', {
      expression: 'document.body?.innerText?.trim().length || 0',
      returnByValue: true
    });

    if (bodyResult.value < 50) {
      return {
        valid: false,
        reason: `Page body too short (${bodyResult.value} chars), likely empty or error page`
      };
    }

    return { valid: true };
  }
}

/**
 * Validasi halaman hasil pencarian secara komprehensif
 * Cek CAPTCHA, error indicators, dan keberadaan results container
 * dalam SATU round-trip Runtime.evaluate
 *
 * @param {CDPClient} cdp
 * @param {object} config - Konfigurasi validasi dari adapter
 * @returns {Promise<{valid: boolean, reason?: string, pageInfo?: object}>}
 */
export async function validateSearchResultPage(cdp, config = {}) {
  const {
    resultsSelector = '#search',
    captchaSelectors = ['form[action*="captcha"]', '.g-recaptcha'],
    errorIndicators = ['404', '503', 'rate limit', 'blocked'],
    minContentLength = 100
  } = config;

  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        const info = {
          url: window.location.href,
          title: document.title,
          bodyLength: document.body?.innerText?.trim().length || 0,
          hasResults: !!document.querySelector('${resultsSelector}'),
          hasCaptcha: false,
          matchedCaptchaSelector: null,
          hasError: false,
          matchedErrorIndicator: null
        };

        const captchaSels = ${JSON.stringify(captchaSelectors)};
        for (const sel of captchaSels) {
          if (document.querySelector(sel)) {
            info.hasCaptcha = true;
            info.matchedCaptchaSelector = sel;
            break;
          }
        }

        const errorTerms = ${JSON.stringify(errorIndicators)};
        const lowerBody = (document.body?.innerText || '').toLowerCase();
        for (const term of errorTerms) {
          if (lowerBody.includes(term.toLowerCase())) {
            info.hasError = true;
            info.matchedErrorIndicator = term;
            break;
          }
        }

        return JSON.stringify(info);
      })()
    `,
    returnByValue: true
  });

  const pageInfo = JSON.parse(result.value);

  if (pageInfo.hasCaptcha) {
    return { valid: false, reason: `CAPTCHA detected (${pageInfo.matchedCaptchaSelector})`, pageInfo };
  }

  if (pageInfo.hasError) {
    return { valid: false, reason: `Error indicator: "${pageInfo.matchedErrorIndicator}"`, pageInfo };
  }

  if (!pageInfo.hasResults) {
    return { valid: false, reason: `Results container not found: ${resultsSelector}`, pageInfo };
  }

  if (pageInfo.bodyLength < minContentLength) {
    return { valid: false, reason: `Page too short (${pageInfo.bodyLength} chars)`, pageInfo };
  }

  return { valid: true, pageInfo };
}