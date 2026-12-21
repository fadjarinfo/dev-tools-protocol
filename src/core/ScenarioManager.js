// src/core/ScenarioManager.js
import path from 'node:path';
import fs from 'node:fs/promises';

export class ScenarioManager {
  constructor(cdpClient) {
    this.cdp = cdpClient;
    this.scenarios = new Map();
    this.searchPaths = Array.isArray(cdpClient.scenariosPath) 
      ? cdpClient.scenariosPath 
      : [cdpClient.scenariosPath];
  }

  /**
   * Mencari file scenario di semua path yang dikonfigurasi.
   * Mendukung dua konvensi penamaan:
   * 1. PascalCase: DocumentationScenario.js (recommended)
   * 2. snake_case: documentation_scenario.js (fallback)
   * 3. Exact match: documentation.js (legacy fallback)
   */
  async findScenario(scenarioName) {
    // Urutan prioritas pencarian
    const candidates = [
      `${this.toPascalCase(scenarioName)}Scenario.js`,  // DocumentationScenario.js
      `${scenarioName}_scenario.js`,                    // documentation_scenario.js
      `${scenarioName}.js`                              // documentation.js (legacy)
    ];

    for (const basePath of this.searchPaths) {
      const scenarioDir = path.join(basePath, scenarioName);

      try {
        await fs.access(scenarioDir);
        const files = await fs.readdir(scenarioDir);

        // Cari file pertama yang cocok dengan kandidat
        for (const candidate of candidates) {
          if (files.includes(candidate)) {
            return path.join(scenarioDir, candidate);
          }
        }
      } catch (_err) {
        continue;
      }
    }

    throw new Error(
      `Scenario "${scenarioName}" tidak ditemukan di path manapun.\n` +
      `Dicari: ${candidates.join(', ')}\n` +
      `Search paths:\n${this.searchPaths.map(p => `  - ${p}`).join('\n')}`
    );
  }

  /**
   * Convert kebab-case atau snake_case ke PascalCase
   * "documentation" → "Documentation"
   * "web-reading" → "WebReading"
   * "ecommerce_scraper" → "EcommerceScraper"
   */
  toPascalCase(str) {
    return str
      .replace(/[-_](.)/g, (_, char) => char.toUpperCase())
      .replace(/^(.)/, (_, char) => char.toUpperCase());
  }


  async loadScenario(scenarioName) {
    if (this.scenarios.has(scenarioName)) {
      return this.scenarios.get(scenarioName);
    }

    // 🆕 Gunakan findScenario untuk locate file
    const scenarioPath = await this.findScenario(scenarioName);
    const scenarioModule = await import(`file://${scenarioPath}`);
    const ScenarioClass = scenarioModule.default;

    const instance = new ScenarioClass(this.cdp);
    
    // Load adapters
    await this.loadAdapters(scenarioName, instance);

    this.scenarios.set(scenarioName, instance);
    return instance;
  }

  async loadAdapters(scenarioName, scenarioInstance) {
    // Cari adapters di semua path
    for (const basePath of this.searchPaths) {
      const adaptersDir = path.join(basePath, scenarioName, 'adapters');
      
      try {
        const files = await fs.readdir(adaptersDir);
        const adapterFiles = files.filter(f => f.endsWith('Adapter.js'));

        for (const file of adapterFiles) {
          const adapterPath = path.join(adaptersDir, file);
          const adapterModule = await import(`file://${adapterPath}`);
          const AdapterClass = adapterModule.default;

          const adapterName = AdapterClass.adapterName || file.replace('Adapter.js', '');
          
          // Avoid duplicate adapters
          if (!scenarioInstance.adapters.has(adapterName)) {
            scenarioInstance.registerAdapter(
              adapterName, 
              new AdapterClass(this.cdp)
            );
          }
        }
      } catch (err) {
        // Adapters dir not found in this path, continue
        continue;
      }
    }
  }

  async unloadAll() {
  for (const [name, instance] of this.scenarios) {
    if (typeof instance.destroy === 'function') {
      await instance.destroy();
    }
    console.log(`   🗑️  [${name}] Scenario unloaded`);
  }
  this.scenarios.clear();
}

  async run(scenarioName, params) {
    const scenario = await this.loadScenario(scenarioName);
    return await scenario.execute(params);
  }
}