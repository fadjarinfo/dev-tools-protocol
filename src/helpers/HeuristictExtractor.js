// src/helpers/HeuristicExtractor.js
export class HeuristicExtractor {
  constructor(cdp) {
    this.cdp = cdp;
  }

  async extractContent(rootNodeId) {
    console.log('[Heuristic] Mencoba deteksi konten utama...');
    
    // Step 1: Ambil semua text nodes dengan parent-nya
    const candidates = await this.getContentCandidates(rootNodeId);
    
    // Step 2: Score setiap candidate berdasarkan text density
    const scored = this.scoreCandidates(candidates);
    
    // Step 3: Pilih candidate dengan score tertinggi
    const best = scored[0];
    
    if (best && best.score >= this.config.minConfidence) {
      console.log(`[Heuristic] Ditemukan konten dengan confidence: ${best.score}`);
      return {
        strategy: 'heuristic',
        confidence: best.score,
        nodeId: best.nodeId,
        data: await this.extractFromNode(best.nodeId)
      };
    }
    
    // Fallback: Full page
    console.log('[Heuristic] Tidak ada konten yang cukup confident, gunakan full page');
    return {
      strategy: 'full-page',
      confidence: 0,
      nodeId: rootNodeId,
      data: await this.extractFromNode(rootNodeId)
    };
  }

  async getContentCandidates(rootNodeId) {
    // Cari elemen yang berpotensi sebagai konten utama
    const selectors = [
      'article',
      '[role="main"]',
      '.post',
      '.article',
      '.content',
      '#content',
      'main'
    ];
    
    const candidates = [];
    
    for (const selector of selectors) {
      const nodeIds = await this.querySelectorAll(rootNodeId, selector);
      
      for (const nodeId of nodeIds) {
        const info = await this.getNodeInfo(nodeId);
        candidates.push({
          nodeId: nodeId,
          selector: selector,
          textLength: info.textLength,
          linkDensity: info.linkDensity,
          childCount: info.childCount
        });
      }
    }
    
    return candidates;
  }

  scoreCandidates(candidates) {
    return candidates
      .map(candidate => {
        // Scoring algorithm sederhana
        let score = 0;
        
        // Text length (lebih panjang = lebih baik, tapi ada limit)
        if (candidate.textLength > 200) {
          score += Math.min(candidate.textLength / 100, 5);
        }
        
        // Link density (lebih rendah = lebih baik, bukan navigation)
        if (candidate.linkDensity < 0.3) {
          score += 3;
        } else if (candidate.linkDensity < 0.5) {
          score += 1;
        }
        
        // Child count (moderate = lebih baik)
        if (candidate.childCount > 3 && candidate.childCount < 50) {
          score += 2;
        }
        
        return {
          ...candidate,
          score: score
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  async getNodeInfo(nodeId) {
    // Ambil informasi node via Runtime.evaluate
    const result = await this.cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const node = document.querySelector('[data-node-id="${nodeId}"]');
          if (!node) return null;
          
          const text = node.innerText || '';
          const links = node.querySelectorAll('a');
          let linkText = '';
          links.forEach(link => linkText += link.innerText);
          
          return {
            textLength: text.length,
            linkDensity: text.length > 0 ? linkText.length / text.length : 0,
            childCount: node.children.length
          };
        })()
      `,
      returnByValue: true
    });
    
    return result.result.value || {
      textLength: 0,
      linkDensity: 1,
      childCount: 0
    };
  }

  async querySelectorAll(nodeId, selector) {
    try {
      const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', {
        nodeId: nodeId,
        selector: selector
      });
      return nodeIds || [];
    } catch {
      return [];
    }
  }

  async extractFromNode(nodeId) {
    // Gunakan getPartialAXTree seperti sebelumnya
    const { nodes } = await this.cdp.send('Accessibility.getPartialAXTree', {
      backendNodeId: await this.getBackendNodeId(nodeId),
      fetchRelatives: false
    });
    
    return nodes
      .filter(n => n.name?.value && n.role?.value !== 'none')
      .map(n => ({
        role: n.role.value,
        name: n.name.value
      }));
  }

  async getBackendNodeId(nodeId) {
    const { node } = await this.cdp.send('DOM.describeNode', { nodeId });
    return node.backendNodeId;
  }
}