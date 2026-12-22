import { execSync } from "node:child_process";
import type * as Preset from "@docusaurus/preset-classic";
import type { NavbarItem } from "@docusaurus/theme-common";
import type { Config } from "@docusaurus/types";
import { themes } from "prism-react-renderer";

import tailwindPlugin from "./plugins/tailwind-config";
import sidebarsUnversioned from "./sidebarsUnversioned";

const extractPreprocessor = require("./plugins/extract-preprocessor");

const generateCurrentAndNextRedirects = (s: string): { from: string; to: string }[] => [
	{
		from: `/docs/${s}`,
		to: `/u/${s}`,
	},
	{
		from: `/docs/next/${s}`,
		to: `/u/${s}`,
	},
];

type SidebarItem = string | { id?: string; link?: { id?: string }; items?: SidebarItem[] };

function handleSidebarItems(items: SidebarItem[]): { from: string; to: string }[] {
	const arr = [];
	for (const item of items) {
		if (typeof item === "string") {
			arr.push(...generateCurrentAndNextRedirects(item));
		} else if (typeof item === "object") {
			arr.push(...backportRedirect(item));
		}
	}
	return arr;
}

// This function generates redirects for all items in the unversioned sidebars, so that if we move a doc from versioned to unversioned, we don't break existing links. It handles both string items (doc ids) and nested objects (categories with their own items).
const backportRedirect = (s: SidebarItem): { from: string; to: string }[] => {
	const arr = [];
	if (typeof s === "string") {
		arr.push(...generateCurrentAndNextRedirects(s));
		return arr;
	}
	const { id, link, items } = s;
	if (id) {
		arr.push(...generateCurrentAndNextRedirects(id));
	}
	if (link?.id) {
		arr.push(...generateCurrentAndNextRedirects(link.id));
	}
	if (items) {
		arr.push(...handleSidebarItems(items));
	}
	return arr;
};

const currentYear = new Date().getFullYear();

const ACADEMY_URL = `https://academy.crowdsec.net/courses?${
	process.env.NODE_ENV === "production" ? "utm_source=docs&utm_medium=menu&utm_campaign=top-menu&utm_id=academydocs" : ""
}`;

/** IF you make significant changes to the nav bar or side bars
 * make sure to have proper mapping in crowdsec-docs/src/sectionMap.ts */
const NAVBAR_ITEMS: NavbarItem[] = [
	{
		label: "Security Stack",
		position: "left",
		items: [
			{ type: "doc", docId: "intro", label: "Security Engine" },
			{ to: "/u/bouncers/intro", label: "Remediation Components" },
			{
				to: "/docs/appsec/intro",
				label: "Web Application Firewall (AppSec)",
			},
			{
				to: "/docs/appsec/bot_detection/intro",
				label: "Bot Detection",
				className: "navbar-item-new",
			},
			{ type: "doc", docId: "cscli/cscli", label: "cscli" },
			{ to: "/u/user_guides/intro", label: "Guides" },
			{
				type: "doc",
				label: "SDK",
				docId: "getting_started/sdk_intro",
			},
		],
	},
	{
		to: "/u/blocklists/getting_started",
		position: "left",
		label: "Blocklists",
	},
	{ to: "/u/cti_api/intro", position: "left", label: "IP Reputation & CTI" },
	{ to: "/u/console/intro", position: "left", label: "Console" },
	{
		type: "html",
		value: '<span class="navbar-separator" aria-hidden="true"></span>',
		position: "left",
	},
	{
		label: "APIs & Resources",
		position: "left",
		items: [
			{ to: "/u/cti_api/api_introduction", label: "CTI APIs" },
			{ to: "/u/console/service_api/getting_started", label: "Service API" },
			{
				to: "/u/user_guides/intro",
				label: "Guides",
			},
			{
				to: ACADEMY_URL,
				label: "Academy",
			},
		],
	},
	{
		to: "/u/troubleshooting/intro",
		position: "left",
		label: "FAQ/Troubleshooting",
	},
	{
		href: "https://roadmap.crowdsec.net",
		position: "right",
		title: "Features Roadmap",
		className: "header-roadmap-link header-icon-link invert dark:invert-0",
	},
	{
		href: "https://github.com/crowdsecurity/crowdsec",
		position: "right",
		title: "GitHub CrowdSecurity",
		className: "header-github-link header-icon-link invert dark:invert-0",
	},
	{
		href: "https://discord.gg/wGN7ShmEE8",
		position: "right",
		title: "Discord Community",
		className: "header-discord-link invert dark:invert-0",
	},
	{
		href: "https://discourse.crowdsec.net",
		position: "right",
		title: "Discourse Community",
		className: "header-discourse-link invert dark:invert-0",
	},
	{
		href: "https://hub.crowdsec.net/",
		position: "right",
		title: "CrowdSec Hub",
		className: "header-hub-link dark:invert",
	},
];

