import type { Component } from 'vue';

/** iframe 模式才需要的运行时：@vue/repl 的 Sandbox 与基于它的 store 工厂。 */
export interface ReplRuntime {
	Sandbox: Component;
	createRuntimeStore: typeof import('../repl-store').createRuntimeStore;
	createReplFile: typeof import('../repl-store').createReplFile;
}

let loaded: ReplRuntime | null = null;
let task: Promise<ReplRuntime> | null = null;

/**
 * 已加载时同步返回，供后续预览直接挂载，不再多等一个微任务。
 * @returns 已加载的 iframe 运行时；尚未加载时为 null。
 */
export const getLoadedReplRuntime = () => loaded;

/**
 * 按需加载 iframe 运行时。@vue/repl 会带上 SFC 编译器，只在 `local: false` 的预览真正显示时才加载。
 * @returns 全页共享的一次加载结果；失败后允许重试。
 */
export const loadReplRuntime = () => task ??= Promise.all([
	import('@vue/repl'),
	import('../repl-store')
]).then(([repl, store]) => (loaded = {
	Sandbox: repl.Sandbox,
	createRuntimeStore: store.createRuntimeStore,
	createReplFile: store.createReplFile
})).catch((error) => {
	task = null;
	throw error;
});
