// tests/proxySupport.test.js
import { describe, test, expect } from 'bun:test';
import { CDPClient } from '../src/core/CDPClient.js';

describe('Proxy Support', () => {

    describe('Constructor', () => {
        test('should store proxy when provided', () => {
            const cdp = new CDPClient({
                proxy: 'http://user:pass@proxy.example.com:8080',
                platform: 'desktop'
            });
            expect(cdp.proxy).toBe('http://user:pass@proxy.example.com:8080');
            expect(cdp.hasProxy()).toBe(true);
        });

        test('should default to null when no proxy provided', () => {
            const cdp = new CDPClient({ platform: 'desktop' });
            expect(cdp.proxy).toBeNull();
            expect(cdp.hasProxy()).toBe(false);
        });

        test('should treat empty string as no proxy', () => {
            const cdp = new CDPClient({ proxy: '', platform: 'desktop' });
            expect(cdp.proxy).toBeNull();
            expect(cdp.hasProxy()).toBe(false);
        });

        test('should support SOCKS5 proxy format', () => {
            const cdp = new CDPClient({
                proxy: 'socks5://10.0.0.1:1080',
                platform: 'desktop'
            });
            expect(cdp.proxy).toBe('socks5://10.0.0.1:1080');
            expect(cdp.hasProxy()).toBe(true);
        });
    });

    describe('getBrowserArgs', () => {
        test('should include --proxy-server when proxy configured', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'desktop'
            });
            const args = cdp.getBrowserArgs();
            expect(args).toContain('--proxy-server=http://proxy:8080');
        });

        test('should include --proxy-bypass-list when proxy configured', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'desktop'
            });
            const args = cdp.getBrowserArgs();
            expect(args).toContain('--proxy-bypass-list=localhost,127.0.0.1,<local>');
        });

        test('should NOT include proxy flags when no proxy', () => {
            const cdp = new CDPClient({ platform: 'desktop' });
            const args = cdp.getBrowserArgs();
            const hasProxyFlag = args.some(a => a.startsWith('--proxy-server'));
            const hasBypassFlag = args.some(a => a.startsWith('--proxy-bypass-list'));
            expect(hasProxyFlag).toBe(false);
            expect(hasBypassFlag).toBe(false);
        });

        test('should preserve existing args alongside proxy flags', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'desktop'
            });
            const args = cdp.getBrowserArgs(['--custom-flag']);
            expect(args).toContain('--proxy-server=http://proxy:8080');
            expect(args).toContain('--custom-flag');
            expect(args).toContain('--no-first-run');
        });

        test('should work with termux platform + proxy', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'termux',
                browserPath: '/data/data/com.termux/files/usr/bin/chromium'
            });
            const args = cdp.getBrowserArgs();
            expect(args).toContain('--proxy-server=http://proxy:8080');
            expect(args).toContain('--no-sandbox');
            expect(args).toContain('--disable-dev-shm-usage');
        });

        test('should handle proxy with authentication in URL', () => {
            const cdp = new CDPClient({
                proxy: 'http://admin:s3cret@192.168.1.100:3128',
                platform: 'desktop'
            });
            const args = cdp.getBrowserArgs();
            expect(args).toContain('--proxy-server=http://admin:s3cret@192.168.1.100:3128');
        });
    });

    describe('setProxy / getProxy', () => {
        test('should update proxy at runtime', () => {
            const cdp = new CDPClient({ platform: 'desktop' });
            expect(cdp.hasProxy()).toBe(false);

            cdp.setProxy('socks5://new-proxy:1080');
            expect(cdp.hasProxy()).toBe(true);
            expect(cdp.getProxy()).toBe('socks5://new-proxy:1080');
        });

        test('should rebuild browserArgs after setProxy', () => {
            const cdp = new CDPClient({ platform: 'desktop' });
            const argsBefore = cdp.getBrowserArgs();
            expect(argsBefore.some(a => a.startsWith('--proxy-server'))).toBe(false);

            cdp.setProxy('http://updated:9090');
            const argsAfter = cdp.getBrowserArgs();
            expect(argsAfter).toContain('--proxy-server=http://updated:9090');
        });

        test('should clear proxy when set to null', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'desktop'
            });
            expect(cdp.hasProxy()).toBe(true);

            cdp.setProxy(null);
            expect(cdp.hasProxy()).toBe(false);
            expect(cdp.getProxy()).toBeNull();

            const args = cdp.getBrowserArgs();
            expect(args.some(a => a.startsWith('--proxy-server'))).toBe(false);
        });

        test('should clear proxy when set to empty string', () => {
            const cdp = new CDPClient({
                proxy: 'http://proxy:8080',
                platform: 'desktop'
            });

            cdp.setProxy('');
            expect(cdp.hasProxy()).toBe(false);
        });

        test('should allow switching between proxy types', () => {
            const cdp = new CDPClient({
                proxy: 'http://http-proxy:8080',
                platform: 'desktop'
            });
            expect(cdp.getProxy()).toBe('http://http-proxy:8080');

            cdp.setProxy('socks5://socks-proxy:1080');
            expect(cdp.getProxy()).toBe('socks5://socks-proxy:1080');

            const args = cdp.getBrowserArgs();
            expect(args).toContain('--proxy-server=socks5://socks-proxy:1080');
            expect(args.some(a => a.includes('http-proxy'))).toBe(false);
        });
    });

    describe('Backward Compatibility', () => {
        test('should behave identically without proxy option', () => {
            const cdp = new CDPClient({ platform: 'desktop' });
            const args = cdp.getBrowserArgs();

            // Base args masih ada
            expect(args).toContain('--no-first-run');
            expect(args.some(a => a.startsWith('--remote-debugging-port='))).toBe(true);

            // Tidak ada proxy artifacts
            expect(cdp.proxy).toBeNull();
            expect(cdp.hasProxy()).toBe(false);
            expect(args.some(a => a.includes('proxy'))).toBe(false);
        });

        test('custom browserArgs still work without proxy', () => {
            const cdp = new CDPClient({
                browserArgs: ['--window-size=1280,720'],
                platform: 'desktop'
            });
            const args = cdp.getBrowserArgs();
            expect(args).toContain('--window-size=1280,720');
            expect(args.some(a => a.includes('proxy'))).toBe(false);
        });
    });
});