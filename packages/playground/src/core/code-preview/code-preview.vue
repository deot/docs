<template>
	<div class="docs-code-preview">
		<span
			v-if="languageLabel"
			class="docs-code-preview__language"
			:title="languageLabel"
		>{{ languageLabel }}</span>
		<Clipboard
			class="docs-code-preview__copy"
			:value="code"
			tag="button"
			type="button"
			:title="resolvedCopyLabel"
			:aria-label="resolvedCopyLabel"
		>
			<PlaygroundIcon name="copy" />
		</Clipboard>
		<Scroller
			class="docs-code-preview__scroller"
			:auto-resize="true"
			:native="false"
			:show-bar="true"
			height="100%"
		>
			<!-- eslint-disable-next-line vue/no-v-html -->
			<pre class="docs-code-preview__code"><code class="hljs" v-html="highlightedCode"></code></pre>
		</Scroller>
	</div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { Clipboard, Scroller } from '@deot/vc';
import { useLocale } from '@deot/docs-locale';
import type { Language } from '@deot/docs-locale';
import {
	highlightVersion,
	parseHighlightLines,
	renderCodeHtml,
	resolveCodeLabel,
	resolveHighlightLanguage
} from '../../highlight';
import PlaygroundIcon from '../../icon';
import { ensureCodePreviewStyle } from './style';

ensureCodePreviewStyle();

const props = withDefaults(defineProps<{
	code: string;
	filename?: string;
	language?: string;
	copyLabel?: string;
	locale?: Language;
	/**
	 * 代码块标题，替代右上角的语言标签。
	 */
	title?: string;
	/**
	 * 强调的行号，如 `2,4-6`。
	 */
	highlightLines?: string;
	/**
	 * 已高亮的 HTML（Markdown 渲染期产出）。与 `htmlVersion` 一致时直接使用，避免重复高亮。
	 */
	html?: string;
	/**
	 * 生成 `html` 时的高亮语言版本；按需语言加载后版本变化，会改为重新高亮。
	 */
	htmlVersion?: number;
}>(), {
	filename: '',
	language: '',
	copyLabel: undefined,
	title: '',
	highlightLines: '',
	html: undefined,
	htmlVersion: undefined
});
const { t } = useLocale(computed(() => props.locale));
const resolvedCopyLabel = computed(() => props.copyLabel || t('playground.common.copyCode'));
const languageLabel = computed(() => resolveCodeLabel(props.language, props.filename, props.title));
const highlightLanguage = computed(() => props.language
	|| resolveHighlightLanguage(props.filename)
);
const lines = computed(() => parseHighlightLines(props.highlightLines));
const highlightedCode = computed(() => {
	if (props.html !== undefined && props.htmlVersion === highlightVersion.value) return props.html;
	return renderCodeHtml(props.code, highlightLanguage.value, lines.value);
});
</script>
