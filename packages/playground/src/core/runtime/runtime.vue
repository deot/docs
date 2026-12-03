<template>
	<div
		class="docs-playground-runtime-host"
		:class="{ 'docs-playground-runtime-host--direct': local && styleless }"
	>
		<div
			v-if="styleless"
			ref="runtimeRoot"
			class="docs-playground-runtime--styleless"
			:style="stylelessStyle"
		>
			<pre
				v-if="errorText"
				class="docs-playground__runtime-error"
				:data-error-kind="compileErrorText ? 'compile' : 'runtime'"
				role="alert"
			>{{ errorText }}</pre>
			<div class="docs-playground-runtime__viewport" :style="viewportStyle">
				<LocalSandbox
					v-if="local && previewVisible"
					ref="sandboxRef"
					:files="files"
					:entry="entry"
					:options="options"
					:preview-scroller="effectivePreviewScroller"
					:root-style="localRootStyle"
					:clear-console="clearConsole"
					:auto-height="!mobile && !getViewportHeight(viewport)"
					@error="handleLocalError"
				/>
				<component
					:is="repl.Sandbox"
					v-else-if="repl && store && storeReady"
					ref="sandboxRef"
					:store="store"
					:auto-store-init="false"
					:preview-options="mergedPreviewOptions"
				/>
			</div>
		</div>
		<div v-else ref="runtimeRoot" class="docs-playground-runtime">
			<div
				v-if="!hideChrome"
				class="docs-playground__header"
			>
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
				<RuntimeToolbar
					:copy-value="copyValue"
					:viewport="viewport"
					:viewport-options="viewportOptions"
					:show-open-popup="true"
					@refresh="handleInlineRefresh"
					@edit="handleEditor"
					@open-popup="handleOpenPopup"
					@viewport-change="handleViewportChange"
				/>
			</div>
			<pre
				v-if="errorText"
				class="docs-playground__runtime-error"
				:data-error-kind="compileErrorText ? 'compile' : 'runtime'"
				role="alert"
			>{{ errorText }}</pre>
			<div
				class="docs-playground-runtime__body"
				:class="{ 'docs-playground-runtime__body--mobile': mobile }"
			>
				<section
					class="docs-playground__preview"
					:class="{ 'is-expanded': previewExpanded }"
					:style="previewStyle"
				>
					<div class="docs-playground-runtime__viewport-stage" :style="stageStyle">
						<div class="docs-playground-runtime__viewport" :style="viewportStyle">
							<LocalSandbox
								v-if="local && previewVisible"
								:key="sandboxKey"
								ref="sandboxRef"
								:files="files"
								:entry="entry"
								:options="options"
								:preview-scroller="effectivePreviewScroller"
								:root-style="localRootStyle"
								:clear-console="clearConsole"
								:auto-height="!mobile && !getViewportHeight(viewport)"
								:mobile="mobile"
								:overlay="overlay"
								@error="handleLocalError"
							/>
							<component
								:is="repl.Sandbox"
								v-else-if="repl && store && storeReady"
								:key="sandboxKey"
								ref="sandboxRef"
								:store="store"
								:auto-store-init="false"
								:clear-console="clearConsole"
								:preview-options="mergedPreviewOptions"
							/>
						</div>
						<button
							v-if="canExpandPreview"
							type="button"
							class="docs-playground__expand"
							data-action="expand-preview"
							:class="{ 'is-expanded': previewExpanded }"
							:aria-expanded="previewExpanded"
							:title="expandLabel"
							:aria-label="expandLabel"
							@click="handleTogglePreviewExpand"
						>
							<PlaygroundIcon name="expand" />
						</button>
					</div>
					<PreviewVariableBar
						v-if="normalizedVariables.length"
						:variables="normalizedVariables"
						:selected="selectedVariables"
						@select="handlePreviewVariable"
					/>
				</section>
			</div>
		</div>
	</div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useLocale } from '@deot/docs-locale';
