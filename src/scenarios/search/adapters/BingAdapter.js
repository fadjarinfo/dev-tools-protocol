// src/scenarios/adapters/BingAdapter.js
import SearchEngineAdapter from './SearchEngineAdapter.js';

export default class BingAdapter extends SearchEngineAdapter {
  static adapterName = 'bing';
  static domains = ['bing.com'];

  getHomepageUrl() { return 'https://www.bing.com'; }

  getSearchBoxSelector() {
    return '#sb_form_q, input[name="q"]';
  }

  getResultsContainerSelector() {
    return '#b_results';
  }

  getResultItemSelector() {
    return '#b_results > li.b_algo';
  }

  getNextPageSelector() {
    return 'a.sb_pagN, a[aria-label="Next page"]';
  }

  getValidationConfig() {
    return {
      resultsSelector: '#b_results',
      captchaSelectors: [
        '#turing_image',
        '.turing_question',
        'form[action*="verify"]'
      ],
      errorIndicators: [
        'there are no results for',
        'blocked',
        'unusual traffic'
      ],
      minContentLength: 150
    };
  }

  getPaginationConfig() {
    return {
      maxResults: 10,
      maxPages: 1,
      resultsPerPage: 10,
      delayBetweenPages: { min: 2000, max: 5000 }
    };
  }

  async extractResults(maxResults = 10) {
    const itemSelector = this.getResultItemSelector();

    const { result } = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const items = Array.from(
            document.querySelectorAll('${itemSelector}')
          ).slice(0, ${maxResults});

          return items.map((el, index) => {
            // Bing: h2 > a untuk title+url, p.caption untuk snippet
            const titleEl = el.querySelector('h2 a');
            const title = titleEl?.textContent?.trim() || '';
            const url = titleEl?.href || '';

            const snippetEl = el.querySelector(
              'p.b_lineclamp2, .b_caption p, p.caption'
            );
            const snippet = snippetEl?.textContent?.trim() || '';

            if (!title || !url) return null;

            return { title, url, snippet, position: index + 1 };
          }).filter(Boolean);
        })()
      `,
      returnByValue: true
    });

    return result.value || [];
  }

  buildDirectUrl(query, options = {}) {
    const params = new URLSearchParams({
      q: query,
      setlang: options.locale || 'id',
      count: String(options.count || 10)
    });
    return `https://www.bing.com/search?${params.toString()}`;
  }
}