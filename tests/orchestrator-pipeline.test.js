"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { runInNewContext } = require("node:vm");
const Core = require("../orchestrator/core.js");

function storageRoundTrip(value) {
  return JSON.parse(JSON.stringify(value, (key, entry) => {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      return Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]]));
    }
    return entry;
  }));
}

function plan() {
  return {
    id: "demo", name: "Demo", concurrency: 3,
    agents: ["author", "verify", "operations"].map(id => ({ id, name: id, url: `https://chatgpt.com/c/${id}`, budget: 12 })),
    steps: [
      { id: "first", agent: "author", group: "research", prompt: "First" },
      { id: "second", agent: "verify", group: "research", needs: [{ step: "first" }], prompt: "Second" },
      { id: "parallel", agent: "operations", group: "operations", source: "AI", reference: "https://chatgpt.com/space/page_operations" },
      { id: "join", agent: "author", needs: [{ step: "second" }, { step: "parallel" }], events: ["review-ready"], prompt: "Join" },
      { id: "repair", agent: "verify", needs: [{ step: "second", on: "FAILURE" }], prompt: "Repair" }
    ]
  };
}

function runner(config = plan(), { activate = true } = {}) {
  let state, time = 1000;
  function run(type, fields = {}) {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: config.id, now: time, ...fields });
    state = storageRoundTrip(result.state);
    return result;
  }
  run("add", { plan: config, confirmed: true });
  if (activate) run("control", { status: "READY", confirmed: true });
  function reserve(step, extra = {}) {
    return run("reserve", { step, revision: 1, confirmed: true, ...extra }).ticket;
  }
  function send(ticket, extra = {}) {
    const observation = { bindingKey: ticket, observedAt: time, status: "READY", chatType: "REGULAR", model: "model-fixture", effort: "standard" };
    run("begin", { ticket, observation, confirmed: true });
    run("delivery", { ticket, outcome: "SENT", proof: "Visible outgoing turn", confirmed: true });
    if (extra.result) run("result", { ticket, outcome: extra.result, proof: "Verified result", confirmed: true });
  }
  return { run, reserve, send, snapshot: () => state, advance: ms => { time += ms; } };
}

test("one graph supports sequential, parallel and event-driven work without a project or Space", () => {
  const { run, reserve, send } = runner();
  assert.deepEqual(run("view").ready, ["first", "parallel"]);
  const first = reserve("first");
  const parallel = reserve("parallel");
  assert.throws(() => reserve("first"), /bereit|Reservier/i);
  send(first);
  assert.deepEqual(run("view").ready, []);
  run("result", { ticket: first, outcome: "SUCCESS", proof: "Verified result", confirmed: true });
  const second = reserve("second");
  send(second, { result: "SUCCESS" });
  send(parallel, { result: "SUCCESS" });
  assert.deepEqual(run("view").ready, []);
  run("event", { event: "review-ready", confirmed: true });
  assert.deepEqual(run("view").ready, ["join"]);
});

test("unknown send survives persistence and blocks a replacement without stopping another group", () => {
  const { run, reserve, send } = runner();
  const first = reserve("first");
  run("begin", { ticket: first, observation: { bindingKey: first, observedAt: 1000, status: "READY", chatType: "REGULAR", model: "model-fixture", effort: "standard" }, confirmed: true });
  run("delivery", { ticket: first, outcome: "UNKNOWN", confirmed: true });
  assert.deepEqual(run("view").ready, ["parallel"]);
  assert.throws(() => run("begin", { ticket: first, confirmed: true }), /Reservier|Zustellung/i);
  send(reserve("parallel"), { result: "SUCCESS" });
  assert.throws(() => run("update", { confirmed: true, revision: 1, plan: { ...plan(), steps: plan().steps.slice(1) } }), /Abhängigkeit|ungeklärt|Vorgang/i);
  run("delivery", { ticket: first, outcome: "SENT", proof: "Original turn recovered", confirmed: true });
  run("result", { ticket: first, outcome: "SUCCESS", proof: "Original result", confirmed: true });
  assert.deepEqual(run("view").ready, ["second"]);
});

test("a failed step triggers only its error branch and a plan update preserves receipts", () => {
  const { run, reserve, send } = runner();
  send(reserve("first"), { result: "SUCCESS" });
  send(reserve("second"), { result: "FAILURE" });
  assert.deepEqual(run("view").ready, ["parallel", "repair"]);
  const replacement = plan();
  replacement.steps.at(-1).prompt = "Refined repair";
  assert.deepEqual(run("preview", { revision: 1, plan: replacement }).changes.steps, ["repair"]);
  run("update", { revision: 1, plan: replacement, confirmed: true });
  assert.throws(() => reserve("repair"), /veraltet/i);
  assert.deepEqual(run("view").ready, ["parallel", "repair"]);
  reserve("repair", { revision: 2 });
});

test("cycles and missing prerequisites fail preflight", () => {
  const config = plan();
  config.steps[0].needs = [{ step: "join" }];
  assert.throws(() => runner(config), /Zyklus/i);
  config.steps[0].needs = [{ step: "missing" }];
  assert.throws(() => runner(config), /Abhängigkeit/i);
});

test("a confirmed AI preference change invalidates the previously selected effort of a reserved step", () => {
  const config = plan();
  config.preferences = { effort: "medium", model: "fixture-model" };
  const { run, reserve } = runner(config);
  const ticket = reserve("first");
  config.steps[0].preferences = { effort: "high" };
  run("update", { revision: 1, plan: config, origin: "AI", confirmed: true });
  assert.equal(run("view").steps[0].expected.effort, "high");
  const observation = { bindingKey: ticket, observedAt: 1000, status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "medium" };
  assert.throws(() => run("begin", { ticket, observation, confirmed: true }), /EFFORT_MISMATCH/);
  run("begin", { ticket, observation: { ...observation, effort: "high" }, confirmed: true });
});

test("simulated days of bounded retries and restarts keep compact outcomes and no live reservations", () => {
  const count = 48;
  const config = {
    id: "overnight", agents: [{ id: "solo", url: "https://chatgpt.com/c/fixture-overnight", budget: count * 2 }],
    steps: Array.from({ length: count }, (_, index) => ({
      id: "step-" + index, agent: "solo", prompt: "Fixture", maxAttempts: 2,
      needs: index ? [{ step: "step-" + (index - 1) }] : []
    }))
  };
  const { run, reserve, snapshot } = runner(config);
  let now = 1000;
  for (const [index, step] of config.steps.entries()) {
    const ticket = reserve(step.id, { now });
    const observe = id => ({ bindingKey: id, observedAt: now, status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "standard" });
    run("begin", { ticket, observation: observe(ticket), now, confirmed: true });
    let active = ticket;
    if (index % 2 === 0) {
      now += 60 * 60 * 1000;
      run("watch", { ticket, observation: { observedAt: now, status: "INTERRUPTED" }, now, confirmed: true });
      assert.deepEqual(run("view", { now }).ready, []);
      run("delivery", { ticket, outcome: "NOT_SENT", proof: "Verified no outgoing turn", now, confirmed: true });
      now += 6000;
      active = reserve(step.id, { now });
      run("begin", { ticket: active, observation: observe(active), now, confirmed: true });
    }
    run("delivery", { ticket: active, outcome: "SENT", proof: "Verified outgoing turn", now, confirmed: true });
    now += 6 * 60 * 60 * 1000;
    run("result", { ticket: active, outcome: "SUCCESS", proof: "Verified result", now, confirmed: true });
  }
  const saved = snapshot().pipelines[0];
  assert.equal(Object.keys(saved.runs).length, count);
  assert.ok(Object.values(saved.runs).every(run => run.status === "SUCCESS"));
  assert.equal(saved.agents.solo.used, count * 1.5);
  assert.ok(now > 12 * 24 * 60 * 60 * 1000);
  assert.deepEqual(run("view", { now }).ready, []);
});


