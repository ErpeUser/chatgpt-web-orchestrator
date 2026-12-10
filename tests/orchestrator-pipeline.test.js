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
