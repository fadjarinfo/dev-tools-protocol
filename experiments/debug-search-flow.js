// exp/debug-search-flow.js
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
  
  // Step 1: Navigate ke Google homepage
  console.log('\n📍 Step 1: Navigate to Google...');
  await cdp.send('Page.navigate', { url: 'https://www.google.com' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 2000));
  
  let url = await getCurrentUrl(cdp);
  console.log(`   Current URL: ${url}`);
  
  // Step 2: Cek search box ada dan visible
  console.log('\n📍 Step 2: Check search box...');
  const { result: boxCheck } = await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        const el = document.querySelector('textarea[name="q"], input[name="q"]');
        if (!el) return JSON.stringify({ found: false });
        const rect = el.getBoundingClientRect();
        return JSON.stringify({
          found: true,
          tag: el.tagName,
          name: el.name,
          visible: rect.width > 0 && rect.height > 0,
          rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
          focused: document.activeElement === el,
          value: el.value
        });
      })()
    `,
    returnByValue: true
  });
  console.log(`   Search box: ${boxCheck.value}`);
  
  // Step 3: Type query
  console.log('\n📍 Step 3: Typing query...');
  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'javascript tutorial');
  await new Promise(r => setTimeout(r, 500));
  
  const { result: afterType } = await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        const el = document.querySelector('textarea[name="q"], input[name="q"]');
        return JSON.stringify({
          value: el?.value,
          valueLength: el?.value?.length,
          focused: document.activeElement === el
        });
      })()
    `,
    returnByValue: true
  });
  console.log(`   After typing: ${afterType.value}`);
  
  // Step 4: Submit with Enter
  console.log('\n📍 Step 4: Submit with Enter...');
  await submitWithEnter(cdp);
  
  // Step 5: Tunggu dan cek apakah URL berubah
  console.log('\n📍 Step 5: Waiting for navigation...');
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setTimeout(r, 1000));
    url = await getCurrentUrl(cdp);
    console.log(`   [${i+1}s] URL: ${url}`);
    
    if (url.includes('/search')) {
      console.log('   ✅ Navigation detected!');
      break;
    }
  }
  
  // Step 6: Cek apakah results container ada
  console.log('\n📍 Step 6: Check results container...');
  const { result: resultsCheck } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify({
        hasRso: !!document.querySelector('#rso'),
        hasSearch: !!document.querySelector('#search'),
        bodyLength: document.body?.innerText?.length || 0,
        title: document.title
      })
    `,
    returnByValue: true
  });
  console.log(`   Results: ${resultsCheck.value}`);

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}

async function getCurrentUrl(cdp) {
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: 'window.location.href',
    returnByValue: true
  });
  return result.value;
}