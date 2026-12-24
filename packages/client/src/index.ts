import { computed, createApp, watch } from 'vue';
import type { RouteLocationNormalized } from 'vue-router';
import { provideLocale, resolveLocale } from '@deot/docs-locale';
import '../../../node_modules/@deot/style/dist/index.normalize-only.css';
// 全量接入 vc：full 入口引用全部桌面端与移动端组件，组件样式随 JS 引入，
// 因而排在下面 Docs 各包样式之前，Docs 的同权重覆盖保持生效。不要再手动引入完整 style.css。
import { createVcPlugin } from '@deot/vc/full';
import '../../../node_modules/@deot/docs-renderer/dist/index.style.css';
import '../../../node_modules/@deot/docs-markdown/dist/index.style.css';
import '../../../node_modules/@deot/docs-playground/dist/index.style.css';
import App from './app.vue';
import { provideRendererModules } from './components/renderer';
import { connectResourceEvents } from './events';
import { installDocsCheck } from './modules/check';
import { Resource } from './modules/resource';
import { Settings, ThemeRuntime, ContentWidthRuntime, Platform } from './modules/settings';
import { createDocsRouter } from './router';
import { getDocsDeploymentBase, getDefaultLanguage } from './utils/resolver';
import { initializeDocsRuntime } from './utils/runtime';
import { syncDocumentFavicon } from './utils/favicon';
import type { DocsConfig } from './types';

export * from './utils/resolver';
export * from './utils/runtime';
export * from './types';
export {
	Gateway,
	Network,
	PlaygroundResource,
	PlaygroundResourceCache,
	ResourceGateway,
	Theme
} from './modules';
export type {
	PlaygroundResourceKind,
	PlaygroundResourceLastAction,
	PlaygroundResourceProbeSummary,
	PlaygroundResourceRecord,
	PlaygroundResourceRequestStatus,
	PlaygroundResourceRow,
	ResourceContentRecord,
	ResourceLoadOptions,
	ResourcePollOptions,
	ResourcePrefetchOptions,
	ResourceRecord,
	ResourceRecordInput,
	ResourceStatus,
	ResourceStatusHistory,
	ResourceVersion
} from './modules';
export {
	RENDERER_EDITOR_DEMOS,
	createRendererEditorDemoDocument,
	isRendererEditorDemo,
	listRendererEditorDemos,
	rendererEditorDemoPath
} from './pages/renderer-editor-demos/catalog';
export type { RendererEditorDemo } from './pages/renderer-editor-demos/catalog';

const consumeStoredRedirect = async (
	router: { push: (to: string) => unknown },
	config: DocsConfig
) => {
	const REDIRECT_KEY = '@deot/docs:redirect';
	let redirect: string | null;
	try {
		redirect = sessionStorage.getItem(REDIRECT_KEY);
		sessionStorage.removeItem(REDIRECT_KEY);
	} catch {
		return;
	}
	if (!redirect || !redirect.startsWith('/') || redirect.startsWith('//')) return;
	const base = new URL(getDocsDeploymentBase(config)).pathname;
	if (redirect === `${location.pathname}${location.search}${location.hash}`) return;
	if (base !== '/' && !redirect.startsWith(base)) return;
	try {
		await router.push(`/${redirect.slice(base.length)}`);
	} catch {
		// 导航失败时不再跳回原深链，避免与 404 入口互相刷新。
	}
};

export const bootstrap = async (config?: DocsConfig) => {
	config ||= window.$docs || { locales: {}, routes: {} };
	initializeDocsRuntime(window, config);
	const stopTheme = ThemeRuntime.start(config);
	const stopContentWidth = ContentWidthRuntime.start(config);
	const stopPlatform = Platform.start(config);
	const stopPlaygroundResource = await Resource.playground.start(config);
	const initialLanguage = await Settings.language.restore(config);
	const router = createDocsRouter(config, { initialLanguage });
	const stopLanguagePersistence = router.afterEach((to) => {
		void Settings.language.persist(config, to.params.lang);
	});
	const app = createApp(App);
	// 全局组件统一加 Vc 前缀，避免 Table、Image、Text 等裸名与渲染器/Markdown 的动态组件冲突。
	app.use(createVcPlugin(undefined, name => `Vc${name}`));
	app.use(router);
	provideRendererModules(app, config);
	const locale = computed(() => resolveLocale(
		String(router.currentRoute.value.params.lang || getDefaultLanguage(config)),
		config.locales
	));
	provideLocale(locale, app);
	const stopDocumentLanguage = watch(locale, (value) => {
		document.documentElement.lang = value.name;
	}, { immediate: true });
	const stopDocumentFavicon = watch(
		() => String(router.currentRoute.value.params.lang || getDefaultLanguage(config)),
		lang => syncDocumentFavicon(config, lang),
		{ immediate: true }
	);
	app.mount('#app');
	installDocsCheck(router, config);
	const disconnectEvents = connectResourceEvents();
	let disconnected = false;
	let stopPrefetch: (() => void) | undefined;
	let stopPrefetchRoutes = () => {};
	// 首屏路由和插槽先完成加载，再让低优先级资源进入空闲队列。
	void (async () => {
		try {
			await router.isReady();
			if (disconnected) return;
			await consumeStoredRedirect(router, config);
			if (disconnected) return;
			const syncPrefetch = (to: RouteLocationNormalized) => {
				// 独立预览只加载自身资源，避免整站预取与源码下载、编译争用资源。
				if (to.meta.docsPreview || to.meta.docsRawEditor || to.meta.docsMarkdownEditor) {
					stopPrefetch?.();
					stopPrefetch = undefined;
				} else {
					stopPrefetch ??= Resource.prefetch.start(
						config,
						window,
						() => String(router.currentRoute.value.params.lang || '') || undefined
					);
				}
			};
			syncPrefetch(router.currentRoute.value);
			stopPrefetchRoutes = router.afterEach(syncPrefetch);
		} catch {
			// Router 启动失败时应用本身会呈现错误，不再启动后台预加载。
		}
	})();
	const disconnect = () => {
		if (disconnected) return;
		disconnected = true;
		disconnectEvents();
		stopLanguagePersistence();
		stopPrefetchRoutes();
		stopPrefetch?.();
		stopDocumentLanguage();
		stopDocumentFavicon();
		stopPlaygroundResource();
		stopPlatform();
		stopContentWidth();
		stopTheme();
	};
	return { app, router, disconnect };
};

// CDN 延迟分块可能重复执行入口；Vue 挂载后会为容器添加 data-v-app。
if (typeof window !== 'undefined'
	&& typeof document !== 'undefined'
	&& document.querySelector('#app:not([data-v-app])')) void bootstrap();
