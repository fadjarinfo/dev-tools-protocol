// exp/debug-ddg-dom.js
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
    url: 'https://duckduckgo.com/?q=javascript+tutorial&ia=web' 
  });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 5000));

  console.log('📄 DUCKDUCKGO DOM ANALYSIS\n');

  // 1. Basic page info
  const { result: pageInfo } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify({
      url: window.location.href.substring(0, 80),
      title: document.title,
      bodyLength: document.body?.innerText?.length || 0
    })`,
    returnByValue: true
  });
  console.log(`Page: ${pageInfo.value}\n`);

  // 2. Cek candidate container selectors
  const containers = [
    '#links', '.results--main', '[data-results]', 
    '.react-results--main', '#react-layout',
    'ol.react-results--main', '[data-testid="results"]',
    'section', 'main'
  ];

  console.log('🔍 Container Selectors:');
  for (const sel of containers) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const els = document.querySelectorAll('${sel}');
        return JSON.stringify({ count: els.length });
      })()`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    const status = info.count > 0 ? '✅' : '❌';
    console.log(`  ${status} "${sel}" → ${info.count}`);
  }

  // 3. Dump top-level structure
  console.log('\n📦 Top-level children of body:');
  const { result: bodyChildren } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify(
      Array.from(document.body.children).slice(0, 15).map((el, i) => ({
        index: i,
        tag: el.tagName,
        id: el.id || '',
        className: (el.className || '').toString().substring(0, 60),
        childCount: el.children.length,
        textLen: (el.innerText || '').length
      }))
    )`,
    returnByValue: true
  });

  const children = JSON.parse(bodyChildren.value);
  for (const c of children) {
    console.log(`  [${c.index}] <${c.tag}> id="${c.id}" class="${c.className}" children=${c.childCount} text=${c.textLen}`);
  }

  // 4. Cari result items dengan berbagai selector
  console.log('\n🔍 Result Item Selectors:');
  const itemSelectors = [
    '.result', '[data-result]', '.web-result',
    'li[data-nrn="result"]', '[data-testid="result"]',
    'article', '.react-result', 'li.b_algo',
    '[data-unpinned-link]', '.result__a'
  ];

  for (const sel of itemSelectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const els = document.querySelectorAll('${sel}');
        if (els.length === 0) return JSON.stringify({ count: 0 });
        const first = els[0];
        return JSON.stringify({
          count: els.length,
          firstTag: first.tagName,
          firstClass: (first.className || '').toString().substring(0, 50),
          hasH2: !!first.querySelector('h2'),
          hasLink: !!first.querySelector('a[href]')
        });
      })()`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    const status = info.count > 0 ? '✅' : '❌';
    console.log(`  ${status} "${sel}" → ${info.count}${info.hasH2 !== undefined ? ` h2=${info.hasH2} link=${info.hasLink}` : ''}`);
  }

  // 5. Cari pagination / next page
  console.log('\n🔍 Pagination Selectors:');
  const pagSelectors = [
    '.nav-link--next', '[data-testid="next"]', 'a.nav-next',
    '.result__pagination', 'button[aria-label="Next"]',
    'a.next', '.pagination'
  ];

  for (const sel of pagSelectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const el = document.querySelector('${sel}');
        if (!el) return JSON.stringify({ found: false });
        return JSON.stringify({
          found: true,
          tag: el.tagName,
          text: (el.textContent || '').trim().substring(0, 30),
          href: (el.href || '').substring(0, 60)
        });
      })()`,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    const status = info.found ? '✅' : '❌';
    console.log(`  ${status} "${sel}" → ${JSON.stringify(info)}`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}