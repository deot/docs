import { inject, nextTick, onBeforeUnmount, toValue, watch } from 'vue';
import { getScroller } from '@deot/helper-dom';
import type { MaybeRefOrGetter } from 'vue';

/** `vc-scroller` 注入的父级 Scroller；旧版本或非 vc 实现可能缺字段，全部按可选处理。 */
export interface DocsParentScroller {
	clientHeight?: number;
	off?: (listener: () => void) => void;
	on?: (listener: () => void) => void;
	scrollHeight?: number;
	scrollTop?: number;
	setScrollTop?: (value: number) => void;
	wrapper?: HTMLElement;
}

export interface DocsScrollMetrics {
	clientHeight: number;
	scrollHeight: number;
	scrollTop: number;
}

export interface DocsScrollHostOptions {
	/** 正文内容变化（已按帧合并；忽略 Playground 内部变化）。 */
	onMutate?: () => void;
	/** 窗口、正文或滚动容器尺寸变化（已按帧合并）。 */
	onResize?: () => void;
	/** 主滚动位置变化（已按帧合并）。 */
	onScroll?: () => void;
	/** 完成订阅后调用；target 为空时传入 undefined。 */
	onTarget?: (target: HTMLElement | undefined) => void;
}

/** Playground 预览会持续改写自身 DOM，其中的标题也不进大纲，不必触发重扫。 */
const IGNORED_MUTATION_ROOT = '.docs-playground';

const isRelevantMutation = (record: MutationRecord) => {
	const node = record.target;
	const element = node instanceof Element ? node : node.parentElement;
	return !element?.closest(IGNORED_MUTATION_ROOT);
};

/**
 * 把同一帧内的多次调用合并为一次。
 * @param run 帧回调。
 * @returns 调度与取消函数。
 */
const createFrameTask = (run: () => void) => {
	let frame = 0;
	return {
		cancel: () => {
			if (frame) cancelAnimationFrame(frame);
			frame = 0;
		},
		schedule: () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				run();
			});
		}
	};
};

/**
 * 跟随 Markdown 正文所在的滚动宿主：优先使用注入的 Scroller，其次向上查找原生滚动层，
 * 最后回退到 window。统一处理滚动订阅、窗口 resize、正文 Mutation / Resize 观察，
 * 以及 target 切换时的旧任务失效。
 * @param target 正文根节点。
 * @param options 各类变化的回调，均已按帧合并。
 * @returns 滚动宿主的度量与操作。
 */
