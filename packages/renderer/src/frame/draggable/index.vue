<template>
	<div ref="root" class="docs-renderer-frame docs-renderer-frame--draggable">
		<div
			class="docs-renderer-frame__inner"
			:class="{ 'is-hide-ruler': !store.viewport.showRuler }"
			@pointerdown="handleBlankPointerDown"
		>
			<Ruler
				:hidden="!store.viewport.showRuler"
				:scroll-left="store.viewport.scrollLeft"
				:scroll-top="store.viewport.scrollTop"
				:frame-w="layout?.width || 1"
				:frame-h="layout?.height || 1"
				:client-w="viewportSize.width"
				:client-h="viewportSize.height"
				:scale="scale"
				:placeholder="rulerPad * 2"
				:dark="context.theme === 'dark'"
				:origin-title="store.viewport.showGuides
					? t('renderer.canvas.hideGuidesHint')
					: t('renderer.canvas.showGuidesHint')"
				:delete-title="t('renderer.canvas.deleteGuide')"
				:show-guides="store.viewport.showGuides"
				:guide-x="store.viewport.guideX"
				:guide-y="store.viewport.guideY"
				:preview="rulerPreview"
				@toggle-guides="toggleViewport('showGuides')"
				@axis-pointerdown="handleRulerPointerDown"
				@axis-move="handleRulerMove"
				@axis-leave="rulerPreview = undefined"
				@guide-pointerdown="handleGuidePointerDown"
				@guide-dblclick="removeGuide"
			>
				<Scroller ref="scroller" height="100%" :native="false" :show-bar="true">
					<div
						class="docs-renderer-frame__viewport docs-renderer-frame__viewport--draggable"
						:style="viewportStyle"
					>
						<div class="docs-renderer-frame__scaled" :style="scaledStyle">
							<div
								ref="artboard"
								class="docs-renderer-frame__artboard"
								:class="{ 'has-grid': store.viewport.showGrid }"
								:style="artboardStyle"
								@pointerdown="handleCanvasPointerDown"
								@dragover.prevent="handleWidgetDragOver"
								@dragleave="handleWidgetDragLeave"
								@drop.prevent="handleWidgetDrop"
								@contextmenu.prevent="handleContextMenu"
							>
								<GridLines
									v-if="store.viewport.showGrid && layout"
									:width="layout.width"
									:height="layout.height"
									:grid="[store.viewport.gridSize, store.viewport.gridSize]"
								/>
								<PageViewer
									:node="pageNode"
									:context="pageContext"
									@resize="handlePageResize"
								/>
								<RendererNode
									v-for="node in blocks"
									:key="node.id"
									:node="node"
									:context="context"
									:catalog="catalog"
									frame-mode="draggable"
								/>
								<div
									v-if="dropGhost"
									class="docs-renderer-drop-ghost"
									:style="dropGhostStyle"
								/>
								<div class="docs-renderer-overlay">
									<div
										v-for="node in selectedNodes"
										:key="node.id"
										class="docs-renderer-selection docs-renderer-selection--draggable"
										:class="{
											'is-primary': node.id === store.selectedId,
											'is-locked': Boolean(node.locked)
										}"
										:data-renderer-node-id="node.id"
										:style="selectionStyle(node.placement)"
										@pointerdown.stop="event => handleMoveStart(event, node.id)"
										@contextmenu.prevent.stop="event => handleContextMenu(event, node.id)"
									>
										<template
											v-if="node.id === store.selectedId && selectedNodes.length === 1 && selectedCapability && !node.locked"
										>
											<button
												v-for="handle in handles"
												:key="handle"
												type="button"
												class="docs-renderer-selection__handle"
												:class="`docs-renderer-selection__handle--${handle}`"
												:aria-label="t('renderer.canvas.resize', { handle })"
												@pointerdown.stop="event => handleResizeStart(event, handle)"
											/>
											<button
												v-if="selectedCapability?.rotatable !== false"
												type="button"
												class="docs-renderer-selection__rotate"
												:aria-label="t('renderer.canvas.rotate')"
												@pointerdown.stop="handleRotateStart"
											/>
											<div
												v-if="isRotating"
												class="docs-renderer-selection__rotate-beam"
												:style="{ width: `${rotateHudLength}px` }"
											/>
										</template>
										<button
											v-if="node.id === store.selectedId && selectedCapability && selectedCapability.deletable !== false"
											type="button"
											class="docs-renderer-selection__delete"
											:aria-label="t('renderer.inspector.delete')"
											@click.stop="store.removeNode(node.id)"
										>
											✕
										</button>
									</div>
									<div
										v-if="rotatingNode?.placement"
										class="docs-renderer-rotate-hud"
										:style="rotateHudStyle"
									>
										<div
											v-for="deg in [0, 45, 90, 135]"
											:key="deg"
											class="docs-renderer-rotate-hud__deg"
											:class="`is-${deg}`"
											:style="{ width: `${rotateHudLength}px` }"
										/>
										<div class="docs-renderer-selection__rotate-tip">
											{{ Math.round(rotatingNode.placement.rotate) }} °
										</div>
									</div>
									<div v-if="marquee" class="docs-renderer-marquee" :style="marqueeStyle" />
									<template v-if="store.viewport.showGuides">
										<div
											v-for="value in guideX"
											:key="`snap-x-${value}`"
											class="docs-renderer-guide docs-renderer-guide--vertical is-snap"
											:style="{ left: `${value}px` }"
										/>
										<div
											v-for="value in guideY"
											:key="`snap-y-${value}`"
											class="docs-renderer-guide docs-renderer-guide--horizontal is-snap"
											:style="{ top: `${value}px` }"
										/>
									</template>
								</div>
							</div>
						</div>
					</div>
				</Scroller>
			</Ruler>
		</div>
		<Minimap
			v-if="store.viewport.showThumbnail"
			:page="layout"
			:nodes="thumbnailNodes"
			:scale="scale"
			:viewport-width="viewportSize.width"
			:viewport-height="viewportSize.height"
			:scroll-left="store.viewport.scrollLeft"
			:scroll-top="store.viewport.scrollTop"
			:get-scroll-wrapper="getScrollWrapper"
		/>
		<ZoomBar :scale="scale" :fit-scale="fitScale" @update:scale="handleScaleUpdate">
			<template #aids>
				<div class="docs-renderer-frame__controls">
					<Button type="text" @click="toggleViewport('showGrid')">{{ t('renderer.canvas.grid') }}</Button>
					<Button type="text" @click="toggleViewport('showRuler')">{{ t('renderer.canvas.ruler') }}</Button>
					<Button type="text" @click="toggleViewport('showGuides')">{{ t('renderer.canvas.guides') }}</Button>
					<Button type="text" @click="toggleViewport('showThumbnail')">{{ t('renderer.canvas.map') }}</Button>
				</div>
			</template>
		</ZoomBar>
	</div>
