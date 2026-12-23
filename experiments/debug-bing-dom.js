// exp/debug-bing-dom.js
import { CDPClient } from '../src/core/CDPClient.js';

const cdp = new CDPClient({
  // browserPath: '/data/data/com.termux/files/usr/bin/chromium',
  platform: 'termux'
});

const browserProcess = await cdp.launchBrowser();

try {
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: 'https://www.bing.com/search?q=javascript+tutorial' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 5000));

  console.log('📍 Bing results page loaded\n');

  // 1. Cek results container
  const containers = ['#b_results', '#b_content', '.b_algo', 'main', '[role="main"]'];
  console.log('🔍 Results Container Check:');
  for (const sel of containers) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `document.querySelectorAll('${sel}').length`,
      returnByValue: true
    });
    console.log(`  ${result.value > 0 ? '✅' : '❌'} "${sel}" → ${result.value}`);
  }

  // 2. Cek result item selectors
  const itemSelectors = [
    '.b_algo',
    'li.b_algo',
    '#b_results .b_algo',
    '.b_title',
    'h2 a',
    '.b_caption'
  ];
  console.log('\n🔍 Result Item Selector Check:');
  for (const sel of itemSelectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `JSON.stringify((() => {
        const els = document.querySelectorAll('${sel}');
        return {
          count: els.length,
          firstPreview: els[0]?.innerText?.substring(0, 80)?.replace(/\\n/g, ' ') || null
        };
      })())`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    console.log(`  ${info.count > 0 ? '✅' : '❌'} "${sel}" → ${info.count} items`);
    if (info.firstPreview) console.log(`     Preview: "${info.firstPreview}"`);
  }

  // 3. Dump structure dari result items pertama
  console.log('\n📦 First 3 Result Items Structure:');
  const { result: itemsResult } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify(
      Array.from(document.querySelectorAll('.b_algo')).slice(0, 3).map((el, i) => ({
        index: i,
        tag: el.tagName,
        className: (el.className || '').toString().substring(0, 60),
        hasH2: !!el.querySelector('h2'),
        hasLink: !!el.querySelector('a[href]'),
        h2Text: el.querySelector('h2')?.textContent?.trim()?.substring(0, 50) || null,
        linkHref: el.querySelector('a[href]')?.href?.substring(0, 80) || null,
        childCount: el.children.length,
        innerHTML: el.innerHTML.substring(0, 300)
      }))
    )`,
    returnByValue: true
  });

  const items = JSON.parse(itemsResult.value);
  for (const item of items) {
    console.log(`\n  [${item.index}] <${item.tag}> class="${item.className}"`);
    console.log(`      h2=${item.hasH2} link=${item.hasLink} children=${item.childCount}`);
    console.log(`      title: "${item.h2Text}"`);
    console.log(`      url: "${item.linkHref}"`);
    console.log(`      html: "${item.innerHTML.substring(0, 200)}..."`);
  }

  // 4. Cek pagination / next page button
  console.log('\n🔍 Pagination Check:');
  const paginationSelectors = [
    'a.sb_pagN',
    '.sb_pagN',
    'a[aria-label="Next page"]',
    '.b_pag a.sb_pagN',
    'nav a:last-child',
    '.b_pager a.sb_pagN'
  ];
  for (const sel of paginationSelectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `JSON.stringify((() => {
        const el = document.querySelector('${sel}');
        if (!el) return { found: false };
        return {
          found: true,
          tag: el.tagName,
          text: (el.textContent || '').trim().substring(0, 30),
          href: (el.href || '').substring(0, 80),
          visible: el.offsetParent !== null
        };
      })())`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    console.log(`  ${info.found ? '✅' : '❌'} "${sel}" → ${JSON.stringify(info)}`);
  }

  // 5. Cek search box selector
  console.log('\n🔍 Search Box Check:');
  const searchSelectors = ['input[name="q"]', '#sb_form_q', 'textarea[name="q"]', '#searchInput'];
  for (const sel of searchSelectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `JSON.stringify((() => {
        const el = document.querySelector('${sel}');
        if (!el) return { found: false };
        return { found: true, tag: el.tagName, type: el.type || '', visible: el.offsetParent !== null };
      })())`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    console.log(`  ${info.found ? '✅' : '❌'} "${sel}" → ${JSON.stringify(info)}`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}