<template>
	<div ref="root" class="docs-renderer-frame docs-renderer-frame--sortable">
		<Scroller ref="scroller" height="100%" :native="false" :show-bar="true" :auto-resize="false">
			<div class="docs-renderer-frame__viewport" :style="viewportStyle" @pointerdown="handleBlankPointerDown">
				<div class="docs-renderer-frame__scaled docs-renderer-frame__scaled--sortable" :style="scaledStyle">
					<div
						ref="canvas"
						class="docs-renderer-frame__canvas"
						:style="[canvasStyle, { '--docs-renderer-frame-width': `${canvasWidth}px` }]"
						@dragover.prevent="handleCanvasDragOver"
						@dragenter.prevent="handleCanvasDragEnter"
						@dragleave="handleCanvasDragLeave"
						@drop.prevent="handleWidgetDrop"
					>
						<TransitionGroup
							tag="div"
							name="docs-renderer-flip"
							class="docs-renderer-frame__list docs-renderer-surface"
							:class="{ 'has-side-pattern': layout?.sidePattern === true }"
							:style="{ '--docs-renderer-page-width': layout?.contentWidth ? `${layout.contentWidth}px` : undefined }"
						>
							<div
								v-for="(node, index) in blocks"
								:key="node.id"
								:ref="element => setItemRef(node.id, element)"
								class="docs-renderer-frame__item"
								:class="{
									'is-selected': store.selectedId === node.id,
									'is-dragging': Boolean(sortSession && sortSession.id === node.id && sortSession.moved),
									'is-full-width': rendererSortableFillsCanvas(capabilityFor(node.id), node.appearance)
								}"
								:style="itemStyle(node)"
								:draggable="canMove(node.id)"
								@pointerdown="event => handleItemPointerDown(event, node.id)"
								@click="event => handleItemClick(event, node.id)"
								@dragstart="event => handleSortStart(event, node.id, index)"
								@dragenter="event => handleSortEnter(event, node.id, index)"
								@dragover.prevent
								@dragend="handleSortEnd"
							>
								<div class="docs-renderer-frame__item-body">
									<RendererNode
										:node="node"
										:context="context"
										:catalog="catalog"
										frame-mode="sortable"
									/>
								</div>
								<div
									v-if="store.selectedId === node.id"
									class="docs-renderer-selection docs-renderer-selection--sortable"
								>
									<button
										v-if="canDelete(node.id)"
										type="button"
										class="docs-renderer-selection__delete"
										:aria-label="t('renderer.inspector.delete')"
										@click.stop="store.removeNode(node.id)"
									>
										✕
									</button>
								</div>
								<div
									v-if="widgetDropIndex === index"
									class="docs-renderer-frame__drop-slot"
								>
									{{ t('renderer.canvas.releaseToInsert') }}
								</div>
							</div>
						</TransitionGroup>
						<div
							v-if="widgetDropIndex === blocks.length && (blocks.length || widgetDragging)"
							class="docs-renderer-frame__drop-slot"
						>
							{{ t('renderer.canvas.releaseToInsert') }}
						</div>
						<div v-if="!blocks.length && !widgetDragging" class="docs-renderer-frame__empty">
							{{ t('renderer.canvas.dropModules') }}
						</div>
					</div>
				</div>
			</div>
		</Scroller>
		<ZoomBar :scale="scale" :fit-scale="fitScale" @update:scale="handleScaleUpdate" />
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
import { Scroller } from '@deot/vc';
import { useLocale } from '@deot/docs-locale';
import type { ComponentPublicInstance, CSSProperties } from 'vue';
import type { RendererModuleCatalog } from '../../catalog';
import type {
	RendererModuleContext,
	RendererSortableNode
} from '../../types';
import type { RendererStore } from '../../store';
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
import { rendererContentBlocks } from '../../modules/shared/page';
import { rendererPageBackgroundCss } from '../../utils/page-background';
import {
	rendererSortableFillsCanvas,
	rendererSortableItemStyle
} from '../shared/sortable-width';

const SORT_MIME = 'application/x-docs-renderer-sort';