</template>
<script setup lang="ts">
import {
	computed,
	nextTick,
	onBeforeUnmount,
	onMounted,
	ref,
	watch
} from 'vue';
import type { CSSProperties } from 'vue';
import { Button, Scroller } from '@deot/vc';
import { useLocale } from '@deot/docs-locale';
import type { RendererModuleCatalog } from '../../catalog';
import type {
	RendererDraggableLayout,
	RendererDraggableNode,
	RendererModuleContext,
	RendererPlacement,
	RendererResizeHandle
} from '../../types';
import type { RendererStore } from '../../store';
import { getWidgetDragSession } from '../../widget/constants';
import type { RendererCreateTarget } from '../../widget/constants';
import RendererNode from '../../assist/renderer/node.vue';
import ZoomBar from '../shared/zoom-bar.vue';
import { deactivateRendererSelection } from '../shared/blur-selection';
import {
	frameViewportStyle,
	isWidgetDrag,
	parseWidgetDrop,
	useFrameCapabilities,
	useFrameZoom
} from '../shared/use-frame';
import {
	containGroupTranslation,
	containRotatedPlacement,
	resizeRotatedPlacement,
	snapPlacementToGuides
} from './geometry';
import type { Point } from './geometry';
import GridLines from './grid-lines.vue';
import Minimap from './minimap.vue';
import Ruler from './ruler.vue';
import { RULER_SIZE } from './ruler-paint';
import { useFrameContextMenu } from './right-menu/use-context-menu';
import PageViewer from '../../modules/shared/page/viewer.vue';
import { createRendererPageNode, rendererContentBlocks } from '../../modules/shared/page';
import {
	findSelectionGroup,
	isRendererSelectionModule,
	selectionMemberIds
} from '../../modules/shared/selection';
import type { MarqueeRect } from '../../modules/shared/selection';
import { rendererPageBackgroundCss } from '../../utils/page-background';

