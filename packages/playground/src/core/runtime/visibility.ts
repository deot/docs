/** 提前多少开始挂载：一屏高度，滚动到时预览通常已经就绪。 */
export const PREVIEW_VISIBILITY_MARGIN = '100% 0px';

const SCROLLABLE_RE = /(?:auto|scroll|overlay)/u;

/**
 * 找到最近的纵向滚动容器。文档正文在站点自己的滚动容器里，
 * 以视口为 root 时 rootMargin 会被这一层裁掉，提前量就失效了。
 * @param element 起点元素。
 * @returns 滚动容器；没有时返回 null（以视口为 root）。
 */
export const findScrollParent = (element: Element | null): Element | null => {
	let current = element?.parentElement || null;
	while (current && current !== document.body && current !== document.documentElement) {
		const { overflowY } = getComputedStyle(current);
		if (SCROLLABLE_RE.test(overflowY) && current.scrollHeight > current.clientHeight) return current;
		current = current.parentElement;
	}
	return null;
};

/**
 * 元素进入（或接近）可视区域时调用一次 `onVisible`。
 * 无 IntersectionObserver 或没有元素时立即调用，保持旧环境的行为。
 * @param element 观察的元素。
 * @param onVisible 首次可见时的回调。
 * @returns 停止观察。
 */
export const observePreviewVisibility = (
	element: Element | null | undefined,
	onVisible: () => void
) => {
	if (!element || typeof IntersectionObserver === 'undefined') {
		onVisible();
		return () => undefined;
	}
	const observer = new IntersectionObserver((entries) => {
		if (!entries.some(entry => entry.isIntersecting)) return;
		observer.disconnect();
		onVisible();
	}, {
		root: findScrollParent(element),
		rootMargin: PREVIEW_VISIBILITY_MARGIN
	});
	observer.observe(element);
	return () => observer.disconnect();
};
