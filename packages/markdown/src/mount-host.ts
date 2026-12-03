import { Teleport, createApp, defineComponent, h, onErrorCaptured, shallowRef } from 'vue';
import type { App, VNode } from 'vue';

interface MountEntry {
	key: number;
	target: HTMLElement;
	render: () => VNode;
}

/**
 * 单个挂载项的错误边界：子树出错时只隐藏自己，同一应用里的其它组件继续工作。
 */
const MountBoundary = defineComponent({
	name: 'DocsMarkdownMountBoundary',
	setup(_, { slots }) {
		const failed = shallowRef(false);
		onErrorCaptured((error) => {
			console.error('[docs-markdown] 组件渲染失败', error);
			failed.value = true;
			return false;
		});
		return () => (failed.value ? null : slots.default?.());
	}
});

export interface MarkdownMountHost {
	/** 宿主应用；随 Markdown 根节点清理一起卸载。 */
	app: App;
	/**
	 * 把组件渲染进 `target`（Teleport 追加到其末尾）。
	 * @param target 正文里的挂载点。
	 * @param render 返回组件 vnode。
	 */
	add: (target: HTMLElement, render: () => VNode) => void;
}

/**
 * Markdown 根节点内所有交互组件（tabs 导航、Playground、代码块）共用的一个应用。
 * 每个组件通过 Teleport 渲染到各自的挂载点，并各自带错误边界。
 * @returns 挂载宿主。
 */
export const createMountHost = (): MarkdownMountHost => {
	const entries = shallowRef<MountEntry[]>([]);
	let seed = 0;
	const app = createApp({
		name: 'DocsMarkdownMountHost',
		render: () => entries.value.map(({ key, target, render }) => h(
			Teleport,
			{ key, to: target },
			// Teleport 的子节点必须是数组，单个 vnode 会被当作插槽对象。
			[h(MountBoundary, null, { default: render })]
		))
	});
	app.mount(document.createElement('div'));
	return {
		app,
		add: (target, render) => {
			entries.value = [...entries.value, { key: seed++, target, render }];
		}
	};
};