const props = defineProps<{
	store: RendererStore;
	catalog: RendererModuleCatalog;
	context: RendererModuleContext;
}>();
const emit = defineEmits<{
	create: [payload: RendererCreateTarget & { index: number; point: Point }];
}>();
const { t } = useLocale(computed(() => props.context.locale));
const root = ref<HTMLElement>();
const artboard = ref<HTMLElement>();
const scroller = ref<{ refresh: () => Promise<void> }>();
const blocks = computed(() => rendererContentBlocks(
	props.store.document.blocks as readonly RendererDraggableNode[]
));
const thumbnailNodes = computed(() => blocks.value.filter(node => !isRendererSelectionModule(node.module.type)));
const layout = computed(() => props.store.document.layout.mode === 'draggable' ? props.store.document.layout : null);
const pageNode = computed(() => layout.value
	? createRendererPageNode(layout.value)
	: createRendererPageNode({ mode: 'draggable', width: 1200, height: 800, background: '#ffffff' }));
let pageLayoutBefore: RendererDraggableLayout | undefined;
const handlePageResize = (payload: { width: number; height: number; done?: boolean }) => {
	const current = layout.value;
	if (!current) return;
	if (!pageLayoutBefore) pageLayoutBefore = { ...current };
	const next = { ...current, width: payload.width, height: payload.height };
	props.store.updateLayout(next, { history: false });
	if (payload.done) {
		props.store.commitLayout(pageLayoutBefore, next);
		pageLayoutBefore = undefined;
	}
};
const dropGhost = ref<{ x: number; y: number; width: number; height: number }>();
const dropGhostStyle = computed<CSSProperties>(() => dropGhost.value
	? {
			left: `${dropGhost.value.x}px`,
			top: `${dropGhost.value.y}px`,
			width: `${dropGhost.value.width}px`,
			height: `${dropGhost.value.height}px`
		}
	: {});
const scale = computed(() => props.store.viewport.scale);
const pageContext = computed(() => ({
	...props.context,
	frameMode: 'draggable' as const,
	extra: { ...props.context.extra, scale: scale.value }
}));
const selectedNodes = computed(() => props.store.selectedIds
	.map(id => props.store.getNode(id) as RendererDraggableNode | undefined)
	.filter((value): value is RendererDraggableNode => Boolean(value?.placement)));
const { capabilityFor } = useFrameCapabilities(props, 'draggable', blocks);
const {
	viewportSize,
	getScrollWrapper,
	syncViewportSize,
	handleScaleUpdate
} = useFrameZoom({
	store: props.store,
	root,
	scroller,
	canvas: () => artboard.value || null,
	selected: () => root.value?.querySelector<HTMLElement>('.docs-renderer-selection--draggable.is-primary') || null
});
const selectedCapability = computed(() => props.store.selectedId
	? capabilityFor(props.store.selectedId)
	: undefined);
const handles = computed(() => selectedCapability.value?.resizable === false
	? []
	: selectedCapability.value?.handles || ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as RendererResizeHandle[]);

const rulerPad = computed(() => props.store.viewport.showRuler ? RULER_SIZE : 0);
const scaledStyle = computed<CSSProperties>(() => ({
	width: `${(layout.value?.width || 1) * scale.value}px`,
	height: `${(layout.value?.height || 1) * scale.value}px`
}));
const viewportStyle = computed(() => frameViewportStyle(
	viewportSize.value.width,
	(layout.value?.width || 1) * scale.value,
	(layout.value?.height || 1) * scale.value,
	rulerPad.value
));
const artboardStyle = computed<CSSProperties>(() => ({
	width: `${layout.value?.width || 1}px`,
	height: `${layout.value?.height || 1}px`,
	margin: 0,
	backgroundColor: rendererPageBackgroundCss(layout.value?.background),
	transform: `scale(${scale.value})`,
	transformOrigin: 'top left'
}));
const selectionStyle = (placement: RendererPlacement): CSSProperties => ({
	left: `${placement.x}px`,
	top: `${placement.y}px`,
	width: `${placement.width}px`,
	height: `${placement.height}px`,
	transform: `rotate(${placement.rotate}deg)`,
	transformOrigin: 'center'
});

