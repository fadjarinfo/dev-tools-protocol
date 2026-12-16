/**
 * Shared filter utilities untuk AXTree nodes
 * Kriteria "meaningful node" di satu tempat, reused di seluruh plugin
 */

/**
 * Cek apakah node bermakna (tidak ignored, punya name, role valid)
 * @param {Object} node - AXNode dari CDP
 * @returns {boolean}
 */
export function isMeaningfulNode(node) {
  return (
    node &&
    node.name?.value &&
    node.role?.value !== 'none' &&
    node.role?.value !== 'InlineTextBox' &&
    !node.ignored
  );
}

/**
 * Filter array nodes menjadi hanya yang bermakna
 * @param {Array} nodes - Array of AXNode
 * @returns {Array}
 */
export function filterMeaningfulNodes(nodes) {
  if (!nodes || !Array.isArray(nodes)) return [];
  return nodes.filter(isMeaningfulNode);
}

/**
 * Untuk tree-view: Ambil meaningful nodes + ancestors mereka
 * Menjaga hierarki agar tree tetap terstruktur
 * @param {Array} allNodes - Semua node dari getFullAXTree
 * @returns {Array} - Node-node yang perlu ditampilkan
 */
export function buildMeaningfulSubtree(allNodes) {
  if (!allNodes || allNodes.length === 0) return [];

  // Build lookup map untuk O(1) access
  const nodeMap = new Map();
  allNodes.forEach(n => nodeMap.set(n.nodeId, n));

  // Set untuk tracking node yang perlu ditampilkan
  const keepIds = new Set();

  // 1. Find semua meaningful nodes
  const meaningfulNodes = filterMeaningfulNodes(allNodes);

  // 2. Trace ancestor untuk setiap meaningful node
  meaningfulNodes.forEach(node => {
    let current = node;
    while (current) {
      keepIds.add(current.nodeId);
      const parent = nodeMap.get(current.parentId);
      current = parent;
    }
  });

  // 3. Return filtered nodes dengan hierarki utuh
  return allNodes.filter(n => keepIds.has(n.nodeId));
}

/**
 * Hitung statistik dari AXTree
 * @param {Array} nodes
 * @returns {Object}
 */
export function getTreeStats(nodes) {
  if (!nodes || nodes.length === 0) {
    return { total: 0, meaningful: 0, ignored: 0 };
  }

  const meaningful = filterMeaningfulNodes(nodes).length;
  const ignored = nodes.filter(n => n.ignored).length;

  return {
    total: nodes.length,
    meaningful,
    ignored,
    percentMeaningful: ((meaningful / nodes.length) * 100).toFixed(1) + '%'
  };
}