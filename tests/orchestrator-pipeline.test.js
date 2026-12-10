"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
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

function runner(config = plan()) {
  let state;
  function run(type, fields = {}) {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: config.id, now: 1000, ...fields });
    state = storageRoundTrip(result.state);
    return result;
  }
  run("add", { plan: config, confirmed: true });
  run("control", { status: "READY", confirmed: true });
  function reserve(step, extra = {}) {
    return run("reserve", { step, revision: 1, confirmed: true, ...extra }).ticket;
  }
  function send(ticket, extra = {}) {
    const observation = { bindingKey: ticket, observedAt: 1000, status: "READY", model: "model-fixture", effort: "standard" };
    run("begin", { ticket, observation, confirmed: true });
    run("delivery", { ticket, outcome: "SENT", proof: "Visible outgoing turn", confirmed: true });
    if (extra.result) run("result", { ticket, outcome: extra.result, proof: "Verified result", confirmed: true });
  }
  return { run, reserve, send, snapshot: () => state };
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
  run("begin", { ticket: first, observation: { bindingKey: first, observedAt: 1000, status: "READY", model: "model-fixture", effort: "standard" }, confirmed: true });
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
  const observation = { bindingKey: ticket, observedAt: 1000, status: "READY", model: "fixture-model", effort: "medium" };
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
    const observe = id => ({ bindingKey: id, observedAt: now, status: "READY", model: "fixture-model", effort: "standard" });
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
    observation: { status: "READY", bindingKey: ticket, observedAt: 1000, model: "fixture", effort: "standard" } }), /nicht zur Zustellung/);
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
