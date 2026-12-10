"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// External native DOM/events only. Platforms, Binding, Picker and Page are the actual modules.
function fixture({ projectName, url = "https://chatgpt.com/", temporary = false } = {}) {
  let time = 100000, next = 0;
  const effects = [], progress = [], hooks = {}, timers = new Map();
  const location = { href: url, origin: "https://chatgpt.com", reload: () => effects.push("reload") };
  function split(selector) {
    const parts = []; let start = 0, depth = 0;
    for (let i = 0; i < selector.length; i++) {
      if ("[(".includes(selector[i])) depth++;
      if (")]".includes(selector[i])) depth--;
      if (selector[i] === "," && depth === 0) { parts.push(selector.slice(start, i).trim()); start = i + 1; }
    }
    return [...parts, selector.slice(start).trim()];
  }
  class Element {
    constructor(tag, attrs = {}, text = "") { this.tagName = tag.toUpperCase(); this.attrs = { ...attrs }; this.children = []; this.text = text; this.value = ""; this.nodeType = 1; this.isConnected = true; }
    append(...nodes) { for (const node of nodes) { node.parentElement = this; this.children.push(node); } }
    remove() { this.isConnected = false; this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
    get id() { return this.attrs.id ?? ""; }
    get href() { return this.attrs.href; }
    get textContent() { return this.text + this.children.map(node => node.textContent).join(" "); }
    get innerText() { return this.textContent; }
    getAttribute(key) { return this.attrs[key] ?? null; }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    hasAttribute(key) { return this.attrs[key] != null; }
    matches(selector) { return split(selector).some(part => this.match(part)); }
    match(part) {
      if (part.startsWith(":is(") || part.startsWith(".")) return false;
      if (part.includes(":not(")) {
        const excluded = part.match(/:not\(([^()]*)\)/)?.[1];
        if (excluded && this.matches(excluded)) return false;
        part = part.replace(/:not\([^()]*\)/g, "");
      }
      if (part === ":disabled") return this.hasAttribute("disabled");
      if (part.includes(":has(")) { const inside = part.match(/:has\((.*)\)/)[1]; return this.match(part.split(":has")[0]) && Boolean(this.querySelector(inside)); }
      if (part.includes(" ") && !part.startsWith("[")) {
        const last = part.match(/\s+(\[data-message-author-role=.*|textarea|div\[.*)$/)?.[1];
        if (last) part = last;
      }
      const tag = part.match(/^[a-z][a-z0-9-]*/i)?.[0];
      if (tag && this.tagName.toLowerCase() !== tag) return false;
      const id = part.match(/^#([A-Za-z0-9_-]+)/)?.[1];
      if (id && this.id !== id) return false;
      const attributes = [...part.matchAll(/\[([\w-]+)(?:(\^=|\*=|=)["']?([^\]"']*)["']?(?:\s+i)?)?\]/g)];
      for (const [, name, operator, raw] of attributes) {
        const actual = this.getAttribute(name); if (actual == null) return false;
        if (operator) {
          const wanted = raw.replace(/\s+i$/, "");
          if (operator === "=" && actual !== wanted || operator === "^=" && !actual.startsWith(wanted) || operator === "*=" && !actual.toLowerCase().includes(wanted.toLowerCase())) return false;
        }
      }
      return Boolean(tag || id || attributes.length);
    }
    closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
    querySelectorAll(selector) { return this.children.flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    contains(other) { return other === this || this.children.some(node => node.contains(other)); }
    getClientRects() { return this.closest("[hidden]") || !this.isConnected ? [] : [this.getBoundingClientRect()]; }
    getBoundingClientRect() { return { width: this.closest("[hidden]") ? 0 : 100, height: 30, top: 0, bottom: 30, left: 0, right: 100 }; }
    focus() { document.activeElement = this; }
    dispatchEvent(event) { this.event?.(event); return true; }
    click() { this.clicked?.(); }
    compareDocumentPosition(other) { const list = document.querySelectorAll("main, article, div, button, textarea, form, h1"); return list.indexOf(other) > list.indexOf(this) ? 4 : 2; }
  }
  const document = new Element("body"); document.readyState = "complete"; document.activeElement = null;
  document.getElementById = id => document.querySelector("#" + id);
  const el = (tag, attrs, text) => new Element(tag, attrs, text);
  const main = el("main", { "data-app-shell-active-page": "true", "data-rail-home-visit": "visit-1" }); document.append(main);
  const heading = el("h1", {}, temporary ? "Temporary chat" : "ChatGPT"); main.append(heading);
  const form = el("form", { "data-chatgpt-composer": "" }); main.append(form);
  const field = el("textarea", { id: "prompt-textarea" }); form.append(field);
  const model = el("button", { id: "model", "data-composer-navigation-target": "reasoning", "aria-haspopup": "menu", "data-selected-model": "native-model", "data-selected-reasoning-effort": "high" }); form.append(model);
  const toggle = el("button", { "data-testid": "temporary-chat-button", "aria-pressed": String(temporary), "aria-label": temporary ? "Exit temporary chat" : "Temporary chat" }); main.append(toggle);
  toggle.clicked = () => { effects.push("temporary"); temporary = !temporary; toggle.setAttribute("aria-pressed", String(temporary)); toggle.setAttribute("aria-label", temporary ? "Exit temporary chat" : "Temporary chat"); main.setAttribute("data-rail-home-visit", "visit-2"); };
  const submit = el("button", { "data-testid": "send-button" }); form.append(submit);
  function turn(role, value, index, complete = true) {
    const article = el("article", { "data-testid": "conversation-turn-" + index, "data-talvt-turn-state": complete ? "complete" : "in_progress" });
    const body = el("div", { "data-message-author-role": role, "data-message-id": role + "-" + index }, value);
    article.append(body); main.append(article); return body;
  }
  submit.clicked = () => { effects.push("send"); turn("user", field.value, 1); field.value = ""; if (!temporary) location.href = "https://chatgpt.com/c/native-created"; };
  if (projectName !== undefined) {
    const create = el("button", { "aria-label": "New project" }); document.append(create);
    create.clicked = () => {
      effects.push("project-dialog");
      const dialog = el("dialog", { open: "", "aria-label": "New project" });
      const input = el("input", { type: "text", "aria-label": "Project name" });
      const button = el("button", {}, "Create project"); dialog.append(input, button); document.append(dialog);
      button.clicked = () => { effects.push("project:" + input.value); dialog.remove(); heading.text = input.value;
        location.href = "https://chatgpt.com/g/g-p-observed/project"; hooks.created?.(); };
    };
  }
  const event = class { constructor(type, data) { Object.assign(this, { type }, data); } };
  const context = { document, location, URL, Node: { DOCUMENT_POSITION_FOLLOWING: 4 }, navigator: { onLine: true },
    CSS: { supports: () => false }, getComputedStyle: () => ({ visibility: "visible", display: "block", opacity: "1" }),
    Date: { now: () => time }, Event: event, InputEvent: event, KeyboardEvent: event, PointerEvent: event,
    setTimeout: (callback, delay = 0) => { const id = ++next; timers.set(id, callback); queueMicrotask(() => { if (timers.delete(id)) { time += delay; callback(); } }); return id; },
    clearTimeout: id => timers.delete(id), setInterval: () => ++next, clearInterval() {}, MutationObserver: class { observe() {} disconnect() {} },
    chrome: { runtime: { sendMessage: async message => { const response = await hooks.message?.(message); if (response !== undefined) return response; if (message.type === "studio/creationProgress") progress.push(structuredClone(message.progress)); return { allowed: hooks.allowed !== false }; } } } };
  vm.createContext(context);
  for (const file of ["platforms.js", "orchestrator/browser-binding.js", "orchestrator/picker.js", "orchestrator/browser-page.js"]) vm.runInContext(readFileSync(join(__dirname, "..", file), "utf8"), context, { filename: file });
  const job = { kind: "CREATE", creationId: "native-intent", target: { kind: "NEW", ...(projectName !== undefined && { projectName }) },
    url, tabId: 7, documentId: "native-document", controlKey: "current-control", deadline: time + 8000, expected: { model: "native-model", effort: "high", chatType: "REGULAR" } };
  return { page: context.YOLOStudioPage, advance: ms => { time += ms; }, picker: context.YOLOOrchestratorPicker, job, hooks, effects, progress, field, main, model, toggle, document, location, turn, time: () => time };
}

test("actual Page/Picker creates only the named native project and binds observed identity", async () => {
  const h = fixture({ projectName: "Requested Project" });
  const ready = await h.page.prepare(h.job);
  assert.equal(ready.status, "READY");
  assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project"]);
  assert.equal(ready.projectUrl, "https://chatgpt.com/g/g-p-observed/project");
  assert.equal(ready.projectName, "Requested Project");
  assert.equal(ready.visitId, "visit-1");
  assert.equal(ready.empty, true);
  assert.equal(h.progress.some(value => value.projectSubmitted === true), true);
});

test("actual Page observation reads ordinary completed manual turns without mutation or a send receipt", async () => {
  const h = fixture({ url: "https://chatgpt.com/c/manual" });
  h.turn("user", "Manual question", 0); h.turn("assistant", "Ordinary native answer", 1);
  h.field.value = "My unsent manual draft";
  const job = { ...h.job, kind: "OBSERVE", target: { kind: "EXISTING", url: h.job.url }, observationTicket: "observer", creationId: undefined };
  assert.equal((await h.page.prepare(job)).status, "READY");
  const read = h.page.observe(job);
  assert.equal(read.status, "ANSWERED");
  assert.equal(read.text, "Ordinary native answer");
  assert.equal(read.replyId, "assistant-1");
  assert.equal(read.replySequence, 2);
  assert.deepEqual(h.effects, []);
  assert.equal(h.field.value, "My unsent manual draft");
});

test("actual Page temporary preparation requires a new observed visit and send rejects later same-URL navigation", async () => {
  const h = fixture(); h.job.expected.chatType = "TEMPORARY";
  assert.equal((await h.page.prepare(h.job)).status, "TRANSITION");
  const ready = await h.page.prepare(h.job);
  assert.equal(ready.status, "READY"); assert.equal(ready.chatType, "TEMPORARY"); assert.equal(ready.visitId, "visit-2");
  const job = { ...h.job, kind: undefined, creationId: undefined, ticket: "managed", phase: "ARMED", text: "Own prompt [STUDIO_TICKET:managed]",
    selected: ready, binding: { tabId: 7, documentId: h.job.documentId, visitId: ready.visitId, documentUrl: h.job.url, chatType: "TEMPORARY" } };
  assert.equal((await h.page.prepare({ ...job, deadline: h.time() + 8000 })).status, "READY");
  h.main.setAttribute("data-rail-home-visit", "other-visit");
  assert.equal((await h.page.send(job)).outcome, "NOT_SENT");
  assert.deepEqual(h.effects, ["temporary"]);
});


test("native project creation cannot adopt an existing same-name project or continue after user navigation", async () => {
  const h = fixture({ projectName: "Requested Project" });
  h.hooks.message = message => {
    if (message.type !== "studio/authorize") return;
    h.location.href = "https://chatgpt.com/g/g-p-existing/project";
    h.main.children[0].text = "Requested Project";
  };
  assert.equal((await h.page.prepare(h.job)).status, "UI_CHANGED");
  assert.deepEqual(h.effects, []);
  const current = await h.page.prepare(h.job);
  assert.equal(current.status, "PROJECT_IDENTITY_UNVERIFIED");
  assert.deepEqual(h.effects, []);
});

test("project creation stays explicit, exact and single-attempt after an uncertain native submit", async () => {
  const ordinary = fixture({ projectName: "Available dialog" }); delete ordinary.job.target.projectName;
  assert.equal((await ordinary.page.prepare(ordinary.job)).status, "READY");
  assert.deepEqual(ordinary.effects, []);
  const h = fixture({ projectName: "Requested Project" });
  h.hooks.created = () => { h.location.href = "https://chatgpt.com/"; };
  assert.equal((await h.page.prepare(h.job)).status, "PROJECT_IDENTITY_UNAVAILABLE");
  assert.equal((await h.page.prepare(h.job)).status, "CREATION_PENDING");
  assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project"]);
});

test("revocation before project submit preserves the draft and prevents the next native effect", async () => {
  const h = fixture({ projectName: "Requested Project" });
  h.hooks.message = message => { if (message.type === "studio/creationProgress" && message.progress.projectSubmitted) h.hooks.allowed = false; };
  assert.equal((await h.page.prepare(h.job)).status, "CONTROL_REVOKED");
  assert.deepEqual(h.effects, ["project-dialog"]);
  assert.equal(h.document.querySelector('input[type="text"]').value, "Requested Project");
});


test("an unresolved temporary-mode transition cannot toggle again on another prepare", async () => {
  const h = fixture(); h.job.expected.chatType = "TEMPORARY";
  h.toggle.clicked = () => h.effects.push("temporary-request-with-lost-result");
  assert.equal((await h.page.prepare(h.job)).status, "TRANSITION");
  assert.equal((await h.page.prepare(h.job)).status, "CHAT_MODE_PENDING");
  assert.deepEqual(h.effects, ["temporary-request-with-lost-result"]);
});

test("contradictory native temporary signals and personalization descriptions never verify a requested setting", async () => {
  const h = fixture({ temporary: true });
  h.toggle.setAttribute("data-state", "off");
  assert.equal(h.picker.read({ conversationUrl: h.job.url }).chatType, undefined);
  h.toggle.setAttribute("data-state", "on");
  const first = new h.main.constructor("p", {}, "This chat can reference memory, plugins, and custom instructions");
  const second = new h.main.constructor("p", {}, "This chat ignores memory, plugins, and custom instructions");
  h.main.append(first, second);
  assert.equal(h.picker.read({ conversationUrl: h.job.url }).temporaryPersonalization, undefined);
});

test("actual native Page and Picker compose with Runner/Core for first-send authority and ordinary OBSERVE", async () => {
  const Core = require("../orchestrator/core.js"), Runner = require("../orchestrator/browser-runner.js");
  for (const action of ["SEND", "OBSERVE"]) {
    const h = fixture({ url: action === "OBSERVE" ? "https://chatgpt.com/c/manual" : "https://chatgpt.com/" });
    let state, saved = {};
    const store = { run: async request => {
      const result = Core.apply(state, { now: h.time(), confirmed: true, ...request }); state = structuredClone(result.state); return result;
    }, inspect: async callback => callback(structuredClone(state)) };
    await store.run({ type: "pipeline/add", plan: { id: "composed", agents: [{ id: "author", budget: 2,
      ...(action === "SEND" ? { target: { kind: "NEW" } } : { url: h.job.url }) }], steps: [{ id: "work", agent: "author", action,
      ...(action === "SEND" ? { prompt: "Native task" } : { observeWhen: "CURRENT_COMPLETED", completion: "RESPONSE" }) }] } });
    const driver = { prepare: async job => {
      const native = { ...job, tabId: 7, documentId: "native-document", deadline: h.time() + 8000 };
      if (job.creationId) await runner.creationProgress(job.creationId, { tabId: 7, documentId: "native-document" });
      return h.page.prepare(native);
    }, send: job => h.page.send(job), observe: async job => { const result = h.page.observe(job); await Promise.resolve(); h.advance(1); return result; } };
    const runner = Runner.create({ store, driver, now: h.time, storage: { get: async () => structuredClone(saved), set: async value => { saved = structuredClone(value); } } });
    h.hooks.message = async message => {
      if (message.type === "studio/creationProgress") { await runner.creationProgress(message.creationId, message.progress); return { allowed: true }; }
      if (message.type === "studio/authorize") return { allowed: message.creationId ? await runner.authorizeCreation(message.creationId, message.controlKey) :
        await runner.authorize(message.ticket, message.url, message.operation, message.controlKey) };
      return { ok: true };
    };
    if (action === "OBSERVE") { h.turn("user", "Manual question", 0); h.turn("assistant", "Native manual answer", 1); h.field.value = "Unsent user text"; }
    await runner.start("composed", { supervisors: ["author"] }); await runner.tick();
    if (action === "SEND") {
      const ticket = state.pipelines[0].runs.work.ticket, authority = state.pipelines[0].runs.work.proposalControlKey;
      assert.equal(state.pipelines[0].plan.agents[0].url, "https://chatgpt.com/c/native-created");
      const plan = structuredClone(state.pipelines[0].plan); plan.name = "Original authorized proposal";
      h.turn("assistant", "[STUDIO_RESULT]" + JSON.stringify({ ticket, status: "SUCCESS", output: { text: "Complete" }, plan }) + "[/STUDIO_RESULT]", 2);
      await runner.tick(); h.advance(2000); await runner.tick();
      assert.equal(state.pipelines[0].plan.name, "Original authorized proposal");
      assert.equal(state.pipelines[0].runs.work.proposalControlKey, authority);
      assert.equal(state.pipelines[0].agents.author.used, 1);
      assert.deepEqual(h.effects, ["send"]);
    } else {
      assert.equal(state.pipelines[0].runs.work.status, "SUCCESS");
      assert.equal(state.pipelines[0].sequence, 0);
      assert.equal(h.field.value, "Unsent user text"); assert.deepEqual(h.effects, []);
    }
  }
});


test("required native mode evidence cannot come from an existing conversation route", () => {
  const Preferences = require("../orchestrator/preferences.js");
  const h = fixture({ url: "https://chatgpt.com/c/unknown-mode" });
  const actual = () => h.picker.read({ conversationUrl: h.job.url });
  assert.equal(Preferences.verify(h.job.expected, actual()).ok, true);
  h.toggle.remove();
  assert.equal(actual().chatType, undefined);
  assert.equal(Preferences.verify(h.job.expected, actual()).reason, "CHAT_TYPE_UNAVAILABLE");
  const temporary = fixture({ url: "https://chatgpt.com/c/native-mode", temporary: true });
  assert.equal(Preferences.verify({ ...temporary.job.expected, chatType: "TEMPORARY" },
    temporary.picker.read({ conversationUrl: temporary.job.url })).ok, true);
});

test("named project submit waits for the exact requested name to enable its owned control", async () => {
  const h = fixture({ projectName: "Requested Project" });
  const create = h.document.querySelector('button[aria-label="New project"]'), open = create.clicked;
  create.clicked = () => {
    open();
    const dialog = h.document.querySelector('dialog[open]'), input = dialog.querySelector('input[type="text"]'), submit = dialog.querySelector("button");
    submit.disabled = true; submit.setAttribute("disabled", "");
    input.event = () => { if (input.value === "Requested Project") queueMicrotask(() => { submit.disabled = false; delete submit.attrs.disabled; }); };
  };
  const result = await h.page.prepare(h.job);
  assert.equal(result.status, "READY");
  assert.equal(result.projectUrl, "https://chatgpt.com/g/g-p-observed/project");
  assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project"]);
  assert.ok(h.progress.some(progress => progress.projectSubmitted === true));
});

test("temporary mode rereads the native state after its progress await before any toggle", async () => {
  for (const changed of ["requested", "ambiguous"]) {
    const h = fixture();
    h.toggle.clicked = () => { h.effects.push("stale-mode-toggle"); h.toggle.setAttribute("aria-pressed", "false"); h.toggle.setAttribute("aria-label", "Temporary chat"); };
    const configured = h.picker.configure({ conversationUrl: h.job.url, chatType: "TEMPORARY", allowNew: true,
      beforeModeChange: async () => {
        h.toggle.setAttribute("aria-pressed", changed === "requested" ? "true" : "mixed");
        h.toggle.setAttribute("aria-label", changed === "requested" ? "Exit temporary chat" : "Temporary chat");
      }, guard: async () => true });
    if (changed === "requested") assert.equal((await configured).chatType, "TEMPORARY");
    else await assert.rejects(configured, /CHAT_TYPE_UNAVAILABLE/);
    assert.deepEqual(h.effects, [], changed);
  }
});

test("post-submit project navigation cannot bind or reserve through the actual Runner and Core", async () => {
  const Core = require("../orchestrator/core.js"), Runner = require("../orchestrator/browser-runner.js"), Binding = require("../orchestrator/browser-binding.js");
  for (const navigation of ["none", "after-submit", "during-progress"]) {
    const h = fixture({ projectName: "Requested Project" });
    let state, saved = {}, operation, sends = 0;
    const store = { run: async request => {
      const result = Core.apply(state, { now: h.time(), confirmed: true, ...request }); state = structuredClone(result.state); return result;
    }, inspect: async callback => callback(structuredClone(state)) };
    await store.run({ type: "pipeline/add", plan: { id: "project-race", preferences: { model: "native-model", effort: "high", chatType: "REGULAR" },
      agents: [{ id: "author", target: { kind: "NEW", projectName: "Requested Project" }, budget: 2 }],
      steps: [{ id: "work", agent: "author", prompt: "No native send in this case" }] } });
    const driver = { prepare: async job => {
      if (job.kind !== "CREATE") return { status: "LOADING" };
      const target = { tabId: 7, documentId: "native-document" };
      await runner.creationProgress(job.creationId, target);
      operation = { ...job, ...target, operation: "PREPARE" };
      try { return await h.page.prepare({ ...job, ...target, deadline: h.time() + 8000 }); }
      finally { operation = undefined; }
    }, send: async () => { sends += 1; return { outcome: "NOT_SENT", proof: "External send boundary" }; },
    observe: async () => ({ status: "LOADING", observedAt: h.time() }) };
    const options = { store, driver, now: h.time, storage: { get: async () => structuredClone(saved), set: async value => { saved = structuredClone(value); } } };
    let runner = Runner.create(options);
    const navigate = () => { h.location.href = "https://chatgpt.com/g/g-p-another/project"; h.main.setAttribute("data-rail-home-visit", "user-other-project-visit"); };
    h.hooks.message = async message => {
      if (!["studio/authorize", "studio/creationProgress"].includes(message.type)) return { ok: true };
      // Actual Page/Picker/Binding/Runner/Core; the Worker's Chrome message boundary is simulated.
      const matches = operation && operation.creationId === message.creationId && operation.tabId === 7 &&
        operation.documentId === "native-document" && Binding.accepts(operation, h.location.href);
      if (!matches || !await runner.authorizeCreation(operation.creationId, message.controlKey)) return { allowed: false };
      if (message.type === "studio/creationProgress") {
        await runner.creationProgress(operation.creationId, message.progress);
        if (navigation === "during-progress" && message.progress.projectUrl) navigate();
      }
      return { allowed: true };
    };
    if (navigation === "after-submit") h.hooks.created = navigate;
    await runner.start("project-race"); await runner.tick();
    const pipeline = () => state.pipelines[0];
    if (navigation === "none") {
      assert.equal(pipeline().plan.agents[0].binding.projectUrl, "https://chatgpt.com/g/g-p-observed/project");
      assert.equal(pipeline().agents.author.used, 1);
    } else {
      assert.equal(pipeline().plan.agents[0].binding, undefined, navigation);
      assert.equal(pipeline().agents.author.generation, 1);
      assert.equal(pipeline().agents.author.used, 0);
      assert.equal(pipeline().sequence, 0);
      assert.equal(pipeline().runs.work?.ticket, undefined);
      assert.equal(pipeline().agents.author.creation.projectSubmitted, true);
      assert.notEqual(pipeline().agents.author.creation.projectUrl, "https://chatgpt.com/g/g-p-another/project");
      const creationId = pipeline().agents.author.creation.id;
      await runner.tick(); runner = Runner.create(options); await runner.tick();
      assert.equal(pipeline().agents.author.creation.id, creationId);
      assert.equal(pipeline().plan.agents[0].binding, undefined);
      assert.equal(pipeline().agents.author.used, 0);
    }
    assert.equal(sends, 0);
    assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project"]);
  }
});

test("an uncorrelated submitted project stays unresolved on a later same-name destination", async () => {
  const h = fixture({ projectName: "Requested Project" });
  h.hooks.created = () => { h.location.href = "https://chatgpt.com/"; h.main.querySelector("h1").text = "ChatGPT"; };
  assert.equal((await h.page.prepare(h.job)).status, "PROJECT_IDENTITY_UNAVAILABLE");
  h.location.href = "https://chatgpt.com/g/g-p-unrelated/project"; h.main.querySelector("h1").text = "Requested Project";
  assert.equal((await h.page.prepare(h.job)).status, "CREATION_PENDING");
  assert.equal(h.progress.some(progress => progress.projectUrl), false);
  assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project"]);
});


test("correlated named project creation permits its later observed native mode transition", async () => {
  const h = fixture({ projectName: "Requested Project" }); h.job.expected.chatType = "TEMPORARY";
  assert.equal((await h.page.prepare(h.job)).status, "TRANSITION");
  const ready = await h.page.prepare(h.job);
  assert.equal(ready.status, "READY");
  assert.equal(ready.projectUrl, "https://chatgpt.com/g/g-p-observed/project");
  assert.equal(ready.chatType, "TEMPORARY");
  assert.equal(ready.visitId, "visit-2");
  assert.deepEqual(h.effects, ["project-dialog", "project:Requested Project", "temporary"]);
});