test("validation accepts planned NEW chats without creating identity or mutating saved state", () => {
  const config = plan();
  config.agents[0].target = { kind: "NEW" };
  config.agents[1].target = { kind: "NEW", projectName: "Planned project" };
  const saved = runner().snapshot();
  const original = structuredClone(saved);
  const input = structuredClone(config);
  const checked = Core.apply(saved, { type: "pipeline/validate", plan: config, now: 1000 });
  assert.deepEqual(checked.state, original);
  assert.deepEqual(saved, original);
  assert.deepEqual(config, input);
  assert.equal(checked.issues.some(issue => issue.severity === "ERROR"), false);
  assert.equal(checked.issues.filter(issue => issue.code === "CHAT_CREATION_PENDING").length, 2);
  const added = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }).state;
  for (const agent of added.pipelines[0].plan.agents.slice(0, 2)) {
    assert.equal(agent.target.kind, "NEW");
    assert.equal(agent.url, undefined);
    assert.equal(agent.chatId, undefined);
    assert.equal(agent.binding?.url, undefined);
  }
});

test("legacy URL bindings migrate at load, add, preview, update and restore through the same normalization", () => {
  const config = plan();
  const h = runner(config);
  const normalized = h.run("view").config;
  assert.deepEqual(normalized.agents[0].target, { kind: "EXISTING", url: config.agents[0].url });
  assert.deepEqual(normalized.agents[0].binding, { url: config.agents[0].url });
  assert.equal(normalized.agents[0].chatId, "author");
  assert.equal(normalized.steps[0].action, "SEND");
  const legacy = h.snapshot();
  for (const agent of legacy.pipelines[0].plan.agents) { delete agent.target; delete agent.binding; }
  const loaded = Core.apply(legacy, { type: "read" }).state.pipelines[0].plan;
  assert.deepEqual(loaded, normalized);
  assert.deepEqual(h.run("preview", { revision: 1, plan: config }).changes.agents, []);
  h.run("update", { revision: 1, plan: config, confirmed: true });
  const backup = h.run("export").backup;
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 }).state;
  assert.deepEqual(restored.pipelines[0].plan, normalized);
});

test("structural validation returns useful error paths for targets, dependencies, groups and delegates", () => {
  for (const [change, code, path] of [
    [config => { config.agents[0].target = { kind: "EXISTING" }; }, "INVALID_TARGET", "agents[0].target.url"],
    [config => { config.agents[0].target = { kind: "EXISTING", url: "https://example.com/c/private" }; }, "INVALID_TARGET", "agents[0].target.url"],
    [config => { config.steps[0].needs = [{ step: "missing" }]; }, "UNKNOWN_DEPENDENCY", "steps[0].needs"],
    [config => { config.groupParents = { research: "outer", outer: "research" }; }, "GROUP_CYCLE", "groupParents"],
    [config => { config.preferences = { approval: { mode: "DELEGATE" } }; }, "MISSING_DELEGATE", "steps[0].preferences.approval.agentId"],
    [config => { config.agents[0].target = { kind: "NEW", projectUrl: "https://chatgpt.com/g/g-p-demo/project", projectName: "Another project" }; }, "CONFLICTING_PROJECT", "agents[0].target"],
    [config => { config.groupPreferences = JSON.parse('{"__proto__":{"autoHandoff":true}}'); }, "INVALID_PLAN", "groupPreferences"]
  ]) {
    const config = plan();
    change(config);
    const before = structuredClone(config);
    const result = Core.apply(undefined, { type: "pipeline/validate", plan: config, now: 1000 });
    assert.ok(result.issues.some(issue => issue.severity === "ERROR" && issue.code === code && issue.path === path), JSON.stringify(result.issues));
    assert.ok(result.issues.every(issue => typeof issue.message === "string" && issue.message.length));
    assert.deepEqual(config, before);
    assert.deepEqual(result.state, { projects: [] });
    assert.throws(() => Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }));
  }
  assert.equal({}.autoHandoff, undefined);
});

test("OBSERVE can select the current or next completed answer while SEND still requires a source", () => {
  const config = plan();
  delete config.steps[0].prompt;
  config.steps[0].action = "OBSERVE";
  let result = Core.apply(undefined, { type: "pipeline/validate", plan: config, now: 1000 });
  assert.equal(result.issues.some(issue => issue.severity === "ERROR"), false);
  let saved = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }).state;
  assert.equal(saved.pipelines[0].plan.steps[0].observeWhen, "NEXT_COMPLETED");
  config.steps[0].observeWhen = "CURRENT_COMPLETED";
  saved = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }).state;
  assert.equal(saved.pipelines[0].plan.steps[0].observeWhen, "CURRENT_COMPLETED");
  config.steps[0].action = "SEND";
  delete config.steps[0].observeWhen;
  result = Core.apply(undefined, { type: "pipeline/validate", plan: config, now: 1000 });
  assert.ok(result.issues.some(issue => issue.severity === "ERROR" && issue.code === "MISSING_SOURCE"));
});

test("one effective settings projection includes globals, nested groups, agent, step and nested locks", () => {
  const config = plan();
  config.preferences = { execution: "MANUAL", approval: { mode: "DELEGATE", agentId: "verify", includeVisibleThinking: true }, recovery: { reload: true, maxReloads: 5 } };
  config.groupParents = { research: "outer" };
  config.groupPreferences = { outer: { delayMs: 200, recovery: { maxReloads: 3 } }, research: { execution: "AUTO", delayMs: 100 } };
  config.agents[0].preferences = { autoHandoff: false, approval: { includeVisibleThinking: false } };
  config.steps[0].preferences = { delayMs: 0, recovery: { maxReloads: 0 } };
  config.lockedPreferences = { approval: { includeVisibleThinking: false }, recovery: { reload: false } };
  const h = runner(config);
  h.run("preferences", { confirmed: true, preferences: { autoHandoff: true, resumeOnRestart: true }, lockedPreferences: { approval: { mode: "MANUAL" }, recovery: { maxReloads: 0 } } });
  const row = h.run("view").steps[0];
  assert.equal(row.execution, "AUTO");
  assert.equal(row.expected.execution, row.execution);
  assert.equal(row.expected.delayMs, 0);
  assert.equal(row.expected.autoHandoff, false);
  assert.equal(row.expected.resumeOnRestart, true);
  assert.deepEqual(row.expected.recovery, { reload: false, maxReloads: 0 });
  assert.deepEqual(row.expected.approval, { mode: "MANUAL", agentId: "verify", includeVisibleThinking: false });
});


