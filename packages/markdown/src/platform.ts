import { isPlaygroundMobileConfig, resolvePlaygroundProps } from './playground-props';
import type {
	MarkdownPlaygroundConfig,
	MarkdownPlaygroundDefaults,
	MarkdownPlaygroundPlatform,
	MarkdownPlatform
} from './types';

const PLATFORMS = ['desktop', 'mobile'] as const satisfies readonly MarkdownPlaygroundPlatform[];
const HIDDEN_ATTR = 'data-docs-platform';
const PLAYGROUND_SELECTOR = '[data-playground][data-props]';

interface Section {
	level: number;
	/** 标题与子标题之前的正文。 */
	blocks: HTMLElement[];
	children: Section[];
}

type PlatformSet = Set<MarkdownPlaygroundPlatform>;

const parseConfig = (element: HTMLElement): MarkdownPlaygroundConfig => {
	try {
		return JSON.parse(element.dataset.props || '{}') as MarkdownPlaygroundConfig;
	} catch {
		return {};
	}
};

/**
 * 读取一个顶层节点内的示例属于哪些端；`platform: 'all'` 同时属于两端。
 * @param block 正文顶层节点。
 * @param defaults 站点级 Playground 默认值。
 * @returns 端的集合，没有示例时为空。
 */
const getBlockPlatforms = (block: HTMLElement, defaults?: MarkdownPlaygroundDefaults): PlatformSet => {
	const result: PlatformSet = new Set();
	const playgrounds = block.matches(PLAYGROUND_SELECTOR)
		? [block]
		: [...block.querySelectorAll<HTMLElement>(PLAYGROUND_SELECTOR)];
	for (const element of playgrounds) {
		const config = parseConfig(element);
		if (config?.platform === 'all') PLATFORMS.forEach(item => result.add(item));
		else if (config?.platform) result.add(config.platform);
		else result.add(isPlaygroundMobileConfig(resolvePlaygroundProps(defaults, config).mobile) ? 'mobile' : 'desktop');
	}
	return result;
};

const buildSections = (el: HTMLElement) => {
	const root: Section = { level: 0, blocks: [], children: [] };
	const stack = [root];
	let title: Section | undefined;
	for (const block of [...el.children] as HTMLElement[]) {
		const level = Number(/^H([1-6])$/u.exec(block.tagName)?.[1] || 0);
		if (level) {
			while (stack[stack.length - 1].level >= level) stack.pop();
			const section: Section = { level, blocks: [], children: [] };
			stack[stack.length - 1].children.push(section);
			stack.push(section);
			title ||= section;
		}
		stack[stack.length - 1].blocks.push(block);
	}
	return { root, title };
};

/**
 * 按端过滤正文：只含另一端示例的小节连同标题、说明一起隐藏，没有示例的小节始终保留。
 * 正文第一个标题视为页面标题，不会整节隐藏；全文只有一端示例时不过滤。
 * 每次都从 DOM 重新归类，可以重复调用，不影响已经挂载的示例。
 * @param el Markdown 根节点。
 * @param platform 要显示的端。
 * @param defaults 站点级 Playground 默认值。
 * @returns 正文中存在的端。
 */
export const applyMarkdownPlatform = (
	el: HTMLElement,
	platform: MarkdownPlatform,
	defaults?: MarkdownPlaygroundDefaults
): MarkdownPlaygroundPlatform[] => {
	const { root, title } = buildSections(el);
	const blockPlatforms = new Map<HTMLElement, PlatformSet>();
	const sectionPlatforms = new Map<Section, PlatformSet>();
	const collect = (section: Section): PlatformSet => {
		const result: PlatformSet = new Set();
		for (const block of section.blocks) {
			const platforms = getBlockPlatforms(block, defaults);
			blockPlatforms.set(block, platforms);
			platforms.forEach(item => result.add(item));
		}
		for (const child of section.children) collect(child).forEach(item => result.add(item));
		sectionPlatforms.set(section, result);
		return result;
	};
	const available = collect(root);
	const filtering = platform !== 'all' && available.size > 1;
	const isOther = (platforms?: PlatformSet) => (
		filtering && platforms?.size === 1 && !platforms.has(platform)
	);

	const toggle = (block: HTMLElement, hidden: boolean) => {
		if (hidden) {
			if (block.hidden) return;
			block.hidden = true;
			block.setAttribute(HIDDEN_ATTR, 'hidden');
		} else if (block.hasAttribute(HIDDEN_ATTR)) {
			// 只还原本函数隐藏的节点，保留作者自己写的 hidden。
			block.hidden = false;
			block.removeAttribute(HIDDEN_ATTR);
		}
	};
	const apply = (section: Section, inherited: boolean) => {
		const hidden = inherited || (section !== root && section !== title && isOther(sectionPlatforms.get(section)));
		section.blocks.forEach((block, index) => {
			// 示例的配置警告插在示例前面，跟随示例显隐。
			const owner = block.classList.contains('docs-playground-warning') ? section.blocks[index + 1] : block;
			toggle(block, hidden || !!isOther(owner && blockPlatforms.get(owner)));
		});
		section.children.forEach(child => apply(child, hidden));
	};
	apply(root, false);
	return PLATFORMS.filter(item => available.has(item));
};
