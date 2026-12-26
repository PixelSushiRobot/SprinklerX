/* Minimal page so unit tests can import modules that touch the DOM when they load
   (grid.js, api.js). Not a *.test.mjs file, so `node --test` does not run it as a suite. */

function el() {
  const wrap = {
    scrollTop: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  };
  const node = {
    style: { setProperty() {} },
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    hidden: false, textContent: '', innerHTML: '', value: '', disabled: false, id: '',
    parentElement: wrap,
    addEventListener() {}, removeEventListener() {},
    append() {}, appendChild() { return node; },
    replaceChildren() {}, contains() { return false; }, click() {},
    querySelector() { return el(); }, querySelectorAll() { return []; },
    setAttribute() {}, getAttribute() { return null; },
    focus() {}, select() {}, closest() { return null; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; },
  };
  return node;
}

const elements = new Map();

if (!globalThis.document) {
  globalThis.document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, el());
      return elements.get(id);
    },
    querySelector() { return el(); },
    querySelectorAll() { return []; },
    createElement() { return el(); },
    addEventListener() {},
    body: el(),
    documentElement: { classList: { toggle() {} }, dataset: {} },
    activeElement: null,
  };
}
if (!globalThis.window) globalThis.window = globalThis;
if (!globalThis.location) {
  globalThis.location = { origin: 'https://example.test', pathname: '/', href: 'https://example.test/' };
}
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = cb => setTimeout(cb, 0);
if (!globalThis.addEventListener) globalThis.addEventListener = () => {};
if (!globalThis.dispatchEvent) globalThis.dispatchEvent = () => true;
if (!globalThis.CustomEvent) {
  globalThis.CustomEvent = class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } };
}
if (!globalThis.Event) globalThis.Event = class { constructor(type) { this.type = type; } };
