// tests/core/cdpMultiSession.test.js
import { describe, test, expect, beforeAll, afterAll } from 'bun:test';
import { CDPClient } from '../../src/core/CDPClient.js';

describe('CDPClient Multi-Session', () => {
  let cdp;
  let browserProcess;

  beforeAll(async () => {
    cdp = new CDPClient({ platform: 'termux' });
    browserProcess = await cdp.launchBrowser();
  }, 30000);

  afterAll(async () => {
    if (cdp && browserProcess) await cdp.close(browserProcess);
  }, 15000);

  test('should create and close session without affecting main session', async () => {
    // Main session masih bisa send command
    const { result: before } = await cdp.send('Runtime.evaluate', {
      expression: '"main-ok"', returnByValue: true
    });
    expect(before.value).toBe('main-ok');
  
    // Create separate session
    const { sessionId, targetId } = await cdp.createSession('https://example.com');
    expect(sessionId).toBeTruthy();
    expect(targetId).toBeTruthy();
  
    // ✅ Tunggu halaman selesai load SEBELUM evaluate
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 10000); // Fallback 10s
      cdp.onSession(sessionId, 'Page.loadEventFired', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  
    // Session bisa receive command
    const { result } = await cdp.sendTo(sessionId, 'Runtime.evaluate', {
      expression: 'document.title', returnByValue: true
    });
    expect(result.value).toContain('Example');
  
    // Main session masih berfungsi setelah createSession
    const { result: after } = await cdp.send('Runtime.evaluate', {
      expression: '"main-still-ok"', returnByValue: true
    });
    expect(after.value).toBe('main-still-ok');
  
    // Close session
    await cdp.closeSession(sessionId);
  
    // Verify session removed
    expect(cdp.sessions.has(sessionId)).toBe(false);
  }, 20000);
  
  test('should handle onSession events correctly', async () => {
    const { sessionId } = await cdp.createSession('about:blank');

    let eventFired = false;
    cdp.onSession(sessionId, 'Page.loadEventFired', () => {
      eventFired = true;
    });

    await cdp.sendTo(sessionId, 'Page.navigate', { url: 'https://example.com' });

    // Wait for event
    await new Promise(r => setTimeout(r, 5000));
    expect(eventFired).toBe(true);

    await cdp.closeSession(sessionId);
  }, 15000);

  test('should reject sendTo for non-existent session', async () => {
    await expect(cdp.sendTo('fake-session-id', 'Runtime.evaluate', {
      expression: '1', returnByValue: true
    })).rejects.toThrow('not found');
  });

  test('closeSession should be idempotent', async () => {
    const { sessionId } = await cdp.createSession();
    await cdp.closeSession(sessionId);
    await cdp.closeSession(sessionId); // Should not throw
    expect(cdp.sessions.has(sessionId)).toBe(false);
  });

  test('DIAGNOSTIC: check if browser supports Target domain', async () => {
    // Buka browser-level WS
    const versionRes = await fetch(`${cdp.url}/json/version`);
    const { webSocketDebuggerUrl } = await versionRes.json();
  
    const browserWs = new WebSocket(webSocketDebuggerUrl);
    await new Promise(r => { browserWs.onopen = r; });
  
    let msgId = 1;
    const browserSend = (method, params = {}) => {
      const id = msgId++;
      return new Promise((resolve, reject) => {
        const handler = (event) => {
          const data = JSON.parse(event.data);
          if (data.id === id) {
            browserWs.removeEventListener('message', handler);
            data.error ? reject(new Error(data.error.message)) : resolve(data.result);
          }
        };
        browserWs.addEventListener('message', handler);
        browserWs.send(JSON.stringify({ id, method, params }));
      });
    };
  
    try {
      // Test 1: Read-only — harusnya selalu berhasil
      console.log('   📋 Testing Target.getTargets...');
      const targets = await browserSend('Target.getTargets');
      console.log(`   ✅ Target.getTargets OK: ${targets.targetInfos?.length || 0} targets`);
  
      // Test 2: Write — mungkin crash di Termux
      console.log('   🆕 Testing Target.createTarget...');
      const { targetId } = await browserSend('Target.createTarget', { url: 'about:blank' });
      console.log(`   ✅ Target.createTarget OK: ${targetId}`);
  
      // Cleanup
      await browserSend('Target.closeTarget', { targetId }).catch(() => {});
    } catch (err) {
      console.log(`   ❌ FAILED: ${err.message}`);
    } finally {
      browserWs.close();
    }
  }, 15000);

});