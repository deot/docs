// @vitest-environment jsdom

import { collectMarkdownHeadings } from '../src/headings';
import { Markdown } from '../src/markdown';
import { applyMarkdownPlatform } from '../src/platform';
import { resolvePlaygroundProps } from '../src/playground-props';
import type { MarkdownPlatform } from '../src/types';

vi.mock('@deot/docs-playground', () => import('../../playground/src/utils'));

const demo = (config = '') => [
	':::playground',
	config ? `<!--\n<config lang="json5">\n${config}\n</config>\n-->` : '',
	'```vue\n<template><i /></template>\n```',
	':::'
].filter(Boolean).join('\n');
const MOBILE = '{ mobile: true }';

const render = (...parts: string[]) => {
	const el = document.createElement('div');
	el.innerHTML = Markdown.render(parts.join('\n\n'));
	return el;
};
const headings = (el: HTMLElement) => collectMarkdownHeadings(el).map(item => item.text);
const show = (el: HTMLElement, platform: MarkdownPlatform) => {
	applyMarkdownPlatform(el, platform);
	return headings(el);
};

describe('markdown platform', () => {
	it('hides sections of the other platform and keeps shared ones', () => {
		const el = render(
			'## 按钮', '简介', '### 何时使用', '说明', '### 基础用法', '桌面说明', demo(),
			'## 移动端', '移动说明', demo(MOBILE), '### 尺寸', '无示例的移动说明', '## API', '表格'
		);
		expect(applyMarkdownPlatform(el, 'all')).toEqual(['desktop', 'mobile']);
		expect(el.querySelector('[hidden]')).toBeNull();
		expect(show(el, 'mobile')).toEqual(['按钮', '何时使用', '移动端', '尺寸', 'API']);
		expect(show(el, 'desktop')).toEqual(['按钮', '何时使用', '基础用法', 'API']);
		expect(show(el, 'all')).toHaveLength(6);
		expect(el.querySelector('[hidden], [data-docs-platform]')).toBeNull();
	});

	it('splits mixed sections by demo and keeps their prose', () => {
		const el = render('# 标题', '## 混排', '共用说明', demo(), demo(MOBILE));
		expect(show(el, 'mobile')).toEqual(['混排']);
		const [desktop, mobile] = el.querySelectorAll<HTMLElement>('[data-playground]');
		expect([desktop.hidden, mobile.hidden]).toEqual([true, false]);
		expect(el.querySelector('p')!.hidden).toBe(false);
	});

	it('does not filter pages with demos of a single platform', () => {
		const el = render('## 弹层', '### 用法', demo(MOBILE));
		expect(applyMarkdownPlatform(el, 'desktop')).toEqual(['mobile']);
		expect(el.querySelector('[hidden]')).toBeNull();
		expect(applyMarkdownPlatform(render('## 空'), 'mobile')).toEqual([]);
	});

	it('honours the block platform and site defaults', () => {
		const el = render('## 提示', '### 共用', demo('{ mobile: true, platform: "all" }'), '### 桌面', demo());
		expect(show(el, 'desktop')).toEqual(['提示', '共用', '桌面']);
		expect(show(el, 'mobile')).toEqual(['提示', '共用']);
		expect(applyMarkdownPlatform(render(demo()), 'all', { mobile: true })).toEqual(['mobile']);
		expect(resolvePlaygroundProps({}, { mobile: true, platform: 'all' })).toEqual({ mobile: true });
		expect(render(demo('{ platform: "tv" }')).textContent).toContain('platform 必须是');
	});

	it('hides warnings with their demo and preserves author hidden nodes', () => {
		const el = render('## 标题', demo(), demo(MOBILE), '<p id="own" hidden>x</p>');
		const warning = document.createElement('div');
		warning.className = 'docs-playground-warning';
		el.querySelector('[data-playground]')!.before(warning);
		applyMarkdownPlatform(el, 'mobile');
		expect(warning.hidden).toBe(true);
		applyMarkdownPlatform(el, 'all');
		expect(warning.hidden).toBe(false);
		expect(el.querySelector<HTMLElement>('#own')!.hidden).toBe(true);
	});
});