const toCanvasPoint = (event: Pick<PointerEvent | DragEvent | MouseEvent, 'clientX' | 'clientY'>) => {
	const rect = artboard.value?.getBoundingClientRect();
	return {
		x: (event.clientX - (rect?.left || 0)) / scale.value,
		y: (event.clientY - (rect?.top || 0)) / scale.value
	};
};

interface SnapTargets {
	x: number[];
	y: number[];
}
type Interaction
	= | { type: 'move'; pointerId: number; start: Point; placements: Map<string, RendererPlacement>; snap: SnapTargets }
		| { type: 'resize'; pointerId: number; handle: RendererResizeHandle; original: RendererPlacement }
		| { type: 'rotate'; pointerId: number; original: RendererPlacement; center: Point; startAngle: number }
		| { type: 'marquee'; pointerId: number; start: Point }
		| { type: 'guide'; pointerId: number; axis: 'x' | 'y'; index: number };
const interaction = ref<Interaction>();
const isRotating = computed(() => interaction.value?.type === 'rotate');
const rotatingNode = computed(() => {
	if (!isRotating.value || !props.store.selectedId) return undefined;
	return props.store.getNode(props.store.selectedId) as RendererDraggableNode | undefined;
});
const rotateHudLength = computed(() => {
	const placement = rotatingNode.value?.placement;
	if (!placement) return 500;
	return Math.floor(Math.sqrt(placement.width ** 2 + placement.height ** 2) * 1.15);
});
const rotateHudStyle = computed<CSSProperties>(() => {
	const placement = rotatingNode.value?.placement;
	if (!placement) return {};
	return {
		left: `${placement.x}px`,
		top: `${placement.y}px`,
		width: `${placement.width}px`,
		height: `${placement.height}px`
	};
});
const marquee = ref<MarqueeRect>();
const guideX = ref<number[]>([]);
const guideY = ref<number[]>([]);
const rulerPreview = ref<{ axis: 'x' | 'y'; value: number }>();
const marqueeStyle = computed<CSSProperties>(() => marquee.value
	? {
			left: `${marquee.value.left}px`,
			top: `${marquee.value.top}px`,
			width: `${marquee.value.right - marquee.value.left}px`,
			height: `${marquee.value.bottom - marquee.value.top}px`
		}
	: {});

