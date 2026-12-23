// exp/debug-result-items.js
import { CDPClient } from '../src/core/CDPClient.js';

const cdp = new CDPClient({
  // browserPath: '/data/data/com.termux/files/usr/bin/chromium',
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

  // Cek berbagai kemungkinan result item selectors
  const selectors = [
    '#rso > div > div.g',
    '#rso > div[data-hveid]',
    '#rso .g',
    '#main .g',
    '#main > div > div',
    'div[data-sokoban-container]',
    'div[data-hveid]',
    '.MjjYud',
    '.tF2Cxc',
    'a h3'
  ];

  console.log('\n🔍 Result Item Selector Check:\n');
  for (const sel of selectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const els = document.querySelectorAll('${sel}');
          return JSON.stringify({
            count: els.length,
            firstPreview: els[0]?.innerText?.substring(0, 80)?.replace(/\\n/g, ' ') || null
          });
        })()
      `,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    const status = info.count > 0 ? '✅' : '❌';
    console.log(`${status} "${sel}" → ${info.count} items`);
    if (info.firstPreview) {
      console.log(`   Preview: "${info.firstPreview}"`);
    }
  }

  // Dump children langsung dari #rso
  console.log('\n📦 Direct children of #rso:\n');
  const { result: childrenResult } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify(
        Array.from(document.querySelectorAll('#rso > *')).slice(0, 10).map((el, i) => ({
          index: i,
          tag: el.tagName,
          id: el.id || '',
          className: (el.className || '').toString().substring(0, 60),
          childCount: el.children.length,
          hasH3: !!el.querySelector('h3'),
          hasLink: !!el.querySelector('a[href]'),
          textPreview: (el.innerText || '').substring(0, 80).replace(/\\n/g, ' ')
        }))
      )
    `,
    returnByValue: true
  });

  const children = JSON.parse(childrenResult.value);
  for (const c of children) {
    console.log(`  [${c.index}] <${c.tag}> class="${c.className}" children=${c.childCount} h3=${c.hasH3} link=${c.hasLink}`);
    console.log(`       "${c.textPreview.substring(0, 70)}..."`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}