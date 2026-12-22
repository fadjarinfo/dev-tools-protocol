// src/scenarios/adapters/GoogleAdapter.js
import SearchEngineAdapter from './SearchEngineAdapter.js';

export default class GoogleAdapter extends SearchEngineAdapter {
  static adapterName = 'google';
  static domains = ['google.com', 'google.co.id', 'google.co.uk'];

  getHomepageUrl() { return 'https://www.google.com'; }

  getSearchBoxSelector() {
    // Google menggunakan textarea (bukan input) di homepage, input di hasil
    return 'textarea[name="q"], input[name="q"]';
  }

  getResultsContainerSelector() {
    return '#main, #rso, [role="main"]';
  }

  getResultItemSelector() {
    // Struktur Google berubah berkala, ini pola paling stabil
    return '.MjjYud:has(h3):has(a[href])';
  }

  getNextPageSelector() {
    return '#pnnext, a[aria-label="Next"], td.b_navend a';
  }

  getValidationConfig() {
    return {
      resultsSelector: this.getResultsContainerSelector(),
      captchaSelectors: [
        'form[action*="captcha"]',
        '#challenge-form',
        '.g-recaptcha',
        'div[data-async-token]'
      ],
      errorIndicators: [
        'unusual traffic',
        'sorry',
        'blocked',
        'automated queries',
        'did not match any documents'
      ],
      minContentLength: 200
    };
  }

  getPaginationConfig() {
    return {
      maxResults: 10,
      maxPages: 1,
      resultsPerPage: 10,
      delayBetweenPages: { min: 3000, max: 7000 } // Google sangat sensitif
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
  
            const titleEl = el.querySelector('h3');
            const linkEl = el.querySelector('a[href]');
  
            // Skip non-result elements (filter pills, related searches, etc.)
            if (!titleEl || !linkEl) continue;
  
            const title = titleEl.textContent?.trim() || '';
            const url = linkEl.href || '';
  
            // Skip internal Google URLs
            if (!url || url.includes('/search?') || url.startsWith('javascript:')) continue;
            if (!title) continue;
  
            const snippetEl = el.querySelector(
              '[data-sncf], .VwiJCb, [style*="-webkit-line-clamp"], span.st'
            );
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
          const btn = document.querySelector('#pnnext');
          return !!(btn && btn.offsetParent !== null);
        })()
      `,
      returnByValue: true
    });
    return result.value || false;
  }
  
  async goToNextPage() {
    // Ambil URL halaman berikutnya dari href tombol
    const { result: nextUrlResult } = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const btn = document.querySelector('#pnnext');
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
  
    console.log(`   🔗 Navigating to next page: ${nextUrl.substring(0, 80)}...`);
  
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
  
  buildDirectUrl(query, options = {}) {
    const params = new URLSearchParams({
      q: query,
      hl: options.locale || 'id',
      gl: options.country || 'id',
      num: String(options.count || 10)
    });
    return `https://www.google.com/search?${params.toString()}`;
  }
}