const capture = (event: PointerEvent) => {
	(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	window.addEventListener('pointermove', handlePointerMove);
	window.addEventListener('pointerup', handlePointerUp);
	window.addEventListener('pointercancel', handlePointerUp);
};
const resolveFrameNode = (id: string) => {
	const group = findSelectionGroup(blocks.value, id);
	return (group || props.store.getNode(id)) as RendererDraggableNode | undefined;
};
/**
 * 拖动开始时收集一次对齐目标：用户辅助线、画板边与中线、其余节点的边与中线。
 * 拖动过程中其余节点不动，目标不必每帧重建。
 * @param excluded 正在拖动的节点。
 * @returns 横纵两组吸附目标。
 */
const collectSnapTargets = (excluded: ReadonlySet<string>): SnapTargets => {
	const x: number[] = [
		...props.store.viewport.guideX,
		...(layout.value ? [0, layout.value.width / 2, layout.value.width] : [])
	];
	const y: number[] = [
		...props.store.viewport.guideY,
		...(layout.value ? [0, layout.value.height / 2, layout.value.height] : [])
	];
	for (const node of blocks.value) {
		if (excluded.has(node.id)) continue;
		const { placement } = node;
		x.push(placement.x, placement.x + placement.width / 2, placement.x + placement.width);
		y.push(placement.y, placement.y + placement.height / 2, placement.y + placement.height);
	}
	return { x, y };
};
const handleMoveStart = (event: PointerEvent, id: string) => {
	const node = resolveFrameNode(id);
	if (event.button !== 0 || !node?.placement || node.locked) return;
	const capability = capabilityFor(node.id);
	if (!capability || capability.movable === false) return;
	if (!props.store.selectedIds.includes(node.id)) props.store.select(node.id);
	const placements = new Map<string, RendererPlacement>();
	[node.id, ...selectionMemberIds(node)].forEach((nodeId) => {
		const current = props.store.getNode(nodeId) as RendererDraggableNode | undefined;
		if (current?.placement) placements.set(nodeId, { ...current.placement });
	});
	interaction.value = {
		type: 'move',
		pointerId: event.pointerId,
		start: toCanvasPoint(event),
		placements,
		snap: collectSnapTargets(new Set(placements.keys()))
	};
	capture(event);
};
const handleResizeStart = (event: PointerEvent, handle: RendererResizeHandle) => {
	const node = props.store.selectedId ? props.store.getNode(props.store.selectedId) as RendererDraggableNode : undefined;
	if (!node?.placement || selectedCapability.value?.resizable === false) return;
	interaction.value = { type: 'resize', pointerId: event.pointerId, handle, original: { ...node.placement } };
	capture(event);
};
const handleRotateStart = (event: PointerEvent) => {
	const node = props.store.selectedId ? props.store.getNode(props.store.selectedId) as RendererDraggableNode : undefined;
	if (!node?.placement || selectedCapability.value?.rotatable === false) return;
	const center = { x: node.placement.x + node.placement.width / 2, y: node.placement.y + node.placement.height / 2 };
	const point = toCanvasPoint(event);
	interaction.value = {
		type: 'rotate',
		pointerId: event.pointerId,
		original: { ...node.placement },
		center,
		startAngle: Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI
	};
	capture(event);
};
const handleCanvasPointerDown = (event: PointerEvent) => {
	if (event.button !== 0) return;
	const element = event.target as Element;
	const nodeElement = element.closest<HTMLElement>('[data-renderer-node-id]');
	if (nodeElement) {
		const id = nodeElement.dataset.rendererNodeId || '';
		const node = resolveFrameNode(id);
		props.store.select(node?.id || null, event.metaKey || event.ctrlKey);
		return;
	}
	const start = toCanvasPoint(event);
	deactivateRendererSelection(props.store, event);
	interaction.value = { type: 'marquee', pointerId: event.pointerId, start };
	marquee.value = { left: start.x, right: start.x, top: start.y, bottom: start.y };
	capture(event);
};
const handleBlankPointerDown = (event: PointerEvent) => {
	deactivateRendererSelection(props.store, event);
};
const handleGuidePointerDown = (event: PointerEvent, axis: 'x' | 'y', index: number) => {
	interaction.value = { type: 'guide', pointerId: event.pointerId, axis, index };
	capture(event);
};
const handleRulerPointerDown = (event: PointerEvent, axis: 'x' | 'y') => {
	const point = toCanvasPoint(event);
	const key = axis === 'x' ? 'guideX' : 'guideY';
	const value = Math.floor(axis === 'x' ? point.x : point.y);
	const values = [...props.store.viewport[key], value];
	props.store.updateViewport({ [key]: values });
	handleGuidePointerDown(event, axis, values.length - 1);
};
const handleRulerMove = (event: MouseEvent, axis: 'x' | 'y') => {
	const point = toCanvasPoint(event);
	rulerPreview.value = {
		axis,
		value: Math.floor(axis === 'x' ? point.x : point.y)
	};
};
const removeGuide = (axis: 'x' | 'y', index: number) => {
	const key = axis === 'x' ? 'guideX' : 'guideY';
	const values = [...props.store.viewport[key]];
	values.splice(index, 1);
	props.store.updateViewport({ [key]: values });
};

const alignmentSnap = (placement: RendererPlacement, targets: SnapTargets) => {
	if (!props.store.viewport.showGuides) {
		if (guideX.value.length) guideX.value = [];
		if (guideY.value.length) guideY.value = [];
		return { dx: 0, dy: 0 };
	}
	const result = snapPlacementToGuides(placement, targets.x, targets.y, 5 / scale.value);
	guideX.value = result.guideX;
	guideY.value = result.guideY;
	return { dx: result.dx, dy: result.dy };
};
const clampPlacement = (id: string, value: RendererPlacement) => {
	const capability = capabilityFor(id);
	if (capability?.containment === 'none' || !layout.value) return value;
	return containRotatedPlacement(value, layout.value.width, layout.value.height);
};
const handlePointerMove = (event: PointerEvent) => {
	const active = interaction.value;
	if (!active || active.pointerId !== event.pointerId) return;
	const point = toCanvasPoint(event);
	if (active.type === 'move') {
		let delta = { x: point.x - active.start.x, y: point.y - active.start.y };
		const primary = props.store.selectedId && active.placements.get(props.store.selectedId);
		if (primary) {
			const grid = props.store.viewport.showGrid ? props.store.viewport.gridSize : 0;
			const candidate = {
				...primary,
				x: grid ? Math.round((primary.x + delta.x) / grid) * grid : primary.x + delta.x,
				y: grid ? Math.round((primary.y + delta.y) / grid) * grid : primary.y + delta.y
			};
			const adjustment = alignmentSnap(candidate, active.snap);
			delta.x = candidate.x - primary.x + adjustment.dx;
			delta.y = candidate.y - primary.y + adjustment.dy;
		}
		if (layout.value) {
			const contained = [...active.placements]
				.filter(([id]) => capabilityFor(id)?.containment !== 'none')
				.map(([, placement]) => placement);
			delta = containGroupTranslation(
				contained,
				delta,
				layout.value.width,
				layout.value.height
			);
		}
		props.store.previewPlacements([...active.placements].map(([id, original]) => ({
			id,
			placement: { ...original, x: original.x + delta.x, y: original.y + delta.y }
		})));
	} else if (active.type === 'resize' && props.store.selectedId) {
		const capability = selectedCapability.value;
		const next = resizeRotatedPlacement(active.original, active.handle, point, {
			minWidth: capability?.minWidth,
			minHeight: capability?.minHeight,
			maxWidth: capability?.maxWidth,
			maxHeight: capability?.maxHeight,
			aspectRatio: capability?.aspectRatio,
			grid: props.store.viewport.showGrid ? [props.store.viewport.gridSize, props.store.viewport.gridSize] : undefined
		});
		props.store.updatePlacement(
			props.store.selectedId,
			clampPlacement(props.store.selectedId, next),
			{ history: false }
		);
	} else if (active.type === 'rotate' && props.store.selectedId) {
		const angle = Math.atan2(point.y - active.center.y, point.x - active.center.x) * 180 / Math.PI;
		props.store.updatePlacement(props.store.selectedId, {
			...active.original,
			rotate: active.original.rotate + angle - active.startAngle
		}, { history: false });
	} else if (active.type === 'marquee') {
		marquee.value = {
			left: Math.min(active.start.x, point.x),
			right: Math.max(active.start.x, point.x),
			top: Math.min(active.start.y, point.y),
			bottom: Math.max(active.start.y, point.y)
		};
	} else if (active.type === 'guide') {
		const key = active.axis === 'x' ? 'guideX' : 'guideY';
		const values = [...props.store.viewport[key]];
		values[active.index] = active.axis === 'x' ? point.x : point.y;
		props.store.updateViewport({ [key]: values });
	}
	event.preventDefault();
};
const handlePointerUp = (event: PointerEvent) => {
	const active = interaction.value;
	if (!active || active.pointerId !== event.pointerId) return;
	const cancelled = event.type === 'pointercancel';
	if (cancelled && active.type === 'move') {
		props.store.previewPlacements([...active.placements].map(([id, placement]) => ({ id, placement })));
	} else if (
		cancelled
		&& (active.type === 'resize' || active.type === 'rotate')
		&& props.store.selectedId
	) {
		props.store.updatePlacement(props.store.selectedId, active.original, { history: false });
	} else if (active.type === 'move') {
		const changes: Array<{ id: string; before: RendererPlacement; after: RendererPlacement }> = [];
		active.placements.forEach((before, id) => {
			const node = props.store.getNode(id) as RendererDraggableNode | undefined;
			if (node?.placement) changes.push({ id, before, after: { ...node.placement } });
		});
		props.store.commitPlacements(changes);
	} else if ((active.type === 'resize' || active.type === 'rotate') && props.store.selectedId) {
		const node = props.store.getNode(props.store.selectedId) as RendererDraggableNode | undefined;
		if (node?.placement) props.store.commitPlacement(props.store.selectedId, active.original, { ...node.placement });
	} else if (active.type === 'marquee' && !cancelled && marquee.value) {
		props.store.applyMarquee(marquee.value);
	}
	interaction.value = undefined;
	marquee.value = undefined;
	guideX.value = [];
	guideY.value = [];
	window.removeEventListener('pointermove', handlePointerMove);
	window.removeEventListener('pointerup', handlePointerUp);
	window.removeEventListener('pointercancel', handlePointerUp);
};

const handleNativeScroll = (event: Event) => {
	const target = event.target as HTMLElement;
	props.store.updateViewport({
		scrollLeft: target.scrollLeft,
		scrollTop: target.scrollTop
	});
};
let scrollTarget: HTMLElement | null = null;
const bindScrollerEvents = () => {
	const wrapper = getScrollWrapper();
	if (wrapper === scrollTarget) return;
	scrollTarget?.removeEventListener('scroll', handleNativeScroll);
	scrollTarget = wrapper;
	scrollTarget?.addEventListener('scroll', handleNativeScroll, { passive: true });
};
const fitScale = computed(() => {
	if (!layout.value) return 1;
	const pad = rulerPad.value * 2;
	return Math.min(
		1,
		Math.max(0.1, (viewportSize.value.width - pad) / layout.value.width),
		Math.max(0.1, (viewportSize.value.height - pad) / layout.value.height)
	);
});
const toggleViewport = (key: 'showGrid' | 'showRuler' | 'showGuides' | 'showThumbnail') => {
	props.store.updateViewport({ [key]: !props.store.viewport[key] });
};
const handleWidgetDragOver = (event: DragEvent) => {
	if (!isWidgetDrag(event)) return;
	const session = getWidgetDragSession();
	const point = toCanvasPoint(event);
	const width = session?.width || 200;
	const height = session?.height || 120;
	dropGhost.value = {
		x: point.x - width / 2,
		y: point.y - height / 2,
		width,
		height
	};
};
const handleWidgetDragLeave = (event: DragEvent) => {
	const related = event.relatedTarget as Node | null;
	if (related && artboard.value?.contains(related)) return;
	dropGhost.value = undefined;
};
const handleWidgetDrop = (event: DragEvent) => {
	dropGhost.value = undefined;
	const payload = parseWidgetDrop(event);
	if (payload) emit('create', { ...payload, index: blocks.value.length, point: toCanvasPoint(event) });
};
const { handleContextMenu } = useFrameContextMenu({
	store: props.store,
	context: () => props.context,
	t,
	resolveNode: resolveFrameNode,
	toCanvasPoint
});
let fitFrame = 0;
onMounted(() => {
	window.addEventListener('resize', syncViewportSize);
	nextTick(() => {
		bindScrollerEvents();
		syncViewportSize();
		fitFrame = requestAnimationFrame(() => {
			fitFrame = 0;
			if (viewportSize.value.width <= 0 || viewportSize.value.height <= 0) return;
			void handleScaleUpdate(fitScale.value);
		});
	});
});
watch(
	() => props.store.viewport.showRuler,
	() => nextTick(() => {
		syncViewportSize();
		bindScrollerEvents();
	})
);
onBeforeUnmount(() => {
	if (fitFrame) cancelAnimationFrame(fitFrame);
	window.removeEventListener('resize', syncViewportSize);
	window.removeEventListener('pointermove', handlePointerMove);
	window.removeEventListener('pointerup', handlePointerUp);
	window.removeEventListener('pointercancel', handlePointerUp);
	scrollTarget?.removeEventListener('scroll', handleNativeScroll);
});
</script>
<style lang="scss">
@use '../../../node_modules/@deot/docs-theme/src/functions' as *;
@use '../shared/frame';

.docs-renderer-overlay {
	position: absolute;
	z-index: 100000;
	inset: 0;
	pointer-events: none;
}

.docs-renderer-selection {
	&__rotate,
	&__handle {
		position: absolute;
		padding: 0;
		pointer-events: auto;
		cursor: pointer;
		background: transparent;
		border: 0;
		box-sizing: border-box;
	}

	&__handle {
		z-index: 999;
		display: block;

		&--n,
		&--s {
			left: 0;
			width: 100%;
			height: 5px;
			cursor: ns-resize;
		}

		&--n {
			top: -5px;

			&:hover {
				background: linear-gradient(to bottom, transparent, varfix(color-primary));
			}
		}

		&--s {
			bottom: -5px;

			&:hover {
				background: linear-gradient(to top, transparent, varfix(color-primary));
			}
		}

		&--e,
		&--w {
			top: 0;
			width: 5px;
			height: 100%;
			cursor: ew-resize;
		}

		&--e {
			right: -5px;

			&:hover {
				background: linear-gradient(to left, transparent, varfix(color-primary));
			}
		}

		&--w {
			left: -5px;

			&:hover {
				background: linear-gradient(to right, transparent, varfix(color-primary));
			}
		}

		&--nw,
		&--ne,
		&--sw,
		&--se {
			width: 10px;
			height: 10px;
			padding: 5px;
		}

		&--nw {
			top: 0;
			left: 0;
			cursor: nwse-resize;
		}

		&--ne {
			top: 0;
			right: 0;
			cursor: nesw-resize;
		}

		&--sw {
			bottom: 0;
			left: 0;
			cursor: nesw-resize;
		}

		&--se {
			right: 0;
			bottom: 0;
			cursor: nwse-resize;
		}
	}

	&__rotate {
		top: 0;
		left: 50%;
		z-index: 1000;
		display: flex;
		width: 12px;
		height: 22px;
		color: varfix(color-primary);
		cursor: crosshair;
		transform: translate(-50%, -100%);
		flex-direction: column;
		align-items: center;
		justify-content: flex-end;

		&::before {
			width: 8px;
			height: 8px;
			border: 1px solid varfix(color-primary);
			content: '';
			box-sizing: border-box;
		}

		&::after {
			width: 1px;
			height: 10px;
			background: varfix(color-primary);
			content: '';
		}
	}

	&__rotate-beam {
		position: absolute;
		top: 50%;
		left: 50%;
		z-index: 2;
		height: 1px;
		pointer-events: none;
		background: varfix(color-link);
		border: 1px solid varfix(color-link);
		transform: translate(-50%, -50%) rotate(90deg);
	}

	&__rotate-tip {
		position: absolute;
		top: -50px;
		left: 60%;
		width: 40px;
		height: 16px;
		font-size: 12px;
		line-height: 16px;
		color: varfix(foreground-color-dark);
		text-align: center;
		pointer-events: none;
		background: varfix(background-color-lightest);
		border: 1px solid varfix(border-color);
		border-radius: 8px;
	}
}

.docs-renderer-drop-ghost {
	position: absolute;
	z-index: 50;
	pointer-events: none;
	background: color-mix(in srgb, varfix(color-primary) 16%, transparent);
	border: 1px dotted varfix(color-primary);
	box-sizing: border-box;
}

.docs-renderer-marquee {
	position: absolute;
	background: color-mix(in srgb, varfix(color-primary) 12%, transparent);
	border: 1px solid varfix(color-primary);
}

.docs-renderer-rotate-hud {
	position: absolute;
	z-index: 100002;
	pointer-events: none;

	&__deg {
		position: absolute;
		top: 50%;
		left: 50%;
		z-index: 2;
		border-top: 1px dashed varfix(background-color-lightest);
		border-bottom: 1px dashed varfix(foreground-color-dark);
		opacity: 0.4;

		&.is-0 { transform: translate(-50%, -50%); }

		&.is-45 { transform: translate(-50%, -50%) rotate(45deg); }

		&.is-90 { transform: translate(-50%, -50%) rotate(90deg); }

		&.is-135 { transform: translate(-50%, -50%) rotate(135deg); }
	}
}
</style>
