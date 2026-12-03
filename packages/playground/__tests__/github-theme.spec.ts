import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../src/core/code-preview/github.css'), 'utf8')
	.replace(/\/\*[\s\S]*?\*\//g, '');

const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, selector, body]) => ({
	selector: selector.trim(),
	declarations: body
		.split(';')
		.map(item => item.trim())
		.filter(Boolean)
		.map((item) => {
			const index = item.indexOf(':');
			return { property: item.slice(0, index).trim(), value: item.slice(index + 1).trim() };
		})
}));

describe('code preview github theme', () => {
	it('declares every hljs colour with light-dark() so dark mode never falls back to the light palette', () => {
		const colours = rules
			.filter(rule => rule.selector.includes('.hljs'))
			.flatMap(rule => rule.declarations
				.filter(({ property }) => ['color', 'background', 'background-color'].includes(property))
				.map(declaration => ({ selector: rule.selector, ...declaration })));

		// 至少覆盖 highlight.js github 主题中 strong/section 等此前缺少深色值的类。
		const selectors = colours.map(item => item.selector).join('\n');
		['.hljs-strong', '.hljs-section', '.hljs-bullet', '.hljs-emphasis', '.hljs-subst', '.hljs-addition', '.hljs-deletion']
			.forEach(name => expect(selectors).toContain(name));

		const missing = colours.filter(item => !item.value.startsWith('light-dark('));
		expect(missing).toEqual([]);
	});

	it('keeps no per-theme colour overrides for hljs classes', () => {
		expect(css).not.toContain('[data-doc-theme');
		const themed = rules.filter(rule => /\[data-vc-theme/.test(rule.selector));
		themed.forEach((rule) => {
			expect(rule.declarations.map(item => item.property)).toEqual(['color-scheme']);
		});
	});
});
