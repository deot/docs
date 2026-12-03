<template>
	<aside
		v-if="headings.length"
		ref="outlineRoot"
		class="docs-page-outline"
		:style="rootStyle"
		:aria-label="t('client.page.outline')"
	>
		<p class="docs-page-outline__title">{{ t('client.page.outline') }}</p>
		<Scroller
			ref="outlineScroller"
			class="docs-page-outline__scroller"
			:auto-resize="true"
			:native="false"
			:show-bar="outlineOverflows"
			:height="scrollerHeight"
			wrapper-style="overflow-x: hidden;"
		>
			<OutlineLinks
				:items="tree"
				:active-id="activeId"
				@select="handleSelect"
			/>
		</Scroller>
	</aside>
</template>
<script setup lang="ts">
import {
	computed,
	defineComponent,
	h,
	inject,
	nextTick,
	ref,
	shallowRef,
	watch,
	type CSSProperties,
	type PropType
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Scroller } from '@deot/vc';
import { useLocale } from '@deot/docs-locale';
import { collectMarkdownHeadings, useDocsScrollHost } from '@deot/docs-markdown';
import type { ScrollerExposed } from '@deot/vc';
import type { MarkdownHeading } from '@deot/docs-markdown';
import {
	buildOutlineTree,
	capOutlineMaxHeight,
	findActiveOutlineId,
	matchOutlineHeadingId,
	markdownArticleKey,
	OUTLINE_CHROME,
	resolveOutlineScrollerHeight,
	type OutlineItem
} from '../../utils/outline';

defineOptions({ name: 'DocsPageOutline' });

const SCROLL_THRESHOLD = 80;

const OutlineLinks = defineComponent({
	name: 'DocsPageOutlineLinks',
	props: {
		activeId: { type: String, default: '' },
		depth: { type: Number, default: 0 },
		items: { type: Array as PropType<OutlineItem[]>, required: true },
		nested: Boolean
	},
	emits: ['select'],
	setup(props, { emit }) {
		return () => h(
			'ul',
			{
				class: [
					'docs-page-outline__list',
					props.nested ? 'docs-page-outline__list--nested' : ''
				]
			},
			props.items.map(item => h('li', {
				key: item.id,
				class: 'docs-page-outline__item'
			}, [
				h('a', {
					'aria-current': props.activeId === item.id ? 'location' : undefined,
					'class': [
						'docs-page-outline__link',
						props.nested ? 'docs-page-outline__link--nested' : ''
					],
					'href': `#${item.id}`,
					'onClick': (event: MouseEvent) => emit('select', event, item.id),
					'style': { paddingLeft: `${16 + props.depth * 14}px` }
				}, item.text),
				item.children.length
					? h(OutlineLinks, {
							activeId: props.activeId,
							depth: props.depth + 1,
							items: item.children,
							nested: true,
							onSelect: (event: MouseEvent, id: string) => emit('select', event, id)
						})
					: null
			]))
		);
	}
});

const props = defineProps<{ target?: HTMLElement }>();
const route = useRoute();
const router = useRouter();
const { t } = useLocale();
const injectedArticle = inject(markdownArticleKey, ref<HTMLElement>());
const outlineRoot = ref<HTMLElement>();
const outlineScroller = ref<ScrollerExposed>();
const headings = shallowRef<MarkdownHeading[]>([]);
const activeId = ref('');
const maxHeight = ref(0);
const listSize = ref(0);

const tree = computed(() => buildOutlineTree(headings.value));
const outlineTrackHeight = computed(() => Math.max(0, maxHeight.value - OUTLINE_CHROME));
const outlineOverflows = computed(() => listSize.value > outlineTrackHeight.value);
const scrollerHeight = computed(() => (
	`${resolveOutlineScrollerHeight(maxHeight.value, listSize.value)}px`
));
const rootStyle = computed<CSSProperties>(() => ({
	'--docs-page-outline-max-height': maxHeight.value
		? `${maxHeight.value}px`
		: 'calc(100svh - 60px)'
}));

const source = computed(() => props.target || injectedArticle.value);

const updateMaxHeight = () => {
	maxHeight.value = capOutlineMaxHeight(
		source.value?.offsetHeight || 0,
		scrollHost.getViewportHeight()
	);
};

const followActiveLink = async () => {
	await nextTick();
	const current = outlineRoot.value?.querySelector<HTMLElement>('a[aria-current="location"]');
	const wrapper = outlineRoot.value?.querySelector<HTMLElement>('.vc-scroller');
	if (!current || !wrapper) return;
	const currentRect = current.getBoundingClientRect();
	const wrapperRect = wrapper.getBoundingClientRect();
	if (
		currentRect.top >= wrapperRect.top
		&& currentRect.bottom <= wrapperRect.bottom
	) return;
	outlineScroller.value?.setScrollTop?.(
		Math.max(0, wrapper.scrollTop + currentRect.top - wrapperRect.top)
	);
};

