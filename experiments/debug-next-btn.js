// exp/debug-next-btn.js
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
  await cdp.send('Page.navigate', { url: 'https://www.google.com' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 2000));

  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'machine learning');
  await submitWithEnter(cdp);
  await new Promise(r => setTimeout(r, 5000));

  console.log('📍 Page 1 loaded\n');

  // Cek next button dengan selector sederhana satu per satu
  const selectors = [
    '#pnnext',
    'a.fl',
    'td.b_nav span',
    '[aria-label="Berikutnya"]',
    '[aria-label="Next page"]'
  ];

  for (const sel of selectors) {
    try {
      const { result } = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const el = document.querySelector('${sel}');
          if (!el) return JSON.stringify({ found: false });
          return JSON.stringify({
            found: true,
            tag: el.tagName,
            text: (el.textContent || '').trim().substring(0, 30),
            href: (el.href || '').substring(0, 60),
            visible: el.offsetParent !== null
          });
        })()`,
        returnByValue: true
      });
      const info = JSON.parse(result.value);
      const status = info.found ? '✅' : '❌';
      console.log(`${status} "${sel}" → ${JSON.stringify(info)}`);
    } catch (e) {
      console.log(`❌ "${sel}" → ERROR: ${e.message}`);
    }
  }

  // Fallback: cari semua link yang mengandung "Berikutnya" atau "Next"
  console.log('\n🔍 Searching links with Next/Berikutnya text...');
  const { result: linksResult } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify(
      Array.from(document.querySelectorAll('a')).filter(a => {
        const t = (a.textContent || '').toLowerCase();
        return t.includes('berikutnya') || t.includes('next');
      }).map(a => ({
        text: a.textContent.trim().substring(0, 30),
        href: (a.href || '').substring(0, 60),
        id: a.id || '',
        className: (a.className || '').toString().substring(0, 40)
      }))
    )`,
    returnByValue: true
  });

  const links = JSON.parse(linksResult.value);
  console.log(`Found ${links.length} matching links:`);
  for (const l of links) {
    console.log(`  → text="${l.text}" id="${l.id}" class="${l.className}"`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}