import type { ReplStore } from '@vue/repl';
import { Editor } from '../../editor';
import type { EditorFilesChangeAction } from '../../editor';
import PlaygroundIcon from '../../icon';
import type {
	PlaygroundExpandable,
	PlaygroundFiles,
	PlaygroundFilesProps,
	PlaygroundOptions,
	PlaygroundPreviewInset,
	PlaygroundPreviewOptions,
	PlaygroundPreviewScroller,
	PlaygroundPreviewVariable,
	PlaygroundPreviewVariableLinks,
	PlaygroundOverlayOptions,
	PlaygroundView,
	PlaygroundViewport,
	PlaygroundViewsProps
} from '../../types';
import { filesEqual, resolvePlaygroundTitleId } from '../../utils';
import { isSandboxMessage, useSandboxAutoHeight } from './auto-height';
import type { SandboxExposed } from './auto-height';
import {
	getVisibleViewportRect,
	isPlaygroundExpandable,
	PLAYGROUND_PREVIEW_BORDER_WIDTH,
	resolveExpandedPreviewHeight,
	resolvePreviewBoxHeight,
	resolveRemainingPreviewHeight,
	scrollPlaygroundToViewportStart
} from './expand';
import {
	formatSandboxRuntimeError,
	toErrorText,
	useSandboxRuntimeErrorGuard
} from './error-guard';
import { Alone } from './alone';
import { useSandboxTheme } from './theme';
import { usePreviewHeightBridge } from './height-bridge';
import RuntimeToolbar from './toolbar.vue';
import {
	getViewportHeight,
	getViewportWidth
} from './viewport';
import {
	createRuntimePreviewOptions,
	PLAYGROUND_RUNTIME_CANVAS_BACKGROUND,
	PREVIEW_SCROLL_RESET_CODE,
	PREVIEW_SCROLLER_IMPORT_CODE,
	PREVIEW_SCROLLER_USE_CODE,
	toReplFilename
} from '../store';
import { whenSassReady } from '../scss';
import { isIgnoredFilename } from './local/compile/files';
// 宿主组件必须与 Runtime 使用同一份 Vue；编译器仍在 LocalSandbox 内按需加载。
import LocalSandbox from './local/local-sandbox.vue';
import PreviewVariableBar from './preview-variable-bar.vue';
import {
	normalizePreviewVariableLinks,
	normalizePreviewVariables,
	resolvePreviewRootVars
} from './preview-variables';
import { usePreviewRootVars } from './use-preview-root-vars';
import { observePreviewVisibility } from './visibility';
// iframe Sandbox 与 SFC 编译器只在 local: false 时才需要，不进入首屏包。
import { getLoadedReplRuntime, loadReplRuntime, type ReplRuntime } from './repl-loader';

const props = withDefaults(defineProps<PlaygroundFilesProps & Partial<PlaygroundViewsProps> & {
	options: PlaygroundOptions;
	previewInset?: PlaygroundPreviewInset;
	previewOptions?: PlaygroundPreviewOptions;
	/**
	 * 是否在 iframe 内用 Scroller 替换原生滚动条。
	 */
	previewScroller?: PlaygroundPreviewScroller;
	styleless?: boolean;
	/**
	 * 由外层 Playground 渲染共享顶栏时隐藏内联 header。
	 */
	hideChrome?: boolean;
	expandable?: PlaygroundExpandable | false;
	title?: string;
	id?: string;
	viewport?: PlaygroundViewport;
	viewportOptions?: PlaygroundViewport[];
	/**
	 * 在当前文档编译并挂载，不使用 iframe Sandbox。默认开启。
	 */
	local?: boolean;
	/**
	 * 分栏限高。为 true 时预览填满分栏格子，不再按内容撑高。
	 */
	mobile?: boolean;
	/**
	 * 预览底部可切换的 CSS 变量。
	 */
	previewVariables?: readonly PlaygroundPreviewVariable[];
	/**
	 * 预览变量联动。缺省为 `--rem` → `--vc-rem`；`false` 关闭。
	 */
	previewVariableLinks?: PlaygroundPreviewVariableLinks;
	/**
	 * local 移动端预览的弹层适配器。
	 */
	overlay?: PlaygroundOverlayOptions;
}>(), {
	styleless: false,
	// 类型含 false，显式默认 undefined 才能区分「未写」与「关闭」。
	previewVariableLinks: undefined,
	hideChrome: false,
	previewInset: 10,
	previewScroller: false,
	title: '',
	id: '',
	activeView: 'runtime',
	views: () => ['runtime'],
	viewport: 'auto',
	viewportOptions: () => ['auto', 375],
	local: true,
	mobile: false
});
const { locale, t } = useLocale();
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
const emit = defineEmits<{
	'files-change': [files: PlaygroundFiles, entry: string, action: EditorFilesChangeAction];
	'view-change': [view: PlaygroundView];
	'viewport-change': [viewport: PlaygroundViewport];
	'navigate': [to: string];
}>();

