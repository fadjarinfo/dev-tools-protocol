// exp/debug-wait-longer.js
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

  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'javascript tutorial');
  await submitWithEnter(cdp);

  // Poll setiap 1 detik selama 15 detik
  console.log('\n⏳ Polling selector availability setelah submit:\n');
  
  const selectors = ['#main', '#rso', '[role="main"]', '#search', 'div.main'];
  
  for (let sec = 1; sec <= 15; sec++) {
    await new Promise(r => setTimeout(r, 1000));
    
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `
        JSON.stringify({
          url: window.location.href.substring(0, 60),
          bodyLength: document.body?.innerText?.length || 0,
          selectors: ${JSON.stringify(selectors)}.reduce((acc, sel) => {
            const el = document.querySelector(sel);
            acc[sel] = el ? { found: true, children: el.children.length, tag: el.tagName } : { found: false };
            return acc;
          }, {})
        })
      `,
      returnByValue: true
    });
    
    const state = JSON.parse(result.value);
    const found = Object.entries(state.selectors)
      .filter(([_, v]) => v.found && v.children > 0)
      .map(([k, v]) => `${k}(${v.children})`)
      .join(', ') || 'none';
    
    console.log(`[${sec}s] body:${state.bodyLength} chars | found: ${found}`);
    
    // Stop jika ada selector dengan children > 0
    if (found !== 'none') {
      console.log(`\n✅ Results container muncul setelah ${sec} detik!`);
      break;
    }
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}