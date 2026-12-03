// @vitest-environment jsdom

import {
	buildOutlineTree,
	capOutlineMaxHeight,
	findActiveOutlineId,
	getHashIdCandidates,
	matchOutlineHeadingId,
	OUTLINE_CHROME,
	resolveOutlineScrollerHeight
} from '../src/utils/outline';

const heading = (html: string) => {
	const root = document.createElement('div');
	root.innerHTML = html;
	return root.firstElementChild as HTMLElement;
};

describe('page outline helpers', () => {
	it('builds a nested outline tree by heading level', () => {
		expect(buildOutlineTree([
			{ id: 'a', level: 2, text: 'A' },
			{ id: 'b', level: 3, text: 'B' },
			{ id: 'c', level: 3, text: 'C' },
			{ id: 'd', level: 2, text: 'D' }
		])).toEqual([
			{
				id: 'a',
				level: 2,
				text: 'A',
				children: [
					{ id: 'b', level: 3, text: 'B', children: [] },
					{ id: 'c', level: 3, text: 'C', children: [] }
				]
			},
			{ id: 'd', level: 2, text: 'D', children: [] }
		]);
	});

	it('matches encoded hashes to heading ids', () => {
		expect(matchOutlineHeadingId('#%E5%9F%BA%E6%9C%AC', ['%E5%9F%BA%E6%9C%AC']))
			.toBe('%E5%9F%BA%E6%9C%AC');
		// 旧版编码链接命中当前的 Unicode id，Router 已解码的 hash 直接命中。
		expect(matchOutlineHeadingId('#%E5%9F%BA%E6%9C%AC', ['基本'])).toBe('基本');
		expect(matchOutlineHeadingId('#基本', ['基本'])).toBe('基本');
		expect(matchOutlineHeadingId('#tip-%2F-warning', ['tip-/-warning'])).toBe('tip-/-warning');
		expect(matchOutlineHeadingId('#100%', ['100%'])).toBe('100%');
		expect(matchOutlineHeadingId('#', ['x'])).toBe('');
		expect(matchOutlineHeadingId('#details', ['details'])).toBe('details');
		expect(matchOutlineHeadingId('#missing', ['details'])).toBe('');
	});

	it('lists raw and decoded hash candidates without duplicates', () => {
		expect(getHashIdCandidates('#%E5%9F%BA%E6%9C%AC')).toEqual(['%E5%9F%BA%E6%9C%AC', '基本']);
		expect(getHashIdCandidates('details')).toEqual(['details']);
		expect(getHashIdCandidates('#%E5')).toEqual(['%E5']);
		expect(getHashIdCandidates('#')).toEqual([]);
	});

	it('picks the last heading above the scroll threshold', () => {
		const first = heading('<h2 id="one">One</h2>');
		const second = heading('<h3 id="two">Two</h3>');
		vi.spyOn(first, 'getBoundingClientRect').mockReturnValue({ top: 10 } as DOMRect);
		vi.spyOn(second, 'getBoundingClientRect').mockReturnValue({ top: 120 } as DOMRect);
		const headings = [
			{ id: 'one', element: first },
			{ id: 'two', element: second }
		];
		expect(findActiveOutlineId(headings, { threshold: 80 })).toBe('one');
		expect(findActiveOutlineId(headings, { threshold: 80, isScrollEnd: true })).toBe('two');
		expect(findActiveOutlineId([], { threshold: 80 })).toBe('');
	});

	it('caps outline height to the shorter of article and content viewport', () => {
		expect(capOutlineMaxHeight(400, 800)).toBe(400);
		expect(capOutlineMaxHeight(4000, 800)).toBe(800);
		expect(capOutlineMaxHeight(0, 800)).toBe(800);
		expect(capOutlineMaxHeight(400, 0)).toBe(400);
	});

	it('resolves outline scroller height without exceeding the chrome-free track', () => {
		expect(OUTLINE_CHROME).toBe(172);
		expect(resolveOutlineScrollerHeight(800, 200)).toBe(200);
		expect(resolveOutlineScrollerHeight(800, 900)).toBe(628);
		expect(resolveOutlineScrollerHeight(100, 200)).toBe(0);
		expect(resolveOutlineScrollerHeight(200, 0)).toBe(28);
		expect(resolveOutlineScrollerHeight(800, 0)).toBe(48);
	});
});
