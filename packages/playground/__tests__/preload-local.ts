/**
 * 本地预览的第一次编译会动态加载浏览器版 Vue 编译器。
 * 全量并行时这一步经常超过 waitFor 的默认 1 秒，先在用例开始前完成加载。
 */
export const preloadLocalPlayground = async () => {
	const sfc = await import('../src/core/runtime/local/compile/sfc');
	await Promise.all([
		sfc.loadCompiler(),
		import('../src/core/runtime/local/local-sandbox.vue'),
		import('../src/core/runtime/local/compile'),
		import('../src/core/runtime/local/linker'),
		import('../src/core/runtime/local/modules'),
		import('../src/core/runtime/local/compile/files'),
		import('../src/core/runtime/local/remote'),
		// iframe 运行时按需加载；预先加载后 Runtime 与弹窗可同步创建 store 并挂载 Sandbox。
		import('../src/core/runtime/repl-loader').then(module => module.loadReplRuntime())
	]);
};
