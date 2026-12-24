import { computed, ref } from 'vue';
import type { MarkdownPlatform } from '@deot/docs-markdown';
import { getDocsNamespace } from '../../utils/resolver';
import type { DocsConfig } from '../../types';

export const PLATFORMS = ['all', 'desktop', 'mobile'] as const satisfies readonly MarkdownPlatform[];

export type DocsPlatform = MarkdownPlatform;

export const DEFAULT_PLATFORM: DocsPlatform = 'all';

const SETTING_KEY = 'platform';

interface SettingsAccess {
	get<T>(namespace: string, key: string): Promise<T | null>;
	set<T>(namespace: string, key: string, value: T): Promise<void>;
}

export const isDocsPlatform = (value: unknown): value is DocsPlatform => (
	(PLATFORMS as readonly unknown[]).includes(value)
);

/**
 * 管理正文优先展示哪一端的示例，并按站点 namespace 持久化到设置库。
 */
export class PlatformSettingsManager {
	private preferred = ref<DocsPlatform>(DEFAULT_PLATFORM);
	private revealed = ref(false);
	private namespace = '';
	private session = 0;
	private preferenceVersion = 0;
	private active = false;

	/** 当前生效的端；临时显示全部期间为 `all`。 */
	readonly current = computed<DocsPlatform>(() => (this.revealed.value ? 'all' : this.preferred.value));

	constructor(private settings: SettingsAccess) {}

	start(config: DocsConfig) {
		const session = ++this.session;
		const preferenceVersion = ++this.preferenceVersion;
		this.active = true;
		this.namespace = getDocsNamespace(config);
		this.preferred.value = DEFAULT_PLATFORM;
		this.revealed.value = false;
		void this.restore(session, preferenceVersion, this.namespace);
		return () => this.stop(session);
	}

	private stop(session: number) {
		if (session !== this.session) return;
		this.session++;
		this.active = false;
	}

	private async restore(session: number, preferenceVersion: number, namespace: string) {
		let stored: unknown;
		try {
			stored = await this.settings.get(namespace, SETTING_KEY);
		} catch {
			// IndexedDB 不可用时保留默认的全部。
		}
		if (
			isDocsPlatform(stored)
			&& session === this.session
			&& preferenceVersion === this.preferenceVersion
		) {
			this.preferred.value = stored;
		}
	}

	/**
	 * 临时显示全部，不改变用户保存的选择；用于锚点落在被隐藏的小节时。
	 */
	reveal() {
		this.revealed.value = true;
	}

	/**
	 * 结束临时显示，恢复用户的选择。
	 */
	conceal() {
		this.revealed.value = false;
	}

	async set(next: DocsPlatform) {
		if (!isDocsPlatform(next)) return;
		this.conceal();
		if (next === this.preferred.value) return;
		// 用户操作必须让尚未完成的 IndexedDB 恢复失效，避免旧设置覆盖刚完成的选择。
		this.preferenceVersion++;
		this.preferred.value = next;
		if (!this.active) return;
		try {
			await this.settings.set(this.namespace, SETTING_KEY, next);
		} catch {
			// 持久化失败不影响当前会话的切换。
		}
	}
}
