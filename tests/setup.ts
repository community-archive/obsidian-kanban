import { beforeEach, vi } from 'vitest';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class IntersectionObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function applyObsidianElementOptions(el: HTMLElement, options?: any) {
  if (typeof options === 'string') {
    el.className = options;
  } else if (options) {
    if (options.cls) el.className = options.cls;
    if (options.text !== undefined) el.textContent = options.text;
    if (options.attr) {
      Object.entries(options.attr).forEach(([key, value]) => el.setAttribute(key, String(value)));
    }
    Object.entries(options).forEach(([key, value]) => {
      if (!['cls', 'text', 'attr'].includes(key)) el.setAttribute(key, String(value));
    });
  }
}

function createChild(
  parent: HTMLElement,
  tag: string,
  options?: any,
  callback?: (el: any) => void
) {
  const el = parent.ownerDocument.createElement(tag);
  applyObsidianElementOptions(el, options);
  parent.appendChild(el);
  callback?.(el);
  return el;
}

function createDetached(tag: string, options?: any, callback?: (el: any) => void) {
  const el = document.createElement(tag);
  applyObsidianElementOptions(el, options);
  callback?.(el);
  return el;
}

if (!(Array.prototype as any).first) {
  Object.defineProperty(Array.prototype, 'first', {
    configurable: true,
    value(this: unknown[]) {
      return this[0];
    },
  });
}

if (!(Array.prototype as any).last) {
  Object.defineProperty(Array.prototype, 'last', {
    configurable: true,
    value(this: unknown[]) {
      return this[this.length - 1];
    },
  });
}

const proto = HTMLElement.prototype as any;

proto.getAttr = function getAttr(name: string) {
  return this.getAttribute(name);
};
proto.getText = function getText() {
  return this.textContent || '';
};
proto.empty = function empty() {
  this.replaceChildren();
  return this;
};
proto.setCssProps = function setCssProps(props: Record<string, unknown>) {
  Object.entries(props).forEach(([key, value]) => {
    if (value !== undefined && value !== null) this.style.setProperty(key, String(value));
  });
};
proto.toggleClass = function toggleClass(cls: string, force?: boolean) {
  this.classList.toggle(cls, force);
};
proto.addClass = function addClass(...classes: string[]) {
  this.classList.add(...classes);
};
proto.removeClass = function removeClass(...classes: string[]) {
  this.classList.remove(...classes);
};
proto.hasClass = function hasClass(cls: string) {
  return this.classList.contains(cls);
};
proto.createDiv = function createDiv(options?: any, callback?: (el: HTMLDivElement) => void) {
  return createChild(this, 'div', options, callback);
};
proto.createSpan = function createSpan(options?: any, callback?: (el: HTMLSpanElement) => void) {
  return createChild(this, 'span', options, callback);
};
proto.createEl = function createEl(
  tag: string,
  options?: any,
  callback?: (el: HTMLElement) => void
) {
  return createChild(this, tag, options, callback);
};
proto.on = function on(
  type: string,
  selector: string,
  handler: (event: Event, target: HTMLElement) => void,
  options?: AddEventListenerOptions
) {
  const listener = (event: Event) => {
    const eventTarget = event.target as HTMLElement | null;
    const target = eventTarget?.closest?.(selector) as HTMLElement | null;
    if (target && this.contains(target)) handler.call(this, event, target);
  };
  this.addEventListener(type, listener, options);
  return () => this.removeEventListener(type, listener, options);
};

if (!Object.getOwnPropertyDescriptor(proto, 'win')) {
  Object.defineProperty(proto, 'win', {
    configurable: true,
    get() {
      return this.ownerDocument?.defaultView || window;
    },
  });
}
if (!Object.getOwnPropertyDescriptor(proto, 'doc')) {
  Object.defineProperty(proto, 'doc', {
    configurable: true,
    get() {
      return this.ownerDocument || document;
    },
  });
}

Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: ResizeObserverMock });
Object.defineProperty(window, 'IntersectionObserver', {
  configurable: true,
  value: IntersectionObserverMock,
});
Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: ResizeObserverMock,
});
Object.defineProperty(globalThis, 'IntersectionObserver', {
  configurable: true,
  value: IntersectionObserverMock,
});
Object.defineProperty(globalThis, 'createDiv', {
  configurable: true,
  value: (options?: any, callback?: (el: HTMLDivElement) => void) =>
    createDetached('div', options, callback),
});
Object.defineProperty(globalThis, 'createSpan', {
  configurable: true,
  value: (options?: any, callback?: (el: HTMLSpanElement) => void) =>
    createDetached('span', options, callback),
});
Object.defineProperty(globalThis, 'createEl', {
  configurable: true,
  value: (tag: string, options?: any, callback?: (el: HTMLElement) => void) =>
    createDetached(tag, options, callback),
});
Object.defineProperty(globalThis, 'activeWindow', { configurable: true, value: window });
Object.defineProperty(globalThis, 'activeDocument', { configurable: true, value: document });

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

Object.defineProperty(window, 'open', {
  configurable: true,
  writable: true,
  value: vi.fn(() => null),
});
Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: {
    writeText: vi.fn(() => Promise.resolve()),
  },
});

beforeEach(() => {
  vi.mocked(window.open).mockClear();
  vi.mocked(navigator.clipboard.writeText).mockClear();
});
