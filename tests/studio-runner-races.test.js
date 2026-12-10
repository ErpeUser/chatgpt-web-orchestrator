"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const Core = require("../orchestrator/core.js");
const Runner = require("../orchestrator/browser-runner.js");

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function runnerFixture(prepare) {
  let clock = 100000, saved = {};
  const now = () => ++clock;
  const plan = { id: "race", agents: [{ id: "author", url: "https://chatgpt.com/c/author", budget: 3 }],
    steps: [{ id: "task", agent: "author", prompt: "Complete the task" }] };
  let state = Core.apply(undefined, { type: "pipeline/add", plan, confirmed: true, now: now() }).state;
  const sent = [];
  const store = { run: async action => {
    const result = Core.apply(state, { now: now(), ...action });
    state = structuredClone(result.state);
    return result;
  }, inspect: async callback => callback(structuredClone(state)) };
  const storage = { get: async () => structuredClone(saved), set: async value => { saved = structuredClone(value); } };
  const driver = {
    prepare: async job => {
      const observed = await prepare(job);
      return observed ?? { status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: now(), conversationUrl: job.url };
    },
    send: async job => { sent.push(job); return { outcome: "SENT", proof: "Matching user turn" }; },
    observe: async () => ({ status: "THINKING", delivered: true, observedAt: now() })
  };
  const create = () => Runner.create({ store, storage, driver, now });
  return { runner: create(), create, store, sent, now, state: () => structuredClone(state) };
}

