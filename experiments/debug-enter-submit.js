// exp/debug-enter-submit.js
import { CDPClient } from '../src/core/CDPClient.js';
import { humanType } from '../src/helpers/humanType.js';

const cdp = new CDPClient({
  // browserPath: '/data/data/com.termux/files/usr/bin/chromium',
  platform: 'termux'
});

const browserProcess = await cdp.launchBrowser();

try {
  await cdp.send('Page.enable');
  
  // Listen untuk navigation events
  cdp.on('Page.frameNavigated', (params) => {
    console.log(`🔄 [EVENT] Page.frameNavigated: ${params.frame.url}`);
  });
  cdp.on('Page.navigatedWithinDocument', (params) => {
    console.log(`🔄 [EVENT] Page.navigatedWithinDocument: ${params.url}`);
  });

  await cdp.send('Page.navigate', { url: 'https://www.google.com' });
  await new Promise(r => cdp.once('Page.loadEventFired', r));
  await new Promise(r => setTimeout(r, 2000));

  const urlBefore = await getUrl(cdp);
  console.log(`\n📍 URL before: ${urlBefore}`);

  // Type query
  await humanType(cdp, 'textarea[name="q"], input[name="q"]', 'javascript tutorial');
  console.log('✅ Typing done');

  // Cek fokus SEBELUM submit
  const { result: focusCheck } = await cdp.send('Runtime.evaluate', {
    expression: `document.activeElement?.tagName + '|' + document.activeElement?.name`,
    returnByValue: true
  });
  console.log(`🔍 Active element before Enter: ${focusCheck.value}`);

  // Submit dengan Enter via CDP Input domain
  console.log('⌨️ Pressing Enter via Input.dispatchKeyEvent...');
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Enter', code: 'Enter',
    windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Enter', code: 'Enter',
    windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13
  });

  // Tunggu dan cek
  for (let i = 1; i <= 5; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const urlAfter = await getUrl(cdp);
    console.log(`[${i}s] URL: ${urlAfter.substring(0, 80)}`);
    if (urlAfter !== urlBefore) {
      console.log('✅ Navigation detected!');
      break;
    }
  }

  // Jika URL tidak berubah, coba submit via JS sebagai fallback
  const urlFinal = await getUrl(cdp);
  if (urlFinal === urlBefore) {
    console.log('\n⚠️ Enter did not trigger navigation. Trying JS form.submit()...');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('form[action="/search"]')?.submit()`,
      returnByValue: true
    });
    
    for (let i = 1; i <= 5; i++) {
      await new Promise(r => setTimeout(r, 1000));
      const url = await getUrl(cdp);
      console.log(`[${i}s] URL: ${url.substring(0, 80)}`);
      if (url !== urlBefore) {
        console.log('✅ JS submit worked!');
        break;
      }
    }
  }

} finally {
  await cdp.close(browserProcess);
  process.exit(0);
}

async function getUrl(cdp) {
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: 'window.location.href', returnByValue: true
  });
  return result.value;
}