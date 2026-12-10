"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const Core = require("../orchestrator/core.js");

function fixture(override) {
  const plan = override ?? {
    id: "acceptance", name: "Test", concurrency: 3, reference: "strategy-v1",
    agents: [
      { id: "Developer", url: "https://chatgpt.com/c/acceptance-dev", budget: 10 },
      { id: "Editor", url: "https://chatgpt.com/c/acceptance-editor", budget: 10 },
      { id: "Reviewer", url: "https://chatgpt.com/c/acceptance-reviewer", budget: 10 }
    ],
    steps: [
      { id: "draft", agent: "Developer", prompt: "Draft", maxAttempts: 3 },
      { id: "peer", agent: "Editor", prompt: "Peer", reference: "peer-instructions-v1" },
      { id: "decision", agent: "Reviewer", prompt: "Review", needs: [{ step: "draft" }] }
    ]
  };
  let state;
  const action = (type, options = {}) => {
    const result = Core.apply(state, { type: "pipeline/" + type, now: 1000, pipelineId: plan.id, confirmed: true, ...options });
    state = JSON.parse(JSON.stringify(result.state));
    return result;
  };
  action("add", { plan });
  action("control", { status: "READY" });
  const hold = (step, options = {}) => action("reserve", { step, revision: 1, ...options });
  const begin = (ticket, now = 1000) => action("begin", { ticket, now, observation: {
    bindingKey: ticket, model: "fixture-model", effort: "medium", status: "READY", chatType: "REGULAR", observedAt: now
  } });
  const sent = (ticket, now = 1000) => action("delivery", { ticket, now, outcome: "SENT", proof: "confirmed turn" });
  const result = (ticket, outcome) => action("result", { ticket, outcome, proof: "confirmed outcome" });
  const watch = (ticket, status, now = 1100, observedAt = now, proof) =>
    action("watch", { ticket, now, observation: { status, observedAt, proof } });
  const view = (options = {}) => action("view", options);
  const globalPause = () => { state = Core.apply(state, { type: "pauseAll" }).state; };
  return { plan, action, hold, begin, sent, result, watch, view, globalPause };
}

test("T015 T053 T055 T056 T165 changed instructions revoke only uncopied reservations", () => {
  const { plan, action, hold, begin, sent, view } = fixture();
  const active = hold("draft");
  begin(active.ticket);
  sent(active.ticket);
  const old = hold("peer");
  plan.steps[1].reference = "peer-instructions-v2";
  const { changes } = action("preview", { plan, revision: 1 });
  assert.deepEqual(changes.active, []);
  assert.deepEqual(changes.invalidated, ["peer"]);
  action("update", { plan, revision: 1 });
  assert.throws(() => begin(old.ticket), /veraltet/);
  assert.equal(view().steps.find(step => step.id === "draft").status, "WORKING");
  assert.match(hold("peer", { revision: 2 }).draft.text, /peer-instructions-v2/);
});

test("T056 a changed project instruction reference reaches drafts and cannot overtake a started send", () => {
  const { plan, action, hold, begin } = fixture();
  const reserved = hold("draft");
  assert.match(reserved.draft.text, /strategy-v1/);
  plan.reference = "strategy-v2";
  const { changes } = action("preview", { plan, revision: 1 });
  assert.deepEqual(changes.invalidated, ["draft"]);
  begin(reserved.ticket);
  assert.throws(() => action("update", { plan, revision: 1 }), /laufenden Vorgänge/);
});

test("T037 T063 T138 T139 a verified complete response differs from an independently checked result", () => {
  const { plan, action, hold, begin, sent, watch, view } = fixture();
  plan.steps[0].completion = "RESPONSE";
  action("update", { plan, revision: 1 });
  const first = hold("draft", { revision: 2 });
  const second = hold("peer", { revision: 2 });
  begin(first.ticket);
  sent(first.ticket);
  begin(second.ticket);
  sent(second.ticket);
  for (const [index, signal] of ["THINKING", "GENERATING", "EMPTY", "TRUNCATED", "INTERRUPTED"].entries()) {
    watch(first.ticket, signal, 1100 + index);
    assert.ok(!view().ready.includes("decision"));
  }
  assert.throws(() => watch(first.ticket, "ANSWERED", 1200), /Nachweis/);
  watch(first.ticket, "ANSWERED", 1200, 1200, "observed complete output");
  watch(second.ticket, "ANSWERED", 1200, 1200, "observed complete output");
  assert.deepEqual(view({ now: 1199 }).ready, [], "a view before the confirmed answer cannot release its successor");
  assert.deepEqual(view({ now: 1200 }).ready, ["decision"]);
  assert.equal(view({ now: 1200 }).steps.find(step => step.id === "peer").status, "WORKING");
});

