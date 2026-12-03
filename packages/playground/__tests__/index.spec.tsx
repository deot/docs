// @vitest-environment jsdom

import { defineComponent, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useStore } from '@vue/repl';
import { zhCN } from '@deot/docs-locale';
import { DEFAULT_CDN_URL } from '../src/constants';
import {
	createBuiltinImports,
	normalizeCdnURL
} from '../src/cdn';
import {
	createRuntimePreviewOptions,
	PLAYGROUND_RUNTIME_CANVAS_BACKGROUND
} from '../src/core/store';
import {
	applyPlaygroundImportMapOverride,
	applyPlaygroundStyleOverride,
	clearPlaygroundMaps,
	removePlaygroundImportMapOverride,
	removePlaygroundStyleOverride,
	setPlaygroundSiteModules,
	setPlaygroundSiteStyles
} from '../src/import-map';
import Playground from '../src/playground.vue';
import type { PlaygroundPreviewInset } from '../src/types';
import {
	PLAYGROUND_EXPAND_VIEWPORT_GAP,
	resolvePreviewBoxHeight
} from '../src/core/runtime/expand';
import { MIN_RUNTIME_HEIGHT } from '../src/core/runtime/auto-height';
import { PLAYGROUND_POPUP_HEADER_HEIGHT, PLAYGROUND_POPUP_SCREEN_GAP } from '../src/core/runtime/alone/layout';
import type { PlaygroundStoreStub } from './fixtures';
import { preloadLocalPlayground } from './preload-local';

// 组件默认直接渲染。这里的 iframe 用例显式关掉 local，除非测试自己传入。
const mountPlayground = (options?: Parameters<typeof mount>[1]) => mount(Playground, {
	...options,
	props: {
		local: false,
		...(options?.props as Record<string, unknown> | undefined)
	}
});

const { popup, store, setFiles } = vi.hoisted(() => {
	const nextStore: PlaygroundStoreStub = {
		options: {
			files: { value: {} },
			mainFile: { value: '' },
			activeFilename: { value: '' },
			template: { value: {} },
			builtinImportMap: { value: { imports: {} } }
		},
		files: {},
		mainFile: '',
		activeFilename: '',
		errors: [],
		init: vi.fn(),
		setActive: vi.fn(),
		addFile: vi.fn(),
		renameFile: vi.fn(),
		setFiles: vi.fn()
	};
	return { popup: vi.fn(), setFiles: vi.fn(), store: nextStore };
});

vi.mock('../src/editor', () => ({ Editor: { popup } }));
vi.mock('../src/core/repl-modules', () => ({
	bindReplModules: vi.fn(),
	resolveReplImports: vi.fn(async (imports: Record<string, string>) => imports)
}));
vi.mock('@deot/vc', async () => {
	const vue = await import('vue');
	class Portal {
		component: unknown;

		app?: {
			mount: (el: Element) => unknown;
			unmount: () => void;
		};

		container?: HTMLElement;

		leaf?: { destroy: () => void };

		constructor(component: unknown) {
			this.component = component;
		}

		// 与真实 Portal（multiple: false）一致：新弹窗替换旧的，旧 leaf.destroy() 不再影响当前弹窗。
		popup(options: Record<string, unknown> = {}) {
			this.destroy();
			const container = document.createElement('div');
			this.container = container;
			document.body.appendChild(container);
			this.app = vue.createApp({
				render: () => vue.h(this.component as never, {
					...options,
					onPortalFulfilled: () => this.destroy()
				})
			});
			this.app.mount(container);
			const leaf = {
				destroy: () => {
					if (this.leaf === leaf) this.destroy();
				}
			};
			this.leaf = leaf;
			return leaf;
		}

		destroy() {
			this.app?.unmount();
			this.container?.remove();
			this.app = undefined;
			this.container = undefined;
			this.leaf = undefined;
		}
	}
	return {
		Portal,
		Clipboard: vue.defineComponent({
			name: 'Clipboard',
			props: ['value'],
			setup: (_, { slots }) => () => (
				<button class="clipboard">{slots.default?.()}</button>
			)
		}),
		Dropdown: vue.defineComponent({
			name: 'Dropdown',
			props: ['modelValue'],
			emits: ['update:modelValue'],
			setup: (_, { slots }) => () => (
				<div class="dropdown">
					{slots.default?.()}
					<div class="dropdown-content">{slots.content?.()}</div>
				</div>
			)
		}),
		DropdownMenu: vue.defineComponent({
			name: 'DropdownMenu',
			setup: (_, { slots }) => () => (
				<div class="dropdown-menu">{slots.default?.()}</div>
			)
		}),
		DropdownItem: vue.defineComponent({
			name: 'DropdownItem',
			props: ['value', 'selected'],
			emits: ['click'],
			setup: (props, { emit, slots }) => () => (
				<button
					class={{ 'dropdown-item': true, 'is-selected': props.selected }}
					onClick={() => emit('click', props.value)}
				>
					{slots.default?.()}
				</button>
			)
		}),
		Scroller: vue.defineComponent({
			name: 'Scroller',
			props: ['contentClass'],
			setup: (props, { slots }) => () => (
				<div class="scroller">
					<div class={props.contentClass}>{slots.default?.()}</div>
				</div>
			)
		})
	};
});
vi.mock('@vue/repl', () => ({
	File: class {
		compiled = { js: 'export default {};', ssr: '', css: '' };
		constructor(public filename: string, public code = '') {}
	},
	Sandbox: defineComponent({
		name: 'Sandbox',
		props: ['store', 'autoStoreInit', 'clearConsole', 'previewOptions'],
		setup(_props, { expose }) {
			const container = ref<HTMLElement | null>(null);
			expose({ container });
			return () => (
				<div ref={container} class="sandbox">
					<iframe />
				</div>
			);
		}
	}),
	useStore: vi.fn((options) => {
		store.options = options;
		store.files = options.files.value;
		store.mainFile = options.mainFile.value;
		store.activeFilename = options.activeFilename.value;
		store.errors = [];
		store.getImportMap = vi.fn(() => ({ ...options.builtinImportMap.value }));
		store.init = vi.fn();
		store.setActive = vi.fn((filename: string) => (store.activeFilename = filename));
		store.addFile = vi.fn((file: { filename: string; code: string }) => {
			store.files[file.filename] = file;
			store.activeFilename = file.filename;
		});
		store.renameFile = vi.fn((oldFilename: string, newFilename: string) => {
			const file = store.files[oldFilename];
			file.filename = newFilename;
			store.files[newFilename] = file;
			delete store.files[oldFilename];
			if (store.mainFile === oldFilename) store.mainFile = newFilename;
		});
		store.setFiles = setFiles.mockImplementation((files: Record<string, string>, entry: string) => {
			store.files = Object.fromEntries(Object.entries(files).map(([filename, code]) => [
				`src/${filename}`,
				{ filename: `src/${filename}`, code, compiled: { js: 'export default {};', ssr: '', css: '' } }
			]));
			store.mainFile = `src/${entry}`;
		});
		return store;
	})
}));