const joinCode = (...values: Array<string | undefined>) => values.filter(Boolean).join('\n');
/** 移动端分栏必须在格子内滚动，不看 previewScroller 自己的开关。 */
const effectivePreviewScroller = computed(() => props.previewScroller || props.mobile);
const normalizedVariables = computed(() => normalizePreviewVariables(props.previewVariables));
const selectedVariables = ref<Record<string, string>>({});
watch(normalizedVariables, (list) => {
	const next: Record<string, string> = {};
	for (const item of list) {
		const current = selectedVariables.value[item.name];
		next[item.name] = current && item.values.includes(current) ? current : item.value;
	}
	selectedVariables.value = next;
}, { immediate: true });
const variableSelections = computed(() => normalizedVariables.value.map(item => ({
	name: item.name,
	value: selectedVariables.value[item.name] || item.value
})));
const variableLinks = computed(() => normalizePreviewVariableLinks(props.previewVariableLinks));
const rootVars = computed(() => resolvePreviewRootVars(variableSelections.value, {
	local: props.local,
	mobile: props.mobile,
	links: variableLinks.value
}));
const localRootStyle = computed(() => (props.local ? rootVars.value.set : undefined));
const handlePreviewVariable = (name: string, value: string) => {
	if (selectedVariables.value[name] === value) return;
	selectedVariables.value = { ...selectedVariables.value, [name]: value };
};
const mergePreviewOptions = (
	extraHeadHTML?: string,
	previewScroller = effectivePreviewScroller.value
): NonNullable<PlaygroundPreviewOptions> => {
	const runtimePreviewOptions = createRuntimePreviewOptions(props.options.cdnURL, {
		previewScroller
	});
	return {
		...runtimePreviewOptions,
		...props.previewOptions,
		headHTML: [
			runtimePreviewOptions.headHTML,
			props.previewOptions?.headHTML,
			extraHeadHTML
		].filter(Boolean).join('\n'),
		customCode: {
			// import 声明必须连续；await import 和实例语句要放在所有 import 之后。
			importCode: joinCode(
				runtimePreviewOptions.customCode?.importCode,
				props.previewOptions?.customCode?.importCode,
				previewScroller ? PREVIEW_SCROLL_RESET_CODE : undefined,
				previewScroller ? PREVIEW_SCROLLER_IMPORT_CODE : undefined
			),
			useCode: joinCode(
				runtimePreviewOptions.customCode?.useCode,
				props.previewOptions?.customCode?.useCode,
				previewScroller ? PREVIEW_SCROLLER_USE_CODE : undefined
			)
		}
	};
};
const mergedPreviewOptions = computed(() => mergePreviewOptions());
const popupPreviewOptions = computed(() => mergePreviewOptions(
	'<style>html,body{height:100%;min-height:100%}</style>',
	props.previewScroller
));

const env = (import.meta as ImportMeta & { env: { MODE?: string } }).env;
const clearConsole = env.MODE !== 'development';
const copyValue = computed(() => props.files[props.entry] || '');
const repl = shallowRef<ReplRuntime | null>(null);
const store = shallowRef<ReplStore | null>(null);
const createStore = (runtime: ReplRuntime) => {
	repl.value = runtime;
	store.value ??= runtime.createRuntimeStore(props.files, props.entry, props.options);
	return store.value;
};
/**
 * 预览进入视口或打开弹窗时才创建 iframe store；运行时已加载时同步创建。
 * @returns 当前预览的 store。
 */
