// tests/searchEngine.test.js
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { CDPClient } from '../src/core/CDPClient.js';
import SearchEngineScenario from '../src/scenarios/search/SearchEngineScenario.js';
import GoogleAdapter from '../src/scenarios/search/adapters/GoogleAdapter.js';
import { DuckDuckGoAdapter } from '../src/scenarios/search/adapters/DuckDuckGoAdapter.js';
import { BingAdapter } from '../src/scenarios/search/adapters/BingAdapter.js';
import GenericSearchAdapter from '../src/scenarios/search/adapters/GenericSearchAdapter.js';

import { join } from 'path';
import { homedir } from 'os';
import { readFileSync, unlinkSync, existsSync } from 'fs';
import { createExporter } from '../src/exporters/index.js';

describe('SearchEngineScenario', () => {
  const TEST_TIMEOUT = 60000;
  const HOOK_TIMEOUT = 60000;

  let cdp;
  let browserProcess;
  let scenario;

  beforeAll(async () => {
    cdp = new CDPClient({ platform: 'auto' });
    browserProcess = await cdp.launchBrowser();

    // Enable CDP domains sekali di setup
    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');

    scenario = new SearchEngineScenario(cdp);
    scenario.registerAdapter('google', new GoogleAdapter(cdp));
    scenario.registerAdapter('duckduckgo', new DuckDuckGoAdapter(cdp));
    scenario.registerAdapter('bing', new BingAdapter(cdp));
    scenario.registerAdapter('generic', new GenericSearchAdapter(cdp));
  }, HOOK_TIMEOUT);
8
  afterAll(async () => {
    if (cdp) await cdp.close(browserProcess);
  }, HOOK_TIMEOUT);

  test('output contract should always have required fields', async () => {
    // ✅ Gunakan engine yang sudah terbukti bekerja
    const result = await scenario.execute({
      engine: 'google',
      query: 'nodejs express',
      pagination: { maxResults: 3, maxPages: 1 }
    });
  
    // Required fields untuk SUCCESS response
    expect(result).toHaveProperty('success');
    expect(result).toHaveProperty('engine', 'google');
    expect(result).toHaveProperty('query', 'nodejs express');
    expect(result).toHaveProperty('totalResults');
    expect(result).toHaveProperty('pagesVisited');
    expect(result).toHaveProperty('hasNextPage');
    expect(result).toHaveProperty('results');
    expect(Array.isArray(result.results)).toBe(true);
  
    // Metadata structure
    expect(result).toHaveProperty('metadata');
    expect(result.metadata).toHaveProperty('paginationConfig');
    expect(result.metadata).toHaveProperty('pageTitle');
    expect(result.metadata).toHaveProperty('pageUrl');
  
    // Result item structure
    if (result.results.length > 0) {
      const first = result.results[0];
      expect(first).toHaveProperty('title');
      expect(first).toHaveProperty('url');
      expect(first).toHaveProperty('position');
      expect(typeof first.title).toBe('string');
      expect(typeof first.url).toBe('string');
      expect(typeof first.position).toBe('number');
      expect(first.position).toBe(1);
    }
  }, TEST_TIMEOUT);
  
  test('output contract should have correct error structure on failure', async () => {
    const result = await scenario.execute({
      engine: 'nonexistent-engine',
      query: 'test',
      pagination: { maxResults: 3, maxPages: 1 }
    });
  
    expect(result.success).toBe(false);
    expect(result).toHaveProperty('errorCategory', 'fatal');
    expect(result).toHaveProperty('error');
    expect(typeof result.error).toBe('string');
    expect(result.error).toContain('nonexistent-engine');
  }, TEST_TIMEOUT);
  
  test('should respect maxResults limit', async () => {
    const result = await scenario.execute({
      engine: 'google',
      query: 'web scraping',
      pagination: { maxResults: 3, maxPages: 1 }
    });
  
    // 🆕 DEBUG: Lihat full response saat fail
    if (!result.success) {
      console.log('[DEBUG] Failed result:', JSON.stringify(result, null, 2));
    }
  
    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(3);
  
    for (let i = 0; i < result.results.length; i++) {
      expect(result.results[i].position).toBe(i + 1);
    }
  }, TEST_TIMEOUT);  
  
  test('should return results for valid query', async () => {
    const result = await scenario.execute({
      engine: 'google',
      query: 'javascript tutorial',
      pagination: { maxResults: 5, maxPages: 1 }
    });

    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(5);
    expect(result.results[0]).toHaveProperty('title');
    expect(result.results[0]).toHaveProperty('url');
    expect(result.results[0].position).toBe(1);
  }, TEST_TIMEOUT);

  test('should respect maxResults limit', async () => {
    const result = await scenario.execute({
      engine: 'google',
      query: 'web scraping',
      pagination: { maxResults: 3, maxPages: 1 }
    });

    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(3);
  }, TEST_TIMEOUT);

  test('should handle pagination across multiple pages', async () => {
    const result = await scenario.execute({
      engine: 'google',
      query: 'machine learning',
      pagination: { maxResults: 15, maxPages: 2 }
    });

    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(15);
    expect(result.pagesVisited).toBeGreaterThanOrEqual(1);

    // Verifikasi position re-indexing benar
    for (let i = 0; i < result.results.length; i++) {
      expect(result.results[i].position).toBe(i + 1);
    }
  }, TEST_TIMEOUT);

  test('should return fatal error for unknown adapter', async () => {
    const result = await scenario.execute({
      engine: 'nonexistent',
      query: 'test'
    });

    expect(result.success).toBe(false);
    expect(result.errorCategory).toBe('fatal');
    expect(result.error).toContain('tidak terdaftar');
  }, TEST_TIMEOUT);

  test('should list available adapters', async () => {
    const result = await scenario.execute({ action: 'list-adapters' });

    expect(result.success).toBe(true);
    expect(result.action).toBe('list-adapters');
    expect(Array.isArray(result.adapters)).toBe(true);
    expect(result.adapters.length).toBeGreaterThanOrEqual(3);

    const names = result.adapters.map(a => a.name);
    expect(names).toContain('google');
    expect(names).toContain('duckduckgo');
    expect(names).toContain('generic');

    for (const adapter of result.adapters) {
      expect(adapter).toHaveProperty('name');
      expect(adapter).toHaveProperty('homepageUrl');
      expect(adapter).toHaveProperty('resultsSelector');
      expect(adapter).toHaveProperty('itemSelector');
    }
  }, TEST_TIMEOUT);

  test('output contract should always have required fields', async () => {
    const result = await scenario.execute({
      engine: 'google',
      query: 'nodejs',
      pagination: { maxResults: 3 }
    });

    expect(result).toHaveProperty('success');
    expect(result).toHaveProperty('engine');
    expect(result).toHaveProperty('query');

    if (result.success) {
      expect(result).toHaveProperty('totalResults');
      expect(result).toHaveProperty('results');
      expect(result).toHaveProperty('pagesVisited');
      expect(Array.isArray(result.results)).toBe(true);
    } else {
      expect(result).toHaveProperty('errorCategory');
      expect(result).toHaveProperty('error');
    }
  }, TEST_TIMEOUT);

  test('should return results from DuckDuckGo', async () => {
    const result = await scenario.execute({
      engine: 'duckduckgo',
      query: 'javascript tutorial',
      pagination: { maxResults: 5, maxPages: 1 }
    });
  
    // 🆕 DEBUG
    if (!result.success) {
      console.log('[DDG DEBUG] Failed:', JSON.stringify(result, null, 2));
    } else {
      console.log(`[DDG DEBUG] Success: ${result.totalResults} results`);
    }
  
    expect(result.success).toBe(true);
    expect(result.engine).toBe('duckduckgo');
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(5);
  }, TEST_TIMEOUT);

  test('should handle pagination for DuckDuckGo', async () => {
    const result = await scenario.execute({
      engine: 'duckduckgo',
      query: 'web scraping python',
      pagination: { maxResults: 15, maxPages: 2 }
    });
  
    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(15);
    expect(result.pagesVisited).toBeGreaterThanOrEqual(1);
  
    for (let i = 0; i < result.results.length; i++) {
      expect(result.results[i].position).toBe(i + 1);
    }
  }, TEST_TIMEOUT);


  test('should return results from Bing', async () => {
    const result = await scenario.execute({
      engine: 'bing',
      query: 'javascript tutorial',
      pagination: { maxResults: 5, maxPages: 1 }
    });
  
    // 🆕 DEBUG
    if (!result.success) {
      console.log('[BING DEBUG] Failed:', JSON.stringify(result, null, 2));
    } else {
      console.log(`[BING DEBUG] Success: ${result.totalResults} results`);
    }
  
    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.engine).toBe('bing');
  }, TEST_TIMEOUT);

  test('should handle pagination for Bing', async () => {
    const result = await scenario.execute({
      engine: 'bing',
      query: 'machine learning',
      pagination: { maxResults: 15, maxPages: 2 }
    });
  
    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
    expect(result.totalResults).toBeLessThanOrEqual(15);
    expect(result.pagesVisited).toBeGreaterThanOrEqual(1);
  
    // Verifikasi position re-indexing
    for (let i = 0; i < result.results.length; i++) {
      expect(result.results[i].position).toBe(i + 1);
    }
  }, TEST_TIMEOUT);

  test('should export search results to JSON file', async () => {
    // 1. Search
    const result = await scenario.execute({
      engine: 'google',
      query: 'nodejs express',
      pagination: { maxResults: 3, maxPages: 1 }
    });
  
    expect(result.success).toBe(true);
    expect(result.totalResults).toBeGreaterThan(0);
  
    // 2. Export (terpisah dari scenario)
    const outputPath = join(homedir(), 'tmp', 'integration-export.json');
    const exporter = createExporter('json', result.results, {
      engine: result.engine,
      query: result.query,
      pagesVisited: result.pagesVisited
    });
    const exported = await exporter.export(outputPath);
  
    expect(exported.count).toBe(result.totalResults);
  
    // 3. Verifikasi file
    const content = JSON.parse(readFileSync(outputPath, 'utf-8'));
    expect(content.results.length).toBe(result.totalResults);
    expect(content.engine).toBe('google');
    expect(content.query).toBe('nodejs express');
  
    unlinkSync(outputPath);
  }, TEST_TIMEOUT);

});