const FOOTER_LINKS = [
	{
		title: "Community",
		items: [
			{
				label: "GitHub",
				href: "https://github.com/crowdsecurity/crowdsec",
			},
			{ label: "Discourse", href: "https://discourse.crowdsec.net/" },
			{ label: "Discord", href: "https://discord.gg/crowdsec" },
			{ label: "X", href: "https://x.com/crowd_security" },
			{ label: "LinkedIn", href: "https://www.linkedin.com/company/crowdsec/" },
			{ label: "YouTube", href: "https://www.youtube.com/@crowdsec" },
		],
	},
	{
		title: "More",
		items: [
			{ label: "Console", href: "https://app.crowdsec.net/" },
			{ label: "Hub", href: "https://hub.crowdsec.net/" },
			{ label: "Blog", href: "https://crowdsec.net/blog/" },
			{
				label: "Tutorial",
				href: "https://crowdsec.net/blog/category/tutorial/",
			},
			{ label: "Academy", href: "https://academy.crowdsec.net/" },
			{
				label: "Custom GPT",
				href: "https://chatgpt.com/g/g-682c3a61a78081918417571116c2b563-crowdsec-documentation",
			},
		],
	},
];

const redirects = [
	// A doc listed in several sidebars would otherwise yield duplicate redirects.
	...new Map(
		Object.values(sidebarsUnversioned)
			.flatMap((sidebar) => handleSidebarItems(sidebar as SidebarItem[]))
			.map((redirect) => [redirect.from, redirect] as const)
	).values(),
	{ from: "/docs/troubleshooting", to: "/u/troubleshooting/intro" },
	{ from: "/docs/next/troubleshooting", to: "/u/troubleshooting/intro" },
	{ from: "/docs/faq", to: "/u/troubleshooting/intro" },
	{ from: "/docs/next/faq", to: "/u/troubleshooting/intro" },
	// FAQ restructured by symptom: the per-component pages were split across the new pages
	{ from: "/u/troubleshooting/security_engine", to: "/u/troubleshooting/intro" },
	{ from: "/u/troubleshooting/remediation_components", to: "/u/troubleshooting/not_blocking" },
	{ from: "/u/troubleshooting/usecases", to: "/u/getting_started/usecases" },
	// Service API docs flattened: quickstart/<resource> -> <resource>
	{ from: "/u/console/service_api/quickstart/authentication", to: "/u/console/service_api/authentication" },
	{ from: "/u/console/service_api/quickstart/blocklists", to: "/u/console/service_api/blocklists" },
	{ from: "/u/console/service_api/quickstart/allowlists", to: "/u/console/service_api/allowlists" },
	{ from: "/u/console/service_api/quickstart/integrations", to: "/u/console/service_api/integrations" },
	{ from: "/u/console/service_api/quickstart/decisions", to: "/u/console/service_api/decisions" },
	{ from: "/u/console/service_api/quickstart/metrics", to: "/u/console/service_api/metrics" },
	{
		from: "/docs/next/getting_started/install_crowdsec",
		to: "/u/getting_started/installation/linux",
	},
	{
		from: "/docs/next/getting_started/install_crowdsec_freebsd",
		to: "/u/getting_started/installation/freebsd",
	},
	{
		from: "/docs/getting_started/install_crowdsec",
		to: "/u/getting_started/installation/linux",
	},
	{
		from: "/docs/getting_started/install_crowdsec_freebsd",
		to: "/u/getting_started/installation/freebsd",
	},
	{
		from: "/blog/crowdsec_firewall_freebsd",
		to: "/u/bouncers/firewall#pf-setup-freebsd",
	},
	// CTI Web UI pages moved to console/ip_reputation
	{ from: "/u/cti_api/getting_started", to: "/u/console/ip_reputation/intro" },
	{
		from: "/u/cti_api/api_getting_started",
		to: "/u/console/ip_reputation/api_keys",
	},
	{ from: "/u/cti_api/ip_report", to: "/u/console/ip_reputation/ip_report" },
	{
		from: "/u/cti_api/advanced_search",
		to: "/u/console/ip_reputation/search_ui_advanced",
	},
	{
		from: "/u/cti_api/cve_explorer",
		to: "/u/console/ip_reputation/intro#live-exploit-tracker",
	},
	// other CTI pages redirect / fixes
	{ from: "/docs/cti_api/getting_started", to: "/u/console/ip_reputation/api_keys" },
	{ from: "/docs/next/cti_api/getting_started", to: "/u/console/ip_reputation/api_keys" },
	{
		from: "/u/console/ip_reputation/api_keys_premium",
		to: "/u/console/ip_reputation/api_keys",
	},
	// redirecting old hidden invoice page to new faq billing
	{ from: "/u/console/premium_upgrade/premium_invoices/", to: "/u/troubleshooting/billing_faq" },
	// unified Cloudflare bouncer page, cloudflare-workers content moved to cloudflare page (and that one  became deprecated)
	{ from: "/u/bouncers/cloudflare-workers", to: "/u/bouncers/cloudflare" },
	// Old URLs still linked from the Console, cscli, integrations and bouncer READMEs
	{ from: "/docs/console", to: "/u/console/intro" },
	{ from: "/docs/getting_started", to: "/u/getting_started/intro" },
	{ from: "/docs/services/service_api", to: "/u/console/service_api/getting_started" },
	{ from: "/docs/next/bouncers/cloudflare-workers", to: "/u/bouncers/cloudflare" },
	{ from: "/docs/next/bouncers/stormshield", to: "/u/bouncers/stormshield" },
	{ from: "/docs/next/cti_api/integration_intro", to: "/u/cti_api/api_integration/integration_intro" },
	{ from: "/docs/next/cti_api/taxonomy", to: "/u/cti_api/taxonomy/intro" },
	{ from: "/u/console/blocklists/threat_forecast", to: "/u/console/threat_forecast" },
	{ from: "/u/console/enterprise_plan/enterprise_support", to: "/u/console/premium_upgrade/premium_support" },
	{ from: "/u/cti-api/getting_started", to: "/u/console/ip_reputation/intro" },
	{ from: "/u/console/cti/cti_api_keys", to: "/u/console/ip_reputation/api_keys" },
	{ from: "/u/integrations", to: "/u/integrations/intro" },
	{ from: "/u/tracker_api/api_reference", to: "/u/tracker_api/intro" },
	// Security Engines "Troubleshooting Hints" report removed from the Console, replaced by Stack Health
	{ from: "/u/console/security_engines/troubleshooting", to: "/u/console/stackhealth" },
	{ from: "/docs/console/security_engines/troubleshooting", to: "/u/console/stackhealth" },
	{ from: "/docs/next/console/security_engines/troubleshooting", to: "/u/console/stackhealth" },
	{ from: "/Crowdsec/v1/contributing", to: "/docs/contributing/getting_started" },
	{ from: "/Crowdsec/v1/references/acquisition", to: "/docs/log_processor/data_sources/intro" },
	{ from: "/Crowdsec/v1/getting_started/installation", to: "/u/getting_started/installation/linux" },
	{ from: "/docs/next/appsec/installation/", to: "/docs/appsec/quickstart/general_setup/" },
];

