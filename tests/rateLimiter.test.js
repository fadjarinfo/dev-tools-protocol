// tests/rateLimiter.test.js

import { describe, test, expect } from 'bun:test';
import { RateLimiter } from '../src/core/RateLimiter.js';

describe('RateLimiter', () => {
  test('should allow requests within limit without delay', async () => {
    const limiter = new RateLimiter({ test: { rpm: 60 } });
    
    const start = Date.now();
    for (let i = 0; i < 5; i++) {
      await limiter.acquire('test');
    }
    const elapsed = Date.now() - start;
    
    // 5 request di limit 60 rpm seharusnya < 100ms
    expect(elapsed).toBeLessThan(100);
  });

  test('should throttle when limit exceeded', async () => {
    const limiter = new RateLimiter({ test: { rpm: 10 } });
    
    // Habiskan semua token
    for (let i = 0; i < 10; i++) {
      await limiter.acquire('test');
    }
    
    // Request ke-11 harus menunggu
    const start = Date.now();
    await limiter.acquire('test');
    const elapsed = Date.now() - start;
    
    // Harus menunggu ~6 detik (60000ms / 10 rpm)
    expect(elapsed).toBeGreaterThan(4000);
    expect(elapsed).toBeLessThan(8000);
  });

  test('should pass through when no limit configured', async () => {
    const limiter = new RateLimiter({});
    
    const start = Date.now();
    await limiter.acquire('unknown-engine');
    const elapsed = Date.now() - start;
    
    expect(elapsed).toBeLessThan(10);
  });

  test('should refill tokens over time', async () => {
    const limiter = new RateLimiter({ test: { rpm: 60 } });
    
    // Habiskan semua token
    for (let i = 0; i < 60; i++) {
      await limiter.acquire('test');
    }
    
    // Tunggu 1 detik → harusnya refill ~1 token
    await new Promise(r => setTimeout(r, 1100));
    
    const start = Date.now();
    await limiter.acquire('test');
    const elapsed = Date.now() - start;
    
    // Tidak perlu menunggu karena token sudah refill
    expect(elapsed).toBeLessThan(100);
  });

  test('should reset bucket correctly', async () => {
    const limiter = new RateLimiter({ test: { rpm: 5 } });
    
    // Habiskan semua token
    for (let i = 0; i < 5; i++) {
      await limiter.acquire('test');
    }
    
    // Reset → token kembali penuh
    limiter.reset('test');
    
    const start = Date.now();
    await limiter.acquire('test');
    const elapsed = Date.now() - start;
    
    expect(elapsed).toBeLessThan(10);
  });
});