import type {
	RendererDocument,
	RendererNode,
	RendererPlacement,
	RendererSortableAppearance
} from '../types';
import { cloneRendererValue } from '../validate';
import type { HistoryStack } from './history';
import {
	cloneDocument,
	findNode,
	findNodeIndex,
	isDraggableNode,
	type WritableRendererDocument
} from './document';
import type { SelectionSession } from './selection';

const sameValue = (left: unknown, right: unknown) => (
	JSON.stringify(left) === JSON.stringify(right)
);

/**
 * 摆放只含数字字段，拖拽热路径用浅比较代替 JSON 序列化。
 * @param left 当前摆放。
 * @param right 目标摆放。
 * @returns 两者字段完全一致。
 */
const samePlacement = (left: RendererPlacement, right: RendererPlacement) => {
	const keys = Object.keys(left) as Array<keyof RendererPlacement>;
	return keys.length === Object.keys(right).length && keys.every(key => left[key] === right[key]);
};

export interface DocumentCommandHost {
	get document(): WritableRendererDocument;
	set document(value: WritableRendererDocument);
	history: HistoryStack;
	/**
	 * Combo 当前选区。命令在改文档后同步维护选中 id。
	 */
	selection: SelectionSession;
	/**
	 * 不经过历史栈的直接改动（拖拽中的临时状态）后调用，用于推进文档版本。
	 */
	touch: () => void;
}

/**
 * 文档命令集合。全部按稳定节点 ID 寻址，Store 是文档唯一写入口。
 * @param host
 */