// Docs versions dropped from the site; archived pages and old backlinks still point at them.
const REMOVED_VERSIONS = ["v0.3", "v1.0", "v1.1", "v1.2", "v1.2.2", "v1.3.0", "v1.3.4", "v1.4.0", "v1.5.0"];

const removedVersionRedirects = redirects.flatMap(({ from, to }) =>
	/^\/docs\/(?!next\/|v\d)/.test(from)
		? REMOVED_VERSIONS.map((version) => ({ from: from.replace(/^\/docs\//, `/docs/${version}/`), to }))
		: []
);

// The Contributing section was re-id'd per track; keys are the new doc ids, values the ids they replaced.
const RENAMED_CONTRIBUTING_DOCS: Record<string, string> = {
	"contributing/engine": "contributing/contributing_crowdsec",
	"contributing/engine/test_env": "contributing/contributing_test_env",
	"contributing/hub/intro": "contributing/contributing_hub",
	"contributing/components": "contributing/contributing_bouncers",
	"contributing/docs": "contributing/contributing_doc",
};

// Security Engine folders were regrouped under log_processor/ and local_api/, two /u/ sections moved,
// and the Contributing section was re-id'd.
function oldPathsOf(existingPath: string): string[] {
	const path = existingPath.replace(/\/$/, "");
	const moved = path.match(/^\/u\/(?:cti_api\/api_integration\/(integration_[^/]+)|console\/service_api\/(.+))$/);
	if (moved) return [moved[1] ? `/u/cti_api/${moved[1]}` : `/u/service_api/${moved[2]}`];
	const doc = path.match(/^\/docs(\/next)?(?:\/(.*))?$/);
	if (!doc || /^v\d/.test(doc[2] ?? "")) return [];
	const [, next = "", rest = ""] = doc;
	const flat =
		RENAMED_CONTRIBUTING_DOCS[rest] ??
		rest
			.replace(
				/^log_processor\/(data_sources|parsers|scenarios|whitelist|collections|alert_context|service-discovery-setup)(?=\/|$)/,
				"$1"
			)
			.replace(/^local_api\/(notification_plugins|profiles)(?=\/|$)/, "$1");
	const froms = flat === rest ? [] : [`/docs${next}/${flat}`];
	if (!next) {
		for (const version of REMOVED_VERSIONS) {
			for (const suffix of flat === rest ? [rest] : [rest, flat]) {
				froms.push(suffix ? `/docs/${version}/${suffix}` : `/docs/${version}`);
			}
		}
	}
	return froms;
}

function redirectsGlobalDataPlugin() {
	return {
		name: "redirects-global-data",
		async contentLoaded({ actions }: { actions: { setGlobalData: (data: unknown) => void } }) {
			actions.setGlobalData({ redirects });
		},
	};
}

// A shallow clone dates every file to the last commit, which would give every sitemap URL the same <lastmod>.
function hasFullGitHistory(): boolean {
	try {
		return (
			execSync("git rev-parse --is-shallow-repository", { stdio: ["ignore", "pipe", "ignore"] })
				.toString()
				.trim() === "false"
		);
	} catch {
		return false;
	}
}

const config: Config = {
	future: {
		v4: {
			removeLegacyPostBuildHeadAttribute: true,
		},
		faster: true,
	},
	title: "CrowdSec",
	tagline: "CrowdSec - Real-time & crowdsourced protection against aggressive IPs",
	url: "https://docs.crowdsec.net",
	baseUrl: "/",
	// Amplify serves `page/index.html` at `page/` and redirects `page` there, so canonical and sitemap URLs must end with a slash.
	trailingSlash: true,
	onBrokenLinks: "throw",
	onBrokenMarkdownLinks: "warn",
	favicon: "img/crowdsec_no_txt.png",
	organizationName: "CrowdSec",
	projectName: "crowdsec-docs",
	// Docusaurus only emits a single-item BreadcrumbList on its own; nothing tells
	// search engines who publishes these docs.
	headTags: [
		{
			tagName: "script",
			attributes: {
				type: "application/ld+json",
			},
			innerHTML: JSON.stringify({
				"@context": "https://schema.org/",
				"@type": "Organization",
				name: "CrowdSec",
				url: "https://www.crowdsec.net/",
				logo: "https://docs.crowdsec.net/img/crowdsec_no_txt.png",
				sameAs: ["https://github.com/crowdsecurity/crowdsec", "https://x.com/crowd_security"],
			}),
		},
	],
	markdown: {
		mermaid: true,
		mdx1Compat: {
			comments: true,
			admonitions: true,
			headingIds: true,
		},
		preprocessor: extractPreprocessor,
	},
	stylesheets: [
		{
			href: "https://fonts.googleapis.com/icon?family=Material+Icons",
		},
		{
			href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap",
			rel: "stylesheet",
		},
	],
	themes: ["@docusaurus/theme-mermaid", "@docsearch/docusaurus-adapter"],
	themeConfig: {
		image: "img/crowdsec_og_image.png",
		// og:image and twitter:card are already emitted from `image` above; don't redeclare them.
		metadata: [
			{ property: "og:site_name", content: "CrowdSec Documentation" },
			{ property: "og:type", content: "website" },
			{ name: "twitter:site", content: "@crowd_security" },
		],
		colorMode: {
			defaultMode: "dark",
			disableSwitch: false,
			respectPrefersColorScheme: false,
		},
		announcementBar: {
			// Dismissal is persisted per id, so bump it whenever the message changes
			// or nobody who dismissed the previous banner will ever see the new one.
			id: "banner_botdetection",
			content:
				'<a href="/docs/appsec/bot_detection/intro/">Stop scrapers and headless browsers — discover CrowdSec Bot Detection</a>',
			backgroundColor: "#F8AB13",
			textColor: "#131132",
			isCloseable: true,
		},
		docsearch: {
			appId: "PWTZ94KULF",
			apiKey: "31673122672f1eb819e16c87468e53b4",
			indices: [{ name: "crowdsec" }],
			contextualSearch: true,
		},
		zooming: {
			selector: ".markdown :not(a) > img",
			delay: 500,
			background: {
				light: "rgba(101,108,133,0.8)",
				dark: "rgba(9,10,17,0.8)",
			},
		},
		navbar: {
			title: "",
			logo: {
				alt: "CrowdSec",
				src: "img/crowdsec_logo.png",
			},
			items: NAVBAR_ITEMS,
		},
		footer: {
			style: "dark",
			links: FOOTER_LINKS,
			copyright: `Copyright © ${currentYear} CrowdSec`,
		},
		prism: {
			theme: themes.shadesOfPurple,
			darkTheme: themes.vsDark,
			additionalLanguages: ["bash", "yaml", "json"],
		},
	} satisfies Preset.ThemeConfig,
	presets: [
		[
			"@docusaurus/preset-classic",
			{
				docs: {
					sidebarPath: "./sidebars.ts",
					editUrl: "https://github.com/crowdsecurity/crowdsec-docs/edit/main/crowdsec-docs/",
					// The stable version is the default landing target (navbar doc links,
					// Algolia search context); /docs/next/ is reachable via the dropdown only.
					lastVersion: "v1.8",
					versions: {
						// The stable version is the one search engines should index; it
						// self-canonicalizes (Docusaurus default) and fills the sitemap.
						"v1.8": {
							banner: "none",
							path: "/",
						},
						// Near-duplicate of the newer versions: indexing it only splits ranking signals.
						"v1.7": {
							noIndex: true,
						},
						// EOL: kept online for existing links, but out of the index.
						// plugin-sitemap drops noindex routes too, so it also leaves sitemap.xml.
						"v1.6": {
							noIndex: true,
						},
						// Duplicate of the stable docs (plus not-yet-released bits): indexing
						// it would split ranking signals away from the stable pages.
						current: {
							path: "/next",
							noIndex: true,
							banner: "none",
						},
					},
					admonitions: {
						keywords: ["premium"],
						extendDefaults: true,
					},
				},
				blog: {
					showReadingTime: true,
					editUrl: "https://github.com/crowdsecurity/crowdsec-docs/edit/main/crowdsec-docs/",
				},
				theme: {
					customCss: "./src/css/custom.css",
				},
				sitemap: {
					lastmod: hasFullGitHistory() ? "datetime" : null,
					changefreq: null,
					priority: null,
					// noIndex versions (next, v1.7, v1.6) are dropped by the plugin itself,
					// so the sitemap only lists stable /docs/ and unversioned /u/ pages.
				},
			} satisfies Preset.Options,
		],
	],
	plugins: [
		"docusaurus-plugin-zooming",
		[
			"@docusaurus/plugin-content-docs",
			{
				id: "unversioned",
				path: "unversioned",
				routeBasePath: "u",
				sidebarPath: "./sidebarsUnversioned.ts",
				admonitions: {
					keywords: ["premium"],
					extendDefaults: true,
				},
			},
		],

		["./plugins/gtag/index.ts", { trackingID: "G-0TFBMNTDFQ" }],
		"./plugins/leadfeeder/index.js",
		[
			"@signalwire/docusaurus-plugin-llms-txt",
			{
				siteTitle: "CrowdSec Documentation",
				siteDescription:
					"Real-time & crowdsourced protection against aggressive IPs - Complete documentation for CrowdSec Security Engine, WAF, Bouncers, CTI API, and Console",
				depth: 2,
				enableDescriptions: true,
				content: {
					enableMarkdownFiles: true,
					enableLlmsFullTxt: true, // Generate comprehensive llms-full.txt
					relativePaths: false, // Use absolute URLs for better LLM context
					includeBlog: false,
					includePages: false,
					includeDocs: true,
					// llms.txt must hand AI crawlers the same URLs search engines index:
					// the stable /docs/ version, not next/v1.7/v1.6.
					includeVersionedDocs: true,
					excludeRoutes: [
						"/search", // Exclude search page
						"**/tags/**", // Exclude tag pages
						"/docs/next/**",
						"/docs/v1.7/**",
						"/docs/v1.6/**",
						// Unlisted draft: keep AI crawlers from quoting planned issues as current.
						"/u/troubleshooting/future_console_issues/**",
					],
				},
				optionalLinks: [
					{
						title: "CrowdSec Hub",
						url: "https://hub.crowdsec.net/",
						description: "Browse and install parsers, scenarios, collections, and remediation components",
					},
					{
						title: "CrowdSec Console",
						url: "https://app.crowdsec.net/",
						description: "Manage your CrowdSec deployments and access the community blocklist",
					},
					{
						title: "GitHub Repository",
						url: "https://github.com/crowdsecurity/crowdsec",
						description: "CrowdSec open source repository",
					},
					{
						title: "Community Discourse",
						url: "https://discourse.crowdsec.net",
						description: "Community support and discussions",
					},
				],
				logLevel: 1,
				onRouteError: "warn",
			},
		],
		["@docusaurus/plugin-client-redirects", { redirects: [...redirects, ...removedVersionRedirects], createRedirects: oldPathsOf }],
		redirectsGlobalDataPlugin,
		tailwindPlugin,
	],
};

export default config;
