import { shallowRef } from 'vue';
import {
	getHighlightVersion,
	highlightCode as highlightSource,
	highlightCodeLines as highlightSourceLines,
	subscribeHighlight
} from '@deot/docs-theme';

// 按需语言加载完成后递增；在 computed 中调用高亮函数即可自动重新渲染。
const highlightVersion = shallowRef(getHighlightVersion());
subscribeHighlight(() => {
	highlightVersion.value = getHighlightVersion();
});

export const highlightCode = (content: string, language: string) => {
	void highlightVersion.value;
	return highlightSource(content, language);
};

export const highlightCodeLines = (content: string, language: string): string[] => {
	void highlightVersion.value;
	return highlightSourceLines(content, language);
};