test("workflow and global ceilings combine restrictively while AI changes cannot grant new automation or NEW destinations", () => {
  const config = plan();
  config.preferences = { autoHandoff: true, resumeOnRestart: true, recovery: { reload: true, maxReloads: 8 }, approval: { mode: "ALLOW", includeVisibleThinking: true } };
  config.lockedPreferences = { autoHandoff: false, recovery: { maxReloads: 1 }, approval: { mode: "MANUAL" } };
  const h = runner(config);
  h.run("preferences", { confirmed: true, lockedPreferences: { autoHandoff: true, recovery: { maxReloads: 5 }, approval: { mode: "ALLOW" } } });
  const effective = h.run("view").steps[0].expected;
  assert.equal(effective.autoHandoff, false);
  assert.equal(effective.recovery.maxReloads, 1);
  assert.equal(effective.approval.mode, "MANUAL");
  for (const settings of [
    { autoHandoff: true }, { resumeOnRestart: true }, { approval: { mode: "ALLOW" } },
    { approval: { mode: "DENY" } }, { approval: { mode: "DELEGATE", agentId: "verify" } },
    { approval: { includeVisibleThinking: true } }, { recovery: { reload: true, maxReloads: 1 } }
  ]) {
    const guarded = runner();
    const proposal = guarded.run("view").config;
    proposal.steps[0].preferences = settings;
    assert.throws(() => guarded.run("update", { confirmed: true, revision: 1, origin: "AI", plan: proposal }), /Berechtigung|Ausführungsrahmen/);
    assert.equal(guarded.run("view").revision, 1);
  }
  const planned = plan();
  planned.agents[0].target = { kind: "NEW", projectName: "Authorized project" };
  const pending = runner(planned);
  const proposal = pending.run("view").config;
  proposal.agents[0].target.projectName = "Unapproved project";
  assert.throws(() => pending.run("update", { confirmed: true, revision: 1, origin: "AI", plan: proposal }), /Chatziel|Ausführungsrahmen/);
});

test("temporary and project intent remains pending and cannot manufacture a durable temporary chat URL", () => {
  const config = plan();
  config.agents[0].target = { kind: "NEW", projectName: "Planned project" };
  config.agents[0].preferences = { chatType: "TEMPORARY", temporaryPersonalization: "UNPERSONALIZED", helperChatType: "TEMPORARY",
    helperTemporaryPersonalization: "PERSONALIZED", helperDisposition: "REUSE" };
  config.agents[0].binding = { tabId: 0, documentId: "document-a", visitId: "visit-a" };
  const h = runner(config);
  const view = h.run("view");
  assert.equal(view.config.agents[0].url, undefined);
  assert.equal(view.config.agents[0].chatId, undefined);
  assert.deepEqual(view.config.agents[0].binding, { tabId: 0, documentId: "document-a", visitId: "visit-a" });
  assert.equal(view.steps[0].expected.temporaryPersonalization, "UNPERSONALIZED");
  assert.equal(view.steps[0].expected.helperTemporaryPersonalization, "PERSONALIZED");
  assert.ok(!view.ready.includes("first"));
  assert.throws(() => h.reserve("first"), /bereit/);
  assert.equal(h.run("view").metrics.reserved, 0);
  config.agents[0].binding.url = "https://chatgpt.com/c/pretend-temporary";
  assert.ok(Core.apply(undefined, { type: "pipeline/validate", plan: config, now: 1000 }).issues.some(issue => issue.code === "INVALID_BINDING"));
});

test("OBSERVE never enters the existing send reservation path", () => {
  const config = plan();
  config.steps[0].action = "OBSERVE";
  delete config.steps[0].prompt;
  const h = runner(config);
  assert.ok(!h.run("view").ready.includes("first"));
  assert.throws(() => h.reserve("first"), /bereit/);
  assert.equal(h.run("view").metrics.reserved, 0);
  config.agents[0].target = { kind: "NEW" };
  assert.ok(Core.apply(undefined, { type: "pipeline/validate", plan: config, now: 1000 }).issues.some(issue => issue.code === "OBSERVE_REQUIRES_BINDING"));
});

test("legacy URL edits, explicit target edits and rollback keep one binding projection", () => {
  const h = runner();
  h.run("control", { agent: "author", status: "PAUSED", confirmed: true });
  let next = h.run("view").config;
  next.agents[0].url = "https://chatgpt.com/c/replacement";
  h.run("update", { revision: 1, plan: next, confirmed: true });
  let agent = h.run("view").config.agents[0];
  assert.deepEqual(agent.target, { kind: "EXISTING", url: "https://chatgpt.com/c/replacement" });
  assert.deepEqual(agent.binding, { url: "https://chatgpt.com/c/replacement" });
  assert.equal(agent.chatId, "replacement");
  h.run("rollback", { revision: 2, confirmed: true });
  assert.deepEqual(h.run("view").config.agents[0], agent);
  next = h.run("view").config;
  next.agents[0].target = { kind: "NEW" };
  h.run("update", { revision: 3, plan: next, confirmed: true });
  agent = h.run("view").config.agents[0];
  assert.equal(agent.binding, undefined);
  assert.equal(agent.url, undefined);
  assert.equal(agent.chatId, undefined);
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup: h.run("export").backup, confirmed: true, now: 1000 }).state;
  assert.deepEqual(restored.pipelines[0].plan.agents[0], agent);
});

test("invalid global delegate configuration is rejected before it can poison saved plans", () => {
  const h = runner();
  const before = h.snapshot();
  assert.throws(() => h.run("preferences", { confirmed: true, preferences: { approval: { mode: "DELEGATE", agentId: "missing" } } }), /Agenten/);
  assert.deepEqual(h.snapshot(), before);
});


test("a persisted OBSERVE action cannot recover or begin an old send reservation", () => {
  const h = runner();
  const ticket = h.reserve("first");
  const saved = h.snapshot();
  saved.pipelines[0].plan.steps[0].action = "OBSERVE";
  const view = Core.apply(saved, { type: "pipeline/view", pipelineId: "demo", includeReservedDrafts: true, now: 1000 });
  assert.deepEqual(view.reservedDrafts, []);
  assert.throws(() => Core.apply(saved, { type: "pipeline/begin", pipelineId: "demo", ticket, confirmed: true, now: 1000,
    observation: { status: "READY", chatType: "REGULAR", bindingKey: ticket, observedAt: 1000, model: "fixture", effort: "standard" } }), /nicht zur Zustellung/);
});

test("planned targets do not claim a physical chat and configured physical chats may be shared", () => {
  const config = plan();
  config.agents.forEach(agent => { agent.target = { kind: "NEW" }; });
  const h = runner(config);
  const second = structuredClone(config);
  second.id = "another";
  h.run("add", { plan: second, confirmed: true });
  const existing = plan();
  existing.id = "existing";
  h.run("add", { plan: existing, confirmed: true });
  existing.id = "duplicate";
  const checked = h.run("validate", { plan: existing });
  assert.equal(checked.issues.some(issue => issue.severity === "ERROR"), false);
  h.run("add", { plan: existing, confirmed: true });
  const repeated = plan();
  repeated.agents[1].url = repeated.agents[0].url;
  assert.equal(Core.apply(undefined, { type: "pipeline/validate", plan: repeated, now: 1000 }).issues.some(issue => issue.severity === "ERROR"), false);
});


test("reusing a NEW authoring plan never promotes its legacy URL into an observed binding", () => {
  const config = plan();
  config.agents[0].target = { kind: "NEW" };
  const h = runner(config);
  assert.equal(h.run("validate", { plan: config }).issues.some(issue => issue.severity === "ERROR"), false);
  h.run("update", { confirmed: true, revision: 1, plan: config });
  const agent = h.run("view").config.agents[0];
  assert.deepEqual(agent.target, { kind: "NEW" });
  assert.equal(agent.binding, undefined);
  assert.equal(agent.chatId, undefined);
  assert.equal(agent.url, undefined);
});

test("an AI edit cannot turn an observation into a send step", () => {
  const config = plan();
  config.steps[0].action = "OBSERVE";
  const h = runner(config);
  const proposal = h.run("view").config;
  proposal.steps[0].action = "SEND";
  delete proposal.steps[0].observeWhen;
  assert.throws(() => h.run("update", { confirmed: true, origin: "AI", revision: 1, plan: proposal }), /Beobachtung|Berechtigung/);
});

