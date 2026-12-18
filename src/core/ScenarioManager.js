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

  async findScenario(scenarioName) {
    // Cari scenario di semua path yang dikonfigurasi
    for (const basePath of this.searchPaths) {
      const scenarioPath = path.join(basePath, scenarioName, `${scenarioName}.js`);
      
      try {
        await fs.access(scenarioPath);
        return scenarioPath; // Found!
      } catch (err) {
        // Not found in this path, continue searching
        continue;
      }
    }
    
    throw new Error(
      `Scenario "${scenarioName}" tidak ditemukan di path manapun:\n` +
      this.searchPaths.map(p => `  - ${p}`).join('\n')
    );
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