const ensureStore = () => {
	const loaded = getLoadedReplRuntime();
	return loaded ? Promise.resolve(createStore(loaded)) : loadReplRuntime().then(createStore);
};
/** 进入视口（或其附近）后才挂载预览；无 IntersectionObserver 的环境立即挂载。 */
const previewVisible = ref(typeof IntersectionObserver === 'undefined');
let stopVisibility: (() => void) | undefined;
watch(previewVisible, (visible) => {
	if (visible && !props.local) void ensureStore();
}, { immediate: true });
const storeReady = computed(() => !!store.value && !store.value.loading && Object.values(store.value.files).every(file => (
	isIgnoredFilename(file.filename) || !/\.(?:vue|[jt]sx?|json|s[ac]ss)$/.test(file.filename)
	|| !file.code.trim() || !!file.compiled.js
)));
const sandboxRef = ref<SandboxExposed | null>(null);
const localError = ref({ compile: '', runtime: '' });
const handleLocalError = (payload: { compile: string; runtime: string }) => {
	localError.value = payload;
};
const temporaryHeight = usePreviewHeightBridge(sandboxRef, undefined, () => !!props.mobile);
const sandboxKey = ref(0);
const runtimeHeight = useSandboxAutoHeight(sandboxRef);
const runtimeError = useSandboxRuntimeErrorGuard(sandboxRef);
useSandboxTheme(sandboxRef);
const compileErrorText = computed(() => {
	if (props.local) return localError.value.compile;
	return (store.value?.errors || [])
		.map(toErrorText)
		.filter(Boolean)
		.join('\n');
});
const errorText = computed(() => {
	let runtime = '';
	if (props.local) runtime = localError.value.runtime;
	else if (runtimeError.value) {
		runtime = formatSandboxRuntimeError(runtimeError.value, t('playground.runtime.importMapTip'));
	}
	return [compileErrorText.value, runtime].filter(Boolean).join('\n\n');
});
const handleBridgeMessage = (event: MessageEvent) => {
	if (!isSandboxMessage(sandboxRef.value, event)) return;
	const data = event.data;
	if (
		!data
		|| data.action !== 'docs:navigate'
		|| typeof data.to !== 'string'
	) return;
	emit('navigate', data.to);
};
const runtimeRoot = ref<HTMLElement | null>(null);
const previewExpanded = ref(false);
/** `expandable: true` 时在展开瞬间冻结，避免滚动重算高度造成抖动。 */
const frozenExpandedHeight = ref(0);

const measurePreviewChromeHeight = () => {
	const root = runtimeRoot.value;
	if (!root) return 0;
	const host = root.closest('.docs-playground') ?? root;
	const header = host.querySelector('.docs-playground__header');
	const error = root.querySelector('.docs-playground__runtime-error');
	return (header instanceof HTMLElement ? header.offsetHeight : 0)
		+ (error instanceof HTMLElement ? error.offsetHeight : 0);
};

const normalizedPreviewInset = computed<[vertical: number, horizontal: number]>(() => {
	const value = props.previewInset;
	if (typeof value === 'number') {
		return Number.isFinite(value) && value >= 0 ? [value, value] : [10, 10];
	}
	if (Array.isArray(value)
		&& value.length === 2
		&& value.every(item => typeof item === 'number' && Number.isFinite(item) && item >= 0)) {
		return [value[0], value[1]];
	}
	return [10, 10];
});

const measureExpandedPreviewHeight = () => {
	if (typeof window === 'undefined') return runtimeHeight.value;
	const chromeHeight = measurePreviewChromeHeight();
	const viewport = getVisibleViewportRect(runtimeRoot.value);
	const [vertical] = normalizedPreviewInset.value;
	const remaining = resolveRemainingPreviewHeight({
		viewportHeight: viewport.height,
		chromeHeight
	});
	return resolveExpandedPreviewHeight(
		true,
		remaining - vertical * 2 - PLAYGROUND_PREVIEW_BORDER_WIDTH * 2
	);
};

