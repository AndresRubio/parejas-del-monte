// Reiniciar no debe dejar vivos los temporizadores de la partida anterior.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const script = require("./page.js");

function element() {
  const listeners = {};
  const classes = new Set();
  let html = "";
  return {
    children: [], dataset: {}, style: { setProperty() {} },
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      contains: c => classes.has(c),
    },
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; this.children = []; },
    setAttribute() {},
    appendChild(child) { this.children.push(child); },
    addEventListener(type, fn) { listeners[type] = fn; },
    click() { listeners.click(); },
  };
}

function load() {
  const byId = {};
  const $ = id => (byId[id] ||= element());
  const timers = new Map();
  let lastId = 0, now = 0;
  vm.runInNewContext(script, {
    document: { getElementById: $, createElement: element, querySelectorAll: () => [] },
    window: { innerWidth: 800, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    setTimeout: (fn, ms) => { timers.set(++lastId, { fn, at: now + ms }); return lastId; },
    clearTimeout: id => timers.delete(id),
    setInterval: () => ++lastId,
    clearInterval() {},
  });
  return {
    $,
    cards: () => $("board").children,
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const [id, next] = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || [];
        if (!next) break;
        timers.delete(id);
        now = next.at;
        next.fn();
      }
      now = end;
    },
  };
}

const flipMismatch = page => {
  const [a, ...rest] = page.cards();
  a.click();
  rest.find(c => c.dataset.sym !== a.dataset.sym).click();
};

test("reiniciar justo después de ganar no muestra el panel sobre la partida nueva", () => {
  const page = load();
  const cards = [...page.cards()].sort((a, b) => a.dataset.sym.localeCompare(b.dataset.sym));
  cards.forEach(c => c.click());
  assert.strictEqual(page.$("pairs").textContent, "8/8");
  page.$("restart").click();
  page.advance(1000);
  assert.strictEqual(page.$("win").hidden, true);
});

test("un fallo de la partida anterior no desbloquea el tablero de la nueva", () => {
  const page = load();
  flipMismatch(page);
  page.advance(500);
  page.$("restart").click();
  flipMismatch(page);
  page.advance(500); // vence el plazo antiguo, no el nuevo
  const third = page.cards().find(c => !c.classList.contains("up"));
  third.click();
  assert.strictEqual(third.classList.contains("up"), false);
});
