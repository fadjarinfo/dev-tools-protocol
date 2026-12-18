// src/scenarios/adapters/AdminLTEAdapter.js
import GenericDocumentationAdapter from "./GenericDocumentationAdapter.js";

export default class AdminLTEAdapter extends GenericDocumentationAdapter {
	static adapterName = "adminlte";
	static description = "Adapter untuk dokumentasi AdminLTE";
	static domains = ["adminlte.io", "adminlte.io/docs"];

	constructor(cdp) {
		super(cdp);
	}

	getConfig() {
		const baseConfig = super.getConfig();

		return {
			...baseConfig,

			// Override section patterns untuk AdminLTE docs
			sectionPatterns: {
				...baseConfig.sectionPatterns,

				// AdminLTE docs menggunakan class spesifik
				header: ".main-header, .navbar, header",
				navigation: ".sidebar, .main-sidebar, nav.main-sidebar",
				content: ".content-wrapper, .content, main",
				breadcrumb: ".content-header, .breadcrumb",
			},

			// AdminLTE punya struktur yang lebih predictable
			fallbackStrategy: "pattern-only",

			// Additional metadata untuk AdminLTE
			metadata: {
				framework: "AdminLTE 3",
				docType: "component-library",
			},
		};
	}

	/**
	 * AdminLTE-specific: deteksi versi dari URL
	 */
	detectVersion(url) {
		const match = url.match(/\/docs\/([\d.]+)\//);
		return match ? match[1] : "3.0";
	}

	/**
	 * AdminLTE-specific: kategorisasi navigation items
	 */
	categorizeNavigation(links) {
		const categories = {
			getting_started: [],
			layout: [],
			components: [],
			javascript: [],
			plugins: [],
			other: [],
		};

		for (const link of links) {
			const text = link.text.toLowerCase();

			if (text.includes("installation") || text.includes("dependencies")) {
				categories.getting_started.push(link);
			} else if (text.includes("layout")) {
				categories.layout.push(link);
			} else if (text.includes("component")) {
				categories.components.push(link);
			} else if (text.includes("javascript") || text.includes("js")) {
				categories.javascript.push(link);
			} else if (text.includes("plugin")) {
				categories.plugins.push(link);
			} else {
				categories.other.push(link);
			}
		}

		return categories;
	}
}