const syncFrozenExpandedHeight = () => {
	if (props.local || !previewExpanded.value || props.expandable !== true) return;
	frozenExpandedHeight.value = measureExpandedPreviewHeight();
};

if (typeof window !== 'undefined') {
	window.addEventListener('message', handleBridgeMessage);
	window.addEventListener('resize', syncFrozenExpandedHeight);
}
const canExpandPreview = computed(() => (
	!props.local
	&& !props.mobile
	&& !props.styleless
	&& isPlaygroundExpandable(props.expandable)
));
const expandLabel = computed(() => t(previewExpanded.value
	? 'playground.runtime.collapsePreview'
	: 'playground.runtime.expandPreview'));
const baseViewportHeight = computed(() => {
	if (props.local) {
		const fixedHeight = getViewportHeight(props.viewport);
		if (fixedHeight) return fixedHeight;
		return runtimeHeight.value;
	}
	if (previewExpanded.value && props.expandable === true) {
		return frozenExpandedHeight.value;
	}
	if (previewExpanded.value && isPlaygroundExpandable(props.expandable)) {
		return resolveExpandedPreviewHeight(props.expandable, 0);
	}
	const fixedHeight = getViewportHeight(props.viewport);
	if (fixedHeight) return fixedHeight;
	return runtimeHeight.value;
});
const desiredViewportHeight = computed(() => Math.max(baseViewportHeight.value, temporaryHeight.value));
const scrollExpandedPreviewIntoView = () => {
	scrollPlaygroundToViewportStart(runtimeRoot.value);
};

const handleTogglePreviewExpand = () => {
	if (props.local || !canExpandPreview.value) return;
	if (!previewExpanded.value) {
		if (props.expandable === true) {
			frozenExpandedHeight.value = measureExpandedPreviewHeight();
		} else {
			frozenExpandedHeight.value = 0;
		}
		previewExpanded.value = true;
		void nextTick(scrollExpandedPreviewIntoView);
		return;
	}
	previewExpanded.value = false;
	frozenExpandedHeight.value = 0;
};
watch(canExpandPreview, (enabled) => {
	if (!enabled) {
		previewExpanded.value = false;
		frozenExpandedHeight.value = 0;
	}
});
const previewStyle = computed(() => {
	const [vertical, horizontal] = normalizedPreviewInset.value;
	const padding = vertical === horizontal
		? `${vertical}px`
		: `${vertical}px ${horizontal}px`;
	if (props.mobile || normalizedVariables.value.length) {
		return {
			padding,
			background: PLAYGROUND_RUNTIME_CANVAS_BACKGROUND
		};
	}
	return {
		height: `${resolvePreviewBoxHeight(desiredViewportHeight.value, vertical)}px`,
		padding,
		background: PLAYGROUND_RUNTIME_CANVAS_BACKGROUND
	};
});
const stylelessStyle = computed(() => (errorText.value
	? undefined
	: { height: `${desiredViewportHeight.value}px` }));
const stageStyle = computed(() => {
	if (props.mobile || !normalizedVariables.value.length) return undefined;
	return { height: `${desiredViewportHeight.value}px` };
});
const viewportStyle = computed(() => {
	if (props.mobile) {
		return {
			width: '100%',
			maxWidth: '100%',
			height: '100%'
		};
	}
	const width = getViewportWidth(props.viewport);
	return {
		width: width ? `${width}px` : '100%',
		maxWidth: '100%',
		height: '100%'
	};
});
const iframeVarsEnabled = computed(() => !props.local);
usePreviewRootVars(sandboxRef, rootVars, iframeVarsEnabled);
let syncedFiles = { ...props.files };
let syncedEntry = props.entry;

