<template>
	<header class="docs-page-header">
		<div v-if="section" class="docs-page-header__start">
			<p class="docs-page-header__eyebrow">{{ section.label }}</p>
		</div>
		<div class="docs-page-header__end">
			<PlatformToggle v-if="platforms.length > 1" />
			<ContentWidthToggle />
		</div>
	</header>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { sidebarItems } from '../../modules/sidebar';
import { findSidebarSection } from '../../utils/sidebar';
import type { MarkdownPlaygroundPlatform } from '@deot/docs-markdown';
import ContentWidthToggle from './content-width-toggle.vue';
import PlatformToggle from './platform-toggle.vue';
import { useRouteLang } from '../../utils/route-lang';

defineOptions({ name: 'DocsPageHeader' });

withDefaults(defineProps<{
	/**
	 * 当前正文中有示例的端；两端都有时才显示切换。
	 */
	platforms?: MarkdownPlaygroundPlatform[];
}>(), { platforms: () => [] });

const route = useRoute();
const lang = useRouteLang();
const section = computed(() => {
	if (!sidebarItems.value?.length) return;
	return findSidebarSection(sidebarItems.value, route.path, lang.value);
});
</script>
<style lang="scss">
@use '../../styles/bem' as *;

@include block(docs-page-header) {
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: space-between;
	gap: 32px;
	width: 100%;
	min-width: 0;

	@include element(start) {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 8px;
	}

	@include element(end) {
		display: flex;
		flex: none;
		margin-left: auto;
		align-items: center;
		gap: 8px;
	}

	@include element(eyebrow) {
		display: flex;
		margin: 0;
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
		font-size: 12px;
		font-weight: 500;
		line-height: 24px;
		letter-spacing: 0.1em;
		color: #4a5565;
		text-transform: uppercase;
		align-items: center;
		gap: 8px;
	}
}

// 窄屏下两个切换并排，分组名保持单行，放不下时省略。
@media screen and (width <= 768px) {
	@include block(docs-page-header) {
		gap: 12px;

		@include element(eyebrow) {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
}

[data-doc-theme='dark'] .docs-page-header__eyebrow,
[data-vc-theme='dark'] .docs-page-header__eyebrow {
	color: #9ca3af;
}
</style>
