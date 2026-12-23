// src/exporters/index.js
import { JsonExporter } from './JsonExporter.js';
import { CsvExporter } from './CsvExporter.js';

const exporters = {
  json: JsonExporter,
  csv: CsvExporter
};

/**
 * Buat exporter instance berdasarkan format name
 * @param {string} format - 'json' | 'csv'
 * @param {Array} results
 * @param {object} metadata
 * @returns {BaseExporter}
 */
export function createExporter(format, results, metadata = {}) {
  const ExporterClass = exporters[format.toLowerCase()];
  if (!ExporterClass) {
    const available = Object.keys(exporters).join(', ');
    throw new Error(`Unknown export format "${format}". Available: ${available}`);
  }
  return new ExporterClass(results, metadata);
}

/** List semua format yang didukung */
export function listExportFormats() {
  return Object.entries(exporters).map(([name, cls]) => ({
    name,
    className: cls.name
  }));
}

export { BaseExporter } from './BaseExporter.js';
export { JsonExporter } from './JsonExporter.js';
export { CsvExporter } from './CsvExporter.js';