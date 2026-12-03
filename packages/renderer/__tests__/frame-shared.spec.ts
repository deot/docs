// @vitest-environment jsdom

import { defineComponent, h, nextTick, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import type { RendererModuleCatalog } from '../src/catalog';
import type { RendererModuleDefinition, RendererNode } from '../src/types';
import { RendererStore } from '../src/store';
import { createEmptyRendererDocument } from '../src/document';
import { RENDERER_WIDGET_MIME } from '../src/widget/constants';
import {
	frameViewportStyle,
	getFrameScrollWrapper,
	isWidgetDrag,
	parseWidgetDrop,
	useFrameCapabilities,
	useFrameZoom
} from '../src/frame/shared/use-frame';
import { rendererContextMenuItems } from '../src/frame/draggable/right-menu/use-context-menu';
import { RENDERER_RIGHT_MENU } from '../src/frame/draggable/right-menu/constants';

const dropEvent = (types: string[], data = '') => ({
	dataTransfer: {
		types,
		getData: (type: string) => (type === RENDERER_WIDGET_MIME ? data : '')
	}
}) as unknown as DragEvent;

const node = (id: string, type: string): RendererNode => ({
	id,
	module: { type, version: 1, props: {} },
	placement: { x: 0, y: 0, width: 10, height: 10, rotate: 0, zIndex: 1 }
});

describe('frame shared helpers', () => {
	it('detects and parses widget drops', () => {
		expect(isWidgetDrag(dropEvent([RENDERER_WIDGET_MIME]))).toBe(true);
		expect(isWidgetDrag(dropEvent(['text/plain']))).toBe(false);
		expect(isWidgetDrag({ dataTransfer: null } as unknown as DragEvent)).toBe(false);
		expect(parseWidgetDrop(dropEvent([RENDERER_WIDGET_MIME], '{"type":"text","presetKey":"lead"}')))
			.toEqual({ type: 'text', presetKey: 'lead' });
		expect(parseWidgetDrop(dropEvent([RENDERER_WIDGET_MIME], '{broken'))).toBeUndefined();
		expect(parseWidgetDrop(dropEvent([RENDERER_WIDGET_MIME], '{"presetKey":"lead"}'))).toBeUndefined();
		expect(parseWidgetDrop(dropEvent([RENDERER_WIDGET_MIME], 'null'))).toBeUndefined();
		expect(parseWidgetDrop(dropEvent([]))).toBeUndefined();
	});

	it('pads the frame viewport around the scaled canvas', () => {
		expect(frameViewportStyle(1000, 600, 400, 48)).toEqual({
			boxSizing: 'border-box',
			width: '1000px',
			height: '496px',
			padding: '48px'
		});
		expect(frameViewportStyle(300, 600, 400, 20).width).toBe('640px');
	});

	it('loads per-node capabilities and ignores stale or failing modules', async () => {
		let release: (() => void) | undefined;
		const get = vi.fn(async (type: string) => {
			if (type === 'broken') throw new Error('offline');
			if (type === 'slow') await new Promise<void>((resolve) => { release = resolve; });
			return {
				frames: { draggable: { initialPlacement: () => ({}), movable: type !== 'pinned' } }
			} as unknown as RendererModuleDefinition;
		});
		const catalog = { get } as unknown as RendererModuleCatalog;
		const blocks = ref<RendererNode[]>([node('a', 'text'), node('b', 'broken'), node('c', 'slow')]);
		let api: ReturnType<typeof useFrameCapabilities<'draggable'>> | undefined;
		const wrapper = mount(defineComponent({
			setup() {
				api = useFrameCapabilities({ catalog }, 'draggable', blocks);
				return () => h('div');
			}
		}));
		await flushPromises();
		blocks.value = [node('a', 'text'), node('d', 'pinned')];
		await flushPromises();
		expect(api!.capabilityFor('a')).toBeDefined();
		expect(api!.capabilityFor('d')?.movable).toBe(false);
		release?.();
		await flushPromises();
		// 旧一代加载晚到，不得覆盖新结果。
		expect(api!.capabilityFor('c')).toBeUndefined();
		expect(api!.capabilityFor('b')).toBeUndefined();
		wrapper.unmount();
	});

	it('syncs the Scroller size and keeps only the latest zoom', async () => {
		const store = new RendererStore(createEmptyRendererDocument('draggable'));
		const root = ref<HTMLElement>();
		const refresh = vi.fn(async () => {
			throw new Error('not ready');
		});
		let api: ReturnType<typeof useFrameZoom> | undefined;
		const wrapper = mount(defineComponent({
			setup() {
				api = useFrameZoom({
					store,
					root,
					scroller: ref({ refresh }),
					canvas: () => null,
					selected: () => null
				});
				return () => h('div', { ref: root }, [h('div', { class: 'vc-scroller' })]);
			}
		}));
		await nextTick();
		const wrapper$ = getFrameScrollWrapper(root.value)!;
		expect(api!.getScrollWrapper()).toBe(wrapper$);
		Object.defineProperties(wrapper$, {
			clientWidth: { configurable: true, value: 640 },
			clientHeight: { configurable: true, value: 360 }
		});
		api!.syncViewportSize();
		expect(api!.viewportSize.value).toEqual({ width: 640, height: 360 });
		const first = api!.handleScaleUpdate(0.5);
		const second = api!.handleScaleUpdate(0.75);
		await Promise.all([first, second]);
		expect(store.viewport.scale).toBe(0.75);
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(getFrameScrollWrapper(null)).toBeNull();
		wrapper.unmount();
	});

	it('builds context menu items per node kind', () => {
		const plain = node('a', 'text') as Parameters<typeof rendererContextMenuItems>[0];
		const group = node('g', 'selection') as Parameters<typeof rendererContextMenuItems>[0];
		expect(rendererContextMenuItems(null, false)).toEqual([]);
		expect(rendererContextMenuItems(null, true)).toEqual([RENDERER_RIGHT_MENU.PASTE]);
		expect(rendererContextMenuItems(plain, false)).toContain(RENDERER_RIGHT_MENU.UP);
		expect(rendererContextMenuItems(group, true)).toEqual(expect.arrayContaining([
			RENDERER_RIGHT_MENU.SELECTION,
			RENDERER_RIGHT_MENU.PASTE
		]));
		expect(rendererContextMenuItems(group, false)).not.toContain(RENDERER_RIGHT_MENU.UP);
	});
});
