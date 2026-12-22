// src/helpers/waitForElement.js

/**
 * Menunggu elemen muncul di DOM menggunakan MutationObserver (event-driven)
 * Mendukung comma-separated selectors dan validasi konten
 * 
 * @param {CDPClient} cdp
 * @param {string} selector - CSS selector (mendukung comma-separated)
 * @param {number} timeout - Max wait dalam ms
 * @param {object} options - Konfigurasi tambahan
 * @returns {Promise<boolean>}
 */
export async function waitForElement(cdp, selector, timeout = 15000, options = {}) {
  const { requireContent = false } = options;

  // Escape selector untuk aman di dalam template literal
  const safeSelector = selector.replace(/'/g, "\\'");

  const result = await cdp.send('Runtime.evaluate', {
    expression: `
      new Promise((resolve, reject) => {
        const selector = '${safeSelector}';
        const requireContent = ${requireContent};

        // ✅ Pre-check: cek apakah elemen SUDAH ADA sebelum observer dipasang
        // Gunakan querySelectorAll untuk comma-separated selectors
        const check = () => {
          const els = document.querySelectorAll(selector);
          if (els.length === 0) return false;
          
          // Jika requireContent, pastikan setidaknya satu elemen punya konten
          if (requireContent) {
            for (const el of els) {
              if (el.innerText?.trim().length > 0 || el.children.length > 0) {
                return true;
              }
            }
            return false;
          }
          
          return true;
        };

        if (check()) {
          resolve(true);
          return;
        }

        // ✅ Setup timeout
        const timeoutId = setTimeout(() => {
          observer.disconnect();
          reject(new Error('Timeout waiting for: ' + selector));
        }, ${timeout});

        // ✅ MutationObserver: deteksi perubahan DOM
        const observer = new MutationObserver(() => {
          if (check()) {
            clearTimeout(timeoutId);
            observer.disconnect();
            resolve(true);
          }
        });

        // Observe di documentElement (lebih reliable dari body untuk early render)
        const target = document.documentElement || document.body;
        if (!target) {
          clearTimeout(timeoutId);
          reject(new Error('No document target to observe'));
          return;
        }

        observer.observe(target, {
          childList: true,
          subtree: true
        });
      })
    `,
    awaitPromise: true,
    returnByValue: true,
    timeout: timeout + 2000  // Buffer untuk CDP overhead
  });

  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'waitForElement failed');
  }

  return result.result.value;
}