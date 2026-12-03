import type { InjectionKey, Ref } from 'vue';
import type { MarkdownHeading } from '@deot/docs-markdown';

export interface OutlineItem {
	children: OutlineItem[];
	id: string;
	level: number;
	text: string;
}

export const markdownArticleKey: InjectionKey<Ref<HTMLElement | undefined>> = Symbol('docs-markdown-article');

/**
 * 按标题层级把扁平大纲收成树，供嵌套列表渲染。
 * @param headings 扁平标题列表。
 * @returns 嵌套大纲树。
 */
export const buildOutlineTree = (
	headings: Array<Pick<MarkdownHeading, 'id' | 'level' | 'text'>>
): OutlineItem[] => {
	const root: OutlineItem[] = [];
	const stack: OutlineItem[] = [];
	for (const heading of headings) {
		const node: OutlineItem = {
			children: [],
			id: heading.id,
			level: heading.level,
			text: heading.text
		};
		while (stack.length && stack[stack.length - 1]!.level >= heading.level) {
			stack.pop();
		}
		const parent = stack[stack.length - 1];
		if (parent) parent.children.push(node);
		else root.push(node);
		stack.push(node);
	}
	return root;
};

/**
 * hash 可能对应的元素 id：原值与解码值。标题 id 现保留 Unicode 原文，
 * 解码值让旧版 `#%E6%A6%82…` 链接仍能命中；原值兼容含 `%` 的自定义 id
 * 以及 Router 已解码的 hash。
 * @param hash 当前 hash，可带井号。
 * @returns 去重后的候选 id；空 hash 返回空数组。
 */
export const getHashIdCandidates = (hash: string) => {
	const raw = hash.replace(/^#/, '');
	if (!raw) return [];
	try {
		const decoded = decodeURIComponent(raw);
		return decoded === raw ? [raw] : [raw, decoded];
	} catch {
		// 非法百分号序列仍可能与元素原始 id 匹配。
		return [raw];
	}
};

/**
 * 把路由 hash 对上 Markdown 标题 id，兼容编码和未编码两种形式。
 * @param hash 当前 hash，可带井号。
 * @param ids 已收集的标题 id。
 * @returns 匹配到的原始 id；没有匹配时为空字符串。
 */
export const matchOutlineHeadingId = (hash: string, ids: Iterable<string>) => {
	const candidates = getHashIdCandidates(hash);
	if (!candidates.length) return '';
	for (const id of ids) {
		if (candidates.includes(id)) return id;
	}
	return '';
};

/**
 * 根据标题相对滚动阈值的位置，选出当前应高亮的大纲条目。
 * @param headings 扁平标题列表。
 * @param options 滚动判定参数。
 * @param options.threshold 滚动容器顶部的判定线，相对视口。
 * @param options.isScrollEnd 是否已经滚到文档末尾。
 * @returns 当前标题 id。
 */
export const findActiveOutlineId = (
	headings: Array<Pick<MarkdownHeading, 'id' | 'element'>>,
	options: {
		isScrollEnd?: boolean;
		threshold: number;
	}
) => {
	if (!headings.length) return '';
	if (options.isScrollEnd) return headings[headings.length - 1]!.id;
	let active = headings[0]!.id;
	for (const heading of headings) {
		if (heading.element.getBoundingClientRect().top > options.threshold) break;
		active = heading.id;
	}
	return active;
};

/**
 * 大纲高度不能超过正文实际高度，也不能超出当前 content 可视区域。
 * @param articleHeight 正文列高度。
 * @param viewportHeight 主滚动容器可视高度。
 * @returns 大纲最大高度，单位 px。
 */
export const capOutlineMaxHeight = (articleHeight: number, viewportHeight: number) => {
	const article = Math.max(0, articleHeight);
	const viewport = Math.max(0, viewportHeight);
	if (!article) return viewport;
	if (!viewport) return article;
	return Math.min(article, viewport);
};

/** 大纲上下 padding + 标题行高 + 间距，需从 max-height 中扣除。 */
export const OUTLINE_CHROME = 40 + 96 + 12 + 24;

/**
 * 计算大纲内部 Scroller 高度：内容更短时收缩，绝不超过扣除 chrome 后的可用高度。
 * @param maxHeight 大纲根节点最大高度（含 padding）。
 * @param listSize 大纲列表内容高度。
 * @returns Scroller 高度，单位 px。
 */
export const resolveOutlineScrollerHeight = (maxHeight: number, listSize: number) => {
	const available = Math.max(0, maxHeight - OUTLINE_CHROME);
	if (!available) return 0;
	if (listSize > 0) return Math.min(listSize, available);
	return Math.min(48, available);
};
