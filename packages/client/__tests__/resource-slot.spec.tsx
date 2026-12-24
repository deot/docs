// @vitest-environment jsdom

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, onMounted, reactive } from 'vue';
import type { LocationQuery } from 'vue-router';
import { Renderer } from '@deot/docs-renderer';
import ResourceSlot from '../src/components/layout/resource-slot.vue';
import { isPlainNavigationClick } from '../src/utils/link';
import type { DocsRoute } from '../src/types';
import { ContentWidth, Platform } from '../src/modules/settings';
import { setSidebarItems } from '../src/modules/sidebar';
import { htmlElementOf } from './fixtures/docs';
import { encode } from '@deot/helper-unicode';

const {
	route: routeState,
	routerPush,
	routerResolve,
	load,
	subscribe,
	unsubscribe,
	subscription
} = vi.hoisted(() => ({
	route: {
		fullPath: '/zh-CN/components/installation',
		path: '/zh-CN/components/installation',
		query: { tab: 'api' } as LocationQuery,
		hash: '',
		params: { lang: 'zh-CN', name: 'installation' },
		meta: {
			docsRoute: {
				content: 'default',
				sidebar: './sidebar.json',
				header: 'default',
				footer: 'default'
			}
		} as { docsRoute?: DocsRoute; docsPreview?: boolean }
	},
	routerPush: vi.fn(async () => undefined),
	routerResolve: vi.fn((target: string) => ({
		href: `/docs${target}`,
		fullPath: target
	})),
	load: vi.fn(async (...args: [unknown?, { signal?: AbortSignal }?]) => {
		void args;
		return { content: '[{"label":"Install","value":"/installation"}]' };
	}),
	subscribe: vi.fn(),
	unsubscribe: vi.fn(),
	subscription: { listener: undefined as undefined | ((record: { content: string }) => void) }
}));
const route = reactive(routeState);
const docsRouteOf = () => {
	if (!route.meta.docsRoute) throw new Error('expected docsRoute');
	return route.meta.docsRoute;
};
enableAutoUnmount(afterEach);

vi.mock('vue-router', async original => ({
	...await original<typeof import('vue-router')>(),
	useRoute: () => route,
	useRouter: () => ({ push: routerPush, resolve: routerResolve })
}));
vi.mock('../src/router', () => ({ getRouteValue: () => 'installation' }));
vi.mock('../src/modules/gateway', () => ({
	Gateway: {
		load,
		subscribe: (identity: any, listener: (record: { content: string }) => void) => {
			subscription.listener = listener;
			subscribe(identity, listener);
			return unsubscribe;
		}
	}
}));
vi.mock('@deot/vc', async () => {
	const { createVcStubs } = await import('./fixtures/vc');
	return createVcStubs();
});
vi.mock('../src/modules/settings', async original => ({
	...await original<typeof import('../src/modules/settings')>(),
	Theme: {
		current: { value: 'dark' },
		enabled: { value: true },
		ready: { value: true },
		set: vi.fn(),
		toggle: vi.fn()
	}
}));
vi.mock('@deot/docs-markdown', async () => ({
	// 大纲依赖真实的标题收集与滚动宿主。
	collectMarkdownHeadings: (await import('../../markdown/src/headings')).collectMarkdownHeadings,
	useDocsScrollHost: (await import('../../markdown/src/scroll-host')).useDocsScrollHost,
	Markdown: (await import('vue')).defineComponent({
		props: {
			value: String,
			theme: { type: String, default: 'default' },
			indicator: { type: [Boolean, Object], default: true },
			playground: { type: Object, default: () => ({}) },
			showPlaygroundWarnings: { type: Boolean, default: false },
			platform: { type: String, default: 'all' }
		},
		emits: ['platforms'],
		setup: (props, { emit }) => {
			onMounted(() => emit('platforms', ['desktop', 'mobile']));
			return () => (
				<div
					class="markdown"
					data-theme={props.theme || 'default'}
					data-playground={JSON.stringify(props.playground || {})}
					data-playground-warnings={String(props.showPlaygroundWarnings)}
				>
					<h2 id="基本">
						<a class="header-anchor" href="#基本" aria-hidden="true">#</a>
						{props.value}
					</h2>
					<a class="document-anchor" href="#details"><span>Details</span></a>
					<h3
						id="details"
						hidden={props.platform === 'desktop'}
						data-docs-platform={props.platform === 'desktop' ? 'hidden' : undefined}
					>
						Details
					</h3>
					<a class="readme-link" href="../dever/README.md?tab=api#rules">
						<code>@deot/docs-dever</code>
					</a>
					<a class="blank-link" href="../cli/README.md" target="_blank">CLI blank</a>
					<a class="download-link" href="../cli/README.md" download>CLI download</a>
					<a class="external-link" href="https://example.com/docs">External</a>
					<a class="unknown-link" href="../unknown/README.md">Unknown</a>
					<a class="invalid-link" href="../invalid/README.md">Invalid</a>
					<a class="toggle-link" href="../toggle/README.md">Toggle</a>
					<a class="self-link" href="https://example.org/self" target="_self" rel="me">Self</a>
					<a class="mail-link" href="mailto:docs@example.com">Mail</a>
				</div>
			);
		}
	})
}));
vi.mock('../src/components/remote-sfc', async () => ({
	default: (await import('vue')).defineComponent({
		props: { source: String, lang: String },
		setup: props => () => (
			<div class="remote-sfc">{`${props.source}:${props.lang}`}</div>
		)
	})
}));

