// src/exporters/BaseExporter.js

/**
 * Base class untuk semua exporter.
 * Setiap exporter menerima results array + metadata,
 * lalu menulis ke destination (file path atau stream).
 */
export class BaseExporter {
  constructor(results, metadata = {}) {
    this.results = results;
    this.metadata = {
      exportedAt: new Date().toISOString(),
      totalResults: results.length,
      ...metadata
    };
  }

  /**
   * @param {string} destination - File path atau '-' untuk stdout
   * @returns {Promise<{ path: string, count: number }>}
   */
  async export(destination) {
    throw new Error(`${this.constructor.name}.export() not implemented`);
  }

  /** Format name untuk logging/registry */
  static get formatName() {
    throw new Error('formatName not defined');
  }
}