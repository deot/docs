<template>
	<div class="docs-markdown" :class="`docs-markdown--${resolvedTheme}`">
		<MarkdownIndicator
			v-if="indicatorOptions && content"
			:target="content"
			:options="indicatorOptions"
		/>
		<div ref="content" class="docs-markdown-reset" v-markdown="markdownBinding"></div>
	</div>
</template>
<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { provideLocale, useLocale } from '@deot/docs-locale';
import type { Language } from '@deot/docs-locale';
import { vMarkdown } from './directive';
import MarkdownIndicator from './indicator.vue';
import {
	createHistoryTabQueryAdapter,
	markdownTabQueryKey
} from './tab-query';
import type { MarkdownTabQueryAdapter } from './tab-query';
import type {
	MarkdownIndicatorConfig,
	MarkdownPlaygroundDefaults,
	MarkdownPlaygroundPlatform,
	MarkdownPlatform,
	MarkdownTheme
} from './types';

// 后续再处理内容变更。
const emit = defineEmits<{
	'update:modelValue': [value: string];
	'change': [value: string];
	'rendered': [source: string, sourceLines: number[]];
	'platforms': [platforms: MarkdownPlaygroundPlatform[]];
}>();
const props = withDefaults(defineProps<{
	indicator?: MarkdownIndicatorConfig;
	locale?: Language;
	/**
	 * 排版皮肤。与站点 light/dark（`data-doc-theme`）正交。
	 */
	theme?: MarkdownTheme;
	/**
	 * Playground 站点默认 props。`:::playground` 块配置会浅合并覆盖。
	 */
	playground?: MarkdownPlaygroundDefaults;
	/**
	 * `?tab=` 读写；未传时优先 inject，再回退 history 适配器。
	 */
	tabQuery?: MarkdownTabQueryAdapter;
	/**
	 * 在示例上方显示 Playground 配置警告（未知键、mobile 下不生效的键等）。
	 * 警告总会输出到 `console.warn`；Client 在开发模式下开启显示。
	 */
	showPlaygroundWarnings?: boolean;
	/**
	 * 只显示某一端的示例小节，公共内容始终保留；全文只有一端示例时不过滤。
	 */
	platform?: MarkdownPlatform;
	modelValue?: string;
	value?: string;
}>(), {
	indicator: true,
	theme: 'default',
	playground: () => ({}),
	showPlaygroundWarnings: false,
	platform: 'all'
});

const content = ref<HTMLElement>();
const inheritedLocale = useLocale();
const locale = computed(() => props.locale || inheritedLocale.locale.value);
provideLocale(locale);
const indicatorOptions = computed(() => {
	if (props.indicator === false) return undefined;
	return typeof props.indicator === 'object' ? props.indicator : {};
});
const resolvedTheme = computed<MarkdownTheme>(() => (
	props.theme === 'traditional' ? 'traditional' : 'default'
));
const injectedTabQuery = inject(markdownTabQueryKey, null);
const historyTabQuery = createHistoryTabQueryAdapter();
const resolvedTabQuery = computed(() => (
	props.tabQuery || injectedTabQuery || historyTabQuery
));

// 即使 modelValue 是合法的空文档，它仍然是唯一可信的数据源。
const source = computed(() => typeof props.modelValue === 'string'
	? props.modelValue
	: props.value);
const markdownBinding = computed(() => ({
	source: source.value,
	onRendered: (value: string, sourceLines: number[]) => emit('rendered', value, sourceLines),
	locale: locale.value,
	playground: props.playground,
	tabQuery: resolvedTabQuery.value,
	showPlaygroundWarnings: props.showPlaygroundWarnings,
	platform: props.platform,
	onPlatforms: (value: MarkdownPlaygroundPlatform[]) => emit('platforms', value)
}));
</script>
<style lang="scss">
@use '@deot/style/src/mixins/bem' as *;
@use './themes/default';
@use './themes/traditional';

@include block(docs-markdown) {
	position: relative;
}

// 作者样式里的 display 会盖过浏览器默认的 [hidden]。
.docs-markdown-reset > [hidden] {
	display: none !important;
}
</style>
