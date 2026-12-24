// tests/content-intelligence/e2e.test.js

import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { join } from 'path';
import { homedir } from 'os';
import { readFileSync, unlinkSync, existsSync } from 'fs';
import { CDPClient } from '../../src/core/CDPClient.js';
import SearchEngineScenario from '../../src/scenarios/search/SearchEngineScenario.js';
import GoogleAdapter from '../../src/scenarios/search/adapters/GoogleAdapter.js';
import { fetchContent } from '../../src/content-intelligence/contentFetcher.js';
import { analyzeContent } from '../../src/content-intelligence/pipeline.js';
import { createExporter } from '../../src/exporters/index.js';

function isContentUrl(url) {
  const skipPatterns = [
    /google\.com\/goto/,
    /google\.com\/url\?/,
    /google\.com\/search\?/,
    /^javascript:/,
    /accounts\.google/,
    /support\.google/,
    /youtube\.com\/redirect/
  ];
  return !skipPatterns.some(p => p.test(url));
}

describe('End-to-End: Search → Fetch → Analyze', () => {
  let cdp;
  let browserProcess;
  let scenario;

  beforeAll(async () => {
    cdp = new CDPClient({ platform: 'termux' });
    browserProcess = await cdp.launchBrowser();

    scenario = new SearchEngineScenario(cdp);
    scenario.registerAdapter('google', new GoogleAdapter());
  }, 30000);

  afterAll(async () => {
    if (cdp && browserProcess) await cdp.close(browserProcess);
  }, 15000);

  test('should search, fetch, and analyze real content', async () => {
    const query = 'resep ikan bakar bumbu lengkap';
  
    const searchResult = await scenario.execute({
      engine: 'google',
      query,
      pagination: { maxResults: 5, maxPages: 1 }
    });
  
    expect(searchResult.success).toBe(true);
    expect(searchResult.totalResults).toBeGreaterThan(0);
  
    const targetUrl = searchResult.results[0].url;
    console.log(`   🔗 Target URL: ${targetUrl.substring(0, 80)}...`);
  
    const fetchResult = await fetchContent(targetUrl, { cdp });
    console.log(`   📄 Fetch: ${fetchResult.fetchMethod}, ${fetchResult.contentLength} chars, success=${fetchResult.success}`);
  
    expect(fetchResult.success).toBe(true);
    expect(fetchResult.contentLength).toBeGreaterThan(500);
  
    const analysis = analyzeContent(fetchResult.html, query);
  
    console.log(`   🔑 Keywords: [${analysis.keywords.join(', ')}]`);
    console.log(`   📊 Candidates: ${analysis.candidates.length}`);
  
    expect(analysis.keywords).toContain('ikan');
    expect(analysis.keywords).toContain('bakar');
    
    // ✅ WAJIB ada candidates — bukan optional
    expect(analysis.candidates.length).toBeGreaterThan(0);
  
    const winner = analysis.candidates[0];
    expect(winner.score).toBeGreaterThan(0);
  
    const totalElements =
      winner.structure.headings.length +
      winner.structure.paragraphs.length +
      winner.structure.lists.length;
    expect(totalElements).toBeGreaterThan(0);
  
    console.log(`   ✅ Winner: <${winner.tag}> score=${winner.score}, headings=${winner.structure.headings.length}, paragraphs=${winner.structure.paragraphs.length}, lists=${winner.structure.lists.length}`);
  }, 60000);
  
  test('should export analyzed content to JSON', async () => {
    const query = 'tutorial javascript async await';
  
    const searchResult = await scenario.execute({
      engine: 'google',
      query,
      pagination: { maxResults: 3, maxPages: 1 }
    });
    expect(searchResult.success).toBe(true);
  
    // ✅ Coba beberapa URL hingga ada yang berhasil di-fetch
    let fetchResult = null;
    for (const result of searchResult.results) {
      fetchResult = await fetchContent(result.url, { cdp });
      if (fetchResult.success) break;
    }
  
    expect(fetchResult).not.toBeNull();
    expect(fetchResult.success).toBe(true);
  
    const analysis = analyzeContent(fetchResult.html, query);
    expect(analysis.candidates.length).toBeGreaterThan(0);
  
    const outputPath = join(homedir(), 'tmp', 'e2e-analysis-export.json');
    const exporter = createExporter('json', analysis.candidates, {
      query: analysis.query,
      keywords: analysis.keywords,
      sourceUrl: fetchResult.url,
      fetchMethod: fetchResult.fetchMethod
    });
    const exported = await exporter.export(outputPath);
  
    expect(exported.count).toBeGreaterThan(0);
    expect(existsSync(outputPath)).toBe(true);
  
    const content = JSON.parse(readFileSync(outputPath, 'utf-8'));
    expect(content.results.length).toBe(analysis.candidates.length);
    expect(content.keywords).toEqual(analysis.keywords);
  
    console.log(`   📁 Exported ${exported.count} candidates to ${outputPath}`);
    unlinkSync(outputPath);
  }, 60000);
  
  test('should handle fetch failure gracefully', async () => {
    const query = 'test query';
  
    // Analyze dengan HTML kosong → graceful degradation
    const analysis = analyzeContent('', query);
    expect(analysis.keywords.length).toBeGreaterThan(0);
    expect(analysis.candidates).toEqual([]);
  
    // ✅ Gunakan IP non-routable (RFC 5737) — PASTI timeout/error
    const fetchResult = await fetchContent('http://192.0.2.1/page', {
      cdp,
      timeout: 5000
    });
    expect(fetchResult.success).toBe(false);
    expect(fetchResult.error).toBeDefined();
  
    // Pipeline tetap bisa jalan meskipun fetch gagal
    const analysisFromFailed = analyzeContent(fetchResult.html, query);
    expect(analysisFromFailed.candidates).toEqual([]);
  }, 30000);
});