const handleFilesChange = (
	files: PlaygroundFiles,
	entry: string,
	action: EditorFilesChangeAction
) => {
	syncedFiles = { ...files };
	syncedEntry = entry;
	const apply = () => {
		const replStore = store.value;
		if (replStore && repl.value) {
			switch (action.type) {
				case 'update': {
					const file = replStore.files[toReplFilename(action.filename)];
					if (file) file.code = files[action.filename];
					break;
				}
				case 'create':
					replStore.addFile(repl.value.createReplFile(action.filename, files[action.filename]));
					break;
				case 'rename':
					replStore.renameFile(
						toReplFilename(action.previousFilename),
						toReplFilename(action.filename)
					);
					break;
				case 'delete':
					replStore.setActive(toReplFilename(entry));
					delete replStore.files[toReplFilename(action.filename)];
					break;
				case 'entry':
					replStore.mainFile = toReplFilename(entry);
					replStore.setActive(toReplFilename(entry));
					break;
			}
		}
		emit('files-change', files, entry, action);
	};
	if (store.value) whenSassReady(files, apply);
	else apply();
};

const handleEditor = () => {
	Editor.popup({
		files: { ...props.files },
		entry: props.entry,
		locale: locale.value,
		getCodeErrors: () => {
			if (!props.local) return store.value?.errors || [];
			return localError.value.compile ? [localError.value.compile] : [];
		},
		onFilesChange: handleFilesChange,
		onActiveChange: (filename: string) => store.value?.setActive(toReplFilename(filename))
	});
};
const handleInlineRefresh = () => {
	runtimeError.value = '';
	localError.value = { compile: '', runtime: '' };
	sandboxKey.value++;
};
const handleClosePopup = () => {
	Alone.destroy();
};
const handleOpenPopup = async () => {
	if (!props.local) await ensureStore();
	Alone.popup({
		local: props.local,
		files: props.files,
		entry: props.entry,
		options: props.options,
		previewScroller: props.previewScroller,
		store: store.value,
		copyValue: copyValue.value,
		title: props.title,
		viewport: props.viewport,
		viewportOptions: props.viewportOptions,
		previewOptions: popupPreviewOptions.value,
		clearConsole,
		onEdit: handleEditor,
		onViewportChange: handleViewportChange,
		onNavigate: (to: string) => emit('navigate', to)
	});
};
const handleViewportChange = (viewport: PlaygroundViewport) => {
	emit('viewport-change', viewport);
};

watch(() => props.files, (files) => {
	if (filesEqual(files, syncedFiles)) return;
	syncedFiles = { ...files };
	syncedEntry = props.entry;
	runtimeError.value = '';
	localError.value = { compile: '', runtime: '' };
	if (store.value) void store.value.setFiles(files, props.entry);
}, { deep: true });

watch(() => props.entry, (entry) => {
	if (!entry || entry === syncedEntry) return;
	syncedEntry = entry;
	if (!store.value) return;
	store.value.mainFile = toReplFilename(entry);
	store.value.setActive(toReplFilename(entry));
});

watch(() => props.activeView, (view) => {
	if (view !== 'runtime') handleClosePopup();
});

onMounted(() => {
	if (previewVisible.value) return;
	stopVisibility = observePreviewVisibility(runtimeRoot.value, () => {
		previewVisible.value = true;
	});
});

onBeforeUnmount(() => {
	stopVisibility?.();
	window.removeEventListener('message', handleBridgeMessage);
	window.removeEventListener('resize', syncFrozenExpandedHeight);
	handleClosePopup();
});

defineExpose({
	refresh: handleInlineRefresh,
	edit: handleEditor,
	openPopup: handleOpenPopup
});
</script>
<style lang="scss">
@use '../../style' as *;

@include block(docs-playground-runtime-host) {
	display: flex;
	width: 100%;
	min-height: 0;
	overflow: hidden;
	flex: 1 1 auto;
	flex-direction: column;

	@include modifier(direct) {
		// 同页无外框预览沿用页面滚动容器，让源码中的 sticky 正常吸附。
		overflow: visible;

		.docs-playground-runtime--styleless,
		.docs-playground-runtime__viewport {
			overflow: visible;
		}
	}
}

