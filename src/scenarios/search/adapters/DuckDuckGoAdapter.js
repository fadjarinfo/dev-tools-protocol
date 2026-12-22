// src/scenarios/adapters/DuckDuckGoAdapter.js

export class DuckDuckGoAdapter {
  constructor(cdp) {
    this.cdp = cdp;
  }

  static get adapterName() { return 'duckduckgo'; }

  getHomepageUrl() {
    return 'https://duckduckgo.com';
  }

  getInteractionMode() {
    return 'searchbox';
  }

  getSearchBoxSelector() {
    return 'input[name="q"], #search_form_input_homepage';
  }

  getResultsContainerSelector() {
    return '.react-results--main, #links, .results--main';
  }

  getResultItemSelector() {
    // article lebih reliable daripada [data-testid] di Termux
    return 'article[data-testid="result"], article';
  }

  getPaginationConfig() {
    return {
      maxResults: 10,
      maxPages: 1, // DDG tidak punya pagination tradisional
      delayBetweenPages: { min: 2000, max: 4000 }
    };
  }

  getValidationConfig() {
    return {
      resultsSelector: this.getResultsContainerSelector(),
      captchaSelectors: ['#challenge-form', '.g-recaptcha'],
      errorIndicators: ['blocked', 'automated', 'captcha'],
      minContentLength: 300
    };
  }

  async extractResults(maxResults = 10) {
    const itemSelector = this.getResultItemSelector();
  
    // ✅ Tunggu result items muncul (DDG hydration lebih lambat dari Google)
    try {
      await this.cdp.send('Runtime.evaluate', {
        expression: `
          new Promise((resolve) => {
            const check = () => {
              const items = document.querySelectorAll('${itemSelector}');
              if (items.length > 0) return resolve(true);
  
              // Fallback: cek body length sebagai indikator render selesai
              if ((document.body?.innerText?.length || 0) > 2000) return resolve(false);
  
              setTimeout(check, 300);
            };
  
            // Timeout setelah 8 detik
            setTimeout(() => resolve(false), 8000);
            check();
          })
        `,
        awaitPromise: true,
        returnByValue: true,
        timeout: 10000
      });
    } catch {
      console.log('   ⚠️ DDG: Wait for items timed out');
      return [];
    }
  
    // ✅ Ekstrak results — SELALU return array
    try {
      const { result } = await this.cdp.send('Runtime.evaluate', {
        expression: `
          (() => {
            const allItems = document.querySelectorAll('${itemSelector}');
            const results = [];
  
            for (const el of allItems) {
              if (results.length >= ${maxResults}) break;
  
              const titleEl = el.querySelector('h2');
              const linkEl = el.querySelector('a[href]');
  
              if (!titleEl || !linkEl) continue;
  
              const title = titleEl.textContent?.trim() || '';
              const url = linkEl.href || '';
  
              // Skip internal DDG URLs dan URL kosong
              if (!url || !title) continue;
              if (url.includes('duckduckgo.com/') && !url.startsWith('http')) continue;
  
              const snippetEl = el.querySelector(
                '[data-result="snippet"], span.klSnCt, p, .result__snippet'
              );
              const snippet = snippetEl?.textContent?.trim() || '';
  
              results.push({ title, url, snippet, position: results.length + 1 });
            }
  
            return results;
          })()
        `,
        returnByValue: true
      });
  
      // ✅ GUARD: Pastikan selalu return array
      return Array.isArray(result?.value) ? result.value : [];
    } catch (err) {
      console.log(`   ⚠️ DDG extractResults error: ${err.message}`);
      return [];
    }
  }  
  
  async hasNextPage() {
    // DDG tidak punya pagination tradisional di Termux
    // Bisa dikembangkan nanti jika ada "Load More" button
    return false;
  }

  async goToNextPage() {
    throw new Error('DuckDuckGo does not support traditional pagination in this environment');
  }
}