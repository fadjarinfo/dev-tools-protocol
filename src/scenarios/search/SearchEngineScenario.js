// src/scenarios/search/SearchEngineScenario.js

import { humanType } from '../../helpers/humanType.js';
import { submitWithEnter } from '../../helpers/submitSearch.js';
import { waitForElement } from '../../helpers/waitForElement.js';
import { validateSearchResultPage } from '../../helpers/pageValidator.js';
import { classifyError } from '../../helpers/errorClassifier.js';
import { retryWithBackoff } from '../../helpers/retryWithBackoff.js';
import { RateLimiter } from '../../core/RateLimiter.js';
import { DEFAULT_RATE_LIMITS } from '../../config/rateLimits.js';
import { withSmartRetry, classifyRetryableError } from '../../core/SmartRetry.js';


export default class SearchEngineScenario {
  static scenarioName = 'search-engine';
  static description = 'Skenario pencarian web dengan dukungan multi-engine, pagination, dan anti-detection';
  static version = '1.0.0';
  static author = 'MCP Team';
  static capabilities = ['search', 'paginate', 'validate', 'extract'];

  constructor(cdp, options = {}) {
    this.cdp = cdp;
    this.adapters = new Map();

    // 🆕 Rate limiter — opt-in via options, default enabled
    const rateLimitConfig = options.rateLimits !== undefined
      ? options.rateLimits
      : DEFAULT_RATE_LIMITS;
    
    this.rateLimiter = rateLimitConfig ? new RateLimiter(rateLimitConfig) : null;

  }

  registerAdapter(name, adapter) {
    // ✅ Inject CDPClient ke adapter jika belum ada
    if (!adapter.cdp && this.cdp) {
      adapter.cdp = this.cdp;
    }
    this.adapters.set(name, adapter);
  }
  
  /**
   * Entry point utama - dipanggil oleh ScenarioManager.run()
   */
  async execute(params) {
    const { engine, query, action = 'search', pagination = {} } = params;
  
    // ✅ Handle non-search actions SEBELUM adapter lookup
    if (action === 'list-adapters') {
      const adapters = Array.from(this.adapters.entries()).map(([name, adapter]) => ({
        name,
        homepageUrl: adapter.getHomepageUrl?.() || '',
        resultsSelector: adapter.getResultsContainerSelector?.() || '',
        itemSelector: adapter.getResultItemSelector?.() || '',
        interactionMode: adapter.getInteractionMode?.() || 'searchbox'
      }));
  
      return {
        success: true,
        action: 'list-adapters',
        adapters
      };
    }
  
    // ✅ Handle unknown actions
    if (action !== 'search') {
      return {
        success: false,
        errorCategory: 'fatal',
        error: `Action "${action}" tidak didukung. Tersedia: search, list-adapters`
      };
    }
  
    // Adapter lookup HANYA untuk action 'search'
    const adapter = this.adapters.get(engine);
    if (!adapter) {
      return {
        success: false,
        errorCategory: 'fatal',
        error: `Adapter "${engine}" tidak terdaftar. Tersedia: ${Array.from(this.adapters.keys()).join(', ')}`
      };
    }
  
    return await this.performSearch(adapter, query, pagination);
  }
  
