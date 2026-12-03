import { onBeforeUnmount } from 'vue';
import type { Ref } from 'vue';
import type { SandboxExposed } from './auto-height';
import { useSandboxIframe } from './sandbox-iframe';
import type { SandboxIframeState } from './sandbox-iframe';

type SandboxTheme = 'light' | 'dark';

const resolveElementTheme = (element: Element | null): SandboxTheme | null => {
	const vcTheme = element?.getAttribute('data-vc-theme');
	if (vcTheme === 'light' || vcTheme === 'dark') return vcTheme;
	const docsTheme = element?.getAttribute('data-doc-theme');
	return docsTheme === 'light' || docsTheme === 'dark' ? docsTheme : null;
};

const resolveHostTheme = (container: HTMLElement | null): SandboxTheme | null => {
	let current: Element | null = container;
	while (current) {
		const theme = resolveElementTheme(current);
		if (theme) return theme;
		current = current.parentElement;
	}
	return typeof document === 'undefined'
		? null
		: resolveElementTheme(document.body) || resolveElementTheme(document.documentElement);
};

export const syncSandboxTheme = (
	iframe: HTMLIFrameElement | null,
	theme: SandboxTheme | null
) => {
	if (!iframe) return;
	try {
		const iframeDocument = iframe.contentDocument;
		if (!iframeDocument?.body) return;
		if (!theme) {
			iframeDocument.body.removeAttribute('data-doc-theme');
			iframeDocument.body.removeAttribute('data-vc-theme');
			iframeDocument.documentElement.removeAttribute('data-doc-theme');
			iframeDocument.documentElement.removeAttribute('data-vc-theme');
			iframeDocument.documentElement.style.removeProperty('color-scheme');
			return;
		}
		iframeDocument.body.setAttribute('data-doc-theme', theme);
		iframeDocument.body.setAttribute('data-vc-theme', theme);
		iframeDocument.documentElement.setAttribute('data-doc-theme', theme);
		iframeDocument.documentElement.setAttribute('data-vc-theme', theme);
		iframeDocument.documentElement.style.colorScheme = theme;
	} catch {
		// 跨域 iframe 无法访问文档时保留预览自身的主题行为。
	}
};

export const useSandboxTheme = (sandboxRef: Ref<SandboxExposed | null>) => {
	const syncTheme = ({ iframe, container }: SandboxIframeState) => {
		syncSandboxTheme(iframe, resolveHostTheme(container));
	};
	const sandbox = useSandboxIframe(sandboxRef, syncTheme);
	if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
	const themeObserver = new MutationObserver(() => syncTheme(sandbox));
	// 主题可以声明在 Playground 的任意祖先节点，观察根子树才能在覆盖被移除时
	// 重新回退到 body 或 html 的主题，而不会让 iframe 留在旧状态。
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-doc-theme', 'data-vc-theme'],
		subtree: true
	});
	onBeforeUnmount(() => themeObserver.disconnect());
};
