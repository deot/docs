<template>
	<div
		ref="root"
		class="docs-segmented"
		role="radiogroup"
		:aria-label="label"
		@keydown="handleKeydown"
	>
		<button
			v-for="option in options"
			:key="option.value"
			class="docs-segmented__option"
			:class="{
				'is-active': modelValue === option.value,
				'is-text': !option.icon
			}"
			type="button"
			role="radio"
			:aria-checked="modelValue === option.value"
			:aria-label="option.label"
			:tabindex="modelValue === option.value ? 0 : -1"
			@click="emit('update:modelValue', option.value)"
		>
			<ClientIcon v-if="option.icon" class="docs-segmented__icon" :name="option.icon" :size="12" />
			<template v-else>{{ option.label }}</template>
		</button>
	</div>
</template>
<script setup lang="ts" generic="T extends string">
import { nextTick, ref } from 'vue';
import ClientIcon from '../icon';
import type { ClientIconName } from '../icon';

defineOptions({ name: 'DocsSegmentedControl' });

const props = defineProps<{
	label: string;
	modelValue: T;
	/**
	 * 有 `icon` 时只显示图标，`label` 作为可访问名称；否则直接显示 `label`。
	 */
	options: Array<{ value: T; label: string; icon?: ClientIconName }>;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
const root = ref<HTMLElement>();
const handleKeydown = (event: KeyboardEvent) => {
	const offset = event.key === 'ArrowRight' || event.key === 'ArrowDown'
		? 1
		: event.key === 'ArrowLeft' || event.key === 'ArrowUp'
			? -1
			: 0;
	if (!offset) return;
	event.preventDefault();
	const { length } = props.options;
	const index = props.options.findIndex(option => option.value === props.modelValue);
	emit('update:modelValue', props.options[(index + offset + length) % length]!.value);
	void nextTick(() => {
		root.value?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
	});
};
</script>
<style lang="scss">
@use '../../styles/bem' as *;

@include block(docs-segmented) {
	display: inline-grid;
	grid-auto-flow: column;
	gap: 4px;
	padding: 2px;
	color: varfix(foreground-color-light);
	background: rgb(3 7 18 / 4%);
	border-radius: 999px;

	@include element(option) {
		display: grid;
		width: 20px;
		height: 20px;
		padding: 0;
		color: inherit;
		cursor: pointer;
		background: transparent;
		border: 0;
		border-radius: 999px;
		place-items: center;

		&.is-text {
			width: auto;
			padding: 0 8px;
			font: inherit;
			font-size: 12px;
			line-height: 20px;
			white-space: nowrap;
		}

		&.is-active {
			color: varfix(foreground-color);
			background: #fff;
			box-shadow:
				0 0 0 1px rgb(255 255 255 / 10%) inset,
				0 0 0 1px rgb(3 7 18 / 8%);
		}

		&:focus-visible {
			outline: 2px solid varfix(color-link);
			outline-offset: 1px;
		}
	}

	@include element(icon) {
		width: 12px;
		height: 12px;
	}
}

[data-doc-theme='dark'] .docs-segmented,
[data-vc-theme='dark'] .docs-segmented {
	background: rgb(255 255 255 / 8%);

	.docs-segmented__option.is-active {
		color: #e5e7eb;
		background: rgb(255 255 255 / 12%);
		box-shadow: none;
	}
}
</style>
