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