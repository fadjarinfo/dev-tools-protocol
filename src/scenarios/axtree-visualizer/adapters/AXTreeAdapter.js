export default class AXTreeAdapter {
  static adapterName = 'axtree';

  constructor(cdp) {
    this.cdp = cdp;
  }

  async init() {
    await this.cdp.send('Accessibility.enable');
  }

  /**
   * Kriteria "meaningful node" - satu sumber kebenaran
   */
  isMeaningful(node) {
    return (
      node &&
      node.name?.value &&
      node.role?.value !== 'none' &&
      node.role?.value !== 'InlineTextBox' &&
      !node.ignored
    );
  }

  /**
   * Tree-view: meaningful nodes + ancestors (hierarki terjaga)
   */
  async getTree() {
    const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
    const allNodes = nodes || [];

    // Build lookup
    const nodeMap = new Map();
    allNodes.forEach(n => nodeMap.set(n.nodeId, n));

    // Trace meaningful + ancestors
    const keepIds = new Set();
    allNodes.filter(n => this.isMeaningful(n)).forEach(node => {
      let current = node;
      while (current) {
        keepIds.add(current.nodeId);
        current = nodeMap.get(current.parentId);
      }
    });

    return {
      success: true,
      data: allNodes.filter(n => keepIds.has(n.nodeId)),
      meta: {
        total: allNodes.length,
        filtered: keepIds.size,
        timestamp: new Date().toISOString()
      }
    };
  }

  /**
   * Raw tree untuk debugging
   */
  async getRawTree() {
    const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
    return { success: true, data: nodes || [] };
  }

  /**
   * Statistik ringkas
   */
  async getStats() {
    const { nodes } = await this.cdp.send('Accessibility.getFullAXTree');
    const allNodes = nodes || [];

    const roles = {};
    let meaningful = 0;
    let ignored = 0;

    allNodes.forEach(n => {
      if (n.ignored) ignored++;
      if (this.isMeaningful(n)) {
        meaningful++;
        const role = n.role?.value || 'unknown';
        roles[role] = (roles[role] || 0) + 1;
      }
    });

    return {
      success: true,
      data: {
        total: allNodes.length,
        meaningful,
        ignored,
        roles
      }
    };
  }

  async destroy() {
    await this.cdp.send('Accessibility.disable');
  }
}