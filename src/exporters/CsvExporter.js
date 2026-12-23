// src/exporters/CsvExporter.js
import { BaseExporter } from './BaseExporter.js';

export class CsvExporter extends BaseExporter {
  static get formatName() { return 'csv'; }

  async export(destination) {
    const headers = ['position', 'title', 'url', 'snippet'];
    const escapeCsv = (val) => {
      const str = String(val ?? '');
      // Escape double quotes dan wrap jika ada comma/newline/quote
      if (str.includes('"') || str.includes(',') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = [
      headers.join(','),
      ...this.results.map(r =>
        headers.map(h => escapeCsv(r[h])).join(',')
      )
    ];

    const content = rows.join('\n') + '\n';

    if (destination === '-') {
      console.log(content);
      return { path: 'stdout', count: this.results.length };
    }

    await Bun.write(destination, content);
    return { path: destination, count: this.results.length };
  }
}