  async performSearch(adapter, query, userPagination = {}) {
    const t0 = Date.now();
    const log = (msg) => console.log(`   [${((Date.now() - t0) / 1000).toFixed(2)}s] ${msg}`);

    if (this.rateLimiter) {
      await this.rateLimiter.acquire(adapter.constructor.adapterName);
    }

    return withSmartRetry(async (attempt) => {
      // Jika retry setelah failure, pastikan browser masih hidup
      if (attempt > 0) {
        try {
          await this.cdp.send('Runtime.evaluate', { expression: '1+1', returnByValue: true });
        } catch {
          // Browser mati/crash → re-launch
          console.log(`   🔄 Browser disconnected on retry #${attempt}, reconnecting...`);
          await this.reconnectBrowser();
        }
      }
    const homepageUrl = adapter.getHomepageUrl?.() || 'https://www.google.com';
    // log(`Navigating to: ${homepageUrl}`);
    await this.cdp.send('Page.enable');
    await this.cdp.send('Page.navigate', { url: homepageUrl });
    await new Promise(r => this.cdp.once('Page.loadEventFired', r));
    // log(`${homepageUrl} loaded ✅`);
    
    const paginationConfig = { ...adapter.getPaginationConfig(), ...userPagination };
    const { maxResults, maxPages, delayBetweenPages } = paginationConfig;
    const warnings = [];
    let allResults = [];
    let currentPage = 1;
    let hasNext = true;
  
    let firstPageValidation;
    try {
      firstPageValidation = await retryWithBackoff(
        async () => {
          const mode = adapter.getInteractionMode();
          // log(`Mode: ${mode}`);
  
          if (mode === 'direct-url') {
            const url = adapter.buildDirectUrl(query);
            // log(`Navigating to: ${url.substring(0, 80)}`);
            await this.cdp.navigateAndValidate(url);
            // log('navigateAndValidate done');
          } else {
            const searchBoxSelector = adapter.getSearchBoxSelector();
            // log(`Typing into: ${searchBoxSelector}`);
            await humanType(this.cdp, searchBoxSelector, query);
            // log('humanType done');
          
            // 🆕 Pasang listener SEBELUM submit (agar tidak miss event)
            const navPromise = this.waitForNavigation(10000);
          
            // log('Submitting with Enter...');
            await submitWithEnter(this.cdp);
            // log('submitWithEnter done');
          
            // Tunggu event navigasi
            // log('Waiting for navigation event...');
            const newUrl = await navPromise;
            // log(`Navigation detected ✅ → ${newUrl.substring(0, 60)}`);
          }
          const resultsSelector = adapter.getResultsContainerSelector();
          // log(`Waiting for element: ${resultsSelector}`);
          await waitForElement(this.cdp, resultsSelector, 20000);
          // log('waitForElement RESOLVED ✅');
  
          // log('Waiting for content to render...');
          await this.waitForContentReady(8000);
          // log('Content ready ✅');
  
          // log('Validating page...');
          const validation = await validateSearchResultPage(this.cdp, adapter.getValidationConfig());
          // log(`Validation result: valid=${validation.valid}, reason=${validation.reason || 'none'}`);
  
          if (!validation.valid) {
            const classified = classifyError(validation, 'first_page');
            // log(`Error classified as: ${classified.category}, retryable=${classified.retryable}`);
            if (classified.retryable) {
              throw new Error(classified.reason);
            }
            return validation;
          }
          return validation;
        },
        {
          maxRetries: 2,
          baseDelayMs: 3000,
          onRetry: ({ attempt, delay, error }) => {
            log(`🔄 Retry #${attempt}: ${error} (wait ${Math.round(delay)}ms)`);
          }
        }
      );
    } catch (err) {
      log(`❌ FATAL: ${err.message}`);
      return {
        success: false,
        engine: adapter.constructor.adapterName,
        query,
        errorCategory: 'fatal',
        error: err.message
      };
    }

    // 🆕 Tunggu result items secara eksplisit
    const itemSelector = adapter.getResultItemSelector();
    try {
      await waitForElement(this.cdp, itemSelector, 8000);
    } catch {
      // Items tidak muncul → lanjutkan anyway, extractResults akan return []
    }
  
    
      // log(`First page validated. Extracting results (max: ${maxResults})...`);
      const firstResults = await adapter.extractResults(maxResults);
      // log(`Extracted ${firstResults.length} results from first page`);
      allResults.push(...firstResults);
    
      // Pagination loop (dengan tracing juga)
      while (hasNext && currentPage < maxPages && allResults.length < maxResults) {
        hasNext = await adapter.hasNextPage();
        log(`hasNextPage: ${hasNext}`);
        if (!hasNext) break;
    
        const delay = randomInt(delayBetweenPages.min, delayBetweenPages.max);
        log(`Waiting ${delay}ms before page ${currentPage + 1}...`);
        await sleep(delay);
    
        try {
          log('Clicking next page...');
          await adapter.goToNextPage();
          const resultsSelector = adapter.getResultsContainerSelector();
          await waitForElement(this.cdp, resultsSelector, 15000);
          log('goToNextPage done');
        } catch (err) {
          log(`⚠️ Navigation failed: ${err.message}`);
          warnings.push({ page: currentPage + 1, category: 'recoverable', message: `Navigation failed: ${err.message}` });
          break;
        }
    
        const resultsSelector = adapter.getResultsContainerSelector();
        try {
          log(`Waiting for results on page ${currentPage + 1}...`);
          await waitForElement(this.cdp, resultsSelector, 15000);
          log('waitForElement resolved for next page');
        } catch (err) {
          log(`⚠️ Timeout on page ${currentPage + 1}: ${err.message}`);
          warnings.push({ page: currentPage + 1, category: 'recoverable', message: `Timeout: ${err.message}` });
          break;
        }
    
        const pageValidation = await validateSearchResultPage(this.cdp, adapter.getValidationConfig());
        if (!pageValidation.valid) {
          const classified = classifyError(pageValidation, 'pagination');
          log(`Page ${currentPage + 1} invalid: ${classified.category} - ${classified.reason}`);
          if (classified.category === 'degraded') {
            warnings.push({ page: currentPage + 1, category: 'degraded', message: classified.reason });
            break;
          }
          if (classified.category === 'recoverable') {
            warnings.push({ page: currentPage + 1, category: 'recoverable', message: `${classified.reason} (skipped)` });
            continue;
          }
          return {
            success: false, engine: adapter.constructor.adapterName, query,
            errorCategory: 'fatal', error: classified.reason,
            partialResults: allResults, pagesVisited: currentPage
          };
        }
    
        const remaining = maxResults - allResults.length;
        const pageResults = await adapter.extractResults(remaining);
        log(`Page ${currentPage + 1}: ${pageResults.length} results`);
        allResults.push(...pageResults);
        currentPage++;
      }
    
      if (allResults.length > maxResults) allResults = allResults.slice(0, maxResults);
      allResults.forEach((item, idx) => { item.position = idx + 1; });
    
      // log(`✅ DONE: ${allResults.length} results in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
    
      return {
        success: allResults.length > 0,
        engine: adapter.constructor.adapterName,
        query,
        totalResults: allResults.length,
        pagesVisited: currentPage,
        hasNextPage: hasNext && currentPage < maxPages,
        results: allResults,
        warnings: warnings.length > 0 ? warnings : undefined,
        metadata: {
          paginationConfig,
          pageTitle: firstPageValidation.pageInfo?.title,
          pageUrl: firstPageValidation.pageInfo?.url,
          degradedByWarnings: warnings.length > 0
        }
      };
    },
    {
      maxRetries: 2,
      onRetry: ({ attempt, delay, classified }) => {
        console.log(`   🔄 Retry #${attempt}: [${classified.category}] ${classified.reason} (wait ${delay}ms)`);
      },
      onError: ({ attempt, classified }) => {
        console.log(`   ❌ Final failure after ${attempt + 1} attempts: [${classified.category}] ${classified.reason}`);
      }
    });
  }