for (const retainObservation of [false, true]) {
  test(`AI cannot ${retainObservation ? "add SEND beside" : "replace"} an observation-only chat under a new step ID`, () => {
    const config = plan();
    config.steps = [{ id: "observe", agent: "author", action: "OBSERVE" }];
    const h = runner(config);
    const proposal = h.run("view").config;
    if (!retainObservation) proposal.steps = [];
    proposal.steps.push({ id: "new-send", agent: "author", action: "SEND", prompt: "Unapproved message" });
    assert.throws(() => h.run("update", { confirmed: true, origin: "AI", revision: 1, plan: proposal }), /Berechtigung|Beobachtung|Senden/);
    const unchanged = h.run("view");
    assert.equal(unchanged.revision, 1);
    assert.deepEqual(unchanged.config.steps.map(step => step.id), ["observe"]);
    assert.equal(unchanged.metrics.reserved, 0);
  });
}

test("AI can add new work to a chat already authorized to SEND", () => {
  const config = plan();
  config.steps = [{ id: "original", agent: "author", action: "SEND", prompt: "Authorized work" }];
  const h = runner(config);
  const proposal = h.run("view").config;
  proposal.steps.push({ id: "additional", agent: "author", action: "SEND", prompt: "Additional authorized work" });
  h.run("update", { confirmed: true, origin: "AI", revision: 1, plan: proposal });
  assert.ok(h.run("view").ready.includes("additional"));
  const ticket = h.reserve("additional", { revision: 2 });
  assert.equal(JSON.parse(ticket)[2], "additional");
  assert.equal(h.run("view").metrics.reserved, 1);
});

test("an idle paused EXISTING chat can become NEW beside another unbound NEW target", () => {
  const config = plan();
  config.agents[1].target = { kind: "NEW" };
  const h = runner(config);
  const proposal = h.run("view").config;
  proposal.agents[0].target = { kind: "NEW" };
  assert.equal(h.run("validate", { plan: proposal }).issues.some(issue => issue.severity === "ERROR"), false);
  assert.throws(() => h.run("update", { confirmed: true, revision: 1, plan: proposal }), /Pausiere/);
  h.run("control", { agent: "author", status: "PAUSED", confirmed: true });
  const duplicate = structuredClone(proposal);
  duplicate.agents[0].target = { kind: "EXISTING", url: config.agents[2].url };
  assert.ok(h.run("preview", { revision: 1, plan: duplicate }).changes.agents.includes("author"));
  h.run("update", { confirmed: true, revision: 1, plan: proposal });
  const view = h.run("view");
  assert.equal(view.revision, 2);
  for (const agent of view.config.agents.slice(0, 2)) {
    assert.deepEqual(agent.target, { kind: "NEW" });
    assert.equal(agent.binding, undefined);
    assert.equal(agent.chatId, undefined);
  }
  assert.equal(view.metrics.reserved, 0);
  assert.deepEqual(h.snapshot().pipelines[0].retired, ["author"]);

  const active = runner(config);
  const ticket = active.reserve("first");
  active.run("control", { agent: "author", status: "PAUSED", confirmed: true });
  const busyProposal = active.run("view").config;
  busyProposal.agents[0].target = { kind: "NEW" };
  assert.throws(() => active.run("update", { confirmed: true, revision: 1, plan: busyProposal }), /Checkpoint/);
  assert.equal(active.run("view").steps[0].ticket, ticket);
  assert.equal(active.run("view").metrics.reserved, 1);
});


test("explicit finite repeats above 32 and optional execution limits survive normalization", () => {
  const config = plan();
  config.repeat = 40;
  config.concurrency = null;
  config.groupRepeats = { research: null };
  config.groupLimits = { research: null };
  config.steps[0].repeat = 40;
  delete config.agents[0].budget;
  config.agents[1].budget = null;
  const h = runner(config);
  const view = h.run("view");
  assert.equal(view.config.repeat, 40);
  assert.equal(view.config.steps[0].repeat, 40);
  assert.equal(view.config.groupRepeats.research, null);
  assert.equal(view.config.groupLimits.research, null);
  assert.equal(view.config.concurrency, null);
  assert.deepEqual(view.config.agents.map(agent => agent.budget), [null, null, 12]);
  assert.equal(view.budgetRemaining, null);
});

test("an explicitly unlimited step passes 32 successful rounds and stops on its configured result route", () => {
  const config = plan();
  config.steps = [{ id: "one", agent: "author", prompt: "Continue", repeat: null, repeatWhile: "continue" }];
  config.agents[0].budget = null;
  const h = runner(config);
  let first;
  for (let i = 0; i < 35; i += 1) {
    const ticket = h.reserve("one");
    first ??= ticket;
    h.send(ticket);
    h.run("result", { ticket, outcome: "SUCCESS", proof: "fixture", output: { route: "continue" }, confirmed: true });
  }
  assert.deepEqual(h.run("view").ready, ["one"]);
  assert.equal(h.run("view").steps[0].iteration, 36);
  assert.throws(() => h.run("result", { ticket: first, outcome: "SUCCESS", proof: "stale", confirmed: true }), /veraltet/);
  const last = h.reserve("one");
  h.send(last);
  h.run("result", { ticket: last, outcome: "SUCCESS", proof: "fixture", output: { route: "stop" }, confirmed: true });
  assert.deepEqual(h.run("view").ready, []);
  assert.equal(h.run("view").metrics.reserved, 36);
});

test("a finite budget stops an unlimited successful loop after exactly two sends", () => {
  const config = plan();
  config.steps = [{ id: "one", agent: "author", prompt: "Continue", repeat: null }];
  config.agents = [{ ...config.agents[0], budget: 2 }];
  const h = runner(config);
  for (let i = 0; i < 2; i += 1) h.send(h.reserve("one"), { result: "SUCCESS" });
  const view = h.run("view");
  assert.deepEqual(view.ready, []);
  assert.equal(view.budgetRemaining, 0);
  assert.equal(view.metrics.reserved, 2);
  assert.match(view.steps[0].repeatStop, /Budget/);
});


for (const observeWhen of ["NEXT_COMPLETED", "CURRENT_COMPLETED"]) test(`OBSERVE ${observeWhen} uses distinct reply identity without a send receipt or budget charge`, () => {
  const config = plan();
  config.agents = [config.agents[0]];
  config.agents[0].budget = 1;
  config.steps = [{ id: "read", agent: "author", action: "OBSERVE", observeWhen, repeat: null }];
  const h = runner(config);
  assert.deepEqual(h.run("view").ready, []);
  assert.deepEqual(h.run("view").observeReady, ["read"]);
  assert.throws(() => h.reserve("read"), /bereit/);
  const snapshot = (replyId, replySequence, token, observedAt = 1000) => ({ status: "ANSWERED", observedAt,
    bindingKey: token, replyId, replySequence, proof: "Visible completed reply" });
  const start = () => h.run("observe", { step: "read", revision: 1, confirmed: true,
    observation: snapshot("old", 1, h.run("view").steps[0].physicalKey), output: { text: "Old answer" } });
  const first = start();
  assert.ok(first.observationTicket);
  assert.equal(first.ticket, undefined);
  if (observeWhen === "NEXT_COMPLETED") {
    assert.equal(first.accepted, false);
    assert.equal(h.run("view").steps[0].status, "OBSERVING");
    const old = h.run("observed", { observationTicket: first.observationTicket, confirmed: true,
      observation: snapshot("old", 1, first.observationTicket) });
    assert.equal(old.accepted, false);
    h.run("observed", { observationTicket: first.observationTicket, confirmed: true,
      observation: snapshot("new", 2, first.observationTicket), output: { text: "Next answer" } });
  } else assert.equal(first.accepted, true);
  const state = h.snapshot().pipelines[0];
  assert.equal(state.sequence, 0);
  assert.equal(state.agents.author.used, 0);
  assert.equal(h.run("view").metrics.confirmed, 0);
  assert.equal(h.run("view").metrics.observed, 1);
  const receipt = state.archived[0];
  for (const key of ["ticket", "sentAt", "delivery", "output"]) assert.equal(receipt[key], undefined);
  const second = start();
  assert.equal(second.accepted, false, "an already consumed current reply cannot complete another cycle");
  assert.notEqual(second.observationTicket, first.observationTicket);
  assert.throws(() => h.run("observed", { observationTicket: first.observationTicket, confirmed: true,
    observation: snapshot("new", 2, first.observationTicket) }), /veraltet/);
});