test("T134 a late watchdog event from before submission cannot change delivery state", () => {
  const { hold, begin, watch, view } = fixture();
  const { ticket } = hold("draft");
  begin(ticket, 3000);
  assert.throws(() => watch(ticket, "INTERRUPTED", 3100, 2999), /veraltet/);
  assert.equal(view().steps.find(step => step.id === "draft").status, "SUBMITTING");
});

test("T034 T065 decreasing the retry ceiling after failure terminates the exhausted retry", () => {
  const { plan, action, hold, begin, sent, result, view } = fixture();
  plan.steps[2].needs[0].on = "FAILURE";
  action("update", { plan, revision: 1 });
  const { ticket } = hold("draft", { revision: 2 });
  begin(ticket);
  sent(ticket);
  result(ticket, "FAILURE");
  plan.steps[0].maxAttempts = 1;
  action("update", { plan, revision: 2 });
  assert.equal(view({ now: 9000 }).steps.find(step => step.id === "draft").status, "FAILURE");
  assert.ok(view({ now: 9000 }).ready.includes("decision"));
});

test("T070 T123 a confirmed context warning prepares rather than performs a handoff", () => {
  const { action, hold, begin, sent, watch, view } = fixture();
  const { ticket } = hold("draft");
  assert.throws(() => watch(ticket, "CONTEXT", 1100, 1100, "context warning"), /Zustellung/);
  begin(ticket);
  sent(ticket);
  assert.equal(watch(ticket, "CONTEXT", 1200, 1200, "context warning").recovery, "PREPARE_HANDOFF");
  assert.equal(view().steps.find(step => step.id === "draft").recovery, "PREPARE_HANDOFF");
  assert.throws(() => hold("draft"), /nicht zur Reservierung/);
  assert.equal(action("export").backup.pipeline.agents.Developer.generation, 1);
});

test("T096 T171 corrupted restore cannot release a dependent step without a transport receipt", () => {
  const { action, hold, begin, sent, result } = fixture();
  const { ticket } = hold("draft");
  begin(ticket);
  sent(ticket);
  result(ticket, "SUCCESS");
  const backup = action("export").backup;
  delete backup.pipeline.runs.draft.delivery;
  assert.throws(() => Core.apply(null, { type: "pipeline/restore", confirmed: true, backup }), /Zustellnachweis/);
});

test("T098 distinguishes reserved budget, confirmed outgoing turns, and unknown delivery", () => {
  const { action, hold, begin, sent, view } = fixture();
  const delivered = hold("draft");
  begin(delivered.ticket);
  sent(delivered.ticket);
  const unclear = hold("peer");
  begin(unclear.ticket);
  action("delivery", { ticket: unclear.ticket, outcome: "UNKNOWN" });
  assert.deepEqual(view().metrics, { reserved: 2, confirmed: 1, observed: 0, unknown: 1 });
});

test("T019–T023 T025 T026 T169 differing team sizes and project types load in the same engine", () => {
  const software = structuredClone(require("../docs/orchestrator/workflow.example.json"));
  const victusTemplate = structuredClone(require("../docs/orchestrator/project-config.example.json"));
  const victus = Core.apply(null, { type: "addProject", config: victusTemplate }).state;
  const softwarePlan = Core.apply(victus, { type: "pipeline/add", confirmed: true, plan: software }).state;
  assert.equal(softwarePlan.projects[0].roles.length, victusTemplate.roles.length);
  assert.equal(softwarePlan.pipelines[0].plan.agents.length, 3);
  for (const count of [1, 3, 8, 24]) {
    const agents = Array.from({ length: count }, (_, i) => ({
      id: "worker-" + i, name: i === 0 ? "Supervisor" : "Editor " + i, url: "https://chatgpt.com/c/work-" + i, budget: 4
    }));
    const plan = { id: "manual", agents, concurrency: count, steps: agents.map(agent => ({
      id: agent.id, agent: agent.id, prompt: "Proofread this paragraph"
    })) };
    const { view, hold, begin, sent, result } = fixture(plan);
    assert.equal(view().ready.length, count);
    assert.deepEqual(view().config.agents[0].permissions, []);
    const { ticket } = hold(agents[0].id);
    begin(ticket);
    sent(ticket);
    result(ticket, "SUCCESS");
    assert.ok(!view().ready.includes(agents[0].id));
  }
});

