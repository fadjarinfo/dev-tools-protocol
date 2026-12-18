// src/helpers/Profiler.js
export class Profiler {
  constructor(label = 'App') {
    this.label = label;
    this.entries = [];
  }

  /**
   * Ukur durasi eksekusi async function
   */
  async measure(name, fn) {
    const start = performance.now();
    try {
      const result = await fn();
      const duration = performance.now() - start;
      this.entries.push({ name, duration, success: true });
      console.log(`   ⏱️  [${this.label}] ${name}: ${duration.toFixed(1)}ms`);
      return result;
    } catch (error) {
      const duration = performance.now() - start;
      this.entries.push({ name, duration, success: false });
      console.log(`   ⏱️  [${this.label}] ${name}: ${duration.toFixed(1)}ms (FAILED)`);
      throw error;
    }
  }

  /**
   * Cetak ringkasan semua pengukuran
   */
  summary() {
    console.log(`\n📊 [${this.label}] Performance Summary:`);
    console.log('─'.repeat(60));

    const total = this.entries.reduce((sum, e) => sum + e.duration, 0);

    for (const entry of this.entries) {
      const pct = ((entry.duration / total) * 100).toFixed(1);
      const status = entry.success ? '✅' : '❌';
      console.log(
        `   ${status} ${entry.name.padEnd(35)} ${entry.duration.toFixed(1).padStart(8)}ms (${pct}%)`
      );
    }

    console.log('─'.repeat(60));
    console.log(`   Total: ${total.toFixed(1)}ms | Steps: ${this.entries.length}`);
    console.log('');
  }

  reset() {
    this.entries = [];
  }
}