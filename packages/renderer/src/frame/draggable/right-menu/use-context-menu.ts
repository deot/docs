import { getCurrentInstance, onBeforeUnmount } from 'vue';
import { Message } from '@deot/vc';
import type { Translator } from '@deot/docs-locale';
import type { RendererDraggableNode, RendererModuleContext } from '../../../types';
import type { RendererStore } from '../../../store';
import { isRendererSelectionModule } from '../../../modules/shared/selection';
import type { Point } from '../geometry';
import { RENDERER_RIGHT_MENU, type RendererRightMenuAction } from './constants';
import { createRightMenuPortal } from './index';

interface ContextMenuOptions {
	store: RendererStore;
	context: () => RendererModuleContext;
	t: Translator;
	/**
	 * 把点击到的节点 id 解析成画布实际操作的节点（组成员解析到组）。
	 */
	resolveNode: (id: string) => RendererDraggableNode | undefined;
	toCanvasPoint: (event: MouseEvent) => Point;
}

const LAYER_ACTIONS = {
	[RENDERER_RIGHT_MENU.TOP]: 'top',
	[RENDERER_RIGHT_MENU.BOTTOM]: 'bottom',
	[RENDERER_RIGHT_MENU.UP]: 'up',
	[RENDERER_RIGHT_MENU.DOWN]: 'down'
} as const;

/**
 * 根据节点类型给出右键菜单项。组节点没有上移、下移，多出“解组”。
 * @param node 右键命中的节点；空白处为 null。
 * @param hasClipboard 是否可以粘贴。
 * @returns 菜单项。
 */
export const rendererContextMenuItems = (
	node: RendererDraggableNode | null,
	hasClipboard: boolean
): RendererRightMenuAction[] => {
	const paste = hasClipboard ? [RENDERER_RIGHT_MENU.PASTE] as const : [];
	if (!node) return [...paste];
	if (isRendererSelectionModule(node.module.type)) {
		return [
			RENDERER_RIGHT_MENU.TOP,
			RENDERER_RIGHT_MENU.BOTTOM,
			RENDERER_RIGHT_MENU.DELETE,
			RENDERER_RIGHT_MENU.SELECTION,
			RENDERER_RIGHT_MENU.LOCK,
			RENDERER_RIGHT_MENU.COPY,
			...paste
		];
	}
	return [
		RENDERER_RIGHT_MENU.TOP,
		RENDERER_RIGHT_MENU.BOTTOM,
		RENDERER_RIGHT_MENU.UP,
		RENDERER_RIGHT_MENU.DOWN,
		RENDERER_RIGHT_MENU.DELETE,
		RENDERER_RIGHT_MENU.LOCK,
		RENDERER_RIGHT_MENU.COPY,
		...paste
	];
};

/**
 * 自由画布右键菜单：弹出菜单并把选中的动作翻译成 Store 命令。
 * @param options Store、上下文与坐标换算。
 * @returns contextmenu 事件处理器。
 */
export const useFrameContextMenu = (options: ContextMenuOptions) => {
	const { store, t } = options;
	let portal: ReturnType<typeof createRightMenuPortal> | undefined;
	let leaf: { destroy?: () => void } | undefined;

	const apply = (action: RendererRightMenuAction, node: RendererDraggableNode | undefined, event: MouseEvent) => {
		if (action === RENDERER_RIGHT_MENU.PASTE) {
			store.pasteClipboard(options.toCanvasPoint(event));
			return;
		}
		if (!node) return;
		if (action === RENDERER_RIGHT_MENU.COPY) {
			store.select(node.id);
			store.copySelection();
		} else if (action === RENDERER_RIGHT_MENU.DELETE) {
			store.removeNode(node.id);
		} else if (action === RENDERER_RIGHT_MENU.SELECTION) {
			store.ungroupNode(node.id);
		} else if (action === RENDERER_RIGHT_MENU.LOCK) {
			store.setLocked(node.id, !node.locked);
		} else if (action in LAYER_ACTIONS) {
			const direction = LAYER_ACTIONS[action as keyof typeof LAYER_ACTIONS];
			const moved = store.applyLayer(node.id, direction);
			if (!moved && (direction === 'top' || direction === 'bottom')) {
				Message.warning(direction === 'top'
					? t('renderer.canvas.alreadyTop')
					: t('renderer.canvas.alreadyBottom'));
			}
		}
	};
	const nodeFromEvent = (event: MouseEvent, nodeId?: string) => {
		if (nodeId) return options.resolveNode(nodeId);
		const element = event.target;
		if (!(element instanceof Element)) return undefined;
		const id = element.closest<HTMLElement>('[data-renderer-node-id]')?.dataset.rendererNodeId;
		return id ? options.resolveNode(id) : undefined;
	};
	const handleContextMenu = async (event: MouseEvent, nodeId?: string) => {
		const node = nodeFromEvent(event, nodeId);
		if (node) store.select(node.id);
		else if (!store.hasClipboard) return;
		const items = rendererContextMenuItems(node || null, store.hasClipboard);
		if (!items.length) return;
		portal ||= createRightMenuPortal();
		const context = options.context();
		try {
			const current = portal.popup({
				event,
				items,
				locked: Boolean(node?.locked),
				locale: context.locale,
				theme: context.theme
			}, {
				el: document.body,
				fragment: true,
				leaveDelay: 0
			});
			leaf = current;
			apply(await current as RendererRightMenuAction, node, event);
		} catch {
			// 点空白关闭菜单不属于编辑错误。
		} finally {
			leaf = undefined;
		}
	};
	if (getCurrentInstance()) {
		onBeforeUnmount(() => leaf?.destroy?.());
	}
	return { handleContextMenu };
};
