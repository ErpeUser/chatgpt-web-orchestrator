"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");

function harness(steps, options = {}, saved) {
  const plan = {
    id: "invariants", concurrency: 4,
    agents: ["producer", "consumer", "other"].map(id => ({
      id, url: `https://chatgpt.com/c/fixture-invariants-${id}`, budget: 12
    })),
    steps, ...options
  };
  let state = saved;
  let now = 1000;
  const action = (type, options = {}) => {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: plan.id, confirmed: true, now, ...options });
    state = JSON.parse(JSON.stringify(result.state));
    return result;
  };
  if (!saved) action("add", { plan });
  action("control", { status: "READY" });
  const view = () => action("view");
  const reserve = step => action("reserve", { step, revision: view().revision });
  const send = step => {
    const { ticket } = reserve(step);
    action("begin", { ticket, observation: {
      status: "READY", observedAt: now, bindingKey: ticket, model: "fixture-model", effort: "standard"
    } });
    action("delivery", { ticket, outcome: "SENT", proof: "Visible original turn" });
    return ticket;
  };
  const finish = (ticket, output, options = {}) => action("result", {
    ticket, outcome: "SUCCESS", proof: "Confirmed outcome", output, ...options
  });
  const update = plan => action("update", { revision: view().revision, plan });
  return { action, view, reserve, send, finish, update, tick: elapsed => { now += elapsed; } };
}

test("an AI plan cannot remove or downgrade an existing human approval step", () => {
  for (const change of [plan => { plan.steps[0].completion = "RESULT"; }, plan => { plan.steps.shift(); }]) {
    const h = harness([{ id: "approval", agent: "producer", prompt: "Check", completion: "APPROVAL" },
      { id: "other", agent: "other", prompt: "Independent" }]);
    const plan = h.view().config;
    change(plan);
    assert.throws(() => h.action("update", { plan, revision: h.view().revision, origin: "AI" }), /Freigabe/);
    assert.equal(h.view().config.steps[0].completion, "APPROVAL");
  }
});

test("global and explicit current-scope event confirmations remain cumulative", () => {
  const h = harness([
    { id: "work", agent: "producer", prompt: "Work", events: ["accepted", "reviewed"] }
  ]);
  h.action("event", { event: "accepted" });
  assert.deepEqual(h.view().steps[0].missingEvents, ["reviewed"]);
  h.action("event", { event: "reviewed", scopes: [h.view().steps[0].eventScope] });
  assert.deepEqual(h.view().steps[0].missingEvents, []);
  assert.deepEqual(h.view().ready, ["work"]);
});

test("restoration keeps retry consumption attributed after an unrelated plan edit", () => {
  const h = harness([
    { id: "work", agent: "producer", prompt: "Work", maxAttempts: 3 },
    { id: "other", agent: "other", prompt: "Independent" }
  ]);
  h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "Verified absent turn" });
  h.tick(5000);
  h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "Verified absent turn again" });
  const plan = h.view().config;
  plan.steps[1].title = "Renamed independent work";
  h.update(plan);
  const { backup } = h.action("export");
  const restore = backup => Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup });
  assert.equal(restore(backup).state.pipelines[0].agents.producer.used, 2);
  const inconsistent = structuredClone(backup);
  inconsistent.pipeline.agents.producer.used = 1;
  inconsistent.pipeline.agents.other.used = 1;
  assert.throws(() => restore(inconsistent), /Budget/);
});

test("restoration rejects a prior group-cycle result presented as the current result", () => {
  const h = harness([
    { id: "work", agent: "producer", group: "loop", prompt: "Generate next item" },
    { id: "use", agent: "consumer", group: "loop", promptSources: [{ type: "RESULT", step: "work" }] }
  ], { groupRepeats: { loop: 2 } });
  h.finish(h.send("work"), { text: "First-cycle input" });
  h.finish(h.send("use"), { text: "First-cycle completion" });
  assert.equal(h.view().steps[0].cycle, 2);
  const { backup } = h.action("export");
  const restore = backup => Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup });
  assert.equal(restore(backup).state.pipelines[0].cycles.loop, 2);
  const inconsistent = structuredClone(backup);
  const first = inconsistent.pipeline.archived.find(run => run.step === "work");
  inconsistent.pipeline.archived = inconsistent.pipeline.archived.filter(run => run !== first);
  inconsistent.pipeline.runs.work = first;
  assert.throws(() => restore(inconsistent), /Zyklus|Arbeitszyklus/);
});

