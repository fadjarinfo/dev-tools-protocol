// exp/debug-results-dom.js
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

  // Type + Submit
  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'javascript tutorial');
  await submitWithEnter(cdp);

  // Tunggu navigasi selesai
  await new Promise(r => setTimeout(r, 5000));

  // Dump struktur DOM tingkat atas dari body
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        const body = document.body;
        if (!body) return JSON.stringify({ error: 'no body' });

        // Ambil semua elemen dengan id atau role yang signifikan
        const significant = Array.from(
          body.querySelectorAll('[id], [role="main"], main, article, section')
        ).map(el => ({
          tag: el.tagName,
          id: el.id || '',
          role: el.getAttribute('role') || '',
          className: (el.className || '').toString().substring(0, 60),
          childCount: el.children.length,
          textPreview: (el.innerText || '').substring(0, 80).replace(/\\n/g, ' ')
        }));

        // Juga ambil direct children dari body untuk lihat struktur top-level
        const topLevel = Array.from(body.children).map(el => ({
          tag: el.tagName,
          id: el.id || '',
          role: el.getAttribute('role') || '',
          className: (el.className || '').toString().substring(0, 60),
          childCount: el.children.length
        }));

        return JSON.stringify({
          url: window.location.href,
          title: document.title,
          bodyChildCount: body.children.length,
          significantElements: significant.slice(0, 30),
          topLevelChildren: topLevel
        }, null, 2);
      })()
    `,
    returnByValue: true
  });

  console.log(result.value);

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}