// A deterministic DOM boundary for timing races, not a selector-compatibility fixture.
function pageFixture({ headingRole = false, overlappingUser = false } = {}) {
  let clock = 100000, nextTimer = 0, authorizations = 0, userText = "", answerText = "";
  const timers = new Map(), intervals = new Map(), observers = [], clicks = [], reloads = [], hooks = {};
  const node = fields => ({ isConnected: true, closest: () => null, getAttribute: () => null, querySelectorAll: () => [], contains(other) { return this === other; }, ...fields });
  const job = { ticket: "race-ticket", url: "https://chatgpt.com/c/author", text: "Complete the task [STUDIO_TICKET:race-ticket]",
    selected: { model: "fixture-model", effort: "high" } };
  let field = node({ value: "" });
  const turn = node({ getAttribute: () => null, querySelectorAll: () => [] });
  const answer = node({ closest: selector => selector.includes("article") ? turn : null });
  Object.defineProperty(answer, "innerText", { get: () => answerText });
  let user = node({ contains: other => other === heading || other === body,
    compareDocumentPosition: other => [answer, heading, body].includes(other) ? 4 : 0,
    getAttribute: () => null, querySelectorAll: () => [] });
  const heading = node({ innerText: "You said:", matches: selector => selector === 'h4[data-conversation-role="user"]',
    closest: selector => selector.includes("article") ? user : null,
    contains: () => false, compareDocumentPosition: other => [body, answer].includes(other) ? 4 : 0 });
  const body = node({ contains: () => false, compareDocumentPosition: other => other === answer ? 4 : 0,
    closest: selector => selector.includes("article") ? user : null });
  Object.defineProperty(user, "innerText", { get: () => headingRole ? `You said:\n${userText}` : userText });
  Object.defineProperty(body, "innerText", { get: () => userText });
  const makeRoot = () => node({
    querySelector: () => userText ? user : null,
    querySelectorAll: selector => selector.includes(".fixture-user") ? (userText ?
      (headingRole ? [heading, ...(overlappingUser ? [body] : [])] : [user]) : []) :
      selector.includes(".fixture-assistant") ? [...(headingRole && userText ? [body] : []), ...(answerText ? [answer] : [])] : []
  });
  let root = makeRoot();
  const location = { origin: "https://chatgpt.com", href: job.url, reload: () => reloads.push(location.href) };
  const picker = { status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high" };
  const button = node({ click: () => {
    clicks.push({ text: field.value, url: location.href });
    userText = field.value;
    field.value = "";
    hooks.afterClick?.();
  } });
  const context = {
    URL, Node: { DOCUMENT_POSITION_FOLLOWING: 4 }, navigator: { onLine: true }, location, Date: { now: () => clock },
    document: { readyState: "complete", querySelectorAll: selector => root &&
      ["main", '[data-app-shell-active-page="true"]'].includes(selector) ? [root] : [] },
    setTimeout: (callback, delay = 0) => {
      const id = ++nextTimer;
      timers.set(id, callback);
      queueMicrotask(() => {
        if (!timers.delete(id)) return;
        clock += delay;
        hooks.beforeTimer?.(delay);
        callback();
      });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    setInterval: callback => { const id = ++nextTimer; intervals.set(id, callback); return id; },
    clearInterval: id => intervals.delete(id),
    MutationObserver: class {
      constructor(callback) { this.notify = callback; this.disconnected = false; observers.push(this); }
      observe(target) { this.target = target; }
      disconnect() { this.disconnected = true; }
    },
    chrome: { runtime: { sendMessage: async message => {
      if (message.type === "studio/authorize") {
        if ((message.operation ?? "SEND") === "SEND") await hooks.authorize?.(++authorizations);
        else await hooks.prepareAuthorize?.(message);
        return { allowed: hooks.allowed !== false };
      }
      return { stop: hooks.retired === true };
    } } },
    YOLOStudioBinding: require("../orchestrator/browser-binding.js"),
    YOLOOrchestratorPicker: { read: () => ({ ...picker }), configure: async options => {
      await hooks.configure?.(options);
      return { ...picker };
    } },
    YOLOPlatforms: {
      ADAPTERS: { chatgpt: { composerSelectors: [], sendSelectors: [], generationSelectors: [],
        assistantSelectors: [".fixture-assistant"], userSelectors: [".fixture-user"] } },
      visible: element => element?.isConnected !== false,
      findComposer: () => field,
      composerText: element => element.value,
      isGenerating: () => false,
      findErrorState: () => hooks.interrupted ? node({}) : null,
      setComposerValue: (element, value) => { element.value = value; },
      findSendButton: () => button
    }
  };
  vm.runInNewContext(readFileSync(join(__dirname, "../orchestrator/browser-page.js"), "utf8"), context);
  return { page: context.YOLOStudioPage, job, hooks, clicks, reloads, observers, intervals, location,
    field: () => field, root: () => root, now: () => clock, advance: amount => { clock += amount; },
    replaceUser: () => { const before = user; user = Object.defineProperties({}, Object.getOwnPropertyDescriptors(user)); before.isConnected = false; },
    seedConversation: value => { userText = value; },
    replaceComposer: () => { field.isConnected = false; field = node({ value: job.text }); },
    detachRoot: () => { if (root) root.isConnected = false; root = null; },
    attachRoot: () => { if (root) root.isConnected = false; root = makeRoot(); },
    submitManually: visible => { userText = visible ? field.value : ""; field.value = ""; },
    renderAnswer: value => { userText = job.text; answerText = value; },
    flush: () => new Promise(resolve => setImmediate(resolve)) };
}

function handoffPageFixture() {
  const h = pageFixture();
  const project = "https://chatgpt.com/g/g-p-0123456789abcdef0123456789abcdef";
  Object.assign(h.job, { kind: "HANDOFF", url: project + "/project", projectUrl: project + "/project",
    sourceUrl: project + "/c/source", expected: h.job.selected, deadline: 200000 });
  h.location.href = h.job.url;
  return h;
}

test("pause revokes a pending preparation before the serialized tick sends and resume reuses its reservation", async () => {
  const entered = deferred(), release = deferred();
  const h = runnerFixture(async () => { entered.resolve(); await release.promise; });
  await h.runner.start("race");
  const tick = h.runner.tick();
  await entered.promise;
  const paused = h.runner.pause("race");
  release.resolve();
  await Promise.all([tick, paused]);
  assert.equal(h.sent.length, 0, "pause must take effect before the pending preparation returns");
  assert.equal(h.state().pipelines[0].status, "PAUSED");
  await h.runner.start("race");
  await h.runner.tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].agents.author.used, 1);
});

test("page sender confirms an unchanged prompt once and never clicks the same ticket twice", async () => {
  const h = pageFixture();
  assert.equal((await h.page.send(h.job)).outcome, "SENT");
  assert.equal((await h.page.send(h.job)).outcome, "SENT");
  assert.equal(h.clicks.length, 1);
  assert.equal(h.clicks[0].text, h.job.text);
});

