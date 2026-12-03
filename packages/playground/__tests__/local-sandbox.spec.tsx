// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { nextTick, ref, type Ref } from 'vue';
import { mount } from '@vue/test-utils';
import LocalSandbox from '../src/core/runtime/local/local-sandbox.vue';
import PopupPreview from '../src/core/runtime/alone/wrapper.vue';
import { createLocalPlayground } from '../src/core/runtime/local/playground';
import { preloadLocalPlayground } from './preload-local';
import type { PlaygroundOverlayContext } from '../src/types';
import { clearRemoteLoaderPool, clearRemoteModuleCache } from '../src/core/runtime/local/remote';
import { createBuiltinImports } from '../src/cdn';
import {
	applyPlaygroundImportMapOverride,
	applyPlaygroundStyleOverride,
	clearPlaygroundMaps,
	setPlaygroundSiteModules,
	setPlaygroundSiteStyles
} from '../src/import-map';

const require = createRequire(import.meta.url);
const previewVueSource = readFileSync(require.resolve('vue/dist/vue.runtime.esm-browser.prod.js'), 'utf8');

describe('LocalSandbox', () => {
	beforeAll(async () => {
		await preloadLocalPlayground();
	}, 20_000);
	afterEach(() => clearPlaygroundMaps());
	beforeEach(() => {
		clearRemoteModuleCache();
		clearRemoteLoaderPool();
	});

	it('runs the injected handler without requesting preview height', async () => {
		const service = createLocalPlayground({
			isRef: (value: unknown): value is Ref => (
				!!value && typeof value === 'object' && 'value' in value
			)
		});
		await expect(service.enable()).resolves.toBe(true);
		service.disable();
		service.dispose();
		expect(service.run()()).toBeUndefined();
		await expect(Promise.resolve(service.run(1, () => 'ok')())).resolves.toBe('ok');
		const visible = ref(false);
		await service.run(560, { visible })();
		expect(visible.value).toBe(true);
	});
	it('renders files in the current document and injects docs:playground', async () => {
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template><p class="local-result">{{ label }}</p></template>
<script setup>
import { inject, version } from 'vue'
const playground = inject('docs:playground')
const label = playground && version ? 'ready' : 'missing'
</script>
<style>
.local-result { color: #123456; }
</style>`
				},
				entry: 'App.vue',
				options: {}
			},
			attachTo: document.body
		});

		await vi.waitFor(() => {
			expect(wrapper.get('.local-result').text()).toBe('ready');
		}, { timeout: 10_000 });
		expect(wrapper.find('iframe').exists()).toBe(true);
		expect(document.querySelector('style[data-playground-id]')).toBeTruthy();
		wrapper.unmount();
		await nextTick();
		expect(document.querySelector('.local-result')).toBeNull();
	}, 15_000);

	it('gives mobile previews an overlay node, runs the site adapter, and cleans up', async () => {
		const cleanup = vi.fn();
		const setup = vi.fn<(context: PlaygroundOverlayContext) => () => void>(() => cleanup);
		const files = (label: string) => ({
			'App.vue': `<template><p class="overlay-result">{{ label }}</p></template>
<script setup>
import { inject } from 'vue'
const playground = inject('docs:playground')
const label = playground.overlay?.classList.contains('docs-playground-local__overlay') ? '${label}' : 'missing'
</script>`
		});
		const wrapper = mount(LocalSandbox, {
			props: {
				files: files('first'),
				entry: 'App.vue',
				options: {},
				mobile: true,
				rootStyle: { '--rem': '0.5px' },
				overlay: { setup }
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('.overlay-result').text()).toBe('first'), { timeout: 10_000 });
		const overlay = wrapper.get('.docs-playground-local__overlay');
		expect(wrapper.classes()).toContain('docs-playground-local--contained');
		expect(overlay.attributes('style')).toContain('--rem: 0.5px');
		expect(overlay.attributes('data-playground-scope'))
			.toBe(wrapper.get('.docs-playground-local__mount').attributes('data-playground-scope'));
		expect(setup).toHaveBeenCalledTimes(1);
		const [context] = setup.mock.calls[0];
		expect(context.element).toBe(overlay.element);
		expect(context.modules.vue).toBeTruthy();

		overlay.element.appendChild(document.createElement('div'));
		await wrapper.setProps({ files: files('second') });
		await vi.waitFor(() => expect(wrapper.get('.overlay-result').text()).toBe('second'), { timeout: 10_000 });
		expect(cleanup).toHaveBeenCalledTimes(1);
		expect(setup).toHaveBeenCalledTimes(2);
		expect(overlay.element.children).toHaveLength(0);

		wrapper.unmount();
		expect(cleanup).toHaveBeenCalledTimes(2);
	}, 25_000);

	it('rebuilds the overlay when the layout changes and caps reported errors', async () => {
		const setup = vi.fn();
		const files = { 'App.vue': '<template><p class="layout-switch">ok</p></template>' };
		// 先换掉 console.error，错误总线安装时会把它当作原函数保留。
		const original = console.error;
		console.error = vi.fn();
		const wrapper = mount(LocalSandbox, {
			props: { files, entry: 'App.vue', options: {}, mobile: true, overlay: { setup }, rootStyle: { '--a': '1' } },
			attachTo: document.body
		});
		try {
			await vi.waitFor(() => expect(wrapper.get('.layout-switch').text()).toBe('ok'), { timeout: 10_000 });
			await wrapper.setProps({ rootStyle: { '--a': '2' } });
			expect(wrapper.get('.docs-playground-local__overlay').attributes('style')).toContain('--a: 2');

			wrapper.get('.docs-playground-local').element.dispatchEvent(new Event('pointerdown'));
			for (let index = 0; index < 7; index += 1) console.error(`e${index}`);
			console.error('e6');
			await nextTick();
			const errors = wrapper.emitted('error') as Array<[{ runtime: string }]>;
			expect(errors.at(-1)?.[0].runtime.split('\n')).toEqual([
				'console.error: e2',
				'console.error: e3',
				'console.error: e4',
				'console.error: e5',
				'console.error: e6'
			]);

			await wrapper.setProps({ mobile: false });
			await vi.waitFor(() => expect(wrapper.find('.docs-playground-local__overlay').exists()).toBe(false));
			await vi.waitFor(() => expect(wrapper.find('.layout-switch').exists()).toBe(true), { timeout: 10_000 });
			await wrapper.setProps({ mobile: true });
			await vi.waitFor(() => expect(setup.mock.calls.length).toBeGreaterThanOrEqual(2), { timeout: 10_000 });
		} finally {
			wrapper.unmount();
			console.error = original;
		}
	}, 30_000);

	it('keeps desktop local previews without an overlay', async () => {
		const setup = vi.fn();
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template><p class="desktop-overlay">{{ String(overlay) }}</p></template>
<script setup>
import { inject } from 'vue'
const overlay = inject('docs:playground').overlay
</script>`
				},
				entry: 'App.vue',
				options: {},
				overlay: { setup }
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('.desktop-overlay').text()).toBe('null'), { timeout: 10_000 });
		expect(wrapper.find('.docs-playground-local__overlay').exists()).toBe(false);
		expect(wrapper.classes()).not.toContain('docs-playground-local--contained');
		expect(setup).not.toHaveBeenCalled();
		wrapper.unmount();
	}, 15_000);

	it('reports a failing overlay adapter without blocking the preview', async () => {
		const wrapper = mount(LocalSandbox, {
			props: {
				files: { 'App.vue': '<template><p class="adapter-error">ok</p></template>' },
				entry: 'App.vue',
				options: {},
				mobile: true,
				overlay: { setup: () => { throw new Error('boom'); } }
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('.adapter-error').text()).toBe('ok'), { timeout: 10_000 });
		const errors = wrapper.emitted('error') as Array<[{ runtime: string }]>;
		expect(errors.at(-1)?.[0].runtime).toContain('[Playground] overlay.setup: boom');
		wrapper.unmount();
	}, 15_000);

	it.each(['', ' scoped'])('isolates same-named Vue previews with <style%s> across edits and refreshes', async (scoped) => {
		const source = (color: string) => `<script setup>const label = 'isolated';</script>
<template><p class="scope-result">{{ label }}</p></template>
<style${scoped}>.scope-result { color: ${color}; }</style>`;
		const host = document.createElement('p');
		host.className = 'scope-result';
		document.body.appendChild(host);
		const hostColor = getComputedStyle(host).color;
		const wrappers = [0, 1].map(() => mount(LocalSandbox, {
			props: {
				files: { 'App.vue': source('red') },
				entry: 'App.vue',
				options: {}
			},
			attachTo: document.body
		}));
		const result = (index: number) => wrappers[index].get('.scope-result').element;
		const color = (index: number) => getComputedStyle(result(index)).color;
		const scopeId = (index: number) => result(index).getAttributeNames().find(name => name.startsWith('data-v-'));
		const scopeAttr = (index: number) => (
			wrappers[index].get('.docs-playground-local__mount').element.getAttribute('data-playground-scope')
		);
		try {
			await vi.waitFor(() => wrappers.forEach(wrapper => expect(wrapper.text()).toBe('isolated')));
			if (scoped) {
				expect(scopeId(0)).toBeTruthy();
				expect(scopeId(1)).toBeTruthy();
				expect(scopeId(0)).not.toBe(scopeId(1));
			} else {
				expect(scopeId(0)).toBeUndefined();
				expect(scopeId(1)).toBeUndefined();
				expect(scopeAttr(0)).toBeTruthy();
				expect(scopeAttr(1)).toBeTruthy();
				expect(scopeAttr(0)).not.toBe(scopeAttr(1));
			}
			expect([color(0), color(1)]).toEqual(['rgb(255, 0, 0)', 'rgb(255, 0, 0)']);
			expect(getComputedStyle(host).color).toBe(hostColor);
			await wrappers[1].setProps({ files: { 'App.vue': source('blue') } });
			await vi.waitFor(() => expect(color(1)).toBe('rgb(0, 0, 255)'));
			expect(color(0)).toBe('rgb(255, 0, 0)');
			(wrappers[0].vm as unknown as { refresh: () => void }).refresh();
			await vi.waitFor(() => expect(color(0)).toBe('rgb(255, 0, 0)'));
			expect(color(1)).toBe('rgb(0, 0, 255)');
			expect(getComputedStyle(host).color).toBe(hostColor);
			wrappers.shift()!.unmount();
			expect(getComputedStyle(wrappers[0].get('.scope-result').element).color).toBe('rgb(0, 0, 255)');
		} finally {
			wrappers.forEach(wrapper => wrapper.unmount());
			host.remove();
		}
	});

	it('applies unscoped styles to child markup without styling the host page', async () => {
		const host = document.createElement('div');
		host.className = 'audit-row';
		document.body.appendChild(host);
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template>
						<p class="own">own</p>
						<Child />
					</template>
					<script setup>
					import Child from './Child.vue'
					</script>
					<style>
					.audit-row { display: flex; gap: 10px; }
					</style>
					<style scoped>
					.own { color: rgb(0, 0, 255); }
					</style>`,
					'Child.vue': '<template><div class="audit-row"><span class="own">child</span></div></template>'
				},
				entry: 'App.vue',
				options: {}
			},
			attachTo: document.body
		});
		try {
			await vi.waitFor(() => expect(wrapper.get('.audit-row').text()).toBe('child'));
			const row = wrapper.get('.audit-row').element;
			const rowStyle = getComputedStyle(row);
			expect(rowStyle.display).toBe('flex');
			expect(rowStyle.gap).toBe('10px');
			expect(getComputedStyle(host).display).toBe('block');
			expect(getComputedStyle(wrapper.get('p.own').element).color).toBe('rgb(0, 0, 255)');
			expect(getComputedStyle(wrapper.get('span.own').element).color).not.toBe('rgb(0, 0, 255)');
		} finally {
			wrapper.unmount();
			host.remove();
		}
	});

	it('shares configured styles across previews and refreshes without removing host styles', async () => {
		setPlaygroundSiteStyles({
			'@deot/style/dist/index.normalize-only.css': '/local/normalize.css',
			'@deot/style/dist/index.css': '/local/style.css',
			'custom': '/host.css'
		});
		applyPlaygroundStyleOverride('@deot/style/dist/index.css', '/override.css');
		const hostStyle = document.createElement('link');
		hostStyle.rel = 'stylesheet';
		hostStyle.href = '/host.css';
		document.head.appendChild(hostStyle);
		const wrappers = [0, 1].map(() => mount(LocalSandbox, {
			props: {
				files: { 'App.vue': '<template><p>styled</p></template><style>p{color:red}</style>' },
				entry: 'App.vue',
				options: {}
			},
			attachTo: document.body
		}));
		const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
		try {
			await vi.waitFor(() => wrappers.forEach(wrapper => expect(wrapper.text()).toBe('styled')));
			expect(links().map(link => link.href)).toEqual([
				'/host.css',
				'/local/normalize.css',
				'https://cdn.jsdelivr.net/npm/@deot/vc-components@%5E1.3.0/dist/index.style.css',
				'/override.css'
			].map(url => new URL(url, document.baseURI).href));
			const stylesheet = links().find(link => link.href === new URL('/override.css', document.baseURI).href)!;
			const compiledStyle = document.head.querySelector('style[data-playground-id]')!;
			expect(stylesheet.compareDocumentPosition(compiledStyle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			(wrappers[0].vm as unknown as { refresh: () => void }).refresh();
			await vi.waitFor(() => expect(wrappers[0].text()).toBe('styled'));
			expect(links()).toHaveLength(4);
			expect(links()).toContain(stylesheet);
			await wrappers[0].setProps({ options: { cdnURL: 'https://cdn.example.test/npm' } });
			await vi.waitFor(() => expect(wrappers[0].text()).toBe('styled'));
			expect(links()).toHaveLength(5);
			wrappers.shift()!.unmount();
			expect(stylesheet.isConnected).toBe(true);
			expect(links()).toHaveLength(4);
		} finally {
			wrappers.forEach(wrapper => wrapper.unmount());
			expect(links()).toEqual([hostStyle]);
			hostStyle.remove();
		}
	});

	it('does not expand preview height when docs:playground.run is called', async () => {
		const messages: unknown[] = [];
		const onMessage = (event: MessageEvent) => {
			if (event.data?.action === 'docs:height') messages.push(event.data);
		};
		window.addEventListener('message', onMessage);
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template>
	<button type="button" @click="handleClick">open</button>
	<p v-if="isActive" class="opened">opened</p>
</template>
<script setup>
import { inject, ref } from 'vue'
const playground = inject('docs:playground')
const isActive = ref(false)
const handleClick = playground.run(560, { visible: isActive })
</script>`
				},
				entry: 'App.vue',
				options: {}
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('button').text()).toBe('open'));
		await wrapper.get('button').trigger('click');
		await vi.waitFor(() => expect(wrapper.get('.opened').text()).toBe('opened'));
		expect(messages).toEqual([]);
		window.removeEventListener('message', onMessage);
		wrapper.unmount();
	});

	it.each(['App.vue', 'main.js'])('uses a custom Vue runtime for template refs and %s entry mounting', async (entry) => {
		const vueURL = createBuiltinImports().vue;
		const fetchRequest = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => ({
			ok: true,
			text: async () => url === vueURL
				? previewVueSource
				: `import { defineComponent, h, ref } from 'vue';
export const Scroller = defineComponent({ setup(_, { slots, expose }) {
	const element = ref();
	expose({ tag: () => element.value.tagName });
	return () => h('section', { ref: element }, slots.default?.());
} });`
		} as Response));
		const errors: string[] = [];
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'main.js': `import { createApp } from 'vue';
import App from './App.vue';
createApp(App).provide('entry-label', 'entry').mount('#app');`,
					'App.vue': `<script setup>
import { inject, onMounted, ref } from 'vue';
import { Scroller } from '@deot/vc';
const target = ref();
const label = ref('pending');
const playground = inject('docs:playground');
const entryLabel = inject('entry-label', 'sfc');
onMounted(() => { label.value = playground && target.value ? entryLabel + ':' + target.value.tag() : 'missing'; });
const update = () => { label.value += '!'; };
</script>
<template><Scroller ref="target"><button @click="update">{{ label }}</button></Scroller><DocsLink to="/guide">go</DocsLink></template>`
				},
				entry,
				options: { builtinImportMap: { imports: { vue: vueURL } } },
				previewScroller: true,
				onError: (payload: { compile: string; runtime: string }) => {
					errors.push(...[payload.compile, payload.runtime].filter(Boolean));
				}
			},
			attachTo: document.body
		});
		try {
			const label = entry === 'main.js' ? 'entry:SECTION' : 'sfc:SECTION';
			await vi.waitFor(() => {
				expect(errors).toEqual([]);
				expect(wrapper.get('button').text()).toBe(label);
			});
			await wrapper.get('button').trigger('click');
			await vi.waitFor(() => expect(wrapper.get('button').text()).toBe(`${label}!`));
			expect(wrapper.get('a').attributes('href')).toBe('/guide');
			expect(wrapper.findAll('section')).toHaveLength(2);
			expect(fetchRequest).toHaveBeenCalledWith('https://cdn.jsdelivr.net/npm/@deot/vc@%5E1.3.0/dist/index.js');
			(wrapper.vm as unknown as { refresh: () => void }).refresh();
			await vi.waitFor(() => expect(wrapper.get('button').text()).toBe(label));
			expect(errors).toEqual([]);
		} finally {
			wrapper.unmount();
			fetchRequest.mockRestore();
		}
	});

	it('isolates module overrides and reactive state across host and custom Vue previews', async () => {
		const defaults = createBuiltinImports();
		setPlaygroundSiteModules({ 'lodash-es': 'https://site.test/lodash.js' });
		applyPlaygroundImportMapOverride('lodash-es', 'https://management.test/lodash.js');
		const fetchRequest = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => ({
			ok: true,
			text: async () => url === defaults.vue
				? previewVueSource
				: `
				import { ref } from 'vue';
				export const state = ref(0);
				export const label = '${url === defaults['lodash-es'] ? 'instance' : 'management'}';`
		} as Response));
		const errors: string[] = [];
		const wrappers = [
			{ 'vue': defaults.vue, 'lodash-es': defaults['lodash-es'] },
			{ 'lodash-es': defaults['lodash-es'] },
			{}
		].map(imports => mount(LocalSandbox, {
			props: {
				files: { 'App.vue': `<script setup>
import { label, state } from 'lodash-es';
</script><template><button @click="state++">{{ label }}:{{ state }}</button></template>` },
				entry: 'App.vue',
				options: { builtinImportMap: { imports } },
				onError: (payload: { compile: string; runtime: string }) => {
					errors.push(...[payload.compile, payload.runtime].filter(Boolean));
				}
			},
			attachTo: document.body
		}));
		const labels = () => wrappers.map(wrapper => wrapper.get('button').text());
		try {
			await vi.waitFor(() => {
				expect(errors).toEqual([]);
				expect(labels()).toEqual(['instance:0', 'instance:0', 'management:0']);
			});
			await wrappers[0].get('button').trigger('click');
			await wrappers[1].get('button').trigger('click');
			await wrappers[1].get('button').trigger('click');
			await vi.waitFor(() => expect(labels()).toEqual(['instance:1', 'instance:2', 'management:0']));
			(wrappers[0].vm as unknown as { refresh: () => void }).refresh();
			await vi.waitFor(() => expect(labels()).toEqual(['instance:0', 'instance:2', 'management:0']));
			expect(errors).toEqual([]);
			expect(fetchRequest).not.toHaveBeenCalledWith('https://site.test/lodash.js');
		} finally {
			wrappers.forEach(wrapper => wrapper.unmount());
			fetchRequest.mockRestore();
		}
	});

	it('executes shared modules once per page unless a preview is isolated or refreshed', async () => {
		const defaults = createBuiltinImports();
		const fetchRequest = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => ({
			ok: true,
			text: async () => url === defaults.vue
				? previewVueSource
				: `
				import { ref } from 'vue';
				globalThis.__sharedExecutions = (globalThis.__sharedExecutions || 0) + 1;
				export const state = ref(0);`
		} as Response));
		const app = `<script setup>
import { state } from 'lodash-es';
</script><template><button @click="state++">{{ state }}</button></template>`;
		const wrappers = [{}, {}, { isolate: true }].map(options => mount(LocalSandbox, {
			props: { files: { 'App.vue': app }, entry: 'App.vue', options },
			attachTo: document.body
		}));
		const labels = () => wrappers.map(wrapper => wrapper.get('button').text());
		const host = globalThis as { __sharedExecutions?: number };
		try {
			await vi.waitFor(() => expect(labels()).toEqual(['0', '0', '0']));
			expect(host.__sharedExecutions).toBe(2);
			await wrappers[0].get('button').trigger('click');
			await vi.waitFor(() => expect(labels()).toEqual(['1', '1', '0']));
			(wrappers[1].vm as unknown as { refresh: () => void }).refresh();
			await vi.waitFor(() => expect(labels()).toEqual(['1', '0', '0']));
			expect(host.__sharedExecutions).toBe(3);
		} finally {
			wrappers.forEach(wrapper => wrapper.unmount());
			fetchRequest.mockRestore();
			delete host.__sharedExecutions;
		}
	});

	it('reports compile failures and DocsLink navigation', async () => {
		setPlaygroundSiteStyles({ custom: '/compile-error.css' });
		const errors: string[] = [];
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template><DocsLink to="/guide">go</DocsLink></template>`
				},
				entry: 'Nope.vue',
				options: {},
				onError: (payload: { compile: string }) => errors.push(payload.compile)
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(errors.join('\n')).toContain('entry 不在 files'));
		const stylesheet = document.querySelector('link[href$="/compile-error.css"]')!;
		expect(stylesheet).toBeTruthy();
		await wrapper.setProps({
			files: {
				'App.vue': '<template><DocsLink to="/guide">go</DocsLink></template>'
			},
			entry: 'App.vue'
		});
		await vi.waitFor(() => expect(wrapper.text()).toContain('go'));
		const navigated = new Promise<unknown>((resolve) => {
			const onMessage = (event: MessageEvent) => {
				if (event.data?.action !== 'docs:navigate') return;
				window.removeEventListener('message', onMessage);
				resolve(event.data);
			};
			window.addEventListener('message', onMessage);
		});
		await wrapper.get('a').trigger('click');
		await expect(navigated).resolves.toMatchObject({ action: 'docs:navigate', to: '/guide' });
		expect(stylesheet.isConnected).toBe(true);
		wrapper.unmount();
		expect(stylesheet.isConnected).toBe(false);
	});

	it('renders the same files inside the standalone preview', async () => {
		setPlaygroundSiteStyles({ custom: '/popup.css' });
		const navigate = vi.fn();
		const viewport = vi.fn();
		const wrapper = mount(PopupPreview, {
			props: {
				local: true,
				store: null,
				copyValue: '<template />',
				files: {
					'App.vue': '<template><p class="popup-local">popup</p></template>'
				},
				entry: 'App.vue',
				options: {},
				onNavigate: navigate,
				onViewportChange: viewport
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('.popup-local').text()).toBe('popup'));
		expect(document.querySelectorAll('link[href$="/popup.css"]')).toHaveLength(1);
		await wrapper.get('[data-action="refresh"]').trigger('click');
		await vi.waitFor(() => expect(wrapper.get('.popup-local').text()).toBe('popup'));
		const editor = document.createElement('div');
		editor.className = 'docs-playground-editor__wrapper';
		document.body.appendChild(editor);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(wrapper.emitted('portal-fulfilled')).toBeFalsy();
		editor.style.display = 'none';
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(wrapper.emitted('portal-fulfilled')).toBeTruthy();
		window.dispatchEvent(new Event('resize'));
		const iframe = wrapper.get('iframe').element as HTMLIFrameElement;
		window.dispatchEvent(new MessageEvent('message', {
			data: { action: 'docs:navigate', to: '/from-popup' },
			source: iframe.contentWindow
		}));
		expect(navigate).toHaveBeenCalledWith('/from-popup');
		await wrapper.setProps({ viewport: 375 });
		await wrapper.get('[data-action="close-popup"]').trigger('click');
		wrapper.unmount();
		expect(document.querySelector('link[href$="/popup.css"]')).toBeNull();
		editor.remove();
	});

	it('wraps local preview content in a scroller and reports render errors', async () => {
		const fetchRequest = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			ok: true,
			text: async () => `import { h } from 'vue';
				export const Scroller = { setup(_, { slots }) { return () => h('section', slots.default()); } };`
		} as Response);
		const errors: string[] = [];
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<template><button type="button" @click="fail">boom</button></template>
<script setup>
const fail = () => { throw new Error('render-fail') }
</script>`
				},
				entry: 'App.vue',
				options: {},
				previewScroller: true,
				clearConsole: true,
				onError: (payload: { runtime: string }) => {
					if (payload.runtime) errors.push(payload.runtime);
				}
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(wrapper.get('button').text()).toBe('boom'));
		await wrapper.get('button').trigger('click');
		await vi.waitFor(() => expect(errors.join('\n')).toContain('render-fail'));
		wrapper.unmount();
		fetchRequest.mockRestore();
	});

	it('reports a remote module that cannot be loaded', async () => {
		const fetchRequest = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
		const errors: string[] = [];
		const wrapper = mount(LocalSandbox, {
			props: {
				files: {
					'App.vue': `<script setup>
import dayjs from 'dayjs'
</script>
<template><p>{{ !!dayjs }}</p></template>`
				},
				entry: 'App.vue',
				options: {
					builtinImportMap: {
						imports: { dayjs: 'https://example.invalid/dayjs.js' }
					}
				},
				onError: (payload: { compile: string }) => {
					if (payload.compile) errors.push(payload.compile);
				}
			},
			attachTo: document.body
		});
		await vi.waitFor(() => expect(errors.join('\n')).toContain('无法加载模块'));
		wrapper.unmount();
		fetchRequest.mockRestore();
	});
});