const props = defineProps<{
	store: RendererStore;
	catalog: RendererModuleCatalog;
	context: RendererModuleContext;
}>();
const emit = defineEmits<{
	create: [payload: RendererCreateTarget & { index: number }];
}>();
const { t } = useLocale(computed(() => props.context.locale));
const root = ref<HTMLElement>();
const canvas = ref<HTMLElement>();
const scroller = ref<{ refresh: () => Promise<void> }>();
const canvasHeight = ref(0);
const itemRefs = new Map<string, HTMLElement>();
const widgetDropIndex = ref(-1);
const widgetDragging = ref(false);
const blocks = computed(() => rendererContentBlocks(
	props.store.document.blocks as readonly RendererSortableNode[]
));
const { capabilityFor } = useFrameCapabilities(props, 'sortable', blocks);
const {
	viewportSize,
	getScrollWrapper,
	syncViewportSize,
	refreshScroller,
	handleScaleUpdate
} = useFrameZoom({
	store: props.store,
	root,
	scroller,
	canvas: () => canvas.value || null,
	selected: () => (props.store.selectedId ? itemRefs.get(props.store.selectedId) || null : null)
});
const itemStyle = (node: RendererSortableNode) => rendererSortableItemStyle(
	capabilityFor(node.id),
	node.appearance
);
const canDelete = (id: string) => {
	const capability = capabilityFor(id);
	return Boolean(capability && capability.deletable !== false);
};
const canMove = (id: string) => {
	const capability = capabilityFor(id);
	return Boolean(capability && capability.movable !== false);
};
const SORTABLE_PAD = 48;
const layout = computed(() => props.store.document.layout.mode === 'sortable' ? props.store.document.layout : null);
const scale = computed(() => props.store.viewport.scale);
const pageWidth = computed(() => layout.value?.maxWidth);
const minHeight = computed(() => layout.value?.minHeight || 0);
// 画板宽度来自页面 layout.maxWidth；发布页仍随容器铺开。
const canvasWidth = computed(() => Math.max(320, pageWidth.value || 1920));
const canvasStyle = computed<CSSProperties>(() => {
	const style: CSSProperties = {
		width: `${canvasWidth.value}px`,
		margin: 0,
		background: rendererPageBackgroundCss(layout.value?.background),
		transform: `scale(${scale.value})`,
		transformOrigin: 'top left'
	};
	if (minHeight.value > 0) style.minHeight = `${minHeight.value}px`;
	return style;
});
const scaledHeight = computed(() => Math.max(canvasHeight.value, minHeight.value) * scale.value);
const scaledStyle = computed<CSSProperties>(() => ({
	width: `${canvasWidth.value * scale.value}px`,
	height: `${scaledHeight.value}px`
}));
const viewportStyle = computed(() => frameViewportStyle(
	viewportSize.value.width,
	canvasWidth.value * scale.value,
	scaledHeight.value,
	SORTABLE_PAD
));
let mutationObserver: MutationObserver | undefined;
let sizeObserver: ResizeObserver | undefined;
let resizeFrame = 0;
let pendingForceRefresh = false;
const syncCanvasHeight = async (forceRefresh = false) => {
	const next = Math.max(canvas.value?.scrollHeight || 0, canvas.value?.offsetHeight || 0);
	const changed = next !== canvasHeight.value;
	if (changed) canvasHeight.value = next;
	if (!changed && !forceRefresh) return;
	await nextTick();
	await refreshScroller();
};
const scheduleCanvasHeight = (forceRefresh = false) => {
	pendingForceRefresh = pendingForceRefresh || forceRefresh;
	if (resizeFrame) cancelAnimationFrame(resizeFrame);
	resizeFrame = requestAnimationFrame(() => {
		resizeFrame = 0;
		const force = pendingForceRefresh;
		pendingForceRefresh = false;
		void syncCanvasHeight(force);
	});
};
const fitScale = computed(() => Math.min(1, Math.max(
	0.1,
	(viewportSize.value.width - SORTABLE_PAD * 2) / canvasWidth.value
)));
const handleWindowResize = () => {
	syncViewportSize();
	scheduleCanvasHeight(true);
};
watch(() => [
	blocks.value.length,
	layout.value?.minHeight,
	canvasWidth.value,
	scale.value
], () => {
	nextTick(() => scheduleCanvasHeight(true));
});

