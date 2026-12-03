import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router';
import type { RouteLocationNormalized, RouteRecordRaw } from 'vue-router';
import { ResourceSlot } from '../components/layout';
import HomePage from '../pages/home/index.vue';
import { readPreviewConfig } from '../modules/preview/config';
import { readRaw } from '../modules/preview/raw';
import {
	getDefaultLanguage,
	getDocsDeploymentBase
} from '../utils/resolver';
import { localizePath } from '../utils/route';
import { isHomeLikeRoute } from '../utils/content';
import { getDocsHistoryMode } from '../utils/history';
import type { DocsConfig, DocsRouteConfig } from '../types';

export { getRouteValue, localizePath } from '../utils/route';

// 内置工具页（编辑器、数据库、资源管理）按路由懒加载，CodeMirror 与可视化编辑器不进入文档页首屏包。
const DatabasePage = () => import('../pages/database/index.vue');
const EditorDemosPage = () => import('../pages/renderer-editor-demos/index.vue');
const EditorPage = () => import('../pages/renderer-editor/index.vue');
const PlaygroundResourcePage = () => import('../pages/playground-resource/index.vue');
const RawEditorPage = () => import('../pages/raw-editor/index.vue');
const MarkdownEditorPage = () => import('../pages/markdown-editor/index.vue');

const slotComponents = {
	default: ResourceSlot,
	extra: ResourceSlot
};

const slotProps = {
	default: { name: 'content' },
	extra: { name: 'extra' }
};

const hasConfiguredLanguage = (config: DocsConfig, language: string) => (
	Object.prototype.hasOwnProperty.call(config.locales, language)
);

const matchesConfiguredPath = (config: DocsConfig, pathname: string) => {
	const target = pathname.split('/').filter(Boolean);
	return Object.keys(config.routes).some((path) => {
		if (path === '/' || path === '*') return false;
		const parts = path.split('/').filter(Boolean);
		return parts.length === target.length && parts.every((part, index) => (
			part.startsWith(':') || part === target[index]
		));
	});
};

type RoutePathTarget = Pick<RouteLocationNormalized, 'path' | 'query' | 'hash'>;

const replaceLanguage = (defaultLanguage: string, to: RoutePathTarget) => {
	const segments = to.path.split('/').filter(Boolean);
	segments[0] = defaultLanguage;
	return {
		path: `/${segments.join('/')}`,
		query: to.query,
		hash: to.hash
	};
};

/*
 * 单段路径会与 `/:lang` 产生歧义。如果它同时也是已配置的内容路由
 * （例如 `/:name`），则视为缺少语言并补上默认语言；否则将其视为
 * 非法语言根路径并替换。多段本地化路由始终可以安全替换第一段。
 */
const normalizeInvalidLanguage = (
	config: DocsConfig,
	defaultLanguage: string,
	to: RoutePathTarget,
	languageRoot = false
) => {
	if (languageRoot && matchesConfiguredPath(config, to.path)) {
		return {
			path: `/${defaultLanguage}${to.path}`,
			query: to.query,
			hash: to.hash
		};
	}
	return replaceLanguage(defaultLanguage, to);
};

const resolveRedirect = (
	config: DocsConfig,
	target: string | ((to: RouteLocationNormalized) => string),
	to: any
) => localizePath(config, String(to.params.lang || getDefaultLanguage(config)), (
	typeof target === 'function' ? target(to as RouteLocationNormalized) : target
));

const createRouteRecord = (
	config: DocsConfig,
	path: string,
	routeConfig: DocsRouteConfig,
	options: { localized?: boolean; languageRoot?: boolean } = {}
): RouteRecordRaw => {
	if (typeof routeConfig === 'string' || typeof routeConfig === 'function') {
		return {
			path,
			redirect: (to) => {
				const lang = String(to.params.lang || '');
				if (options.localized && !hasConfiguredLanguage(config, lang)) {
					return normalizeInvalidLanguage(
						config,
						getDefaultLanguage(config),
						to,
						options.languageRoot
					);
				}
				return resolveRedirect(config, routeConfig, to);
			}
		};
	}
	return {
		path,
		components: slotComponents,
		props: slotProps,
		meta: {
			docsRoute: routeConfig,
			docsLocalized: options.localized,
			docsLanguageRoot: options.languageRoot
		}
	};
};

