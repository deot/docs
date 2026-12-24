<template>
	<div
		ref="root"
		class="docs-resource-slot"
		:data-slot="name"
		:data-resource-type="resourceType || undefined"
		:data-content-width="name === 'content' && resourceType === 'markdown' ? contentWidth : undefined"
		:style="{ minHeight: transitionMinHeight }"
	>
		<div v-if="styleError" class="docs-resource-slot__error" role="alert">{{ styleError }}</div>
		<DefaultHeader v-if="builtin === 'header'" />
		<DefaultFooter v-else-if="builtin === 'footer'" />
		<DefaultSidebar v-else-if="sidebarItems" :items="sidebarItems" />
		<RemoteSfc v-else-if="resourceType === 'sfc' && source" :source="source" :lang="lang" />
		<div v-else-if="pageDocument" class="docs-resource-slot__page">
			<div v-if="error" class="docs-resource-slot__error">{{ error }}</div>
			<Renderer
				:document="pageDocument"
				:modules="rendererModules"
				:context="rendererContext"
				:fit="rendererFit"
			/>
		</div>
		<div v-else-if="error" class="docs-resource-slot__error">{{ error }}</div>
		<div v-else-if="loading" class="docs-resource-slot__loading">{{ t('client.common.loading') }}</div>
		<template v-else-if="resourceType === 'markdown' && name === 'content'">
			<div class="docs-resource-slot__body">
				<div :ref="bindArticle" class="docs-resource-slot__article">
					<PageHeader :platforms="platforms" />
					<Markdown
						ref="markdown"
						:value="content"
						:theme="markdownTheme"
						:indicator="markdownIndicator"
						:playground="playgroundDefaults"
						:show-playground-warnings="showPlaygroundWarnings"
						:platform="platform"
						@platforms="value => platforms = value"
						@click="handleMarkdownClick"
					/>
					<PageFooter />
				</div>
				<PageOutline :target="article" />
			</div>
		</template>
		<Markdown
			v-else-if="resourceType === 'markdown'"
			:value="content"
			:theme="markdownTheme"
			:indicator="markdownIndicator"
			:playground="playgroundDefaults"
			:show-playground-warnings="showPlaygroundWarnings"
			@click="handleMarkdownClick"
		/>
		<div v-else-if="builtin" class="docs-resource-slot__builtin" :data-builtin="builtin"></div>
	</div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, provide, ref, watch } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Markdown } from '@deot/docs-markdown';
import type { MarkdownPlaygroundPlatform } from '@deot/docs-markdown';
import { Renderer, validateRendererDocument } from '@deot/docs-renderer';
import type { RendererContext, RendererDocument } from '@deot/docs-renderer';
import { useLocale } from '@deot/docs-locale';
import DefaultFooter from './default-footer.vue';
import DefaultHeader from './default-header.vue';
import DefaultSidebar from './default-sidebar.vue';
import PageHeader from './page-header.vue';
import PageFooter from './page-footer.vue';
import PageOutline from './page-outline.vue';
import RemoteSfc from '../remote-sfc';
import { Gateway } from '../../modules/gateway';
import { ContentWidth, Platform, Theme } from '../../modules/settings';
import { setSidebarItems } from '../../modules/sidebar';
import { isExternalLink, isPlainNavigationClick, isWebLink } from '../../utils/link';
import { classifyResourceSource, createResourceIdentity, resolveResource } from '../../utils/resolver';
import { getRouteValue } from '../../utils/route';
import {
	resolveDocsMarkdownComponent,
	resolveDocsPlaygroundComponent,
	resolveDocsRendererComponent
} from '../../utils/components';
import { getDocsConfig, getDocsRuntime } from '../../utils/runtime';
import { resolveInlineSidebar } from '../../utils/sidebar';
import { getHashIdCandidates, markdownArticleKey } from '../../utils/outline';
import { omitRouteQuery } from '../../utils/query';
import { resolveRouteContent } from '../../utils/content';
import { acquirePreviewStyles, parsePreviewStyleUrls } from '../../modules/preview/styles';
import { readPreviewConfig, previewConfigKey, resolvePreviewType } from '../../modules/preview/config';
import type { DocsContent, DocsLocalized, DocsResourceType, DocsRoute, DocsSidebar, SidebarItem } from '../../types';
import { useRendererModules } from '../renderer';

