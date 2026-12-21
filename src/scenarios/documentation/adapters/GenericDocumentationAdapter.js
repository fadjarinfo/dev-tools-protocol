// src/scenarios/documentation/adapters/GenericDocumentationAdapter.js

export default class GenericDocumentationAdapter {
	static adapterName = "generic-documentation";
	static description = "Adapter general untuk situs dokumentasi";

	constructor(cdp) {
		this.cdp = cdp;
	}

	getConfig() {
		return {
			sectionPatterns: {
				header: 'header, [role="banner"], .site-header, .docs-header',
				navigation: 'nav, [role="navigation"], .sidebar, .docs-nav, .toc',
				breadcrumb: 'nav.breadcrumb, .breadcrumbs, [aria-label="breadcrumb"]',
				content:
					'main, [role="main"], article, .content, .docs-content, .markdown-body',
				footer: 'footer, [role="contentinfo"], .site-footer',
			},
			extractionOrder: ["content", "navigation", "header", "breadcrumb"],
			primarySection: "content",
			fallbackStrategy: "heuristic",
		};
	}
}