test("an AI generator uses ordinary prompt inputs and passes a bounded full prompt only after observed RESPONSE completion", () => {
  const h = harness([
    { id: "generate", agent: "producer", group: "prompts", source: "AI", completion: "RESPONSE",
      promptSources: [{ type: "TEXT", text: "Generate the requested instructions." }] },
    { id: "use", agent: "consumer", group: "delivery", source: "AI",
      promptSources: [{ type: "TEXT", text: "Use the full confirmed instructions." }, { type: "RESULT", step: "generate" }] }
  ]);
  assert.deepEqual(h.view().ready, ["generate"]);
  const ticket = h.send("generate");
  assert.throws(() => h.finish(ticket, { text: "Premature result" }), /Antwortabschluss/);
  const completed = text => h.action("watch", { ticket, observation: {
    status: "ANSWERED", observedAt: 1000, proof: "Complete answer was observed"
  }, output: { text, targets: ["use"] } });
  assert.throws(() => completed("x".repeat(12001)), /Text|Nachweis/);
  assert.equal(h.view().steps[0].status, "WORKING");
  const instructions = "x".repeat(12000);
  completed(instructions);
  assert.deepEqual(h.view().ready, ["use"]);
  const { draft } = h.reserve("use");
  assert.ok(draft.text.includes(instructions));
  assert.match(draft.text, /Use the full confirmed instructions/);
  assert.equal(h.view().metrics.reserved, 2);
});

test("handoff bootstrap is reserved once, preference-checked, confirmed and charged before chat replacement", () => {
  const h = harness([
    { id: "work", agent: "producer", prompt: "Continue the confirmed work" },
    { id: "other", agent: "other", prompt: "Independent work" }
  ], { preferences: { model: "fixture-model", effort: "standard" } });
  const original = h.send("work");
  h.action("watch", { ticket: original, observation: { status: "CONTEXT", observedAt: 1000, proof: "Visible context limit" } });
  assert.equal(h.view().steps[0].liveObservation, "CONTEXT");
  h.action("control", { agent: "producer", status: "PAUSED" });
  const checkpoint = { step: "work", generation: 1, ticket: original, reference: "https://chatgpt.com/space/page_checkpoint" };
  const transfer = { agent: "producer", generation: 1, step: "work", checkpoint };
  const bootstrap = h.action("handoffReserve", transfer);
  assert.equal(bootstrap.expected.model, "fixture-model");
  assert.equal(bootstrap.expected.effort, "standard");
  assert.equal(bootstrap.status, "RESERVED");
  assert.equal(bootstrap.existing, false);
  assert.equal(h.action("handoffReserve", transfer).ticket, bootstrap.ticket);
  assert.equal(h.view().metrics.reserved, 2);
  assert.deepEqual(h.view().ready, ["other"]);
  const replacement = { ...transfer, url: "https://chatgpt.com/c/fixture-bootstrap-replacement", bootstrapTicket: bootstrap.ticket };
  assert.throws(() => h.action("handoff", replacement), /Zustellung/);
  assert.throws(() => h.action("begin", { ticket: bootstrap.ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "wrong-model", effort: "standard"
  } }), /MODEL_MISMATCH/);
  h.action("begin", { ticket: bootstrap.ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
  } });
  assert.throws(() => h.action("preferences", { preferences: { model: "changed-mid-send" } }), /Zustellungen/);
  h.action("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Visible binding turn in replacement chat" });
  assert.equal(h.action("handoff", replacement).generation, 2);
  assert.equal(h.view().steps[0].liveObservation, "UNKNOWN");
  assert.throws(() => h.action("handoff", replacement), /Generation|Checkpoint/);
  h.action("control", { agent: "producer", status: "READY" });
  const continuation = h.reserve("work");
  assert.equal(continuation.draft.url, replacement.url);
  assert.match(continuation.draft.text, /page_checkpoint/);
  assert.equal(h.view().metrics.reserved, 3);
  assert.notEqual(continuation.ticket, bootstrap.ticket);
});

