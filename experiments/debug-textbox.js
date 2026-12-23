// exp/debug-searchbox.js
import { CDPClient } from '../src/core/CDPClient.js';

const cdp = new CDPClient({
//  browserPath: '/data/data/com.termux/files/usr/bin/chromium',
  platform: 'termux'
});

const browserProcess = await cdp.launchBrowser();

try {
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: 'https://www.google.com' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));

  // Tunggu 2 detik untuk JS hydration
  await new Promise(r => setTimeout(r, 2000));

  // Cari SEMUA input/textarea yang mungkin jadi search box
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify(
        Array.from(document.querySelectorAll('input, textarea')).map(el => ({
          tag: el.tagName,
          name: el.name || '',
          id: el.id || '',
          type: el.type || '',
          role: el.getAttribute('role') || '',
          ariaLabel: el.getAttribute('aria-label') || '',
          placeholder: el.placeholder || '',
          className: el.className?.substring(0, 80) || '',
          visible: el.offsetParent !== null,
          rect: el.getBoundingClientRect()
        }))
      )
    `,
    returnByValue: true
  });

  const elements = JSON.parse(result.value);
  console.log(`\n🔍 Ditemukan ${elements.length} input/textarea:\n`);
  
  for (const el of elements) {
    if (!el.visible) continue;
    console.log(`  ${el.tag} | name="${el.name}" | id="${el.id}" | type="${el.type}"`);
    console.log(`    role="${el.role}" | aria-label="${el.ariaLabel}"`);
    console.log(`    placeholder="${el.placeholder}"`);
    console.log(`    class="${el.className}"`);
    console.log(`    rect: ${JSON.stringify(el.rect)}`);
    console.log('');
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}