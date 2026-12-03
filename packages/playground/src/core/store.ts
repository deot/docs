// 这里只放 local 与 iframe 共用的纯函数和常量；依赖 @vue/repl 的部分在 ./repl-store，按需加载。
import type { SandboxProps } from '@vue/repl';
import { createBuiltinImports } from '../cdn';
import {
	filterSafeHrefs,
	getPlaygroundImportMapOverrides,
	getPlaygroundSiteModules
} from '../import-map';
import type { PlaygroundOptions } from '../types';
import { SANDBOX_RUNTIME_ERROR_CAPTURE_HTML } from './runtime/error-guard';
import { PREVIEW_SERVICE_IMPORT_CODE, PREVIEW_SERVICE_USE_CODE } from '../preview-service';
import { createRuntimeStyleUrls } from './styles';
import {
	PREVIEW_SCROLL_RESET_CODE,
	PREVIEW_SCROLLER_STYLE
} from './preview-scroll';

export {
	PREVIEW_SCROLL_CONTENT_CLASS,
	PREVIEW_SCROLL_HTML_CLASS,
	PREVIEW_SCROLL_RESET_CODE,
	PREVIEW_SCROLLER_IMPORT_CODE,
	PREVIEW_SCROLLER_USE_CODE
} from './preview-scroll';

export const DOCS_LINK_IMPORT_CODE = 'import { h as __docsH } from "vue"';
const DOCS_LINK_USE_CODE = [
	PREVIEW_SCROLL_RESET_CODE,
	'app.component("DocsLink",{',
	'props:{to:{type:String,default:""}},',
	'setup(props,{slots}){return()=>__docsH("a",{',
	'href:props.to,',
	'style:{color:"inherit",textDecoration:"none"},',
	'onClick(event){event.preventDefault();window.parent.postMessage({action:"docs:navigate",to:props.to},"*")}',
	'},slots.default?.())}',
	'})'
].join('');

const escapeHtmlAttr = (value: string) => value
	.replace(/&/gu, '&amp;')
	.replace(/"/gu, '&quot;')
	.replace(/'/gu, '&#39;')
	.replace(/</gu, '&lt;')
	.replace(/>/gu, '&gt;');

/**
 * runtime 画布色。`previewInset` 露出的 padding、iframe chrome 和 sandbox
 * `html`/`body` 共用这一变量，优先沿用 VC 配色，回退到 Docs 模块背景色。
 */
export const PLAYGROUND_RUNTIME_CANVAS_BACKGROUND = 'var(--vc-background-color-lightest, var(--docs-background-color-lightest, #fff))';

export interface CreateRuntimePreviewOptions {
	/**
	 * 是否注入 iframe 内 Scroller 包装代码。默认关闭。
	 */
	previewScroller?: boolean;
}

// 预览 head：内置 CSS → 站点 styles 内存 → 覆盖内存。
export const createRuntimePreviewOptions = (
	cdnURL?: string,
	options: CreateRuntimePreviewOptions = {}
): NonNullable<SandboxProps['previewOptions']> => {
	const previewScroller = options.previewScroller === true;
	const hrefs = createRuntimeStyleUrls(cdnURL);
	const styleBlocks = [
		`html,body{height:auto;min-height:0;background:${PLAYGROUND_RUNTIME_CANVAS_BACKGROUND}}`,
		'body{color:var(--vc-foreground-color,#080f20)}',
		...(previewScroller ? [PREVIEW_SCROLLER_STYLE] : [])
	];
	return {
		showRuntimeError: false,
		showRuntimeWarning: false,
		headHTML: [
			SANDBOX_RUNTIME_ERROR_CAPTURE_HTML,
			'<meta name="viewport" content="width=device-width, initial-scale=1">',
			...hrefs.map(href => (
				`<link rel="stylesheet" href="${escapeHtmlAttr(href)}">`
			)),
			'<style>',
			...styleBlocks,
			'</style>'
		].join('\n'),
		customCode: {
			importCode: `${DOCS_LINK_IMPORT_CODE}\n${PREVIEW_SERVICE_IMPORT_CODE}`,
			// Scroller 包装必须接在实例 customCode 之后，避免被覆盖；由 mergePreviewOptions 追加。
			useCode: `${DOCS_LINK_USE_CODE}\n${PREVIEW_SERVICE_USE_CODE}`
		}
	};
};
export const toReplFilename = (filename: string) => filename === 'import-map.json' || filename.startsWith('src/')
	? filename
	: `src/${filename}`;

/**
 * 保留显式配置的模块，供 local 区分宿主默认与 URL 覆盖。
 * @param builtinImportMap 实例层 import map。
 * @returns 按优先级合并的显式模块地址。
 */
export const createRuntimeImportOverrides = (
	builtinImportMap?: PlaygroundOptions['builtinImportMap']
): Record<string, string> => ({
	...getPlaygroundSiteModules(),
	...getPlaygroundImportMapOverrides(),
	...filterSafeHrefs(builtinImportMap?.imports)
});

/**
 * 默认 CDN → 站点 modules → 管理页覆盖 → 实例 builtinImportMap。
 * iframe import map 与直接渲染加载的是同一份地址表。
 * @param cdnURL
 * @param builtinImportMap
 */
export const createRuntimeImports = (
	cdnURL?: string,
	builtinImportMap?: PlaygroundOptions['builtinImportMap']
): Record<string, string> => ({
	...createBuiltinImports(cdnURL),
	...createRuntimeImportOverrides(builtinImportMap)
});
