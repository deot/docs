<template>
	<SegmentedControl
		class="docs-platform"
		:label="t('client.page.platform')"
		:model-value="platform"
		:options="options"
		@update:model-value="handleChange"
	/>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useLocale } from '@deot/docs-locale';
import SegmentedControl from './segmented-control.vue';
import { Platform } from '../../modules/settings';
import type { DocsPlatform } from '../../modules/settings';

defineOptions({ name: 'DocsPlatformToggle' });

const { t } = useLocale();
const platform = Platform.current;
const options = computed(() => ([
	{ value: 'all' as const, label: t('client.page.platformAll') },
	{ value: 'desktop' as const, label: t('client.page.platformDesktop') },
	{ value: 'mobile' as const, label: t('client.page.platformMobile') }
]));
const handleChange = (next: DocsPlatform) => {
	void Platform.set(next);
};
</script>