test("an uncertain handoff bootstrap survives backup restore without resending or resetting its budget", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
  const original = h.send("work");
  h.action("control", { agent: "producer", status: "PAUSED" });
  const transfer = { agent: "producer", generation: 1, step: "work",
    checkpoint: { step: "work", generation: 1, ticket: original, reference: "checkpoint-reference" } };
  const bootstrap = h.action("handoffReserve", transfer);
  h.action("begin", { ticket: bootstrap.ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
  } });
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  const pending = recovered.action("handoffReserve", transfer);
  assert.equal(pending.ticket, bootstrap.ticket);
  assert.equal(pending.status, "UNKNOWN");
  assert.equal(pending.existing, true);
  assert.equal(recovered.view().metrics.reserved, 2);
  assert.throws(() => recovered.action("begin", { ticket: pending.ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: pending.ticket, model: "fixture-model", effort: "standard"
  } }), /Reservierung/);
  assert.throws(() => recovered.action("handoff", { ...transfer, bootstrapTicket: pending.ticket,
    url: "https://chatgpt.com/c/fixture-after-unknown" }), /Zustellung/);
  recovered.action("delivery", { ticket: pending.ticket, outcome: "NOT_SENT", proof: "Replacement conversation checked: no outgoing turn" });
  const retry = recovered.action("handoffReserve", transfer);
  assert.notEqual(retry.ticket, pending.ticket);
  assert.equal(recovered.view().metrics.reserved, 3);
});

test("a provably unsent source can roll over only through its confirmed bootstrap and remains locked across restore", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
  const original = h.reserve("work").ticket;
  h.action("control", { agent: "producer", status: "PAUSED" });
  const transfer = { agent: "producer", generation: 1, step: "work",
    checkpoint: { step: "work", generation: 1, ticket: original, reference: "confirmed-instructions" } };
  const replacement = { ...transfer, url: "https://chatgpt.com/c/fixture-before-send-replacement" };
  assert.throws(() => h.action("handoff", replacement), /Checkpoint/);
  const bootstrap = h.action("handoffReserve", transfer);
  const observation = ticket => ({
    status: "READY", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
  });
  assert.throws(() => h.action("begin", { ticket: original, observation: observation(original) }), /Reservierung/);
  h.action("begin", { ticket: bootstrap.ticket, observation: observation(bootstrap.ticket) });
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  assert.equal(recovered.view().steps[0].status, "RESERVED");
  assert.equal(recovered.action("handoffReserve", transfer).status, "UNKNOWN");
  recovered.action("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Verified replacement binding turn" });
  recovered.action("handoff", { ...replacement, bootstrapTicket: bootstrap.ticket });
  recovered.action("control", { agent: "producer", status: "READY" });
  assert.equal(recovered.reserve("work").draft.url, replacement.url);
  assert.equal(recovered.view().metrics.reserved, 3);
});

test("late source completion waits for bootstrap reconciliation before advancing step or group cycles", () => {
  for (const grouped of [false, true]) {
    const h = harness([
      { id: "work", agent: "producer", group: "loop", prompt: "Work", ...(grouped ? {} : { repeat: 2 }) }
    ], grouped ? { groupRepeats: { loop: 2 } } : {});
    const original = h.send("work");
    h.action("control", { agent: "producer", status: "PAUSED" });
    const transfer = { agent: "producer", generation: 1, step: "work",
      checkpoint: { step: "work", generation: 1, ticket: original, reference: "checkpoint-reference" } };
    const bootstrap = h.action("handoffReserve", transfer);
    h.action("begin", { ticket: bootstrap.ticket, observation: {
      status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
    } });
    h.action("delivery", { ticket: bootstrap.ticket, outcome: "UNKNOWN" });
    h.finish(original, { text: "Late complete answer" });
    assert.equal(h.view().steps[0][grouped ? "cycle" : "iteration"], 1);
    const { backup } = h.action("export");
    const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
    const recovered = harness([], {}, restored);
    recovered.action("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Only the neutral binding turn was sent" });
    assert.equal(recovered.view().steps[0][grouped ? "cycle" : "iteration"], 2);
    recovered.action("control", { agent: "producer", status: "READY" });
    assert.deepEqual(recovered.view().ready, ["work"]);
    assert.equal(recovered.view().metrics.reserved, 2);
  }
});

test("completed results remain restorable after a group move ages out of bounded undo history", () => {
  const h = harness([
    { id: "work", agent: "producer", group: "original", prompt: "Work" },
    { id: "use", agent: "consumer", group: "delivery", promptSources: [{ type: "RESULT", step: "work" }] }
  ]);
  h.finish(h.send("work"), { text: "Preserved confirmed result" });
  let plan = h.view().config;
  plan.steps[0].group = "moved";
  h.update(plan);
  for (let priority = 1; priority <= 9; priority++) {
    plan = h.view().config;
    plan.steps[1].priority = priority;
    h.update(plan);
  }
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  recovered.action("control", { agent: "consumer", status: "READY" });
  assert.deepEqual(recovered.view().ready, ["use"]);
  assert.match(recovered.reserve("use").draft.text, /Preserved confirmed result/);
});

