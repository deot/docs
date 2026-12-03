<template>
	<div class="docs-playground__header">
		<span
			v-if="displayTitle"
			ref="titleEl"
			class="docs-playground__title"
			:id="titleId"
			tabindex="-1"
			:title="displayTitle"
		>
			<a
				class="docs-playground__title-anchor"
				:href="`#${titleId}`"
			>#</a>
			<span class="docs-playground__title-text">{{ displayTitle }}</span>
		</span>
		<slot />
	</div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { resolvePlaygroundTitleId } from '../../utils';

const props = withDefaults(defineProps<{
	title?: string;
	/** 标题锚点 id。未传时按 markdown-it-anchor 规则从 `title` 生成。 */
	id?: string;
}>(), {
	title: '',
	id: ''
});

const displayTitle = computed(() => props.title.trim());
const titleEl = ref<HTMLElement | null>(null);
const titleId = computed(() => resolvePlaygroundTitleId(
	displayTitle.value,
	props.id,
	(candidate) => {
		if (typeof document === 'undefined') return false;
		const existing = document.getElementById(candidate);
		return !!existing && existing !== titleEl.value;
	}
));
</script>
