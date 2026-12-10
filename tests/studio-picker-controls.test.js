"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// Native DOM/timers are controlled here; the production picker and its asynchronous guard execute.
function fixture() {
  let model = "before", open = false;
  const effects = [], hooks = {};
  const url = "https://chatgpt.com/c/controls";
  const node = fields => ({ isConnected: true, getClientRects: () => [1], closest: () => null,
    matches: () => false, querySelectorAll: () => [], getAttribute: () => null, ...fields });
  const field = node({ value: "" });
  const trigger = node({ id: "picker", getAttribute: key => ({ "data-selected-model": model,
    "data-selected-reasoning-effort": "high", "aria-controls": "menu", "aria-expanded": String(open) })[key],
    click: () => { effects.push("menu"); open = true; hooks.open?.(); } });
  const option = node({ getAttribute: key => key === "data-model-id" ? "after" : null,
    click: () => { effects.push("model"); model = "after"; open = false; } });
  const menu = node({ matches: selector => selector.includes('[role="menu"]'),
    getClientRects: () => open ? [1] : [], querySelectorAll: selector => selector.includes('[role="menuitemradio"]') ? [option] : [],
    dispatchEvent: () => { effects.push("cleanup"); open = false; } });
  option.closest = selector => selector.includes('[role="menu"]') ? menu : null;
  const form = node({ contains: other => other === field || other === trigger,
    querySelectorAll: selector => selector.includes("#prompt-textarea") ? [field] : selector.includes("aria-haspopup") ? [trigger] : [] });
  const page = node({ querySelectorAll: selector => selector.includes("form") ? [form] : [] });
  const document = { activeElement: null, getElementById: id => id === "menu" ? menu : null,
    querySelectorAll: selector => selector.includes("data-app-shell-active-page") || selector === "main" ? [page] :
      selector.includes('[role="menu"]') && open ? [menu] : [] };
  const context = { document, location: { href: url }, CSS: { supports: () => false },
    getComputedStyle: () => ({ visibility: "visible" }), Date, setTimeout, KeyboardEvent: class { constructor(type, data) { Object.assign(this, { type }, data); } } };
  vm.runInNewContext(readFileSync(join(__dirname, "../orchestrator/picker.js"), "utf8"), context);
  return { picker: context.YOLOOrchestratorPicker, url, effects, field, hooks, model: () => model };
}

test("picker awaits revocation before opening any native menu", async () => {
  const h = fixture();
  await assert.rejects(h.picker.configure({ conversationUrl: h.url, model: "after", guard: async () => false }), /CHECK_REQUIRED/);
  assert.deepEqual(h.effects, []);
});

test("picker revocation after menu opening prevents model and cleanup changes", async () => {
  const h = fixture(); let allowed = true;
  h.hooks.open = () => { allowed = false; };
  await assert.rejects(h.picker.configure({ conversationUrl: h.url, model: "after", guard: async () => allowed }), /CHECK_REQUIRED/);
  assert.deepEqual(h.effects, ["menu"]);
  assert.equal(h.model(), "before");
});

test("picker rechecks a user draft created during its authorization wait", async () => {
  const h = fixture();
  await assert.rejects(h.picker.configure({ conversationUrl: h.url, model: "after", guard: async () => {
    h.field.value = "User input"; return true;
  } }), /USER_DRAFT/);
  assert.deepEqual(h.effects, []);
  assert.equal(h.field.value, "User input");
});

test("picker still selects an authorized model through the real native controls", async () => {
  const h = fixture();
  assert.equal((await h.picker.configure({ conversationUrl: h.url, model: "after", guard: async () => true })).model, "after");
  assert.deepEqual(h.effects, ["menu", "model"]);
});