export const useDocsScrollHost = (
	target: MaybeRefOrGetter<HTMLElement | undefined>,
	options: DocsScrollHostOptions
) => {
	const parentScroller = inject<DocsParentScroller | null>('vc-scroller', null);
	const scrollTask = createFrameTask(() => options.onScroll?.());
	const mutateTask = createFrameTask(() => options.onMutate?.());
	const resizeTask = createFrameTask(() => options.onResize?.());
	let host: HTMLElement | Window | undefined;
	let usesParentScroller = false;
	let mutationObserver: MutationObserver | undefined;
	let resizeObserver: ResizeObserver | undefined;
	let generation = 0;

	const handleMutations = (records: MutationRecord[]) => {
		if (records.some(isRelevantMutation)) mutateTask.schedule();
	};

	/** @returns 滚动容器元素；window 滚动时为空。 */
	const getHostElement = () => (
		usesParentScroller
			? parentScroller?.wrapper
			: (host instanceof HTMLElement ? host : undefined)
	);

	/** @returns 滚动容器顶部相对视口的位置，window 为 0。 */
	const getHostTop = () => getHostElement()?.getBoundingClientRect().top || 0;

	/** @returns 滚动容器可视高度，取不到时回退到 window.innerHeight。 */
	const getViewportHeight = () => (
		getHostElement()?.clientHeight
		|| (usesParentScroller ? parentScroller?.clientHeight : 0)
		|| window.innerHeight
	);

	/** @returns 当前滚动偏移、可视高度和内容总高度。 */
	const getMetrics = (): DocsScrollMetrics => {
		if (usesParentScroller) {
			const wrapper = parentScroller?.wrapper;
			return {
				clientHeight: parentScroller?.clientHeight || wrapper?.clientHeight || 0,
				scrollHeight: parentScroller?.scrollHeight || wrapper?.scrollHeight || 0,
				scrollTop: parentScroller?.scrollTop || 0
			};
		}
		if (host instanceof HTMLElement) {
			return {
				clientHeight: host.clientHeight,
				scrollHeight: host.scrollHeight,
				scrollTop: host.scrollTop
			};
		}
		return {
			clientHeight: window.innerHeight,
			scrollHeight: document.documentElement.scrollHeight,
			scrollTop: window.scrollY
		};
	};

	/** @returns 是否已滚到内容末尾。 */
	const isScrollEnd = () => {
		const { clientHeight, scrollHeight, scrollTop } = getMetrics();
		return scrollHeight > clientHeight && scrollTop + clientHeight >= scrollHeight - 1;
	};

	/**
	 * 滚动到指定偏移。
	 * @param top 目标 scrollTop。
	 * @param behavior 原生滚动行为。
	 */
	const scrollTo = (top: number, behavior: ScrollBehavior = 'auto') => {
		if (usesParentScroller && parentScroller?.setScrollTop) {
			parentScroller.setScrollTop(top);
			return;
		}
		(host || window).scrollTo({ behavior, top });
	};

	/**
	 * 追加尺寸观察对象，例如消费方自身的布局节点；target 清理时一并解除。
	 * @param element 要观察的节点。
	 */
	const observeResize = (element?: Element | null) => {
		if (element) resizeObserver?.observe(element);
	};

	const cleanup = () => {
		mutationObserver?.disconnect();
		mutationObserver = undefined;
		resizeObserver?.disconnect();
		resizeObserver = undefined;
		window.removeEventListener('resize', resizeTask.schedule);
		if (usesParentScroller) parentScroller?.off?.(scrollTask.schedule);
		else host?.removeEventListener('scroll', scrollTask.schedule);
		usesParentScroller = false;
		host = undefined;
	};

	const subscribeScroll = (element: HTMLElement) => {
		// Scroller 的滚动事件不一定来自原生 DOM，必须优先使用其注入的订阅接口。
		try {
			if (parentScroller?.on) {
				usesParentScroller = true;
				parentScroller.on(scrollTask.schedule);
				host = parentScroller.wrapper || window;
				return;
			}
			host = getScroller(element) || window;
		} catch {
			usesParentScroller = false;
			host = window;
		}
		host.addEventListener('scroll', scrollTask.schedule, { passive: true });
	};

	const setup = async () => {
		const current = ++generation;
		cleanup();
		await nextTick();
		// target 切换或组件卸载后，旧 nextTick 任务不得重新注册监听。
		if (current !== generation) return;
		const element = toValue(target);
		if (!element) {
			options.onTarget?.(undefined);
			return;
		}
		subscribeScroll(element);
		window.addEventListener('resize', resizeTask.schedule, { passive: true });
		mutationObserver = new MutationObserver(handleMutations);
		mutationObserver.observe(element, {
			attributeFilter: ['hidden'],
			characterData: true,
			childList: true,
			subtree: true
		});
		if (typeof ResizeObserver !== 'undefined') {
			resizeObserver = new ResizeObserver(resizeTask.schedule);
			observeResize(element);
			observeResize(getHostElement());
		}
		options.onTarget?.(element);
	};

	watch(() => toValue(target), setup, { immediate: true, flush: 'post' });
	onBeforeUnmount(() => {
		generation++;
		cleanup();
		scrollTask.cancel();
		mutateTask.cancel();
		resizeTask.cancel();
	});

	return {
		getHostTop,
		getMetrics,
		getViewportHeight,
		isScrollEnd,
		observeResize,
		scrollTo
	};
};
