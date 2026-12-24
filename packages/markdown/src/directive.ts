import { createApp, h, nextTick } from 'vue';
import type { App, DirectiveBinding } from 'vue';
import type { Language } from '@deot/docs-locale';
import type { PlaygroundFiles } from '@deot/docs-playground';
import { Markdown } from './markdown';
import {
	createHistoryTabQueryAdapter
} from './tab-query';
import type { MarkdownTabQueryAdapter } from './tab-query';
import TabsNav from './tabs-nav.vue';
import { createMountHost } from './mount-host';
import type { MarkdownMountHost } from './mount-host';
import {
	getDocsCheck,
	markCheckRendered,
	registerCheckEntries,
	removeCheckEntries,
	waitForCheckedPreview
} from './check';
import type { DocsCheckEntry } from './check';
import { applyMarkdownPlatform } from './platform';
import { resolvePlaygroundProps } from './playground-props';
import { collectPlaygroundDefaultsWarnings } from './playground-warnings';
import type {
	MarkdownPlaygroundConfig,
	MarkdownPlaygroundDefaults,
	MarkdownPlaygroundMountProps,
	MarkdownPlaygroundPlatform,
	MarkdownPlatform
} from './types';

const mountedApps = new WeakMap<HTMLElement, App[]>();
const disposers = new WeakMap<HTMLElement, Array<() => void>>();
const renderVersions = new WeakMap<HTMLElement, number>();
let playgroundModule: Promise<typeof import('@deot/docs-playground')> | undefined;
const loadPlayground = () => (
	playgroundModule ||= import('@deot/docs-playground')
);
const defaultTabQuery = createHistoryTabQueryAdapter();

const cleanup = (el: HTMLElement) => {
	for (const dispose of disposers.get(el) || []) dispose();
	disposers.delete(el);
	for (const app of mountedApps.get(el) || []) app.unmount();
	mountedApps.delete(el);
	removeCheckEntries(el);
};

const parseSourceLine = (value: string | undefined) => {
	const line = Number(value);
	return Number.isInteger(line) && line > 0 ? line : undefined;
};

const resolveBlockLanguage = (block: Element) => {
	const languageClass = [...block.classList].find(className =>
		className.startsWith('language-')
	);
	return languageClass?.slice('language-'.length) || '';
};

interface MarkdownDirectiveValue {
	onRendered?: (source: string, sourceLines: number[]) => void;
	source?: string;
	locale: Language;
	/**
	 * 站点级 Playground 默认 props；块级 JSON5 会覆盖。`mobileDefaults` 只作用于 mobile 块。
	 */
	playground?: MarkdownPlaygroundDefaults;
	/**
	 * `?tab=` 读写适配器；缺省时用 history.replaceState。
	 */
	tabQuery?: MarkdownTabQueryAdapter;
	/**
	 * 在示例上方显示配置警告。警告总会输出到 `console.warn`。
	 */
	showPlaygroundWarnings?: boolean;
	/**
	 * 只显示某一端的示例；缺省为 `all`。
	 */
	platform?: MarkdownPlatform;
	/**
	 * 每次渲染后回传正文中存在的端。
	 */
	onPlatforms?: (platforms: MarkdownPlaygroundPlatform[]) => void;
}

/** 当前要显示的端。异步渲染期间切换时，以这里的最新值为准。 */
const activePlatforms = new WeakMap<HTMLElement, MarkdownPlatform>();

const applyPlatform = (el: HTMLElement, value: MarkdownDirectiveValue) => (
	applyMarkdownPlatform(el, activePlatforms.get(el) || 'all', value.playground)
);

/** 已经输出过警告的站点默认值，避免每次渲染重复提示。 */
const warnedPlaygroundDefaults = new Set<string>();

const warnPlaygroundDefaults = (defaults: object) => {
	const key = JSON.stringify(defaults);
	if (warnedPlaygroundDefaults.has(key)) return;
	warnedPlaygroundDefaults.add(key);
	for (const message of collectPlaygroundDefaultsWarnings(defaults as Record<string, unknown>)) {
		console.warn(`PLAYGROUND: ${message}`);
	}
};

const parseWarnings = (value: string | undefined): string[] => {
	if (!value) return [];
	try {
		const parsed: unknown = JSON.parse(value);
		return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
	} catch {
		return [];
	}
};

/**
 * 输出单个示例的配置警告。
 * @param item 示例挂载点。
 * @param title 示例标题，便于在控制台里定位。
 * @param show 是否同时在示例上方显示。
 */