test("a user-role heading finds its sibling ticket body and overlapping selectors do not create another turn", async () => {
  for (const overlappingUser of [false, true]) {
    const h = pageFixture({ headingRole: true, overlappingUser });
    assert.equal((await h.page.send(h.job)).outcome, "SENT");
    assert.equal(h.clicks.length, 1);
    const observed = h.page.observe(h.job);
    assert.equal(observed.delivered, true);
    assert.equal(observed.status, "IDLE", "a nested match is neither a later user turn nor an assistant response");
    h.renderAnswer('[STUDIO_RESULT]{"ticket":"race-ticket","status":"SUCCESS"}[/STUDIO_RESULT]');
    h.page.observe(h.job);
    h.advance(2000);
    assert.equal(h.page.observe(h.job).status, "ANSWERED");
  }
});

test("a result template inside the user turn cannot be mistaken for an assistant answer", async () => {
  const h = pageFixture({ headingRole: true });
  h.job.text += '\n[STUDIO_RESULT]{"ticket":"race-ticket","status":"SUCCESS"}[/STUDIO_RESULT]';
  assert.equal((await h.page.send(h.job)).outcome, "SENT");
  h.page.observe(h.job);
  h.advance(2000);
  const observed = h.page.observe(h.job);
  assert.equal(observed.delivered, true);
  assert.equal(observed.status, "IDLE");
  assert.equal(observed.text, undefined);
});

test("page sender rechecks the draft, route and composer after the final authorization round trip", async () => {
  const changes = {
    draft: h => { h.field().value = "The user's changed draft"; },
    route: h => { h.location.href = "https://chatgpt.com/c/another-chat"; },
    composer: h => h.replaceComposer()
  };
  for (const [name, change] of Object.entries(changes)) {
    const h = pageFixture();
    h.hooks.authorize = async count => { if (count === 2) change(h); };
    const receipt = await h.page.send(h.job);
    assert.equal(h.clicks.length, 0, name);
    assert.equal(receipt.outcome, "UNKNOWN", "a draft was already exposed before " + name + " changed");
    if (name === "draft") assert.equal(h.field().value, "The user's changed draft");
  }
});

test("manual submission during the pre-click wait is reconciled instead of reported as definitely unsent", async () => {
  for (const visible of [true, false]) {
    const h = pageFixture();
    h.hooks.beforeTimer = delay => { if (delay === 120 && h.field().value) h.submitManually(visible); };
    const receipt = await h.page.send(h.job);
    assert.equal(h.clicks.length, 0);
    assert.equal(receipt.outcome, visible ? "SENT" : "UNKNOWN");
  }
});

test("handoff sender requires a picker-verified preparation for this ticket", async () => {
  const h = handoffPageFixture();
  assert.equal((await h.page.send(h.job)).outcome, "NOT_SENT");
  assert.equal(h.clicks.length, 0);
  assert.equal(h.field().value, "");
});

test("handoff preparation rejects a route that changes while the picker is being verified", async () => {
  const h = handoffPageFixture();
  h.hooks.configure = async ({ guard }) => {
    assert.equal(await guard(), true);
    h.location.href = h.job.projectUrl.replace(/\/project$/, "/c/another-chat");
  };
  assert.equal((await h.page.prepare(h.job)).status, "UI_CHANGED");
  assert.equal((await h.page.send(h.job)).outcome, "NOT_SENT");
  assert.equal(h.clicks.length, 0);
  assert.equal(h.field().value, "");
});

test("handoff rejects a changed route or nonempty target before editing, including the first authorization wait", async () => {
  for (const timing of ["afterPrepare", "duringAuthorization"]) {
    for (const change of ["emptyRoute", "existingChat", "newUserTurn"]) {
      const h = handoffPageFixture();
      assert.equal((await h.page.prepare(h.job)).status, "READY");
      const mutate = () => {
        if (change !== "newUserTurn") h.location.href = h.job.projectUrl.replace(/\/project$/, "/c/another-chat");
        if (change !== "emptyRoute") h.seedConversation("The user's unrelated existing work");
      };
      if (timing === "afterPrepare") mutate();
      else h.hooks.authorize = async count => { if (count === 1) mutate(); };
      const result = await h.page.send(h.job);
      assert.equal(result.outcome, "NOT_SENT", timing + ": " + change);
      assert.equal(h.clicks.length, 0, timing + ": " + change);
      assert.equal(h.field().value, "", timing + ": " + change);
    }
  }
});