const props = defineProps<{ name: 'header' | 'sidebar' | 'content' | 'footer' | 'extra' }>();
const route = useRoute();
const router = useRouter();
const docs = getDocsConfig();
// 开发模式下在示例上方显示 Playground 配置警告；生产环境只输出到控制台。
const showPlaygroundWarnings = getDocsRuntime().mode === 'development';
const { locale, t } = useLocale();
const rendererModules = useRendererModules();
const markdownDefaults = computed(() => resolveDocsMarkdownComponent(docs));
const markdownTheme = computed(() => markdownDefaults.value.theme);
const markdownIndicator = computed(() => (
	typeof markdownDefaults.value.indicator === 'undefined' ? true : markdownDefaults.value.indicator
));
const playgroundDefaults = computed(() => resolveDocsPlaygroundComponent(docs));
const rendererFit = computed(() => resolveDocsRendererComponent(docs).fit);
const contentWidth = ContentWidth.current;
const platform = Platform.current;
const platforms = ref<MarkdownPlaygroundPlatform[]>([]);
const content = ref('');
const error = ref('');
const styleError = ref('');
let releaseStyles: (() => void) | undefined;
const preview = computed(() => {
	if (!route.meta.docsPreview || props.name !== 'content') return { config: undefined, error: '' };
	try {
		return { config: readPreviewConfig(route.query), error: '' };
	} catch (reason) {
		return { config: undefined, error: t('client.common.previewConfigFailed', {
			message: reason instanceof Error ? reason.message : String(reason)
		}) };
	}
});
provide(previewConfigKey, computed(() => preview.value.config));
const loading = ref(false);
const source = ref('');
const resourceType = ref<DocsResourceType | ''>('');
const builtin = ref('');
const sidebarItems = ref<SidebarItem[] | null>(null);
const root = ref<HTMLElement>();
const article = ref<HTMLElement>();
const markdown = ref<ComponentPublicInstance>();
const transitionMinHeight = ref('');
const bindArticle = (el: Element | ComponentPublicInstance | null) => {
	article.value = el instanceof HTMLElement ? el : undefined;
};
provide(markdownArticleKey, article);
const pageDocument = ref<RendererDocument>();
let unsubscribe: (() => void) | undefined;
let controller: AbortController | undefined;
let generation = 0;
let activeStableSlotKey = '';
let pendingStableSlotKey = '';
const normalizedLinks = new WeakMap<HTMLAnchorElement, number>();

const lang = computed(() => String(route.params.lang || Object.keys(docs.locales)[0] || 'zh-CN'));
const rendererContext = computed<RendererContext>(() => ({
	lang: lang.value,
	locale: locale.value,
	theme: Theme.current.value,
	route,
	source: source.value,
	services: {
		resolveAsset: (value, importer) => resolveResource(docs, {
			source: value,
			type: 'module',
			lang: lang.value,
			importer
		}),
		resolveLink: target => router.resolve(target).href,
		navigate: async (target) => {
			await router.push(target);
		}
	}
}));
const routeConfig = computed(() => route.meta.docsRoute as DocsRoute | undefined);
const clear = () => {
	unsubscribe?.();
	unsubscribe = undefined;
	controller?.abort();
	controller = undefined;
};

/**
 * 路由切换会先清空旧内容再展示新内容。加载期间保留上一正文的实际高度，
 * 避免 Footer 和滚动范围先收缩、再随新 Markdown 二次扩张。
 */
const captureTransitionHeight = () => {
	if (props.name !== 'content' || !root.value) return;
	const height = Math.ceil(root.value.getBoundingClientRect().height);
	transitionMinHeight.value = height > 0 ? `${height}px` : '';
};

/**
 * 新状态完成 DOM 提交后释放临时高度；代次检查防止旧请求解除新页面的锁定。
 * @param current 当前加载流程所属的资源代次。
 */
const releaseTransitionHeight = async (current: number) => {
	await nextTick();
	if (current === generation) transitionMinHeight.value = '';
};

const getHashTarget = (hash: string) => {
	const candidates = getHashIdCandidates(hash);
	if (!candidates.length || !root.value) return;
	return [...root.value.querySelectorAll<HTMLElement>('[id], [name]')]
		.find(element => candidates.includes(element.id) || candidates.includes(element.getAttribute('name') || ''));
};

