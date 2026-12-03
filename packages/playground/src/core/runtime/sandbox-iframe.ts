import { onBeforeUnmount, unref, watch } from 'vue';
import type { Ref } from 'vue';
// 只引类型：auto-height 运行时依赖本模块。
import type { SandboxExposed } from './auto-height';

/**
 * - `container`：容器换了（iframe 也随之重新查找）。
 * - `iframe`：同一容器内换了 iframe。
 * - `load`：当前 iframe 触发 load。
 * - `mutation`：容器子树变化，iframe 未变。
 */
export type SandboxIframeReason = 'container' | 'iframe' | 'load' | 'mutation';

export interface SandboxIframeState {
	readonly container: HTMLElement | null;
	readonly iframe: HTMLIFrameElement | null;
}

export type SandboxIframeListener = (state: SandboxIframeState, reason: SandboxIframeReason) => void;

interface SandboxIframeTracker extends SandboxIframeState {
	container: HTMLElement | null;
	iframe: HTMLIFrameElement | null;
	listeners: Set<SandboxIframeListener>;
	stop: () => void;
}

const trackers = new WeakMap<Ref<SandboxExposed | null>, SandboxIframeTracker>();

const createTracker = (sandboxRef: Ref<SandboxExposed | null>): SandboxIframeTracker => {
	let observer: MutationObserver | null = null;
	const emit = (reason: SandboxIframeReason) => {
		tracker.listeners.forEach(listener => listener(tracker, reason));
	};
	const handleLoad = () => emit('load');
	const setIframe = (next: HTMLIFrameElement | null) => {
		if (tracker.iframe === next) return false;
		tracker.iframe?.removeEventListener('load', handleLoad);
		tracker.iframe = next;
		next?.addEventListener('load', handleLoad);
		return true;
	};
	const findIframe = () => tracker.container?.querySelector('iframe') ?? null;
	const sync = () => emit(setIframe(findIframe()) ? 'iframe' : 'mutation');
	const setContainer = (next: HTMLElement | null) => {
		if (tracker.container === next) return;
		observer?.disconnect();
		observer = null;
		tracker.container = next;
		if (next && typeof MutationObserver !== 'undefined') {
			observer = new MutationObserver(sync);
			observer.observe(next, { childList: true, subtree: true });
		}
		setIframe(findIframe());
		emit('container');
	};
	const tracker: SandboxIframeTracker = {
		container: null,
		iframe: null,
		listeners: new Set(),
		stop: () => {
			stopWatch();
			observer?.disconnect();
			observer = null;
			setIframe(null);
			tracker.container = null;
		}
	};
	const stopWatch = watch(
		() => unref(sandboxRef.value?.container) ?? null,
		setContainer,
		{ flush: 'post', immediate: true }
	);
	return tracker;
};

/**
 * 跟踪 sandbox 容器里的 iframe。同一个 sandboxRef 的多个调用共用一个 MutationObserver 和 load 监听。
 * 订阅时立即以 `container` 回调一次当前状态。
 * @param sandboxRef 当前预览实例。
 * @param onIframe 容器、iframe、load 或子树变化时调用。
 * @param enabled 为 false 时跳过回调；重新变为 true 时以 `container` 补一次。
 * @returns 当前容器与 iframe（只读，随跟踪更新）。
 */
export const useSandboxIframe = (
	sandboxRef: Ref<SandboxExposed | null>,
	onIframe: SandboxIframeListener,
	enabled?: () => boolean
): SandboxIframeState => {
	let tracker = trackers.get(sandboxRef);
	if (!tracker) {
		tracker = createTracker(sandboxRef);
		trackers.set(sandboxRef, tracker);
	}
	const current = tracker;
	const listener: SandboxIframeListener = (state, reason) => {
		if (!enabled || enabled()) onIframe(state, reason);
	};
	current.listeners.add(listener);
	listener(current, 'container');
	if (enabled) {
		watch(enabled, (value) => {
			if (value) onIframe(current, 'container');
		});
	}
	onBeforeUnmount(() => {
		current.listeners.delete(listener);
		if (current.listeners.size) return;
		current.stop();
		trackers.delete(sandboxRef);
	});
	return current;
};
