// exp/debug-pagination.js
import { CDPClient } from '../src/core/CDPClient.js';
import { humanType } from '../src/helpers/humanType.js';
import { submitWithEnter } from '../src/helpers/submitSearch.js';

const cdp = new CDPClient({
  // browserPath: '/data/data/com.termux/files/usr/bin/chromium',
  platform: 'termux'
});

const browserProcess = await cdp.launchBrowser();

try {
  await cdp.send('Page.enable');
  
  // Listen navigation events
  cdp.on('Page.frameNavigated', (p) => console.log(`🔄 frameNavigated: ${p.frame.url.substring(0, 80)}`));
  cdp.on('Page.navigatedWithinDocument', (p) => console.log(`🔄 navigatedWithinDocument: ${p.url.substring(0, 80)}`));

  // Search
  await cdp.send('Page.navigate', { url: 'https://www.google.com' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 2000));

  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'machine learning');
  await submitWithEnter(cdp);
  await new Promise(r => setTimeout(r, 5000));

  console.log('\n📍 Page 1 loaded');

  // Cek next page button
  const { result: nextBtnCheck } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify((() => {
        const candidates = [
          'a[aria-label*="Berikutnya"]',
          'a[aria-label*="Next"]', 
          '#pnnext',
          'a.fl',
          'td.b_nav span',
          '[role="link"][aria-label]'
        ];
        
        for (const sel of candidates) {
          const el = document.querySelector(sel);
          if (el && el.offsetParent !== null) {
            return {
              selector: sel,
              tag: el.tagName,
              text: el.textContent?.trim()?.substring(0, 30),
              href: el.href?.substring(0, 80) || '',
              ariaLabel: el.getAttribute('aria-label') || ''
            };
          }
        }
        
        // Fallback: cari semua link di footer/navigasi
        const navLinks = Array.from(document.querySelectorAll('a')).filter(a => 
          a.textContent?.includes('Berikutnya') || 
          a.textContent?.includes('Next') ||
          a.id === 'pnnext'
        );
        
        return {
          found: false,
          navLinkCount: navLinks.length,
          navLinks: navLinks.slice(0, 3).map(a => ({
            text: a.textContent?.trim()?.substring(0, 30),
            href: a.href?.substring(0, 80) || '',
            id: a.id || ''
          }))
        };
      })())
    `,
    returnByValue: true
  });

  console.log(`\n🔍 Next button check: ${nextBtnCheck.result.value}`);

  // Klik next page via JS
  console.log('\n🖱️ Clicking next page...');
  const urlBefore = (await cdp.send('Runtime.evaluate', {
    expression: 'window.location.href', returnByValue: true
  })).result.value;

  await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = document.querySelector('a[aria-label*="Berikutnya"], a[aria-label*="Next"], #pnnext, a.fl');
        if (btn) { btn.click(); return 'clicked'; }
        return 'not found';
      })()
    `,
    returnByValue: true
  });

  // Poll URL dan DOM state setiap 1s selama 10s
  console.log('\n⏳ Monitoring after click:\n');
  for (let i = 1; i <= 10; i++) {
    await new Promise(r => setTimeout(r, 1000));
    
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `
        JSON.stringify({
          url: window.location.href.substring(0, 80),
          hasRso: !!document.querySelector('#rso'),
          hasMain: !!document.querySelector('#main'),
          bodyLength: document.body?.innerText?.length || 0,
          mjjuYudCount: document.querySelectorAll('.MjjYud').length
        })
      `,
      returnByValue: true
    });
    
    const state = JSON.parse(result.value);
    const urlChanged = !state.url.startsWith(urlBefore.substring(0, 40)) ? ' ✅' : '';
    console.log(`[${i}s] body:${state.bodyLength} rso:${state.hasRso} main:${state.hasMain} items:${state.mjjuYudCount}${urlChanged}`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}