const updateActiveId = () => {
	if (!headings.value.length) {
		activeId.value = '';
		return;
	}
	const nextId = findActiveOutlineId(headings.value, {
		isScrollEnd: scrollHost.isScrollEnd(),
		threshold: scrollHost.getHostTop() + SCROLL_THRESHOLD
	});
	activeId.value = nextId || headings.value[0]!.id;
	void followActiveLink();
};

const refreshHeadings = () => {
	headings.value = collectMarkdownHeadings(source.value);
	updateMaxHeight();
	updateActiveId();
	void nextTick(() => {
		const list = outlineRoot.value?.querySelector('.docs-page-outline__list');
		listSize.value = list?.scrollHeight || 0;
	});
};

// 订阅 Scroller 失败时由 useDocsScrollHost 回退到 window；无正文时 refreshHeadings 清空大纲。
const scrollHost = useDocsScrollHost(source, {
	onMutate: refreshHeadings,
	onResize: updateMaxHeight,
	onScroll: updateActiveId,
	onTarget: refreshHeadings
});

const scrollHeadingIntoView = (id: string) => {
	const target = headings.value.find(item => item.id === id)?.element;
	if (!target) return;
	const main = target.closest<HTMLElement>('.docs-layout__main-scroller');
	const scroller = main?.querySelector<HTMLElement>('.vc-scroller')
		|| target.closest<HTMLElement>('.vc-scroller');
	if (scroller) {
		scroller.scrollTop += target.getBoundingClientRect().top
			- scroller.getBoundingClientRect().top;
		return;
	}
	target.scrollIntoView?.({ block: 'start' });
};

const handleSelect = async (event: MouseEvent, id: string) => {
	event.preventDefault();
	activeId.value = id;
	let routeHash = `#${id}`;
	try {
		routeHash = decodeURIComponent(routeHash);
	} catch {
		// 非法百分号序列保持原 hash。
	}
	await router.push({
		path: route.path,
		query: route.query,
		hash: routeHash
	});
	scrollHeadingIntoView(id);
};

watch(() => route.hash, () => {
	if (!headings.value.length) return;
	const fromHash = matchOutlineHeadingId(
		route.hash,
		headings.value.map(item => item.id)
	);
	if (fromHash) activeId.value = fromHash;
});
</script>
<style lang="scss">
@use '../../styles/bem' as *;

@include block(docs-page-outline) {
	position: sticky;
	top: 0;
	z-index: 1;
	display: flex;
	flex-direction: column;
	gap: 12px;
	width: 288px;
	max-width: 288px;
	max-height: var(--docs-page-outline-max-height, calc(100svh - 60px));
	padding: 40px 24px 96px;
	overflow: hidden;
	align-self: start;
	box-sizing: border-box;

	@include element(title) {
		margin: 0;
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
		font-size: 12px;
		font-weight: 500;
		line-height: 24px;
		letter-spacing: 0.1em;
		color: #4a5565;
		text-transform: uppercase;
	}

	@include element(scroller) {
		min-width: 0;
		min-height: 0;
		flex: 1 1 auto;
	}

	@include element(list) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: 100%;
		padding: 0;
		margin: 0;
		list-style: none;
		border-left: 1px solid color-mix(in srgb, varfix(foreground-color-dark) 10%, transparent);

		@include modifier(nested) {
			border-left-color: transparent;
		}
	}

	@include element(item) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 0;
		margin: 0 0 0 -1px;
		list-style: none;
		align-items: flex-start;
	}

	@include element(link) {
		display: inline-block;
		max-width: 100%;
		padding: 0 0 0 16px;
		font-size: 14px;
		font-weight: 400;
		line-height: 24px;
		color: varfix(foreground-color);
		overflow-wrap: anywhere;
		border-left: 1px solid transparent;

		&:hover {
			color: varfix(foreground-color-dark);
			border-left-color: color-mix(in srgb, varfix(foreground-color-dark) 25%, transparent);
		}

		&[aria-current='location'] {
			font-weight: 600;
			color: varfix(foreground-color-dark);
			border-left-color: varfix(foreground-color-dark);
		}
	}
}

@media screen and (width <= 1024px) {
	@include block(docs-page-outline) {
		display: none;
	}
}

[data-doc-theme='dark'] .docs-page-outline__title,
[data-vc-theme='dark'] .docs-page-outline__title {
	color: #9ca3af;
}
</style>