/**
 * 只取 Markdown 正文中的链接：页头、页脚等框架自身渲染的 RouterLink
 * 已是带 base 的站内地址，交给 Resolver 会被当成源文件路径改写。
 * @returns 正文中带 href 的链接；Markdown 尚未挂载时为空数组。
 */
const getMarkdownAnchors = (): HTMLAnchorElement[] => {
	const el = markdown.value?.$el;
	return el instanceof Element ? [...el.querySelectorAll<HTMLAnchorElement>('a[href]')] : [];
};

/**
 * 外链在新标签页打开并隔离 opener；只改动本函数加上的属性，作者显式写的 target / rel 保留。
 * 加上的属性名记在 `data-docs-external` 中，链接变回站内时据此撤销。
 * @param anchor 正文链接。
 * @param external 最终目标是否为外链。
 */
const markExternalLink = (anchor: HTMLAnchorElement, external: boolean) => {
	const added = anchor.dataset.docsExternal?.split(' ').filter(Boolean) || [];
	if (!external) {
		added.forEach(name => anchor.removeAttribute(name));
		delete anchor.dataset.docsExternal;
		return;
	}
	if (!anchor.hasAttribute('target') || added.includes('target')) {
		anchor.setAttribute('target', '_blank');
		if (!added.includes('target')) added.push('target');
	}
	if (!anchor.hasAttribute('rel') || added.includes('rel')) {
		anchor.setAttribute('rel', 'noopener noreferrer');
		if (!added.includes('rel')) added.push('rel');
	}
	anchor.dataset.docsExternal = added.join(' ');
};

/**
 * 将 Resolver 返回的站内目标写回真实 href，使复制链接和新标签打开同样
 * 使用正确的 deployment base；Router 目标单独保存在 data 属性中。外链统一在新标签页打开。
 * @param current 当前 Markdown 所属的资源代次。
 */
const normalizeMarkdownLinks = async (current = generation) => {
	if (props.name !== 'content' || resourceType.value !== 'markdown') return;
	await nextTick();
	if (current !== generation) return;
	let anchors = getMarkdownAnchors();
	// applyContent 可能早于 loading 分支切换，第二个 tick 才会挂载 Markdown。
	if (!anchors.length) {
		await nextTick();
		if (current !== generation) return;
		anchors = getMarkdownAnchors();
	}
	const resolveLink = docs.resolve?.link;
	for (const anchor of anchors) {
		if (normalizedLinks.get(anchor) === current) continue;
		normalizedLinks.set(anchor, current);
		const href = anchor.dataset.docsOriginalHref || anchor.getAttribute('href');
		if (!href || href.startsWith('#')) continue;
		anchor.dataset.docsOriginalHref = href;
		anchor.setAttribute('href', href);
		delete anchor.dataset.docsRoute;
		markExternalLink(anchor, isWebLink(href));
		if (!resolveLink) continue;
		let target: string | null | undefined;
		try {
			target = resolveLink({
				href,
				lang: lang.value,
				source: source.value,
				route
			});
		} catch {
			// 单个链接配置错误时保留 Markdown 原地址，不影响其余正文渲染。
			continue;
		}
		if (current !== generation) return;
		if (!target) continue;
		markExternalLink(anchor, isWebLink(target));
		if (isExternalLink(target)) {
			anchor.setAttribute('href', target);
			delete anchor.dataset.docsRoute;
			continue;
		}
		try {
			const resolved = router.resolve(target);
			anchor.setAttribute('href', resolved.href);
			anchor.dataset.docsRoute = resolved.fullPath;
		} catch {
			// 非法 Router 目标保持原地址，避免一个链接中断整篇 Markdown。
		}
	}
};

/**
 * 把目标顶端对齐到所在 VcScroller；不在 Scroller 中时退回 scrollIntoView。
 * @param target 锚点元素。
 */
const alignMarkdownTarget = (target: HTMLElement) => {
	const scroller = target.closest<HTMLElement>('.vc-scroller');
	if (scroller) {
		scroller.scrollTop += target.getBoundingClientRect().top
			- scroller.getBoundingClientRect().top;
		return;
	}
	target.scrollIntoView?.({ block: 'start' });
};

/**
 * 目标在按端过滤隐藏的小节里时临时显示全部，不改变用户保存的选择。
 * @param target 锚点元素。
 * @returns 是否需要等待正文重新显示。
 */
