import {
	getCurrentInstance,
	nextTick,
	onBeforeUnmount,
	ref,
	shallowRef,
	watch
} from 'vue';
import type { CSSProperties, Ref } from 'vue';
import type { RendererModuleCatalog } from '../../catalog';
import type {
	RendererDraggableCapability,
	RendererNode,
	RendererSortableCapability
} from '../../types';
import type { RendererStore } from '../../store';
import { RENDERER_WIDGET_MIME } from '../../widget/constants';
import type { RendererCreateTarget } from '../../widget/constants';
import { captureZoomAnchor, restoreZoomAnchor } from './zoom-anchor';

interface FrameCapabilityMap {
	sortable: RendererSortableCapability;
	draggable: RendererDraggableCapability;
}

/**
 * 按画布模式异步加载每个节点的模块能力。延迟模块逐个解析，
 * 单个模块失败只让该节点失去编辑能力；过期的加载结果按代号丢弃。
 * @param props 当前 Frame 的 props。
 * @param props.catalog 模块目录。
 * @param mode 读取 `definition.frames[mode]`。
 * @param blocks 当前画布节点；节点 id 或模块类型变化时重新加载。
 * @returns 节点 id 到能力的映射。
 */
export const useFrameCapabilities = <M extends keyof FrameCapabilityMap>(
	props: { catalog: RendererModuleCatalog },
	mode: M,
	blocks: Readonly<Ref<readonly RendererNode[]>>
) => {
	const capabilities = shallowRef(new Map<string, FrameCapabilityMap[M]>());
	let generation = 0;
	watch(
		() => [
			props.catalog,
			blocks.value.map(node => `${node.id}:${node.module.type}`).join('|')
		] as const,
		async () => {
			const active = ++generation;
			const entries = await Promise.all(blocks.value.map(async (node) => {
				try {
					const definition = await props.catalog.get(node.module.type);
					return [node.id, definition?.frames[mode] as FrameCapabilityMap[M] | undefined] as const;
				} catch {
					// 单个延迟模块不可用时只禁用该节点的编辑能力。
					return [node.id, undefined] as const;
				}
			}));
			if (active !== generation) return;
			capabilities.value = new Map(entries.filter(
				(entry): entry is readonly [string, FrameCapabilityMap[M]] => Boolean(entry[1])
			));
		},
		{ immediate: true }
	);
	if (getCurrentInstance()) {
		onBeforeUnmount(() => {
			generation += 1;
		});
	}
	return {
		capabilities,
		capabilityFor: (id: string) => capabilities.value.get(id)
	};
};

export const getFrameScrollWrapper = (root: HTMLElement | null | undefined) => (
	root?.querySelector<HTMLElement>('.vc-scroller') || null
);

interface FrameZoomOptions {
	store: RendererStore;
	root: Ref<HTMLElement | undefined>;
	scroller: Ref<{ refresh: () => Promise<void> } | undefined>;
	/**
	 * 缩放锚点使用的画布元素。
	 */
	canvas: () => HTMLElement | null;
	/**
	 * 主选中节点元素，缩放时优先保持其屏幕位置。
	 */
	selected: () => HTMLElement | null;
}

/**
 * 两种画布共用的 Scroller 视口与缩放逻辑：读取真实滚动层尺寸、刷新
 * Scroller，以及带锚点的缩放。连续缩放只让最后一次恢复锚点。
 * @param options 画布元素与 Store。
 * @returns 视口尺寸与缩放辅助方法。
 */
export const useFrameZoom = (options: FrameZoomOptions) => {
	const viewportSize = ref({ width: 0, height: 0 });
	let generation = 0;
	const getScrollWrapper = () => getFrameScrollWrapper(options.root.value);
	const syncViewportSize = () => {
		const wrapper = getScrollWrapper();
		if (!wrapper) return;
		viewportSize.value = { width: wrapper.clientWidth, height: wrapper.clientHeight };
	};
	const refreshScroller = async () => {
		try {
			await options.scroller.value?.refresh();
		} catch {
			// @deot/vc Scroller 在内容节点未就绪或已卸载时会读到 null.scrollHeight。
		}
	};
	const handleScaleUpdate = async (value: number) => {
		const active = ++generation;
		const wrapper = getScrollWrapper();
		const anchor = captureZoomAnchor(wrapper, options.canvas(), options.selected());
		options.store.updateViewport({ scale: value });
		await nextTick();
		if (active !== generation) return;
		await refreshScroller();
		await nextTick();
		if (active === generation) restoreZoomAnchor(wrapper, anchor);
	};
	if (getCurrentInstance()) {
		onBeforeUnmount(() => {
			generation += 1;
		});
	}
	return {
		viewportSize,
		getScrollWrapper,
		syncViewportSize,
		refreshScroller,
		handleScaleUpdate
	};
};

/**
 * 画布外层视口样式：内容按缩放后尺寸撑开，四周保留 `pad` 屏幕像素。
 * @param viewportWidth Scroller 可视宽度。
 * @param width 缩放后的画布宽。
 * @param height 缩放后的画布高。
 * @param pad 四周留白。
 * @returns 视口样式。
 */
export const frameViewportStyle = (
	viewportWidth: number,
	width: number,
	height: number,
	pad: number
): CSSProperties => ({
	boxSizing: 'border-box',
	width: `${Math.max(viewportWidth, width + pad * 2)}px`,
	height: `${height + pad * 2}px`,
	padding: `${pad}px`
});

export const isWidgetDrag = (event: DragEvent) => (
	Array.from(event.dataTransfer?.types || []).includes(RENDERER_WIDGET_MIME)
);

/**
 * 读取组件库拖入的创建载荷。非 Renderer 拖拽或损坏数据返回 undefined，
 * 交给浏览器默认处理。
 * @param event drop 事件。
 * @returns 创建目标。
 */
export const parseWidgetDrop = (event: DragEvent): RendererCreateTarget | undefined => {
	const source = event.dataTransfer?.getData(RENDERER_WIDGET_MIME);
	if (!source) return undefined;
	try {
		const payload = JSON.parse(source) as RendererCreateTarget | null;
		return payload && typeof payload === 'object' && typeof payload.type === 'string'
			? payload
			: undefined;
	} catch {
		return undefined;
	}
};
