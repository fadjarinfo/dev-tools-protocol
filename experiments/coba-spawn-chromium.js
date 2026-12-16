// exp/coba-spawn.js
import path from 'node:path';
import { CDPClient } from '../src/core/CDPClient.js';

// Opsi 1: Auto-detect (recommended)
const browser = new CDPClient({
  pluginPaths: [path.resolve('./src/plugins/readPlugin.js')],
  debug: true
});

async function main() {
  const browserProcess = await browser.launchBrowser();

  try {
    await browser.send("Page.enable");
    await browser.send("Page.navigate", { url: "https://example.com" });
    
    await new Promise(resolve => {
      browser.once('Page.loadEventFired', resolve);
    });

    const result = await browser.send("Runtime.evaluate", {
      expression: "document.title",
      returnByValue: true
    });
    
    console.log("Title:", result.result.value);

  } finally {
    await browser.close(browserProcess);
    process.exit(0);
  }
}

main();