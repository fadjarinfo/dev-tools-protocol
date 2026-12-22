// src/helpers/humanType.js

/**
 * Simulasi pengetikan manusiawi ke dalam elemen input
 * Menggunakan CDP Input.dispatchKeyEvent untuk memicu event keyboard asli
 * 
 * @param {CDPClient} cdp - Instance CDPClient
 * @param {string} selector - CSS selector target input
 * @param {string} text - Teks yang akan diketik
 * @param {object} options - Konfigurasi timing dan perilaku
 */
export async function humanType(cdp, selector, text, options = {}) {
  const {
    minDelay = 50,      // Minimum delay antar keystroke (ms)
    maxDelay = 200,     // Maximum delay antar keystroke (ms)
    focusBefore = true, // Fokus elemen sebelum mengetik
    clearFirst = true   // Bersihkan isi input sebelum mengetik
  } = options;

  // 1. Fokus elemen (trigger focus event)
  if (focusBefore) {
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('${selector}')?.focus()`,
      returnByValue: true
    });
    
    // Jeda singkat setelah fokus (manusia tidak langsung mengetik)
    await sleep(randomInt(100, 300));
  }

  // 2. Bersihkan isi existing (jika ada)
  if (clearFirst) {
    await cdp.send('Runtime.evaluate', {
      expression: `
        (() => {
          const el = document.querySelector('${selector}');
          if (!el) return false;
          el.value = '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        })()
      `,
      returnByValue: true
    });
  }

  // 3. Ketik karakter per karakter via CDP Input domain
  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    // KeyDown event
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      text: char,
      key: char,
      unmodifiedText: char
    });

    // KeyUp event
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: char
    });

    // Random delay antar keystroke (distribusi tidak merata)
    // Manusia mengetik lebih lambat di awal dan akhir kata
    let delay = randomInt(minDelay, maxDelay);
    
    // Tambah delay ekstra setelah spasi atau tanda baca (natural pause)
    if (char === ' ' || '.!?,'.includes(char)) {
      delay += randomInt(50, 150);
    }
    
    // Tambah delay ekstra di awal teks (thinking time)
    if (i < 3) {
      delay += randomInt(30, 80);
    }

    await sleep(delay);
  }
}

/**
 * Generate random integer antara min dan max (inclusive)
 */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Sleep helper
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Submit pencarian dengan menekan Enter (lebih natural dari klik tombol)
 * @param {CDPClient} cdp
 */
export async function submitWithEnter(cdp) {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13
  });

  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13
  });
}