test("legacy consumption migrates without refunding retries when the next attempt changes agents", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work", maxAttempts: 4 }]);
  h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "First turn absent" });
  h.tick(5000);
  h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "Second turn absent" });
  const plan = h.view().config;
  plan.name = "Renamed";
  h.update(plan);
  const { backup } = h.action("export");
  delete backup.pipeline.consumption;
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  const reassigned = recovered.view().config;
  reassigned.steps[0].agent = "consumer";
  recovered.update(reassigned);
  recovered.action("control", { agent: "consumer", status: "READY" });
  recovered.tick(15000);
  recovered.reserve("work");
  const second = recovered.action("export").backup;
  const checked = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup: second }).state.pipelines[0];
  assert.equal(checked.agents.producer.used, 2);
  assert.equal(checked.agents.consumer.used, 1);
  assert.equal(checked.sequence, 3);
  const lowered = structuredClone(backup);
  lowered.pipeline.agents.producer.used = 1;
  lowered.pipeline.agents.other.used = 1;
  assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup: lowered }), /Budget/);
});

test("handoff preparation rejects exhausted budgets and unconfirmed source sends without consuming another reservation", () => {
  const limited = harness([{ id: "work", agent: "producer", prompt: "Work" }], {
    agents: [{ id: "producer", url: "https://chatgpt.com/c/fixture-invariants-producer", budget: 1 }]
  });
  const completedSend = limited.send("work");
  limited.action("control", { agent: "producer", status: "PAUSED" });
  const prepare = (h, ticket) => h.action("handoffReserve", { agent: "producer", generation: 1, step: "work",
    checkpoint: { step: "work", generation: 1, ticket, reference: "checkpoint-reference" } });
  assert.throws(() => prepare(limited, completedSend), /budget/i);
  assert.equal(limited.view().metrics.reserved, 1);

  const uncertain = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
  const ticket = uncertain.reserve("work").ticket;
  uncertain.action("begin", { ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
  } });
  uncertain.action("control", { agent: "producer", status: "PAUSED" });
  assert.throws(() => prepare(uncertain, ticket), /Checkpoint/);
  uncertain.action("delivery", { ticket, outcome: "UNKNOWN" });
  assert.throws(() => prepare(uncertain, ticket), /Checkpoint/);
  assert.equal(uncertain.view().metrics.reserved, 1);
});

test("confirmed bootstrap backup requires its exact source and proof and remains usable without another binding send", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
  const source = h.send("work");
  h.action("control", { agent: "producer", status: "PAUSED" });
  const transfer = { agent: "producer", generation: 1, step: "work",
    checkpoint: { step: "work", generation: 1, ticket: source, reference: "checkpoint-reference" } };
  const bootstrap = h.action("handoffReserve", transfer);
  h.action("begin", { ticket: bootstrap.ticket, observation: {
    status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
  } });
  h.action("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Confirmed neutral binding turn" });
  const { backup } = h.action("export");
  const restore = backup => Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const wrongSource = structuredClone(backup);
  wrongSource.pipeline.agents.producer.bootstrap.sourceTicket = "unrelated-ticket";
  assert.throws(() => restore(wrongSource), /Arbeitszyklus/);
  const noProof = structuredClone(backup);
  delete noProof.pipeline.agents.producer.bootstrap.delivery;
  assert.throws(() => restore(noProof), /Zustellnachweis/);
  const recovered = harness([], {}, restore(backup));
  assert.equal(recovered.action("handoffReserve", transfer).status, "SENT");
  recovered.action("handoff", { ...transfer, bootstrapTicket: bootstrap.ticket,
    url: "https://chatgpt.com/c/fixture-restored-binding" });
  assert.equal(recovered.view().metrics.reserved, 2);
  const completed = restore(recovered.action("export").backup).pipelines[0];
  assert.equal(completed.agents.producer.generation, 2);
  assert.equal(completed.agents.producer.used, 2);
  assert.equal(completed.runs.work.checkpoint, "checkpoint-reference");
});

