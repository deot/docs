import { createBuiltinStyles, createCdnResolver } from '../cdn';
import { getPlaygroundSiteStyles, getPlaygroundStyleOverrides } from '../import-map';

// iframe 与 local 共用：内置 CSS → 站点 styles → 管理页覆盖。
export const createRuntimeStyleUrls = (cdnURL?: string): string[] => {
	const resolve = createCdnResolver(cdnURL);
	return [...new Set(Object.values({
		...createBuiltinStyles(cdnURL),
		...getPlaygroundSiteStyles(),
		...getPlaygroundStyleOverrides()
	}).map(resolve))];
};

interface SharedStyle {
	link: HTMLLinkElement;
	owned: boolean;
	references: number;
	failed: boolean;
	listeners: Set<(url: string) => void>;
	handleError: () => void;
}

const sharedStyles = new Map<string, SharedStyle>();

/**
 * 按 URL 引用计数共享 stylesheet：同一 URL 只插入一个 `<link>`，宿主已有的样式表复用且不删除。
 * URL 只按 `document.baseURI` 补全，CDN 转换（`resolveCdnURL`）由调用方先做。
 * @param urls 按加载顺序排列的样式 URL。
 * @param onError 当前引用的加载失败回调；已失败的 URL 会立即回调一次。
 * @returns 释放当前引用的函数，重复调用无效。
 */
export const acquireRuntimeStyles = (urls: string[], onError?: (url: string) => void): (() => void) => {
	// 每次 acquire 使用独立引用，即使调用者复用了同一个回调函数。
	const listener = onError && ((url: string) => onError(url));
	const records = [...new Set(urls.map(url => new URL(url, document.baseURI).href))].map((url) => {
		let record = sharedStyles.get(url);
		if (!record) {
			const existing = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')]
				.find(link => link.href === url && !link.disabled);
			const link = existing || document.createElement('link');
			const created: SharedStyle = {
				link,
				owned: !existing,
				references: 0,
				failed: false,
				listeners: new Set(),
				handleError: () => {
					created.failed = true;
					created.listeners.forEach(callback => callback(url));
				}
			};
			record = created;
			sharedStyles.set(url, record);
			link.addEventListener('error', record.handleError);
			if (!existing) {
				link.rel = 'stylesheet';
				link.href = url;
				link.setAttribute('data-playground-style', '');
				document.head.appendChild(link);
			}
		}
		record.references += 1;
		if (listener) {
			record.listeners.add(listener);
			if (record.failed) listener(url);
		}
		return { url, record };
	});
	let released = false;
	return () => {
		if (released) return;
		released = true;
		records.forEach(({ url, record }) => {
			if (listener) record.listeners.delete(listener);
			record.references -= 1;
			if (record.references) return;
			record.link.removeEventListener('error', record.handleError);
			if (record.owned) record.link.remove();
			if (sharedStyles.get(url) === record) sharedStyles.delete(url);
		});
	};
};