interface SortSession {
	id: string;
	startIndex: number;
	endIndex: number;
	moved: boolean;
}
const sortSession = ref<SortSession>();
let sortTimer: ReturnType<typeof setTimeout> | undefined;
const setItemRef = (id: string, value: Element | ComponentPublicInstance | null) => {
	if (value instanceof HTMLElement) itemRefs.set(id, value);
	else itemRefs.delete(id);
};
const interactive = (target: EventTarget | null) => target instanceof Element && Boolean(
	target.closest('a,button,input,textarea,select,[contenteditable="true"]')
);
const handleBlankPointerDown = (event: PointerEvent) => {
	deactivateRendererSelection(props.store, event);
};
const handleItemPointerDown = (event: PointerEvent, id: string) => {
	if (event.button !== 0 || interactive(event.target)) return;
	props.store.select(id);
};
const handleItemClick = (event: MouseEvent, id: string) => {
	if (interactive(event.target)) return;
	props.store.select(id);
};
const clearSortSession = () => {
	sortSession.value = undefined;
	if (sortTimer) {
		clearTimeout(sortTimer);
		sortTimer = undefined;
	}
};
const handleSortStart = (event: DragEvent, id: string, index: number) => {
	if (!canMove(id) || interactive(event.target)) {
		event.preventDefault();
		return;
	}
	props.store.select(id);
	event.dataTransfer?.setData(SORT_MIME, id);
	if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
	sortSession.value = { id, startIndex: index, endIndex: index, moved: false };
};
const handleSortEnter = (event: DragEvent, id: string, index: number) => {
	const session = sortSession.value;
	if (!session || session.id === id) return;
	event.preventDefault();
	session.moved = true;
	if (sortTimer) return;
	sortTimer = setTimeout(() => {
		sortTimer = undefined;
	}, 500);
	if (session.endIndex === index) return;
	props.store.moveNode(session.id, index, { history: false });
	session.endIndex = props.store.getNodeIndex(session.id);
};
const handleSortEnd = () => {
	const session = sortSession.value;
	clearSortSession();
	if (!session) return;
	const endIndex = props.store.getNodeIndex(session.id);
	if (endIndex >= 0 && endIndex !== session.startIndex) {
		props.store.commitMove(session.id, session.startIndex, endIndex);
	}
};
const handleIdlePointerUp = () => {
	const session = sortSession.value;
	if (!session || session.moved) return;
	clearSortSession();
};
onMounted(() => {
	if (typeof MutationObserver !== 'undefined' && canvas.value) {
		mutationObserver = new MutationObserver(() => scheduleCanvasHeight());
		mutationObserver.observe(canvas.value, {
			characterData: true,
			childList: true,
			subtree: true
		});
	}
	if (typeof ResizeObserver !== 'undefined' && canvas.value) {
		sizeObserver = new ResizeObserver(() => scheduleCanvasHeight());
		sizeObserver.observe(canvas.value);
	}
	window.addEventListener('resize', handleWindowResize);
	window.addEventListener('dragend', handleSortEnd);
	window.addEventListener('pointerup', handleIdlePointerUp);
	nextTick(() => {
		syncViewportSize();
		if (viewportSize.value.width > 0) void handleScaleUpdate(fitScale.value);
		scheduleCanvasHeight(true);
	});
});
onBeforeUnmount(() => {
	mutationObserver?.disconnect();
	sizeObserver?.disconnect();
	window.removeEventListener('resize', handleWindowResize);
	window.removeEventListener('dragend', handleSortEnd);
	window.removeEventListener('pointerup', handleIdlePointerUp);
	if (resizeFrame) cancelAnimationFrame(resizeFrame);
	clearSortSession();
});
const resolveDropIndex = (clientY: number) => {
	for (let index = 0; index < blocks.value.length; index += 1) {
		const element = itemRefs.get(blocks.value[index].id);
		if (!element) continue;
		const rect = element.getBoundingClientRect();
		if (clientY < rect.top + rect.height / 2) return index;
	}
	return blocks.value.length;
};
const autoScroll = (clientY: number) => {
	const wrapper = getScrollWrapper();
	if (!wrapper) return;
	const rect = wrapper.getBoundingClientRect();
	if (clientY < rect.top + 36) wrapper.scrollTop -= 18;
	else if (clientY > rect.bottom - 36) wrapper.scrollTop += 18;
};
const handleCanvasDragEnter = (event: DragEvent) => {
	if (!isWidgetDrag(event) || sortSession.value) return;
	widgetDragging.value = true;
};
const handleCanvasDragOver = (event: DragEvent) => {
	if (!isWidgetDrag(event) || sortSession.value) return;
	widgetDragging.value = true;
	widgetDropIndex.value = resolveDropIndex(event.clientY);
	autoScroll(event.clientY);
};
const handleCanvasDragLeave = (event: DragEvent) => {
	const related = event.relatedTarget as Node | null;
	if (related && canvas.value?.contains(related)) return;
	widgetDragging.value = false;
	widgetDropIndex.value = -1;
};
const handleWidgetDrop = (event: DragEvent) => {
	const payload = parseWidgetDrop(event);
	const index = resolveDropIndex(event.clientY);
	widgetDragging.value = false;
	widgetDropIndex.value = -1;
	if (payload) emit('create', { ...payload, index });
};
</script>
<style lang="scss">
@use '../shared/page';
@use '../shared/frame';

.docs-renderer-flip-enter-active,
.docs-renderer-flip-leave-active {
	transition: all 0.5s ease;
}

.docs-renderer-flip-enter-from,
.docs-renderer-flip-leave-to {
	opacity: 0;
}

.docs-renderer-flip-leave-active {
	position: absolute;
	display: none;
}
</style>