test("handoff rechecks its prepared route and empty target after final authorization before clicking", async () => {
  for (const change of ["emptyRoute", "existingChat", "newUserTurn"]) {
    const h = handoffPageFixture();
    assert.equal((await h.page.prepare(h.job)).status, "READY");
    h.hooks.authorize = async count => {
      if (count !== 2) return;
      if (change !== "newUserTurn") h.location.href = h.job.projectUrl.replace(/\/project$/, "/c/another-chat");
      if (change !== "emptyRoute") h.seedConversation("The user's unrelated existing work");
    };
    const result = await h.page.send(h.job);
    assert.equal(h.clicks.length, 0, change);
    assert.equal(result.outcome, "UNKNOWN", change);
    assert.equal(h.field().value, h.job.text, "the already exposed draft is preserved");
  }
});

test("handoff accepts its exact receipt after the click creates a permanent URL in the same project", async () => {
  const h = handoffPageFixture();
  assert.equal((await h.page.prepare(h.job)).status, "READY");
  const createdUrl = h.job.projectUrl.replace(/\/project$/, "/c/created-by-send");
  h.hooks.afterClick = () => { h.location.href = createdUrl; };
  const result = await h.page.send(h.job);
  assert.equal(h.clicks.length, 1);
  assert.equal(h.clicks[0].url, h.job.url);
  assert.equal(result.outcome, "SENT");
  assert.equal(result.url, createdUrl);
  assert.equal(h.page.observe(h.job).delivered, true);
});

test("handoff reconciles manual submission during final authorization without another click", async () => {
  for (const visible of [true, false]) {
    const h = handoffPageFixture();
    assert.equal((await h.page.prepare(h.job)).status, "READY");
    h.hooks.authorize = async count => {
      if (count !== 2) return;
      h.submitManually(visible);
      h.location.href = h.job.projectUrl.replace(/\/project$/, "/c/created-manually");
    };
    const result = await h.page.send(h.job);
    assert.equal(h.clicks.length, 0);
    assert.equal(result.outcome, visible ? "SENT" : "UNKNOWN");
  }
});

test("an interrupted assistant turn cannot become answered merely because its result marker is stable", () => {
  const h = pageFixture();
  h.hooks.interrupted = true;
  h.renderAnswer('[STUDIO_RESULT]{"ticket":"race-ticket","status":"SUCCESS"}[/STUDIO_RESULT]');
  assert.equal(h.page.observe(h.job).status, "INTERRUPTED");
  h.advance(2000);
  assert.equal(h.page.observe(h.job).status, "INTERRUPTED");
});

test("the same ticket attaches after hydration, follows a replacement page root and retires its heartbeat", async () => {
  const h = pageFixture();
  h.detachRoot();
  assert.equal(h.page.observe(h.job).status, "LOADING");
  assert.equal(h.observers.length, 0);
  h.attachRoot();
  h.page.observe(h.job);
  assert.equal(h.observers.length, 1);
  assert.equal(h.observers[0].target, h.root());
  assert.equal(h.intervals.size, 1);
  h.attachRoot();
  h.page.observe(h.job);
  assert.equal(h.observers.length, 2);
  assert.equal(h.observers[0].disconnected, true);
  assert.equal(h.observers[1].target, h.root());
  assert.equal(h.intervals.size, 1);
  h.hooks.retired = true;
  await h.flush();
  assert.equal(h.observers[1].disconnected, true);
  assert.equal(h.intervals.size, 0);
});


test("global stop commits while a native preparation is still pending", { timeout: 3000 }, async () => {
  const entered = deferred(), release = deferred();
  const h = runnerFixture(async () => { entered.resolve(); await release.promise; });
  await h.runner.start("race");
  const pending = h.runner.tick(); await entered.promise;
  try {
    await h.runner.stopAll();
    const view = await h.store.run({ type: "pipeline/view", pipelineId: "race" });
    assert.equal(view.globalStopped, true);
    assert.equal(view.state.pipelines[0].status, "STOPPED");
    await h.create().tick();
    assert.equal(h.sent.length, 0);
  } finally { release.resolve(); await pending; }
  assert.equal(h.sent.length, 0, "the late native continuation must stay revoked");
});


test("a pause and resume during preparation cannot authorize the old continuation", async () => {
  const entered = deferred(), release = deferred();
  const h = runnerFixture(async () => { entered.resolve(); await release.promise; });
  await h.runner.start("race");
  const pending = h.runner.tick(); await entered.promise;
  for (const status of ["PAUSED", "READY"]) await h.store.run({ type: "pipeline/control", pipelineId: "race", status, confirmed: true });
  release.resolve(); await pending;
  assert.equal(h.sent.length, 0, "READY does not revive a preparation from before the pause");
  await h.create().tick();
  assert.equal(h.sent.length, 1, "a new preparation may reuse the unsent reservation");
  assert.equal(h.state().pipelines[0].agents.author.used, 1);
});