export const createDocumentCommands = (host: DocumentCommandHost) => {
	const getNode = (id: string) => findNode(host.document, id);
	const getNodeIndex = (id: string) => findNodeIndex(host.document, id);
	const getDraggableNode = (id: string) => {
		const node = getNode(id);
		return node && isDraggableNode(node) ? node : undefined;
	};

	const insertNode = (index: number, node: RendererNode) => {
		const value = cloneRendererValue(node);
		const target = Math.min(Math.max(0, index), host.document.blocks.length);
		host.history.execute({
			label: 'insertNode',
			redo: () => host.document.blocks.splice(target, 0, cloneRendererValue(value)),
			undo: () => {
				const current = getNodeIndex(value.id);
				if (current >= 0) host.document.blocks.splice(current, 1);
			}
		});
		host.selection.select(value.id);
	};

	const removeNodes = (ids: readonly string[]) => {
		const targets = [...new Set(ids)]
			.map(id => ({ id, index: getNodeIndex(id) }))
			.filter(value => value.index >= 0)
			.map(value => ({ ...value, node: cloneRendererValue(host.document.blocks[value.index]) }))
			.sort((left, right) => left.index - right.index);
		if (!targets.length) return;
		host.history.execute({
			label: 'removeNodes',
			redo: () => {
				[...targets].reverse().forEach(({ id }) => {
					const current = getNodeIndex(id);
					if (current >= 0) host.document.blocks.splice(current, 1);
				});
				const removed = new Set(targets.map(value => value.id));
				host.selection.ids = host.selection.ids.filter(id => !removed.has(id));
			},
			undo: () => targets.forEach(({ index, node }) => {
				host.document.blocks.splice(index, 0, cloneRendererValue(node));
			})
		});
	};

	const applyMove = (id: string, target: number) => {
		const current = getNodeIndex(id);
		if (current < 0) return;
		const next = Math.min(Math.max(0, target), host.document.blocks.length - 1);
		if (current === next) return;
		const [node] = host.document.blocks.splice(current, 1);
		if (!node) return;
		host.document.blocks.splice(next, 0, node);
	};

	const moveNode = (id: string, index: number, options: { history?: boolean } = {}) => {
		const before = getNodeIndex(id);
		if (before < 0) return;
		const after = Math.min(Math.max(0, index), host.document.blocks.length - 1);
		if (before === after) return;
		if (options.history === false) {
			applyMove(id, after);
			host.touch();
			return;
		}
		host.history.execute({
			label: 'moveNode',
			redo: () => applyMove(id, after),
			undo: () => applyMove(id, before)
		});
	};

	const commitMove = (id: string, before: number, after: number) => {
		const from = Math.min(Math.max(0, before), host.document.blocks.length - 1);
		const to = Math.min(Math.max(0, after), host.document.blocks.length - 1);
		if (from === to) return;
		const current = getNodeIndex(id);
		if (current !== to) applyMove(id, to);
		host.history.execute({
			label: 'moveNode',
			redo: () => applyMove(id, to),
			undo: () => applyMove(id, from)
		});
	};

	const updateProps = (id: string, value: Record<string, unknown>) => {
		const node = getNode(id);
		if (!node || sameValue(node.module.props, value)) return;
		const before = cloneRendererValue(node.module.props);
		const after = cloneRendererValue(value);
		const apply = (next: Record<string, unknown>) => {
			const target = getNode(id);
			if (target) target.module.props = cloneRendererValue(next);
		};
		host.history.execute({
			label: 'updateProps',
			mergeKey: `props:${id}`,
			redo: () => apply(after),
			undo: () => apply(before)
		});
	};

	const updateAppearance = (id: string, value: RendererSortableAppearance) => {
		const node = getNode(id);
		if (!node || !('appearance' in node) || node.appearance === undefined || sameValue(node.appearance, value)) return;
		const before = cloneRendererValue(node.appearance);
		const after = cloneRendererValue(value);
		const apply = (next: RendererSortableAppearance) => {
			const target = getNode(id);
			if (target && 'appearance' in target) target.appearance = cloneRendererValue(next);
		};
		host.history.execute({
			label: 'updateAppearance',
			mergeKey: `appearance:${id}`,
			redo: () => apply(after),
			undo: () => apply(before)
		});
	};

	const updatePlacement = (
		id: string,
		value: RendererPlacement,
		options: { history?: boolean } = {}
	) => {
		const node = getDraggableNode(id);
		if (!node || samePlacement(node.placement, value)) return;
		if (options.history === false) {
			node.placement = cloneRendererValue(value);
			host.touch();
			return;
		}
		const before = cloneRendererValue(node.placement);
		const after = cloneRendererValue(value);
		const apply = (next: RendererPlacement) => {
			const target = getDraggableNode(id);
			if (target) target.placement = cloneRendererValue(next);
		};
		host.history.execute({
			label: 'updatePlacement',
			redo: () => apply(after),
			undo: () => apply(before)
		});
	};

	/**
	 * 拖拽中的批量临时摆放：多个节点一次写入、只推进一次版本，不进历史栈。
	 * @param values 节点 id 与目标摆放。
	 */
	const previewPlacements = (values: ReadonlyArray<{ id: string; placement: RendererPlacement }>) => {
		let changed = false;
		values.forEach(({ id, placement }) => {
			const node = getDraggableNode(id);
			if (!node || samePlacement(node.placement, placement)) return;
			node.placement = { ...placement };
			changed = true;
		});
		if (changed) host.touch();
	};

	const commitPlacements = (
		values: Array<{ id: string; before: RendererPlacement; after: RendererPlacement }>
	) => {
		const changes = values.filter(value => !sameValue(value.before, value.after));
		if (!changes.length) return;
		const apply = (key: 'before' | 'after') => changes.forEach((value) => {
			const node = getDraggableNode(value.id);
			if (node) node.placement = cloneRendererValue(value[key]);
		});
		apply('before');
		host.history.execute({
			label: 'updatePlacements',
			redo: () => apply('after'),
			undo: () => apply('before')
		});
	};

	const updateLayout = (value: RendererDocument['layout'], options: { history?: boolean } = {}) => {
		if (sameValue(host.document.layout, value)) return;
		if (options.history === false) {
			host.document.layout = cloneRendererValue(value);
			host.touch();
			return;
		}
		const before = cloneRendererValue(host.document.layout);
		const after = cloneRendererValue(value);
		const apply = (next: RendererDocument['layout']) => {
			host.document.layout = cloneRendererValue(next);
		};
		host.history.execute({
			label: 'updateLayout',
			mergeKey: 'layout',
			redo: () => apply(after),
			undo: () => apply(before)
		});
	};

	const commitLayout = (
		before: RendererDocument['layout'],
		after: RendererDocument['layout']
	) => {
		if (sameValue(before, after)) return;
		const apply = (next: RendererDocument['layout']) => {
			host.document.layout = cloneRendererValue(next);
		};
		apply(after);
		host.history.execute({
			label: 'updateLayout',
			redo: () => apply(after),
			undo: () => apply(before)
		});
	};

	const replaceDocument = (value: RendererDocument) => {
		const before = cloneDocument(host.document);
		const after = cloneDocument(value);
		host.history.execute({
			label: 'replaceDocument',
			redo: () => {
				host.document = cloneDocument(after);
				host.selection.clear();
			},
			undo: () => {
				host.document = cloneDocument(before);
				host.selection.clear();
			}
		});
	};

	const replaceBlocks = (
		next: readonly RendererNode[],
		selectIds: readonly string[] = []
	) => {
		const before = cloneRendererValue(host.document.blocks);
		const after = cloneRendererValue([...next]);
		const selectionBefore = [...host.selection.ids];
		const selectionAfter = [...selectIds];
		const apply = (blocks: RendererNode[], ids: readonly string[]) => {
			host.document.blocks.splice(
				0,
				host.document.blocks.length,
				...cloneRendererValue(blocks)
			);
			host.selection.set(ids, id => Boolean(getNode(id)));
		};
		host.history.execute({
			label: 'replaceBlocks',
			redo: () => apply(after, selectionAfter),
			undo: () => apply(before, selectionBefore)
		});
	};

	const updateLocked = (id: string, locked: boolean) => {
		const node = getNode(id);
		if (!node || Boolean(node.locked) === locked) return;
		const apply = (value: boolean) => {
			const target = getNode(id);
			if (!target) return;
			if (value) target.locked = true;
			else delete target.locked;
		};
		host.history.execute({
			label: 'updateLocked',
			redo: () => apply(locked),
			undo: () => apply(!locked)
		});
	};

	return {
		insertNode,
		removeNodes,
		moveNode,
		commitMove,
		updateProps,
		updateAppearance,
		updatePlacement,
		previewPlacements,
		commitPlacements,
		updateLayout,
		commitLayout,
		replaceDocument,
		replaceBlocks,
		updateLocked
	};
};
