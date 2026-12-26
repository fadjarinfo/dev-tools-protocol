// src/plugins/readPlugin.js
import {
  buildMeaningfulSubtree,
  filterMeaningfulNodes,
  getTreeStats
} from '../helpers/axTreeFilter.js';
import config from './readPlugin.config.js';

export default class ReadPlugin {
  static pluginName = 'read';

  static STRUCTURAL_ROLES = new Set([
    'article', 'list', 'listitem', 'table', 'row', 'cell',
    'navigation', 'banner', 'contentinfo', 'complementary',
    'main', 'region', 'form', 'dialog', 'tree', 'treeitem'
  ]);

  constructor(cdp) {
    this.cdp = cdp;
    // Precedence: defaults → file config → runtime globalConfig (tertinggi)
    this.config = {
      outputFormat: 'json',
      maxNodes: 1000,
      maxBboxNodes: 100,
      filterRoles: [],
      includeBoundingBox: false,
      timeout: 10000,
      customFormatter: null,
      ...config,
      ...cdp.globalConfig
    };
  }

  async init() {
    await this._withTimeout(this.cdp.send('DOM.enable'), 'DOM.enable');
    await this._withTimeout(this.cdp.send('Accessibility.enable'), 'Accessibility.enable');
  }

  /**
   * Bungkus promise CDP dengan timeout.
   * Timer dibersihkan via .finally() untuk mencegah memory leak.
   * Guard: timeout 0/NaN/negatif → fallback ke 10s.
   */
  _withTimeout(promise, label = 'CDP call') {
    const ms = Number.isFinite(this.config.timeout) && this.config.timeout > 0
      ? this.config.timeout
      : 10000;

    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timeout ${ms}ms: ${label}`)), ms);
    });

    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  /**
   * Filter pipeline terpusat: meaningful → filterRoles → structural → maxNodes.
   * Digunakan oleh getPageSemantics() dan getSectionSemantics() untuk menjamin konsistensi.
   * @param {Array} nodes - Raw AXTree nodes
   * @param {object} cfg - Effective config (bisa dari adapter merge)
   */
  _filterAndLimitNodes(nodes, cfg) {
    let cleanData = filterMeaningfulNodes(nodes);

    // Case-insensitive Set untuk O(1) lookup + konsistensi dengan BBOX_ROLE_PRIORITY
    const hasRoleFilter = cfg.filterRoles && cfg.filterRoles.length > 0;
    const roleFilterSet = hasRoleFilter
      ? new Set(cfg.filterRoles.map((r) => String(r).toLowerCase()))
      : null;

    cleanData = cleanData.filter((n) => {
      const role = n.role?.value;
      if (!role || role === 'none') return false;

      // ✅ Selalu gunakan lowercase untuk semua lookup (defensif terhadap casing CDP)
      const roleLower = role.toLowerCase();

      // Node struktural: dipertahankan, KECUALI filterRoles aktif
      // maka hanya role yang explicitly masuk allowlist yang lolos
      if (ReadPlugin.STRUCTURAL_ROLES.has(roleLower)) {
        return !roleFilterSet || roleFilterSet.has(roleLower);
      }

      // Node non-struktural: harus punya nama + lolos allowlist
      if (!n.name?.value) return false;
      return !roleFilterSet || roleFilterSet.has(roleLower);
    });

    // Guard maxNodes: NaN/undefined/negatif → fallback 1000
    const maxNodes = Number.isFinite(cfg.maxNodes) && cfg.maxNodes > 0
      ? cfg.maxNodes
      : 1000;

    return cleanData.slice(0, maxNodes);
  }

  /**
   * Helper privat: resolve backendNodeId dari CSS selector.
   * Fallback tunggal untuk menghindari duplikasi logika re-query.
   */
  async _resolveBackendNodeIdBySelector(selector) {
    if (!selector) return null;

    try {
      const { root } = await this._withTimeout(
        this.cdp.send('DOM.getDocument'),
        'DOM.getDocument'
      );
      const { nodeIds } = await this._withTimeout(
        this.cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector }),
        `querySelectorAll(${selector})`
      );

      if (!nodeIds?.length) return null;

      const { node } = await this._withTimeout(
        this.cdp.send('DOM.describeNode', { nodeId: nodeIds[0] }),
        `describeNode(${selector})`
      );

      return node?.backendNodeId ?? null;
    } catch (_e) {
      return null;
    }
  }

  async getPageSemantics() {
    try {
      const { nodes } = await this._withTimeout(
        this.cdp.send('Accessibility.getFullAXTree'),
        'getFullAXTree'
      );

      // Gunakan filter pipeline terpusat
      const cleanData = this._filterAndLimitNodes(nodes, this.config);

      // Batch bbox dengan priority sorting dan safety valve
      const bboxMap = new Map();

      if (this.config.includeBoundingBox) {
        // Case-insensitive: CDP mengembalikan lowercase (statictext, bukan StaticText)
        const BBOX_ROLE_PRIORITY = {
          heading: 0, statictext: 1, paragraph: 1, listitem: 1,
          table: 1, code: 1, link: 2, button: 2, textbox: 2, image: 3,
          banner: 10, navigation: 10, contentinfo: 10, complementary: 9, search: 9
        };

        const uniqueEntries = cleanData
          .filter((n) => n.backendDOMNodeId)
          .map((n) => ({
            backendDOMNodeId: n.backendDOMNodeId,
            role: n.role?.value ?? 'unknown'
          }));

        const seen = new Set();
        const deduped = uniqueEntries.filter((entry) => {
          if (seen.has(entry.backendDOMNodeId)) return false;
          seen.add(entry.backendDOMNodeId);
          return true;
        });

        // Normalisasi key ke lowercase saat lookup
        deduped.sort((a, b) =>
          (BBOX_ROLE_PRIORITY[a.role.toLowerCase()] ?? 5) -
          (BBOX_ROLE_PRIORITY[b.role.toLowerCase()] ?? 5)
        );

        // Guard maxBboxNodes: NaN/undefined/negatif → fallback 100
        const safeMaxBbox = Number.isFinite(this.config.maxBboxNodes) && this.config.maxBboxNodes > 0
          ? this.config.maxBboxNodes
          : 100;

        const limitedIds = deduped
          .slice(0, safeMaxBbox)
          .map((e) => e.backendDOMNodeId);

        const concurrency = 6;
        for (let i = 0; i < limitedIds.length; i += concurrency) {
          const batch = limitedIds.slice(i, i + concurrency);
          await Promise.all(
            batch.map(async (backendNodeId) => {
              try {
                const { model } = await this._withTimeout(
                  this.cdp.send('DOM.getBoxModel', { backendNodeId }),
                  `getBoxModel(${backendNodeId})`
                );
                // Guard: pastikan border array valid sebelum destructuring
                if (Array.isArray(model?.border) && model.border.length >= 2) {
                  const [x, y] = model.border;
                  bboxMap.set(backendNodeId, {
                    x, y, width: model.width, height: model.height
                  });
                }
              } catch (_e) {
                // Node tidak punya layout box atau sudah terlepas dari DOM
              }
            })
          );
        }
      }

      // Shape konsisten: description disertakan seperti getSectionSemantics
      const mappedData = cleanData.map((n) => {
        const bbox = n.backendDOMNodeId ? bboxMap.get(n.backendDOMNodeId) : undefined;
        return {
          role: n.role?.value ?? 'unknown',
          name: n.name?.value ?? '',
          ...(n.description?.value ? { description: n.description.value } : {}),
          ...(bbox && { bbox })
        };
      });

      // Custom formatter gagal → fallback ke format default, jangan buang data
      if (this.config.customFormatter) {
        try {
          return {
            success: true,
            format: 'custom',
            data: this.config.customFormatter(mappedData)
          };
        } catch (err) {
          console.warn(`[ReadPlugin] customFormatter gagal, fallback ke ${this.config.outputFormat}: ${err.message}`);
          // Fall through ke format default
        }
      }

      if (this.config.outputFormat === 'markdown') {
        return {
          success: true,
          format: 'markdown',
          data: this.formatAsMarkdown(mappedData)
        };
      }

      return {
        success: true,
        format: 'json',
        data: mappedData
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getPageStructure(adapter = null) {
    // Ambil adapter config sekali, hindari pemanggilan ganda
    const adapterConfig = adapter?.getConfig?.();

    // Filter undefined/null dari adapter config sebelum merge
    const effectiveConfig = adapterConfig
      ? {
          ...this.config,
          ...Object.fromEntries(
            Object.entries(adapterConfig).filter(([_, v]) => v != null)
          )
        }
      : this.config;

    console.log('[ReadPlugin] Mengidentifikasi section utama...');
    const sections = await this.getPageSections(effectiveConfig);

    console.log(`[ReadPlugin] Ditemukan ${Object.keys(sections).length} section`);

    const result = {};
    let hasPartialError = false;

    for (const [sectionName, sectionMeta] of Object.entries(sections)) {
      console.log(`[ReadPlugin] Membaca section: ${sectionName}`);

      try {
        // Pass effectiveConfig agar filterRoles & maxNodes dihormati per-section
        const semantics = await this.getSectionSemantics(sectionMeta, effectiveConfig);
        result[sectionName] = {
          nodeCount: semantics.length,
          data: semantics
        };
      } catch (err) {
        console.warn(`[ReadPlugin] Gagal membaca section "${sectionName}": ${err.message}`);
        result[sectionName] = {
          nodeCount: 0,
          data: [],
          error: err.message
        };
        hasPartialError = true;
      }
    }

    return {
      success: true,
      partialError: hasPartialError,
      sections: result
    };
  }

  async getPageSections(cfg = this.config) {
    let root;
    try {
      const doc = await this._withTimeout(
        this.cdp.send('DOM.getDocument'),
        'DOM.getDocument'
      );
      root = doc.root;
    } catch (err) {
      console.warn(`[ReadPlugin] Gagal mengambil DOM document: ${err.message}`);
      return {};
    }

    // Validasi isi sectionPatterns, bukan truthiness (empty object = gunakan default)
    const sectionPatterns = Object.keys(cfg.sectionPatterns ?? {}).length
      ? cfg.sectionPatterns
      : {
          header: 'header, [role="banner"], #header, .header',
          navigation: 'nav, [role="navigation"], #nav, .nav',
          sidebar: 'aside, [role="complementary"], #sidebar, .sidebar',
          content: 'main, [role="main"], article, #content, .content',
          footer: 'footer, [role="contentinfo"], #footer, .footer'
        };

    const sections = {};
    for (const [sectionName, selector] of Object.entries(sectionPatterns)) {
      try {
        const { nodeIds } = await this._withTimeout(
          this.cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector }),
          `querySelectorAll(${sectionName})`
        );

        if (nodeIds.length > 0) {
          const domNodeId = nodeIds[0];
          let backendNodeId = null;
          try {
            const { node } = await this._withTimeout(
              this.cdp.send('DOM.describeNode', { nodeId: domNodeId }),
              `describeNode(${sectionName})`
            );
            backendNodeId = node?.backendNodeId ?? null;
          } catch (_e) {
            // describeNode gagal, lanjutkan tanpa backendNodeId
          }

          sections[sectionName] = { nodeId: domNodeId, backendNodeId, selector };
        }
      } catch (err) {
        console.warn(`[ReadPlugin] Gagal identifikasi section "${sectionName}": ${err.message}`);
      }
    }

    return sections;
  }

  /**
   * Membaca semantik dari satu section halaman.
   *
   * ⚠️ BREAKING CHANGE (v2.x): Method ini sekarang MELEMPAR ERROR
   * jika section tidak dapat di-resolve setelah semua fallback dicoba.
   * Sebelumnya mengembalikan [] secara silent.
   *
   * Caller HARUS membungkus pemanggilan dalam try/catch,
   * atau menggunakan getPageStructure() yang sudah menangani error per-section.
   *
   * @param {object|number} sectionMeta - Metadata section atau legacy nodeId
   * @param {object} effectiveConfig - Config hasil merge (adapter + global)
   * @throws {Error} Jika backendNodeId tidak dapat di-resolve atau AXTree gagal
   */
  async getSectionSemantics(sectionMeta, effectiveConfig = this.config) {
    // Guard tipe: backward compat dengan pemanggil lama yang mengirim number
    const meta = typeof sectionMeta === 'number'
      ? { nodeId: sectionMeta, backendNodeId: null, selector: null }
      : sectionMeta;

    let backendNodeId = meta?.backendNodeId ?? null;

    // Fast path: coba resolve dari nodeId jika backendNodeId belum ada
    if (!backendNodeId && meta?.nodeId) {
      try {
        const { node } = await this._withTimeout(
          this.cdp.send('DOM.describeNode', { nodeId: meta.nodeId }),
          `describeNode(${meta.nodeId})`
        );
        backendNodeId = node?.backendNodeId ?? null;
      } catch (_e) {
        // nodeId stale atau invalid, lanjut ke fallback selector
      }
    }

    // Fallback tunggal: re-query via selector menggunakan helper privat
    if (!backendNodeId && meta?.selector) {
      console.warn(`[ReadPlugin] Fallback re-query untuk selector: ${meta.selector}`);
      backendNodeId = await this._resolveBackendNodeIdBySelector(meta.selector);
    }

    // Lemparkan error eksplisit jika semua path gagal
    // Ini memungkinkan getPageStructure() mendeteksi partial failure
    if (!backendNodeId) {
      throw new Error(
        `Section tidak dapat di-resolve: ${meta?.selector ?? meta?.nodeId ?? 'unknown'}`
      );
    }

    // Guard: getPartialAXTree bisa gagal jika backendNodeId stale setelah resolve
    let nodes = [];
    try {
      const result = await this._withTimeout(
        this.cdp.send('Accessibility.getPartialAXTree', {
          backendNodeId,
          fetchRelatives: false
        }),
        `getPartialAXTree(${backendNodeId})`
      );
      nodes = result?.nodes ?? [];
    } catch (_e) {
      // backendNodeId stale → coba fallback selector sekali lagi
      if (meta?.selector) {
        console.warn(`[ReadPlugin] AXTree gagal untuk ${meta.selector}, retry via re-query...`);
        const freshBackendNodeId = await this._resolveBackendNodeIdBySelector(meta.selector);

        if (freshBackendNodeId) {
          try {
            const retryResult = await this._withTimeout(
              this.cdp.send('Accessibility.getPartialAXTree', {
                backendNodeId: freshBackendNodeId,
                fetchRelatives: false
              }),
              `getPartialAXTree(retry-${freshBackendNodeId})`
            );
            nodes = retryResult?.nodes ?? [];
          } catch (_retryErr) {
            // Retry juga gagal → lempar error agar terdeteksi sebagai partial failure
            throw new Error(`AXTree gagal untuk ${meta.selector}: ${_retryErr.message}`);
          }
        } else {
          throw new Error(`AXTree gagal dan re-query tidak menemukan node untuk ${meta.selector}`);
        }
      } else {
        throw new Error(`AXTree gagal untuk backendNodeId ${backendNodeId}: ${_e.message}`);
      }
    }

    // Gunakan filter pipeline terpusat — konsisten dengan getPageSemantics
    const cleanData = this._filterAndLimitNodes(nodes, effectiveConfig);

    return cleanData.map((n) => ({
      role: n.role?.value ?? 'unknown',
      name: n.name?.value ?? '',
      ...(n.description?.value ? { description: n.description.value } : {})
    }));
  }

  async getFullTreeForVisualization() {
    try {
      const { nodes } = await this._withTimeout(
        this.cdp.send('Accessibility.getFullAXTree'),
        'getFullAXTree'
      );
      const filteredNodes = buildMeaningfulSubtree(nodes);
      const stats = getTreeStats(nodes);

      return {
        success: true,
        format: 'tree',
        data: filteredNodes,
        meta: { ...stats, timestamp: new Date().toISOString() }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  async getTreeStatsSummary() {
    try {
      const { nodes } = await this._withTimeout(
        this.cdp.send('Accessibility.getFullAXTree'),
        'getFullAXTree'
      );
      const stats = getTreeStats(nodes);

      const roles = {};
      filterMeaningfulNodes(nodes).forEach((n) => {
        const role = n.role?.value || 'unknown';
        roles[role] = (roles[role] || 0) + 1;
      });

      // O(n) alih-alih O(n²) spread reduce
      const sortedRoles = Object.entries(roles).sort((a, b) => b[1] - a[1]);

      return {
        success: true,
        data: {
          ...stats,
          roleDistribution: Object.fromEntries(sortedRoles)
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  formatAsMarkdown(nodes) {
    return nodes
      .map((node) => {
        const indent = node.role === 'heading' ? '# ' : '- ';
        // Sanitasi newline agar list/heading tetap rapi
        const safeName = (node.name ?? '').replace(/\r?\n+/g, ' ').trim();
        return `${indent}**${node.role}**: ${safeName}`;
      })
      .join('\n');
  }

  async destroy() {
    try {
      await this._withTimeout(this.cdp.send('Accessibility.disable'), 'Accessibility.disable');
    } catch (_e) {}

    try {
      await this._withTimeout(this.cdp.send('DOM.disable'), 'DOM.disable');
    } catch (_e) {}
  }

  getTools() {
    return [{
      name: 'read_page',
      description: 'Membaca struktur semantik halaman',
      handler: this.getPageSemantics.bind(this)
    }];
  }
}