test("technical pause reasons enable recovery without converting a manual pause into an automatic one", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
  const ticket = h.send("work");
  const agent = () => h.view().state.pipelines[0].agents.producer;
  h.action("watch", { ticket, observation: { status: "DISCONNECTED", observedAt: 1000 } });
  assert.equal(agent().status, "PAUSED");
  assert.equal(agent().pauseReason, "DISCONNECTED");
  h.tick(1);
  h.action("watch", { ticket, observation: { status: "LOGIN", observedAt: 1001 } });
  assert.equal(agent().pauseReason, "LOGIN");
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  assert.equal(restored.pipelines[0].agents.producer.status, "PAUSED");
  assert.equal(restored.pipelines[0].agents.producer.pauseReason, undefined);
  h.action("control", { agent: "producer", status: "PAUSED" });
  assert.equal(agent().pauseReason, undefined);
  h.tick(1);
  h.action("watch", { ticket, observation: { status: "DISCONNECTED", observedAt: 1002 } });
  assert.equal(agent().pauseReason, undefined);
  h.action("control", { agent: "producer", status: "READY" });
  h.tick(1);
  h.action("watch", { ticket, observation: { status: "LIMIT", observedAt: 1003 } });
  assert.equal(agent().pauseReason, "LIMIT");
  h.action("control", { agent: "producer", status: "STOPPED" });
  h.tick(1);
  h.action("watch", { ticket, observation: { status: "UNSUPPORTED", observedAt: 1004 } });
  assert.equal(agent().status, "STOPPED");
  assert.equal(agent().pauseReason, undefined);
});

test("a deferred edit survives bootstrap rollover and waits for checkpoint continuation while unrelated work stays live", () => {
  const h = harness([
    { id: "work", agent: "producer", prompt: "Original confirmed work" },
    { id: "other", agent: "other", prompt: "Independent work" }
  ]);
  const independent = h.send("other");
  const source = h.reserve("work").ticket;
  h.action("control", { agent: "producer", status: "PAUSED" });
  const transfer = { agent: "producer", generation: 1, step: "work",
    checkpoint: { step: "work", generation: 1, ticket: source, reference: "checkpoint-reference" } };
  const bootstrap = h.action("handoffReserve", transfer);
  const observation = ticket => ({
    status: "READY", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
  });
  h.action("begin", { ticket: bootstrap.ticket, observation: observation(bootstrap.ticket) });
  const changed = h.view().config;
  changed.steps[0].prompt = "Changed future work";
  assert.deepEqual(h.action("preview", { revision: 1, plan: changed }).changes.active, ["work"]);
  assert.equal(h.action("update", { revision: 1, plan: changed, defer: true }).pending, true);
  h.action("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Confirmed neutral binding turn" });
  const url = "https://chatgpt.com/c/fixture-deferred-rollover";
  h.action("handoff", { ...transfer, bootstrapTicket: bootstrap.ticket, url });
  assert.equal(h.view().revision, 2);
  assert.equal(h.view().pending.issue, undefined);
  h.action("control", { agent: "producer", status: "READY" });
  const continuation = h.reserve("work");
  assert.match(continuation.draft.text, /Original confirmed work/);
  assert.equal(continuation.draft.url, url);
  h.action("begin", { ticket: continuation.ticket, observation: observation(continuation.ticket) });
  h.action("delivery", { ticket: continuation.ticket, outcome: "SENT", proof: "Confirmed continuation turn" });
  h.finish(continuation.ticket);
  const view = h.view();
  assert.equal(view.revision, 3);
  assert.equal(view.pending, undefined);
  assert.equal(view.config.steps[0].prompt, "Changed future work");
  assert.equal(view.config.agents.find(agent => agent.id === "producer").url, url);
  assert.equal(view.steps.find(step => step.id === "other").ticket, independent);
});

test("manual control revokes bootstrap sending even when the paused agent status looks unchanged", () => {
  for (const control of [
    { agent: "producer", status: "PAUSED" },
    { group: "default", status: "PAUSED" },
    { status: "PAUSED" }
  ]) {
    const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
    const source = h.send("work");
    h.action("control", { agent: "producer", status: "PAUSED" });
    const bootstrap = h.action("handoffReserve", { agent: "producer", generation: 1, step: "work",
      checkpoint: { step: "work", generation: 1, ticket: source, reference: "checkpoint-reference" } });
    h.action("control", control);
    assert.throws(() => h.action("begin", { ticket: bootstrap.ticket, observation: {
      status: "READY", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
    } }), /Reservierung/);
    h.action("delivery", { ticket: bootstrap.ticket, outcome: "NOT_SENT", proof: "Paused before dispatch; no outgoing turn" });
    assert.equal(h.view().metrics.reserved, 2);
    assert.equal(h.view().steps[0].status, "WORKING");
  }
});