@include block(docs-playground-runtime) {
	@include element(body) {
		display: flex;
		min-width: 0;
		min-height: 0;
		flex: 1 1 auto;
		flex-direction: column;

		@include modifier(mobile) {
			height: 100%;
			max-height: 100%;
			overflow: hidden;
		}
	}

	display: flex;
	width: 100%;
	min-height: 0;
	overflow: hidden;
	flex: 1 1 auto;
	flex-direction: column;

	@include modifier(styleless) {
		display: flex;
		width: 100%;
		min-height: 0;
		overflow: hidden;
		flex-direction: column;
		align-items: center;

		.docs-playground__runtime-error {
			align-self: stretch;
		}
	}

	@include element(viewport-stage) {
		position: relative;
		display: flex;
		width: 100%;
		height: 100%;
		min-width: 0;
		justify-content: center;
	}

	.docs-playground-runtime__body--mobile {
		.docs-playground__preview {
			display: flex;
			height: auto;
			max-height: 100%;
			min-height: 0;
			flex: 1 1 auto;
			flex-direction: column;
		}

		.docs-playground-runtime__viewport-stage {
			height: auto;
			min-height: 0;
			flex: 1 1 auto;
		}
	}

	@include element(viewport) {
		position: relative;
		height: 100%;
		min-width: 0;
		overflow: hidden;
		box-sizing: border-box;
		flex: 0 1 auto;
	}
}

@include block(docs-playground) {
	.iframe-container,
	.iframe-container iframe {
		width: 100%;
		height: 100%;

		// 覆盖 @vue/repl 的 iframe `#fff` / `.dark` `#1e1e1e`，与 sandbox 画布对齐。
		background: var(--vc-background-color-lightest, var(--docs-background-color-lightest, #fff)) !important;
	}

	.iframe-container iframe {
		display: block;
		border: 0;
	}

	@include element(preview) {
		position: relative;
		min-height: 0;
		overflow: hidden;
		background: var(--vc-background-color-lightest, var(--docs-background-color-lightest, #fff));
		border: 1px solid var(--docs-border-color, var(--vc-border-color, #e2e8f0));

		// 与 mobile.ts 的 PLAYGROUND_PREVIEW_RADIUS 一致；mobile 默认上下留白按它避开圆角。
		border-radius: 12px;

		// 保持 border-box：高度已含上下描边。content-box 会让 expand 看起来撑开预览。
		box-sizing: border-box;
		flex: 1 1 auto;
	}

	@include element(expand) {
		position: absolute;
		bottom: 2px;
		left: 50%;

		// 只盖住预览内容。页面指示器是 4，弹层是 1000+。
		z-index: 2;
		display: inline-flex;
		width: 32px;
		height: 24px;
		min-width: 24px;
		min-height: 24px;
		padding: 0;
		color: var(--docs-foreground-color-light, var(--vc-color-dark-lightest, #64748b));
		cursor: pointer;
		background: var(--vc-background-color-lightest, var(--docs-background-color-lightest, #fff));
		border: 0;
		border-radius: 8px;
		transform: translateX(-50%);
		box-sizing: border-box;
		transition: color 0.15s ease, background-color 0.15s ease;
		justify-content: center;
		align-items: center;

		.docs-playground-icon {
			width: 14px;
			height: 14px;
			transition: transform 0.15s ease;
		}

		&:hover {
			color: var(--docs-foreground-color-dark, var(--vc-foreground-color, #18181b));
		}

		&:focus-visible {
			outline: 2px solid var(--docs-color-primary, var(--vc-color-primary, #2563eb));
			outline-offset: 1px;
		}

		@include when(expanded) {
			.docs-playground-icon {
				transform: rotate(180deg);
			}
		}
	}

	@include element(runtime-error) {
		max-height: 240px;
		padding: 12px 16px;
		margin: 0 0 8px;
		overflow: auto;
		font: inherit;
		font-size: 13px;
		line-height: 1.6;
		color: var(--vc-color-error, #b91c1c);
		white-space: pre-wrap;
		background: var(--docs-background-color-error-light, #fef2f2);
		border: 1px solid #f5c2c2;
		border-radius: 12px;
		box-sizing: border-box;
		overflow-wrap: anywhere;
	}
}
</style>
