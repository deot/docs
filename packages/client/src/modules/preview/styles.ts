import type { LocationQuery } from 'vue-router';
import { acquireRuntimeStyles, resolveCdnURL } from '@deot/docs-playground';

/**
 * 单个 styles 参数按逗号分隔；重复参数各自是一条完整 URL。
 * @param value Router 已解码的 styles 参数。
 * @param base 用于解析站点根路径的页面地址。
 * @returns 按声明顺序去重的样式 URL。
 */
export const parsePreviewStyleUrls = (value: LocationQuery[string] | undefined, base: string): string[] => {
	const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
	return [...new Set(items.flatMap((item) => {
		const href = item?.trim();
		if (!href) return [];
		if (href.includes('\\') || (!/^https?:\/\//i.test(href) && !(href.startsWith('/') && !href.startsWith('//')))) {
			throw new TypeError(`Invalid stylesheet URL: ${href}`);
		}
		const url = new URL(href, base);
		if (!/^https?:$/.test(url.protocol)) throw new TypeError(`Invalid stylesheet URL: ${href}`);
		return [url.href];
	}))];
};

/**
 * 与 Playground 共用一份引用计数，同一 URL 只有一个 `<link>`，任一方都不会删掉对方仍在用的节点。
 * @param urls 已归一化的样式 URL，按加载顺序排列。
 * @param onError 当前预览的样式加载错误回调。
 * @returns 释放当前预览引用的函数。
 */
export const acquirePreviewStyles = (urls: string[], onError: (url: string) => void) => (
	acquireRuntimeStyles(urls.map(url => resolveCdnURL(url)), onError)
);
