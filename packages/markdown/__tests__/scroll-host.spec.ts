// @vitest-environment jsdom

import { defineComponent, h, nextTick, provide, shallowRef } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { useDocsScrollHost } from '../src/scroll-host';
import type { DocsParentScroller, DocsScrollHostOptions } from '../src/scroll-host';

const mockAnimationFrames = () => {
	const callbacks = new Map<number, FrameRequestCallback>();
	let nextId = 0;
	const request = vi.fn((callback: FrameRequestCallback) => {
		callbacks.set(++nextId, callback);
		return nextId;
	});
	const cancel = vi.fn((id: number) => callbacks.delete(id));
	vi.stubGlobal('requestAnimationFrame', request);
	vi.stubGlobal('cancelAnimationFrame', cancel);
	return {
		cancel,
		flush: () => {
			const pending = [...callbacks.values()];
			callbacks.clear();
			pending.forEach(callback => callback(0));
		},
		request
	};
};

const setup = (
	target: HTMLElement | undefined,
	options: DocsScrollHostOptions,
	parent?: DocsParentScroller
) => {
	const current = shallowRef(target);
	let api!: ReturnType<typeof useDocsScrollHost>;
	const Child = defineComponent({
		setup() {
			api = useDocsScrollHost(current, options);
			return () => null;
		}
	});
	const wrapper = mount(defineComponent({
		setup() {
			if (parent) provide('vc-scroller', parent);
			return () => h(Child);
		}
	}));
	return { api: () => api, current, wrapper };
};

describe('useDocsScrollHost', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		document.body.innerHTML = '';
	});

	it('coalesces window scroll, resize and article mutations per frame', async () => {
		const frames = mockAnimationFrames();
		const article = document.createElement('div');
		article.innerHTML = '<p>text</p><div class="docs-playground"><span>live</span></div>';
		document.body.append(article);
		const onScroll = vi.fn();
		const onMutate = vi.fn();
		const onResize = vi.fn();
		const onTarget = vi.fn();
		const { api, current, wrapper } = setup(article, { onMutate, onResize, onScroll, onTarget });
		await flushPromises();
		expect(onTarget).toHaveBeenCalledWith(article);

		window.dispatchEvent(new Event('scroll'));
		window.dispatchEvent(new Event('scroll'));
		window.dispatchEvent(new Event('resize'));
		frames.flush();
		expect(onScroll).toHaveBeenCalledTimes(1);
		expect(onResize).toHaveBeenCalledTimes(1);

		// Playground 内部的持续变化不触发重扫，正文其余变化会。
		article.querySelector('.docs-playground span')!.textContent = 'tick';
		article.querySelector('.docs-playground')!.append(document.createElement('i'));
		await flushPromises();
		frames.flush();
		expect(onMutate).not.toHaveBeenCalled();
		article.querySelector('p')!.textContent = 'changed';
		await flushPromises();
		frames.flush();
		expect(onMutate).toHaveBeenCalledTimes(1);
		// 按端过滤和 tabs 只切换 hidden，也需要重扫标题。
		article.querySelector('p')!.hidden = true;
		await flushPromises();
		frames.flush();
		expect(onMutate).toHaveBeenCalledTimes(2);

		Object.defineProperty(window, 'innerHeight', { configurable: true, value: 700 });
		expect(api().getHostTop()).toBe(0);
		expect(api().getViewportHeight()).toBe(700);
		expect(api().getMetrics().clientHeight).toBe(700);
		const scrollTo = vi.fn();
		vi.stubGlobal('scrollTo', scrollTo);
		api().scrollTo(120, 'smooth');
		expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', top: 120 });

		current.value = undefined;
		await flushPromises();
		expect(onTarget).toHaveBeenLastCalledWith(undefined);
		window.dispatchEvent(new Event('scroll'));
		frames.flush();
		expect(onScroll).toHaveBeenCalledTimes(1);

		// 卸载早于重新订阅的 nextTick：旧任务不得再挂监听，也就没有待取消的帧。
		current.value = article;
		await nextTick();
		window.dispatchEvent(new Event('scroll'));
		wrapper.unmount();
		await flushPromises();
		window.dispatchEvent(new Event('scroll'));
		expect(frames.cancel).not.toHaveBeenCalled();
	});

	it('reads metrics from the injected Scroller and falls back when it cannot subscribe', async () => {
		mockAnimationFrames();
		const article = document.createElement('div');
		const scrollerWrapper = document.createElement('div');
		Object.defineProperty(scrollerWrapper, 'clientHeight', { value: 0 });
		Object.defineProperty(scrollerWrapper, 'scrollHeight', { value: 0 });
		const setScrollTop = vi.fn();
		const off = vi.fn();
		const { api, wrapper } = setup(article, {}, {
			clientHeight: 600,
			off,
			on: vi.fn(),
			scrollHeight: 2000,
			scrollTop: 1400,
			setScrollTop,
			wrapper: scrollerWrapper
		});
		await flushPromises();
		expect(api().getViewportHeight()).toBe(600);
		expect(api().getMetrics()).toEqual({ clientHeight: 600, scrollHeight: 2000, scrollTop: 1400 });
		expect(api().isScrollEnd()).toBe(true);
		api().scrollTo(10);
		expect(setScrollTop).toHaveBeenCalledWith(10);
		wrapper.unmount();
		expect(off).toHaveBeenCalledTimes(1);

		const failing = setup(article, {}, {
			on: () => {
				throw new Error('unavailable');
			}
		});
		await flushPromises();
		expect(failing.api().getMetrics().scrollTop).toBe(window.scrollY);
		expect(failing.api().isScrollEnd()).toBe(false);
		failing.wrapper.unmount();
	});

	it('finds a native scroll host across Shadow DOM', async () => {
		const frames = mockAnimationFrames();
		const scroller = document.createElement('div');
		scroller.style.overflow = 'auto';
		Object.defineProperty(scroller, 'clientHeight', { value: 120 });
		Object.defineProperty(scroller, 'scrollHeight', { value: 480 });
		const host = document.createElement('div');
		const shadow = host.attachShadow({ mode: 'open' });
		const article = document.createElement('div');
		shadow.append(article);
		scroller.append(host);
		document.body.append(scroller);
		const onScroll = vi.fn();
		const { api, wrapper } = setup(article, { onScroll });
		await flushPromises();
		expect(api().getMetrics()).toEqual({
			clientHeight: 120,
			scrollHeight: 480,
			scrollTop: 0
		});
		expect(api().getViewportHeight()).toBe(120);
		scroller.dispatchEvent(new Event('scroll'));
		frames.flush();
		expect(onScroll).toHaveBeenCalledTimes(1);
		wrapper.unmount();
	});
});
