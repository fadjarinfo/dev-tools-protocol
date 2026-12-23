// src/scenarios/adapters/BingAdapter.js
import SearchEngineAdapter from './SearchEngineAdapter.js';

export class BingAdapter extends SearchEngineAdapter {
  static adapterName = 'bing';

  getHomepageUrl() {
    return 'https://www.bing.com';
  }

  getSearchBoxSelector() {
    return '#sb_form_q, input[name="q"]';
  }

  getInteractionMode() {
    return 'searchbox';
  }

  getResultsContainerSelector() {
    return '#b_results, .b_algo';
  }

  getResultItemSelector() {
    return '.b_algo';
  }

  getPaginationConfig() {
    return {
      maxResults: 10,
      maxPages: 3,
      resultsPerPage: 10,
      delayBetweenPages: { min: 3000, max: 7000 }
    };
  }

  getValidationConfig() {
    return {
      resultsSelector: this.getResultsContainerSelector(),
      captchaSelectors: ['#turing_image', '.captcha'],
      errorIndicators: ['blocked', 'unusual traffic', 'sorry'],
      minContentLength: 200
    };
  }

  async extractResults(maxResults = 10) {
    const itemSelector = this.getResultItemSelector();

    const { result } = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const allItems = document.querySelectorAll('${itemSelector}');
          const results = [];

          for (const el of allItems) {
            if (results.length >= ${maxResults}) break;

            // Bing pakai h2, bukan h3 seperti Google
            const titleEl = el.querySelector('h2');
            const linkEl = el.querySelector('a[href]');

            if (!titleEl || !linkEl) continue;

            const title = titleEl.textContent?.trim() || '';
            let url = linkEl.href || '';

            // Skip internal Bing redirect/ck URLs jika tidak ada URL asli
            // Tapi tetap ambil karena kadang ini satu-satunya URL yang tersedia
            if (!url || url.startsWith('javascript:')) continue;
            if (!title) continue;

            // Snippet: .b_caption atau p di dalam b_algo
            const snippetEl = el.querySelector('.b_caption, .b_lineclamp2, p');
            const snippet = snippetEl?.textContent?.trim() || '';

            results.push({ title, url, snippet, position: results.length + 1 });
          }

          return results;
        })()
      `,
      returnByValue: true
    });

    return result.value || [];
  }

  async hasNextPage() {
    const { result } = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const btn = document.querySelector('a.sb_pagN');
          return !!(btn && btn.offsetParent !== null);
        })()
      `,
      returnByValue: true
    });
    return result.value || false;
  }

  async goToNextPage() {
    // Ambil URL dari href tombol Next — sama seperti strategi Google
    const { result: nextUrlResult } = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const btn = document.querySelector('a.sb_pagN');
          if (!btn) throw new Error('Next page button not found');
          return btn.href || '';
        })()
      `,
      returnByValue: true
    });

    const nextUrl = nextUrlResult.value;
    if (!nextUrl) {
      throw new Error('Next page button has no href');
    }

    // Navigate langsung via CDP — lebih reliable daripada synthetic click
    await this.cdp.send('Page.navigate', { url: nextUrl });

    // Tunggu halaman baru load
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.cdp.removeListener('Page.loadEventFired', handler);
        reject(new Error('Next page load timeout'));
      }, 15000);

      const handler = () => {
        clearTimeout(timer);
        this.cdp.removeListener('Page.loadEventFired', handler);
        resolve();
      };

      this.cdp.on('Page.loadEventFired', handler);
    });

    // Buffer untuk JS hydration
    await new Promise(r => setTimeout(r, 1500));
  }
}