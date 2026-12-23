// exp/debug-page-content.js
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

  // Tunggu navigasi
  await new Promise(r => setTimeout(r, 5000));

  // Dump SELURUH konten halaman
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `
      JSON.stringify({
        url: window.location.href,
        title: document.title,
        bodyText: document.body?.innerText || '',
        bodyHTML: document.body?.innerHTML?.substring(0, 2000) || '',
        bodyLength: document.body?.innerText?.length || 0,
        hasRso: !!document.querySelector('#rso'),
        hasMain: !!document.querySelector('#main'),
        allIds: Array.from(document.querySelectorAll('[id]')).map(e => e.id).slice(0, 30),
        metaTags: Array.from(document.querySelectorAll('meta')).map(m => ({
          name: m.name || m.getAttribute('property') || '',
          content: (m.content || '').substring(0, 100)
        })).filter(m => m.name)
      })
    `,
    returnByValue: true
  });

  const info = JSON.parse(result.value);
  console.log('\n📄 PAGE CONTENT DUMP:\n');
  console.log(`URL: ${info.url}`);
  console.log(`Title: ${info.title}`);
  console.log(`Body length: ${info.bodyLength} chars`);
  console.log(`Has #rso: ${info.hasRso}`);
  console.log(`Has #main: ${info.hasMain}`);
  console.log(`\nBody text:\n"${info.bodyText}"`);
  console.log(`\nBody HTML (first 2000 chars):\n${info.bodyHTML}`);
  console.log(`\nIDs found: ${info.allIds.join(', ')}`);
  console.log(`\nMeta tags:`, JSON.stringify(info.metaTags, null, 2));

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}