const revealMarkdownTarget = (target: HTMLElement) => {
	if (!target.closest('[data-docs-platform]')) return false;
	Platform.reveal();
	return true;
};

const HASH_HOLD_MS = 3000;
const HASH_RELEASE_EVENTS = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
let releaseHashHold: (() => void) | undefined;

/**
 * 首次对齐后，上方未声明尺寸的图片和 Playground 仍会撑高正文，使锚点下移。
 * 在一段时间内观察 Markdown 根节点尺寸，每次变化都重新对齐；用户一旦
 * 滚轮、触摸、按键或点击便立即停止，不与用户争夺滚动位置。
 * @param hash 需要保持对齐的锚点。
 * @param current 当前已渲染 Markdown 所属的资源代次。
 */
const holdMarkdownHash = (hash: string, current: number) => {
	releaseHashHold?.();
	const el = markdown.value?.$el instanceof Element ? markdown.value.$el : root.value;
	if (!el || typeof ResizeObserver === 'undefined') return;
	const release = () => {
		observer.disconnect();
		clearTimeout(timer);
		HASH_RELEASE_EVENTS.forEach(type => window.removeEventListener(type, release, true));
		if (releaseHashHold === release) releaseHashHold = undefined;
	};
	const observer = new ResizeObserver(() => {
		if (current !== generation) return release();
		const target = getHashTarget(hash);
		// 保存的选择可能晚于首次定位才恢复；显示后尺寸变化会再次触发对齐。
		if (target && !revealMarkdownTarget(target)) alignMarkdownTarget(target);
	});
	const timer = setTimeout(release, HASH_HOLD_MS);
	HASH_RELEASE_EVENTS.forEach(type => window.addEventListener(type, release, { capture: true, passive: true }));
	observer.observe(el);
	releaseHashHold = release;
};

/**
 * 在 VcScroller 内定位 Markdown 锚点，而不是滚动 window。
 * 标题 id 保留 Unicode 原文，而旧链接或复制出的地址可能经过编码，
 * 因此按原值与解码值同时匹配。
 * @param hash 需要定位的锚点，包含开头的井号。
 * @param current 当前已渲染 Markdown 所属的资源代次。
 */
const scrollToMarkdownHash = async (hash: string, current = generation) => {
	if (!hash) return;
	await nextTick();
	if (current !== generation) return;
	let target = getHashTarget(hash);
	// 第一次 tick 可能早于 loading 到 Markdown 分支的切换。
	if (!target) {
		await nextTick();
		if (current !== generation) return;
		target = getHashTarget(hash);
	}
	if (!target) return;
	if (revealMarkdownTarget(target)) {
		await nextTick();
		if (current !== generation) return;
	}
	alignMarkdownTarget(target);
	holdMarkdownHash(hash, current);
};

const applyContent = (value: string, current = generation) => {
	if (props.name === 'content' && resourceType.value === 'page') {
		try {
			const parsed: unknown = JSON.parse(value);
			const result = validateRendererDocument(parsed);
			if (!result.valid || !result.document) {
				throw new TypeError(result.issues.map(item => item.message).join('; '));
			}
			pageDocument.value = result.document;
			error.value = '';
		} catch (reason) {
			// 热更新内容损坏时保留上一份可渲染页面，只显示非阻断错误。
			error.value = reason instanceof Error ? reason.message : t('client.common.resourceRequestFailed');
		}
	} else if (props.name === 'sidebar' && resourceType.value === 'sidebar') {
		try {
			const parsed = JSON.parse(value);
			if (!Array.isArray(parsed)) throw new TypeError(t('client.common.invalidSidebar'));
			sidebarItems.value = parsed as SidebarItem[];
			error.value = '';
		} catch (reason) {
			sidebarItems.value = null;
			error.value = reason instanceof Error
				? reason.message
				: t('client.common.invalidSidebar');
		}
	} else {
		error.value = '';
	}
	content.value = value;
	if (props.name === 'content' && resourceType.value === 'markdown') {
		void normalizeMarkdownLinks(current);
	}
	if (props.name === 'content' && resourceType.value === 'markdown' && route.hash) {
		void scrollToMarkdownHash(route.hash, current);
	}
};