test("execution mode inherits from project and closest group with agent and step overrides", () => {
  const h = harness([
    { id: "inherited", agent: "producer", group: "child", prompt: "Work" },
    { id: "agentOverride", agent: "consumer", group: "child", prompt: "Work" },
    { id: "stepOverride", agent: "other", group: "child", prompt: "Work", execution: "MANUAL" },
    { id: "parent", agent: "producer", group: "parent", prompt: "Work" },
    { id: "project", agent: "producer", group: "independent", prompt: "Work" }
  ], {
    execution: "MANUAL", groupParents: { child: "parent" }, groupExecution: { child: "MANUAL", parent: "AUTO" },
    agents: ["producer", "consumer", "other"].map(id => ({
      id, url: `https://chatgpt.com/c/fixture-invariants-${id}`, budget: 12, ...(id !== "producer" && { execution: "AUTO" })
    }))
  });
  assert.deepEqual(h.view().steps.map(step => [step.id, step.execution]), [
    ["inherited", "MANUAL"], ["agentOverride", "AUTO"], ["stepOverride", "MANUAL"], ["parent", "AUTO"], ["project", "MANUAL"]
  ]);
  assert.equal(harness([{ id: "work", agent: "producer", prompt: "Work" }]).view().steps[0].execution, "AUTO");
});

test("AI edits cannot remove or override an existing manual execution requirement", () => {
  const h = harness([
    { id: "work", agent: "producer", group: "guarded", prompt: "User-controlled work" },
    { id: "other", agent: "other", prompt: "Independent work" }
  ], { groupExecution: { guarded: "MANUAL" } });
  for (const change of [
    plan => { delete plan.groupExecution.guarded; },
    plan => { plan.agents[0].execution = "AUTO"; },
    plan => { plan.steps[0].execution = "AUTO"; },
    plan => { plan.steps = plan.steps.filter(step => step.id !== "work"); delete plan.groupExecution.guarded; }
  ]) {
    const plan = h.view().config;
    change(plan);
    assert.throws(() => h.action("update", { revision: h.view().revision, origin: "AI", plan }), /manuell|MANUAL/i);
  }
  const stricter = h.view().config;
  stricter.steps[1].execution = "MANUAL";
  h.action("update", { revision: h.view().revision, origin: "AI", plan: stricter });
  assert.equal(h.view().steps[1].execution, "MANUAL");
  const authorized = h.view().config;
  authorized.steps[0].execution = "AUTO";
  h.update(authorized);
  assert.equal(h.view().steps[0].execution, "AUTO");
});

test("backup restoration retains a confirmed deferred plan and applies it after the affected result", () => {
  const h = harness([
    { id: "work", agent: "producer", prompt: "Original work" },
    { id: "other", agent: "other", prompt: "Independent work" }
  ]);
  const source = h.send("work");
  const independent = h.send("other");
  const plan = h.view().config;
  plan.steps[0].prompt = "Confirmed future work";
  h.action("update", { revision: 1, plan, defer: true });
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  assert.deepEqual(recovered.view().pending?.active, ["work"]);
  assert.equal(recovered.view().config.steps[0].prompt, "Original work");
  recovered.finish(source);
  const view = recovered.view();
  assert.equal(view.revision, 2);
  assert.equal(view.pending, undefined);
  assert.equal(view.config.steps[0].prompt, "Confirmed future work");
  assert.equal(view.steps[1].ticket, independent);
});

test("execution modes reject invalid values and a scheduling change preserves current live and reserved tickets", () => {
  for (const change of [
    plan => { plan.execution = "HYBRID"; },
    plan => { plan.agents[0].execution = "sometimes"; },
    plan => { plan.steps[0].execution = false; },
    plan => { plan.groupExecution = { default: "AI" }; }
  ]) {
    const h = harness([{ id: "work", agent: "producer", prompt: "Work" }]);
    const plan = h.view().config;
    change(plan);
    assert.throws(() => h.update(plan), /AUTO|MANUAL/);
  }
  const h = harness([
    { id: "work", agent: "producer", prompt: "Work" },
    { id: "other", agent: "other", prompt: "Independent work" }
  ]);
  const live = h.send("work");
  const reserved = h.reserve("other").ticket;
  const plan = h.view().config;
  plan.execution = "MANUAL";
  assert.deepEqual(h.action("preview", { revision: 1, plan }).changes.active, []);
  h.update(plan);
  assert.deepEqual(h.view().steps.map(step => [step.ticket, step.execution]), [[live, "MANUAL"], [reserved, "MANUAL"]]);
});
