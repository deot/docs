// @vitest-environment jsdom

import { findScrollParent, observePreviewVisibility, PREVIEW_VISIBILITY_MARGIN } from '../src/core/runtime/visibility';

type ObserverCallback = (entries: Array<{ isIntersecting: boolean }>) => void;

class ObserverStub {
	static instances: ObserverStub[] = [];

	observed: Element[] = [];

	disconnected = false;

	constructor(public callback: ObserverCallback, public options: IntersectionObserverInit) {
		ObserverStub.instances.push(this);
	}

	observe(element: Element) {
		this.observed.push(element);
	}

	disconnect() {
		this.disconnected = true;
	}
}

const scrollable = (element: HTMLElement) => {
	element.style.overflowY = 'auto';
	Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 1000 });
	Object.defineProperty(element, 'clientHeight', { configurable: true, value: 100 });
};

describe('preview visibility', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		ObserverStub.instances = [];
		document.body.innerHTML = '';
	});

	it('finds the nearest scrolling ancestor and ignores non-scrolling overflow', () => {
		const outer = document.createElement('div');
		const idle = document.createElement('div');
		const target = document.createElement('div');
		idle.style.overflowY = 'auto';
		scrollable(outer);
		outer.appendChild(idle);
		idle.appendChild(target);
		document.body.appendChild(outer);

		expect(findScrollParent(target)).toBe(outer);
		expect(findScrollParent(outer)).toBeNull();
		expect(findScrollParent(null)).toBeNull();
	});

	it('mounts immediately without IntersectionObserver or an element', () => {
		const onVisible = vi.fn();
		observePreviewVisibility(document.createElement('div'), onVisible);
		vi.stubGlobal('IntersectionObserver', ObserverStub);
		observePreviewVisibility(null, onVisible);
		expect(onVisible).toHaveBeenCalledTimes(2);
		expect(ObserverStub.instances).toHaveLength(0);
	});

	it('fires once when the element nears the scroll container, then stops observing', () => {
		vi.stubGlobal('IntersectionObserver', ObserverStub);
		const container = document.createElement('div');
		const target = document.createElement('div');
		scrollable(container);
		container.appendChild(target);
		document.body.appendChild(container);
		const onVisible = vi.fn();

		const stop = observePreviewVisibility(target, onVisible);
		const [observer] = ObserverStub.instances;
		expect(observer.observed).toEqual([target]);
		expect(observer.options).toEqual({ root: container, rootMargin: PREVIEW_VISIBILITY_MARGIN });

		observer.callback([{ isIntersecting: false }]);
		expect(onVisible).not.toHaveBeenCalled();
		observer.callback([{ isIntersecting: true }]);
		expect(onVisible).toHaveBeenCalledTimes(1);
		expect(observer.disconnected).toBe(true);

		observer.disconnected = false;
		stop();
		expect(observer.disconnected).toBe(true);
	});
});