for (const observeWhen of ["CURRENT_COMPLETED", "NEXT_COMPLETED"]) test(`OBSERVE ${observeWhen} preserves the explicit completion approval before releasing its result`, () => {
  const config = plan();
  config.steps = [
    { id: "read", agent: "author", action: "OBSERVE", observeWhen, completion: "APPROVAL" },
    { id: "follow", agent: "verify", promptSources: [{ type: "RESULT", step: "read" }] }
  ];
  const h = runner(config);
  const snapshot = (bindingKey, replySequence) => ({ status: "ANSWERED", bindingKey, observedAt: 1000,
    replyId: `answer-${replySequence}`, replySequence, proof: "Visible completed reply" });
  const armed = h.run("observe", { step: "read", revision: 1, confirmed: true,
    observation: snapshot(h.run("view").steps[0].physicalKey, 1), output: { text: "Candidate answer" } });
  if (observeWhen === "NEXT_COMPLETED") {
    assert.equal(armed.accepted, false);
    assert.throws(() => h.run("result", { observationTicket: armed.observationTicket, outcome: "SUCCESS", proof: "Too early", confirmed: true }));
    assert.equal(h.run("observed", { observationTicket: armed.observationTicket, confirmed: true,
      observation: snapshot(armed.observationTicket, 1) }).accepted, false);
    h.run("observed", { observationTicket: armed.observationTicket, confirmed: true,
      observation: snapshot(armed.observationTicket, 2), output: { text: "Candidate answer" } });
  }
  const pending = h.run("view");
  assert.equal(pending.steps[0].status, "APPROVAL");
  assert.deepEqual(pending.ready, []);
  assert.deepEqual(pending.metrics, { reserved: 0, confirmed: 0, observed: 1, unknown: 0 });
  for (const key of ["ticket", "sentAt", "delivery"]) assert.equal(pending.steps[0][key], undefined);
  assert.throws(() => h.run("begin", { ticket: armed.observationTicket, confirmed: true }), /veraltet/);
  assert.throws(() => h.run("observed", { observationTicket: armed.observationTicket, confirmed: true,
    observation: snapshot(armed.observationTicket, 3) }), /veraltet/);
  assert.throws(() => h.run("result", { observationTicket: armed.observationTicket, outcome: "SUCCESS", proof: "Unconfirmed", confirmed: false }), /Bestätigung/);
  assert.throws(() => h.run("result", { observationTicket: armed.observationTicket + "stale", outcome: "SUCCESS", proof: "Wrong reply", confirmed: true }), /veraltet/);
  h.run("result", { observationTicket: armed.observationTicket, outcome: "SUCCESS", proof: "Explicit completion approval", confirmed: true });
  assert.deepEqual(h.run("view").ready, ["follow"]);
  assert.equal(h.snapshot().pipelines[0].agents.author.used, 0);
  assert.equal(h.run("view").metrics.observed, 1);
  const next = h.run("reserve", { step: "follow", revision: 1, confirmed: true });
  assert.match(next.draft.text, /Candidate answer/);
});


test("step delay starts at the confirmed answer and view polling cannot move it", () => {
  const h = runner({ id: "timed", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [
    { id: "first", agent: "a", prompt: "First" },
    { id: "after", agent: "a", prompt: "After", needs: [{ step: "first" }], delayMs: 5000 }
  ] });
  h.send(h.reserve("first"), { result: "SUCCESS" });
  const saved = h.snapshot();
  const viewAt = now => Core.apply(saved, { type: "pipeline/view", pipelineId: "timed", now });
  assert.equal(viewAt(5999).ready.includes("after"), false);
  assert.equal(viewAt(5999).steps.find(step => step.id === "after").readyAt, 6000);
  assert.equal(viewAt(5999).nextWakeAt, 6000);
  assert.equal(viewAt(6000).ready.includes("after"), true);
  assert.deepEqual(h.snapshot(), saved);
});

test("manual activation owns initial delay and explicit zero overrides inherited delay", () => {
  const config = { id: "activation", preferences: { delayMs: 5000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }, { id: "b", url: "https://chatgpt.com/c/b" }],
    steps: [{ id: "wait", agent: "a", prompt: "Wait" }, { id: "now", agent: "b", prompt: "Now", delayMs: 0 }] };
  let state = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }).state;
  assert.equal(Core.apply(state, { type: "pipeline/view", pipelineId: config.id, now: 8000 }).steps[0].readyAt, undefined);
  state = Core.apply(state, { type: "pipeline/control", pipelineId: config.id, status: "READY", confirmed: true, now: 9000 }).state;
  const view = now => Core.apply(state, { type: "pipeline/view", pipelineId: config.id, now });
  assert.deepEqual(view(13999).ready, ["now"]);
  assert.equal(view(13999).steps[0].readyAt, 14000);
  assert.deepEqual(view(14000).ready, ["wait", "now"]);
});


test("ALL takes the latest prerequisite while ANY keeps its first trigger through restore", () => {
  const h = runner({ id: "joined-time", agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    steps: [
      { id: "one", agent: "a", prompt: "One" }, { id: "two", agent: "b", prompt: "Two" },
      { id: "any", agent: "c", prompt: "Any", join: "ANY", needs: [{ step: "one" }, { step: "two" }], delayMs: 5000 },
      { id: "all", agent: "c", prompt: "All", needs: [{ step: "one" }, { step: "two" }], delayMs: 5000 }
    ] });
  h.send(h.reserve("one"), { result: "SUCCESS" });
  h.advance(2000);
  h.send(h.reserve("two"), { result: "SUCCESS" });
  const view = h.run("view");
  assert.equal(view.steps.find(row => row.id === "any").readyAt, 6000);
  assert.equal(view.steps.find(row => row.id === "all").readyAt, 8000);
  const backup = JSON.parse(JSON.stringify(h.run("export").backup));
  let restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 4000 }).state;
  restored = Core.apply(restored, { type: "pipeline/control", pipelineId: "joined-time", status: "READY", confirmed: true, now: 4000 }).state;
  restored = Core.apply(restored, { type: "pipeline/control", pipelineId: "joined-time", agent: "c", status: "READY", confirmed: true, now: 4000 }).state;
  const resumed = Core.apply(restored, { type: "pipeline/view", pipelineId: "joined-time", now: 6000 });
  assert.deepEqual(resumed.ready, ["any"]);
  assert.equal(resumed.steps.find(row => row.id === "all").readyAt, 8000);
});

test("confirmed events timestamp the delay once and repetition starts a fresh delay", () => {
  const h = runner({ id: "event-time", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [
    { id: "task", agent: "a", prompt: "Task", events: ["go"], delayMs: 5000, repeat: 2 }
  ] });
  h.advance(2000);
  h.run("event", { event: "go", scopes: [h.run("view").steps[0].eventScope], confirmed: true });
  assert.equal(h.run("view").steps[0].readyAt, 8000);
  h.advance(2000);
  h.run("event", { event: "go", scopes: [h.run("view").steps[0].eventScope], confirmed: true });
  assert.equal(h.run("view").steps[0].readyAt, 8000);
  h.advance(3000);
  h.send(h.reserve("task"), { result: "SUCCESS" });
  assert.deepEqual(h.run("view").ready, []);
  assert.deepEqual(h.run("view").steps[0].missingEvents, ["go"]);
  h.advance(1000);
  h.run("event", { event: "go", scopes: [h.run("view").steps[0].eventScope], confirmed: true });
  assert.equal(h.run("view").steps[0].readyAt, 14000);
  h.advance(4999); assert.deepEqual(h.run("view").ready, []);
  h.advance(1); assert.deepEqual(h.run("view").ready, ["task"]);
});