  /**
   * Tunggu hingga halaman memiliki konten yang substansial
   * Menandakan JS hydration selesai dan results ter-render
   */
  async waitForContentReady(timeout = 8000) {
    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      const { result } = await this.cdp.send('Runtime.evaluate', {
        expression: 'document.body?.innerText?.length || 0',
        returnByValue: true
      });
      if (result.value > 500) return true;
      await new Promise(r => setTimeout(r, 300));
    }
    throw new Error(`Content not ready after ${timeout}ms`);
  }

  /**
   * Tunggu navigasi selesai menggunakan CDP event (bukan polling URL)
   * Page.frameNavigated fired tepat saat browser mulai load halaman baru
   */
  async waitForNavigation(timeout = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.cdp.removeListener('Page.frameNavigated', handler);
        reject(new Error(`Navigation timeout after ${timeout}ms`));
      }, timeout);
  
      const handler = (params) => {
        // Abaikan about:blank dan navigasi internal
        if (params.frame.url.includes('about:blank')) return;
        
        clearTimeout(timer);
        this.cdp.removeListener('Page.frameNavigated', handler);
        resolve(params.frame.url);
      };
  
      this.cdp.on('Page.frameNavigated', handler);
    });
  }
  
  /**
   * Tunggu hingga URL berubah dari halaman saat ini.
   * Menandakan browser sudah mulai navigasi ke halaman baru.
   * Tanpa ini, waitForElement bisa memasang observer di halaman lama.
   */
  async waitForUrlChange(previousUrl, timeout = 10000) {
    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      const { result } = await this.cdp.send('Runtime.evaluate', {
        expression: 'window.location.href',
        returnByValue: true
      });
      if (result.value !== previousUrl && !result.value.includes('about:blank')) {
        return result.value;
      }
      await new Promise(r => setTimeout(r, 200));
    }
    throw new Error(`URL did not change within ${timeout}ms`);
  }
  
  async getCurrentUrl() {
    const { result } = await this.cdp.send('Runtime.evaluate', {
      expression: 'window.location.href',
      returnByValue: true
    });
    return result.value;
  }
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}