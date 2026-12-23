// exp/debug-waitfor-element.js
import { CDPClient } from '../src/core/CDPClient.js';
import { humanType } from '../src/helpers/humanType.js';
import { submitWithEnter } from '../src/helpers/submitSearch.js';
import { waitForElement } from '../src/helpers/waitForElement.js';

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

  // Type + Submit
  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'javascript tutorial');
  await submitWithEnter(cdp);

  // Tunggu navigasi selesai (tanpa waitForElement dulu)
  console.log('\n⏳ Menunggu URL berubah...');
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: 'window.location.href',
      returnByValue: true
    });
    if (result.value.includes('/search')) {
      console.log(`✅ URL berubah setelah ${i+1}s: ${result.value.substring(0, 80)}...`);
      break;
    }
  }

  // Cek selector mana yang match SETELAH halaman load
  console.log('\n🔍 Cek selector availability:');
  const selectors = ['#main', '#rso', '[role="main"]', 'div.main', '#main.n48JGd'];
  for (const sel of selectors) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const el = document.querySelector('${sel}');
          return JSON.stringify({
            found: !!el,
            childCount: el?.children?.length || 0,
            tagName: el?.tagName || null,
            className: el?.className?.toString()?.substring(0, 60) || null
          });
        })()
      `,
      returnByValue: true
    });
    const info = JSON.parse(result.value);
    const status = info.found ? '✅' : '❌';
    console.log(`  ${status} "${sel}" → tag:${info.tagName} class:${info.className} children:${info.childCount}`);
  }

  // Test waitForElement dengan selector TUNGGAL yang terbukti ada
  console.log('\n⏳ Test waitForElement("#main")...');
  try {
    const start = Date.now();
    await waitForElement(cdp, '#main', 10000);
    console.log(`✅ waitForElement("#main") resolved dalam ${Date.now() - start}ms`);
  } catch (err) {
    console.log(`❌ waitForElement("#main") failed: ${err.message}`);
  }

  // Test waitForElement dengan selector COMMA-SEPARATED
  console.log('\n⏳ Test waitForElement("#main, #rso, [role=\\"main\\"]")...');
  try {
    const start = Date.now();
    await waitForElement(cdp, '#main, #rso, [role="main"]', 10000);
    console.log(`✅ waitForElement(comma) resolved dalam ${Date.now() - start}ms`);
  } catch (err) {
    console.log(`❌ waitForElement(comma) failed: ${err.message}`);
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}