/* 锚点留在当前 Scroller，Resolver 标记的站内链接交给 Vue Router。 */
const handleMarkdownClick = async (event: MouseEvent) => {
	if (!(event.target instanceof Element)) return;
	const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
	if (!anchor || !isPlainNavigationClick(event, anchor)) return;
	const href = anchor.getAttribute('href');
	if (!href) return;
	const docsRoute = anchor.dataset.docsRoute;
	if (!href.startsWith('#')) {
		if (!docsRoute) return;
		event.preventDefault();
		await router.push(docsRoute);
		return;
	}
	if (href === '#') return;
	event.preventDefault();
	let routeHash = href;
	try {
		routeHash = decodeURIComponent(href);
	} catch {
		// 第三方锚点格式异常时保留原值，不阻断导航。
	}
	await router.push({
		path: route.path,
		query: route.query,
		hash: routeHash
	});
	await scrollToMarkdownHash(href);
};

const load = async () => {
	const config = routeConfig.value;
	let slot = config?.[props.name];
	if (typeof slot === 'undefined') slot = props.name === 'content' ? 'default' : null;
	if (props.name === 'content') {
		slot = resolveRouteContent(
			slot as DocsLocalized<DocsContent>,
			lang.value,
			docs,
			route.meta.docsHome ? '/' : ''
		);
		if (typeof slot === 'undefined') slot = null;
	}
	if (slot === 'default' && props.name === 'sidebar') slot = './sidebar.json';
	const isBuiltin = slot === 'default' && props.name !== 'content';
	const isFixedSlot = ['header', 'sidebar', 'footer'].includes(props.name);
	const stableSlotKey = isFixedSlot
		? JSON.stringify([
				isBuiltin || slot === null ? '' : lang.value,
				props.name,
				isBuiltin ? `builtin:${props.name}` : slot
			])
		: '';
	// Sidebar/Header/Footer 等固定插槽保持原组件、订阅和请求；失败流程不会
	// 写入 active key，因此下次进入同一页面仍会重新尝试。
	if (stableSlotKey && (
		activeStableSlotKey === stableSlotKey
		|| pendingStableSlotKey === stableSlotKey
	)) return;
	// 快速切换路由时，异步 resolver 和资源请求可能乱序完成。
	const current = ++generation;
	activeStableSlotKey = '';
	pendingStableSlotKey = stableSlotKey;
	captureTransitionHeight();
	clear();
	content.value = '';
	platforms.value = [];
	if (props.name === 'content') Platform.conceal();
	error.value = '';
	loading.value = false;
	source.value = '';
	resourceType.value = '';
	pageDocument.value = undefined;
	builtin.value = '';
	sidebarItems.value = null;
	if (!config) {
		activeStableSlotKey = stableSlotKey;
		pendingStableSlotKey = '';
		await releaseTransitionHeight(current);
		return;
	}
	loading.value = true;
	let activeController: AbortController | undefined;
	const markStableSlot = () => {
		if (current === generation && stableSlotKey) activeStableSlotKey = stableSlotKey;
	};
	try {
		let directType: DocsResourceType | undefined;
		if (route.meta.docsPreview && props.name === 'content') {
			if (preview.value.error) throw new TypeError(preview.value.error);
			const url = preview.value.config?.url;
			if (typeof url !== 'string' || !url.trim()) {
				throw new TypeError(t('client.common.previewUrlRequired'));
			}
			slot = url.trim();
			directType = resolvePreviewType(slot, location.href);
			if (!directType) {
				throw new TypeError(t('client.common.previewUrlUnsupported'));
			}
		}
		if (slot === null) {
			markStableSlot();
			return;
		}
		if (isBuiltin) {
			builtin.value = props.name;
			markStableSlot();
			return;
		}
		const inlineSidebar = props.name === 'sidebar'
			? resolveInlineSidebar(slot as DocsSidebar, lang.value, docs)
			: null;
		if (inlineSidebar) {
			sidebarItems.value = inlineSidebar;
			markStableSlot();
			return;
		}
		if (props.name === 'content' && slot && typeof slot === 'object' && 'schemaVersion' in slot) {
			const result = validateRendererDocument(slot);
			if (!result.valid || !result.document) {
				throw new TypeError(result.issues.map(item => item.message).join('; '));
			}
			resourceType.value = 'page';
			pageDocument.value = result.document;
			markStableSlot();
			return;
		}
		if (slot === 'default') {
			slot = await docs.resolve?.markdown?.({
				lang: lang.value,
				value: getRouteValue(route, config),
				route
			}) || `./${getRouteValue(route, config)}.md`;
		}
		if (current !== generation || typeof slot !== 'string') return;
		source.value = slot;
		resourceType.value = directType || classifyResourceSource(slot);
		if (resourceType.value === 'sfc') {
			markStableSlot();
			return;
		}
		activeController = new AbortController();
		controller = activeController;
		const identity = createResourceIdentity(docs, lang.value, resourceType.value, slot);
		const url = await resolveResource(docs, {
			source: slot,
			type: resourceType.value,
			lang: lang.value
		});
		if (current !== generation || activeController.signal.aborted) return;
		unsubscribe = Gateway.subscribe(identity, (record) => {
			if (current === generation) applyContent(record.content, current);
		});
		const record = await Gateway.load(identity, {
			url,
			priority: 100,
			signal: activeController.signal
		});
		if (current === generation) {
			applyContent(record.content, current);
			markStableSlot();
		}
	} catch (reason) {
		if (current === generation && !activeController?.signal.aborted) {
			error.value = reason instanceof Error
				? reason.message
				: t('client.common.resourceRequestFailed');
		}
	} finally {
		// 保持 signal 有效：缓存读取可能早于静默刷新完成。
		if (current === generation) {
			pendingStableSlotKey = '';
			loading.value = false;
			await releaseTransitionHeight(current);
		}
	}
};

