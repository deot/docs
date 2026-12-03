import { ref, unref } from 'vue';
import { File as ReplFile, useStore } from '@vue/repl';
import { createCdnResolver } from '../cdn';
import { NEW_SFC_CODE } from '../constants';
import { filterSafeHrefs } from '../import-map';
import type { PlaygroundFiles, PlaygroundOptions } from '../types';
import { bindPlaygroundScss, whenSassReady } from './scss';
import { bindReplModules, resolveReplImports } from './repl-modules';
import { collectBareSpecifiers } from './runtime/local/compile/files';
import { createRuntimeImports, toReplFilename } from './store';

// iframe Sandbox 专用：@vue/repl 与 SFC 编译器只在 local: false 时按需加载。

export const createReplFile = (filename: string, code: string) => {
	const replFilename = toReplFilename(filename);
	return new ReplFile(replFilename, code);
};

export const createRuntimeStore = (
	files: PlaygroundFiles,
	entry: string,
	options: PlaygroundOptions
) => {
	// @vue/repl 的 JSX 分块会读取宿主页 process.env，保留宿主已有对象和值。
	const host = globalThis as { process?: { env?: Record<string, string | undefined> } };
	const replProcess = host.process ??= {};
	replProcess.env ??= {};
	const { cdnURL, builtinImportMap, ...storeOptions } = options;
	// isolate 只影响 local 模块共享，不是 @vue/repl 的 store 选项。
	delete storeOptions.isolate;
	const replFiles = ref<Record<string, ReplFile>>(Object.fromEntries(
		Object.entries(files).map(([filename, code]) => {
			const file = createReplFile(filename, code);
			return [file.filename, file];
		})
	));
	// REPL 初始化会先读取 import map，再合并内置地址；文件必须提前存在。
	replFiles.value['import-map.json'] ??= new ReplFile('import-map.json', '{}');
	const mainFile = ref(toReplFilename(entry));
	const activeFilename = ref(toReplFilename(entry));
	const imports = createRuntimeImports(cdnURL, builtinImportMap);
	const resolve = createCdnResolver(cdnURL);
	const resourceLinks = unref(storeOptions.resourceLinks);
	const store = useStore({
		...storeOptions,
		resourceLinks: ref({
			...resourceLinks,
			esModuleShims: resolve(resourceLinks?.esModuleShims
				|| 'https://cdn.jsdelivr.net/npm/es-module-shims@1.5.18/dist/es-module-shims.wasm.js?raw')
		}),
		files: replFiles,
		mainFile,
		activeFilename,
		builtinImportMap: ref({
			...builtinImportMap,
			imports
		}),
		template: ref({
			welcomeSFC: files[entry],
			newSFC: NEW_SFC_CODE
		})
	});
	bindPlaygroundScss(store);
	const setFiles = store.setFiles.bind(store);
	store.setFiles = (nextFiles, nextEntry) => setFiles({
		'import-map.json': store.files['import-map.json'].code,
		...nextFiles
	}, nextEntry);
	const getImportMap = store.getImportMap.bind(store);
	bindReplModules(store, getImportMap, resolve);
	store.getImportMap = () => {
		const map = getImportMap();
		const convert = (items: Record<string, string | undefined> = {}) => Object.fromEntries(
			Object.entries(items).filter((item): item is [string, string] => typeof item[1] === 'string')
				.map(([id, url]) => [id, resolve(url)])
		);
		return {
			...map,
			imports: convert(map.imports),
			scopes: map.scopes && Object.fromEntries(Object.entries(map.scopes)
				.map(([scope, items]) => [resolve(scope), convert(items)]))
		};
	};
	whenSassReady(files, () => {
		const specifiers = collectBareSpecifiers(files, Object.keys(files));
		if (!specifiers.length) {
			store.init();
			return;
		}
		store.loading = true;
		const currentImports = { ...imports, ...filterSafeHrefs(getImportMap().imports) };
		void resolveReplImports(currentImports, specifiers, resolve).then((resolved) => {
			if (Object.keys(resolved).length !== Object.keys(currentImports).length) store.setImportMap({ imports: resolved }, true);
			store.init();
		}).catch((error) => { store.errors.push(error); }).finally(() => { store.loading = false; });
	});
	return store;
};
