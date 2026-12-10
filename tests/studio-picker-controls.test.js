"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// Native DOM/timers are controlled here; the production picker and its asynchronous guard execute.
function fixture(options = {}) {
  let model = "before", open = false;
  const effects = [], hooks = {};
  const url = options.fresh ? "https://chatgpt.com/" : "https://chatgpt.com/c/controls";
  let temporary = options.temporary === true, personal = "PERSONALIZED", visit = "v1", personalOpen = false;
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
  const toggle = node({ getAttribute: name => ({ "data-testid": "temporary-chat-button", "aria-pressed": String(temporary),
    "aria-label": temporary ? "Exit temporary chat" : "Temporary chat" })[name],
    matches: selector => selector.includes("temporary-chat-button"),
    click: () => { effects.push("temporary"); temporary = !temporary; visit = "v2"; hooks.toggle?.(); } });
  const personalTrigger = node({ id: "personal", getAttribute: name => ({ "aria-label": personal === "PERSONALIZED" ? "Personalized" : "Unpersonalized",
    "aria-haspopup": "menu", "aria-controls": "personal-menu", "aria-expanded": String(personalOpen) })[name],
    click: () => { effects.push("personal-menu"); personalOpen = true; hooks.personalOpen?.(); } });
  const privateOption = node({ getAttribute: name => ({ "aria-label": "Unpersonalized", "aria-checked": String(personal === "UNPERSONALIZED") })[name],
    click: () => { effects.push("personal-option"); personal = "UNPERSONALIZED"; personalOpen = false; } });
  const personalMenu = node({ matches: selector => selector.includes('[role="menu"]'), contains: () => false,
    getClientRects: () => personalOpen ? [1] : [], querySelectorAll: selector => selector.includes("menuitemradio") ? [privateOption] : [],
    dispatchEvent: () => { effects.push("personal-cleanup"); personalOpen = false; } });
  privateOption.closest = selector => selector.includes('[role="menu"]') ? personalMenu : null;
  page.getAttribute = key => key === "data-rail-home-visit" ? visit : null;
  page.contains = other => [form, field, trigger, toggle, personalTrigger].includes(other);
  const nativeControls = () => [toggle, ...(temporary && !options.noPersonal ? [personalTrigger] : [])];
  const document = { activeElement: null, getElementById: id => id === "menu" ? menu : id === "personal-menu" ? personalMenu : null,
    querySelectorAll: selector => selector.includes("data-app-shell-active-page") || selector === "main" ? [page] :
      selector === 'button, [role="button"], [role="switch"], [aria-haspopup="menu"], [aria-haspopup="listbox"]' ? nativeControls() :
      selector.includes('[role="menu"]') ? [...(open ? [menu] : []), ...(personalOpen ? [personalMenu] : [])] : [] };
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


test("native temporary transition is reobserved before explicit personalization readback", async () => {
  const h = fixture({ fresh: true });
  const options = { conversationUrl: h.url, chatType: "TEMPORARY", temporaryPersonalization: "UNPERSONALIZED", allowNew: true };
  assert.equal((await h.picker.configure(options)).status, "TRANSITION");
  assert.deepEqual(h.effects, ["temporary"]);
  const ready = await h.picker.configure(options);
  assert.equal(ready.chatType, "TEMPORARY");
  assert.equal(ready.temporaryPersonalization, "UNPERSONALIZED");
  assert.deepEqual(h.effects, ["temporary", "personal-menu", "personal-option"]);
});

test("temporary settings preserve unspecified personalization and never convert an existing conversation", async () => {
  const fresh = fixture({ fresh: true, temporary: true });
  assert.equal((await fresh.picker.configure({ conversationUrl: fresh.url, chatType: "TEMPORARY", allowNew: true })).temporaryPersonalization, "PERSONALIZED");
  assert.deepEqual(fresh.effects, []);
  const existing = fixture();
  await assert.rejects(existing.picker.configure({ conversationUrl: existing.url, chatType: "TEMPORARY" }), /CHAT_TYPE_MISMATCH/);
  assert.deepEqual(existing.effects, []);
});

test("explicit unavailable personalization and revocation after its menu both prevent selection", async () => {
  const missing = fixture({ fresh: true, temporary: true, noPersonal: true });
  await assert.rejects(missing.picker.configure({ conversationUrl: missing.url, chatType: "TEMPORARY",
    temporaryPersonalization: "UNPERSONALIZED", allowNew: true }), /PERSONALIZATION_UNAVAILABLE/);
  const h = fixture({ fresh: true, temporary: true }); let allowed = true;
  h.hooks.personalOpen = () => { allowed = false; };
  await assert.rejects(h.picker.configure({ conversationUrl: h.url, chatType: "TEMPORARY", temporaryPersonalization: "UNPERSONALIZED",
    allowNew: true, guard: async () => allowed }), /CHECK_REQUIRED/);
  assert.deepEqual(h.effects, ["personal-menu"]);
});
