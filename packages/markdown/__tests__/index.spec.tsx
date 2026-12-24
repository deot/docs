// @vitest-environment jsdom

import { defineComponent, provide, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { zhCN } from '@deot/docs-locale';
import { Markdown as MarkdownRenderer, parseFenceInfo, toMarkdownTabId } from '../src/markdown';
import { Markdown, parseMarkdownSearchSections } from '../src';
import { createHistoryTabQueryAdapter, matchMarkdownTabId } from '../src/tab-query';
import { INDICATOR_RAIL_GAP } from '../src/indicator-anchor';

const htmlElementOf = (
	value: { readonly element: EventTarget | Node | null }
): HTMLElement => {
	if (!(value.element instanceof HTMLElement)) throw new TypeError('expected HTMLElement');
	return value.element;
};

const { codePreviewUnmounted, getScrollerMock, MockResizeObserver, playgroundUnmounted, resizeObservers } = vi.hoisted(() => {
	const observers: Array<{ callback: () => void }> = [];
	class ResizeObserverMock {
		callback: () => void;
		constructor(callback: () => void) {
			this.callback = callback;
			observers.push(this);
		}

		disconnect() {}
		observe() {}
		unobserve() {}
	}
	vi.stubGlobal('ResizeObserver', ResizeObserverMock);
	return {
		codePreviewUnmounted: vi.fn(),
		getScrollerMock: vi.fn(),
		MockResizeObserver: ResizeObserverMock,
		playgroundUnmounted: vi.fn(),
		resizeObservers: observers
	};
});

const runtimeWithConfig = (config: string, body: string) => [
	':::playground',
	'<!--',
	'<config lang="json5">',
	config,
	'</config>',
	'-->',
	body,
	':::'
].join('\n');

const dispatchPointer = (
	element: Element,
	type: string,
	options: { button?: number; clientY?: number; pointerId?: number } = {}
) => {
	const event = new MouseEvent(type, {
		bubbles: true,
		button: options.button || 0,
		clientY: options.clientY || 0
	});
	Object.defineProperty(event, 'pointerId', { value: options.pointerId || 1 });
	element.dispatchEvent(event);
};

const mockAnimationFrames = () => {
	let nextId = 0;
	const callbacks = new Map<number, FrameRequestCallback>();
	const request = vi.fn((callback: FrameRequestCallback) => {
		const id = ++nextId;
		callbacks.set(id, callback);
		return id;
	});
	const cancel = vi.fn((id: number) => callbacks.delete(id));
	vi.stubGlobal('requestAnimationFrame', request);
	vi.stubGlobal('cancelAnimationFrame', cancel);
	return {
		cancel,
		flush: () => {
			const pending = [...callbacks.entries()];
			callbacks.clear();
			pending.forEach(([, callback]) => callback(0));
		},
		request
	};
};

vi.mock('@deot/vc', () => ({
	Clipboard: defineComponent({
		name: 'Clipboard',
		props: ['value'],
		setup: (_, { slots }) => () => (
			<button class="clipboard">{slots.default?.()}</button>
		)
	}),
	Scroller: defineComponent({
		name: 'Scroller',
		props: ['height', 'wrapperStyle'],
		setup(props, { attrs, expose, slots }) {
			const wrapper = ref<HTMLElement>();
			expose({
				setScrollTop: (value: number) => {
					if (wrapper.value) wrapper.value.scrollTop = value;
				}
			});
			return () => (
				<div
					{...attrs}
					ref={wrapper}
					class={['vc-scroller', attrs.class]}
					style={[props.wrapperStyle, { height: props.height }]}
				>
					<div class="vc-scroller__content">{slots.default?.()}</div>
				</div>
			);
		}
	})
}));

vi.mock('@deot/helper-dom', async () => {
	const actual = await vi.importActual<typeof import('@deot/helper-dom')>('@deot/helper-dom');
	getScrollerMock.mockImplementation(actual.getScroller);
	return {
		...actual,
		getScroller: getScrollerMock
	};
});

vi.mock('@deot/docs-playground', async () => {
	const { default: RealCodePreview } = await import('../../playground/src/core/code-preview/code-preview.vue');
	const { slugify } = await import('../../playground/src/utils');
	const { parseHighlightLines, renderCodeHtml, resolveCodeLabel } = await import('../../playground/src/highlight');
	const { ensureCodePreviewStyle } = await import('../../playground/src/core/code-preview/style');
	const { observePreviewVisibility } = await import('../../playground/src/core/runtime/visibility');
	return {
		slugify,
		parseHighlightLines,
		renderCodeHtml,
		resolveCodeLabel,
		ensureCodePreviewStyle,
		observePreviewVisibility,
		CodePreview: defineComponent({
			props: ['code', 'filename', 'language', 'copyLabel'],
			unmounted: codePreviewUnmounted,
			setup(props, { attrs }) {
				return () => <RealCodePreview {...attrs} {...props} />;
			}
		}),
		Playground: defineComponent({
			props: [
				'modelValue',
				'theme',
				'files',
				'entry',
				'views',
				'viewport',
				'viewportOptions',
				'previewInset',
				'expandable',
				'title',
				'id',
				'previewScroller',
				'mobile',
				'previewVariables'
			],
			unmounted: playgroundUnmounted,
			setup(props) {
				return () => {
					const summary = [
						props.modelValue || '',
						props.entry || '',
						JSON.stringify(props.files || {}),
						props.theme || '',
						JSON.stringify(props.views || []),
						JSON.stringify(props.viewport),
						JSON.stringify(props.viewportOptions),
						JSON.stringify(props.previewInset),
						JSON.stringify(props.expandable),
						props.title || '',
						props.id || '',
						JSON.stringify(props.previewScroller),
						JSON.stringify(props.mobile),
						JSON.stringify(props.previewVariables)
					].join('-');
					return (
						<div class="playground">
							<span>{summary}</span>
							<pre class="playground-code">
								<code class="hljs language-js">runtime preview</code>
							</pre>
						</div>
					);
				};
			}
		})
	};
});

describe('markdown', () => {
	it('reports completion after code previews mount and ignores superseded rendering', async () => {
		const onRendered = vi.fn();
		const wrapper = mount(Markdown, { props: { modelValue: '# Old\n\n```js\nold();\n```', indicator: false, onRendered } });
		await wrapper.setProps({ modelValue: '# New\n\n```js\nlatest();\n```' });
		await flushPromises();
		expect(wrapper.emitted('rendered')?.at(-1)).toEqual(['# New\n\n```js\nlatest();\n```', [1, 3]]);
		expect(wrapper.find('pre').text()).toContain('latest');
		const completed = onRendered.mock.calls.length;
		void wrapper.setProps({ modelValue: '# Detached' });
		wrapper.unmount();
		await flushPromises();
		expect(onRendered).toHaveBeenCalledTimes(completed);
	});

	it('filters demos by platform without re-rendering mounted playgrounds', async () => {
		const fence = '```vue\n<template><i /></template>\n```';
		const wrapper = mount(Markdown, {
			props: {
				modelValue: ['## Title', runtimeWithConfig('{}', fence), '## Mobile', runtimeWithConfig('{ mobile: true }', fence)].join('\n\n'),
				indicator: false,
				platform: 'mobile'
			}
		});
		expect(wrapper.emitted('platforms')).toEqual([[['desktop', 'mobile']]]);
		const hidden = () => wrapper.findAll<HTMLElement>('[data-playground]').map(item => item.element.hidden);
		// 示例异步挂载之前就已经过滤，不会先闪出全部内容。
		expect(hidden()).toEqual([true, false]);
		await vi.waitFor(() => expect(wrapper.findAll('.playground')).toHaveLength(2));
		const mounted = wrapper.findAll('.playground').map(item => item.element);
		playgroundUnmounted.mockClear();

		await wrapper.setProps({ platform: 'desktop' });
		expect(hidden()).toEqual([false, true]);
		await wrapper.setProps({ platform: 'all' });
		expect(hidden()).toEqual([false, false]);
		expect(wrapper.findAll('.playground').map(item => item.element)).toEqual(mounted);
		expect(playgroundUnmounted).not.toHaveBeenCalled();
		wrapper.unmount();
	});

	it('reports source lines for rendered blocks including containers and raw HTML', async () => {
		const source = [
			'# Title', '', '<!-- comment -->', '', '<div>HTML</div><p>HTML paragraph</p>', '',
			':::tip', 'Tip', ':::', '',
			':::tabs', '```markdown First', 'Panel', '```', ':::', '',
			':::playground', '```js', 'example();', '```', ':::', '',
			'End'
		].join('\n');
		const wrapper = mount(Markdown, { props: { modelValue: source, indicator: false } });
		await flushPromises();
		expect(wrapper.emitted('rendered')?.at(-1)?.[1]).toEqual([1, 5, 5, 7, 11, 17, 23]);
		expect(wrapper.findAll('.docs-markdown-reset > *')).toHaveLength(7);
	});

	it('extracts searchable sections with renderer heading anchors', () => {
		const parsed = parseMarkdownSearchSections([
			'# 文档标题',
			'',
			'正文 **内容** 与 `inline code`。',
			'',
			'```ts',
			'const hidden = true;',
			'```',
			'',
			'<div>hidden html</div>',
			'',
			'## 重复',
			'',
			'第一节内容',
			'',
			'## 重复',
			'',
			'Second section',
			'',
			'| Field | Value |',
			'| --- | --- |',
			'| searchable | table cell |'
		].join('\n'));

		expect(parsed.title).toBe('文档标题');
		expect(parsed.sections.map(section => section.anchor)).toEqual(['文档标题', '重复', '重复-1']);
		expect(parsed.text).toContain('正文 内容 与 inline code');
		expect(parsed.text).not.toContain('const hidden');
		expect(parsed.text).not.toContain('hidden html');
		expect(parsed.text).toContain('searchable table cell');
		expect(parsed.sections[1].text).toBe('第一节内容');
	});
	beforeAll(async () => {
		await import('@deot/docs-playground');
	});

	beforeEach(() => {
		codePreviewUnmounted.mockReset();
		getScrollerMock.mockClear();
		playgroundUnmounted.mockReset();
		resizeObservers.length = 0;
		vi.stubGlobal('ResizeObserver', MockResizeObserver);
	});

	afterEach(() => {
		document.body.innerHTML = '';
		document.getElementById('docs-code-preview-style')?.remove();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('renders markdown features and adds the md marker', () => {
		const html = MarkdownRenderer.render([
			'# Title',
			'',
			'https://example.com',
			'',
			':::tip',
			'help',
			':::',
			'',
			'```ts',
			'const value = 1',
			'```'
		].join('\n'));

		expect(html).toContain('class="header-anchor"');
		expect(html).toMatch(/<h1[^>]*><a class="header-anchor"[^>]*>#<\/a> Title<\/h1>/);
		expect(html).toMatch(/<a class="header-anchor"[^>]*aria-hidden="true"/);
		expect(html).not.toMatch(/<\/[^> ]+\s+md=/);
		expect(html).toContain('href="https://example.com"');
		expect(html).toContain('class="tip"');
		expect(html).toContain('docs-markdown-callout-icon');
		expect(html).toContain('md=""');
		expect(html).toContain('data-lang="ts"');
		expect(html).toContain('<code class="hljs"><span class="hljs-keyword">');
	});

	it('parses VitePress-style fence titles and highlighted lines', () => {
		expect(parseFenceInfo('ts [config.ts] {2,4-5}')).toEqual({ language: 'ts', title: 'config.ts', lines: '2,4-5' });
		expect(parseFenceInfo('[only title]')).toEqual({ language: '', title: 'only title', lines: '' });
		expect(parseFenceInfo('js {x}')).toEqual({ language: 'js', title: '', lines: '' });

		const html = MarkdownRenderer.render([
			'```ts [config.ts] {2,4-5,9-1}',
			'const a = 1;',
			'const b = 2;',
			'const c = 3;',
			'const d = 4;',
			'const e = 5;',
			'```'
		].join('\n'));
		const template = document.createElement('template');
		template.innerHTML = html;
		const block = template.content.querySelector<HTMLElement>('[data-code-block]')!;
		expect(block.dataset.title).toBe('config.ts');
		expect(block.querySelector('.docs-code-preview__language')?.textContent).toBe('config.ts');
		const lines = [...block.querySelectorAll('.docs-code-line')];
		expect(lines).toHaveLength(5);
		expect(lines.map(line => line.classList.contains('is-highlighted'))).toEqual([false, true, false, true, true]);
		// 行包裹不改变源码文本，复制与 textContent 仍是原文。
		expect(block.querySelector('code')?.textContent).toBe('const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\n');

		// 制表符原样保留（显示交给 tab-size），挂载后复制的内容与源码一致。
		const tabbed = document.createElement('template');
		tabbed.innerHTML = MarkdownRenderer.render('```js {1}\nif (a) {\n\treturn 1;\n}\n```\n\n```js\n\tconst b = 2\n```');
		expect([...tabbed.content.querySelectorAll('code')].map(code => code.textContent)).toEqual(['if (a) {\n\treturn 1;\n}\n', '\tconst b = 2\n']);
	});

	it('renders GitHub alerts with the tip and warning callouts', () => {
		const html = MarkdownRenderer.render([
			'> [!NOTE]',
			'> note body',
			'',
			'> [!tip] inline is not an alert',
			'',
			'> [!IMPORTANT]',
			'> important body',
			'',
			'> [!WARNING]',
			'>',
			'> warning body',
			'',
			'> [!CAUTION]',
			'> caution body',
			'',
			'> plain quote'
		].join('\n'));
		const template = document.createElement('template');
		template.innerHTML = html;
		const callouts = [...template.content.querySelectorAll('.tip, .warning')];
		expect(callouts.map(item => item.className)).toEqual(['tip', 'tip tip--filled', 'warning', 'warning warning--filled']);
		expect(callouts.map(item => item.textContent?.trim())).toEqual(['note body', 'important body', 'warning body', 'caution body']);
		expect(html).not.toMatch(/\[!(?:NOTE|IMPORTANT|WARNING|CAUTION)\]/u);
		expect(template.content.querySelectorAll('blockquote')).toHaveLength(2);
		expect(template.content.querySelector('blockquote')?.textContent).toContain('[!tip] inline is not an alert');

		const search = parseMarkdownSearchSections('# Alerts\n\n> [!NOTE]\n> searchable');
		expect(search.text).toBe('searchable');
	});

	it('renders GFM task lists as read-only checkboxes', () => {
		const html = MarkdownRenderer.render([
			'- [ ] todo',
			'- [x] done',
			'- [X] also done',
			'- plain',
			'',
			'1. [ ] ordered'
		].join('\n'));
		const template = document.createElement('template');
		template.innerHTML = html;
		const boxes = [...template.content.querySelectorAll<HTMLInputElement>('input.task-list-item-checkbox')];
		expect(boxes.map(box => [box.checked, box.disabled])).toEqual([[false, true], [true, true], [true, true], [false, true]]);
		expect(template.content.querySelectorAll('li.task-list-item')).toHaveLength(4);
		expect(template.content.querySelectorAll('.contains-task-list')).toHaveLength(2);
		expect(html).not.toContain('[ ]');
		expect(parseMarkdownSearchSections('# Tasks\n\n- [x] shipped').text).toBe('shipped');
	});

	it('keeps Unicode heading ids and shares the slug with tabs', () => {
		const html = MarkdownRenderer.render([
			'## 概览',
			'',
			'## Tip / Warning',
			'',
			':::tabs',
			'```markdown 安装 步骤',
			'panel',
			'```',
			':::'
		].join('\n'));
		expect(html).toContain('<h2 id="概览" tabindex="-1" md=""><a class="header-anchor" href="#概览" aria-hidden="true"');
		expect(html).toContain('id="tip-/-warning"');
		expect(html).not.toContain('%E6');
		expect(html).toContain('data-tab="安装-步骤"');
	});

	it('lazy-loads images and wraps tables in a horizontal scroller', () => {
		const html = MarkdownRenderer.render([
			'![logo](./logo.png)',
			'',
			'<img src="./raw.png" loading="eager">',
			'',
			'| A | B |',
			'| --- | --- |',
			'| 1 | 2 |'
		].join('\n'));
		expect(html).toMatch(/<img src="\.\/logo\.png" alt="logo" loading="lazy" decoding="async" md="">/);
		expect(html).toContain('<img src="./raw.png" loading="eager">');
		expect(html).toMatch(/<div class="docs-markdown-table" md>\n<table md="">[\s\S]*<\/table>\n<\/div>/);
	});

	it('renders filled tip and warning callouts', () => {
		const html = MarkdownRenderer.render([
			':::tip filled',
			'help',
			':::',
			'',
			':::warning filled',
			'careful',
			':::'
		].join('\n'));

		expect(html).toContain('class="tip tip--filled"');
		expect(html).toContain('class="warning warning--filled"');
		expect(html).toContain('docs-markdown-callout-icon');
	});

	it('renders tabs panels from 4-backtick fences including nested code fences', () => {
		const html = MarkdownRenderer.render([
			':::tabs',
			'````markdown Linux',
			'Linux body with code:',
			'',
			'```ts',
			'const value = 1;',
			'```',
			'````',
			'````markdown Android',
			'Android install steps.',
			'````',
			':::'
		].join('\n'));

		expect(html).toContain('data-tabs');
		expect(html).toContain('data-tab="linux"');
		expect(html).toContain('data-tab-title="Linux"');
		expect(html).toContain('data-tab="android"');
		expect(html).toContain('data-tab-title="Android"');
		expect(html).toContain('data-lang="ts"');
		expect(html).toContain('Android install steps.');
		expect(html).toMatch(/data-tab="android"[^>]*hidden/);
		expect(html).not.toMatch(/data-tab="linux"[^>]*hidden/);
	});

	it('reports invalid tabs declarations', () => {
		expect(MarkdownRenderer.render(':::tabs\n:::')).toContain('至少需要声明一个分栏');
		expect(MarkdownRenderer.render([
			':::tabs',
			'````markdown',
			'body',
			'````',
			':::'
		].join('\n'))).toContain('每个分栏都必须声明标题');
		expect(MarkdownRenderer.render([
			':::tabs',
			'````markdown Linux',
			'one',
			'````',
			'````markdown Linux',
			'two',
			'````',
			':::'
		].join('\n'))).toContain('id 重复');
	});

	it('indexes tabs panel prose for search', () => {
		const parsed = parseMarkdownSearchSections([
			'# Guide',
			'',
			':::tabs',
			'````markdown Linux',
			'Install on Linux hosts.',
			'````',
			'````markdown Android',
			'Install on Android devices.',
			'````',
			':::'
		].join('\n'));

		expect(parsed.text).toContain('Install on Linux hosts.');
		expect(parsed.text).toContain('Install on Android devices.');
	});

	it('switches tabs and writes ?tab= via the adapter', async () => {
		const current = { tab: '' };
		const listeners = new Set<() => void>();
		const adapter = {
			get: () => current.tab,
			set: (tab: string) => {
				current.tab = tab;
				listeners.forEach(listener => listener());
			},
			subscribe: (listener: () => void) => {
				listeners.add(listener);
				return () => listeners.delete(listener);
			}
		};
		const wrapper = mount(Markdown, {
			props: {
				modelValue: [
					':::tabs',
					'````markdown Linux',
					'Linux panel',
					'````',
					'````markdown Android',
					'Android panel',
					'````',
					':::'
				].join('\n'),
				tabQuery: adapter
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(document.querySelector('[role="tablist"]')).not.toBeNull());
		const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
		expect(tabs.map(tab => tab.textContent?.trim())).toEqual(['Linux', 'Android']);
		expect(document.querySelector('[data-tab="linux"]')?.hasAttribute('hidden')).toBe(false);
		expect(document.querySelector('[data-tab="android"]')?.hasAttribute('hidden')).toBe(true);

		tabs[1]!.click();
		await flushPromises();
		expect(current.tab).toBe('android');
		expect(document.querySelector('[data-tab="linux"]')?.hasAttribute('hidden')).toBe(true);
		expect(document.querySelector('[data-tab="android"]')?.hasAttribute('hidden')).toBe(false);

		current.tab = 'linux';
		listeners.forEach(listener => listener());
		await flushPromises();
		expect(document.querySelector('[data-tab="linux"]')?.hasAttribute('hidden')).toBe(false);
		expect(document.querySelector('[data-tab="android"]')?.hasAttribute('hidden')).toBe(true);
		wrapper.unmount();
	});

	it('falls back to a default tabs aria-label', async () => {
		const locale = {
			...zhCN,
			markdown: {
				indicator: zhCN.markdown.indicator
			}
		} as typeof zhCN;
		const wrapper = mount(Markdown, {
			props: {
				locale,
				modelValue: [
					':::tabs',
					'````markdown One',
					'panel',
					'````',
					':::'
				].join('\n')
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(document.querySelector('[role="tablist"]')).not.toBeNull());
		expect(document.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Tabs');
		wrapper.unmount();
	});

	it('accepts tab titles without the markdown language prefix', () => {
		const html = MarkdownRenderer.render([
			':::tabs',
			'````Linux',
			'plain title panel',
			'````',
			':::'
		].join('\n'));
		expect(html).toContain('data-tab="linux"');
		expect(html).toContain('data-tab-title="Linux"');
		expect(html).toContain('plain title panel');
	});

	it('subscribes to history popstate for tab changes', () => {
		const adapter = createHistoryTabQueryAdapter();
		const listener = vi.fn();
		const stop = adapter.subscribe?.(listener);
		window.dispatchEvent(new PopStateEvent('popstate'));
		expect(listener).toHaveBeenCalledOnce();
		stop?.();
		window.dispatchEvent(new PopStateEvent('popstate'));
		expect(listener).toHaveBeenCalledOnce();
	});

	it('reads and writes tab query through the history adapter', () => {
		const adapter = createHistoryTabQueryAdapter();
		window.history.replaceState(null, '', '/docs/guide');
		expect(adapter.get()).toBe('');
		adapter.set('android');
		expect(window.location.search).toContain('tab=android');
		expect(adapter.get()).toBe('android');
		adapter.set('');
		expect(window.location.search).not.toContain('tab=');
		expect(toMarkdownTabId('Linux')).toBe('linux');
		expect(toMarkdownTabId('安装')).toBe('安装');
		expect(toMarkdownTabId(' Mac  OS ')).toBe('mac-os');
		// 旧版链接中的编码 id 仍命中当前 Unicode id。
		expect(matchMarkdownTabId(encodeURIComponent('安装'), ['linux', '安装'])).toBe('安装');
		expect(matchMarkdownTabId('安装', ['安装'])).toBe('安装');
		expect(matchMarkdownTabId('%E5', ['安装'])).toBe('');
		expect(matchMarkdownTabId('', ['安装'])).toBe('');
		expect(toMarkdownTabId('  ')).toBe('');
	});

	it('tolerates tab query adapter failures', () => {
		const adapter = createHistoryTabQueryAdapter();
		const getSpy = vi.spyOn(URLSearchParams.prototype, 'get').mockImplementation(() => {
			throw new Error('boom');
		});
		expect(adapter.get()).toBe('');
		getSpy.mockRestore();
		const hrefSpy = vi.spyOn(window, 'location', 'get').mockImplementation(() => {
			throw new Error('boom');
		});
		expect(() => adapter.set('x')).not.toThrow();
		hrefSpy.mockRestore();
	});

	it('keeps nested playground mounts inside tabs panels', async () => {
		const wrapper = mount(Markdown, {
			props: {
				modelValue: [
					'::::tabs',
					'````markdown Demo',
					':::playground',
					'```vue',
					'<template>tab-playground</template>',
					'```',
					':::',
					'````',
					'::::'
				].join('\n')
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(document.querySelector('.playground')).not.toBeNull());
		expect(document.querySelector('.playground')?.textContent).toContain('tab-playground');
		wrapper.unmount();
	});

	it('requires longer outer markers when panels nest tip containers', () => {
		const broken = MarkdownRenderer.render([
			':::tabs',
			'````markdown Demo',
			':::tip',
			'nested',
			':::',
			'````',
			'````markdown Other',
			'other',
			'````',
			':::'
		].join('\n'));
		expect(broken).toContain('data-tab="demo"');
		expect(broken).not.toContain('data-tab="other"');

		const ok = MarkdownRenderer.render([
			'::::tabs',
			'````markdown Demo',
			':::tip',
			'nested',
			':::',
			'````',
			'````markdown Other',
			'other',
			'````',
			'::::'
		].join('\n'));
		expect(ok).toContain('data-tab="demo"');
		expect(ok).toContain('data-tab="other"');
		expect(ok).toContain('class="tip"');
	});

	it('applies docs-markdown theme modifiers', () => {
		const defaults = mount(Markdown, { props: { modelValue: '# Hello' } });
		expect(defaults.find('.docs-markdown').classes()).toContain('docs-markdown--default');
		expect(defaults.find('.docs-markdown').classes()).not.toContain('docs-markdown--traditional');

		const traditional = mount(Markdown, {
			props: { modelValue: '# Hello', theme: 'traditional' }
		});
		expect(traditional.find('.docs-markdown').classes()).toContain('docs-markdown--traditional');
		expect(traditional.find('.docs-markdown').classes()).not.toContain('docs-markdown--default');

		const fallback = mount(Markdown, {
			props: { modelValue: '# Hello', theme: 'unknown' as 'default' }
		});
		expect(fallback.find('.docs-markdown').classes()).toContain('docs-markdown--default');
	});

	it('keeps an unnamed single-file playground block', () => {
		const html = MarkdownRenderer.render(runtimeWithConfig(
			'{ views: [\'runtime\'] }',
			'```vue\n<template>ok</template>\n```'
		));

		expect(html).toContain('data-playground');
		expect(html).toContain('data-code="&lt;template&gt;ok&lt;/template&gt;');
		expect(html).toContain('data-props="{&quot;views&quot;:[&quot;runtime&quot;]}"');
		expect(html).not.toContain('data-files=');
		expect(html).not.toContain('<config');
	});

	it('collects named fences into one multi-file playground', () => {
		const source = runtimeWithConfig(
			'{ entry: \'main.js\', views: [\'files\'] }',
			[
				'```js main.js',
				'import App from "./App.vue";',
				'```',
				'```vue App.vue',
				'<template>multi</template>',
				'```'
			].join('\n')
		);
		const html = MarkdownRenderer.render(source);

		expect(html.match(/data-playground/g)).toHaveLength(1);
		expect(html).toContain('data-entry="main.js"');
		expect(html).toContain('&quot;main.js&quot;');
		expect(html).toContain('&quot;App.vue&quot;');
		expect(html).not.toContain('<pre>');
	});

	it('renders the wrapper, playgrounds and shared code previews', async () => {
		const source = [
			'# Hello',
			'',
			runtimeWithConfig(
				'{ views: [\'runtime\'] }',
				'```vue\n<template>demo</template>\n```'
			),
			'',
			'```js',
			'\tconst n = 1',
			'```'
		].join('\n');
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(
			() => expect(document.querySelector('.playground')).not.toBeNull(),
			{ timeout: 5000 }
		);

		expect(wrapper.find('h1').text()).toContain('Hello');
		expect(document.querySelector('.playground')?.textContent).toContain('<template>demo</template>');
		expect(document.querySelector('.playground')?.textContent).toContain('["runtime"]');
		expect(wrapper.find('.docs-code-preview code').classes()).toContain('hljs');
		expect(wrapper.find('.docs-code-preview code').html()).toContain('hljs-keyword');
		expect(wrapper.find('.docs-code-preview__copy').exists()).toBe(true);
		expect(wrapper.find('.docs-code-preview__language').text()).toBe('js');
		expect(wrapper.find('.docs-code-preview code').text()).toMatch(/const\s+n\s+=\s+1/);
		expect(wrapper.findAll('.docs-code-preview')).toHaveLength(1);
		expect(wrapper.findAll('.docs-markdown-code-preview')).toHaveLength(1);
		expect(wrapper.find('.playground .playground-code').exists()).toBe(true);
		expect(wrapper.find('.playground .docs-code-preview').exists()).toBe(false);
	});

	it('builds a configurable document minimap from rendered blocks', async () => {
		const frames = mockAnimationFrames();
		const scrollTo = vi.fn();
		vi.stubGlobal('scrollTo', scrollTo);
		const wrapper = mount(Markdown, {
			props: {
				indicator: {
					draggable: true,
					height: 480,
					position: 'left',
					preview: true,
					top: '12px'
				},
				modelValue: [
					'# Alpha',
					'',
					'Intro paragraph',
					'',
					'## Beta',
					'',
					'- One',
					'- Two',
					'',
					':::tip',
					'Tip paragraph',
					':::'
				].join('\n')
			},
			attachTo: document.body
		});
		await vi.waitFor(() => {
			expect(wrapper.findAll('.docs-markdown-indicator__marker')).toHaveLength(1);
		});

		const indicator = wrapper.get('.docs-markdown-indicator');
		const viewport = htmlElementOf(wrapper.get('.docs-markdown-indicator__viewport'));
		expect(indicator.classes()).toContain('is-left');
		expect(viewport.getAttribute('role')).toBe('slider');
		expect(wrapper.findAll('.docs-markdown-indicator__marker')
			.map(marker => marker.attributes('aria-label')))
			.toEqual([undefined]);
		expect(wrapper.findAll('.docs-markdown-indicator__marker.is-heading')).toHaveLength(1);
		expect(wrapper.findAll('.docs-markdown-indicator__marker')[0].attributes('style'))
			.toContain('top:');
		expect(indicator.attributes('style')).toContain('--docs-markdown-indicator-height: 480px');
		expect(indicator.attributes('style')).toContain('--docs-markdown-indicator-top: 12px');
		expect(indicator.attributes('style')).not.toContain('--docs-markdown-indicator-inset');
		expect(wrapper.find('.docs-markdown-indicator__window').exists()).toBe(true);
		expect(wrapper.find('.docs-markdown-indicator__scroller').exists()).toBe(false);

		vi.spyOn(htmlElementOf(wrapper.get('.docs-markdown-indicator__rail')), 'getBoundingClientRect')
			.mockReturnValue({
				left: 0,
				top: 100,
				right: 40,
				bottom: 500,
				width: 40,
				height: 400,
				x: 0,
				y: 100,
				toJSON: () => ({})
			});
		Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
		dispatchPointer(viewport, 'pointerdown', { clientY: 300 });
		expect(scrollTo).toHaveBeenCalledWith({ behavior: 'auto', top: 600 });

		await wrapper.setProps({ modelValue: '# Updated\n\nOnly one paragraph' });
		await flushPromises();
		frames.flush();
		await vi.waitFor(() => {
			expect(wrapper.findAll('.docs-markdown-indicator__marker')).toHaveLength(1);
		});

		await wrapper.setProps({ indicator: false });
		expect(wrapper.find('.docs-markdown-indicator').exists()).toBe(false);
	});

	it('pins the document indicator to the top and caps height like the page outline', async () => {
		const host = document.createElement('div');
		host.style.overflow = 'auto';
		document.body.appendChild(host);
		Object.defineProperty(host, 'clientHeight', { configurable: true, value: 800 });
		const previousScroller = getScrollerMock.getMockImplementation();
		getScrollerMock.mockImplementation(() => host);
		try {
			const wrapper = mount(Markdown, {
				props: {
					modelValue: '# First\n\nParagraph\n\n## Second\n\nLast paragraph'
				},
				attachTo: host
			});
			await vi.waitFor(() => {
				expect(wrapper.find('.docs-markdown-indicator').exists()).toBe(true);
			});
			expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.not.toContain('--docs-markdown-indicator-inset');
			const content = htmlElementOf(wrapper.get('.docs-markdown-reset'));
			Object.defineProperty(content, 'offsetHeight', { configurable: true, value: 500 });
			resizeObservers.forEach(observer => observer.callback());
			await vi.waitFor(() => expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-height: 500px'));
			expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-track-height: 364px');

			Object.defineProperty(content, 'offsetHeight', { configurable: true, value: 1200 });
			Object.defineProperty(host, 'clientHeight', { configurable: true, value: 900 });
			resizeObservers.forEach(observer => observer.callback());
			await vi.waitFor(() => expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-height: 900px'));
			expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-track-height: 764px');

			await wrapper.setProps({ indicator: { height: 200 } });
			await flushPromises();
			expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-height: 200px');

			await wrapper.setProps({ indicator: { height: 2000 } });
			await flushPromises();
			expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-height: 900px');

			const indicator = htmlElementOf(wrapper.get('.docs-markdown-indicator'));
			const markdown = indicator.parentElement as HTMLElement;
			vi.spyOn(indicator, 'getBoundingClientRect').mockReturnValue({
				left: 0,
				top: 80,
				right: 40,
				bottom: 80,
				width: 40,
				height: 0,
				x: 0,
				y: 80,
				toJSON: () => ({})
			});
			vi.spyOn(markdown, 'getBoundingClientRect').mockReturnValue({
				left: 0,
				top: -400,
				right: 800,
				bottom: 360,
				width: 800,
				height: 760,
				x: 0,
				y: -400,
				toJSON: () => ({})
			});
			host.dispatchEvent(new Event('scroll'));
			resizeObservers.forEach(observer => observer.callback());
			await vi.waitFor(() => expect(wrapper.get('.docs-markdown-indicator').attributes('style'))
				.toContain('--docs-markdown-indicator-height: 280px'));

			await wrapper.setProps({ locale: zhCN });
			await flushPromises();
			wrapper.unmount();
		} finally {
			host.remove();
			if (previousScroller) getScrollerMock.mockImplementation(previousScroller);
		}
	});

	it('uses the explicit locale for indicator UI', async () => {
		const wrapper = mount(Markdown, {
			props: {
				locale: zhCN,
				modelValue: '# First\n\nParagraph'
			},
			attachTo: document.body
		});

		await vi.waitFor(() => {
			expect(wrapper.find('.docs-markdown-indicator').exists()).toBe(true);
		});
		expect(wrapper.get('.docs-markdown-indicator').attributes('aria-label'))
			.toBe('文档指示器');
	});

	it('prefers the injected Scroller before searching for a native scroll host', async () => {
		const on = vi.fn();
		const off = vi.fn();
		const setScrollTop = vi.fn();
		const scrollerWrapper = document.createElement('div');
		Object.defineProperty(scrollerWrapper, 'clientHeight', { value: 720 });
		const Host = defineComponent({
			setup() {
				provide('vc-scroller', {
					clientHeight: 720,
					off,
					on,
					scrollTop: 0,
					setScrollTop,
					wrapper: scrollerWrapper
				});
				return () => <Markdown modelValue="# First\n\nParagraph" />;
			}
		});
		const wrapper = mount(Host, { attachTo: document.body });

		await vi.waitFor(() => expect(on).toHaveBeenCalledTimes(1));
		expect(getScrollerMock).not.toHaveBeenCalled();

		wrapper.unmount();
		expect(off).toHaveBeenCalledTimes(1);
	});

	it('pins the document indicator beside layout rails with a gap', async () => {
		const layout = document.createElement('div');
		layout.className = 'docs-layout';
		const start = document.createElement('div');
		start.className = 'docs-layout__rail docs-layout__rail--start';
		const host = document.createElement('div');
		layout.append(start, host);
		document.body.appendChild(layout);
		const box = (
			left: number,
			right: number,
			width: number,
			height: number
		): DOMRect => ({
			left,
			right,
			width,
			height,
			top: 0,
			bottom: height,
			x: left,
			y: 0,
			toJSON: () => ({})
		});
		vi.spyOn(start, 'getBoundingClientRect').mockReturnValue(box(40, 80, 40, 800));
		const wrapper = mount(Markdown, {
			props: { modelValue: '# First\n\nParagraph\n\n## Second\n\nLast paragraph' },
			attachTo: host
		});
		await vi.waitFor(() => {
			expect(wrapper.find('.docs-markdown-indicator').exists()).toBe(true);
		});
		vi.spyOn(wrapper.get('.docs-markdown-indicator').element as HTMLElement, 'getBoundingClientRect')
			.mockReturnValue(box(200, 800, 600, 0));
		window.dispatchEvent(new Event('resize'));
		await vi.waitFor(() => expect(htmlElementOf(wrapper.get('.docs-markdown-indicator__viewport')).style.left)
			.toBe(`${80 - 200 + INDICATOR_RAIL_GAP}px`));
		wrapper.unmount();
		layout.remove();
	});

	it('previews and scrubs through a document minimap', async () => {
		const frames = mockAnimationFrames();
		const host = document.createElement('div');
		host.className = 'vc-scroller';
		host.style.overflow = 'auto';
		document.body.appendChild(host);
		const scrollTo = vi.fn();
		host.scrollTo = scrollTo;
		Object.defineProperty(host, 'scrollTop', { value: 50, writable: true });
		Object.defineProperty(host, 'clientHeight', { value: 600 });
		Object.defineProperty(host, 'scrollHeight', { value: 1200 });
		vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
			left: 0,
			top: 20,
			right: 800,
			bottom: 620,
			width: 800,
			height: 600,
			x: 0,
			y: 20,
			toJSON: () => ({})
		});
		const wrapper = mount(Markdown, {
			props: {
				modelValue: '# First\n\nParagraph\n\n## Second\n\nLast paragraph'
			},
			attachTo: host
		});
		await vi.waitFor(() => {
			expect(wrapper.findAll('.docs-markdown-indicator__marker')).toHaveLength(1);
		});
		expect(wrapper.get('.docs-markdown-indicator').classes()).toContain('is-left');
		expect(wrapper.find('.docs-markdown-indicator__scroller').exists()).toBe(false);

		const content = htmlElementOf(wrapper.get('.docs-markdown-reset'));
		Object.defineProperty(content, 'offsetHeight', { configurable: true, value: 400 });
		vi.spyOn(content, 'getBoundingClientRect').mockReturnValue({
			left: 100,
			top: 20,
			right: 700,
			bottom: 420,
			width: 600,
			height: 400,
			x: 100,
			y: 20,
			toJSON: () => ({})
		});
		const heading = content.querySelector<HTMLElement>('h2');
		if (!heading) throw new Error('expected h2');
		vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
			left: 100,
			top: 220,
			right: 700,
			bottom: 260,
			width: 600,
			height: 40,
			x: 100,
			y: 220,
			toJSON: () => ({})
		});
		resizeObservers.forEach(observer => observer.callback());
		frames.flush();
		await flushPromises();
		expect(wrapper.findAll('.docs-markdown-indicator__marker')[0].attributes('style'))
			.toContain('top: 50%');
		expect(wrapper.find('.docs-markdown-indicator__window').attributes('style'))
			.toContain('top: 4.166');

		const indicatorRoot = htmlElementOf(wrapper.get('.docs-markdown-indicator'));
		const viewport = htmlElementOf(wrapper.get('.docs-markdown-indicator__viewport'));
		const rail = htmlElementOf(wrapper.get('.docs-markdown-indicator__rail'));
		vi.spyOn(indicatorRoot, 'getBoundingClientRect').mockReturnValue({
			left: 40,
			top: 100,
			right: 80,
			bottom: 500,
			width: 40,
			height: 400,
			x: 40,
			y: 100,
			toJSON: () => ({})
		});
		vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({
			left: 40,
			top: 100,
			right: 80,
			bottom: 500,
			width: 40,
			height: 400,
			x: 40,
			y: 100,
			toJSON: () => ({})
		});
		vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue({
			left: 40,
			top: 140,
			right: 80,
			bottom: 404,
			width: 40,
			height: 264,
			x: 40,
			y: 140,
			toJSON: () => ({})
		});
		const setPointerCapture = vi.fn();
		const releasePointerCapture = vi.fn();
		viewport.setPointerCapture = setPointerCapture;
		viewport.hasPointerCapture = vi.fn(() => true);
		viewport.releasePointerCapture = releasePointerCapture;

		frames.request.mockClear();
		host.dispatchEvent(new Event('scroll'));
		host.dispatchEvent(new Event('scroll'));
		expect(frames.request).toHaveBeenCalledTimes(1);
		frames.flush();
		await flushPromises();
		expect(wrapper.findAll('.docs-markdown-indicator__marker')[0].classes())
			.toContain('is-active');
		expect(wrapper.findAll('.docs-markdown-indicator__marker.is-in-view').length)
			.toBeGreaterThan(0);
		expect(wrapper.get('.docs-markdown-indicator__viewport').attributes('aria-valuenow'))
			.toBe('4');

		host.scrollTop = 600;
		host.dispatchEvent(new Event('scroll'));
		frames.flush();
		await flushPromises();
		expect(wrapper.find('.docs-markdown-indicator__window').attributes('style'))
			.toContain('top: 50%');
		expect(wrapper.findAll('.docs-markdown-indicator__marker')[0].classes())
			.toContain('is-active');
		expect(wrapper.get('.docs-markdown-indicator__viewport').attributes('aria-valuenow'))
			.toBe('50');
		host.scrollTop = 50;
		host.dispatchEvent(new Event('scroll'));
		frames.flush();
		await flushPromises();

		dispatchPointer(viewport, 'pointermove', { clientY: 272 });
		await flushPromises();
		expect(wrapper.get('.docs-markdown-indicator__preview-title').text()).toBe('Second');
		expect(wrapper.get('.docs-markdown-indicator__preview-content').text()).toBe('Last paragraph');
		expect(wrapper.findAll('.docs-markdown-indicator__marker')[0].attributes('style'))
			.toContain('width: 18px');
		expect(wrapper.findAll('.docs-markdown-indicator__marker.is-heading')).toHaveLength(1);

		dispatchPointer(viewport, 'pointerdown', { clientY: 272, pointerId: 7 });
		expect(setPointerCapture).toHaveBeenCalledWith(7);
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'auto', top: 300 });
		await flushPromises();
		expect(wrapper.find('.docs-markdown-indicator__preview').exists()).toBe(false);
		dispatchPointer(viewport, 'pointermove', { clientY: 404 });
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'auto', top: 600 });
		expect(wrapper.find('.docs-markdown-indicator__preview').exists()).toBe(false);
		dispatchPointer(viewport, 'pointerup', { pointerId: 7 });
		expect(releasePointerCapture).toHaveBeenCalledWith(7);
		await flushPromises();
		expect(wrapper.find('.docs-markdown-indicator__preview').exists()).toBe(true);
		dispatchPointer(viewport, 'pointerleave');
		await flushPromises();
		expect(wrapper.find('.docs-markdown-indicator__preview').exists()).toBe(false);

		await wrapper.setProps({ indicator: { draggable: false, preview: false } });
		scrollTo.mockClear();
		dispatchPointer(viewport, 'pointerdown', { clientY: 140 });
		expect(scrollTo).toHaveBeenCalledTimes(1);
		scrollTo.mockClear();
		dispatchPointer(viewport, 'pointermove', { clientY: 404 });
		expect(scrollTo).not.toHaveBeenCalled();
		expect(wrapper.find('.docs-markdown-indicator__preview').exists()).toBe(false);

		dispatchPointer(viewport, 'pointerdown', { button: 2, clientY: 272 });
		host.dispatchEvent(new Event('scroll'));
		wrapper.unmount();
		expect(frames.cancel).toHaveBeenCalled();
	});

	it('passes Vue, JavaScript and unnamed fences to shared code previews', async () => {
		const source = [
			'```vue',
			'<template />',
			'```',
			'',
			'```js',
			'const value = 1',
			'```',
			'',
			'```',
			'plain',
			'```'
		].join('\n');
		const wrapper = mount(Markdown, { props: { modelValue: source } });
		await vi.waitFor(() => expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(3));

		expect(wrapper.findAll('.docs-code-preview__language').map(item => item.text())).toEqual(['vue', 'js']);
		expect(wrapper.findAll('.docs-code-preview code')[0].html()).toContain('hljs-tag');
		expect(wrapper.findAll('.docs-code-preview code')[1].html()).toContain('hljs-keyword');
		expect(wrapper.findAll('.docs-code-preview code')[2].text()).toBe('plain');
		expect(document.querySelectorAll('#docs-code-preview-style')).toHaveLength(1);
	});

	it('mounts every code block from one shared app only after it nears the viewport', async () => {
		const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
		vi.stubGlobal('IntersectionObserver', class {
			constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
				observers.push(callback);
			}

			observe() {}

			disconnect() {}
		});
		const wrapper = mount(Markdown, {
			props: { modelValue: '```js\nconst a = 1\n```\n\n```ts\nconst b = 2\n```' }
		});
		await vi.waitFor(() => expect(observers).toHaveLength(2));
		// 挂载前已是高亮后的静态结构。
		expect(wrapper.findAll('.docs-code-preview__scroller.is-static code .hljs-keyword')).toHaveLength(2);
		expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(0);

		observers[1]([{ isIntersecting: true }]);
		await flushPromises();
		expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(1);
		expect(wrapper.findAll('.docs-code-preview__scroller.is-static')).toHaveLength(1);
		observers[0]([{ isIntersecting: true }]);
		await flushPromises();
		expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(2);
		expect(wrapper.findAll('.docs-code-preview code').map(code => code.text())).toEqual(['const a = 1', 'const b = 2']);
		wrapper.unmount();
		expect(codePreviewUnmounted).toHaveBeenCalledTimes(2);
	});

	it('mounts tabs, playgrounds and code blocks of one page together and cleans them up together', async () => {
		const source = [
			':::tabs',
			'````markdown Linux',
			'Linux steps.',
			'````',
			'````markdown Android',
			'Android steps.',
			'````',
			':::',
			'',
			':::playground',
			'```vue',
			'<template>one</template>',
			'```',
			':::',
			'',
			':::playground',
			'```vue',
			'<template>two</template>',
			'```',
			':::',
			'',
			'```js',
			'const value = 1',
			'```'
		].join('\n');
		const wrapper = mount(Markdown, { props: { modelValue: source } });
		await vi.waitFor(() => expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(1));
		expect(wrapper.findAll('.docs-markdown-tabs__tab').map(tab => tab.text())).toEqual(['Linux', 'Android']);
		expect(wrapper.findAll('.playground')).toHaveLength(2);

		await wrapper.findAll('.docs-markdown-tabs__tab')[1].trigger('click');
		expect(wrapper.find('[data-tab="android"]').attributes('hidden')).toBeUndefined();

		wrapper.unmount();
		expect(playgroundUnmounted).toHaveBeenCalledTimes(2);
		expect(codePreviewUnmounted).toHaveBeenCalledTimes(1);
	});

	it('cleans up mounted previews when source changes and the wrapper unmounts', async () => {
		const source = (language: string, value: number) => [
			':::playground',
			'```vue',
			`<template>${value}</template>`,
			'```',
			':::',
			'',
			`\`\`\`${language}`,
			`const value = ${value}`,
			'```'
		].join('\n');
		const wrapper = mount(Markdown, { props: { modelValue: source('js', 1) } });
		await vi.waitFor(() => expect(wrapper.findAll('.docs-code-preview__copy')).toHaveLength(1));
		expect(wrapper.findAll('.docs-code-preview')).toHaveLength(1);
		expect(wrapper.findAll('.playground')).toHaveLength(1);
		const previewElement = wrapper.find('.docs-code-preview').element;

		await wrapper.setProps({ value: 'unrelated' });
		await flushPromises();
		expect(wrapper.find('.docs-code-preview').element).toBe(previewElement);
		expect(codePreviewUnmounted).not.toHaveBeenCalled();
		expect(playgroundUnmounted).not.toHaveBeenCalled();

		await wrapper.setProps({ modelValue: source('ts', 2) });
		await vi.waitFor(() => expect(wrapper.find('.docs-code-preview__language').text()).toBe('ts'));
		expect(wrapper.findAll('.docs-code-preview')).toHaveLength(1);
		expect(wrapper.findAll('.playground')).toHaveLength(1);
		expect(wrapper.find('.docs-code-preview__language').text()).toBe('ts');
		expect(codePreviewUnmounted).toHaveBeenCalledTimes(1);
		expect(playgroundUnmounted).toHaveBeenCalledTimes(1);

		wrapper.unmount();
		expect(codePreviewUnmounted).toHaveBeenCalledTimes(2);
		expect(playgroundUnmounted).toHaveBeenCalledTimes(2);
	});

	it('mounts multi-file props through the directive', async () => {
		const source = runtimeWithConfig(
			'{ entry: \'App.vue\', views: [\'files\', \'runtime\'] }',
			[
				'```vue App.vue',
				'<template>app</template>',
				'```',
				'```ts util.ts',
				'export const value = 1',
				'```'
			].join('\n')
		);
		mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(document.querySelector('.playground')).not.toBeNull());

		const text = document.querySelector('.playground')?.textContent || '';
		expect(text).toContain('-App.vue-');
		expect(text).toContain('"App.vue":"<template>app</template>\\n"');
		expect(text).toContain('"util.ts":"export const value = 1\\n"');
		expect(text).toContain('["files","runtime"]');
	});

	it.each([
		[['runtime'], '["runtime"]'],
		[['files'], '["files"]'],
		[['files', 'runtime'], '["files","runtime"]'],
		[['runtime', 'files'], '["runtime","files"]']
	])('passes playground views %j to Playground', async (views, expected) => {
		const source = runtimeWithConfig(
			`{ views: ${JSON.stringify(views)} }`,
			'```vue\n<template />\n```'
		);
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(wrapper.find('.playground').exists()).toBe(true));
		expect(wrapper.find('.playground').text()).toContain(expected);
	});

	it('passes playground viewport props to Playground', async () => {
		const source = runtimeWithConfig(
			`{
				viewport: [375, 667],
				viewportOptions: ['auto', 375, [375, 667], 768],
			}`,
			'```vue\n<template />\n```'
		);
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(wrapper.find('.playground').exists()).toBe(true));

		const text = wrapper.find('.playground').text();
		expect(text).toContain('[375,667]');
		expect(text).toContain('["auto",375,[375,667],768]');
	});

	it('passes playground preview inset to Playground', async () => {
		const source = runtimeWithConfig(
			'{ previewInset: [8, 16] }',
			'```vue\n<template />\n```'
		);
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(wrapper.find('.playground').exists()).toBe(true));

		expect(wrapper.find('.playground').text()).toContain('[8,16]');
	});

	it('applies playground prop defaults and lets block config override them', async () => {
		const defaults = mount(Markdown, {
			props: {
				modelValue: ':::playground\n```vue\n<template />\n```\n:::',
				playground: { previewInset: 16 }
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(defaults.find('.playground').exists()).toBe(true));
		expect(defaults.find('.playground').text()).toContain('16');
		defaults.unmount();

		const overridden = mount(Markdown, {
			props: {
				modelValue: runtimeWithConfig('{ previewInset: [8, 16] }', '```vue\n<template />\n```'),
				playground: { previewInset: 16, expandable: true }
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(overridden.find('.playground').exists()).toBe(true));
		const text = overridden.find('.playground').text();
		expect(text).toContain('[8,16]');
		expect(text).toContain('true');
		overridden.unmount();
	});

	it('applies site views to every block and leaves the mobile split to Playground', async () => {
		const source = [
			runtimeWithConfig('{ title: "desktop" }', '```vue\n<template />\n```'),
			runtimeWithConfig('{ title: "mobile", mobile: true }', '```vue\n<template />\n```')
		].join('\n\n');
		const wrapper = mount(Markdown, {
			props: { modelValue: source, playground: { views: ['runtime', 'files'] } },
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.findAll('.playground')).toHaveLength(2));
		const [desktop, mobile] = wrapper.findAll('.playground').map(item => item.text());
		expect(desktop).toContain('["runtime","files"]');
		expect(desktop).toContain('desktop');
		// Playground 在 mobile 下忽略 views（见 playground 的分栏测试），这里只确认站点值照常传入。
		expect(mobile).toContain('["runtime","files"]');
		expect(mobile).toMatch(/mobile-+true/);
		wrapper.unmount();
	});

	it('merges site mobileDefaults into mobile blocks only', async () => {
		const source = [
			runtimeWithConfig('{ title: "desktop" }', '```vue\n<template />\n```'),
			runtimeWithConfig(
				'{ title: "mobile", mobile: true, previewVariables: [{ name: "--gap", values: ["8px"] }] }',
				'```vue\n<template />\n```'
			)
		].join('\n\n');
		const wrapper = mount(Markdown, {
			props: {
				modelValue: source,
				playground: {
					mobileDefaults: {
						previewInset: [12, 0],
						previewVariables: [{ name: '--rem', values: ['auto', '0.5px'] }]
					}
				}
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.findAll('.playground')).toHaveLength(2));
		const [desktop, mobile] = wrapper.findAll('.playground').map(item => item.text());
		expect(desktop).not.toContain('[12,0]');
		expect(desktop).not.toContain('--rem');
		expect(mobile).toContain('[12,0]');
		expect(mobile).toContain('[{"name":"--rem","values":["auto","0.5px"]},{"name":"--gap","values":["8px"]}]');
		wrapper.unmount();
	});

	it('records config warnings and source lines without blocking the playground', () => {
		const html = MarkdownRenderer.render([
			'# Title',
			'',
			runtimeWithConfig('{ mobile: true, expandable: true, previewInsets: 4 }', '```vue\n<template />\n```'),
			'',
			runtimeWithConfig('{ broken: ', '```vue\n<template />\n```'),
			'',
			runtimeWithConfig('{ views: "x", foo: 1 }', '```vue\n<template />\n```')
		].join('\n'));
		const template = document.createElement('template');
		template.innerHTML = html;
		const [first, second] = [...template.content.querySelectorAll<HTMLElement>('[data-playground]')];
		expect(first.dataset.sourceLine).toBe('3');
		expect(JSON.parse(first.dataset.warnings!)).toEqual([
			'未知配置 previewInsets，是否想写 previewInset？',
			'mobile 下 expandable 不生效，分栏高度固定'
		]);
		expect(second.dataset.sourceLine).toBe('14');
		expect(JSON.parse(second.dataset.warnings!)[0]).toMatch(/^config 不是合法的 JSON5，已忽略：/);
		const error = template.content.querySelector<HTMLElement>('.docs-playground-error')!;
		// 错误路径保持原有格式，只补充行号；错误优先，不再附带警告。
		expect(error.textContent).toBe('PLAYGROUND: views 必须是非空数组');
		expect(error.dataset.sourceLine).toBe('25');
	});

	it('keeps source lines for playgrounds inside tabs', () => {
		const html = MarkdownRenderer.render([
			'::::tabs',
			'````markdown Demo',
			'intro',
			'',
			':::playground',
			'```vue',
			'<template />',
			'```',
			':::',
			'````',
			'::::'
		].join('\n'));
		expect(html).toContain('data-source-line="5"');
	});

	it('logs playground warnings and shows them only when asked', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const source = runtimeWithConfig('{ title: "demo", foo: 1 }', '```vue\n<template />\n```');
		const hidden = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(hidden.find('.playground').exists()).toBe(true));
		expect(hidden.find('.docs-playground-warning').exists()).toBe(false);
		expect(warn).toHaveBeenCalledWith('PLAYGROUND: 未知配置 foo，该键会被忽略', { title: 'demo', line: 1 });
		hidden.unmount();

		const shown = mount(Markdown, {
			props: { modelValue: source, showPlaygroundWarnings: true, playground: { previewInsetz: 1 } as never },
			attachTo: document.body
		});
		await vi.waitFor(() => expect(shown.find('.playground').exists()).toBe(true));
		expect(shown.get('.docs-playground-warning').text()).toBe('PLAYGROUND: 未知配置 foo，该键会被忽略');
		expect(warn).toHaveBeenCalledWith('PLAYGROUND: components.playground: 未知配置 previewInsetz，是否想写 previewInset？');
		shown.unmount();
		warn.mockRestore();
	});

	it('registers playgrounds for doc check instead of mounting them', async () => {
		window.__DOCS_CHECK__ = {};
		const source = [
			runtimeWithConfig('{ title: "first", foo: 1 }', '```vue\n<template />\n```'),
			'',
			runtimeWithConfig('{ title: "second", local: false, views: ["files"] }', '```vue\n<template />\n```'),
			'',
			runtimeWithConfig('{ views: "x" }', '```vue\n<template />\n```')
		].join('\n');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		try {
			await vi.waitFor(() => expect(window.__DOCS_CHECK__?.renders).toBe(1));
			expect(wrapper.find('.playground').exists()).toBe(false);
			expect(window.__DOCS_CHECK__!.playgrounds!()).toEqual([
				{ index: 0, title: 'first', line: 1, local: true, warnings: ['未知配置 foo，该键会被忽略'] },
				{ index: 1, title: 'second', line: 12, local: false, warnings: [] },
				{ index: 2, title: '', line: 23, local: true, warnings: [], error: 'PLAYGROUND: views 必须是非空数组' }
			]);
			const result = await window.__DOCS_CHECK__!.mount!(1, { timeout: 30, settle: 0 });
			expect(result).toEqual({
				status: 'timeout',
				local: false,
				errors: [{ kind: 'timeout', message: '预览在 30ms 内没有完成挂载' }]
			});
			// 挂载时强制运行时视图，结束后卸载。
			expect(playgroundUnmounted).toHaveBeenCalled();
			expect(await window.__DOCS_CHECK__!.mount!(2)).toMatchObject({
				status: 'error',
				errors: [{ kind: 'config', message: 'PLAYGROUND: views 必须是非空数组' }]
			});
			await expect(window.__DOCS_CHECK__!.mount!(9)).rejects.toThrow(RangeError);
		} finally {
			wrapper.unmount();
			warn.mockRestore();
			delete window.__DOCS_CHECK__;
		}
	});

	it('scrolls a checked playground into the nearest scroller before waiting', async () => {
		const { scrollCheckedPlaygroundIntoView } = await import('../src/check');
		const scroller = document.createElement('div');
		scroller.className = 'vc-scroller';
		scroller.scrollTop = 40;
		const item = document.createElement('div');
		scroller.append(item);
		document.body.append(scroller);
		vi.spyOn(item, 'getBoundingClientRect').mockReturnValue({ top: 180 } as DOMRect);
		vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 20 } as DOMRect);
		scrollCheckedPlaygroundIntoView(item);
		expect(scroller.scrollTop).toBe(200);
		const lone = document.createElement('div');
		const scrollIntoView = vi.fn();
		lone.scrollIntoView = scrollIntoView;
		scrollCheckedPlaygroundIntoView(lone);
		expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
		scroller.remove();
	});

	it('reports a mounted preview as ready and collects its errors by kind', async () => {
		const { waitForCheckedPreview } = await import('../src/check');
		const item = document.createElement('div');
		item.innerHTML = '<div class="docs-playground-local__mount"><p>ok</p></div>';
		expect(await waitForCheckedPreview(item, true, { settle: 0 })).toEqual({ status: 'ok', local: true, errors: [] });
		item.innerHTML = '<pre class="docs-playground__runtime-error" data-error-kind="compile">bad template</pre>';
		expect(await waitForCheckedPreview(item, true, { settle: 0 })).toEqual({
			status: 'error',
			local: true,
			errors: [{ kind: 'compile', message: 'bad template' }]
		});
	});

	it('passes playground expandable to Playground', async () => {
		const enabled = mount(Markdown, {
			props: {
				modelValue: runtimeWithConfig('{ expandable: true }', '```vue\n<template />\n```')
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(enabled.find('.playground').exists()).toBe(true));
		expect(enabled.find('.playground').text()).toContain('true');
		enabled.unmount();

		const fixed = mount(Markdown, {
			props: {
				modelValue: runtimeWithConfig('{ expandable: 600 }', '```vue\n<template />\n```')
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(fixed.find('.playground').exists()).toBe(true));
		expect(fixed.find('.playground').text()).toContain('600');
		fixed.unmount();
	});

	it('ignores inline playground props on the opening line', () => {
		const html = MarkdownRenderer.render([
			':::playground { "views": ["files"], "entry": "missing.js" }',
			'```vue',
			'<template />',
			'```',
			':::'
		].join('\n'));

		expect(html).toContain('data-playground');
		expect(html).toContain('data-props="{}"');
		expect(html).not.toContain('files');
	});

	it('ignores plain HTML comments without a json5 config', () => {
		const html = MarkdownRenderer.render([
			':::playground',
			'<!-- note only -->',
			'```vue',
			'<template />',
			'```',
			':::'
		].join('\n'));

		expect(html).toContain('data-playground');
		expect(html).toContain('data-props="{}"');
	});

	it('reports invalid multi-file declarations', () => {
		const missingName = MarkdownRenderer.render(':::playground\n```vue App.vue\n<template />\n```\n```ts\ncode\n```\n:::');
		const duplicateName = MarkdownRenderer.render(':::playground\n```vue App.vue\na\n```\n```vue App.vue\nb\n```\n:::');
		const missingEntry = MarkdownRenderer.render(runtimeWithConfig(
			'{ entry: \'main.js\' }',
			'```vue App.vue\na\n```'
		));

		expect(missingName).toContain('每个代码块都必须声明文件名');
		expect(duplicateName).toContain('文件名 App.vue 重复');
		expect(missingEntry).toContain('入口文件 main.js 不存在');
	});

	it('reports invalid playground views', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);

		expect(render('{ views: [] }')).toContain('views 必须是非空数组');
		expect(render('{ views: \'runtime\' }')).toContain('views 必须是非空数组');
		expect(render('{ views: [\'unknown\'] }')).toContain('views 不支持 unknown');
		expect(render('{ views: [\'runtime\', \'runtime\'] }')).toContain('views 不能重复声明 runtime');
		expect(render('{ view: \'files\' }')).toContain('不支持 view 参数');
	});

	it('reports invalid playground viewport declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);

		expect(render('{ viewport: \'mobile\' }')).toContain('viewport 必须是 auto、正数宽度或 [宽,高]');
		expect(render('{ viewport: 0 }')).toContain('viewport 必须是 auto、正数宽度或 [宽,高]');
		expect(render('{ viewport: [375] }')).toContain('viewport 必须是 auto、正数宽度或 [宽,高]');
		expect(render('{ viewportOptions: \'auto\' }')).toContain('viewportOptions 必须是数组');
		expect(render('{ viewportOptions: [\'auto\', 0] }'))
			.toContain('viewportOptions[1] 必须是 auto、正数宽度或 [宽,高]');
		expect(render('{ viewportOptions: [\'auto\', \'auto\'] }'))
			.toContain('viewportOptions 不能重复声明 auto');
		expect(render('{ viewportOptions: [] }')).toContain('data-playground');
	});

	it('reports invalid playground preview inset declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'previewInset 必须是非负数或 [垂直,水平] 非负数数组';

		expect(render('{ previewInset: -1 }')).toContain(error);
		expect(render('{ previewInset: Infinity }')).toContain(error);
		expect(render('{ previewInset: [8] }')).toContain(error);
		expect(render('{ previewInset: [8, -1] }')).toContain(error);
		expect(render('{ previewInset: [8, "16"] }')).toContain(error);
	});

	it('reports invalid playground expandable declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'expandable 必须是 true 或正数';

		expect(render('{ expandable: false }')).toContain(error);
		expect(render('{ expandable: 0 }')).toContain(error);
		expect(render('{ expandable: -1 }')).toContain(error);
		expect(render('{ expandable: \'auto\' }')).toContain(error);
		expect(render('{ expandable: true }')).toContain('data-playground');
		expect(render('{ expandable: 600 }')).toContain('data-playground');
	});

	it('reports invalid playground previewScroller declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'previewScroller 必须是布尔值';

		expect(render('{ previewScroller: 1 }')).toContain(error);
		expect(render('{ previewScroller: \'true\' }')).toContain(error);
		expect(render('{ previewScroller: true }')).toContain('data-playground');
		expect(render('{ previewScroller: false }')).toContain('data-playground');
	});

	it('reports invalid playground mobile and previewVariables declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);

		expect(render('{ mobile: false }')).toContain('mobile 必须是 true 或正数');
		expect(render('{ mobile: 0 }')).toContain('mobile 必须是 true 或正数');
		expect(render('{ mobile: true }')).toContain('data-playground');
		expect(render('{ mobile: 520 }')).toContain('data-playground');
		expect(render('{ previewVariables: {} }')).toContain('previewVariables 必须是数组');
		expect(render('{ previewVariables: [{ name: \'rem\', values: [\'0.5px\'] }] }'))
			.toContain('previewVariables[0].name 必须以 -- 开头');
		expect(render('{ previewVariables: [{ name: \'--rem\', values: [] }] }'))
			.toContain('previewVariables[0].values 必须是非空字符串数组');
		expect(render('{ previewVariables: [{ name: \'--rem\', values: [\'0.5px\'], default: \'1px\' }] }'))
			.toContain('previewVariables[0].default 必须是 values 中的值');
		expect(render('{ previewVariables: [{ name: \'--rem\', values: [\'auto\', \'0.5px\'], label: \'rem\' }] }'))
			.toContain('data-playground');
		expect(render('{ previewVariables: [{ name: "--rem", values: ["auto", { label: "375", value: "0.5px" }], default: "0.5px" }] }'))
			.toContain('data-playground');
		expect(render('{ previewVariables: [{ name: "--rem", values: [{ label: "375" }] }] }'))
			.toContain('previewVariables[0].values[0].value 必须是非空字符串');
		expect(render('{ previewVariables: [{ name: "--rem", values: [{ label: 1, value: "1px" }] }] }'))
			.toContain('previewVariables[0].values[0].label 必须是字符串');
		expect(render('{ previewVariables: [{ name: "--rem", values: ["1px", { label: "x", value: "1px" }] }] }'))
			.toContain('previewVariables[0].values 不能重复声明 1px');
		expect(render('{ previewVariables: [{ name: "--rem", values: [{ label: "375", value: "0.5px" }], default: "375" }] }'))
			.toContain('previewVariables[0].default 必须是 values 中的值');
	});

	it('validates previewVariableLinks', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		expect(render('{ previewVariableLinks: false }')).toContain('data-playground');
		expect(render('{ previewVariableLinks: [{ source: "--rem", target: "--lib-rem", auto: "1px" }] }'))
			.toContain('data-playground');
		expect(render('{ previewVariableLinks: true }')).toContain('previewVariableLinks 必须是数组或 false');
		expect(render('{ previewVariableLinks: [1] }')).toContain('previewVariableLinks[0] 必须是对象');
		expect(render('{ previewVariableLinks: [{ source: "rem", target: "--a" }] }'))
			.toContain('previewVariableLinks[0].source 必须以 -- 开头');
		expect(render('{ previewVariableLinks: [{ source: "--a", target: "b" }] }'))
			.toContain('previewVariableLinks[0].target 必须以 -- 开头');
		expect(render('{ previewVariableLinks: [{ source: "--a", target: "--a" }] }'))
			.toContain('previewVariableLinks[0].source 与 target 不能相同');
		expect(render('{ previewVariableLinks: [{ source: "--a", target: "--b", auto: "" }] }'))
			.toContain('previewVariableLinks[0].auto 必须是非空字符串');
	});

	it('passes playground mobile config to Playground', async () => {
		const source = runtimeWithConfig(
			'{ mobile: 520, previewVariables: [{ name: \'--rem\', values: [\'auto\', \'0.5px\'] }] }',
			'```vue\n<template />\n```'
		);
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(wrapper.find('.playground').exists()).toBe(true));
		const text = wrapper.find('.playground').text();
		expect(text).toContain('520');
		expect(text).toContain('--rem');
		wrapper.unmount();
	});

	it('reports invalid playground local declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'local 必须是布尔值';

		expect(render('{ local: 1 }')).toContain(error);
		expect(render('{ local: \'true\' }')).toContain(error);
		expect(render('{ local: true }')).toContain('data-playground');
		expect(render('{ local: false }')).toContain('data-playground');
	});

	it('passes playground title to Playground', async () => {
		const source = runtimeWithConfig(
			'{ title: \'Demo Title\', id: \'demo-anchor\' }',
			'```vue\n<template />\n```'
		);
		const wrapper = mount(Markdown, { props: { modelValue: source }, attachTo: document.body });
		await vi.waitFor(() => expect(wrapper.find('.playground').exists()).toBe(true));
		expect(wrapper.find('.playground').text()).toContain('Demo Title');
		expect(wrapper.find('.playground').text()).toContain('demo-anchor');
	});

	it('reports invalid playground title declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'title 必须是字符串';

		expect(render('{ title: 1 }')).toContain(error);
		expect(render('{ title: true }')).toContain(error);
		expect(render('{ title: [] }')).toContain(error);
		expect(render('{ title: \'\' }')).toContain('data-playground');
		expect(render('{ title: \'ok\' }')).toContain('data-playground');
	});

	it('reports invalid playground title id declarations', () => {
		const render = (config: string) => MarkdownRenderer.render(
			runtimeWithConfig(config, '```vue\n<template />\n```')
		);
		const error = 'id 必须是字符串';

		expect(render('{ id: 1 }')).toContain(error);
		expect(render('{ id: true }')).toContain(error);
		expect(render('{ id: [] }')).toContain(error);
		expect(render('{ id: \'\' }')).toContain('data-playground');
		expect(render('{ id: \'ok\' }')).toContain('data-playground');
	});

	it('supports empty input, malformed config and multiple markdown instances', async () => {
		const malformed = mount(Markdown, {
			props: {
				value: runtimeWithConfig('{ views: [', '```vue\ndemo\n```')
			},
			attachTo: document.body
		});
		mount(Markdown, {
			props: { value: ':::playground\n```vue\nsecond\n```\n:::' },
			attachTo: document.body
		});
		await vi.waitFor(() => expect(document.querySelectorAll('.playground')).toHaveLength(2));
		expect(document.querySelectorAll('.playground')).toHaveLength(2);
		expect(document.body.innerHTML).toContain('data-props="{}"');

		await malformed.setProps({ value: '' });
		expect(malformed.find('.docs-markdown-reset').text()).toBe('');
	});

	it('keeps an explicitly empty modelValue ahead of the value fallback', async () => {
		const wrapper = mount(Markdown, {
			props: { modelValue: '', value: '# Fallback' }
		});
		expect(wrapper.find('h1').exists()).toBe(false);

		await wrapper.setProps({ modelValue: undefined });
		await vi.waitFor(() => expect(wrapper.find('h1').text()).toContain('Fallback'));
	});
});