test("delay configuration rejects unsafe duration sums and changed triggers discard old timing", () => {
  const config = { id: "bounds", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [
    { id: "task", agent: "a", prompt: "Task", delayMs: 5000 }
  ] };
  for (const delayMs of [-1, Infinity, NaN, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => runner({ ...config, steps: [{ ...config.steps[0], delayMs }] }), /Zeit|Dauer/i);
  }
  assert.throws(() => runner({ ...config, steps: [{ ...config.steps[0], delayMs: Number.MAX_SAFE_INTEGER }] }), /Zeit|Dauer/i);
  const h = runner(config);
  h.advance(2000);
  h.run("update", { plan: { ...config, steps: [{ ...config.steps[0], events: ["later"] }] }, revision: 1, confirmed: true });
  h.advance(2000);
  h.run("event", { event: "later", confirmed: true });
  assert.equal(h.run("view").steps[0].readyAt, 10000);
});


test("group trigger delay is paid once and group exit waits for the final applicable cycle", () => {
  const h = runner({ id: "group-time", agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    groupRepeats: { source: 2, work: 2 },
    groupTriggers: { work: { needs: [{ group: "source", on: "RESULT", resultStep: "source", equals: "go" }], delayMs: 5000 } },
    steps: [
      { id: "source", agent: "a", group: "source", prompt: "Source" },
      { id: "first", agent: "b", group: "work", prompt: "First" },
      { id: "second", agent: "c", group: "work", prompt: "Second", needs: [{ step: "first" }] },
      { id: "after", agent: "a", group: "after", prompt: "After", needs: [{ group: "work" }] }
    ] });
  const complete = (step, output) => { const ticket = h.reserve(step); h.send(ticket); h.run("result", { ticket, outcome: "SUCCESS", output, proof: "Completed", confirmed: true }); };
  complete("source", { route: "go" });
  assert.deepEqual(h.run("view").ready, ["source"]);
  h.advance(1000); complete("source", { route: "go" });
  assert.equal(h.run("view").steps.find(row => row.id === "first").readyAt, 7000);
  h.advance(4999); assert.deepEqual(h.run("view").ready, []);
  h.advance(1); complete("first");
  assert.deepEqual(h.run("view").ready, ["second"], "the group delay is not restarted for its second member");
  h.advance(1000); complete("second");
  assert.deepEqual(h.run("view").ready, [], "the second group cycle has its own delay and exit remains closed");
  assert.equal(h.run("view").steps.find(row => row.id === "first").readyAt, 13000);
  h.advance(5000); complete("first"); complete("second");
  assert.deepEqual(h.run("view").ready, ["after"]);
});

test("nested group gates share ALL and ANY timing and preserve their latch through restore", () => {
  const h = runner({ id: "nested-time", agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    groupParents: { inner: "outer" }, groupTriggers: {
      outer: { needs: [{ step: "one" }, { step: "two" }], join: "ANY", delayMs: 2000 },
      inner: { needs: [{ step: "one" }, { step: "two" }], join: "ALL", delayMs: 3000 }
    }, steps: [
      { id: "one", agent: "a", group: "sources", prompt: "One" },
      { id: "two", agent: "b", group: "sources", prompt: "Two" },
      { id: "inside", agent: "c", group: "inner", prompt: "Inside", delayMs: 1000 }
    ] });
  h.send(h.reserve("one"), { result: "SUCCESS" });
  h.advance(3000); h.send(h.reserve("two"), { result: "SUCCESS" });
  assert.equal(h.run("view").steps.find(row => row.id === "inside").readyAt, 8000);
  const backup = h.run("export").backup;
  let state = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 4500 }).state;
  for (const fields of [{}, { agent: "c" }]) state = Core.apply(state, { type: "pipeline/control", pipelineId: "nested-time", status: "READY", confirmed: true, now: 4500, ...fields }).state;
  assert.deepEqual(Core.apply(state, { type: "pipeline/view", pipelineId: "nested-time", now: 7999 }).ready, []);
  assert.deepEqual(Core.apply(state, { type: "pipeline/view", pipelineId: "nested-time", now: 8000 }).ready, ["inside"]);
});

test("group dependency validation rejects missing targets, ambiguous edges and hidden group cycles", () => {
  const config = { id: "group-validation", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [
    { id: "one", agent: "a", group: "one", prompt: "One" }, { id: "two", agent: "a", group: "two", prompt: "Two" }
  ] };
  for (const change of [
    next => { next.steps[1].needs = [{ group: "missing" }]; },
    next => { next.steps[1].needs = [{ step: "one", group: "one" }]; },
    next => { next.steps[1].needs = [{ group: "one", on: "RESULT", resultStep: "two", equals: "go" }]; },
    next => { next.groupTriggers = { one: { needs: [{ group: "two" }] }, two: { needs: [{ step: "one" }] } }; },
    next => { next.groupTriggers = { one: { needs: [{ step: "one" }] } }; },
    next => { next.groupTriggers = { one: { delayMs: -1 } }; }
  ]) {
    const next = structuredClone(config); change(next);
    const errors = Core.apply(undefined, { type: "pipeline/validate", plan: next }).issues;
    assert.equal(errors[0].severity, "ERROR");
  }
});


test("scheduled starts are explicitly armed, deduplicated and skip overdue occurrences without overlap", () => {
  const h = runner({ id: "scheduled", schedule: { startAt: 2000, intervalMs: 10000 }, repeat: 2,
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task" }]
  }, { activate: false });
  assert.equal(h.run("schedule", { confirmed: true }).started, false, "configuration alone cannot start");
  h.run("schedule", { enabled: true, confirmed: true });
  assert.deepEqual(h.run("view").ready, []);
  assert.equal(h.run("view").nextWakeAt, 2000);
  h.advance(999); assert.equal(h.run("schedule", { confirmed: true }).started, false);
  h.advance(1); assert.equal(h.run("schedule", { confirmed: true }).started, true);
  assert.equal(h.run("schedule", { confirmed: true }).started, false);
  assert.deepEqual(h.snapshot().pipelines[0].activation, { source: "SCHEDULE", at: 2000, cycle: 1, scheduledAt: 2000 });
  const first = h.reserve("task"); h.send(first);
  h.advance(45000);
  assert.equal(h.run("schedule", { confirmed: true }).started, false, "an active prior run cannot overlap");
  assert.equal(h.run("view").nextWakeAt, 52000, "missed intervals are skipped directly");
  h.run("result", { ticket: first, outcome: "SUCCESS", proof: "Completed", confirmed: true });
  h.send(h.reserve("task"), { result: "SUCCESS" });
  h.advance(5000);
  assert.equal(h.run("schedule", { confirmed: true }).started, true);
  assert.equal(h.run("view").workflowCycle, 3);
  h.send(h.reserve("task"), { result: "SUCCESS" });
  assert.deepEqual(h.run("view").ready, ["task"], "each scheduled run keeps its configured two repetitions");
  h.send(h.reserve("task"), { result: "SUCCESS" });
  assert.equal(h.run("view").metrics.reserved, 4);
  h.advance(35000);
  assert.equal(h.run("schedule", { confirmed: true }).started, true);
  assert.equal(h.snapshot().pipelines[0].activation.scheduledAt, 82000);
  assert.equal(h.run("view").nextWakeAt, 92000);
});

