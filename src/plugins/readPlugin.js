// src/plugins/readPlugin.js
import {
  buildMeaningfulSubtree,
  filterMeaningfulNodes,
  getTreeStats
} from '../helpers/axTreeFilter.js';
import config from './readPlugin.config.js';

export default class ReadPlugin {
  static pluginName = 'read';

  constructor(cdp) {
    this.cdp = cdp;
    // ✅ PERTAHANKAN default values + hierarchical config
    this.config = {
      outputFormat: 'json',
      maxNodes: 1000,
      filterRoles: [],
      includeBoundingBox: false,
      timeout: 10000,
      customFormatter: null,
      ...cdp.globalConfig,
      ...config
    };
  }

  async init() {
    await this.cdp.send('DOM.enable');
    await this.cdp.send('Accessibility.enable');
  }

  // ✅ PERTAHANKAN method existing
  async getPageSemantics() {
    try {
      const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
      let cleanData = filterMeaningfulNodes(nodes);

      if (this.config.filterRoles && this.config.filterRoles.length > 0) {
        cleanData = cleanData.filter(n =>
          this.config.filterRoles.includes(n.role.value)
        );
      }

      cleanData = cleanData.slice(0, this.config.maxNodes);
      cleanData = cleanData.map(n => ({
        role: n.role.value,
        name: n.name.value,
        ...(this.config.includeBoundingBox && { bbox: n.location?.value })
      }));

      if (this.config.customFormatter) {
        return {
          success: true,
          format: 'custom',
          data: this.config.customFormatter(cleanData)
        };
      } else if (this.config.outputFormat === 'markdown') {
        return {
          success: true,
          format: 'markdown',
          data: this.formatAsMarkdown(cleanData)
        };
      } else {
        return {
          success: true,
          format: 'json',
          data: cleanData
        };
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // ✅ PERTAHANKAN method existing
  async getPageStructure(adapter = null) {
    // 🆕 Tambahan: merge adapter config jika ada
    const effectiveConfig = adapter?.getConfig?.()
      ? { ...this.config, ...adapter.getConfig() }
      : this.config;

    console.log('[ReadPlugin] Mengidentifikasi section utama...');
    const sections = await this.getPageSections(effectiveConfig);

    console.log(`[ReadPlugin] Ditemukan ${Object.keys(sections).length} section`);

    const result = {};
    for (const [sectionName, nodeId] of Object.entries(sections)) {
      console.log(`[ReadPlugin] Membaca section: ${sectionName}`);
      const semantics = await this.getSectionSemantics(nodeId);
      result[sectionName] = {
        nodeCount: semantics.length,
        data: semantics
      };
    }

    return {
      success: true,
      sections: result
    };
  }

  // ✅ PERTAHANKAN method existing dengan tambahan parameter config
  async getPageSections(config = this.config) {
    await this.cdp.send('DOM.enable');
    const { root } = await this.cdp.send('DOM.getDocument');

    // 🆕 Gunakan sectionPatterns dari config jika ada
    const sectionPatterns = config.sectionPatterns || {
      header: 'header, [role="banner"], #header, .header',
      navigation: 'nav, [role="navigation"], #nav, .nav',
      sidebar: 'aside, [role="complementary"], #sidebar, .sidebar',
      content: 'main, [role="main"], article, #content, .content',
      footer: 'footer, [role="contentinfo"], #footer, .footer'
    };

    const sections = {};
    for (const [sectionName, selector] of Object.entries(sectionPatterns)) {
      const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', {
        nodeId: root.nodeId,
        selector: selector
      });

      if (nodeIds.length > 0) {
        sections[sectionName] = nodeIds[0];
      }
    }

    return sections;
  }

  // ✅ PERTAHANKAN method existing
  async getSectionSemantics(sectionNodeId) {
    await this.cdp.send('Accessibility.enable');
    const { nodes } = await this.cdp.send('Accessibility.getPartialAXTree', {
      nodeId: sectionNodeId,
      fetchRelatives: false
    });

    return nodes
      .filter(n => n.name?.value && n.role?.value !== 'none')
      .map(n => ({
        role: n.role.value,
        name: n.name.value,
        description: n.description?.value
      }));
  }

  // ✅ PERTAHANKAN method existing
  async getFullTreeForVisualization() {
    try {
      const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
      const filteredNodes = buildMeaningfulSubtree(nodes);
      const stats = getTreeStats(nodes);

      return {
        success: true,
        format: 'tree',
        data: filteredNodes,
        meta: {
          ...stats,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // ✅ PERTAHANKAN method existing
  async getTreeStats() {
    try {
      const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
      const stats = getTreeStats(nodes);

      const roles = {};
      filterMeaningfulNodes(nodes).forEach(n => {
        const role = n.role?.value || 'unknown';
        roles[role] = (roles[role] || 0) + 1;
      });

      return {
        success: true,
        data: {
          ...stats,
          roles: Object.entries(roles)
            .sort((a, b) => b[1] - a[1])
            .reduce((acc, [k, v]) => ({ ...acc, [k]: v }), {})
        }
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // ✅ PERTAHANKAN method existing
  formatAsMarkdown(nodes) {
    return nodes.map(node => {
      const indent = node.role === 'heading' ? `# ` : '- ';
      return `${indent}**${node.role}**: ${node.name}`;
    }).join('\n');
  }

  // ✅ PERTAHANKAN method existing
  async destroy() {
    await this.cdp.send('Accessibility.disable');
  }

  // ✅ PERTAHANKAN method existing
  getTools() {
    return [{
      name: 'read_page',
      description: 'Membaca struktur semantik halaman',
      handler: this.getPageSemantics.bind(this)
    }];
  }
}