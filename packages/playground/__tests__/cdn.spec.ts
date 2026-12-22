// @vitest-environment jsdom

import { cdnModuleName, createBuiltinImports, createBuiltinStyles, createCdnResolver, resolveCdnURL } from '../src/cdn';
import { createRuntimePreviewOptions } from '../src/core/store';
import { createRuntimeStore } from '../src/core/repl-store';
import { createRemoteLoader } from '../src/core/runtime/local/remote';
import { loadSass, setSassLoader } from '../src/core/scss';

const jsdelivr = 'https://cdn.jsdelivr.net/npm/';
const unpkg = 'https://esm.unpkg.com/';

describe('CDN address resolution', () => {
	afterEach(() => {
		delete (window as Partial<Window>).$docs;
		vi.unstubAllGlobals();
	});

	it.each([
		[`${jsdelivr}@scope/widget@1.2.3/+esm?target=es2022#entry`, unpkg, `${unpkg}@scope/widget@1.2.3?target=es2022#entry`],
		['https://unpkg.com/widget@2.0.0', jsdelivr, `${jsdelivr}widget@2.0.0/+esm`],
		[`${unpkg}widget@2.0.0`, jsdelivr, `${jsdelivr}widget@2.0.0/+esm`],
		[`${unpkg}@scope/widget@2.0.0/feature`, jsdelivr, `${jsdelivr}@scope/widget@2.0.0/feature/+esm`],
		[`${unpkg}widget@2.0.0/dist/index.js`, jsdelivr, `${jsdelivr}widget@2.0.0/dist/index.js/+esm`],
		[`${unpkg}@scope/widget@2.0.0/dist/index.css?theme=dark`, jsdelivr, `${jsdelivr}@scope/widget@2.0.0/dist/index.css?theme=dark`],
		// esm.unpkg 会改写原样文件里的裸导入，显式脚本改由 unpkg.com 按字面路径提供。
		[`${jsdelivr}vue/dist/vue.runtime.esm-browser.js`, unpkg, 'https://unpkg.com/vue/dist/vue.runtime.esm-browser.js'],
		[`${jsdelivr}@scope/widget@1.2.3/dist/index.mjs?v=1#entry`, unpkg, 'https://unpkg.com/@scope/widget@1.2.3/dist/index.mjs?v=1#entry'],
		[`${jsdelivr}@scope/widget@1.2.3/dist/index.css`, unpkg, `${unpkg}@scope/widget@1.2.3/dist/index.css`],
		['https://unpkg.com/widget@2.0.0/dist/child.js', unpkg, 'https://unpkg.com/widget@2.0.0/dist/child.js'],
		[`${unpkg}widget@2.0.0/es2022/widget.mjs`, unpkg, `${unpkg}widget@2.0.0/es2022/widget.mjs`]
	])('converts %s to the selected node', (url, cdn, expected) => {
		expect(resolveCdnURL(url, undefined, { runtime: { cdn } })).toBe(expected);
	});

	it('pins built-in vc assets to the legacy single-file build with a version range', () => {
		const imports = createBuiltinImports();
		// 浏览器原生 ESM 无法处理按需产物中的 CSS import，沙箱固定使用 legacy + 完整样式。
		expect(imports['@deot/vc-components']).toBe(`${jsdelivr}@deot/vc-components@%5E1.4.0/dist/index.legacy.js`);
		expect(imports['@deot/vc']).toBe(`${jsdelivr}@deot/vc@%5E1.4.0/dist/index.js`);
		expect(imports['@deot/vc-shared']).toBe(`${jsdelivr}@deot/vc-shared@%5E1.4.0/dist/index.js`);
		expect(imports['@deot/helper']).toBe(`${jsdelivr}@deot/helper@%5E1.2.0/dist/index.js`);
		expect(imports['@deot/helper-resize']).toBe(`${jsdelivr}@deot/helper-resize@%5E1.2.0/dist/index.js`);
		expect(imports['@deot/helper-wheel']).toBe(`${jsdelivr}@deot/helper-wheel@%5E1.2.0/dist/index.js`);
		expect(imports['@deot/helper-shared']).toBe(`${jsdelivr}@deot/helper-shared@%5E1.2.0/dist/index.js`);
		expect(imports['normalize-wheel']).toBeUndefined();
		// 覆盖配置使用的资源键保持不带版本。
		expect(createBuiltinStyles()['@deot/vc-components/dist/index.style.css'])
			.toBe(`${jsdelivr}@deot/vc-components@%5E1.4.0/dist/index.style.css`);
		expect(createBuiltinImports('https://cdn.example.test/npm/')['@deot/vc-components'])
			.toBe('https://cdn.example.test/npm/@deot/vc-components@%5E1.4.0/dist/index.legacy.js');
	});

	it('keeps built-in vc scripts untransformed on ESM UNPKG so their bare imports use the import map', () => {
		const imports = createBuiltinImports();
		const config = { runtime: { cdn: unpkg } };
		expect(resolveCdnURL(imports['@deot/vc-components'], undefined, config))
			.toBe('https://unpkg.com/@deot/vc-components@%5E1.4.0/dist/index.legacy.js');
		expect(resolveCdnURL(imports['@deot/vc'], undefined, config))
			.toBe('https://unpkg.com/@deot/vc@%5E1.4.0/dist/index.js');
		expect(resolveCdnURL(imports['@deot/helper'], undefined, config))
			.toBe('https://unpkg.com/@deot/helper@%5E1.2.0/dist/index.js');
		expect(resolveCdnURL(imports.vue, undefined, config))
			.toBe('https://unpkg.com/vue/dist/vue.runtime.esm-browser.js');
		// ESM 转换入口与样式仍使用 esm.unpkg。
		expect(resolveCdnURL(imports['lodash-es'], undefined, config)).toBe(`${unpkg}lodash-es`);
		expect(resolveCdnURL(createBuiltinStyles()['@deot/vc-components/dist/index.style.css'], undefined, config))
			.toBe(`${unpkg}@deot/vc-components@%5E1.4.0/dist/index.style.css`);
		expect(resolveCdnURL(imports['@deot/vc-components'], undefined, { runtime: { cdn: 'https://unpkg.com' } }))
			.toBe('https://unpkg.com/@deot/vc-components@%5E1.4.0/dist/index.legacy.js');
		expect(cdnModuleName(`${jsdelivr}@deot/vc@%5E1.4.0/+esm`)).toBe('@deot/vc');
		expect(cdnModuleName(`${jsdelivr}@deot/helper@%5E1.2.0/+esm`)).toBe('@deot/helper');
	});

	it.each(['client', 'locale', 'markdown', 'playground', 'renderer', 'theme'])('uses the explicit JS entry for docs-%s on UNPKG', (name) => {
		const asset = `@deot/docs-${name}@1.1.8`;
		const cdn = vi.fn(({ url }: { url: string }) => url);
		const config = { runtime: { cdn: unpkg }, resolve: { cdn } };
		const expected = `${unpkg}${asset}/dist/index.js?target=es2022#entry`;
		expect(resolveCdnURL(`${jsdelivr}${asset}/+esm?target=es2022#entry`, undefined, config)).toBe(expected);
		expect(resolveCdnURL(`${unpkg}${asset}?target=es2022#entry`, undefined, config)).toBe(expected);
		expect(cdn).toHaveBeenNthCalledWith(1, { url: expected });
		expect(cdnModuleName(expected)).toBe(`@deot/docs-${name}`);
	});

	it('applies the hook after builtin conversion and retains a custom final address', () => {
		const cdn = vi.fn(({ url }: { url: string }) => `https://private.test/?source=${encodeURIComponent(url)}`);
		const url = `${jsdelivr}sass/+esm`;
		expect(resolveCdnURL(url, jsdelivr, { runtime: { cdn: unpkg }, resolve: { cdn } }))
			.toBe(`https://private.test/?source=${encodeURIComponent(`${unpkg}sass`)}`);
		expect(cdn).toHaveBeenCalledExactlyOnceWith({ url: `${unpkg}sass` });
	});

	it.each([null, undefined, ''])('retains builtin conversion when the hook returns %s', (value) => {
		expect(resolveCdnURL(`${jsdelivr}sass/+esm`, undefined, {
			runtime: { cdn: unpkg }, resolve: { cdn: () => value }
		})).toBe(`${unpkg}sass`);
	});

	it('leaves local and unrelated sources intact and still offers them to the hook', () => {
		const cdn = vi.fn();
		for (const url of ['/__docs/module/feature', 'https://raw.githubusercontent.com/user/repo/main/App.vue']) {
			expect(resolveCdnURL(url, unpkg, { resolve: { cdn } })).toBe(url);
		}
		expect(cdn).toHaveBeenCalledTimes(2);
	});

	it('memoizes final results so dependency revisits do not invoke the hook again', () => {
		const cdn = vi.fn(({ url }: { url: string }) => `${url}?signed=1`);
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg }, resolve: { cdn } };
		const resolve = createCdnResolver();
		const source = `${jsdelivr}widget/+esm`;
		const result = resolve(source);
		expect(resolve(source)).toBe(result);
		expect(resolve(result)).toBe(result);
		expect(cdn).toHaveBeenCalledTimes(1);
	});

	it('keeps definitions raw while iframe imports, file overrides and CSS use the selected node', async () => {
		const cdn = vi.fn(({ url }: { url: string }) => `${url}?signed=1`);
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg }, resolve: { cdn } };
		const files = {
			'App.vue': `<script setup>import { ready } from 'widget';</script><template>{{ ready }}</template>`,
			'import-map.json': JSON.stringify({ imports: { widget: `${jsdelivr}widget@1.0.0/+esm` } })
		};
		const store = createRuntimeStore(files, 'App.vue', {});
		await vi.waitFor(() => expect(store.files['src/App.vue'].compiled.js).toContain('ready'));
		expect(store.getImportMap().imports?.widget).toBe(`${unpkg}widget@1.0.0?signed=1`);
		expect(store.resourceLinks?.esModuleShims).toContain('https://unpkg.com/es-module-shims@1.5.18/dist/es-module-shims.wasm.js?raw');
		const count = cdn.mock.calls.length;
		store.getImportMap();
		expect(cdn).toHaveBeenCalledTimes(count);
		expect(store.files['import-map.json'].code).toContain(`${jsdelivr}widget@1.0.0/+esm`);
		expect(createBuiltinImports()['lodash-es']).toBe(`${jsdelivr}lodash-es/+esm`);
		expect(Object.values(createBuiltinStyles()).every(url => url.startsWith(jsdelivr))).toBe(true);
		expect(createRuntimePreviewOptions().headHTML).toContain(`${unpkg}@deot/style/dist/index.css?signed=1`);
	});

	it('converts literal HTTP imports and import() in iframe source only once', async () => {
		const cdn = vi.fn(({ url }: { url: string }) => `${url}?signed=1`);
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg }, resolve: { cdn } };
		const store = createRuntimeStore({
			'App.vue': `<script setup>import { value } from '${jsdelivr}qa-absolute/+esm';
			const lazy = () => import('${jsdelivr}qa-lazy/+esm');</script><template>{{ value }}</template>`
		}, 'App.vue', {});
		await vi.waitFor(() => expect(store.files['src/App.vue'].compiled.js).toContain(`${unpkg}qa-absolute?signed=1`));
		expect(store.files['src/App.vue'].compiled.js).toContain(`${unpkg}qa-lazy?signed=1`);
		expect(cdn.mock.calls.filter(([{ url }]) => url.includes('qa-absolute') || url.includes('qa-lazy'))).toHaveLength(2);
	});

	it('routes online Sass through the selected CDN and final hook before importing it', () => {
		setSassLoader();
		const cdn = vi.fn(() => { throw new Error('before Sass import'); });
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg }, resolve: { cdn } };
		expect(loadSass).toThrow('before Sass import');
		expect(cdn).toHaveBeenCalledExactlyOnceWith({ url: `${unpkg}sass` });
	});

	it('resolves local module requests and their transitive imports once without changing the import map', async () => {
		const cdn = vi.fn(({ url }: { url: string }) => `${url}?signed=1`);
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg }, resolve: { cdn } };
		const source = `${jsdelivr}feature@1.0.0/dist/index.js`;
		const imports = { feature: source };
		const fetcher = vi.fn(async (url: string) => ({
			ok: true,
			text: async () => url.includes('/child.js') ? 'export const value = 42;' : `export { value } from './child.js';`
		} as Response));
		vi.stubGlobal('fetch', fetcher);
		const loader = createRemoteLoader(imports, { vue: {}, vueRouter: {} });
		await expect(loader.load(source)).resolves.toMatchObject({ value: 42 });
		expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
			'https://unpkg.com/feature@1.0.0/dist/index.js?signed=1',
			'https://unpkg.com/feature@1.0.0/dist/child.js?signed=1'
		]);
		expect(cdn).toHaveBeenCalledTimes(2);
		expect(imports.feature).toBe(source);
	});

	it('reuses host Vue when an ESM UNPKG dependency refers to its generated build path', async () => {
		window.$docs = { locales: {}, routes: {}, runtime: { mode: 'production', cdn: unpkg } };
		const source = `${jsdelivr}host-test@1.0.0/+esm`;
		const ref = () => 'host-vue';
		const fetcher = vi.fn(async () => ({
			ok: true,
			text: async () => `import { ref } from '${unpkg}vue@3.5.43/es2022/vue.mjs'; export const value = ref();`
		} as Response));
		vi.stubGlobal('fetch', fetcher);
		await expect(createRemoteLoader({ feature: source }, { vue: { ref }, vueRouter: {} }).load(source))
			.resolves.toMatchObject({ value: 'host-vue' });
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it('recognizes package entry URLs from both ESM providers for host module reuse', () => {
		for (const url of [`${jsdelivr}vue@3.5.43/+esm`, `${unpkg}vue@3.5.43`, `${unpkg}vue@3.5.43/es2022/vue.mjs`]) {
			expect(cdnModuleName(url)).toBe('vue');
		}
		expect(cdnModuleName('https://example.com/vue')).toBeNull();
	});
});
