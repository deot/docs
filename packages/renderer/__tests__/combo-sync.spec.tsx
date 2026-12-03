// @vitest-environment jsdom

import { flushPromises, mount } from '@vue/test-utils';
import type { VueWrapper } from '@vue/test-utils';
import { nextTick, toRaw } from 'vue';
import { Combo, createEmptyRendererDocument } from '../src';
import type { RendererDocument, RendererDraggableDocument } from '../src';
import type { RendererStore } from '../src/store';
import * as validateApi from '../src/validate';

const draggable = (): RendererDraggableDocument => {
	const document = createEmptyRendererDocument('draggable');
	document.blocks.push({
		id: 'a',
		module: { type: 'text', version: 1, props: { text: 'A' } },
		placement: { x: 10, y: 20, width: 100, height: 80, rotate: 0, zIndex: 1 }
	});
	return document;
};

const storeOf = (wrapper: VueWrapper<InstanceType<typeof Combo>>) => (
	(wrapper.vm.$ as unknown as { setupState: { store: RendererStore } }).setupState.store
);

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

const mountWithModel = (document: RendererDocument) => {
	const wrapper: VueWrapper<InstanceType<typeof Combo>> = mount(Combo, {
		props: {
			'modelValue': document,
			'onUpdate:modelValue': (value: RendererDocument) => wrapper.setProps({ modelValue: value })
		}
	});
	return wrapper;
};

describe('Combo document sync', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('skips an echoed modelValue without re-emitting or re-validating', async () => {
		const wrapper = mountWithModel(draggable());
		await flushPromises();
		const store = storeOf(wrapper);
		const validate = vi.spyOn(validateApi, 'validateRendererDocument');
		const stringify = vi.spyOn(JSON, 'stringify');

		store.updateProps('a', { text: 'Changed' });
		await flushPromises();
		const updates = wrapper.emitted('update:modelValue')!;
		expect(updates).toHaveLength(1);
		expect(toRaw(wrapper.props('modelValue'))).toBe(updates[0][0]);
		expect(wrapper.emitted('change')).toHaveLength(1);
		expect(validate).not.toHaveBeenCalled();
		const documentSerializations = stringify.mock.calls.filter(([value]) => (
			Boolean(value) && typeof value === 'object' && 'schemaVersion' in value
		));
		// 只剩 emit 时克隆文档的那一次；监听签名与回传比较不再序列化。
		expect(documentSerializations).toHaveLength(1);
		wrapper.unmount();
	});

	it('still validates and adopts a different external document', async () => {
		const wrapper = mountWithModel(draggable());
		await flushPromises();
		const validate = vi.spyOn(validateApi, 'validateRendererDocument');
		const next = draggable();
		next.meta.title = 'External';
		await wrapper.setProps({ modelValue: next });
		expect(validate).toHaveBeenCalledTimes(1);
		expect(storeOf(wrapper).document.meta.title).toBe('External');
		await flushPromises();
		expect(wrapper.emitted('update:modelValue')).toBeUndefined();

		await wrapper.setProps({ modelValue: wrapper.vm.getDocument() });
		expect(validate).toHaveBeenCalledTimes(1);
		wrapper.unmount();
	});

	it('coalesces drag updates to one emit per frame and flushes the commit immediately', async () => {
		const wrapper = mountWithModel(draggable());
		await flushPromises();
		const store = storeOf(wrapper);
		const base = { x: 10, y: 20, width: 100, height: 80, rotate: 0, zIndex: 1 };
		store.updatePlacement('a', { ...base, x: 11 }, { history: false });
		await nextTick();
		store.updatePlacement('a', { ...base, x: 12 }, { history: false });
		await nextTick();
		store.updatePlacement('a', { ...base, x: 13 }, { history: false });
		await nextTick();
		expect(wrapper.emitted('update:modelValue')).toBeUndefined();
		await frame();
		await nextTick();
		const updates = wrapper.emitted('update:modelValue')!;
		expect(updates).toHaveLength(1);
		expect((updates[0][0] as RendererDraggableDocument).blocks[0].placement.x).toBe(13);

		store.updatePlacement('a', { ...base, x: 14 }, { history: false });
		await nextTick();
		store.commitPlacement('a', base, { ...base, x: 14 });
		await nextTick();
		expect(wrapper.emitted('update:modelValue')).toHaveLength(2);
		await frame();
		await nextTick();
		expect(wrapper.emitted('update:modelValue')).toHaveLength(2);
		expect((wrapper.props('modelValue') as RendererDraggableDocument).blocks[0].placement.x).toBe(14);
		wrapper.unmount();
	});
});
