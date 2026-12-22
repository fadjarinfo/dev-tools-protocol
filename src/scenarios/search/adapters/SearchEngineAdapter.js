// src/scenarios/adapters/SearchEngineAdapter.js

export default class SearchEngineAdapter {
  static adapterName = 'base';

  constructor(cdp) {
    this.cdp = cdp;
  }

  /**
   * Selector untuk search box input
   */
  getSearchBoxSelector() {
    throw new Error('getSearchBoxSelector() must be implemented');
  }

  /**
   * Selector container hasil pencarian
   */
  getResultsContainerSelector() {
    throw new Error('getResultsContainerSelector() must be implemented');
  }

  /**
   * Selector untuk setiap item hasil individual
   */
  getResultItemSelector() {
    throw new Error('getResultItemSelector() must be implemented');
  }

  /**
   * Konfigurasi validasi halaman
   */
  getValidationConfig() {
    return {
      resultsSelector: this.getResultsContainerSelector(),
      captchaSelectors: ['form[action*="captcha"]', '.g-recaptcha'],
      errorIndicators: ['404', '503', 'rate limit', 'blocked'],
      minContentLength: 100
    };
  }

  /**
   * Ekstrak hasil pencarian dari DOM
   * Return format HARUS konsisten antar adapter:
   * [{ title, url, snippet, position }]
   * 
   * @param {number} maxResults - Batas jumlah hasil
   * @returns {Promise<Array>}
   */
  async extractResults(maxResults = 10) {
    throw new Error('extractResults() must be implemented');
  }

  /**
   * Build URL query langsung (escape hatch)
   */
  buildDirectUrl(query, options = {}) {
    throw new Error('buildDirectUrl() must be implemented');
  }

  /**
   * Mode interaksi: 'searchbox' | 'direct-url'
   */
  getInteractionMode() {
    return 'searchbox';
  }
}