test("page reload rechecks authorization, route and manual draft after the message round trip", async () => {
  for (const change of ["none", "stop", "draft", "route"]) {
    const h = pageFixture(); h.job.controlKey = "captured-control";
    h.hooks.prepareAuthorize = async request => {
      assert.equal(request.operation, "RELOAD");
      assert.equal(request.controlKey, "captured-control");
      if (change === "stop") h.hooks.allowed = false;
      if (change === "draft") h.field().value = "Manual input";
      if (change === "route") h.location.href = "https://chatgpt.com/c/other";
    };
    assert.equal(await h.page.reload(h.job), change === "none");
    assert.equal(h.reloads.length, change === "none" ? 1 : 0);
    if (change === "draft") assert.equal(h.field().value, "Manual input");
  }
});


test("a manual turn during native preparation remains explicit through verification and picker errors", async () => {
  for (const path of ["verified", "primary-error", "fallback-error"]) {
    const h = pageFixture(); h.seedConversation("Existing decision");
    Object.assign(h.job, { expected: { ...h.job.selected, fallback: { model: "fallback-model", effort: "high" } }, deadline: 200000 });
    let calls = 0;
    h.hooks.configure = async ({ guard }) => {
      if (++calls === 1 && path === "fallback-error") throw new Error("PREFERRED_UNAVAILABLE");
      assert.equal(await guard(), true);
      h.seedConversation("User's newer decision");
      if (path !== "verified") {
        assert.equal(await guard(), false);
        throw new Error("CHECK_REQUIRED");
      }
    };
    assert.equal((await h.page.prepare(h.job)).status, "MANUAL_INPUT", path);
    assert.equal(h.field().value, "");
  }
});

test("a manual turn during Page preparation pauses later Runner ticks until explicit continuation", async () => {
  const native = pageFixture();
  let inject = true, preparations = 0;
  const h = runnerFixture(job => {
    native.advance(h.now() - native.now());
    return native.page.prepare({ ...job, deadline: 200000 });
  });
  native.hooks.configure = async ({ guard }) => {
    preparations++;
    if (!await guard()) throw new Error("CHECK_REQUIRED");
  };
  native.hooks.prepareAuthorize = async message => {
    if (inject) { native.seedConversation("User's newer decision"); inject = false; }
    native.hooks.allowed = await h.runner.authorize(message.ticket, message.url, message.operation, message.controlKey);
  };
  await h.runner.start("race"); await h.runner.tick();
  const before = h.state().pipelines[0], ticket = before.runs.task.ticket;
  assert.equal(before.runs.task.status, "RESERVED");
  assert.equal(before.agents.author.used, 1);
  assert.equal(native.field().value, "", "the manual turn is already submitted and the native composer is idle");
  const resumed = h.create();
  await resumed.tick(); await resumed.tick();
  assert.equal(h.sent.length, 0, "an idle chat must not implicitly resume after the detected user turn");
  assert.equal(h.state().pipelines[0].agents.author.status, "PAUSED");
  assert.equal(preparations, 1, "later ticks cannot replace the interrupted preparation's user-turn baseline");
  await h.store.run({ type: "pipeline/control", pipelineId: "race", agent: "author", status: "READY", confirmed: true });
  await resumed.tick(); await resumed.tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].ticket, ticket);
  assert.equal(h.state().pipelines[0].agents.author.used, 1, "explicit continuation reuses the unsent reservation's single charge");
});


test("preparation distinguishes manual content from route, control and same-content DOM changes", async () => {
  for (const change of ["route", "control", "same-content DOM"]) {
    const h = pageFixture(); h.seedConversation("Existing decision");
    Object.assign(h.job, { expected: h.job.selected, deadline: 200000 });
    h.hooks.configure = async ({ guard }) => {
      assert.equal(await guard(), true);
      if (change === "route") { h.location.href = "https://chatgpt.com/c/other"; h.seedConversation("Another chat's message"); }
      if (change === "same-content DOM") h.replaceUser();
      if (change === "control") { h.hooks.allowed = false; assert.equal(await guard(), false); throw new Error("CHECK_REQUIRED"); }
    };
    assert.equal((await h.page.prepare(h.job)).status, change === "control" ? "CHECK_REQUIRED" : "UI_CHANGED", change);
  }
});
