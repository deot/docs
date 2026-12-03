import { shallowRef } from 'vue';
import {
	getHighlightVersion,
	highlightCode as highlightSource,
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
