import { DEFAULT_CDN_URL } from './constants';

// ESM UNPKG 会将带 style 字段的包根地址重定向到 CSS，Docs 使用已知 JS 入口。
const DOCS_ESM_ENTRY = /^@deot\/docs-(?:client|locale|markdown|playground|renderer|theme)$/u;

/*
 * @deot/vc 1.3 起 vc-components 的 dist/index.js 为按需入口，组件 chunk 在 JS 里 import CSS，
 * 浏览器原生 ESM / import map 无法加载；沙箱固定使用单文件 legacy 产物 + 完整样式。
 * 内置 vc / helper 资源的 URL 带上版本范围，避免以后产物结构或 helper 破坏性版本影响已发布的站点。
 * helper 子包版本独立，范围与当前 vc 依赖对齐。资源键（覆盖配置使用）仍保持不带版本。
 */
const VC_CDN_RANGE = '^1.4.0';
const VC_PACKAGES = new Set(['@deot/vc', '@deot/vc-shared', '@deot/vc-hooks', '@deot/vc-locale', '@deot/vc-components']);
const HELPER_CDN_RANGES: Record<string, string> = {
	'@deot/helper': '^1.2.0',
	'@deot/helper-cache': '^1.2.0',
	'@deot/helper-device': '^1.2.0',
	'@deot/helper-dom': '^1.2.0',
	'@deot/helper-emitter': '^1.2.0',
	'@deot/helper-fp': '^1.2.0',
	'@deot/helper-is': '^1.2.0',
	'@deot/helper-load': '^1.2.0',
	'@deot/helper-resize': '^1.2.0',
	'@deot/helper-route': '^1.2.0',
	'@deot/helper-scheduler': '^1.2.0',
	'@deot/helper-shared': '^1.2.0',
	'@deot/helper-unicode': '^1.2.0',
	'@deot/helper-utils': '^1.2.0',
	'@deot/helper-validator': '^1.2.0',
	'@deot/helper-wheel': '^1.2.0'
};

const withCdnRange = (asset: string) => {
	const match = asset.match(/^((?:@[^/]+\/)?[^/@]+)(\/.*)$/u);
	if (!match) return asset;
	const range = VC_PACKAGES.has(match[1]) ? VC_CDN_RANGE : HELPER_CDN_RANGES[match[1]];
	// 直接写编码后的形式，与 URL 解析（pathname）后的结果一致，样式去重与覆盖比较不受影响。
	return range ? `${match[1]}@${encodeURIComponent(range)}${match[2]}` : asset;
};

const PREVIEW_STYLE_ASSETS = [
	'@deot/style/dist/index.normalize-only.css',
	'@deot/vc-components/dist/index.style.css',
	'@deot/style/dist/index.css'
] as const;

const BUILTIN_IMPORT_ASSETS: Record<string, string> = {
	'@deot/vc': '@deot/vc/dist/index.js',
	'@deot/vc-shared': '@deot/vc-shared/dist/index.js',
	'@deot/vc-hooks': '@deot/vc-hooks/dist/index.js',
	'@deot/vc-locale': '@deot/vc-locale/dist/index.js',
	'@deot/vc-components': '@deot/vc-components/dist/index.legacy.js',
	'@deot/helper-resize': '@deot/helper-resize/dist/index.js',
	'@deot/helper-utils': '@deot/helper-utils/dist/index.js',
	'@deot/helper-cache': '@deot/helper-cache/dist/index.js',
	'@deot/helper-fp': '@deot/helper-fp/dist/index.js',
	'@deot/helper-dom': '@deot/helper-dom/dist/index.js',
	'@deot/helper-wheel': '@deot/helper-wheel/dist/index.js',
	'@deot/helper-validator': '@deot/helper-validator/dist/index.js',
	'@deot/helper-load': '@deot/helper-load/dist/index.js',
	'@deot/helper-scheduler': '@deot/helper-scheduler/dist/index.js',
	'@deot/helper-emitter': '@deot/helper-emitter/dist/index.js',
	'@deot/helper-is': '@deot/helper-is/dist/index.js',
	'@deot/helper-device': '@deot/helper-device/dist/index.js',
	'@deot/helper-route': '@deot/helper-route/dist/index.js',
	'@deot/helper-unicode': '@deot/helper-unicode/dist/index.js',
	'@deot/helper-shared': '@deot/helper-shared/dist/index.js',
	'@deot/helper': '@deot/helper/dist/index.js',
	'photoswipe': 'photoswipe/dist/photoswipe.esm.js',
	'photoswipe/lightbox': 'photoswipe/dist/photoswipe-lightbox.esm.js',
	'vue': 'vue/dist/vue.runtime.esm-browser.js',
	'vue/server-renderer': 'vue/dist/server-renderer.esm-browser.js'
};

export const normalizeCdnURL = (cdnURL = DEFAULT_CDN_URL) => {
	const origin = cdnURL.trim().replace(/\/+$/u, '');
	return origin || DEFAULT_CDN_URL;
};

const cdnJoin = (origin: string, asset: string) => (
	`${origin}/${asset.replace(/^\/+/u, '')}`
);
const jsdelivrEsmURL = (asset: string) => cdnJoin(DEFAULT_CDN_URL, asset);

export const SASS_CDN_URL = jsdelivrEsmURL('sass/+esm');

const cdnAsset = (cdnURL: string, asset: string) => cdnJoin(normalizeCdnURL(cdnURL), withCdnRange(asset));