const RouterLinkStub = defineComponent({
	setup: (_props, { slots }) => () => <a>{slots.default?.()}</a>
});

// 与真实 RouterLink 一样输出带部署 base 的 href
const RouterLinkHrefStub = defineComponent({
	props: { to: String },
	setup: (props, { slots }) => () => <a href={`/docs${props.to}`}>{slots.default?.()}</a>
});

describe('ResourceSlot', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		subscription.listener = undefined;
		route.fullPath = '/zh-CN/components/installation';
		route.path = route.fullPath;
		route.query = { tab: 'api' };
		route.hash = '';
		route.params = { lang: 'zh-CN', name: 'installation' };
		delete route.meta.docsPreview;
		route.meta.docsRoute = {
			content: 'default',
			sidebar: './sidebar.json',
			header: 'default',
			footer: 'default'
		};
		load.mockResolvedValue({
			content: '[{"label":"Install","value":"/installation"}]'
		});
		void ContentWidth.set('regular');
		setSidebarItems(null);
		routerResolve.mockImplementation((target: string) => ({
			href: `/docs${target}`,
			fullPath: target
		}));
		window.$docs = {
			locales: { 'zh-CN': { label: '简体中文' } },
			routes: {},
			namespace: 'test',
			runtime: { mode: 'development', workspace: '/site/' }
		};
	});

	it('loads and renders recursive sidebar JSON', async () => {
		const wrapper = mount(ResourceSlot, {
			props: { name: 'sidebar' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await flushPromises();
		expect(wrapper.html()).toContain('docs-sidebar');
		expect(wrapper.text()).toContain('Install');
		expect(load).toHaveBeenCalledOnce();
	});

	it('renders direct and localized sidebar data without using Gateway', async () => {
		docsRouteOf().sidebar = [{
			label: 'Inline',
			children: [{ label: 'Button', value: '/components/button' }]
		}];
		const direct = mount(ResourceSlot, {
			props: { name: 'sidebar' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await flushPromises();
		expect(direct.text()).toContain('Inline');
		expect(direct.text()).toContain('Button');
		expect(load).not.toHaveBeenCalled();
		direct.unmount();

		docsRouteOf().sidebar = {
			'zh-CN': [{ label: '简介', value: '/guide' }],
			'en-US': [{ label: 'Introduction', value: '/guide' }]
		};
		const localized = mount(ResourceSlot, {
			props: { name: 'sidebar' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await flushPromises();
		expect(localized.text()).toContain('简介');
		expect(load).not.toHaveBeenCalled();
	});

	it('keeps a fixed sidebar mounted while only the content route changes', async () => {
		const wrapper = mount(ResourceSlot, {
			props: { name: 'sidebar' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await vi.waitFor(() => expect(wrapper.text()).toContain('Install'));
		const sidebar = wrapper.find('.docs-sidebar').element;

		route.path = '/zh-CN/components/input';
		route.query = { tab: 'examples' };
		await flushPromises();
		expect(load).toHaveBeenCalledOnce();
		expect(unsubscribe).not.toHaveBeenCalled();
		expect(wrapper.find('.docs-sidebar').element).toBe(sidebar);

		load.mockResolvedValueOnce({
			content: '[{"label":"Input","value":"/input"}]'
		});
		route.params = { lang: 'en-US', name: 'input' };
		route.path = '/en-US/components/input';
		await vi.waitFor(() => expect(wrapper.text()).toContain('Input'));
		expect(load).toHaveBeenCalledTimes(2);
		expect(unsubscribe).toHaveBeenCalledOnce();
	});

	it('ignores Markdown tab query changes when reloading content', async () => {
		load.mockResolvedValue({ content: '# Install' });
		mount(ResourceSlot, { props: { name: 'content' } });
		await flushPromises();
		expect(load).toHaveBeenCalledOnce();

		route.query = { tab: 'examples' };
		await flushPromises();
		expect(load).toHaveBeenCalledOnce();

		route.query = { tab: 'examples', preview: '1' };
		await flushPromises();
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('resolves the built-in sidebar from the default sidebar resource', async () => {
		docsRouteOf().sidebar = 'default';
		const wrapper = mount(ResourceSlot, {
			props: { name: 'sidebar' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await vi.waitFor(() => expect(wrapper.text()).toContain('Install'));
		expect(load).toHaveBeenCalledWith(expect.objectContaining({
			type: 'sidebar',
			source: './sidebar.json'
		}), expect.objectContaining({
			url: '/site/zh-CN/sidebar.json'
		}));
	});

	it('renders builtin layout slots without a resource request', async () => {
		const wrapper = mount(ResourceSlot, {
			props: { name: 'footer' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await vi.waitFor(() => expect(wrapper.text()).toContain('Powered by'));
		expect(load).not.toHaveBeenCalled();
	});

	it('loads default Markdown and applies subscription updates', async () => {
		load.mockResolvedValueOnce({ content: '# Initial' });
		window.$docs.resolve = {
			markdown: vi.fn(async ({ value }) => `./docs/${value}.md`)
		};
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Initial'));
		expect(wrapper.attributes('data-resource-type')).toBe('markdown');
		expect(load).toHaveBeenCalledWith(expect.objectContaining({
			source: './docs/installation.md'
		}), expect.objectContaining({
			url: '/site/zh-CN/docs/installation.md',
			priority: 100
		}));

		subscription.listener?.({ content: '# Updated' });
		await wrapper.vm.$nextTick();
		expect(wrapper.text()).toContain('# Updated');
		const options = load.mock.calls[0]?.[1];
		wrapper.unmount();
		expect(options?.signal?.aborted).toBe(true);
		expect(unsubscribe).toHaveBeenCalled();
	});

	it('forwards site markdown and playground component defaults', async () => {
		load.mockResolvedValueOnce({ content: '# Themed' });
		window.$docs.components = {
			markdown: { theme: 'traditional' },
			playground: { previewInset: 16 }
		};
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Themed'));
		expect(wrapper.find('.markdown').attributes('data-theme')).toBe('traditional');
		expect(wrapper.find('.markdown').attributes('data-playground')).toBe(JSON.stringify({ previewInset: 16 }));
	});

	it('shows playground config warnings in development only', async () => {
		load.mockResolvedValueOnce({ content: '# Dev' });
		const runtime = window.$docs.runtime;
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Dev'));
		expect(wrapper.find('.markdown').attributes('data-playground-warnings'))
			.toBe(String(runtime?.mode === 'development'));
		wrapper.unmount();

		load.mockResolvedValueOnce({ content: '# Prod' });
		window.$docs.runtime = { mode: 'production' };
		const production = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(production.text()).toContain('# Prod'));
		expect(production.find('.markdown').attributes('data-playground-warnings')).toBe('false');
		production.unmount();
		window.$docs.runtime = runtime;
	});

	it('renders a page header above markdown from the current sidebar section', async () => {
		setSidebarItems([{
			label: 'Components',
			children: [
				{ label: 'Install', value: '/components/installation' },
				{ label: 'Button', value: '/components/button' }
			]
		}]);
		load.mockResolvedValueOnce({ content: '# Initial' });
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await vi.waitFor(() => expect(wrapper.find('.docs-page-header__eyebrow').text()).toBe('Components'));
		expect(wrapper.find('.docs-page-footer__link--next').text()).toBe('Button');
		expect(wrapper.attributes('data-resource-type')).toBe('markdown');
		expect(wrapper.attributes('data-content-width')).toBe('regular');
		await vi.waitFor(() => expect(wrapper.find('.docs-page-outline').exists()).toBe(true));
		expect(wrapper.find('.docs-page-outline__title').text()).toBe('On this page');
		expect(wrapper.findAll('.docs-page-outline__link').map(link => link.attributes('href')))
			.toEqual(['#基本', '#details']);
		await wrapper.findAll('.docs-content-width .docs-segmented__option')[2]!.trigger('click');
		expect(wrapper.attributes('data-content-width')).toBe('full');
	});

	it('rewrites resolved Markdown links and preserves native link gestures', async () => {
		load.mockResolvedValue({ content: '# Links' });
		const link = vi.fn(({ href, lang }: { href: string; lang: string }) => {
			if (href.startsWith('../dever/')) return `/${lang}/dever?tab=api#rules`;
			if (href.startsWith('../cli/')) return `/${lang}/cli`;
			if (href === 'https://example.com/docs') return 'https://mirror.example.com/docs';
			if (href.startsWith('../invalid/')) throw new Error('Invalid link');
			return undefined;
		});
		window.$docs.resolve = {
			markdown: () => 'packages/index/README.md',
			link
		};
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.readme-link').attributes('href'))
			.toBe('/docs/zh-CN/dever?tab=api#rules'));
		expect(wrapper.find('.blank-link').attributes('href')).toBe('/docs/zh-CN/cli');
		expect(wrapper.find('.download-link').attributes('href')).toBe('/docs/zh-CN/cli');
		expect(wrapper.find('.external-link').attributes('href'))
			.toBe('https://mirror.example.com/docs');
		expect(wrapper.find('.external-link').attributes('data-docs-route')).toBeUndefined();
		expect(wrapper.find('.unknown-link').attributes('href')).toBe('../unknown/README.md');
		expect(wrapper.find('.invalid-link').attributes('href')).toBe('../invalid/README.md');
		expect(link).toHaveBeenCalledWith(expect.objectContaining({
			href: '../dever/README.md?tab=api#rules',
			lang: 'zh-CN',
			source: 'packages/index/README.md',
			route
		}));

		const readmeAnchor = wrapper.find('.readme-link').element as HTMLAnchorElement;
		expect(isPlainNavigationClick(new MouseEvent('click'), readmeAnchor)).toBe(true);
		expect(isPlainNavigationClick(
			new MouseEvent('click', { metaKey: true }),
			readmeAnchor
		)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click', { ctrlKey: true }),
			readmeAnchor
		)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click', { shiftKey: true }),
			readmeAnchor
		)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click', { altKey: true }),
			readmeAnchor
		)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click', { button: 1 }),
			readmeAnchor
		)).toBe(false);
		const preventedClick = new MouseEvent('click', { cancelable: true });
		preventedClick.preventDefault();
		expect(isPlainNavigationClick(preventedClick, readmeAnchor)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click'),
			wrapper.find('.blank-link').element as HTMLAnchorElement
		)).toBe(false);
		expect(isPlainNavigationClick(
			new MouseEvent('click'),
			wrapper.find('.download-link').element as HTMLAnchorElement
		)).toBe(false);
		expect(routerPush).not.toHaveBeenCalled();

		await wrapper.find('.readme-link code').trigger('click');
		expect(routerPush).toHaveBeenCalledWith('/zh-CN/dever?tab=api#rules');

		subscription.listener?.({ content: '# Updated links' });
		await vi.waitFor(() => expect(wrapper.find('.readme-link').attributes('href'))
			.toBe('/docs/zh-CN/dever?tab=api#rules'));

		route.params = { lang: 'en-US', name: 'index' };
		route.path = '/en-US/index';
		await vi.waitFor(() => expect(wrapper.find('.readme-link').attributes('href'))
			.toBe('/docs/en-US/dever?tab=api#rules'));
	});

	it('opens external Markdown links in a new tab and undoes it when a link becomes internal', async () => {
		load.mockResolvedValue({ content: '# Links' });
		window.$docs.resolve = {
			markdown: () => 'packages/index/README.md',
			link: ({ href, lang }: { href: string; lang: string }) => {
				if (href === '../toggle/README.md') return lang === 'zh-CN' ? 'https://github.com/deot/docs' : `/${lang}/cli`;
				return undefined;
			}
		};
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		const attrs = (selector: string) => {
			const { target, rel } = wrapper.find(selector).element as HTMLAnchorElement;
			return [target, rel, wrapper.find(selector).attributes('data-docs-external')];
		};
		await vi.waitFor(() => expect(wrapper.find('.toggle-link').attributes('href')).toBe('https://github.com/deot/docs'));
		// Resolver 改写成外链、原本就是外链，都在新标签页打开并隔离 opener。
		expect(attrs('.toggle-link')).toEqual(['_blank', 'noopener noreferrer', 'target rel']);
		expect(attrs('.external-link')).toEqual(['_blank', 'noopener noreferrer', 'target rel']);
		// 作者显式写的 target / rel 保留；mailto 与站内链接不改。
		expect(attrs('.self-link')).toEqual(['_self', 'me', '']);
		expect(attrs('.mail-link')).toEqual(['', '', undefined]);
		expect(attrs('.readme-link')).toEqual(['', '', undefined]);
		expect(attrs('.blank-link')).toEqual(['_blank', '', undefined]);

		route.params = { lang: 'en-US', name: 'index' };
		route.path = '/en-US/index';
		await vi.waitFor(() => expect(wrapper.find('.toggle-link').attributes('href')).toBe('/docs/en-US/cli'));
		expect(attrs('.toggle-link')).toEqual(['', '', undefined]);
		expect(wrapper.find('.toggle-link').attributes('target')).toBeUndefined();
	});

	it('marks external Markdown links even without a link resolver', async () => {
		load.mockResolvedValue({ content: '# Links' });
		window.$docs.resolve = { markdown: () => 'packages/index/README.md' };
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.external-link').attributes('target')).toBe('_blank'));
		expect(wrapper.find('.external-link').attributes('rel')).toBe('noopener noreferrer');
		expect(wrapper.find('.readme-link').attributes('target')).toBeUndefined();
	});

	it('resolves only Markdown body links, leaving page header and footer links to the router', async () => {
		setSidebarItems([{
			label: 'Components',
			children: [
				{ label: 'Install', value: '/components/installation' },
				{ label: 'Button', value: '/components/button' }
			]
		}]);
		load.mockResolvedValue({ content: '# Links' });
		// 把站外的相对路径都映射到仓库地址的 Resolver（如 README 聚合站点）
		const link = vi.fn(({ href }: { href: string }) => `https://example.com/blob/main/${href.replace(/^[./]+/, '')}`);
		window.$docs.resolve = {
			markdown: () => 'packages/index/README.md',
			link
		};
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			global: { stubs: { RouterLink: RouterLinkHrefStub } }
		});
		await vi.waitFor(() => expect(wrapper.find('.readme-link').attributes('href'))
			.toBe('https://example.com/blob/main/dever/README.md?tab=api#rules'));
		expect(wrapper.find('.docs-page-footer__link--next').attributes('href'))
			.toBe('/docs/zh-CN/components/button');
		expect(link.mock.calls.map(([options]) => options.href))
			.not.toContain('/docs/zh-CN/components/button');
	});

	it('recovers a failed Markdown slot when its subscription receives content', async () => {
		load.mockRejectedValueOnce(new Error('Temporary failure'));
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('Temporary failure'));

		subscription.listener?.({ content: '# Recovered' });
		await wrapper.vm.$nextTick();
		expect(wrapper.find('.docs-resource-slot__error').exists()).toBe(false);
		expect(wrapper.text()).toContain('# Recovered');
	});

	it('aborts and discards an old Markdown request after route changes', async () => {
		let finishOld!: (record: { content: string }) => void;
		let oldSignal!: AbortSignal;
		load.mockImplementationOnce(async (...args: unknown[]) => {
			const options = args[1] as { signal: AbortSignal };
			oldSignal = options.signal;
			return new Promise<{ content: string }>((resolve) => {
				finishOld = resolve;
			});
		});
		load.mockResolvedValueOnce({ content: '# Current' });
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(oldSignal).toBeInstanceOf(AbortSignal));

		route.path = '/zh-CN/components/current';
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Current'));
		expect(oldSignal.aborted).toBe(true);
		finishOld({ content: '# Stale' });
		await flushPromises();
		expect(wrapper.text()).toContain('# Current');
		expect(wrapper.text()).not.toContain('# Stale');
	});

	it('keeps the previous content height while the next route is loading', async () => {
		load.mockResolvedValueOnce({ content: '# Previous' });
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Previous'));
		vi.spyOn(wrapper.element, 'getBoundingClientRect')
			.mockReturnValue({ height: 920 } as DOMRect);

		let finishNext!: (record: { content: string }) => void;
		load.mockImplementationOnce(async () => new Promise((resolve) => {
			finishNext = resolve;
		}));
		route.path = '/zh-CN/components/next';
		await vi.waitFor(() => expect(wrapper.find('.docs-resource-slot__loading').exists())
			.toBe(true));
		expect(htmlElementOf(wrapper).style.minHeight).toBe('920px');

		finishNext({ content: '# Next' });
		await vi.waitFor(() => expect(wrapper.text()).toContain('# Next'));
		await vi.waitFor(() => expect(htmlElementOf(wrapper).style.minHeight).toBe(''));
	});

	it('discards an async resolver result owned by an old route', async () => {
		let finishResolver!: (source: string) => void;
		const markdown = vi.fn()
			.mockImplementationOnce(async () => new Promise<string>((resolve) => {
				finishResolver = resolve;
			}))
			.mockResolvedValue('./current.md');
		window.$docs.resolve = { markdown };
		mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(markdown).toHaveBeenCalledOnce());

		route.path = '/zh-CN/components/current';
		await vi.waitFor(() => expect(load).toHaveBeenCalledWith(expect.objectContaining({
			source: './current.md'
		}), expect.anything()));
		finishResolver('./stale.md');
		await flushPromises();
		expect(load).toHaveBeenCalledOnce();
		expect(load).not.toHaveBeenCalledWith(expect.objectContaining({
			source: './stale.md'
		}), expect.anything());
	});

	it('keeps header and ordinary Markdown anchors on the current route', async () => {
		load.mockResolvedValueOnce({ content: '# Initial' });
		const scroller = document.createElement('div');
		scroller.className = 'vc-scroller';
		scroller.scrollTop = 5;
		vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 60 } as DOMRect);
		document.body.appendChild(scroller);
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			attachTo: scroller
		});
		await vi.waitFor(() => expect(wrapper.find('.header-anchor').exists()).toBe(true));
		vi.spyOn(wrapper.find('h2').element, 'getBoundingClientRect')
			.mockReturnValue({ top: 176 } as DOMRect);

		await wrapper.find('.header-anchor').trigger('click');
		await flushPromises();
		expect(routerPush).toHaveBeenCalledWith({
			path: '/zh-CN/components/installation',
			query: { tab: 'api' },
			hash: '#基本'
		});
		expect(scroller.scrollTop).toBe(121);
		expect(load).toHaveBeenCalledOnce();

		scroller.scrollTop = 0;
		vi.spyOn(wrapper.find('h3').element, 'getBoundingClientRect')
			.mockReturnValue({ top: 220 } as DOMRect);
		await wrapper.find('.document-anchor span').trigger('click');
		await flushPromises();
		expect(routerPush).toHaveBeenLastCalledWith({
			path: '/zh-CN/components/installation',
			query: { tab: 'api' },
			hash: '#details'
		});
		expect(scroller.scrollTop).toBe(160);
		expect(load).toHaveBeenCalledOnce();
		wrapper.unmount();
		scroller.remove();
	});

	it('positions direct and history-driven hashes after Markdown is available', async () => {
		load.mockResolvedValueOnce({ content: '# Initial' });
		route.hash = '#%E5%9F%BA%E6%9C%AC';
		const scroller = document.createElement('div');
		scroller.className = 'vc-scroller';
		document.body.appendChild(scroller);
		const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
			.mockImplementation(function (this: HTMLElement) {
				if (this === scroller) return { top: 40 } as DOMRect;
				if (this.id === '基本') return { top: 150 } as DOMRect;
				if (this.id === 'details') return { top: 260 } as DOMRect;
				return { top: 0 } as DOMRect;
			});
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			attachTo: scroller
		});

		await vi.waitFor(() => expect(scroller.scrollTop).toBe(110));
		route.hash = '#details';
		await vi.waitFor(() => expect(scroller.scrollTop).toBe(330));
		expect(load).toHaveBeenCalledOnce();
		expect(routerPush).not.toHaveBeenCalled();

		wrapper.unmount();
		rect.mockRestore();
		scroller.remove();
	});

	it('reveals a hash target hidden by the platform filter until the next page', async () => {
		load.mockResolvedValue({ content: '# Platform' });
		await Platform.set('desktop');
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			global: { stubs: { RouterLink: RouterLinkStub } }
		});
		await vi.waitFor(() => expect(wrapper.find('.docs-platform').exists()).toBe(true));
		const details = wrapper.find<HTMLElement>('#details').element;
		const scroll = vi.fn(() => expect(details.hidden).toBe(false));
		details.scrollIntoView = scroll;
		expect(details.hidden).toBe(true);

		route.hash = '#details';
		await flushPromises();
		expect(scroll).toHaveBeenCalled();
		expect(Platform.current.value).toBe('all');

		route.hash = '';
		route.path = '/zh-CN/components/button';
		await flushPromises();
		expect(Platform.current.value).toBe('desktop');
		await Platform.set('all');
	});

	it('resolves raw and percent-encoded hashes against Unicode heading ids', async () => {
		load.mockResolvedValueOnce({ content: '# Initial' });
		const scroller = document.createElement('div');
		scroller.className = 'vc-scroller';
		document.body.appendChild(scroller);
		const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
			.mockImplementation(function (this: HTMLElement) {
				if (this === scroller) return { top: 0 } as DOMRect;
				if (this.id === '基本') return { top: 90 } as DOMRect;
				return { top: 0 } as DOMRect;
			});
		route.hash = '#基本';
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			attachTo: scroller
		});
		await vi.waitFor(() => expect(scroller.scrollTop).toBe(90));
		scroller.scrollTop = 0;
		route.hash = '#%E5%9F%BA%E6%9C%AC';
		await vi.waitFor(() => expect(scroller.scrollTop).toBe(90));

		wrapper.unmount();
		rect.mockRestore();
		scroller.remove();
	});

	it('re-aligns the hash target while content above grows until the user scrolls', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const observers: Array<{ callback: () => void; disconnected: boolean; targets: Element[] }> = [];
		vi.stubGlobal('ResizeObserver', class {
			entry: { callback: () => void; disconnected: boolean; targets: Element[] };
			constructor(callback: () => void) {
				this.entry = { callback, disconnected: false, targets: [] };
				observers.push(this.entry);
			}

			observe(target: Element) {
				this.entry.targets.push(target);
			}

			disconnect() {
				this.entry.disconnected = true;
			}
		});
		// 只关注观察 Markdown 根节点的实例，忽略大纲等组件自身的 ResizeObserver。
		const active = () => observers.filter(item => !item.disconnected
			&& item.targets.some(target => target.classList.contains('markdown')));
		const notify = () => active().forEach(item => item.callback());
		load.mockResolvedValueOnce({ content: '# Initial' });
		route.hash = '#details';
		const scroller = document.createElement('div');
		scroller.className = 'vc-scroller';
		document.body.appendChild(scroller);
		let top = 200;
		const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
			.mockImplementation(function (this: HTMLElement) {
				if (this === scroller) return { top: 0 } as DOMRect;
				if (this.id === 'details') return { top } as DOMRect;
				return { top: 0 } as DOMRect;
			});
		const wrapper = mount(ResourceSlot, {
			props: { name: 'content' },
			attachTo: scroller
		});
		await vi.waitFor(() => expect(scroller.scrollTop).toBe(200));
		// 重复定位只保留最新一次观察。
		expect(active()).toHaveLength(1);
		expect(active()[0]!.targets).toEqual([wrapper.find('.markdown').element]);

		// 上方图片加载后标题下移 300px，观察器触发时重新对齐。
		top = 300;
		notify();
		expect(scroller.scrollTop).toBe(500);

		// 用户开始滚动后不再抢夺位置。
		window.dispatchEvent(new Event('wheel'));
		expect(active()).toHaveLength(0);
		notify();
		expect(scroller.scrollTop).toBe(500);

		// 未交互时 3 秒后自动停止。
		route.hash = '';
		await flushPromises();
		route.hash = '#details';
		await vi.waitFor(() => expect(active()).toHaveLength(1));
		vi.advanceTimersByTime(3000);
		expect(active()).toHaveLength(0);

		wrapper.unmount();
		rect.mockRestore();
		scroller.remove();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('switches URL rendering between page JSON and SFC while preserving source query and hash', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		const page = {
			schemaVersion: 2,
			meta: { id: 'direct-page' },
			layout: { mode: 'sortable', maxWidth: 1180, minHeight: 600, background: '#fff' },
			blocks: [{
				id: 'title',
				module: { type: 'title', version: 1, props: { text: 'Direct page' } },
				appearance: { marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }
			}]
		};
		load.mockResolvedValue({ content: JSON.stringify(page) });
		route.query = { url: 'https://example.com/page.json?version=2#title' };
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.text()).toContain('Direct page'));
		expect(load).toHaveBeenLastCalledWith(
			expect.objectContaining({ type: 'page' }),
			expect.objectContaining({ url: route.query.url })
		);
		route.query = { url: './pages/home.page.json?version=3' };
		await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
		expect(load).toHaveBeenLastCalledWith(
			expect.objectContaining({ type: 'page' }),
			expect.objectContaining({ url: '/site/zh-CN/pages/home.page.json?version=3' })
		);
		route.query = { url: 'https://example.com/demo.vue?version=2&name=a#preview' };
		await vi.waitFor(() => expect(wrapper.find('.remote-sfc').text()).toContain(String(route.query.url)));
		expect(wrapper.findComponent(Renderer).exists()).toBe(false);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it.each<LocationQuery>([
		{},
		{ url: '' },
		{ url: ['https://example.com/a.vue', 'https://example.com/b.vue'] },
		{ url: 'https://example.com/sidebar.json' },
		{ url: 'https://example.com/readme.md?file=demo.vue' },
		{ url: 'data:text/plain,demo.vue' }
	])('shows an error without fetching unsupported URL input %j', async (query) => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		route.query = query;
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.docs-resource-slot__error').exists()).toBe(true));
		expect(load).not.toHaveBeenCalled();
		expect(wrapper.find('.remote-sfc').exists()).toBe(false);
	});

	it('updates styles without remounting the SFC and cleans up on navigation', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		route.query = { url: 'https://example.com/demo.vue', styles: '/theme.css,/custom.css' };
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.remote-sfc').exists()).toBe(true));
		const preview = wrapper.find('.remote-sfc').element;
		expect(document.querySelectorAll('link[data-playground-style]')).toHaveLength(2);
		route.query = { ...route.query, styles: '/other.css' };
		await flushPromises();
		expect(wrapper.find('.remote-sfc').element).toBe(preview);
		expect(document.querySelector('link[href$="/theme.css"]')).toBeNull();
		const link = document.querySelector('link[href$="/other.css"]')!;
		link.dispatchEvent(new Event('error'));
		await flushPromises();
		expect(wrapper.find('[role="alert"]').text()).toContain('/other.css');
		expect(wrapper.find('.remote-sfc').element).toBe(preview);
		route.meta = { docsRoute: { content: null } };
		route.path = '/zh-CN/guide';
		await flushPromises();
		expect(document.querySelectorAll('link[data-playground-style]')).toHaveLength(0);
	});

	it('adds and removes URL styles while keeping the page JSON renderer mounted', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		route.query = { url: 'https://example.com/page.json', styles: '/page.css' };
		load.mockResolvedValue({ content: JSON.stringify({
			schemaVersion: 2,
			meta: { id: 'styles-page' },
			layout: { mode: 'sortable', maxWidth: 1180, minHeight: 600, background: '#fff' },
			blocks: []
		}) });
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.findComponent(Renderer).exists()).toBe(true));
		const preview = wrapper.findComponent(Renderer).vm.$;
		route.query = { url: route.query.url };
		await flushPromises();
		expect(load).toHaveBeenCalledOnce();
		expect(wrapper.findComponent(Renderer).vm.$).toBe(preview);
		expect(document.querySelector('link[href$="/page.css"]')).toBeNull();
	});

	it('releases styles when the URL preview unmounts', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		route.query = { url: 'https://example.com/demo.vue', styles: '/preview.css' };
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.remote-sfc').exists()).toBe(true));
		expect(document.querySelector('link[href$="/preview.css"]')).not.toBeNull();
		wrapper.unmount();
		expect(document.querySelector('link[href$="/preview.css"]')).toBeNull();
	});

	it('decodes raw and updates CSS without remounting content, then reports invalid raw', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		const config = { url: 'https://example.com/demo.vue?name=中文', styles: ['/raw.css?fonts=a,b'], modules: {} };
		route.query = { raw: encode(JSON.stringify(config)), url: 'https://example.com/ignored.vue' };
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.remote-sfc').exists()).toBe(true));
		expect(wrapper.find('.remote-sfc').text()).toContain(config.url);
		const preview = wrapper.find('.remote-sfc').element;
		expect(document.querySelector('link[href$="/raw.css?fonts=a,b"]')).not.toBeNull();
		route.query = { raw: encode(JSON.stringify({ ...config, styles: ['/next.css'] })) };
		await flushPromises();
		expect(wrapper.find('.remote-sfc').element).toBe(preview);
		expect(document.querySelector('link[href$="/raw.css?fonts=a,b"]')).toBeNull();
		expect(document.querySelector('link[href$="/next.css"]')).not.toBeNull();
		route.query = { raw: 'invalid' };
		await vi.waitFor(() => expect(wrapper.find('.docs-resource-slot__error').text()).toMatch(/预览配置无效|Invalid preview configuration/));
		expect(wrapper.find('.remote-sfc').exists()).toBe(false);
		expect(document.querySelectorAll('link[data-playground-style]')).toHaveLength(0);
		expect(load).not.toHaveBeenCalled();
		const raw = encode(JSON.stringify(config));
		const binary = atob(raw);
		route.query = { raw: btoa(binary.slice(0, -1) + String.fromCharCode(binary.charCodeAt(binary.length - 1) ^ 0xff)) };
		await vi.waitFor(() => expect(wrapper.find('.docs-resource-slot__error').text()).toMatch(/预览配置无效|Invalid preview configuration/));
		expect(wrapper.find('.remote-sfc').exists()).toBe(false);
	});

	it('shows document validation and request errors in the URL preview', async () => {
		route.path = '/__docs/preview';
		route.meta = { docsPreview: true, docsRoute: { layout: 'none', content: null } };
		route.query = { url: 'https://example.com/page.json' };
		load.mockResolvedValueOnce({ content: '{}' });
		const wrapper = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(wrapper.find('.docs-resource-slot__error').exists()).toBe(true));
		expect(wrapper.findComponent(Renderer).exists()).toBe(false);
		load.mockRejectedValueOnce(new Error('Resource HTTP 404'));
		route.query = { url: 'https://example.com/missing.page.json' };
		await vi.waitFor(() => expect(wrapper.text()).toContain('Resource HTTP 404'));
	});

	it('renders inline and Gateway page documents while retaining valid hot content', async () => {
		const page = {
			schemaVersion: 2 as const,
			meta: { id: 'page' },
			layout: { mode: 'sortable' as const, maxWidth: 1180, minHeight: 600, background: '#fff' },
			blocks: [{
				id: 'title',
				module: { type: 'title', version: 1, props: { text: 'Page title' } },
				appearance: { marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }
			}]
		};
		docsRouteOf().content = page;
		const inline = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(inline.text()).toContain('Page title'));
		expect(inline.findComponent(Renderer).props('context')).toMatchObject({ theme: 'dark' });
		expect(load).not.toHaveBeenCalled();
		inline.unmount();

		docsRouteOf().content = './home.page.json';
		load.mockResolvedValueOnce({ content: JSON.stringify(page) });
		const resource = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(resource.text()).toContain('Page title'));
		expect(resource.attributes('data-resource-type')).toBe('page');
		subscription.listener?.({ content: '{invalid' });
		await flushPromises();
		expect(resource.text()).toContain('Page title');
		expect(resource.find('.docs-resource-slot__error').exists()).toBe(true);
	});

	it('renders remote SFC and classifies module and style slots', async () => {
		docsRouteOf().content = './demo.vue';
		const remote = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(remote.find('.remote-sfc').exists()).toBe(true));
		expect(remote.text()).toContain('./demo.vue:zh-CN');
		expect(load).not.toHaveBeenCalled();

		docsRouteOf().extra = './theme.css?raw';
		const style = mount(ResourceSlot, { props: { name: 'extra' } });
		await flushPromises();
		expect(style.attributes('data-resource-type')).toBe('style');

		docsRouteOf().extra = './runtime.ts';
		const module = mount(ResourceSlot, { props: { name: 'extra' } });
		await flushPromises();
		expect(module.attributes('data-resource-type')).toBe('module');
	});

	it('handles missing, null and invalid sidebar configurations', async () => {
		delete route.meta.docsRoute;
		const missing = mount(ResourceSlot, { props: { name: 'content' } });
		await flushPromises();
		expect(missing.text()).toBe('');

		route.meta.docsRoute = { content: null };
		const empty = mount(ResourceSlot, { props: { name: 'content' } });
		await flushPromises();
		expect(empty.text()).toBe('');

		route.meta.docsRoute = { sidebar: './sidebar.json' };
		load.mockResolvedValueOnce({ content: '{invalid' });
		const invalid = mount(ResourceSlot, { props: { name: 'sidebar' } });
		await flushPromises();
		expect(invalid.find('.docs-sidebar').exists()).toBe(false);
		expect(invalid.find('.docs-resource-slot__error').exists()).toBe(true);

		load.mockResolvedValueOnce({ content: '{"label":"not-an-array"}' });
		const object = mount(ResourceSlot, { props: { name: 'sidebar' } });
		await flushPromises();
		expect(object.find('.docs-sidebar').exists()).toBe(false);
		expect(object.text()).toContain('Invalid sidebar resource');
	});

	it('renders request failures and ignores aborted work on unmount', async () => {
		window.$docs.resolve = {
			markdown: vi.fn(async () => {
				throw new Error('Resolver failed');
			})
		};
		const resolverFailed = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(resolverFailed.text()).toContain('Resolver failed'));
		delete window.$docs.resolve;

		load.mockRejectedValueOnce(new Error('Markdown failed'));
		const failed = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(failed.text()).toContain('Markdown failed'));

		load.mockRejectedValueOnce(new Error('plain failure'));
		const plain = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(plain.text()).toContain('plain failure'));

		load.mockRejectedValueOnce(new Error('404 Not Found'));
		const missing = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(missing.text()).toContain('404 Not Found'));

		load.mockRejectedValueOnce({ unexpected: true });
		const unknown = mount(ResourceSlot, { props: { name: 'content' } });
		await vi.waitFor(() => expect(unknown.text()).toContain('Resource request failed'));

		let reject!: (reason: unknown) => void;
		load.mockReturnValueOnce(new Promise((_resolve, rejectPromise) => {
			reject = rejectPromise;
		}));
		const pending = mount(ResourceSlot, { props: { name: 'content' } });
		await flushPromises();
		pending.unmount();
		reject(new Error('aborted'));
		await flushPromises();
	});
});
