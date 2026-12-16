// src/plugins/readPlugin.config.js
/**
 * Konfigurasi untuk ReadPlugin
 */
export default {
  outputFormat: 'markdown',
  maxNodes: 500,
  filterRoles: [`heading`,`link`],
  includeBoundingBox: false,
  timeout: 10000,
  customFormatter: null
};
