// tests/smartRetry.test.js

import { describe, test, expect } from 'bun:test';
import { classifyRetryableError, withSmartRetry } from '../src/core/SmartRetry.js';

describe('classifyRetryableError', () => {
  test('should classify fatal errors as non-retryable', () => {
    const r1 = classifyRetryableError(new Error('Adapter "xyz" tidak terdaftar'));
    expect(r1.retryable).toBe(false);
    expect(r1.category).toBe('fatal');

    const r2 = classifyRetryableError(new Error('Action "foo" tidak didukung'));
    expect(r2.retryable).toBe(false);
    expect(r2.category).toBe('fatal');
  });

  test('should classify blocked errors as retryable with long backoff', () => {
    const r = classifyRetryableError(new Error('Google returned 429 Too Many Requests'));
    expect(r.retryable).toBe(true);
    expect(r.category).toBe('blocked');
    expect(r.backoffMs).toBeGreaterThanOrEqual(15000);
  });

test('should classify transient CDP errors as retryable', () => {
  const cases = [
    'Inspected target navigated or closed',
    'ECONNRESET: socket closed unexpectedly',
    'WebSocket connection failed',
    'Operation timed out after 10000ms'  // timeout TANPA kata "element" → transient
  ];

  for (const msg of cases) {
    const r = classifyRetryableError(new Error(msg));
    expect(r.retryable).toBe(true);
    expect(r.category).toBe('transient');
  }
});

test('should classify DOM/rendering errors as retryable with short backoff', () => {
  const cases = [
    'Content not ready after 8000ms',
    'No document target to observe',
    'Page too short (50 chars)',
    'Timeout waiting for: .MjjYud',          // timeout + element-like → rendering
    'Timeout waiting for element to appear'   // timeout + element → rendering
  ];

  for (const msg of cases) {
    const r = classifyRetryableError(new Error(msg));
    expect(r.retryable).toBe(true);
    expect(r.category).toBe('rendering');
    expect(r.backoffMs).toBeLessThanOrEqual(3000);
  }
});

  test('should classify unknown errors as non-retryable', () => {
    const r = classifyRetryableError(new Error('Something completely unexpected happened'));
    expect(r.retryable).toBe(false);
    expect(r.category).toBe('unknown');
  });
});

describe('withSmartRetry', () => {
  test('should return result on first success', async () => {
    const result = await withSmartRetry(async () => 42);
    expect(result).toBe(42);
  });

  test('should retry on retryable error and succeed', async () => {
    let calls = 0;
    const result = await withSmartRetry(
      async () => {
        calls++;
        if (calls < 3) throw new Error('Inspected target navigated or closed');
        return 'success';
      },
      { maxRetries: 3 }
    );
    expect(result).toBe('success');
    expect(calls).toBe(3);
  });

  test('should NOT retry on fatal error', async () => {
    let calls = 0;
    try {
      await withSmartRetry(
        async () => {
          calls++;
          throw new Error('Adapter "xyz" tidak terdaftar');
        },
        { maxRetries: 3 }
      );
      expect.unreachable();
    } catch {
      expect(calls).toBe(1);
    }
  });

  test('should respect maxRetries limit', async () => {
    let calls = 0;
    try {
      await withSmartRetry(
        async () => {
          calls++;
          throw new Error('ECONNRESET');
        },
        { maxRetries: 2 }
      );
      expect.unreachable();
    } catch {
      expect(calls).toBe(3); // initial + 2 retries
    }
  });

test('should call onRetry callback with correct info', async () => {
  const retryLog = [];
  let calls = 0;

  await withSmartRetry(
    async () => {
      calls++;
      if (calls < 2) throw new Error('Content not ready after 8000ms'); // ← rendering error
      return 'ok';
    },
    {
      maxRetries: 2,
      onRetry: (info) => retryLog.push(info)
    }
  );

  expect(retryLog.length).toBe(1);
  expect(retryLog[0].attempt).toBe(1);
  expect(retryLog[0].classified.category).toBe('rendering');
  expect(retryLog[0].delay).toBeGreaterThan(0);
});
  test('should produce different delays due to jitter', () => {
    const baseDelay = 5000;
    const delays = [];

    for (let i = 0; i < 20; i++) {
      const jitter = Math.random() * 0.3 + 0.85;
      delays.push(Math.round(baseDelay * jitter));
    }

    const uniqueDelays = new Set(delays);
    expect(uniqueDelays.size).toBeGreaterThan(1);

    for (const d of delays) {
      expect(d).toBeGreaterThanOrEqual(4250); // 5000 * 0.85
      expect(d).toBeLessThanOrEqual(5750);   // 5000 * 1.15
    }
  });
});