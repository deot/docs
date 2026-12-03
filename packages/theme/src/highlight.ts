import hljs from 'highlight.js/lib/core';
import type { HLJSApi, LanguageFn } from 'highlight.js';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import plaintext from 'highlight.js/lib/languages/plaintext';
import scss from 'highlight.js/lib/languages/scss';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';

export type HighlightLanguageLoader = (name: string) => Promise<LanguageFn | { default: LanguageFn }>;

export const vueHighlight: LanguageFn = api => ({
	subLanguage: 'xml',
	contains: [
		api.COMMENT('<!--', '-->', {
			relevance: 10,
		}),
		{
			begin: /^(\s*)(<script>)/gm,
			end: /^(\s*)(<\/script>)/gm,
			subLanguage: 'javascript',
			excludeBegin: true,
			excludeEnd: true,
		},
		{
			begin: /^(?:\s*)(?:<script\s+lang=(["'])ts\1>)/gm,
			end: /^(\s*)(<\/script>)/gm,
			subLanguage: 'typescript',
			excludeBegin: true,
			excludeEnd: true,
		},
		{
			begin: /^(\s*)(<style(\s+scoped)?>)/gm,
			end: /^(\s*)(<\/style>)/gm,
			subLanguage: 'css',
			excludeBegin: true,
			excludeEnd: true,
		},
		{
			begin: /^(?:\s*)(?:<style(?:\s+scoped)?\s+lang=(["'])(?:s[ca]ss)\1(?:\s+scoped)?>)/gm,
			end: /^(\s*)(<\/style>)/gm,
			subLanguage: 'scss',
			excludeBegin: true,
			excludeEnd: true,
		},
		{
			begin: /^(?:\s*)(?:<style(?:\s+scoped)?\s+lang=(["'])stylus\1(?:\s+scoped)?>)/gm,
			end: /^(\s*)(<\/style>)/gm,
			subLanguage: 'stylus',
			excludeBegin: true,
			excludeEnd: true,
		}
	],
});

// 覆盖 deot 文档仓库中出现过的全部代码块语言；其他语言按需加载。
const STATIC_LANGUAGES: Record<string, LanguageFn> = {
	xml, javascript, typescript, css, scss, json, bash, markdown, diff, plaintext, vue: vueHighlight
};

// highlight.js 内置别名之外，文档里常见的写法。
const STATIC_ALIASES: Record<string, string[]> = {
	bash: ['shell', 'console'],
	scss: ['sass']
};

// 常见别名到 highlight.js 语言文件名的映射，避免按别名请求不存在的模块。
const LAZY_ALIASES: Record<string, string> = {
	'c++': 'cpp',
	'cs': 'csharp',
	'golang': 'go',
	'kt': 'kotlin',
	'ps1': 'powershell',
	'py': 'python',
	'rb': 'ruby',
	'rs': 'rust',
	'styl': 'stylus',
	'yml': 'yaml'
};

const LANGUAGE_NAME_RE = /^[a-z\d][a-z\d-]*$/u;
const DEFAULT_LANGUAGE_CDN = 'https://cdn.jsdelivr.net/npm/';

let registered = false;
let version = 0;
const listeners = new Set<() => void>();
const pending = new Map<string, Promise<boolean>>();
const failed = new Set<string>();

/**
 * 默认先走打包器/Node 可解析的裸模块，浏览器无法解析时回退到同版本的 CDN ESM 文件。
 * @param name highlight.js 语言文件名。
 * @returns 语言定义模块。
 */
const defaultLoader: HighlightLanguageLoader = async (name) => {
	try {
		return await import(/* @vite-ignore */ `highlight.js/lib/languages/${name}.js`);
	} catch {
		return import(/* @vite-ignore */ `${DEFAULT_LANGUAGE_CDN}highlight.js@${hljs.versionString}/es/languages/${name}.js`);
	}
};

let loader: HighlightLanguageLoader = defaultLoader;

export const registerVueHighlight = (api: HLJSApi = hljs) => {
	if (!api.getLanguage('vue')) api.registerLanguage('vue', vueHighlight);
	return api;
};

/**
 * 首次使用时注册静态语言，只引用主题类型的模块不会触发注册。
 * @returns 共享的 highlight.js core 实例。
 */
const ensureHighlighter = () => {
	if (registered) return hljs;
	registered = true;
	Object.entries(STATIC_LANGUAGES).forEach(([name, language]) => {
		if (!hljs.getLanguage(name)) hljs.registerLanguage(name, language);
	});
	Object.entries(STATIC_ALIASES).forEach(([languageName, aliases]) => hljs.registerAliases(aliases, { languageName }));
	return hljs;
};

export const escapeHTML = (code: string) => code.replace(
	/[&<>"']/gu,
	character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[character]!
);

const TAB_REPLACE_RE = /^(<[^>]+>|\t)+/gm;

/**
 * 将行首缩进 Tab 展开为 4 个空格，兼容行首被高亮标签包裹的情况。
 * @param code 已高亮的 HTML。
 * @returns 缩进统一后的 HTML。
 */
export const normalizeHighlightTabs = (code: string) => code.replace(TAB_REPLACE_RE, match =>
	match.replace(/\t/g, '    ')
);

export const resolveHighlightLanguage = (filename: string) => {
	if (/\.vue$/i.test(filename)) return 'vue';
	if (/\.tsx?$/i.test(filename)) return 'typescript';
	if (/\.[cm]?jsx?$/i.test(filename)) return 'javascript';
	if (/\.html?$/i.test(filename)) return 'xml';
	if (/\.css$/i.test(filename)) return 'css';
	if (/\.s[ac]ss$/i.test(filename)) return 'scss';
	if (/\.json$/i.test(filename)) return 'json';
	if (/\.(?:md|markdown)$/i.test(filename)) return 'markdown';
	if (/\.(?:sh|bash|zsh)$/i.test(filename)) return 'bash';
	if (/\.(?:diff|patch)$/i.test(filename)) return 'diff';
	return 'plaintext';
};

/**
 * 当前已加载语言集合的版本号，每完成一次按需加载递增。
 * @returns 版本号。
 */
export const getHighlightVersion = () => version;

/**
 * 订阅按需语言加载完成事件，用于让视图层重新高亮。
 * @param listener 加载完成回调。
 * @returns 取消订阅函数。
 */
export const subscribeHighlight = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/**
 * 替换按需语言加载器，例如让站点从自定义 CDN 加载；传空值恢复默认加载器。
 * @param next 新加载器。
 */
export const setHighlightLanguageLoader = (next?: HighlightLanguageLoader) => {
	loader = next || defaultLoader;
	failed.clear();
};

/**
 * 按需加载并注册未内置的 highlight.js 语言，完成后递增版本号并通知订阅者。
 * @param name 语言名或别名。
 * @returns 语言是否可用。
 */
export const loadHighlightLanguage = (name: string): Promise<boolean> => {
	const api = ensureHighlighter();
	const language = name.trim().toLowerCase();
	if (!language) return Promise.resolve(false);
	if (api.getLanguage(language)) return Promise.resolve(true);
	const file = LAZY_ALIASES[language] || language;
	if (failed.has(file) || !LANGUAGE_NAME_RE.test(file)) return Promise.resolve(false);
	let task = pending.get(file);
	if (!task) {
		task = loader(file)
			.then((module) => {
				const definition = typeof module === 'function' ? module : module.default;
				if (!api.getLanguage(file)) api.registerLanguage(file, definition);
				if (file !== language) api.registerAliases(language, { languageName: file });
				version++;
				listeners.forEach(listener => listener());
				return true;
			})
			.catch(() => {
				failed.add(file);
				return false;
			})
			.finally(() => pending.delete(file));
		pending.set(file, task);
	}
	return task;
};

/**
 * 高亮代码；未知或尚未加载的语言先按转义纯文本输出，并触发按需加载。
 * @param code 源码。
 * @param language 语言名或别名。
 * @returns 安全 HTML。
 */
export const highlightCode = (code: string, language: string) => {
	const api = ensureHighlighter();
	const name = (language || '').trim().toLowerCase() || 'plaintext';
	if (!api.getLanguage(name)) {
		void loadHighlightLanguage(name);
		return escapeHTML(code);
	}
	try {
		return api.highlight(code, { language: name, ignoreIllegals: true }).value;
	} catch {
		return escapeHTML(code);
	}
};

/**
 * 保留多行注释、字符串和 HTML 内嵌脚本的高亮上下文，同时生成独立闭合的行。
 * @param content 完整源码。
 * @param language 高亮语言，未知语言按纯文本处理。
 * @returns 可独立渲染的安全 HTML 行。
 */
export const highlightCodeLines = (content: string, language: string): string[] => {
	const html = highlightCode(content.replace(/\r\n/gu, '\n'), language);
	const lines: string[] = [];
	const spans: string[] = [];
	let line = '';
	let offset = 0;
	for (const match of html.matchAll(/<span\b[^>]*>|<\/span>|\n/gu)) {
		line += html.slice(offset, match.index);
		const token = match[0];
		if (token === '\n') {
			lines.push(line + '</span>'.repeat(spans.length));
			line = spans.join('');
		} else {
			if (token === '</span>') spans.pop();
			else spans.push(token);
			line += token;
		}
		offset = match.index! + token.length;
	}
	lines.push(line + html.slice(offset));
	return lines;
};
