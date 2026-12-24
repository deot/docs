import Markdown from './wrapper.vue';

export { Markdown };
export { parseMarkdownSearchSections, toMarkdownTabId } from './markdown';
export { mergePreviewVariablesByName, resolvePlaygroundProps } from './playground-props';
export { getDocsCheck } from './check';
export type {
	DocsCheckError,
	DocsCheckHooks,
	DocsCheckMountOptions,
	DocsCheckMountResult,
	DocsCheckPlayground
} from './check';
export { collectMarkdownHeadings, getMarkdownHeadingTitle } from './headings';
export { useDocsScrollHost } from './scroll-host';
export {
	createHistoryTabQueryAdapter,
	markdownTabQueryKey
} from './tab-query';
export type { MarkdownTabQueryAdapter } from './tab-query';
export type { MarkdownHeading } from './headings';
export type { DocsParentScroller, DocsScrollHostOptions, DocsScrollMetrics } from './scroll-host';
export type { MarkdownSearchDocument, MarkdownSearchSection } from './markdown';
export type {
	MarkdownIndicatorConfig,
	MarkdownIndicatorOptions,
	MarkdownPlaygroundConfig,
	MarkdownPlaygroundDefaults,
	MarkdownPlaygroundMobileDefaults,
	MarkdownPlaygroundMountProps,
	MarkdownPlaygroundPlatform,
	MarkdownPlatform,
	MarkdownTheme
} from './types';