test("T024 T047 a running plan can retain its evidence while adding, removing, and replacing idle agents", () => {
  const { plan, action, hold, begin, sent, result, view } = fixture();
  const active = hold("draft").ticket;
  const settled = hold("peer").ticket;
  for (const ticket of [active, settled]) {
    begin(ticket);
    sent(ticket);
  }
  result(settled, "SUCCESS");
  action("control", { agent: "Editor", status: "PAUSED" });
  plan.agents[1].url = "https://chatgpt.com/c/acceptance-editor-replacement";
  plan.agents.pop();
  plan.steps.pop();
  plan.agents.push({ id: "Researcher", url: "https://chatgpt.com/c/acceptance-researcher", budget: 5 });
  plan.steps.push({ id: "new", agent: "Researcher", prompt: "Inspect the source" });
  action("update", { revision: 1, plan });
  const after = action("export").backup.pipeline;
  assert.equal(after.agents.Editor.generation, 2);
  assert.equal(after.agents.Editor.used, 1);
  assert.equal(after.runs.peer.status, "SUCCESS");
  assert.equal(after.runs.draft.ticket, active);
  assert.deepEqual(after.retired, ["acceptance-editor"]);
  assert.ok(view().ready.includes("new"));
});

test("T028–T036 T041 T043 T044 T048 T062 T080 T087 T163 hybrid groups, join, fallback and optional reviewer", () => {
  const agents = "ABCDEFGH".split("").map(id => ({
    id, name: "Agent " + id, url: "https://chatgpt.com/c/hybrid-" + id.toLowerCase(), budget: 4
  }));
  const steps = agents.map(({ id }) => ({
    id, agent: id, group: "ABC".includes(id) ? "chain" : "parallel", prompt: "Work " + id,
    ...(id === "D" && { source: "AI", reference: "active Space instruction" })
  }));
  steps[1].needs = [{ step: "A" }];
  steps[2].needs = [{ step: "B" }];
  steps[5].needs = [{ step: "C" }, { step: "D" }];
  steps[6].needs = [{ step: "F", on: "FAILURE" }];
  steps[7].events = ["reviewer-needed"];
  const { action, hold, begin, sent, result, view } = fixture({ id: "hybrid", agents, steps, concurrency: 4 });
  assert.deepEqual(view().ready, ["A", "D", "E"]);
  const ready = action("reserveBatch", { revision: 1, steps: ["A", "D", "E"] }).drafts;
  for (const { ticket } of ready) {
    begin(ticket);
    sent(ticket);
  }
  assert.equal(view().steps.filter(step => step.status === "WORKING").length, 3);
  assert.deepEqual(view().ready, []);
  result(ready[0].ticket, "SUCCESS");
  for (const step of ["B", "C"]) {
    assert.deepEqual(view().ready, [step]);
    const { ticket } = hold(step);
    begin(ticket);
    sent(ticket);
    result(ticket, "SUCCESS");
  }
  assert.deepEqual(view().ready, []);
  result(ready[1].ticket, "SUCCESS");
  assert.deepEqual(view().ready, ["F"]);
  const { ticket } = hold("F");
  begin(ticket);
  sent(ticket);
  result(ticket, "FAILURE");
  assert.deepEqual(view().ready, ["G"]);
  action("event", { event: "reviewer-needed" });
  assert.deepEqual(view().ready, ["G", "H"]);
});

