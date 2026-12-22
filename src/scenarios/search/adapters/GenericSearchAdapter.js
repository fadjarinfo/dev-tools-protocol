// src/scenarios/adapters/GenericSearchAdapter.js
import SearchEngineAdapter from './SearchEngineAdapter.js';

export default class GenericSearchAdapter extends SearchEngineAdapter {
  static adapterName = 'generic';

  getSearchBoxSelector() {
    return 'input[type="search"], input[name="q"], input[name="query"], form[role="search"] input';
  }

  getResultsContainerSelector() {
    return '#search, #results, .search-results, [role="main"]';
  }

  getResultItemSelector() {
    return 'article, .result, .search-result, li.g';
  }

  getValidationConfig() {
    return {
      ...super.getValidationConfig(),
      // Generic adapter lebih toleran
      minContentLength: 50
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
            // Coba berbagai pola umum untuk judul
            const titleEl = el.querySelector('h2, h3, .title, a');
            const title = titleEl?.textContent?.trim() || '';

            // URL dari link pertama atau href atribut
            const linkEl = el.querySelector('a[href]');
            const url = linkEl?.href || '';

            // Snippet dari paragraf atau teks non-heading
            const snippetEl = el.querySelector('p, .snippet, .description, span:not(.title)');
            const snippet = snippetEl?.textContent?.trim() || '';

            return { title, url, snippet, position: index + 1 };
          }).filter(item => item.title && item.url);
        })()
      `,
      returnByValue: true
    });

    return result.value || [];
  }

  buildDirectUrl(query, options = {}) {
    const baseUrl = options.baseUrl || 'https://www.google.com/search';
    const params = new URLSearchParams({ q: query, ...options.params });
    return `${baseUrl}?${params.toString()}`;
  }
}