export const createDocsRouter = (
	config: DocsConfig,
	options: { initialLanguage?: string } = {}
) => {
	const defaultLanguage = getDefaultLanguage(config);
	// 根路径没有语言参数，沿用最近一次有效语言；首次访问回退默认语言。
	let currentLanguage = options.initialLanguage && hasConfiguredLanguage(config, options.initialLanguage)
		? options.initialLanguage
		: defaultLanguage;
	const hasConfiguredEditorRoute = Object.keys(config.routes).some(path => (
		(path.startsWith('/') ? path : `/${path}`) === '/renderer-editor'
	));
	const hasConfiguredDemosRoute = Object.keys(config.routes).some(path => (
		(path.startsWith('/') ? path : `/${path}`) === '/renderer-editor-demos'
	));
	const isDevelopment = config.runtime?.mode === 'development';
	const routes: RouteRecordRaw[] = [
		{
			path: '/__docs/raw-editor',
			component: RawEditorPage,
			meta: { docsRawEditor: true, docsRoute: { layout: 'none', content: null } }
		},
		{
			path: '/__docs/markdown-editor',
			component: MarkdownEditorPage,
			meta: { docsMarkdownEditor: true, docsRoute: { layout: 'none', content: null } }
		},
		{
			path: '/__docs/preview',
			component: ResourceSlot,
			props: { name: 'content' },
			meta: { docsPreview: true, docsRoute: { layout: 'none', content: null } }
		},
		{
			path: '/:lang/__docs/database',
			component: DatabasePage,
			meta: { docsDatabase: true, docsLocalized: true }
		},
		{
			path: '/:lang/__docs/playground-resource',
			component: PlaygroundResourcePage,
			meta: { docsPlaygroundResource: true, docsLocalized: true }
		},
		{
			path: '/:lang/__docs/renderer-editor',
			component: EditorPage,
			meta: { docsEditor: true, docsLocalized: true }
		}
	];
	if (isDevelopment) routes.push({
		path: '/:lang/__docs/renderer-editor-demos',
		component: EditorDemosPage,
		meta: { docsEditorDemos: true, docsLocalized: true }
	});
	if (!hasConfiguredEditorRoute) routes.push(
		{
			path: '/renderer-editor',
			redirect: to => ({ path: `/${defaultLanguage}/renderer-editor`, query: to.query, hash: to.hash })
		},
		{
			path: '/:lang/renderer-editor',
			component: EditorPage,
			meta: { docsEditor: true, docsLocalized: true }
		}
	);
	if (isDevelopment && !hasConfiguredDemosRoute) routes.push(
		{
			path: '/renderer-editor-demos',
			redirect: to => ({
				path: `/${defaultLanguage}/renderer-editor-demos`,
				query: to.query,
				hash: to.hash
			})
		},
		{
			path: '/:lang/renderer-editor-demos',
			component: EditorDemosPage,
			meta: { docsEditorDemos: true, docsLocalized: true }
		}
	);
	routes.push({
		path: '/',
		redirect: () => `/${currentLanguage}`
	});
	const rootConfig = config.routes['/'];
	if (rootConfig !== undefined && !isHomeLikeRoute(rootConfig)) {
		routes.push(createRouteRecord(
			config,
			'/:lang',
			rootConfig,
			{ localized: true, languageRoot: true }
		));
	} else {
		const routeObject = typeof rootConfig === 'object' && rootConfig ? rootConfig : {};
		routes.push({
			path: '/:lang',
			components: {
				default: HomePage,
				extra: ResourceSlot
			},
			props: {
				extra: { name: 'extra' }
			},
			meta: {
				docsHome: true,
				docsLocalized: true,
				docsLanguageRoot: true,
				docsRoute: {
					content: null,
					sidebar: null,
					header: 'default',
					footer: 'default',
					extra: null,
					...routeObject
				}
			}
		});
	}

	Object.entries(config.routes).forEach(([path, routeConfig]) => {
		if (path === '/' || path === '*') return;
		const normalized = path.startsWith('/') ? path : `/${path}`;
		routes.push({
			path: normalized,
			redirect: to => `/${defaultLanguage}${to.fullPath}`
		});
		routes.push(createRouteRecord(
			config,
			`/:lang${normalized}`,
			routeConfig,
			{ localized: true }
		));
	});

	const fallback = config.routes['*'];
	if (fallback) {
		routes.push(createRouteRecord(
			config,
			'/:lang/:pathMatch(.*)*',
			fallback,
			{ localized: true }
		));
	} else {
		routes.push({
			path: '/:lang/:pathMatch(.*)*',
			redirect: to => `/${String(to.params.lang || defaultLanguage)}`
		});
	}

	const history = getDocsHistoryMode(config) === 'hash'
		? createWebHashHistory()
		: createWebHistory(new URL(getDocsDeploymentBase(config)).pathname);
	const router = createRouter({ history, routes });
	router.beforeEach((to) => {
		if (to.meta.docsPreview || to.meta.docsRawEditor || to.meta.docsMarkdownEditor) {
			let language = '';
			try {
				if (to.meta.docsRawEditor) {
					const value = to.query.raw !== undefined ? readRaw(to.query.raw) : to.query;
					if (value && typeof value === 'object' && 'lang' in value && typeof value.lang === 'string') language = value.lang;
				} else language = readPreviewConfig(to.query).lang || '';
			} catch {
				// 无效输入由工具页展示；语言先回退默认值。
			}
			to.params.lang = hasConfiguredLanguage(config, language) ? language : defaultLanguage;
			return true;
		}
		const lang = String(to.params.lang || '');
		const configuredLanguages = Object.keys(config.locales);
		if (lang && (
			hasConfiguredLanguage(config, lang)
			|| (!configuredLanguages.length && lang === defaultLanguage)
		)) {
			currentLanguage = lang;
			return true;
		}
		if (to.meta.docsLocalized) {
			return normalizeInvalidLanguage(
				config,
				defaultLanguage,
				to,
				Boolean(to.meta.docsLanguageRoot)
			);
		}
		return {
			path: `/${defaultLanguage}${to.path === '/' ? '' : to.path}`,
			query: to.query,
			hash: to.hash
		};
	});
	return router;
};