test("manual activation and stopping cannot be confused with scheduled restart or backup import", () => {
  const config = { id: "schedule-stop", schedule: { startAt: 2000, intervalMs: 10000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task", delayMs: 5000 }] };
  const h = runner(config, { activate: false });
  h.run("schedule", { enabled: true, confirmed: true });
  const backup = h.run("export").backup;
  const imported = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 3000 }).state;
  assert.equal(Core.apply(imported, { type: "pipeline/schedule", pipelineId: config.id, confirmed: true, now: 3000 }).started, false);
  h.run("control", { status: "STOPPED", confirmed: true });
  h.advance(5000);
  assert.equal(h.run("schedule", { confirmed: true }).started, false);
  assert.equal(h.run("view").nextWakeAt, undefined);
  h.run("start", { source: "MANUAL", confirmed: true });
  assert.equal(h.snapshot().pipelines[0].activation.source, "MANUAL");
  assert.equal(h.run("view").steps[0].readyAt, 11000);
  assert.equal(h.snapshot().pipelines[0].schedule.enabled, false, "manual restart does not silently rearm recurrence");
  h.run("control", { status: "PAUSED", confirmed: true });
  h.advance(20000);
  assert.equal(h.run("schedule", { confirmed: true }).started, false);
});

test("one-shot scheduling and schedule edits require explicit authority and valid finite timestamps", () => {
  const config = { id: "schedule-validation", schedule: { startAt: 1000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task" }] };
  for (const schedule of [{ startAt: -1 }, { startAt: Infinity }, { startAt: 1000, intervalMs: 0 },
    { startAt: 1000, intervalMs: 0.5 }, { startAt: Number.MAX_SAFE_INTEGER, intervalMs: 1 }]) {
    assert.throws(() => runner({ ...config, schedule }, { activate: false }), /Zeit|Intervall/i);
  }
  const h = runner(config, { activate: false });
  assert.throws(() => h.run("update", { plan: { ...config, schedule: { startAt: 2000 } }, origin: "AI", revision: 1, confirmed: true }), /Zeit|genehmig|KI/i);
  h.run("schedule", { enabled: true, confirmed: true });
  assert.equal(h.run("schedule", { confirmed: true }).started, true);
  h.send(h.reserve("task"), { result: "SUCCESS" });
  h.advance(5000); assert.equal(h.run("schedule", { confirmed: true }).started, false);
  h.run("update", { plan: { ...config, schedule: { startAt: 9000 } }, revision: 1, confirmed: true });
  h.advance(10000); assert.equal(h.run("schedule", { confirmed: true }).started, false);
  h.run("schedule", { enabled: true, confirmed: true });
  assert.equal(h.run("schedule", { confirmed: true }).started, true);
});


test("restored timing cannot invent an unmet trigger or smuggle an overflowing deadline", () => {
  const h = runner({ id: "restore-time", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }],
    groupTriggers: { later: { needs: [{ step: "first" }], delayMs: 2000 } }, steps: [
      { id: "first", agent: "a", group: "first", prompt: "First" },
      { id: "after", agent: "a", group: "later", prompt: "After", needs: [{ step: "first" }], delayMs: 5000 }
    ] });
  for (const change of [
    backup => { backup.pipeline.timing.steps.after.triggeredAt = 1000; },
    backup => { backup.pipeline.timing.groups.later.triggeredAt = 1000; },
    backup => { backup.pipeline.timing.steps.first.triggeredAt = Number.MAX_SAFE_INTEGER; }
  ]) {
    const backup = structuredClone(h.run("export").backup); change(backup);
    assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 3000 }), /Zeit|Auslöser/i);
  }
});

test("legacy active state with configured timing requires a confirmed activation timestamp", () => {
  const h = runner({ id: "legacy-time", preferences: { delayMs: 5000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task" }] });
  const legacy = h.snapshot(); delete legacy.pipelines[0].timing; delete legacy.pipelines[0].activation;
  assert.deepEqual(Core.apply(legacy, { type: "pipeline/view", pipelineId: "legacy-time", now: 7000 }).ready, []);
  const resumed = Core.apply(legacy, { type: "pipeline/start", pipelineId: "legacy-time", source: "MANUAL", confirmed: true, now: 7000 }).state;
  assert.equal(Core.apply(resumed, { type: "pipeline/view", pipelineId: "legacy-time", now: 7000 }).steps[0].readyAt, 12000);
});


test("an armed one-shot schedule cannot gain recurring or earlier authority through AI edits or restart", () => {
  const config = { id: "armed-authority", schedule: { startAt: 2000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task", delayMs: 5000 }] };
  const h = runner(config, { activate: false });
  h.run("schedule", { enabled: true, confirmed: true });
  for (const schedule of [{ startAt: 1000 }, { startAt: 2000, intervalMs: 1000 }]) {
    assert.throws(() => h.run("update", { plan: { ...config, schedule }, origin: "AI", revision: 1, confirmed: true }), /Zeitpläne/i);
  }
  const restarted = Core.apply(structuredClone(h.snapshot()), { type: "pipeline/schedule", pipelineId: config.id, confirmed: true, now: 3000 });
  assert.equal(restarted.started, true);
  assert.equal(restarted.state.pipelines[0].schedule.enabled, false);
  assert.equal(restarted.state.pipelines[0].activation.scheduledAt, 2000);
  assert.equal(Core.apply(restarted.state, { type: "pipeline/view", pipelineId: config.id, now: 3000 }).steps[0].readyAt, 8000,
    "a late start delays from actual activation, not an already elapsed due slot");
  h.run("update", { plan: { ...config, schedule: { startAt: 5000, intervalMs: 10000 } }, revision: 1, confirmed: true });
  h.advance(9000);
  assert.equal(h.run("schedule", { confirmed: true }).started, false, "confirmed config edit requires fresh explicit arming");
});

test("timing also gates observation without creating a send reservation", () => {
  const h = runner({ id: "observe-delay", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }],
    steps: [{ id: "watch", agent: "a", action: "OBSERVE", delayMs: 5000 }] });
  assert.deepEqual(h.run("view").observeReady, []);
  h.advance(4999); assert.deepEqual(h.run("view").observeReady, []);
  h.advance(1); assert.deepEqual(h.run("view").observeReady, ["watch"]);
  assert.equal(h.run("view").metrics.reserved, 0);
});


test("adding scheduled root scope cannot silently invalidate an in-flight receipt", () => {
  const config = { id: "schedule-edit", agents: [{ id: "a", url: "https://chatgpt.com/c/a" }],
    steps: [{ id: "task", agent: "a", prompt: "Task" }] };
  const h = runner(config); const ticket = h.reserve("task"); h.send(ticket);
  const proposed = { ...config, schedule: { startAt: 2000 } };
  assert.deepEqual(h.run("preview", { revision: 1, plan: proposed }).changes.active, ["task"]);
  assert.throws(() => h.run("update", { revision: 1, plan: proposed, confirmed: true }), /laufend|Vorgänge/i);
  h.run("result", { ticket, outcome: "SUCCESS", proof: "Completed", confirmed: true });
  h.run("update", { revision: 1, plan: proposed, confirmed: true });
  assert.equal(h.run("schedule", { confirmed: true }).started, false);
});

test("each scheduled run resets a conditional child that stopped in its first cycle", () => {
  const h = runner({ id: "scheduled-child", schedule: { startAt: 1000, intervalMs: 10000 },
    groupRepeats: { loop: null }, groupRepeatWhile: { loop: { step: "task", equals: "again" } },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", group: "loop", prompt: "Task" }]
  }, { activate: false });
  const complete = route => { const ticket = h.reserve("task"); h.send(ticket); h.run("result", { ticket, outcome: "SUCCESS", output: { route }, proof: "Completed", confirmed: true }); };
  h.run("schedule", { enabled: true, confirmed: true }); h.run("schedule", { confirmed: true });
  complete("stop");
  h.advance(10000); assert.equal(h.run("schedule", { confirmed: true }).started, true);
  complete("again");
  assert.deepEqual(h.run("view").ready, ["task"]);
  complete("stop"); assert.deepEqual(h.run("view").ready, []);
});

test("a timestamp-less legacy in-flight run cannot be relabeled as a scheduled activation", () => {
  const h = runner({ id: "legacy-scheduled", schedule: { startAt: 2000, intervalMs: 10000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }], steps: [{ id: "task", agent: "a", prompt: "Task" }] });
  h.send(h.reserve("task"));
  const saved = h.snapshot(); delete saved.pipelines[0].timing; delete saved.pipelines[0].activation;
  const armed = Core.apply(saved, { type: "pipeline/schedule", pipelineId: "legacy-scheduled", enabled: true, confirmed: true, now: 1000 }).state;
  const due = Core.apply(armed, { type: "pipeline/schedule", pipelineId: "legacy-scheduled", confirmed: true, now: 2000 });
  assert.equal(due.started, false);
  assert.equal(due.state.pipelines[0].activation, undefined);
  assert.equal(due.state.pipelines[0].runs.task.status, "WORKING");
});


for (const via of ["step edge", "group gate"]) test(`a late skipped branch anchors a delayed group exit for a ${via}`, () => {
  const h = runner({ id: "late-group-exit", agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    ...(via === "group gate" && { groupTriggers: { target: { needs: [{ group: "source" }], delayMs: 5000 } } }),
    steps: [
      { id: "early", agent: "a", group: "source", prompt: "Early" },
      { id: "decision", agent: "b", group: "outside", prompt: "Decision" },
      { id: "conditional", agent: "a", group: "source", prompt: "Conditional", needs: [{ step: "decision", on: "RESULT", equals: "include" }] },
      { id: "after", agent: "c", group: "target", prompt: "After",
        ...(via === "step edge" && { needs: [{ group: "source" }], delayMs: 5000 }) }
    ] });
  h.send(h.reserve("early"), { result: "SUCCESS" });
  assert.equal(h.run("view").steps.find(row => row.id === "after").readyAt, undefined);
  h.advance(4000);
  const ticket = h.reserve("decision"); h.send(ticket);
  h.run("result", { ticket, outcome: "SUCCESS", output: { route: "exclude" }, proof: "Confirmed branch exclusion", confirmed: true });
  assert.equal(h.run("view").steps.find(row => row.id === "conditional").status, "SKIPPED");
  assert.equal(h.run("view").steps.find(row => row.id === "after").readyAt, 10000,
    "the group exits only when its final branch is excluded at 5000");
  const saved = structuredClone(h.snapshot());
  const viewAt = now => Core.apply(saved, { type: "pipeline/view", pipelineId: "late-group-exit", now });
  assert.deepEqual(viewAt(6000).ready, []);
  assert.deepEqual(viewAt(9999).ready, []);
  assert.deepEqual(viewAt(10000).ready, ["after"]);
  assert.deepEqual(h.snapshot(), saved, "views do not change the confirmed group exit time");
  const backup = h.run("export").backup;
  let restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 7000 }).state;
  for (const fields of [{}, { agent: "c" }]) restored = Core.apply(restored, {
    type: "pipeline/control", pipelineId: "late-group-exit", status: "READY", confirmed: true, now: 7000, ...fields
  }).state;
  const restoredView = now => Core.apply(restored, { type: "pipeline/view", pipelineId: "late-group-exit", now });
  assert.equal(restoredView(9999).steps.find(row => row.id === "after").readyAt, 10000);
  assert.deepEqual(restoredView(9999).ready, []);
  assert.deepEqual(restoredView(10000).ready, ["after"]);
});


