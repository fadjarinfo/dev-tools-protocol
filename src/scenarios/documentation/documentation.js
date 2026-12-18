// src/scenarios/documentation/documentation.js

export default class DocumentationScenario {
	static scenarioName = "documentation";
	static description =
		"Scenario untuk mengekstrak konten dari situs dokumentasi";

	constructor(cdp) {
		this.cdp = cdp;
		this.adapters = new Map();
	}

	registerAdapter(name, adapter) {
		this.adapters.set(name, adapter);
	}

	/**
	 * Deteksi otomatis adapter berdasarkan URL atau hostname
	 */
	detectAdapter(url) {
		for (const [name, adapter] of this.adapters) {
			if (adapter.constructor.domains) {
				if (
					adapter.constructor.domains.some((domain) => url.includes(domain))
				) {
					return adapter;
				}
			}
		}

    const generic = this.adapters.get('generic-documentation') 
    || this.adapters.get('generic');
  
    if (generic) {
      console.log(`   [Scenario] Tidak ada adapter spesifik untuk URL, gunakan generic`);
      return generic;
    }
  
    // Jika tidak ada sama sekali, return null
    return null;
	}

	/**
	 * Entry point utama
	 */
	async execute(params) {
		const { url, adapterName, action = "extractPage", ...rest } = params;
    
    // Pilih adapter: explicit > auto-detect > null
		let adapter;
		if (adapterName) {
			adapter = this.adapters.get(adapterName);
		} else if (url) {
			adapter = this.detectAdapter(url);
		}

    if (!adapter) {
      const available = Array.from(this.adapters.keys());
      throw new Error(
        `Adapter tidak ditemukan.\n` +
        `  URL: ${url}\n` +
        `  Adapter tersedia: ${available.join(', ') || '(kosong)'}`
      );
    }

		// Delegate ke adapter
		switch (action) {
			case "extractPage":
				return await this.extractDocumentationPage(adapter, rest);
			case "extractNavigation":
				return await this.extractNavigation(adapter, rest);
			case "extractContent":
				return await this.extractContent(adapter, rest);
			default:
				throw new Error(`Action "${action}" tidak didukung`);
		}
	}

	/**
	 * Ekstrak halaman dokumentasi secara lengkap
	 */
  async extractDocumentationPage(adapter) {
    const readPlugin = await this.getReadPlugin();
    const structure = await readPlugin.getPageStructure(adapter);
  
    if (!structure.success) {
      return structure;
    }
  
    // Bangun page object hanya dari section yang benar-benar ada
    const page = {};
  
    const nav = structure.sections.navigation || structure.sections.sidebar;
    if (nav) page.navigation = nav;
  
    const content = structure.sections.content || structure.sections.main;
    if (content) page.content = content;
  
    if (structure.sections.header) page.header = structure.sections.header;
    if (structure.sections.breadcrumb) page.breadcrumb = structure.sections.breadcrumb;
  
    return {
      success: true,
      scenario: 'documentation',
      adapter: adapter.constructor.adapterName,
      sectionsFound: Object.keys(page),  // ← Eksplisit: section mana yang berhasil
      page
    };
  }
  
	/**
	 * Ekstrak hanya navigation (daftar halaman)
	 */
	async extractNavigation(adapter, params) {
		const readPlugin = await this.getReadPlugin();
		const structure = await readPlugin.getPageStructure(adapter);

		if (!structure.success) {
			return structure;
		}

		const navSection =
			structure.sections.navigation || structure.sections.sidebar;

		return {
			success: true,
			scenario: "documentation",
			adapter: adapter.constructor.adapterName,
			navigation: navSection ? this.flattenLinks(navSection.data) : [],
		};
	}

	/**
	 * Ekstrak hanya konten utama
	 */
	async extractContent(adapter, params) {
		const readPlugin = await this.getReadPlugin();
		const structure = await readPlugin.getPageStructure(adapter);

		if (!structure.success) {
			return structure;
		}

		const contentSection =
			structure.sections.content || structure.sections.main;

		return {
			success: true,
			scenario: "documentation",
			adapter: adapter.constructor.adapterName,
			content: contentSection ? this.structureContent(contentSection.data) : [],
		};
	}

	/**
	 * Helper: ambil ReadPlugin dari CDPClient
	 */
	async getReadPlugin() {
		const readPlugin = this.cdp.activePlugins?.get("read");
		if (!readPlugin) {
			throw new Error('ReadPlugin tidak dimuat. Pastikan plugin "read" aktif.');
		}
		return readPlugin;
	}

	/**
	 * Helper: flatten link dari navigation
	 */
	flattenLinks(nodes) {
		return nodes
			.filter((n) => n.role === "link" && n.name)
			.map((n) => ({
				text: n.name.trim(),
				url: n.url || null,
			}))
			.filter((n) => n.text && !/^\s*$/.test(n.text));
	}

	/**
	 * Helper: struktur konten dengan hierarchy heading
	 */
	structureContent(nodes) {
		const result = [];
		let currentSection = null;

		for (const node of nodes) {
			if (node.role === "heading") {
				currentSection = {
					heading: node.name,
					level: this.getHeadingLevel(node.name),
					content: [],
				};
				result.push(currentSection);
			} else if (currentSection && node.name) {
				currentSection.content.push({
					role: node.role,
					text: node.name,
				});
			}
		}

		return result;
	}

	/**
	 * Helper: detect heading level dari format markdown atau nama
	 */
	getHeadingLevel(name) {
		// Jika format "# Heading", count #
		const match = name.match(/^(#+)/);
		if (match) return match[1].length;

		// Default level 1
		return 1;
	}
}
