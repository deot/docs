import { shallowRef } from 'vue';
import {
	getHighlightVersion,
	highlightCode as highlightSource,
	highlightCodeLines,
	normalizeHighlightTabs,
	resolveHighlightLanguage,
	subscribeHighlight
} from '@deot/docs-theme';

export {
	registerVueHighlight,
	resolveHighlightLanguage,
	vueHighlight
} from '@deot/docs-theme';

// 按需语言加载完成后递增；在 computed 中读取即可自动重新高亮。
export const highlightVersion = shallowRef(getHighlightVersion());
subscribeHighlight(() => {
	highlightVersion.value = getHighlightVersion();
});

export const highlightCodeByLanguage = (code: string, language: string) => {
	void highlightVersion.value;
	return normalizeHighlightTabs(highlightSource(code, language || 'plaintext'));
};

export const highlightCode = (code: string, filename: string) =>
	highlightCodeByLanguage(code, resolveHighlightLanguage(filename));

/** 一次最多展开的行号数，防止 `{1-99999999}` 这类输入拖垮渲染。 */
const MAX_HIGHLIGHT_LINES = 10_000;

/**
 * 解析 VitePress 风格的行号集合，如 `2,4-6`；非法片段被忽略。
 * @param spec 行号描述，可带花括号。
 * @returns 从 1 开始的行号集合。
 */
export const parseHighlightLines = (spec = ''): Set<number> => {
	const lines = new Set<number>();
	for (const part of spec.replace(/[{}\s]/gu, '').split(',')) {
		const match = /^(\d+)(?:-(\d+))?$/u.exec(part);
		if (!match) continue;
		const start = Number(match[1]);
		const end = Number(match[2] ?? match[1]);
		if (start < 1 || end < start) continue;
		for (let line = start; line <= end && lines.size < MAX_HIGHLIGHT_LINES; line++) lines.add(line);
	}
	return lines;
};

/**
 * 代码块的高亮 HTML。带行号集合时逐行包成 `.docs-code-line`，被选中的行加 `is-highlighted`；
 * 行之间仍以换行连接，复制或读取 textContent 得到的仍是原始源码。
 * @param code 源码。
 * @param language 高亮语言。
 * @param lines 需要强调的行号（从 1 开始）。
 * @param preserveTabs 保留源码中的制表符（交给 CSS `tab-size`），使 textContent 与源码完全一致。
 * @returns 安全 HTML。
 */
export const renderCodeHtml = (
	code: string,
	language: string,
	lines?: ReadonlySet<number>,
	preserveTabs = false
) => {
	void highlightVersion.value;
	const normalize = preserveTabs ? (html: string) => html : normalizeHighlightTabs;
	if (!lines?.size) return normalize(highlightSource(code, language || 'plaintext'));
	const trailing = code.endsWith('\n') ? '\n' : '';
	return highlightCodeLines(trailing ? code.slice(0, -1) : code, language || 'plaintext')
		.map((line, index) => {
			const className = lines.has(index + 1) ? 'docs-code-line is-highlighted' : 'docs-code-line';
			return `<span class="${className}">${normalize(line)}</span>`;
		})
		.join('\n') + trailing;
};

const CODE_LABELS: Record<string, string> = {
	javascript: 'js',
	typescript: 'ts',
	plaintext: 'txt',
	xml: 'html'
};

/**
 * 代码块右上角的标签：有标题用标题，否则用语言简称，最后退回文件扩展名。
 * @param language 声明的语言。
 * @param filename 文件名。
 * @param title 代码块标题。
 * @returns 标签文本；没有可显示内容时为空串。
 */
export const resolveCodeLabel = (language = '', filename = '', title = '') => {
	if (title) return title;
	const name = language.toLowerCase();
	return CODE_LABELS[name] || name || filename.split('.').at(-1)?.toLowerCase() || '';
};
