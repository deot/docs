// @vitest-environment jsdom

import { createApp, defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import type { SandboxExposed } from '../src/core/runtime/auto-height';
import { useSandboxAutoHeight } from '../src/core/runtime/auto-height';
import { useSandboxTheme } from '../src/core/runtime/theme';
import { usePreviewRootVars } from '../src/core/runtime/use-preview-root-vars';
import { useSandboxIframe } from '../src/core/runtime/sandbox-iframe';

describe('sandbox iframe tracker', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('shares one container observer between auto-height, theme and root vars', async () => {
		const observed: Node[] = [];
		const Native = MutationObserver;
		vi.stubGlobal('MutationObserver', class extends Native {
			observe(target: Node, options?: MutationObserverInit) {
				observed.push(target);
				super.observe(target, options);
			}
		});
		const container = document.createElement('div');
		document.body.appendChild(container);
		const sandboxRef = shallowRef<SandboxExposed | null>(null);
		const app = createApp(defineComponent({
			setup() {
				useSandboxAutoHeight(sandboxRef);
				useSandboxTheme(sandboxRef);
				usePreviewRootVars(sandboxRef, ref({ set: {}, remove: [] }), ref(true));
				return () => h('div');
			}
		}));
		app.mount(document.createElement('div'));
		sandboxRef.value = { container };
		await nextTick();
		expect(observed.filter(node => node === container)).toHaveLength(1);
		app.unmount();
		container.remove();
	});

	it('reports iframe changes and loads, skips disabled listeners and stops after the last one', async () => {
		const container = document.createElement('div');
		const sandboxRef = shallowRef<SandboxExposed | null>({ container });
		const enabled = ref(false);
		const calls: string[] = [];
		const disabledCalls: string[] = [];
		const app = createApp(defineComponent({
			setup() {
				useSandboxIframe(sandboxRef, (state, reason) => calls.push(`${reason}:${state.iframe ? 'iframe' : 'none'}`));
				useSandboxIframe(sandboxRef, (_, reason) => disabledCalls.push(reason), () => enabled.value);
				return () => h('div');
			}
		}));
		app.mount(document.createElement('div'));
		await nextTick();
		const iframe = document.createElement('iframe');
		container.appendChild(iframe);
		await Promise.resolve();
		iframe.dispatchEvent(new Event('load'));
		expect(calls).toEqual(['container:none', 'iframe:iframe', 'load:iframe']);
		expect(disabledCalls).toEqual([]);
		enabled.value = true;
		await nextTick();
		expect(disabledCalls).toEqual(['container']);
		app.unmount();
		iframe.dispatchEvent(new Event('load'));
		expect(calls).toHaveLength(3);
	});
});
