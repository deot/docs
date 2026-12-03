<template>
	<div class="docs-renderer-thumbnail" @click="handleClick">
		<div class="docs-renderer-thumbnail__canvas" :style="canvasStyle">
			<div
				v-for="node in nodes"
				:key="node.id"
				class="docs-renderer-thumbnail__node"
				:style="nodeStyle(node.placement)"
			/>
			<div
				class="docs-renderer-thumbnail__visible"
				:style="visibleStyle"
				@mousedown.stop="handleVisibleDown"
				@click.stop
			/>
		</div>
	</div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import type { CSSProperties } from 'vue';
import type { RendererDraggableNode, RendererPlacement } from '../../types';

const WIDTH = 192;
const HEIGHT = 108;

const props = defineProps<{
	/**
	 * 画板逻辑尺寸；没有自由布局时为 null。
	 */
	page: { width: number; height: number } | null;
	nodes: readonly RendererDraggableNode[];
	scale: number;
	viewportWidth: number;
	viewportHeight: number;
	scrollLeft: number;
	scrollTop: number;
	/**
	 * 返回 Scroller 的真实滚动层。
	 */
	getScrollWrapper: () => HTMLElement | null;
}>();

const shrink = computed(() => props.page
	? Math.max(props.page.width / WIDTH, props.page.height / HEIGHT)
	: 1);
const canvasStyle: CSSProperties = { width: `${WIDTH}px`, height: `${HEIGHT}px` };
const nodeStyle = (placement: RendererPlacement): CSSProperties => ({
	left: `${placement.x / shrink.value}px`,
	top: `${placement.y / shrink.value}px`,
	width: `${placement.width / shrink.value}px`,
	height: `${placement.height / shrink.value}px`
});
const visibleStyle = computed<CSSProperties>(() => {
	const ratio = shrink.value * (props.scale || 1);
	const visibleW = Math.min((props.viewportWidth || 0) / ratio, WIDTH);
	const visibleH = Math.min((props.viewportHeight || 0) / ratio, HEIGHT);
	const left = (props.scrollLeft || 0) / ratio;
	const top = (props.scrollTop || 0) / ratio;
	return {
		width: `${visibleW}px`,
		height: `${visibleH}px`,
		left: `${left + visibleW > WIDTH ? WIDTH - visibleW : left}px`,
		top: `${top + visibleH > HEIGHT ? HEIGHT - visibleH : top}px`
	};
});
const handleClick = (event: MouseEvent) => {
	const wrapper = props.getScrollWrapper();
	if (!wrapper || !props.page) return;
	const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const x = (event.clientX - rect.left) * shrink.value;
	const y = (event.clientY - rect.top) * shrink.value;
	wrapper.scrollTo({
		left: x * props.scale - wrapper.clientWidth / 2,
		top: y * props.scale - wrapper.clientHeight / 2,
		behavior: 'smooth'
	});
};
let last = { x: 0, y: 0 };
const handlePan = (event: MouseEvent) => {
	const wrapper = props.getScrollWrapper();
	if (!wrapper) return;
	const ratio = shrink.value * props.scale;
	const x = wrapper.scrollLeft + (event.clientX - last.x) * ratio;
	const y = wrapper.scrollTop + (event.clientY - last.y) * ratio;
	last = { x: event.clientX, y: event.clientY };
	const maxX = Math.max(0, wrapper.scrollWidth - wrapper.clientWidth);
	const maxY = Math.max(0, wrapper.scrollHeight - wrapper.clientHeight);
	wrapper.scrollLeft = Math.min(maxX, Math.max(0, x));
	wrapper.scrollTop = Math.min(maxY, Math.max(0, y));
};
const stopPan = () => {
	window.removeEventListener('mousemove', handlePan);
	window.removeEventListener('mouseup', stopPan);
};
const handleVisibleDown = (event: MouseEvent) => {
	last = { x: event.clientX, y: event.clientY };
	window.addEventListener('mousemove', handlePan);
	window.addEventListener('mouseup', stopPan);
};
onBeforeUnmount(stopPan);
</script>
<style lang="scss">
@use '../../../node_modules/@deot/docs-theme/src/functions' as *;

.docs-renderer-thumbnail {
	position: absolute;
	right: 10px;
	bottom: 50px;
	z-index: 30;
	cursor: pointer;
	background: varfix(background-color-lightest);
	border: 1px solid varfix(color-primary);

	&__canvas {
		position: relative;
		overflow: hidden;
		background: varfix(background-color-lightest);
	}

	&__node {
		position: absolute;
		background: varfix(background-color-lighter);
	}

	&__visible {
		position: absolute;
		z-index: 2;
		cursor: move;
		background: color-mix(in srgb, varfix(foreground-color-dark) 50%, transparent);
		border: 1px solid varfix(border-color);
		box-sizing: border-box;
	}
}
</style>