export const createBuiltinImports = (
	cdnURL = DEFAULT_CDN_URL
): Record<string, string> => ({
	...Object.fromEntries(
		Object.entries(BUILTIN_IMPORT_ASSETS).map(([specifier, asset]) => [
			specifier,
			cdnAsset(cdnURL, asset)
		])
	),
	// 避免走 lodash-es/lodash.js 再拆出几百个请求。
	'lodash-es': jsdelivrEsmURL('lodash-es/+esm')
});

// 预览默认注入的样式表（key 为资源路径，value 为完整 CDN URL）。
export const createBuiltinStyles = (
	cdnURL = DEFAULT_CDN_URL
): Record<string, string> => Object.fromEntries(
	PREVIEW_STYLE_ASSETS.map(asset => [asset, cdnAsset(cdnURL, asset)])
);

// 仅生成原始 ESM 地址；实际加载时再转换到选中节点并执行用户钩子。
export const resolveNpmImport = (specifier: string) => (
	/^https?:\/\//.test(specifier) ? specifier : jsdelivrEsmURL(`${specifier}/+esm`)
);

export interface CdnConfig {
	runtime?: { cdn?: string };
	resolve?: { cdn?: (context: { url: string }) => string | null | undefined };
}

const docsCdnConfig = (): CdnConfig => (
	(globalThis as typeof globalThis & { window?: { $docs?: CdnConfig } }).window?.$docs || {}
);

const npmCdnUrl = (value: string) => {
	if (!/^https?:\/\//i.test(value)) return null;
	const url = new URL(value);
	const prefix = /(?:^|\.)jsdelivr\.net$/u.test(url.hostname) && url.pathname.startsWith('/npm/')
		? '/npm/'
		: /^(?:esm\.)?unpkg\.com$/u.test(url.hostname) ? '/' : null;
	if (!prefix) return null;
	const asset = url.pathname.slice(prefix.length);
	const match = asset.match(/^((?:@[^/]+\/)?[^/]+)(.*)$/u);
	return match ? { url, asset, name: match[1].replace(/@[^/@]+$/u, ''), path: match[2] } : null;
};

// 将转换服务写回的包入口还原成模块名，继续应用 Vue / 内置模块覆盖。
export const cdnModuleName = (url: string) => {
	const parsed = npmCdnUrl(url);
	return parsed && (!parsed.path || parsed.path === '/+esm'
		|| (DOCS_ESM_ENTRY.test(parsed.name) && parsed.path === '/dist/index.js')
		|| /^\/(?:es\d+|esnext)\/[^/]+\.m?js$/u.test(parsed.path))
		? parsed.name
		: null;
};

export const isCdnEsmURL = (url: string) => (
	/\/\+esm(?:[?#]|$)/u.test(url) || npmCdnUrl(url)?.url.hostname === 'esm.unpkg.com'
);

/*
 * esm.unpkg 会把原样脚本里的裸导入改写成带版本的绝对地址，绕过 import map，Vue 等出现第二份实例；
 * 它的 ?raw 又按 exports 重新解析路径（如 vc-components 的 dist 文件会循环重定向）。
 * 所以选中 esm.unpkg 时，jsDelivr / unpkg.com 上的显式脚本改由按字面路径提供文件的 unpkg.com 加载，
 * 与 jsDelivr 一样保持原样，裸导入交给 import map；esm.unpkg 自己的地址本就是转换结果，保持不变。
 */
const UNPKG_FILE_ORIGIN = 'https://unpkg.com';

// 内置转换先行，用户钩子最后执行；不修改配置或缓存里的原始 URL。
export const resolveCdnURL = (
	url: string,
	cdnURL?: string,
	config: CdnConfig = docsCdnConfig()
) => {
	const parsed = npmCdnUrl(url);
	const target = config.runtime?.cdn || cdnURL;
	let converted = url;
	if (parsed && target) {
		let origin = normalizeCdnURL(target);
		const unpkg = new URL(origin).hostname === 'esm.unpkg.com';
		let asset = parsed.asset;
		if (unpkg && parsed.url.hostname !== 'esm.unpkg.com' && /\.m?js$/u.test(parsed.path)) {
			origin = UNPKG_FILE_ORIGIN;
		} else if (unpkg) {
			asset = asset.replace(/\/\+esm$/u, '');
			if (DOCS_ESM_ENTRY.test(parsed.name) && (!parsed.path || parsed.path === '/+esm')) {
				asset += '/dist/index.js';
			}
		} else if (!parsed.path.endsWith('/+esm') && (!parsed.path || !/\.[^/]+$/u.test(parsed.path)
			|| (/unpkg\.com$/u.test(parsed.url.hostname) && /\.[cm]?[jt]sx?$/u.test(parsed.path)))) {
			asset = `${asset.replace(/\/+$/u, '')}/+esm`;
		}
		converted = `${origin}/${asset}${parsed.url.search}${parsed.url.hash}`;
	}
	return config.resolve?.cdn?.({ url: converted }) || converted;
};

// 一次预览共用转换结果，依赖图重访和 REPL 重读不重复执行用户钩子。
export const createCdnResolver = (cdnURL?: string) => {
	const resolved = new Map<string, string>();
	return (url: string) => {
		if (!resolved.has(url)) {
			const target = resolveCdnURL(url, cdnURL);
			resolved.set(url, target);
			resolved.set(target, target);
		}
		return resolved.get(url)!;
	};
};
