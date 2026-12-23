// src/exporters/JsonExporter.js
import { BaseExporter } from './BaseExporter.js';

export class JsonExporter extends BaseExporter {
  static get formatName() { return 'json'; }

  async export(destination) {
    const data = {
      ...this.metadata,
      results: this.results
    };

    const content = JSON.stringify(data, null, 2);

    if (destination === '-') {
      console.log(content);
      return { path: 'stdout', count: this.results.length };
    }

    await Bun.write(destination, content);
    return { path: destination, count: this.results.length };
  }
}