const reportPlaygroundWarnings = (item: HTMLElement, title: string | undefined, show: boolean) => {
	const warnings = parseWarnings(item.dataset.warnings);
	if (!warnings.length) return;
	const line = item.dataset.sourceLine ? Number(item.dataset.sourceLine) : undefined;
	for (const message of warnings) console.warn(`PLAYGROUND: ${message}`, { title, line });
	if (!show) return;
	const notice = document.createElement('div');
	notice.className = 'docs-playground-warning';
	notice.setAttribute('role', 'note');
	notice.textContent = warnings.map(message => `PLAYGROUND: ${message}`).join('\n');
	item.before(notice);
};

const serializePlaygroundDefaults = (value?: MarkdownPlaygroundDefaults) => (
	JSON.stringify(value || {})
);

const mountTabs = (
	el: HTMLElement,
	host: MarkdownMountHost,
	locale: Language,
	adapter: MarkdownTabQueryAdapter
) => {
	const label = locale.markdown?.tabs?.label || 'Tabs';
	el.querySelectorAll<HTMLElement>('[data-tabs]').forEach((root, index) => {
		const nav = root.querySelector<HTMLElement>('[data-tabs-nav]');
		if (!nav) return;
		const panels = [...root.querySelectorAll<HTMLElement>('.docs-markdown-tabs__panel')];
		const items = panels.map(panel => ({
			id: panel.dataset.tab || '',
			title: panel.dataset.tabTitle || panel.dataset.tab || ''
		})).filter(item => item.id && item.title);
		if (!items.length) return;
		const groupId = `docs-markdown-tabs-${index}`;
		host.add(nav, () => h(TabsNav, {
			items,
			label,
			adapter,
			root,
			groupId
		}));
	});
};

type PlaygroundModule = typeof import('@deot/docs-playground');

interface CodeBlockProps {
	code: string;
	language: string;
	title: string;
	highlightLines: string;
	html?: string;
	htmlVersion?: number;
}

/**
 * 把原生 `<pre><code>`（Markdown 里的 HTML）包成与渲染期代码块相同的结构。
 * @param el Markdown 根节点。
 */
const wrapRawCodeBlocks = (el: HTMLElement) => {
	el.querySelectorAll<HTMLElement>('pre > code').forEach((code) => {
		const pre = code.parentElement!;
		if (pre.closest('[data-code-block]')) return;
		const wrapper = document.createElement('div');
		wrapper.className = 'docs-markdown-code-preview';
		wrapper.dataset.codeBlock = '';
		wrapper.dataset.lang = resolveBlockLanguage(code);
		pre.replaceWith(wrapper);
		wrapper.appendChild(pre);
	});
};

/**
 * 代码块经共享宿主渲染 CodePreview，进入视口附近才挂载；
 * 屏幕外的块保持渲染期的静态高亮结构，不创建 Scroller 实例。
 * @param el Markdown 根节点。
 * @param host 当前根节点的挂载宿主。
 * @param locale 界面语言。
 * @param module Playground 模块。
 */
const mountCodeBlocks = (el: HTMLElement, host: MarkdownMountHost, locale: Language, module: PlaygroundModule) => {
	wrapRawCodeBlocks(el);
	const blocks = [...el.querySelectorAll<HTMLElement>('[data-code-block]')];
	if (!blocks.length) return;
	module.ensureCodePreviewStyle();
	const stops = blocks.map(target => module.observePreviewVisibility(target, () => {
		const code = target.querySelector('code');
		const version = target.dataset.highlightVersion;
		const props: CodeBlockProps = {
			code: code?.textContent || '',
			language: target.dataset.lang || '',
			title: target.dataset.title || '',
			highlightLines: target.dataset.lines || '',
			// 原生 HTML 的代码块没有渲染期高亮，交给组件自己高亮。
			html: version === undefined ? undefined : code?.innerHTML,
			htmlVersion: version === undefined ? undefined : Number(version)
		};
		target.replaceChildren();
		host.add(target, () => h(module.CodePreview, { ...props, locale }));
	}));
	disposers.set(el, stops);
};

