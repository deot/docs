import { computed } from 'vue';
import { setHighlightLanguageLoader } from '@deot/docs-theme';
import {
	highlightCode,
	highlightCodeByLanguage,
	highlightVersion,
	resolveHighlightLanguage
} from '../src/highlight';

describe('playground highlight', () => {
	afterEach(() => {
		setHighlightLanguageLoader();
	});

	it.each([
		['App.vue', 'vue'],
		['main.js', 'javascript'],
		['main.jsx', 'javascript'],
		['main.ts', 'typescript'],
		['main.tsx', 'typescript'],
		['index.html', 'xml'],
		['style.css', 'css'],
		['style.scss', 'scss'],
		['theme.sass', 'scss'],
		['data.json', 'json'],
		['README.txt', 'plaintext']
	])('maps %s to %s', (filename, language) => {
		expect(resolveHighlightLanguage(filename)).toBe(language);
	});

	it('highlights and safely escapes source code', () => {
		const result = highlightCode('<template><script>alert(1)</script></template>', 'App.vue');
		expect(result).toContain('hljs-tag');
		expect(result).toContain('&lt;');
		expect(result).toContain('&gt;');
		expect(result).not.toContain('<script>');
	});

	it('highlights explicit languages and normalizes indentation tabs', () => {
		const result = highlightCodeByLanguage('\tconst value: number = 1', 'typescript');
		expect(result).toContain('    ');
		expect(result).not.toContain('\t');
		expect(result).toContain('hljs-keyword');
	});

	it('re-runs computed highlighting after a lazy language finishes loading', async () => {
		setHighlightLanguageLoader(async () => ({ default: () => ({ name: 'Lua', keywords: 'local', contains: [] }) }));
		const version = highlightVersion.value;
		const html = computed(() => highlightCodeByLanguage('local x = "<y>"', 'lua'));
		expect(html.value).toBe('local x = &quot;&lt;y&gt;&quot;');
		await new Promise(resolve => setTimeout(resolve, 0));
		expect(highlightVersion.value).toBe(version + 1);
		expect(html.value).toContain('hljs-keyword');
	});
});