watch(
	() => JSON.stringify([route.meta.docsPreview, route.path, preview.value.config?.url, preview.value.config?.styles, props.name]),
	() => {
		releaseStyles?.();
		releaseStyles = undefined;
		styleError.value = '';
		if (!preview.value.config) return;
		try {
			const urls = parsePreviewStyleUrls(preview.value.config.styles, location.href);
			releaseStyles = acquirePreviewStyles(urls, (url) => {
				styleError.value = t('client.common.previewStyleFailed', { url });
			});
		} catch (reason) {
			styleError.value = reason instanceof Error ? reason.message : String(reason);
		}
	},
	{ immediate: true }
);

// hash / `?tab=` / 直接预览的 styles 变化不重新加载内容。
watch(
	[
		() => route.path,
		() => route.meta.docsPreview
			? JSON.stringify([preview.value.error, preview.value.config?.url, lang.value])
			: JSON.stringify(omitRouteQuery(route.query, ['tab'])),
		() => props.name
	],
	load,
	{ immediate: true }
);
watch(
	() => route.hash,
	(hash) => {
		if (props.name === 'content' && resourceType.value === 'markdown') {
			void scrollToMarkdownHash(hash);
		}
	},
	{ flush: 'post' }
);
watch(
	[content, resourceType, loading, () => props.name],
	async () => {
		await nextTick();
		article.value = root.value?.querySelector('.docs-resource-slot__article') || undefined;
	},
	{ flush: 'post', immediate: true }
);
watch(sidebarItems, (value) => {
	if (props.name === 'sidebar') setSidebarItems(value);
});
onBeforeUnmount(() => {
	generation += 1;
	releaseHashHold?.();
	releaseStyles?.();
	clear();
	if (props.name === 'sidebar') setSidebarItems(null);
});
</script>
<style lang="scss">
@use '../../styles/bem' as *;

@include block(docs-resource-slot) {
	min-width: 0;

	&[data-slot='content'][data-resource-type='markdown'] {
		width: 100%;
		max-width: 1020px;
		margin-inline: auto;

		&[data-content-width='wide'] {
			max-width: 1200px;
		}

		&[data-content-width='full'] {
			max-width: none;
		}
	}

	@include element(body) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		width: 100%;
		min-width: 0;
		align-items: start;

		&:has(.docs-page-outline) {
			grid-template-columns: minmax(0, 1fr) 288px;
		}
	}

	@media screen and (width <= 1024px) {
		@include element(body) {
			&,
			&:has(.docs-page-outline) {
				grid-template-columns: minmax(0, 1fr);
			}
		}
	}

	@include element(article) {
		min-width: 0;
	}

	@include element(page) {
		min-width: 0;
	}

	@include element(loading) {
		padding: 16px;
		color: varfix(foreground-color-light);
	}

	@include element(error) {
		padding: 16px;
		color: var(--vc-color-error);
	}
}
</style>
