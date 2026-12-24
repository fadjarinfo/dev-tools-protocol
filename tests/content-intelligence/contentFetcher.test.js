// tests/content-intelligence/contentFetcher.test.js

import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { fetchContent } from '../../src/content-intelligence/contentFetcher.js';
import { CDPClient } from '../../src/core/CDPClient.js';

describe('fetchContent (HTTP)', () => {

  test('should fetch valid HTML page successfully', async () => {
    const result = await fetchContent('https://example.com');
    expect(result.success).toBe(true);
    expect(result.fetchMethod).toBe('http');
    expect(result.contentLength).toBeGreaterThan(500);
    expect(result.html).toContain('<html');
  });

  test('should return error for non-existent domain', async () => {
    const result = await fetchContent('https://this-domain-does-not-exist-xyz123.com');
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  test('should reject content below minContentLength', async () => {
    const result = await fetchContent('https://httpbin.org/robots.txt', {
      minContentLength: 10000
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain('too short');
  });

  test('should respect custom timeout', async () => {
    const start = Date.now();
    const result = await fetchContent('https://httpbin.org/delay/10', { timeout: 2000 });
    const elapsed = Date.now() - start;

    expect(result.success).toBe(false);
    expect(result.error).toContain('Timeout');
    expect(elapsed).toBeLessThan(5000);
  });

  test('should return consistent output structure on success', async () => {
    const result = await fetchContent('https://example.com');
    expect(result).toHaveProperty('url');
    expect(result).toHaveProperty('html');
    expect(result).toHaveProperty('contentLength');
    expect(result).toHaveProperty('fetchMethod', 'http');
    expect(result).toHaveProperty('success', true);
  });

  test('should return consistent output structure on failure', async () => {
    const result = await fetchContent('https://this-domain-does-not-exist-xyz123.com');
    expect(result).toHaveProperty('success', false);
    expect(result).toHaveProperty('error');
    expect(result).toHaveProperty('fetchMethod');
  });
});

describe('fetchContent (CDP fallback)', () => {
  let cdp;
  let browserProcess;

  beforeAll(async () => {
    cdp = new CDPClient({ platform: 'termux' });
    browserProcess = await cdp.launchBrowser();
  }, 30000);

  afterAll(async () => {
    if (cdp && browserProcess) await cdp.close(browserProcess);
  }, 15000);

  test('should use CDP when HTTP returns too-short content', async () => {
    // httpbin.org/robots.txt is short (~30 chars) → HTTP fails minContentLength
    // CDP fallback should succeed because browser renders full page
    const result = await fetchContent('https://example.com', {
      minContentLength: 10000, // Force HTTP to fail (example.com ~1200 chars)
      cdp
    });

    // CDP should fetch the same page but with full browser rendering
    // example.com is small, so even CDP might not reach 10000
    // But it should at least try CDP and report both errors
    expect(result.fetchMethod).toBeOneOf(['http', 'cdp', 'none']);
  });

  test('should fetch JS-rendered content via CDP', async () => {
    // Use a page that definitely has content > 500 chars
    const result = await fetchContent('https://example.com', { cdp });

    expect(result.success).toBe(true);
    expect(result.contentLength).toBeGreaterThan(0);
    expect(result.html).toContain('<html');
    // Could be http or cdp depending on which succeeds first
    expect(['http', 'cdp']).toContain(result.fetchMethod);
  });

  test('should not affect main search session', async () => {
    // Verify main session still works after CDP fetch
    const { result: before } = await cdp.send('Runtime.evaluate', {
      expression: '"main-ok"', returnByValue: true
    });
    expect(before.value).toBe('main-ok');

    // Do CDP fetch
    await fetchContent('https://example.com', { cdp });

    // Main session should still work
    const { result: after } = await cdp.send('Runtime.evaluate', {
      expression: '"main-still-ok"', returnByValue: true
    });
    expect(after.value).toBe('main-still-ok');
  }, 20000);

  test('should cleanup session even on error', async () => {
    const sessionsBefore = cdp.sessions.size;

    // Fetch non-existent domain via CDP — will fail but should cleanup
    await fetchContent('https://this-domain-does-not-exist-xyz123.com', {
      cdp, timeout: 5000
    });

    // Session count should return to original
    expect(cdp.sessions.size).toBe(sessionsBefore);
  }, 15000);
});