describe('Playground', () => {
	beforeAll(async () => {
		await preloadLocalPlayground();
	}, 20_000);

	beforeEach(() => {
		popup.mockReset();
		setFiles.mockReset();
		vi.mocked(useStore).mockClear();
		clearPlaygroundMaps();
	});

	it('renders the preview and merges custom imports', () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>hello</template>',
				options: { builtinImportMap: { imports: { vue: '/vue.js', custom: '/custom.js' } } }
			}
		});

		expect(wrapper.classes()).toContain('docs-playground');
		expect(wrapper.find('.clipboard').attributes('aria-label')).toBe('Copy');
		expect(store.options.template.value.welcomeSFC).toContain('hello');
		expect(store.options.builtinImportMap.value.imports.vue).toBe('/vue.js');
		expect(store.options.builtinImportMap.value.imports.custom).toBe('/custom.js');
		expect(store.files['src/App.vue'].code).toContain('hello');
		expect(store.init).toHaveBeenCalledTimes(1);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('autoStoreInit')).toBe(false);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').showRuntimeError)
			.toBe(false);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').showRuntimeWarning)
			.toBe(false);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML)
			.toContain('@deot/style');
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML)
			.toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.css`);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML)
			.not.toContain('cdn.example.com');
		expect(store.options.builtinImportMap.value.imports['@deot/vc'])
			.toBe(`${DEFAULT_CDN_URL}/@deot/vc@%5E1.3.0/dist/index.js`);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML)
			.toContain('name="viewport"');
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML)
			.toContain(`html,body{height:auto;min-height:0;background:${PLAYGROUND_RUNTIME_CANVAS_BACKGROUND}}`);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').customCode.useCode)
			.toContain('app.component("DocsLink"');
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').customCode.useCode)
			.toContain('textDecoration:"none"');
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').customCode.importCode)
			.not.toContain('@deot/vc');
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').customCode.useCode)
			.not.toContain('Scroller');
	});

	it('injects iframe Scroller wrap code only when previewScroller is enabled', () => {
		const off = createRuntimePreviewOptions();
		expect(off.customCode?.importCode).not.toContain('@deot/vc');
		expect(off.customCode?.useCode).not.toContain('Scroller');
		expect(off.headHTML).not.toContain('docs-playground-preview-scroll');

		const on = createRuntimePreviewOptions(DEFAULT_CDN_URL, { previewScroller: true });
		expect(on.customCode?.importCode).not.toContain('@deot/vc');
		expect(on.customCode?.useCode).not.toContain('Scroller');
		expect(on.headHTML).toContain('docs-playground-preview-scroll');
		expect(on.headHTML).toContain('#app>.vc-scroller');

		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>scroll</template>',
				previewScroller: true,
				previewOptions: {
					customCode: {
						importCode: 'import { ref as __docsRef } from "vue"',
						useCode: 'void imported'
					}
				}
			}
		});
		const previewOptions = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions');
		expect(previewOptions.customCode.importCode).toContain('import("@deot/vc")');
		expect(previewOptions.customCode.importCode.indexOf('import { h as __docsH }'))
			.toBeLessThan(previewOptions.customCode.importCode.indexOf('import { ref as __docsRef }'));
		expect(previewOptions.customCode.importCode.indexOf('import { ref as __docsRef }'))
			.toBeLessThan(previewOptions.customCode.importCode.indexOf('classList.remove'));
		expect(previewOptions.customCode.importCode.indexOf('classList.remove'))
			.toBeLessThan(previewOptions.customCode.importCode.indexOf('import("@deot/vc")'));
		expect(previewOptions.customCode.useCode).toContain('DocsPreviewRoot');
		expect(previewOptions.customCode.useCode).toContain('app.mount=(container,...rest)=>{');
		expect(previewOptions.customCode.useCode).toContain('_createApp');
		expect(previewOptions.headHTML).toContain('docs-playground-preview-scroll');
		expect(previewOptions.customCode.useCode.indexOf('void imported'))
			.toBeLessThan(previewOptions.customCode.useCode.indexOf('DocsPreviewRoot'));
		expect(previewOptions.customCode.useCode).toContain(';(()=>{');
	});

	it('shares a configurable npm CDN between preview styles and builtin imports', () => {
		expect(normalizeCdnURL(' https://cdn.example.com/npm/ ')).toBe('https://cdn.example.com/npm');
		expect(normalizeCdnURL('')).toBe(DEFAULT_CDN_URL);
		expect(createBuiltinImports()['@deot/vc'])
			.toBe(`${DEFAULT_CDN_URL}/@deot/vc@%5E1.3.0/dist/index.js`);
		expect(createBuiltinImports().vue)
			.toBe(`${DEFAULT_CDN_URL}/vue/dist/vue.runtime.esm-browser.js`);
		expect(createBuiltinImports()['vue/server-renderer'])
			.toBe(`${DEFAULT_CDN_URL}/vue/dist/server-renderer.esm-browser.js`);
		expect(createBuiltinImports()['lodash-es']).toBe(`${DEFAULT_CDN_URL}/lodash-es/+esm`);
		expect(createBuiltinImports('https://cdn.example.com/npm/')['lodash-es'])
			.toBe(`${DEFAULT_CDN_URL}/lodash-es/+esm`);
		expect(createRuntimePreviewOptions().headHTML)
			.toContain(`${DEFAULT_CDN_URL}/@deot/vc-components@%5E1.3.0/dist/index.style.css`);

		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>cdn</template>',
				options: {
					cdnURL: 'https://cdn.example.com/npm/',
					builtinImportMap: { imports: { custom: '/custom.js' } }
				}
			}
		});
		const imports = store.options.builtinImportMap.value.imports;
		const headHTML = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML;

		expect(imports['@deot/vc']).toBe('https://cdn.example.com/npm/@deot/vc@%5E1.3.0/dist/index.js');
		expect(imports['lodash-es']).toBe(`${DEFAULT_CDN_URL}/lodash-es/+esm`);
		expect(imports.custom).toBe('/custom.js');
		expect(imports.vue)
			.toBe('https://cdn.example.com/npm/vue/dist/vue.runtime.esm-browser.js');
		expect(imports['vue/server-renderer'])
			.toBe('https://cdn.example.com/npm/vue/dist/server-renderer.esm-browser.js');
		expect(headHTML).toContain('https://cdn.example.com/npm/@deot/style/dist/index.normalize-only.css');
		expect(headHTML).toContain('https://cdn.example.com/npm/@deot/vc-components@%5E1.3.0/dist/index.style.css');
		expect(headHTML).toContain('https://cdn.example.com/npm/@deot/style/dist/index.css');
		expect(headHTML).not.toContain('cdn.jsdelivr.net');
	});

	it('lets instance imports override site-level management defaults', () => {
		setPlaygroundSiteModules({ custom: 'https://site.test/custom.js', inherited: '/inherited.js' });
		applyPlaygroundImportMapOverride('vue', 'https://cdn.example.com/vue.js');
		applyPlaygroundImportMapOverride('custom', 'https://cdn.example.com/custom.js');
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>override</template>',
				options: {
					builtinImportMap: {
						imports: {
							vue: '/vue.js',
							custom: '/custom.js'
						}
					}
				}
			}
		});
		const imports = store.options.builtinImportMap.value.imports;
		expect(imports.vue).toBe('/vue.js');
		expect(imports.custom).toBe('/custom.js');
		expect(imports.inherited).toBe('/inherited.js');
		expect(imports['@deot/vc']).toBe(`${DEFAULT_CDN_URL}/@deot/vc@%5E1.3.0/dist/index.js`);

		removePlaygroundImportMapOverride('vue');
		mountPlayground({
			props: {
				modelValue: '<template>reset</template>',
				options: { builtinImportMap: { imports: { vue: '/vue.js' } } }
			}
		});
		expect(store.options.builtinImportMap.value.imports.vue).toBe('/vue.js');
		expect(store.options.builtinImportMap.value.imports.custom)
			.toBe('https://cdn.example.com/custom.js');
		wrapper.unmount();
	});

	it('ignores unsafe site-level import overrides so instance defaults remain', () => {
		applyPlaygroundImportMapOverride('vue', 'javascript:alert(1)');
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>unsafe</template>',
				options: { builtinImportMap: { imports: { vue: '/vue.js' } } }
			}
		});
		const imports = store.options.builtinImportMap.value.imports;
		expect(imports.vue).toBe('/vue.js');
		expect(JSON.stringify(imports)).not.toContain('javascript:');
		wrapper.unmount();
	});

	it('ignores unsafe instance import map entries so builtin defaults remain', () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>unsafe-instance</template>',
				options: {
					builtinImportMap: {
						imports: {
							vue: 'javascript:alert(1)',
							evil: 'data:text/javascript,alert(1)'
						}
					}
				}
			}
		});
		const imports = store.options.builtinImportMap.value.imports;
		expect(imports.vue).toBe(createBuiltinImports().vue);
		expect(imports.evil).toBeUndefined();
		expect(JSON.stringify(imports)).not.toContain('javascript:');
		wrapper.unmount();
	});

	it('applies site-level default styles to preview headHTML', () => {
		setPlaygroundSiteStyles({
			'@deot/style/dist/index.css': 'https://cdn.example.com/theme.css',
			'@my/ui/dist/index.css': '/assets/ui.css',
			'evil': 'javascript:alert(1)'
		});
		const wrapper = mountPlayground({
			props: { modelValue: '<template>site-style</template>' }
		});
		const headHTML = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML;
		expect(headHTML).toContain('https://cdn.example.com/theme.css');
		expect(headHTML).toContain('/assets/ui.css');
		expect(headHTML).not.toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.css`);
		expect(headHTML).toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.normalize-only.css`);
		expect(headHTML).not.toContain('javascript:alert');
		wrapper.unmount();
	});

	it('applies site-level style overrides to preview headHTML', () => {
		applyPlaygroundStyleOverride(
			'@deot/style/dist/index.css',
			'https://cdn.example.com/custom-style.css'
		);
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>style</template>'
			}
		});
		const headHTML = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML;
		expect(headHTML).toContain('https://cdn.example.com/custom-style.css');
		expect(headHTML).not.toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.css`);
		expect(headHTML).toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.normalize-only.css`);
		removePlaygroundStyleOverride('@deot/style/dist/index.css');
		wrapper.unmount();
	});

	it('merges site modules below instance imports and escapes unsafe style hrefs', () => {
		setPlaygroundSiteModules({
			'site-lib': 'https://cdn.example.com/site-lib.js',
			'vue': 'https://cdn.example.com/site-vue.js'
		});
		applyPlaygroundStyleOverride(
			'@deot/style/dist/index.css',
			'javascript:alert(1)'
		);
		applyPlaygroundStyleOverride(
			'custom.css',
			'https://cdn.example.com/x.css" onload="alert(1)'
		);
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>site</template>',
				options: {
					builtinImportMap: {
						imports: { vue: '/vue.js' }
					}
				}
			}
		});
		const imports = store.options.builtinImportMap.value.imports;
		expect(imports['site-lib']).toBe('https://cdn.example.com/site-lib.js');
		expect(imports.vue).toBe('/vue.js');
		const headHTML = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions').headHTML;
		expect(headHTML).toContain(`${DEFAULT_CDN_URL}/@deot/style/dist/index.css`);
		expect(headHTML).not.toContain('javascript:alert');
		expect(headHTML).toContain('https://cdn.example.com/x.css&quot; onload=&quot;alert(1)');
		expect(headHTML).not.toContain('onload="alert');
		wrapper.unmount();
	});

	it('keeps the sandbox body theme in sync with the host document', async () => {
		document.body.setAttribute('data-doc-theme', 'dark');
		const wrapper = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>theme</template>' }
		});
		await nextTick();
		await nextTick();
		const iframe = wrapper.find('iframe').element as HTMLIFrameElement;

		expect(iframe.contentDocument?.body.getAttribute('data-doc-theme')).toBe('dark');
		expect(iframe.contentDocument?.body.getAttribute('data-vc-theme')).toBe('dark');
		expect(iframe.contentDocument?.documentElement.getAttribute('data-vc-theme')).toBe('dark');
		expect(iframe.contentDocument?.documentElement.style.colorScheme).toBe('dark');

		document.body.setAttribute('data-doc-theme', 'light');
		document.body.setAttribute('data-vc-theme', 'light');
		await new Promise<void>(resolve => queueMicrotask(resolve));

		expect(iframe.contentDocument?.body.getAttribute('data-doc-theme')).toBe('light');
		expect(iframe.contentDocument?.body.getAttribute('data-vc-theme')).toBe('light');
		expect(iframe.contentDocument?.documentElement.getAttribute('data-vc-theme')).toBe('light');
		expect(iframe.contentDocument?.documentElement.style.colorScheme).toBe('light');
		document.body.removeAttribute('data-doc-theme');
		document.body.removeAttribute('data-vc-theme');
		await new Promise<void>(resolve => queueMicrotask(resolve));

		expect(iframe.contentDocument?.body.hasAttribute('data-doc-theme')).toBe(false);
		expect(iframe.contentDocument?.body.hasAttribute('data-vc-theme')).toBe(false);
		expect(iframe.contentDocument?.documentElement.hasAttribute('data-vc-theme')).toBe(false);
		expect(iframe.contentDocument?.documentElement.style.colorScheme).toBe('');
		wrapper.unmount();
	});

	it('uses the explicit locale across nested preview controls', () => {
		const wrapper = mountPlayground({
			props: {
				locale: zhCN,
				modelValue: '<template>locale</template>'
			}
		});

		expect(wrapper.find('.clipboard').attributes('aria-label')).toBe('复制');
		expect(wrapper.find('.docs-playground__viewport-trigger').attributes('aria-label'))
			.toBe('视口：自适应');
		expect(wrapper.findAll('.docs-playground__viewport-option')[0].text()).toBe('自适应');
	});

	it('merges instance preview options and validates DocsLink bridge messages', async () => {
		const navigate = vi.fn();
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>bridge</template>',
				onNavigate: navigate,
				previewOptions: {
					headHTML: '<meta name="instance-preview">',
					customCode: { importCode: 'const imported = true', useCode: 'void imported' }
				}
			}
		});
		await nextTick();
		const sandbox = wrapper.findComponent({ name: 'Sandbox' });
		const previewOptions = sandbox.props('previewOptions');
		expect(previewOptions.headHTML).toContain('instance-preview');
		expect(previewOptions.customCode.importCode).toContain('h as __docsH');
		expect(previewOptions.customCode.importCode).toContain('const imported = true');
		expect(previewOptions.customCode.useCode).toContain('app.component("DocsLink"');
		expect(previewOptions.customCode.useCode).toContain('void imported');

		window.dispatchEvent(new MessageEvent('message', {
			data: { action: 'docs:navigate', to: '/ignored' },
			source: window
		}));
		window.dispatchEvent(new MessageEvent('message', {
			data: { action: 'other', to: '/ignored' },
			source: wrapper.find('iframe').element.contentWindow
		}));
		expect(navigate).not.toHaveBeenCalled();

		window.dispatchEvent(new MessageEvent('message', {
			data: { action: 'docs:navigate', to: '/guide' },
			source: wrapper.find('iframe').element.contentWindow
		}));
		expect(navigate).toHaveBeenCalledWith('/guide');

		wrapper.unmount();
		window.dispatchEvent(new MessageEvent('message', {
			data: { action: 'docs:navigate', to: '/after-unmount' },
			source: window
		}));
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	it('renders local files in the host document', async () => {
		const wrapper = mountPlayground({
			attachTo: document.body,
			props: {
				local: true,
				expandable: true,
				title: '直接渲染',
				files: {
					'App.vue': '<template><p class="local-doc">local-doc</p></template>'
				},
				entry: 'App.vue'
			}
		});
		await vi.waitFor(() => expect(wrapper.get('.local-doc').text()).toBe('local-doc'), { timeout: 10_000 });
		expect(wrapper.findComponent({ name: 'Sandbox' }).exists()).toBe(false);
		expect(wrapper.find('[data-action="expand-preview"]').exists()).toBe(false);
		expect(wrapper.text()).toContain('直接渲染');
		await wrapper.get('[data-action="edit"]').trigger('click');
		await wrapper.get('[data-action="refresh"]').trigger('click');
		await vi.waitFor(() => expect(wrapper.get('.local-doc').text()).toBe('local-doc'), { timeout: 10_000 });
		await wrapper.get('[data-action="edit"]').trigger('click');
		await wrapper.get('[data-action="open-popup"]').trigger('click');
		await vi.waitFor(() => expect(document.querySelector('.docs-playground-popup')).toBeTruthy());
		document.querySelector<HTMLElement>('.docs-playground-popup [data-action="refresh"]')?.click();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		window.dispatchEvent(new Event('resize'));
		wrapper.unmount();
	}, 15_000);

	it('surfaces sandbox runtime errors in the playground chrome', async () => {
		const wrapper = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>error</template>' }
		});
		await nextTick();
		expect(wrapper.find('.docs-playground__runtime-error').exists()).toBe(false);

		window.dispatchEvent(new MessageEvent('message', {
			data: {
				action: 'error',
				value: 'Failed to resolve module specifier "lodash". Relative references must start with "/", "./" or "../".'
			},
			source: wrapper.find('iframe').element.contentWindow
		}));
		await nextTick();
		expect(wrapper.find('.docs-playground__runtime-error').text())
			.toContain('Failed to resolve module specifier "lodash"');
		expect(wrapper.find('.docs-playground__runtime-error').text())
			.toContain('Import Map');
		expect(wrapper.find('.docs-playground__runtime-error').attributes('role')).toBe('alert');
		wrapper.unmount();
	});

	it('forwards runtime navigation in standard and styleless layouts', async () => {
		const standard = mountPlayground({ props: { modelValue: '<template />' } });
		standard.findComponent({ name: 'Runtime' }).vm.$emit('navigate', '/standard');
		expect(standard.emitted('navigate')).toEqual([['/standard']]);

		const styleless = mountPlayground({
			props: { modelValue: '<template />', styleless: true }
		});
		styleless.findComponent({ name: 'Runtime' }).vm.$emit('navigate', '/styleless');
		expect(styleless.emitted('navigate')).toEqual([['/styleless']]);
	});

	it('switches the default responsive viewports without recreating the sandbox', async () => {
		const wrapper = mountPlayground({ props: { modelValue: '<template>viewport</template>' } });
		const viewport = wrapper.find('.docs-playground-runtime__viewport');
		const sandbox = wrapper.find('.sandbox').element;
		const options = wrapper.findAll('.docs-playground__viewport-option');

		expect(options.map(item => item.text())).toEqual(['Auto', '375px']);
		expect(viewport.attributes('style')).toContain('width: 100%');
		expect(wrapper.find('.docs-playground__viewport-trigger').attributes('aria-label'))
			.toBe('Viewport: Auto');

		await options[1].trigger('click');
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 375px');
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('max-width: 100%');
		expect(wrapper.find('.docs-playground__viewport-trigger').classes()).toContain('is-active');
		expect(wrapper.emitted('update:viewport')).toEqual([[375]]);
		expect(wrapper.find('.sandbox').element).toBe(sandbox);
	});

	it('closes the viewport menu when external options hide it', async () => {
		const wrapper = mountPlayground({ props: { modelValue: '<template>viewport</template>' } });
		wrapper.findComponent({ name: 'Dropdown' }).vm.$emit('update:modelValue', true);
		await nextTick();
		expect(wrapper.find('.docs-playground__viewport-trigger').attributes('aria-expanded'))
			.toBe('true');

		await wrapper.setProps({ viewportOptions: [] });
		expect(wrapper.find('.docs-playground__viewport-trigger').exists()).toBe(false);

		await wrapper.setProps({ viewportOptions: ['auto', 375] });
		expect(wrapper.find('.docs-playground__viewport-trigger').attributes('aria-expanded'))
			.toBe('false');
	});

	it('supports fixed viewport height, external updates and an empty option list', async () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>fixed viewport</template>',
				viewport: [375, 667],
				viewportOptions: ['auto', [375, 667], 768]
			}
		});

		expect(wrapper.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(667)}px`);
		expect(wrapper.find('.docs-playground__preview').attributes('style'))
			.toContain('padding: 0px');
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 375px');
		expect(wrapper.findAll('.docs-playground__viewport-option').map(item => item.text()))
			.toEqual(['Auto', '375 × 667px', '768px']);
		expect(wrapper.find('.docs-playground__viewport-option[aria-checked="true"]').text())
			.toBe('375 × 667px');

		await wrapper.setProps({ viewport: 768 });
		expect(wrapper.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 768px');
		await wrapper.setProps({ viewport: undefined });
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 100%');

		await wrapper.setProps({ viewport: 375, viewportOptions: [] });
		expect(wrapper.find('.docs-playground__viewport-menu').exists()).toBe(false);
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 375px');

		await wrapper.setProps({ viewport: undefined, viewportOptions: ['auto', 768] });
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 100%');
		await wrapper.setProps({ viewportOptions: [] });
		expect(wrapper.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 100%');
	});

	it('configures preview inset and keeps the outer height in sync', async () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>padding</template>',
				viewport: [375, 667],
				previewInset: 0
			}
		});
		const previewStyle = () => wrapper.find('.docs-playground__preview').attributes('style');

		expect(previewStyle()).toContain(`height: ${resolvePreviewBoxHeight(667)}px`);
		expect(previewStyle()).toContain('padding: 0px');
		expect(previewStyle()).toContain(`background: ${PLAYGROUND_RUNTIME_CANVAS_BACKGROUND}`);

		await wrapper.setProps({ previewInset: 16 });
		expect(previewStyle()).toContain(`height: ${resolvePreviewBoxHeight(667, 16)}px`);
		expect(previewStyle()).toContain('padding: 16px');
		expect(previewStyle()).toContain(`background: ${PLAYGROUND_RUNTIME_CANVAS_BACKGROUND}`);

		await wrapper.setProps({ previewInset: [8, 16] });
		expect(previewStyle()).toContain(`height: ${resolvePreviewBoxHeight(667, 8)}px`);
		expect(previewStyle()).toContain('padding: 8px 16px');

		await wrapper.setProps({ previewInset: -1 as PlaygroundPreviewInset });
		expect(previewStyle()).toContain(`height: ${resolvePreviewBoxHeight(667, 10)}px`);
		expect(previewStyle()).toContain('padding: 10px');
	});

	it('keeps expandable opt-in and freezes expanded height on first click', async () => {
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
		const withoutExpand = mountPlayground({
			props: { modelValue: '<template>default</template>' }
		});
		expect(withoutExpand.find('[data-action="expand-preview"]').exists()).toBe(false);
		expect(withoutExpand.find('.docs-playground__expand').exists()).toBe(false);
		withoutExpand.unmount();

		const wrapper = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>expand</template>', expandable: true }
		});
		const preview = wrapper.find('.docs-playground__preview');
		const toggle = wrapper.find('[data-action="expand-preview"]');
		Object.defineProperty(
			wrapper.get('.docs-playground__header').element,
			'offsetHeight',
			{ configurable: true, value: 44 }
		);

		expect(preview.classes()).not.toContain('is-expanded');
		expect(wrapper.find('.docs-playground__expand').exists()).toBe(true);
		expect(preview.attributes('style')).toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);
		expect(toggle.attributes('aria-expanded')).toBe('false');
		expect(toggle.attributes('aria-label')).toBe('Expand to full height');

		await toggle.trigger('click');
		const expandedViewport = 900 - 44 - PLAYGROUND_EXPAND_VIEWPORT_GAP;
		expect(preview.classes()).toContain('is-expanded');
		expect(preview.attributes('style')).toContain(`height: ${expandedViewport}px`);
		expect(expandedViewport).toBeLessThan(900);
		expect(toggle.attributes('aria-expanded')).toBe('true');
		expect(toggle.attributes('aria-label')).toBe('Collapse to default height');

		window.dispatchEvent(new Event('scroll'));
		await nextTick();
		expect(preview.attributes('style')).toContain(`height: ${expandedViewport}px`);

		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1100 });
		window.dispatchEvent(new Event('resize'));
		await nextTick();
		expect(preview.attributes('style'))
			.toContain(`height: ${1100 - 44 - PLAYGROUND_EXPAND_VIEWPORT_GAP}px`);

		await toggle.trigger('click');
		expect(preview.classes()).not.toContain('is-expanded');
		expect(preview.attributes('style')).toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);
		wrapper.unmount();

		const cramped = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>cramped</template>', expandable: true }
		});
		Object.defineProperty(
			cramped.get('.docs-playground__header').element,
			'offsetHeight',
			{ configurable: true, value: 44 }
		);
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
		await cramped.find('[data-action="expand-preview"]').trigger('click');
		expect(cramped.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${900 - 44 - PLAYGROUND_EXPAND_VIEWPORT_GAP}px`);
		cramped.unmount();

		const fixed = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>fixed expand</template>', expandable: 480 }
		});
		expect(fixed.find('.docs-playground__expand').exists()).toBe(true);
		await fixed.find('[data-action="expand-preview"]').trigger('click');
		expect(fixed.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(480)}px`);
		await fixed.setProps({ expandable: undefined });
		await nextTick();
		expect(fixed.find('[data-action="expand-preview"]').exists()).toBe(false);
		expect(fixed.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);
		fixed.unmount();

		const styleless = mountPlayground({
			props: { modelValue: '<template>styleless</template>', styleless: true, expandable: true }
		});
		expect(styleless.find('[data-action="expand-preview"]').exists()).toBe(false);
	});

	it('filters invalid direct viewport options and applies viewport sizing to styleless mode', () => {
		const normalized = mountPlayground({
			props: {
				modelValue: '<template>normalized</template>',
				viewportOptions: [0, 'mobile', 375, 375]
			}
		});
		expect(normalized.find('.docs-playground__viewport-menu').exists()).toBe(false);
		expect(normalized.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 375px');

		const styleless = mountPlayground({
			props: {
				modelValue: '<template>styleless</template>',
				styleless: true,
				previewInset: [20, 30],
				viewport: [375, 667],
				viewportOptions: []
			}
		});
		expect(styleless.find('.docs-playground-runtime--styleless').attributes('style'))
			.toContain('height: 667px');
		expect(styleless.find('.docs-playground__preview').exists()).toBe(false);
		expect(styleless.find('.docs-playground-runtime__viewport').attributes('style'))
			.toContain('width: 375px');
		expect(styleless.find('.docs-playground__viewport-menu').exists()).toBe(false);
	});

	it('is exported from the package entry', async () => {
		const entry = await import('../src');
		expect(entry.CodePreview).toBeDefined();
		expect(entry.Playground).toBe(Playground);
	});

	it('opens the editor and synchronizes multi-file actions', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'main.js': 'first', 'App.vue': '<template />' },
				entry: 'main.js',
				views: ['runtime', 'files']
			}
		});
		await wrapper.find('[data-action="edit"]').trigger('click');
		const options = popup.mock.calls[0][0];
		expect(options.files).toEqual({ 'main.js': 'first', 'App.vue': '<template />' });
		expect(options.entry).toBe('main.js');
		options.onActiveChange('App.vue');
		expect(store.setActive).toHaveBeenCalledWith('src/App.vue');

		options.onFilesChange(
			{ 'main.js': 'second', 'App.vue': '<template />' },
			'main.js',
			{ type: 'update', filename: 'main.js' }
		);
		expect(store.files['src/main.js'].code).toBe('second');
		expect(wrapper.emitted('update:modelValue')).toEqual([['second']]);
		expect(wrapper.emitted('change')).toEqual([['second']]);

		options.onFilesChange(
			{ 'main.js': 'second', 'App.vue': '<template />', 'util.ts': '' },
			'main.js',
			{ type: 'create', filename: 'util.ts' }
		);
		await nextTick();
		expect(store.addFile).toHaveBeenCalledWith(expect.objectContaining({ filename: 'src/util.ts' }));
		expect(wrapper.find('[data-filename="util.ts"]').classes()).toContain('is-active');

		options.onFilesChange(
			{ 'bootstrap.js': 'second', 'App.vue': '<template />', 'util.ts': '' },
			'bootstrap.js',
			{ type: 'rename', previousFilename: 'main.js', filename: 'bootstrap.js' }
		);
		await nextTick();
		expect(store.renameFile).toHaveBeenCalledWith('src/main.js', 'src/bootstrap.js');
		expect(wrapper.emitted('update:entry')).toEqual([['bootstrap.js']]);

		options.onFilesChange(
			{ 'bootstrap.js': 'second', 'App.vue': '<template />', 'helpers.ts': '' },
			'bootstrap.js',
			{ type: 'rename', previousFilename: 'util.ts', filename: 'helpers.ts' }
		);
		await nextTick();
		expect(wrapper.find('[data-filename="helpers.ts"]').classes()).toContain('is-active');

		options.onFilesChange(
			{ 'bootstrap.js': 'second', 'App.vue': '<template />' },
			'bootstrap.js',
			{ type: 'delete', filename: 'helpers.ts' }
		);
		await nextTick();
		expect(store.files['src/helpers.ts']).toBeUndefined();
		expect(wrapper.find('[data-filename="bootstrap.js"]').classes()).toContain('is-active');
		expect(wrapper.emitted('update:files')?.at(-1)?.[0]).toEqual({
			'bootstrap.js': 'second',
			'App.vue': '<template />'
		});
	});

	it('refreshes locale validation and closes the viewport menu on Code', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'App.vue': '<template>app</template>' },
				entry: 'missing.js',
				locale: zhCN,
				views: ['runtime', 'files'],
				viewportOptions: ['auto', 375]
			}
		});
		expect(wrapper.find('.docs-playground__error').text()).toContain('missing.js');
		await wrapper.setProps({ locale: undefined });
		await nextTick();
		expect(wrapper.find('.docs-playground__error').text()).toContain('missing.js');
		wrapper.unmount();

		const dual = mountPlayground({
			props: {
				files: { 'App.vue': '<template>app</template>' },
				entry: 'App.vue',
				views: ['runtime', 'files'],
				viewportOptions: ['auto', 375]
			}
		});
		dual.findComponent({ name: 'Dropdown' }).vm.$emit('update:modelValue', true);
		await nextTick();
		expect(dual.find('.docs-playground__viewport-trigger').attributes('aria-expanded'))
			.toBe('true');
		await dual.findAll('.docs-playground__view')[1].trigger('click');
		expect(dual.find('.docs-playground__viewport-trigger').exists()).toBe(false);
		expect(dual.find('[data-action="refresh"]').exists()).toBe(false);
	});

	it('changes entry and accepts external file updates', async () => {
		const wrapper = mountPlayground({
			props: { files: { 'App.vue': 'app', 'main.js': 'main' }, entry: 'App.vue' }
		});
		await wrapper.find('[data-action="edit"]').trigger('click');
		const options = popup.mock.calls[0][0];
		options.onFilesChange(
			{ 'App.vue': 'app', 'main.js': 'main' },
			'main.js',
			{ type: 'entry', filename: 'main.js' }
		);
		expect(store.mainFile).toBe('src/main.js');
		expect(wrapper.emitted('update:entry')).toEqual([['main.js']]);

		await wrapper.setProps({ files: { 'App.vue': 'changed', 'child.ts': 'child' }, entry: 'App.vue' });
		await nextTick();
		expect(setFiles).toHaveBeenCalledWith({
			'App.vue': 'changed', 'child.ts': 'child', 'import-map.json': expect.any(String)
		}, 'App.vue');

		await wrapper.setProps({ entry: 'child.ts' });
		await nextTick();
		expect(store.mainFile).toBe('src/child.ts');
		expect(store.setActive).toHaveBeenCalledWith('src/child.ts');

		await wrapper.setProps({ entry: 'missing.ts' });
		await nextTick();
		expect(wrapper.find('.docs-playground__error').text()).toContain('missing.ts');
	});

	it('synchronizes external single-file model changes', async () => {
		const wrapper = mountPlayground({ props: { modelValue: 'first' } });
		await wrapper.setProps({ modelValue: 'second' });
		await nextTick();
		expect(store.files['src/App.vue'].code).toBe('second');
	});

	it('supports a styleless sandbox and default template', () => {
		const wrapper = mountPlayground({ props: { styleless: true } });
		expect(wrapper.find('.docs-playground').exists()).toBe(false);
		expect(wrapper.find('.docs-playground-runtime--styleless').attributes('style'))
			.toContain('height: 24px');
		expect(wrapper.find('.docs-playground__header').exists()).toBe(false);
		expect(wrapper.find('.sandbox').exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('autoStoreInit')).toBe(false);
		expect(store.options.template.value.welcomeSFC).toContain('<slot />');
	});

	it('shows a runtime title in the header and popup; files-only only with a title', async () => {
		const runtime = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>titled</template>', title: 'Demo Title' }
		});
		const title = runtime.find('.docs-playground__title');
		expect(title.find('.docs-playground__title-text').text()).toBe('Demo Title');
		expect(title.attributes('title')).toBe('Demo Title');
		expect(title.attributes('id')).toBe('demo-title');
		expect(title.attributes('tabindex')).toBe('-1');
		expect(title.find('.docs-playground__title-anchor').attributes('href')).toBe('#demo-title');

		await runtime.find('[data-action="open-popup"]').trigger('click');
		await nextTick();
		const dialog = document.body.querySelector('.docs-playground-popup');
		expect(dialog?.querySelector('.docs-playground__title-text')?.textContent).toBe('Demo Title');
		expect(dialog?.querySelector('.docs-playground__title')?.id).toBe('');
		expect(dialog?.querySelector('.docs-playground__title-anchor')).toBeNull();
		(dialog?.querySelector('[data-action="close-popup"]') as HTMLButtonElement | null)?.click();
		await nextTick();
		runtime.unmount();

		const customId = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>custom</template>', title: 'Demo Title', id: 'custom-anchor' }
		});
		expect(customId.find('.docs-playground__title').attributes('id')).toBe('custom-anchor');
		expect(customId.find('.docs-playground__title-anchor').attributes('href')).toBe('#custom-anchor');
		customId.unmount();

		const occupied = document.createElement('div');
		occupied.id = 'shared-title';
		document.body.appendChild(occupied);
		const unique = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>unique</template>', title: 'Shared Title' }
		});
		expect(unique.find('.docs-playground__title').attributes('id')).toBe('shared-title-1');
		unique.unmount();
		occupied.remove();

		const emptyTitle = mountPlayground({
			props: { modelValue: '<template>empty</template>', title: '' }
		});
		expect(emptyTitle.find('.docs-playground__title').exists()).toBe(false);
		expect(emptyTitle.find('.docs-playground__header').exists()).toBe(true);
		emptyTitle.unmount();

		const styleless = mountPlayground({
			props: { modelValue: '<template>styleless</template>', styleless: true, title: 'Hidden' }
		});
		expect(styleless.find('.docs-playground__title').exists()).toBe(false);
		styleless.unmount();

		const filesTitled = mountPlayground({
			props: {
				files: { 'App.vue': '<template>files</template>' },
				entry: 'App.vue',
				views: ['files'],
				title: 'Files Title'
			}
		});
		expect(filesTitled.find('.docs-playground__title').text()).toContain('Files Title');
		expect(filesTitled.find('.docs-playground__header').exists()).toBe(true);
		expect(filesTitled.find('.docs-playground__tools').exists()).toBe(false);
		expect(filesTitled.find('[data-action="edit"]').exists()).toBe(false);
		expect(filesTitled.find('.docs-playground__views').exists()).toBe(false);
		filesTitled.unmount();

		const filesUntitled = mountPlayground({
			props: {
				files: { 'App.vue': '<template>files</template>' },
				entry: 'App.vue',
				views: ['files']
			}
		});
		expect(filesUntitled.find('.docs-playground__header').exists()).toBe(false);
		filesUntitled.unmount();
	});

	it('supports runtime-only and files-only views', async () => {
		const runtime = mountPlayground({ props: { modelValue: '<template>runtime</template>' } });
		expect(runtime.find('.sandbox').exists()).toBe(true);
		expect(runtime.find('[data-action="refresh"]').attributes('aria-label')).toBe('Reload preview');
		expect(runtime.find('.docs-playground-files').exists()).toBe(false);
		expect(runtime.find('.docs-playground__views').exists()).toBe(false);
		expect(runtime.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);

		const fixedRuntime = mountPlayground({
			attrs: { style: 'height: 200px' },
			props: { modelValue: '<template>fixed</template>' }
		});
		expect(fixedRuntime.attributes('style')).toContain('height: 200px');
		expect(fixedRuntime.find('.docs-playground__preview').attributes('style'))
			.toContain(`height: ${resolvePreviewBoxHeight(MIN_RUNTIME_HEIGHT)}px`);

		const files = mountPlayground({
			props: {
				files: {
					'App.vue': '<template><strong>files</strong></template>',
					'util.ts': 'export const value = 1'
				},
				entry: 'App.vue',
				views: ['files']
			}
		});
		expect(useStore).toHaveBeenCalledTimes(2);
		expect(files.find('.sandbox').exists()).toBe(false);
		expect(files.find('.docs-playground-files').exists()).toBe(true);
		expect(files.find('.docs-playground__header').exists()).toBe(false);
		expect(files.find('.docs-playground__tools').exists()).toBe(false);
		expect(files.find('[data-action="refresh"]').exists()).toBe(false);
		expect(files.find('[data-action="edit"]').exists()).toBe(false);
		expect(files.find('.docs-code-preview__copy').attributes('aria-label')).toBe('Copy current file');
		expect(files.find('code.hljs').html()).toContain('hljs-tag');
		expect(files.find('code.hljs').html()).not.toContain('<strong>files</strong>');
		expect(files.find('pre').element.childNodes).toHaveLength(1);
		await files.find('[data-filename="util.ts"]').trigger('click');
		expect(files.find('[data-filename="util.ts"]').classes()).toContain('is-active');
		expect(files.find('code.hljs').text()).toContain('export const value');
	});

	it('keeps dual-view chrome and drops runtime actions on Code', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'App.vue': '<template>dual</template>' },
				entry: 'App.vue',
				views: ['runtime', 'files']
			}
		});
		expect(wrapper.find('.docs-playground__header').exists()).toBe(true);
		expect(wrapper.findAll('.docs-playground__view').map(item => item.text())).toEqual(['Preview', 'Code']);
		expect(wrapper.findAll('.docs-playground__view').map(item => item.attributes('aria-label')))
			.toEqual(['Runtime preview', 'File preview']);
		expect(wrapper.find('.docs-playground__header .docs-playground__views').exists()).toBe(true);
		expect(wrapper.find('[data-action="refresh"]').exists()).toBe(true);
		expect(wrapper.find('[data-action="edit"]').exists()).toBe(true);

		await wrapper.findAll('.docs-playground__view')[1].trigger('click');
		expect(wrapper.find('.docs-playground__header').exists()).toBe(true);
		expect(wrapper.find('[data-action="refresh"]').exists()).toBe(false);
		expect(wrapper.find('[data-action="edit"]').exists()).toBe(false);
		expect(wrapper.find('[data-action="open-popup"]').exists()).toBe(false);
		expect(wrapper.find('.docs-playground__viewport-menu').exists()).toBe(false);
		expect(wrapper.find('.docs-playground-files__actions').exists()).toBe(false);
		expect(wrapper.find('.docs-code-preview__copy').exists()).toBe(true);

		await wrapper.findAll('.docs-playground__view')[0].trigger('click');
		expect(wrapper.find('[data-action="refresh"]').exists()).toBe(true);
		expect(wrapper.find('[data-action="edit"]').exists()).toBe(true);
	});

	it('reloads the runtime preview without recreating its store', async () => {
		const wrapper = mountPlayground({ props: { modelValue: '<template>runtime</template>' } });
		const sandbox = wrapper.find('.sandbox').element;
		const runtimeStore = wrapper.findComponent({ name: 'Sandbox' }).props('store');

		await wrapper.find('[data-action="refresh"]').trigger('click');

		expect(wrapper.find('.sandbox').element).not.toBe(sandbox);
		expect(wrapper.findComponent({ name: 'Sandbox' }).props('store')).toBe(runtimeStore);
		expect(useStore).toHaveBeenCalledTimes(1);
	});

	it('opens a shared-store popup preview after the viewport control', async () => {
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

		const wrapper = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>popup</template>' }
		});
		const tools = wrapper.find('.docs-playground__tools').element;
		const toolActions = Array.from(tools.querySelectorAll('[data-action]'))
			.map(item => (item as HTMLElement).dataset.action);
		expect(toolActions).toEqual(['refresh', 'edit', 'open-popup']);
		expect(wrapper.find('[data-action="open-popup"]').attributes('aria-label'))
			.toBe('Open popup preview');
		expect(document.body.querySelector('.docs-playground-popup')).toBeNull();

		const inlineSandbox = wrapper.find('.sandbox').element;
		await wrapper.find('[data-action="open-popup"]').trigger('click');
		await nextTick();

		const dialog = document.body.querySelector('.docs-playground-popup');
		expect(dialog).toBeTruthy();
		expect(dialog?.querySelector('.docs-playground-popup__shell')?.getAttribute('style'))
			.toContain(`width: ${1200 - PLAYGROUND_POPUP_SCREEN_GAP * 2}px`);
		expect(dialog?.querySelector('.docs-playground-popup__shell')?.getAttribute('style'))
			.toContain(`height: ${800 - PLAYGROUND_POPUP_SCREEN_GAP}px`);
		expect(dialog?.querySelector('.docs-playground-popup__canvas')?.getAttribute('style'))
			.toContain(`width: ${1200 - PLAYGROUND_POPUP_SCREEN_GAP * 2}px`);
		expect(dialog?.querySelector('.docs-playground-popup__canvas')?.getAttribute('style'))
			.toContain(`height: ${800 - PLAYGROUND_POPUP_SCREEN_GAP - PLAYGROUND_POPUP_HEADER_HEIGHT}px`);
		expect(dialog?.querySelector('.sandbox')).toBeTruthy();
		expect(dialog?.querySelector('[data-action="edit"]')).toBeTruthy();
		expect(dialog?.querySelector('[data-action="close-popup"]')).toBeTruthy();
		expect(dialog?.querySelector('[data-action="open-popup"]')).toBeNull();
		const popupActions = Array.from(
			dialog!.querySelectorAll('.docs-playground__tools [data-action]')
		).map(item => (item as HTMLElement).dataset.action);
		expect(popupActions.at(-1)).toBe('close-popup');
		expect(wrapper.find('.sandbox').element).toBe(inlineSandbox);
		expect(wrapper.findAllComponents({ name: 'Sandbox' })).toHaveLength(1);
		expect(document.body.querySelectorAll('.sandbox')).toHaveLength(2);
		expect(useStore).toHaveBeenCalledTimes(1);

		dialog!.querySelector<HTMLButtonElement>('[data-action="refresh"]')!.click();
		window.dispatchEvent(new Event('resize'));
		await nextTick();

		dialog!.querySelector<HTMLButtonElement>('[data-action="edit"]')!.click();
		await nextTick();
		expect(popup).toHaveBeenCalledTimes(1);

		wrapper.unmount();
	});

	it('only closes the popup that the unmounted or switched playground opened', async () => {
		const first = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>first</template>', views: ['runtime', 'files'] }
		});
		const second = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>second</template>' }
		});
		const popupCount = () => document.body.querySelectorAll('.docs-playground-popup').length;

		await first.find('[data-action="open-popup"]').trigger('click');
		await nextTick();
		await second.find('[data-action="open-popup"]').trigger('click');
		await nextTick();
		expect(popupCount()).toBe(1);

		// first 的弹窗已被 second 替换：切换视图不能关掉 second 的弹窗。
		await first.find('.docs-playground__view:not(.is-active)').trigger('click');
		await nextTick();
		expect(popupCount()).toBe(1);
		first.unmount();
		await nextTick();
		expect(popupCount()).toBe(1);

		document.body.querySelector<HTMLButtonElement>('.docs-playground-popup [data-action="close-popup"]')!.click();
		await nextTick();
		expect(popupCount()).toBe(0);
		await second.find('[data-action="open-popup"]').trigger('click');
		await nextTick();
		expect(popupCount()).toBe(1);

		second.unmount();
		await nextTick();
		expect(popupCount()).toBe(0);
	});

	it('keeps the popup open on Escape while the editor is visible', async () => {
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

		const wrapper = mountPlayground({
			attachTo: document.body,
			props: { modelValue: '<template>escape</template>' }
		});
		await wrapper.find('[data-action="open-popup"]').trigger('click');
		await nextTick();
		expect(document.body.querySelector('.docs-playground-popup')).toBeTruthy();

		const editor = document.createElement('div');
		editor.className = 'docs-playground-editor__wrapper';
		Object.assign(editor.style, { position: 'fixed', width: '120px', height: '80px' });
		document.body.appendChild(editor);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await nextTick();
		expect(document.body.querySelector('.docs-playground-popup')).toBeTruthy();

		editor.remove();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await nextTick();
		expect(document.body.querySelector('.docs-playground-popup')).toBeNull();

		wrapper.unmount();
	});

	it('sizes the popup canvas from a fixed viewport and hides the control in styleless mode', async () => {
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

		const wrapper = mountPlayground({
			attachTo: document.body,
			props: {
				modelValue: '<template>fixed popup</template>',
				viewport: [375, 667]
			}
		});
		await wrapper.find('[data-action="open-popup"]').trigger('click');
		await nextTick();

		const dialog = document.body.querySelector('.docs-playground-popup');
		expect(dialog?.querySelector('.docs-playground-popup__shell')?.getAttribute('style'))
			.toContain('width: 375px');
		expect(dialog?.querySelector('.docs-playground-popup__shell')?.getAttribute('style'))
			.toContain('height: 667px');
		expect(dialog?.querySelector('.docs-playground-popup__canvas')?.getAttribute('style'))
			.toContain('width: 375px');
		expect(dialog?.querySelector('.docs-playground-popup__canvas')?.getAttribute('style'))
			.toContain('height: 667px');

		dialog!.querySelector<HTMLButtonElement>('[data-action="close-popup"]')!.click();
		await nextTick();
		expect(document.body.querySelector('.docs-playground-popup')).toBeNull();

		const styleless = mountPlayground({
			props: { modelValue: '<template>styleless</template>', styleless: true }
		});
		expect(styleless.find('[data-action="open-popup"]').exists()).toBe(false);
		styleless.unmount();
		wrapper.unmount();
	});

	it('creates the iframe store and sandbox only after the preview nears the viewport', async () => {
		const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
		vi.stubGlobal('IntersectionObserver', class {
			constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
				observers.push(callback);
			}

			observe() {}

			disconnect() {}
		});
		try {
			const wrapper = mountPlayground({ props: { modelValue: '<template>lazy</template>' } });
			expect(observers).toHaveLength(1);
			expect(useStore).not.toHaveBeenCalled();
			expect(wrapper.find('.sandbox').exists()).toBe(false);

			observers[0]([{ isIntersecting: true }]);
			await nextTick();
			await nextTick();
			expect(useStore).toHaveBeenCalledTimes(1);
			expect(wrapper.find('.sandbox').exists()).toBe(true);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('orders views, lazily creates the sandbox and retains it after switching', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'App.vue': '<template>app</template>' },
				entry: 'App.vue',
				views: ['files', 'runtime']
			}
		});
		expect(useStore).not.toHaveBeenCalled();
		const buttons = wrapper.findAll('.docs-playground__view');
		expect(buttons.map(item => item.attributes('aria-label'))).toEqual(['Runtime preview', 'File preview']);
		expect(buttons.map(item => item.text())).toEqual(['Preview', 'Code']);
		expect(buttons[1].classes()).toContain('is-active');
		expect(wrapper.find('.sandbox').exists()).toBe(false);
		expect(wrapper.find('.docs-playground__header').exists()).toBe(true);
		expect(wrapper.find('.docs-playground-files__actions').exists()).toBe(false);
		expect(wrapper.find('[data-action="refresh"]').exists()).toBe(false);
		expect(wrapper.find('.docs-playground__header .docs-playground__views').exists()).toBe(true);

		await buttons[0].trigger('click');
		expect(useStore).toHaveBeenCalledTimes(1);
		expect(wrapper.find('.sandbox').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__header').exists()).toBe(true);
		expect(wrapper.find('[data-action="refresh"]').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__header .docs-playground__views').exists()).toBe(true);
		await buttons[1].trigger('click');
		expect(wrapper.find('.sandbox').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__preview').isVisible()).toBe(false);
		expect(wrapper.find('[data-action="edit"]').exists()).toBe(false);
	});

	it('normalizes and reacts to external views', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'App.vue': '<template>app</template>' },
				views: ['invalid', 'files', 'files']
			}
		});
		expect(wrapper.find('.docs-playground-files').isVisible()).toBe(true);
		expect(wrapper.find('.docs-playground__views').exists()).toBe(false);

		await wrapper.setProps({ views: [] });
		await nextTick();
		expect(wrapper.find('.sandbox').exists()).toBe(true);
		expect(wrapper.find('.docs-playground-files').exists()).toBe(false);
	});

	it('destroys a removed runtime and recreates it only when selected', async () => {
		const wrapper = mountPlayground({
			props: {
				files: { 'App.vue': '<template>app</template>' },
				views: ['runtime', 'files']
			}
		});
		expect(wrapper.find('.sandbox').exists()).toBe(true);

		await wrapper.setProps({ views: ['files'] });
		expect(wrapper.find('.sandbox').exists()).toBe(false);

		await wrapper.setProps({ views: ['files', 'runtime'] });
		expect(wrapper.find('.sandbox').exists()).toBe(false);
		await wrapper.findAll('.docs-playground__view')[0].trigger('click');
		expect(wrapper.find('.sandbox').exists()).toBe(true);
	});

	it('lays code and preview side by side when mobile is enabled', async () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template><p>mobile</p></template>',
				title: '移动端',
				mobile: 480,
				expandable: true,
				views: ['runtime', 'files'],
				previewVariables: [{
					name: '--rem',
					label: 'rem',
					values: ['auto', '0.5px'],
					default: '0.5px'
				}]
			},
			attachTo: document.body
		});
		expect(wrapper.classes()).toContain('docs-playground--mobile');
		expect(wrapper.find('.docs-playground__split').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__code').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__stage .sandbox').exists()).toBe(true);
		expect(wrapper.find('.docs-playground__views').exists()).toBe(false);
		expect(wrapper.find('[data-action="expand-preview"]').exists()).toBe(false);
		expect(wrapper.find('.docs-playground__code .scroller').exists()).toBe(true);
		const style = wrapper.attributes('style') || '';
		expect(style).toContain('--docs-playground-mobile-max-height: 480px');
		expect(style).toContain('--docs-playground-preview-width: 375px');
		const previewOptions = wrapper.findComponent({ name: 'Sandbox' }).props('previewOptions');
		expect(previewOptions.customCode.useCode).toContain('Scroller');
		expect(previewOptions.headHTML).toContain('docs-playground-preview-scroll');

		await nextTick();
		const iframe = wrapper.get('iframe').element as HTMLIFrameElement;
		const root = iframe.contentDocument?.documentElement;
		expect(root?.style.getPropertyValue('--rem')).toBe('0.5px');
		expect(root?.style.getPropertyValue('--vc-rem')).toBe('var(--rem)');
		await wrapper.get('[data-value="auto"]').trigger('click');
		expect(root?.style.getPropertyValue('--rem')).toBe('');
		expect(root?.style.getPropertyValue('--vc-rem')).toBe('');
		wrapper.unmount();
	});

	it('keeps mobile previews clear of the rounded frame by default', async () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>inset</template>',
				mobile: true
			}
		});
		const previewStyle = () => wrapper.find('.docs-playground__preview').attributes('style');
		expect(previewStyle()).toContain('padding: 12px 0px');
		await wrapper.setProps({ previewInset: 0 });
		expect(previewStyle()).toContain('padding: 0px');
		await wrapper.setProps({ previewInset: [20, 4] });
		expect(previewStyle()).toContain('padding: 20px 4px');
		await wrapper.setProps({ previewInset: undefined, mobile: undefined });
		expect(previewStyle()).toContain('padding: 0px');
		wrapper.unmount();
	});

	it('uses the viewport width for the mobile preview column', () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>width</template>',
				mobile: true,
				viewport: 320
			}
		});
		expect(wrapper.attributes('style')).toContain('--docs-playground-mobile-max-height: 640px');
		expect(wrapper.attributes('style')).toContain('--docs-playground-preview-width: 320px');
	});

	it('writes local mobile variables onto the preview mount', async () => {
		const wrapper = mountPlayground({
			attachTo: document.body,
			props: {
				local: true,
				mobile: true,
				modelValue: '<template><p class="local-mobile">local</p></template>',
				previewVariables: [{
					name: '--rem',
					values: ['auto', '0.5px'],
					default: '0.5px'
				}]
			}
		});
		const previewRoot = wrapper.get('[data-playground-scope]');
		expect(previewRoot.attributes('style')).toContain('--rem: 0.5px');
		expect(previewRoot.attributes('style')).toContain('--vc-rem: var(--rem)');
		expect(wrapper.find('.docs-playground__stage .docs-playground-local__overlay').exists()).toBe(true);
		await wrapper.get('[data-value="auto"]').trigger('click');
		const style = previewRoot.attributes('style') || '';
		expect(style).toContain('100cqw');
		expect(style).not.toContain('--rem:');
		expect(wrapper.find('.docs-playground__code .scroller').exists()).toBe(true);
		wrapper.unmount();
	});

	it('shows value labels in the variable bar and applies configured links', async () => {
		const wrapper = mountPlayground({
			attachTo: document.body,
			props: {
				local: true,
				mobile: true,
				modelValue: '<template><p>labels</p></template>',
				previewVariableLinks: [{ source: '--unit', target: '--lib-unit' }],
				previewVariables: [{
					name: '--unit',
					values: ['auto', { label: '375', value: '0.5px' }, { label: '480', value: '0.64px' }],
					default: '0.5px'
				}]
			}
		});
		const options = wrapper.findAll('[data-name="--unit"]');
		expect(options.map(item => item.text())).toEqual(['auto', '375', '480']);
		expect(options[1].attributes('aria-checked')).toBe('true');
		const previewRoot = wrapper.get('[data-playground-scope]');
		expect(previewRoot.attributes('style')).toContain('--lib-unit: var(--unit)');
		expect(previewRoot.attributes('style')).not.toContain('--vc-rem');
		await options[2].trigger('click');
		expect(previewRoot.attributes('style')).toContain('--unit: 0.64px');
		wrapper.unmount();
	});

	it('ignores the mobile layout when styleless', () => {
		const wrapper = mountPlayground({
			props: {
				modelValue: '<template>styleless</template>',
				styleless: true,
				mobile: true
			}
		});
		expect(wrapper.find('.docs-playground--mobile').exists()).toBe(false);
		expect(wrapper.find('.docs-playground__split').exists()).toBe(false);
	});

	it('marks a narrow mobile playground from its own width', async () => {
		const original = globalThis.ResizeObserver;
		class Observer {
			constructor(private readonly callback: ResizeObserverCallback) {}

			observe(target: Element) {
				Object.defineProperty(target, 'clientWidth', { configurable: true, value: 480 });
				this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
			}

			disconnect() {}

			unobserve() {}
		}
		globalThis.ResizeObserver = Observer as unknown as typeof ResizeObserver;
		const wrapper = mountPlayground({
			props: { modelValue: '<template>narrow</template>', mobile: true }
		});
		await nextTick();
		expect(wrapper.classes()).toContain('docs-playground--narrow');
		globalThis.ResizeObserver = original;
		wrapper.unmount();
	});

	it('shows an invalid explicit entry', () => {
		const wrapper = mountPlayground({
			props: { files: { 'App.vue': 'app' }, entry: 'missing.js' }
		});
		expect(wrapper.find('.docs-playground__error').text()).toContain('missing.js');
	});
});
