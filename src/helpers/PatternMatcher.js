// src/helpers/PatternMatcher.js
export class PatternMatcher {
  constructor(cdp, config) {
    this.cdp = cdp;
    this.config = config;
  }

  async findSections(rootNodeId) {
    const sections = {};
    
    for (const [sectionName, selector] of Object.entries(this.config.sectionPatterns)) {
      const nodeIds = await this.querySelectorAll(rootNodeId, selector);
      
      if (nodeIds.length > 0) {
        sections[sectionName] = nodeIds[0]; // Ambil yang pertama
      }
    }
    
    return sections;
  }

  async querySelectorAll(nodeId, selector) {
    try {
      const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', {
        nodeId: nodeId,
        selector: selector
      });
      return nodeIds || [];
    } catch (error) {
      return [];
    }
  }
}