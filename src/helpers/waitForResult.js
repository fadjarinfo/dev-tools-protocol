// src/helpers/waitForResults.js

/**
 * Menunggu container hasil muncul menggunakan MutationObserver
 * Event-driven, BUKAN polling setInterval
 * 
 * @param {CDPClient} cdp
 * @param {string} selector - CSS selector results container
 * @param {number} timeout - Max wait dalam ms
 * @returns {Promise<boolean>}
 */
export async function waitForResults(cdp, selector, timeout = 15000) {
  const result = await cdp.send('Runtime.evaluate', {
    expression: `
      new Promise((resolve, reject) => {
        // Cek apakah elemen sudah ada SEBELUM observer dipasang
        if (document.querySelector('${selector}')) {
          resolve(true);
          return;
        }

        const timeoutId = setTimeout(() => {
          observer.disconnect();
          reject(new Error('Timeout waiting for results: ${selector}'));
        }, ${timeout});

        const observer = new MutationObserver((mutations, obs) => {
          if (document.querySelector('${selector}')) {
            clearTimeout(timeoutId);
            obs.disconnect();
            resolve(true);
          }
        });

        observer.observe(document.body, {
          childList: true,
          subtree: true
        });
      })
    `,
    awaitPromise: true,
    returnByValue: true,
    timeout: timeout + 1000
  });

  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'waitForResults failed');
  }

  return result.result.value;
}