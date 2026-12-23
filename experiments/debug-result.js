// exp/debug-results.js
import { CDPClient } from '../src/core/CDPClient.js';

const cdp = new CDPClient({
  //browserPath: '/data/data/com.termux/files/usr/bin/chromium',
  platform: 'termux'
});

const browserProcess = await cdp.launchBrowser();

try {
  await cdp.send('Page.enable');
  
  // Navigasi langsung ke hasil pencarian (bypass typing)
  await cdp.send('Page.navigate', { 
    url: 'https://www.google.com/search?q=javascript+tutorial&hl=id' 
  });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 3000));

  // Cek berbagai kemungkinan results container
  const selectors = [
    '#rso',
    '#links',
    '.results--main',
    '#search',
    '#main',
    '[role="main"]',
    '.g',
    'div[data-hveid]'
  ];

  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify(${JSON.stringify(selectors)}.map(sel => ({
        selector: sel,
        found: !!document.querySelector(sel),
        childCount: document.querySelector(sel)?.children?.length || 0,
        textPreview: (document.querySelector(sel)?.innerText || '').substring(0, 100)
      })))
    `,
    returnByValue: true
  });

  const checks = JSON.parse(result.value);
  console.log('\n🔍 Results Container Check:\n');
  for (const c of checks) {
    const status = c.found ? '✅' : '❌';
    console.log(`${status} "${c.selector}" → ${c.childCount} children`);
    if (c.found && c.textPreview) {
      console.log(`   Preview: "${c.textPreview.substring(0, 80)}..."`);
    }
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}