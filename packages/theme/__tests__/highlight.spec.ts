// @vitest-environment node

import hljs from 'highlight.js/lib/core';
import ruby from 'highlight.js/lib/languages/ruby';
import {
	escapeHTML,
	getHighlightVersion,
	highlightCode,
	highlightCodeLines,
	loadHighlightLanguage,
	normalizeHighlightTabs,
	registerVueHighlight,
	resolveHighlightLanguage,
	setHighlightLanguageLoader,
	subscribeHighlight
} from '../src';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('docs theme highlight', () => {
	afterEach(() => {
		setHighlightLanguageLoader();
	});

	it.each([
		'xml', 'javascript', 'typescript', 'css', 'scss', 'json',
		'bash', 'markdown', 'diff', 'plaintext', 'vue'
	])('registers %s statically', (language) => {
		const loader = vi.fn();
		setHighlightLanguageLoader(loader);
		highlightCode('', language);
		expect(hljs.getLanguage(language)).toBeDefined();
		expect(loader).not.toHaveBeenCalled();
	});

	it.each([
		['ts', 'TypeScript'],
		['tsx', 'TypeScript'],
		['js', 'JavaScript'],
		['jsx', 'JavaScript'],
		['html', 'HTML, XML'],
		['md', 'Markdown'],
		['sh', 'Bash'],
		['shell', 'Bash'],
		['zsh', 'Bash'],
		['sass', 'SCSS'],
		['txt', 'Plain text']
	])('maps the %s alias to %s', (alias, name) => {
		highlightCode('', 'plaintext');
		expect(hljs.getLanguage(alias)?.name).toBe(name);
	});

	it('only bundles the core build with the static language set', () => {
		highlightCode('', 'plaintext');
		expect(hljs.getLanguage('x86asm')).toBeUndefined();
		expect(hljs.listLanguages().length).toBeLessThan(20);
	});

	it.each([
		['App.vue', 'vue'],
		['main.mjs', 'javascript'],
		['main.tsx', 'typescript'],
		['index.htm', 'xml'],
		['theme.sass', 'scss'],
		['README.md', 'markdown'],
		['setup.sh', 'bash'],
		['fix.patch', 'diff'],
		['notes.txt', 'plaintext'],
		['site.css', 'css'],
		['data.json', 'json'],
		['README.markdown', 'markdown'],
		['run.zsh', 'bash']
	])('resolves %s to %s', (filename, language) => {
		expect(resolveHighlightLanguage(filename)).toBe(language);
	});

	it('highlights Vue single file components with embedded languages', () => {
		const result = highlightCode('<template><b>x</b></template>\n<script setup lang="ts">\nconst a: number = 1;\n</script>', 'vue');
		expect(result).toContain('hljs-tag');
		expect(result).toContain('hljs-keyword');
		expect(result).not.toContain('<b>');
	});

	it('registers Vue on independent highlight instances', () => {
		const instance = hljs.newInstance();
		expect(instance.getLanguage('vue')).toBeUndefined();
		expect(registerVueHighlight(instance)).toBe(instance);
		registerVueHighlight(instance);
		expect(instance.getLanguage('vue')).toBeDefined();
	});

	it('escapes HTML and normalizes leading tabs', () => {
		expect(escapeHTML('<a href="x">\'&\'</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
		expect(normalizeHighlightTabs('<span>\t\tx</span>\ty')).toBe('<span>        x</span>\ty');
	});

	it('falls back to escaped text when highlighting throws', () => {
		const spy = vi.spyOn(hljs, 'highlight').mockImplementationOnce(() => {
			throw new Error('highlight failed');
		});
		expect(highlightCode('<script>"x"</script>', 'javascript')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
		spy.mockRestore();
	});

	it('escapes unknown languages, loads them lazily and bumps the version once', async () => {
		const loader = vi.fn(async () => ({ default: ruby }));
		const listener = vi.fn();
		setHighlightLanguageLoader(loader);
		const unsubscribe = subscribeHighlight(listener);
		const version = getHighlightVersion();

		expect(highlightCode('puts "<hi>"', 'rb')).toBe('puts &quot;&lt;hi&gt;&quot;');
		expect(highlightCode('puts 1', 'ruby')).toBe('puts 1');
		await flush();

		expect(loader).toHaveBeenCalledTimes(1);
		expect(loader).toHaveBeenCalledWith('ruby');
		expect(getHighlightVersion()).toBe(version + 1);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(highlightCode('puts "x"', 'rb')).toContain('hljs-string');
		expect(await loadHighlightLanguage('ruby')).toBe(true);
		expect(loader).toHaveBeenCalledTimes(1);
		unsubscribe();
	});

	it('loads languages with the default bare module loader', async () => {
		expect(hljs.getLanguage('python')).toBeUndefined();
		expect(await loadHighlightLanguage('py')).toBe(true);
		expect(highlightCode('def f(): pass', 'python')).toContain('hljs-keyword');
	});

	it('remembers failed and invalid language loads without bumping the version', async () => {
		const loader = vi.fn(async () => {
			throw new Error('missing');
		});
		setHighlightLanguageLoader(loader);
		const version = getHighlightVersion();
		expect(await loadHighlightLanguage('not-a-language')).toBe(false);
		expect(await loadHighlightLanguage('not-a-language')).toBe(false);
		expect(await loadHighlightLanguage('../evil')).toBe(false);
		expect(await loadHighlightLanguage(' ')).toBe(false);
		expect(loader).toHaveBeenCalledTimes(1);
		expect(getHighlightVersion()).toBe(version);
	});

	it('accepts loaders that resolve to the language function itself', async () => {
		const loader = vi.fn(async () => ruby);
		setHighlightLanguageLoader(loader);
		expect(await loadHighlightLanguage('Crystal')).toBe(true);
		expect(loader).toHaveBeenCalledWith('crystal');
		expect(hljs.getLanguage('crystal')).toBeDefined();
	});

	it('treats an empty language as plain text', () => {
		expect(highlightCode('<b>', '')).toBe('&lt;b&gt;');
	});

	it('splits highlighted code into independently balanced lines', () => {
		const lines = highlightCodeLines('/* a\nb */\nconst x = 1;', 'js');
		expect(lines).toHaveLength(3);
		expect(lines[0]).toBe('<span class="hljs-comment">/* a</span>');
		expect(lines[1]).toBe('<span class="hljs-comment">b */</span>');
		expect(lines[2]).toContain('hljs-keyword');
	});
});
