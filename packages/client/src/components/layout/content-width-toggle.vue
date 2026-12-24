<template>
	<SegmentedControl
		class="docs-content-width"
		:label="t('client.page.width')"
		:model-value="contentWidth"
		:options="options"
		@update:model-value="handleChange"
	/>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '@deot/docs-locale';
import SegmentedControl from './segmented-control.vue';
import type { ClientIconName } from '../icon';
import { ContentWidth } from '../../modules/settings';
import type { DocsContentWidth } from '../../modules/settings';

defineOptions({ name: 'DocsContentWidthToggle' });

const { t } = useLocale();
const contentWidth = ContentWidth.current;
const options = computed(() => ([
	{ value: 'regular' as const, icon: 'widthRegular' as ClientIconName, label: t('client.page.widthRegular') },
	{ value: 'wide' as const, icon: 'widthWide' as ClientIconName, label: t('client.page.widthWide') },
	{ value: 'full' as const, icon: 'widthFull' as ClientIconName, label: t('client.page.widthFull') }
]));
const handleChange = (next: DocsContentWidth) => {
	void ContentWidth.set(next);
};
</script>
