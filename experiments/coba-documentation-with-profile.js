// experiments/coba-documentation.js

import path from 'node:path';
import { homedir } from 'node:os';
import { CDPClient } from '../src/core/CDPClient.js';
import { ScenarioManager } from '../src/core/ScenarioManager.js';
import { Profiler } from '../src/helpers/Profiler.js';

const profiler = new Profiler('Documentation');
const readPluginPath = path.resolve('./src/plugins/readPlugin.js');

const browser = new CDPClient({
  //browserPath: "D:\\thorium\\BIN\\thorium.exe",
  pluginPaths: [path.resolve('./src/plugins/readPlugin.js')],
  scenariosPath: [path.resolve('./src/scenarios')]  // ← Tunjuk folder scenarios
});

async function main() {
  const browserProcess = await browser.launchBrowser();
  const scenarioManager = new ScenarioManager(browser);


  try {
    await browser.send("Page.enable");

    const targetUrl = 'file:///data/data/com.termux/files/home/AdminLTE-4/dist/index2.html';
    console.log(`🚀 Navigasi ke: ${targetUrl}`);
    
    //const nav = await browser.navigateAndValidate(targetUrl); //original
    // const nav = await profiler.measure('navigateAndValidate', () =>
    //   browser.navigateAndValidate(targetUrl)
    // );

    const nav = await profiler.measure('navigateAndValidate', async () => {
      // Sub-step 1: Page.enable
      await profiler.measure('  → Page.enable', () =>
        browser.send('Page.enable')
      );
    
      // Sub-step 2: Setup listener + Navigate
      const loadPromise = new Promise(resolve => {
        browser.once('Page.domContentEventFired', resolve);
      });
    
      await profiler.measure('  → Page.navigate', () =>
        browser.send('Page.navigate', { url: targetUrl })
      );
    
      // Sub-step 3: Wait for load event
      await profiler.measure('  → waitForLoadEvent', () =>
        Promise.race([
          loadPromise,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Load timeout')), 15000)
          )
        ])
      );
    
      // Sub-step 4: Validate page
      return await profiler.measure('  → validatePage', () =>
        browser.validatePage(targetUrl)
      );
    });
    
    if (!nav.success) {
      console.error('❌ Navigasi gagal:', nav.error);
      process.exit(1);
    }
    
    // === DEBUG: Verifikasi DOM State ===
// console.log('\n=== DEBUG DOM ===');

// // 1. Cek apakah DOM.getDocument berhasil
// const { root } = await browser.send('DOM.getDocument', { depth: 0 });
// console.log('Root nodeId:', root.nodeId);
// console.log('Root nodeName:', root.nodeName);
// console.log('Root childNodeCount:', root.childNodeCount);

// // 2. Coba ambil outerHTML dari root untuk verifikasi konten
// const { outerHTML } = await browser.send('DOM.getOuterHTML', { nodeId: root.nodeId });
// console.log('HTML length:', outerHTML.length);
// console.log('Contains <main>:', outerHTML.includes('<main'));
// console.log('Contains app-main:', outerHTML.includes('app-main'));
// console.log('First 500 chars:', outerHTML.substring(0, 500));

// // 3. Test querySelectorAll dengan berbagai pendekatan
// const testQueries = [
//   { nodeId: root.nodeId, selector: 'main' },
//   { nodeId: root.nodeId, selector: '*' },
//   { nodeId: root.nodeId, selector: 'body' },
//   { nodeId: root.nodeId, selector: 'html' },
// ];

// for (const q of testQueries) {
//   try {
//     const result = await browser.send('DOM.querySelectorAll', q);
//     console.log(`querySelectorAll("${q.selector}") →`, result.nodeIds?.length || 0, 'nodes');
//   } catch (e) {
//     console.log(`querySelectorAll("${q.selector}") → ERROR:`, e.message);
//   }
// }

// // 4. Alternatif: gunakan Runtime.evaluate sebagai pembanding
// const runtimeTest = await browser.send('Runtime.evaluate', {
//   expression: `document.querySelectorAll('main').length`,
//   returnByValue: true
// });
// console.log('Runtime.evaluate main count:', runtimeTest.result.value);

    // 5. Lanjut ke scenario
    // const result = await scenarioManager.run('documentation', {
    //   url: targetUrl,
    //   action: 'extractPage'
    // });
    const result = await profiler.measure('scenario.run(extractPage)', () =>
      scenarioManager.run('documentation', {
        url: targetUrl,
        action: 'extractPage'
      })
    );

    console.log('Adapter:', result.adapter);
    console.log('Sections:', Object.keys(result.page));

    profiler.summary();
  } catch (e) {
    console.error('❌ Error:', e.message);
    profiler.summary();
  } finally {
    await scenarioManager.unloadAll();
    await browser.close(browserProcess);
    process.exit(0);
  }
}
main();