test("T017 T036 T092 T093 T144 distinct gates, budget extension, and paused scopes preserve active work", () => {
  const { plan, action, hold, begin, sent, result, view, globalPause } = fixture();
  plan.agents[0].budget = 1;
  plan.steps[0].completion = "APPROVAL";
  action("update", { revision: 1, plan });
  const active = hold("draft", { revision: 2 }).ticket;
  begin(active);
  sent(active);
  assert.throws(() => result(active, "SUCCESS"), /Freigabe/);
  result(active, "BLOCKED");
  assert.deepEqual(view().ready, ["peer"]);
  action("control", { agent: "Editor", status: "PAUSED" });
  assert.deepEqual(view().ready, []);
  action("control", { agent: "Editor", status: "READY" });
  action("control", { group: "default", status: "STOPPED" });
  assert.deepEqual(view().ready, []);
  action("control", { group: "default", status: "READY" });
  result(active, "APPROVAL");
  result(active, "SUCCESS");
  const { ticket } = hold("peer", { revision: 2 });
  begin(ticket);
  globalPause();
  assert.deepEqual(view().ready, []);
  assert.equal(view().steps.find(step => step.id === "peer").status, "SUBMITTING");
  plan.agents[0].budget = 4;
  action("update", { plan, revision: 2 });
  assert.equal(action("export").backup.pipeline.agents.Developer.used, 1);
});

test("T046 T057 T106 AI plan edits cannot add permissions, increase budget, or replace locked choices", () => {
  const { plan, action, hold } = fixture();
  const next = structuredClone(plan);
  next.lockedPreferences = { model: "different-model" };
  assert.throws(() => action("update", { revision: 1, plan: next, origin: "AI" }), /Nutzervorgaben/);
  delete next.lockedPreferences;
  next.agents[0].budget++;
  assert.throws(() => action("update", { revision: 1, plan: next, origin: "AI" }), /Ausführungsrahmen/);
  next.agents[0].budget--;
  next.steps[0].permissions = ["publish"];
  assert.throws(() => action("update", { revision: 1, plan: next, origin: "AI" }), /Berechtigungen/);
  assert.equal(hold("draft").draft.text.includes("strategy-v1"), true);
});

test("T030 T032 two sequential groups and a parallel group feed a three-result join", () => {
  const agents = ["a", "b", "c", "d", "e", "f", "join"].map(id => ({
    id, url: "https://chatgpt.com/c/join-" + id, budget: 2
  }));
  const steps = agents.map(({ id }, index) => ({
    id, agent: id, group: ["one", "one", "two", "two", "three", "three", "final"][index], prompt: "run " + id
  }));
  steps[1].needs = [{ step: "a" }];
  steps[3].needs = [{ step: "c" }];
  steps[6].needs = ["b", "d", "e"].map(step => ({ step }));
  const { action, hold, begin, sent, result, view } = fixture({ id: "two-chains", agents, steps, concurrency: 7 });
  assert.deepEqual(view().ready, ["a", "c", "e", "f"]);
  const first = action("reserveBatch", { revision: 1, steps: ["a", "c", "e", "f"] }).drafts;
  for (const { ticket } of first) { begin(ticket); sent(ticket); }
  result(first[0].ticket, "SUCCESS");
  assert.deepEqual(view().ready, ["b"]);
  result(first[1].ticket, "SUCCESS");
  assert.deepEqual(view().ready, ["b", "d"]);
  for (const id of ["b", "d"]) {
    const { ticket } = hold(id);
    begin(ticket);
    sent(ticket);
    result(ticket, "SUCCESS");
    assert.ok(!view().ready.includes("join"));
  }
  result(first[2].ticket, "SUCCESS");
  assert.deepEqual(view().ready, ["join"]);
});

test("T126 T128 confirmed offline or login observation is scoped and blocks fresh work until reactivation", () => {
  const { action, hold, begin, watch, view } = fixture();
  const { ticket } = hold("draft");
  watch(ticket, "DISCONNECTED", 2000);
  assert.equal(view().steps.find(step => step.id === "draft").status, "RESERVED");
  assert.deepEqual(view().ready, ["peer"]);
  assert.throws(() => begin(ticket, 3000), /nicht zur Zustellung/);
  action("control", { agent: "Developer", status: "READY" });
  watch(ticket, "LOGIN", 3000);
  assert.throws(() => begin(ticket, 4000), /nicht zur Zustellung/);
  assert.deepEqual(view().ready, ["peer"]);
  action("control", { agent: "Developer", status: "READY" });
  begin(ticket, 4000);
  watch(ticket, "DISCONNECTED", 5000);
  assert.equal(view().steps.find(step => step.id === "draft").status, "UNKNOWN");
});
