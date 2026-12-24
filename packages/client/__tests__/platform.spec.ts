// @vitest-environment jsdom

import 'fake-indexeddb/auto';
import { Platform, Settings } from '../src/modules/settings';
import { createDocsConfig } from './fixtures/docs';

const createConfig = (namespace: string) => createDocsConfig({
	locales: { 'en-US': { label: 'English' } },
	namespace
});

describe('docs platform settings', () => {
	let stop = () => {};

	afterEach(async () => {
		stop();
		stop = () => {};
		vi.restoreAllMocks();
		for (const name of ['platform-a', 'platform-b']) await Settings.remove(name, 'platform');
	});

	it('defaults to all and restores the selection by namespace', async () => {
		stop = Platform.start(createConfig('platform-a'));
		expect(Platform.current.value).toBe('all');
		await Platform.set('mobile');
		expect(await Settings.get('platform-a', 'platform')).toBe('mobile');
		stop();

		stop = Platform.start(createConfig('platform-b'));
		expect(Platform.current.value).toBe('all');
		stop();

		stop = Platform.start(createConfig('platform-a'));
		await vi.waitFor(() => expect(Platform.current.value).toBe('mobile'));
	});

	it('ignores invalid values and survives storage failures', async () => {
		await Settings.set('platform-a', 'platform', 'tv');
		stop = Platform.start(createConfig('platform-a'));
		await Platform.set('tv' as 'mobile');
		await Settings.get('platform-a', 'platform');
		expect(Platform.current.value).toBe('all');

		vi.spyOn(Settings, 'set').mockRejectedValueOnce(new Error('blocked'));
		await Platform.set('desktop');
		expect(Platform.current.value).toBe('desktop');
	});

	it('does not let a delayed restore override a new selection', async () => {
		let resolveStored!: (value: unknown) => void;
		const stored = new Promise<unknown>((resolve) => {
			resolveStored = resolve;
		});
		vi.spyOn(Settings, 'get').mockReturnValueOnce(stored);
		stop = Platform.start(createConfig('platform-a'));
		await Platform.set('desktop');
		resolveStored('mobile');
		await stored;
		await Promise.resolve();
		expect(Platform.current.value).toBe('desktop');
	});

	it('reveals everything temporarily without touching the stored selection', async () => {
		stop = Platform.start(createConfig('platform-a'));
		await Platform.set('mobile');
		Platform.reveal();
		expect(Platform.current.value).toBe('all');
		expect(await Settings.get('platform-a', 'platform')).toBe('mobile');
		Platform.conceal();
		expect(Platform.current.value).toBe('mobile');

		Platform.reveal();
		await Platform.set('mobile');
		expect(Platform.current.value).toBe('mobile');
	});
});
