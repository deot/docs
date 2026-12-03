// @vitest-environment jsdom

import { defineComponent, h, nextTick, onUnmounted } from 'vue';
import { createMountHost } from '../src/mount-host';

describe('markdown mount host', () => {
	afterEach(() => {
		document.body.innerHTML = '';
		vi.restoreAllMocks();
	});

	it('renders every entry into its own target from one app and unmounts them together', async () => {
		const unmounted = vi.fn();
		const Item = defineComponent({
			props: { label: String },
			setup(props) {
				onUnmounted(unmounted);
				return () => h('span', { class: 'item' }, props.label);
			}
		});
		const targets = [0, 1, 2].map(() => document.body.appendChild(document.createElement('div')));
		const host = createMountHost();
		targets.forEach((target, index) => host.add(target, () => h(Item, { label: `item-${index}` })));
		await nextTick();

		expect(targets.map(target => target.textContent)).toEqual(['item-0', 'item-1', 'item-2']);
		host.app.unmount();
		expect(unmounted).toHaveBeenCalledTimes(3);
		expect(targets.map(target => target.textContent)).toEqual(['', '', '']);
	});

	it('isolates a failing entry so the others keep rendering', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const Broken = defineComponent({
			setup: () => () => {
				throw new Error('boom');
			}
		});
		const [first, broken, last] = [0, 1, 2].map(() => document.body.appendChild(document.createElement('div')));
		const host = createMountHost();
		host.add(first, () => h('b', 'first'));
		host.add(broken, () => h(Broken));
		host.add(last, () => h('b', 'last'));
		await nextTick();
		await nextTick();

		expect(first.textContent).toBe('first');
		expect(broken.textContent).toBe('');
		expect(last.textContent).toBe('last');
		expect(error).toHaveBeenCalledWith('[docs-markdown] 组件渲染失败', expect.any(Error));
		host.app.unmount();
	});
});
