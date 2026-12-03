import { resolvePlaygroundTitleId, slugify, slugifyPlaygroundTitle } from '../src/utils';

describe('playground utils', () => {
	it('slugifies titles while keeping Unicode text', () => {
		expect(slugify('  Tip / Warning ')).toBe('tip-/-warning');
		expect(slugify('概览 示例')).toBe('概览-示例');
		expect(slugify('Mac\t\nOS')).toBe('mac-os');
		expect(slugify('   ')).toBe('');
		expect(slugifyPlaygroundTitle('基础 用法')).toBe('基础-用法');
	});

	it('resolves title ids with explicit ids and collision suffixes', () => {
		expect(resolvePlaygroundTitleId('')).toBe('');
		expect(resolvePlaygroundTitleId('基础 用法')).toBe('基础-用法');
		expect(resolvePlaygroundTitleId('Demo', ' custom ')).toBe('custom');
		const taken = new Set(['demo', 'demo-1']);
		expect(resolvePlaygroundTitleId('Demo', '', id => taken.has(id))).toBe('demo-2');
	});
});
