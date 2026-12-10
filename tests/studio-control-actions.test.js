"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const Core = require("../orchestrator/core.js");

// The current UI action serializer executes; DOM and Chrome message transport are fixtures.
async function fixture({ clipboard, reserve = false } = {}) {
  const nodes = new Map(), messages = [];
  const node = () => {
    const child = new Map();
    const entry = { dataset: {}, value: "", checked: false, textContent: "", hidden: false, options: [], selectedOptions: [], listeners: {},
      classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, removeAttribute() {}, focus() {},
      scrollIntoView() {}, contains: () => false, reset() {}, append() {}, closest: () => null,
      querySelectorAll: () => [], addEventListener(type, callback) { this.listeners[type] = callback; },
      replaceChildren(...items) { this.options = items; },
      querySelector(selector) { if (!child.has(selector)) child.set(selector, node()); return child.get(selector); } };
    entry.elements = new Proxy({}, { get: (target, key) => target[key] ??= node() });
    entry.content = { cloneNode: () => node() };
    return entry;
  };
  const get = id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  let actions;
  let state = Core.apply(undefined, { type: "pipeline/add", confirmed: true, plan: { id: "ui",
    agents: [{ id: "a", url: "https://chatgpt.com/c/ui-a", budget: 4 }],
    steps: [{ id: "first", agent: "a", prompt: "First" }, { id: "second", agent: "a", prompt: "Second" }] } }).state;
  if (reserve) {
    state = Core.apply(state, { type: "pipeline/control", pipelineId: "ui", status: "READY", confirmed: true }).state;
    state = Core.apply(state, { type: "pipeline/reserve", pipelineId: "ui", step: "first", revision: 1, confirmed: true }).state;
  }
  let tail = Promise.resolve();
  const context = { console, URL, setTimeout, clearTimeout, structuredClone, YOLOOrchestratorCore: Core,
    navigator: { clipboard: { writeText: clipboard }, locks: { request(_name, operation) {
      const next = tail.then(operation, operation); tail = next.catch(() => {}); return next;
    } } },
    YOLOShared: { storageGet: async key => ({ [key]: structuredClone(state) }),
      storageSet: async entries => { state = structuredClone(entries["orchestrator.v1"]); } },
    FormData: class { constructor(form) { this.values = form.values; } get(name) { return this.values[name] ?? ""; } has(name) { return name in this.values; } },
    localStorage: { getItem: () => "light", setItem() {} }, matchMedia: () => ({ matches: false }),
    document: { getElementById: get, createElement: node, documentElement: { dataset: {}, style: {} },
    querySelectorAll: () => [], addEventListener() {} },
    YOLOPipeline: require("../orchestrator/pipeline.js"),
    VisualWorkflow: { show(_model, value) { actions = value; } },
    chrome: { runtime: { sendMessage: async message => { messages.push(structuredClone(message));
      return { ok: true, runtime: { pipelines: {}, jobs: {} } }; } }, storage: { onChanged: { addListener() {} } } } };
  vm.createContext(context);
  vm.runInContext(readFileSync(join(__dirname, "../orchestrator/store.js"), "utf8"), context);
  vm.runInContext(readFileSync(join(__dirname, "../orchestrator/workflows-ui.js"), "utf8"), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(actions, get("pipeline-feedback").textContent);
  return { actions, messages, get, store: context.YOLOOrchestratorStore };
}

test("visual selection and test actions serialize exact stepIds into the existing worker start", async () => {
  const h = await fixture();
  assert.equal(typeof h.actions.runSteps, "function");
  await h.actions.runSteps(["first", "second"], { test: true });
  const start = h.messages.find(message => message.type === "studio/start");
  assert.deepEqual(start.options.stepIds, ["first", "second"]);
  assert.equal(start.options.test, true);
  assert.equal(start.options.onlyStep, undefined);
  h.messages.length = 0;
  await h.actions.runStep("second");
  assert.deepEqual(h.messages.find(message => message.type === "studio/start").options.stepIds, ["second"]);
});

test("main execution respects editor selection and unsaved edits; global stop remains available", async () => {
  const h = await fixture();
  assert.equal(typeof h.actions.selection, "function");
  h.actions.selection(["second"], false);
  await h.get("pipeline-auto").listeners.click();
  assert.deepEqual(h.messages.find(message => message.type === "studio/start").options.stepIds, ["second"]);
  h.messages.length = 0;
  h.actions.selection(["second"], true);
  await h.get("pipeline-auto").listeners.click();
  assert.equal(h.messages.some(message => message.type === "studio/start"), false);
  await h.get("pipeline-stop-all").listeners.click();
  assert.ok(h.messages.some(message => message.type === "studio/stopAll"));
});


test("manual clipboard dispatch releases the real Store lock before its native promise settles", async () => {
  let release, entered, committed = false;
  const waiting = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const h = await fixture({ reserve: true, clipboard: () => { entered(); return waiting; } });
  h.actions.select("first");
  const form = h.get("pipeline-begin");
  form.values = { url: "https://chatgpt.com/c/ui-a", model: "fixture-model", effort: "high", chatType: "REGULAR", confirmed: true };
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await h.store.run({ type: "read" })).state.pipelines[0].runs.first.status, "SUBMITTING", h.get("pipeline-feedback").textContent);
  const copying = h.get("pipeline-copy").listeners.click(); await started;
  const stopping = h.store.run({ type: "pipeline/stopAll", confirmed: true }).then(() => { committed = true; });
  try { await new Promise(resolve => setImmediate(resolve)); assert.equal(committed, true); }
  finally { release(); await Promise.all([copying, stopping]); }
  assert.equal((await h.store.run({ type: "read" })).state.automation.stopped, true);
  assert.match(h.get("pipeline-feedback").textContent, /kopiert/);
});
