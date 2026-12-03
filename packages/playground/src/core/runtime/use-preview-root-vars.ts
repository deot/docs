import { watch } from 'vue';
import type { Ref } from 'vue';
import type { SandboxExposed } from './auto-height';
import { applyPreviewRootVars } from './preview-variables';
import type { PreviewRootVars } from './preview-variables';
import { useSandboxIframe } from './sandbox-iframe';
import type { SandboxIframeState } from './sandbox-iframe';

/**
 * 把预览变量写到 iframe 的 documentElement。local 预览由挂载根的 style 绑定负责，这里不启用。
 * @param sandboxRef 当前预览实例。
 * @param vars 要写入的变量。
 * @param enabled iframe 预览为 true。
 */
export const usePreviewRootVars = (
	sandboxRef: Ref<SandboxExposed | null>,
	vars: Ref<PreviewRootVars>,
	enabled: Ref<boolean>
) => {
	const apply = ({ iframe }: SandboxIframeState) => {
		if (!enabled.value || !iframe) return;
		try {
			const root = iframe.contentDocument?.documentElement;
			if (root) applyPreviewRootVars(root, vars.value);
		} catch {
			// 跨域 iframe 无法写入预览根变量。
		}
	};
	const sandbox = useSandboxIframe(sandboxRef, apply, () => enabled.value);
	watch(vars, () => apply(sandbox), { deep: true });
};