for (const join of ["ALL", "ANY"]) test(`a skipped ${join} branch resolves at its decisive confirmed exclusion`, () => {
  const h = runner({ id: "joined-exclusion", agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    steps: [
      { id: "early", agent: "a", group: "source", prompt: "Early" },
      { id: "first", agent: "b", group: "outside", prompt: "First decision" },
      { id: "last", agent: "b", group: "outside", prompt: "Last decision" },
      { id: "conditional", agent: "a", group: "source", prompt: "Conditional", join,
        needs: [{ step: "first", on: "RESULT", equals: "include" }, { step: "last", on: "RESULT", equals: "include" }] },
      { id: "after", agent: "c", group: "target", prompt: "After", needs: [{ group: "source" }], delayMs: 5000 }
    ] });
  const exclude = step => { const ticket = h.reserve(step); h.send(ticket); h.run("result", {
    ticket, outcome: "SUCCESS", output: { route: "exclude" }, proof: "Confirmed exclusion", confirmed: true
  }); };
  h.send(h.reserve("early"), { result: "SUCCESS" });
  exclude("first");
  assert.equal(h.run("view").steps.find(row => row.id === "after").readyAt, join === "ALL" ? 6000 : undefined);
  h.advance(4000); exclude("last");
  const deadline = join === "ALL" ? 6000 : 10000;
  assert.equal(h.run("view").steps.find(row => row.id === "after").readyAt, deadline);
  assert.deepEqual(h.run("view", { now: deadline - 1 }).ready, []);
  assert.deepEqual(h.run("view", { now: deadline }).ready, ["after"]);
});


test("shared skipped predecessors resolve within a bounded Core transition and refresh next cycle", () => {
  const branches = Array.from({ length: 35 }, (_, index) => ({
    id: `branch${index}`, agent: "a", group: "source", prompt: "Conditional branch",
    needs: index === 0 ? [{ step: "decision", on: "RESULT", equals: "include" }] :
      [{ step: `branch${index - 1}` }, ...(index > 1 ? [{ step: `branch${index - 2}` }] : [])]
  }));
  const h = runner({ id: "shared-exclusions", repeat: 2,
    agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}` })),
    steps: [
      { id: "early", agent: "a", group: "source", prompt: "Early" },
      { id: "decision", agent: "b", group: "outside", prompt: "Decision" },
      ...branches,
      { id: "after", agent: "c", group: "target", prompt: "After", needs: [{ group: "source" }], delayMs: 5000 }
    ] });
  for (const deadline of [10000, 20000]) {
    h.send(h.reserve("early"), { result: "SUCCESS" });
    h.advance(4000);
    const ticket = h.reserve("decision"); h.send(ticket);
    // Bound a real synchronous Core call, not a millisecond benchmark or a mocked evaluator.
    runInNewContext("complete()", { complete: () => h.run("result", {
      ticket, outcome: "SUCCESS", output: { route: "exclude" }, proof: "Confirmed shared exclusion", confirmed: true
    }) }, { timeout: 5000 });
    const saved = structuredClone(h.snapshot());
    const viewAt = now => Core.apply(saved, { type: "pipeline/view", pipelineId: "shared-exclusions", now });
    const waiting = viewAt(deadline - 1);
    assert.equal(waiting.steps.filter(row => row.status === "SKIPPED").length, branches.length);
    assert.equal(waiting.steps.find(row => row.id === "after").readyAt, deadline);
    assert.deepEqual(waiting.ready, []);
    assert.deepEqual(viewAt(deadline).ready, ["after"]);
    assert.deepEqual(h.snapshot(), saved, "evaluating shared evidence leaves saved state unchanged");
    h.advance(5000); h.send(h.reserve("after"), { result: "SUCCESS" });
    h.advance(1000);
  }
});