const render = async (el: HTMLElement, binding: DirectiveBinding<MarkdownDirectiveValue>) => {
	cleanup(el);
	const version = (renderVersions.get(el) || 0) + 1;
	renderVersions.set(el, version);
	const env = {};
	const tokens = Markdown.parse(binding.value.source || '', env);
	el.innerHTML = Markdown.renderer.render(tokens, Markdown.options, env);
	activePlatforms.set(el, binding.value.platform || 'all');
	binding.value.onPlatforms?.(applyPlatform(el, binding.value));
	const sourceLines = tokens.filter(token => token.level === 0 && token.map && !token.hidden && token.nesting !== -1)
		.flatMap((token) => {
			const line = token.map![0] + 1;
			if (token.type !== 'html_block') return [line];
			const template = document.createElement('template');
			template.innerHTML = token.content;
			return [...template.content.children].map(() => line);
		});

	// tabs 导航、Playground 与代码块共用一个应用，清理时一并卸载。
	const host = createMountHost();
	mountedApps.set(el, [host.app]);
	const adapter = binding.value.tabQuery || defaultTabQuery;
	mountTabs(el, host, binding.value.locale, adapter);

	const blocks = el.querySelectorAll('[data-code-block], pre > code');
	const playgrounds = el.querySelectorAll<HTMLElement>('div[data-playground]');
	const check = getDocsCheck();
	const checkEntries: DocsCheckEntry[] = check
		? [...el.querySelectorAll<HTMLElement>('.docs-playground-error')].map(element => ({
				element,
				title: '',
				line: parseSourceLine(element.dataset.sourceLine),
				local: true,
				warnings: [],
				error: element.textContent?.trim() || ''
			}))
		: [];
	if (!blocks.length && !playgrounds.length) {
		await nextTick();
		if (renderVersions.get(el) !== version) return;
		if (check) {
			registerCheckEntries(el, checkEntries);
			markCheckRendered();
		}
		binding.value.onRendered?.(binding.value.source || '', sourceLines);
		return;
	}
	const DocsPlayground = await loadPlayground();
	if (renderVersions.get(el) !== version) return;
	mountCodeBlocks(el, host, binding.value.locale, DocsPlayground);

	const sitePlaygroundDefaults = binding.value.playground && typeof binding.value.playground === 'object'
		? binding.value.playground
		: {};
	if (playgrounds.length) warnPlaygroundDefaults(sitePlaygroundDefaults);
	playgrounds.forEach((item) => {
		const code = item.dataset.code;
		let files: PlaygroundFiles | undefined;
		let propsData: MarkdownPlaygroundConfig = {};
		try {
			propsData = JSON.parse(item.dataset.props || '{}') as MarkdownPlaygroundConfig;
		} catch { /* 忽略无效的属性配置 */ }
		try {
			files = item.dataset.files ? JSON.parse(item.dataset.files) as PlaygroundFiles : undefined;
		} catch { /* 忽略无效的文件配置 */ }
		reportPlaygroundWarnings(item, propsData?.title, !!binding.value.showPlaygroundWarnings);
		const runtimeProps: MarkdownPlaygroundMountProps = files
			? { files, entry: item.dataset.entry }
			: { modelValue: code };
		const playgroundProps = resolvePlaygroundProps(sitePlaygroundDefaults, propsData);
		const renderPlayground = (overrides: Record<string, unknown> = {}) => h(DocsPlayground.Playground, {
			...playgroundProps,
			...overrides,
			...runtimeProps,
			locale: binding.value.locale
		});
		if (!check) {
			host.add(item, () => renderPlayground());
			return;
		}
		// 检查模式：登记示例，由检查脚本逐个挂载。
		const declaredLocal = playgroundProps.local !== false;
		checkEntries.push({
			element: item,
			title: typeof propsData.title === 'string' ? propsData.title : '',
			line: parseSourceLine(item.dataset.sourceLine),
			local: declaredLocal,
			warnings: parseWarnings(item.dataset.warnings),
			mount: async (options) => {
				const local = options.local ?? declaredLocal;
				// views: ['files'] 的示例也要跑一次运行时。
				const app = createApp(() => renderPlayground({ local, views: ['runtime'] }));
				app.mount(item);
				try {
					await nextTick();
					return await waitForCheckedPreview(item, local, options);
				} finally {
					app.unmount();
				}
			}
		});
	});
	// 配置警告在上面才插入正文，补一次显隐。
	applyPlatform(el, binding.value);

	await nextTick();
	if (renderVersions.get(el) !== version) return;
	if (check) {
		registerCheckEntries(el, checkEntries);
		markCheckRendered();
	}
	binding.value.onRendered?.(binding.value.source || '', sourceLines);
};

const update = (el: HTMLElement, binding: DirectiveBinding<MarkdownDirectiveValue>) => {
	if (binding.value.source !== binding.oldValue?.source
		|| binding.value.locale !== binding.oldValue?.locale
		|| binding.value.tabQuery !== binding.oldValue?.tabQuery
		|| binding.value.showPlaygroundWarnings !== binding.oldValue?.showPlaygroundWarnings
		|| serializePlaygroundDefaults(binding.value.playground)
		!== serializePlaygroundDefaults(binding.oldValue?.playground)
	) {
		void render(el, binding);
	} else if (binding.value.platform !== binding.oldValue?.platform) {
		// 只切换显隐，不重新渲染，已经运行的示例保留状态。
		activePlatforms.set(el, binding.value.platform || 'all');
		applyPlatform(el, binding.value);
	}
};

export const vMarkdown = {
	mounted: (el: HTMLElement, binding: DirectiveBinding<MarkdownDirectiveValue>) => void render(el, binding),
	updated: update,
	beforeUnmount: (el: HTMLElement) => {
		renderVersions.set(el, (renderVersions.get(el) || 0) + 1);
		cleanup(el);
	}
};
