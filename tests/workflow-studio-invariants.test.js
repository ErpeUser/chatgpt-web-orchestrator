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
      status: "READY", chatType: "REGULAR", observedAt: now, bindingKey: ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "wrong-model", effort: "standard"
  } }), /MODEL_MISMATCH/);
  h.action("begin", { ticket: bootstrap.ticket, observation: {
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: pending.ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
  });
  assert.throws(() => h.action("begin", { ticket: original, observation: observation(original) }), /Reservierung/);
  h.action("begin", { ticket: bootstrap.ticket, observation: observation(bootstrap.ticket) });
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness([], {}, restored);
  assert.equal(recovered.view().steps[0].status, "WAITING");
  assert.equal(recovered.view().steps[0].suspended, true);
  assert.equal(recovered.view().state.pipelines[0].runs.work.status, "RESERVED");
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
      status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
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
    status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard"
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
      status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: bootstrap.ticket, model: "fixture-model", effort: "standard"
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


test("root cycles reset nested ALL and ANY branches, step repeats and scoped events together", () => {
  const h = harness([
    { id: "work", agent: "producer", group: "inner", prompt: "Work", repeat: 2, events: ["start"] },
    { id: "yes", agent: "consumer", group: "inner", prompt: "Yes", needs: [{ step: "work", on: "RESULT", equals: "go" }] },
    { id: "no", agent: "consumer", group: "inner", prompt: "No", needs: [{ step: "work", on: "RESULT", equals: "no" }] },
    { id: "any", agent: "other", group: "inner", prompt: "Join", join: "ANY", needs: [{ step: "yes" }, { step: "no" }] },
    { id: "decision", agent: "other", prompt: "Continue?", needs: [{ step: "any" }, { step: "work" }] }
  ], { repeat: 2, groupParents: { inner: "outer" }, groupRepeats: { inner: 2, outer: 2 },
    agents: ["producer", "consumer", "other"].map(id => ({ id, url: `https://chatgpt.com/c/fixture-invariants-${id}`, budget: null })) });
  const firstScope = h.view().steps[0].eventScope;
  let firstTicket;
  for (let root = 1; root <= 2; root += 1) {
    for (let nested = 0; nested < 4; nested += 1) {
      for (let step = 0; step < 2; step += 1) {
        const scope = h.view().steps[0].eventScope;
        h.action("event", { event: "start", scopes: [scope] });
        const ticket = h.send("work");
        firstTicket ??= ticket;
        h.finish(ticket, { route: "go" });
      }
      assert.deepEqual(h.view().ready, ["yes"]);
      h.finish(h.send("yes"));
      h.finish(h.send("any"));
    }
    assert.deepEqual(h.view().ready, ["decision"]);
    h.finish(h.send("decision"));
    if (root === 1) {
      assert.equal(h.view().workflowCycle, 2);
      assert.equal(h.view().steps[0].iteration, 1);
      assert.equal(h.view().steps[0].cycle, 1);
      assert.throws(() => h.action("event", { event: "start", scopes: [firstScope] }), /veralteten Arbeitszyklus/);
      assert.throws(() => h.finish(firstTicket), /veraltet/);
    }
  }
  assert.deepEqual(h.view().ready, []);
  assert.equal(h.view().metrics.confirmed, 34);
});

test("an unlimited root route stops at its decision and survives a round beyond 32 in backup", () => {
  let h = harness([{ id: "work", agent: "producer", prompt: "Continue?" }], {
    repeat: null, repeatWhile: { step: "work", equals: "continue" },
    agents: [{ id: "producer", url: "https://chatgpt.com/c/fixture-root-loop", budget: null }]
  });
  for (let count = 0; count < 35; count += 1) h.finish(h.send("work"), { route: "continue" });
  assert.equal(h.view().workflowCycle, 36);
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  h = harness(backup.pipeline.plan.steps, backup.pipeline.plan, restored);
  h.action("control", { agent: "producer", status: "READY" });
  h.finish(h.send("work"), { route: "stop" });
  assert.deepEqual(h.view().ready, []);
  assert.equal(h.view().metrics.confirmed, 36);
});

test("null limits cannot widen any finite AI execution ceiling", () => {
  for (const change of [
    plan => { plan.agents[0].budget = null; },
    plan => { plan.concurrency = null; },
    plan => { plan.groupLimits.default = null; },
    plan => { plan.repeat = null; },
    plan => { plan.steps[0].repeat = null; },
    plan => { plan.groupRepeats.default = null; }
  ]) {
    const h = harness([{ id: "work", agent: "producer", prompt: "Work", repeat: 2 }], {
      repeat: 2, groupLimits: { default: 1 }, groupRepeats: { default: 2 }
    });
    const proposed = h.view().config;
    change(proposed);
    assert.throws(() => h.action("update", { plan: proposed, revision: 1, origin: "AI" }), /erweitern/);
    assert.equal(h.view().revision, 1);
  }
});


test("continuous execution bounds technical archives and consumption without refunding retries or an old open job", () => {
  const h = harness([
    { id: "open", agent: "other", prompt: "Keep this original turn open" },
    { id: "work", agent: "producer", prompt: "Next item", repeat: null, maxAttempts: 2 }
  ], { agents: ["producer", "consumer", "other"].map(id => ({ id, url: `https://chatgpt.com/c/fixture-bounded-${id}`, budget: null })) });
  const open = h.send("open");
  h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "Original turn absent" });
  h.tick(5000);
  for (let count = 0; count < 225; count += 1) h.finish(h.send("work"), { text: `PRIVATE_RESPONSE_${count}`, route: "continue" });
  let view = h.view();
  assert.equal(view.metrics.reserved, 227);
  assert.equal(view.metrics.confirmed, 226);
  const saved = view.state.pipelines[0];
  assert.ok(saved.archived.length <= 200);
  assert.ok(saved.consumption.reservations.length <= 200);
  assert.equal(saved.consumption.through, 27);
  assert.equal(JSON.stringify(saved.archived).includes("PRIVATE_RESPONSE_"), false);
  assert.equal(saved.runs.open.ticket, open);
  const next = structuredClone(view.config);
  next.steps[1].agent = "consumer";
  next.agents = next.agents.filter(agent => agent.id !== "producer");
  h.update(next);
  h.finish(h.send("work"), { text: "PRIVATE_RESPONSE_AFTER_REPLACEMENT" });
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  const recovered = harness(next.steps, next, restored);
  view = recovered.view();
  assert.equal(view.metrics.reserved, 228);
  assert.equal(view.metrics.confirmed, 227);
  assert.equal(view.state.pipelines[0].agents.producer.used, 226);
  assert.equal(view.state.pipelines[0].agents.consumer.used, 1);
  assert.equal(view.state.pipelines[0].runs.open.ticket, open);
  assert.equal(view.state.pipelines[0].runs.open.status, "WORKING");
  const refund = structuredClone(backup);
  refund.pipeline.agents.producer.used -= 1;
  refund.pipeline.agents.consumer.used += 1;
  assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup: refund }), /Budget/);
});

test("unlimited budget does not make technical retries unlimited", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Work", repeat: null, maxAttempts: 2 }], {
    agents: [{ id: "producer", url: "https://chatgpt.com/c/fixture-finite-retry", budget: null }]
  });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    h.action("delivery", { ticket: h.reserve("work").ticket, outcome: "NOT_SENT", proof: "Original turn absent" });
    h.tick(5000);
  }
  assert.equal(h.view().steps[0].status, "FAILURE");
  assert.deepEqual(h.view().ready, []);
  assert.equal(h.view().metrics.reserved, 2);
});


test("observation cursors survive continuous cycles, pause, rebind and restore without growing send accounting", () => {
  const plan = { agents: [{ id: "producer", url: "https://chatgpt.com/c/observed", budget: 1 }] };
  let h = harness([{ id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED", repeat: null }], plan);
  const start = sequence => h.action("observe", { step: "read", revision: h.view().revision,
    observation: { status: "ANSWERED", observedAt: 1000, bindingKey: h.view().steps[0].physicalKey,
      replyId: `reply-${sequence}`, replySequence: sequence, proof: "Completed answer" }, output: { text: "PRIVATE_OBSERVATION" } });
  for (let sequence = 1; sequence <= 210; sequence += 1) assert.equal(start(sequence).accepted, true);
  assert.equal(h.view().metrics.observed, 210);
  assert.equal(h.view().metrics.reserved, 0);
  assert.equal(h.view().state.pipelines[0].consumption.reservations.length, 0);
  assert.ok(h.view().state.pipelines[0].archived.length <= 200);
  const token = start(210).observationTicket;
  const { backup } = h.action("export");
  assert.equal(JSON.stringify(backup.pipeline.archived).includes("PRIVATE_OBSERVATION"), false);
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, backup }).state;
  h = harness(backup.pipeline.plan.steps, backup.pipeline.plan, restored);
  assert.equal(h.view().metrics.observed, 210);
  h.action("control", { agent: "producer", status: "READY" });
  assert.throws(() => h.action("observed", { observationTicket: token, observation: {
    status: "ANSWERED", observedAt: 1000, bindingKey: token, replyId: "reply-211", replySequence: 211, proof: "Late event"
  } }), /veraltet/);
  const current = start(210);
  assert.equal(current.accepted, false);
  h.action("control", { agent: "producer", status: "PAUSED" });
  const next = h.view().config;
  next.agents[0].target = { kind: "EXISTING", url: "https://chatgpt.com/c/observed-replacement" };
  h.update(next);
  h.action("control", { agent: "producer", status: "READY" });
  assert.throws(() => h.action("observed", { observationTicket: current.observationTicket, observation: {
    status: "ANSWERED", observedAt: 1000, bindingKey: current.observationTicket, replyId: "reply-211", replySequence: 211, proof: "Old binding"
  } }), /veraltet/);
  assert.equal(start(1).accepted, true, "new physical binding has its own reply cursor");
  assert.equal(h.view().metrics.reserved, 0);
});


test("an observed result feeds a normal dependent prompt with its distinct completion identity", () => {
  const h = harness([
    { id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED" },
    { id: "use", agent: "consumer", promptSources: [{ type: "RESULT", step: "read" }] }
  ]);
  const observed = h.action("observe", { step: "read", revision: 1, observation: {
    bindingKey: h.view().steps[0].physicalKey, status: "ANSWERED", observedAt: 1000,
    replyId: "current-answer", replySequence: 1, proof: "Visible answer"
  }, output: { text: "Use this observed answer" } });
  const reserved = h.reserve("use");
  assert.match(reserved.draft.text, /Use this observed answer/);
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 }).state;
  assert.deepEqual(restored.pipelines[0].runs.use.inputVersions, [["RESULT", observed.observationTicket]]);
  assert.equal(restored.pipelines[0].agents.producer.used, 0);
  assert.equal(restored.pipelines[0].agents.consumer.used, 1);
});


test("observation keeps explicitly configured resources until its reply completes", () => {
  const h = harness([
    { id: "read", agent: "producer", action: "OBSERVE", resources: ["source"] },
    { id: "work", agent: "other", prompt: "Work", resources: ["source"] }
  ]);
  const { observationTicket } = h.action("observe", { step: "read", revision: 1,
    observation: { status: "IDLE", observedAt: 1000, bindingKey: h.view().steps[0].physicalKey } });
  assert.deepEqual(h.view().ready, []);
  h.tick(1);
  h.action("observed", { observationTicket, observation: { status: "ANSWERED", observedAt: 1001,
    bindingKey: observationTicket, replyId: "reply", replySequence: 1, proof: "Completed" } });
  assert.deepEqual(h.view().ready, ["work"]);
});

test("restoration cannot forget a consumed observation cursor while retaining its completion proof", () => {
  const h = harness([{ id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED", repeat: null }]);
  h.action("observe", { step: "read", revision: 1, observation: { status: "ANSWERED", observedAt: 1000,
    bindingKey: h.view().steps[0].physicalKey, replyId: "old", replySequence: 3, proof: "Completed" } });
  const { backup } = h.action("export");
  const lost = structuredClone(backup);
  delete lost.pipeline.observationCursors.read;
  assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", backup: lost, confirmed: true, now: 1000 }), /Beobachtung|Antwort/);
  const stale = structuredClone(backup);
  stale.pipeline.observationCursors.read.replySequence = 1;
  assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", backup: stale, confirmed: true, now: 1000 }), /Beobachtung|Antwort/);
});

test("temporary document and visit identity restores without manufacturing a durable conversation URL", () => {
  const h = harness([
    { id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED" },
    { id: "use", agent: "consumer", promptSources: [{ type: "RESULT", step: "read" }] }
  ], { agents: [
    { id: "producer", target: { kind: "NEW" }, binding: { tabId: 0, documentId: "d".repeat(256), visitId: "v".repeat(256) }, preferences: { chatType: "TEMPORARY" } },
    { id: "consumer", url: "https://chatgpt.com/c/temporary-consumer" }
  ] });
  const observed = h.action("observe", { step: "read", revision: 1, observation: { status: "ANSWERED", observedAt: 1000,
    bindingKey: h.view().steps[0].physicalKey, replyId: "temporary-reply", replySequence: 1, proof: "Completed" }, output: { text: "Transient input" } });
  h.reserve("use");
  const { backup } = h.action("export");
  const state = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 }).state;
  assert.equal(state.pipelines[0].plan.agents[0].url, undefined);
  assert.equal(state.pipelines[0].plan.agents[0].chatId, undefined);
  assert.equal(state.pipelines[0].plan.agents[0].binding.tabId, 0);
  assert.deepEqual(state.pipelines[0].runs.use.inputVersions, [["RESULT", observed.observationTicket]]);
});


test("observation approval survives restore and repeated cycles reject old approval correlation", () => {
  const steps = [
    { id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED", completion: "APPROVAL", repeat: 2 },
    { id: "follow", agent: "consumer", promptSources: [{ type: "RESULT", step: "read" }] }
  ];
  let h = harness(steps);
  const observe = sequence => h.action("observe", { step: "read", revision: h.view().revision,
    observation: { status: "ANSWERED", bindingKey: h.view().steps[0].physicalKey, observedAt: 1000,
      replyId: `answer-${sequence}`, replySequence: sequence, proof: "Visible completed answer" },
    output: { text: `Candidate ${sequence}` } });
  const first = observe(1).observationTicket;
  assert.equal(h.view().steps[0].status, "APPROVAL");
  h.action("result", { observationTicket: first, outcome: "SUCCESS", proof: "Approved first answer" });
  assert.equal(h.view().steps[0].iteration, 2);
  const second = observe(2).observationTicket;
  assert.notEqual(first, second);
  assert.throws(() => h.action("result", { observationTicket: first, outcome: "SUCCESS", proof: "Stale approval" }), /veraltet/);
  const { backup } = h.action("export");
  assert.equal(JSON.stringify(backup.pipeline.archived).includes("Candidate"), false);
  for (const corrupt of [
    saved => { saved.pipeline.runs.read.replyId = "different-reply"; },
    saved => { saved.pipeline.agents.producer.generation += 1; },
    saved => {
      const binding = saved.pipeline.plan.agents[0];
      binding.target = { kind: "EXISTING", url: "https://chatgpt.com/c/changed-observation" };
      binding.binding = { url: binding.target.url };
    }
  ]) {
    const stale = structuredClone(backup); corrupt(stale);
    assert.throws(() => Core.apply(undefined, { type: "pipeline/restore", backup: stale, confirmed: true, now: 1000 }), /Beobachtung|Antwort|Chatbindung/);
  }
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 }).state;
  h = harness(steps, {}, restored);
  h.action("control", { agent: "producer", status: "READY" });
  h.action("control", { agent: "consumer", status: "READY" });
  assert.equal(h.view().steps[0].status, "APPROVAL");
  assert.deepEqual(h.view().ready, []);
  assert.equal(h.view().state.pipelines[0].runs.read.output.text, "Candidate 2");
  assert.throws(() => h.action("result", { observationTicket: first, outcome: "SUCCESS", proof: "Old cycle" }), /veraltet/);
  h.action("result", { observationTicket: second, outcome: "SUCCESS", proof: "Approved restored second answer" });
  assert.deepEqual(h.view().ready, ["follow"]);
  assert.deepEqual(h.view().metrics, { reserved: 0, confirmed: 0, observed: 2, unknown: 0 });
  const run = h.view().state.pipelines[0].runs.read;
  for (const key of ["ticket", "delivery", "sentAt"]) assert.equal(run[key], undefined);
});

test("rejected observation approval follows the existing failure edge without a retry charge or send receipt", () => {
  const h = harness([
    { id: "read", agent: "producer", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED", completion: "APPROVAL", maxAttempts: 3 },
    { id: "repair", agent: "consumer", prompt: "Review rejected answer", needs: [{ step: "read", on: "FAILURE" }] }
  ]);
  const { observationTicket } = h.action("observe", { step: "read", revision: 1, observation: {
    status: "ANSWERED", bindingKey: h.view().steps[0].physicalKey, observedAt: 1000,
    replyId: "candidate", replySequence: 1, proof: "Visible completed answer"
  }, output: { text: "Rejected candidate" } });
  assert.equal(h.view().steps[0].status, "APPROVAL");
  h.action("result", { observationTicket, outcome: "BLOCKED", proof: "Needs a separate review" });
  const blocked = h.action("export").backup;
  assert.equal(Core.apply(undefined, { type: "pipeline/restore", backup: blocked, confirmed: true, now: 1000 })
    .state.pipelines[0].runs.read.status, "BLOCKED");
  assert.throws(() => h.action("result", { observationTicket, outcome: "SUCCESS", proof: "Still blocked" }), /Freigabe/);
  h.action("result", { observationTicket, outcome: "APPROVAL", proof: "Review completed" });
  h.action("result", { observationTicket, outcome: "FAILURE", proof: "Explicitly rejected" });
  assert.equal(h.view().steps[0].status, "FAILURE");
  assert.deepEqual(h.view().ready, ["repair"]);
  assert.equal(h.view().steps[0].retryAt, undefined);
  const { backup } = h.action("export");
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 }).state.pipelines[0];
  assert.equal(restored.runs.read.status, "FAILURE");
  assert.equal(restored.runs.read.output, undefined);
  assert.equal(restored.agents.producer.used, 0);
  assert.equal(restored.observedCount, 1);
});


test("manual copy authority cannot survive a pause and resume of an armed draft", () => {
  const Pipeline = require("../orchestrator/pipeline.js");
  const h = harness([{ id: "work", agent: "producer", prompt: "Draft" }]);
  const { ticket } = h.reserve("work");
  h.action("begin", { ticket, observation: { status: "READY", chatType: "REGULAR", observedAt: 1000, bindingKey: ticket, model: "fixture-model", effort: "standard" } });
  const allowed = () => { const { state } = h.view(), pipeline = state.pipelines[0];
    return Pipeline.canCopy(state, pipeline, pipeline.plan.steps[0], pipeline.runs.work); };
  assert.equal(allowed(), true);
  h.action("control", { step: "work", status: "PAUSED" });
  h.action("control", { step: "work", status: "READY" });
  assert.equal(allowed(), false);
  assert.equal(h.view().steps[0].status, "SUBMITTING", "an exposed draft retains its uncertain ownership");
  h.action("delivery", { ticket, outcome: "SENT", proof: "User already sent the draft" });
  h.finish(ticket);
  assert.equal(h.view().steps[0].status, "SUCCESS");
});

test("a deferred AI proposal cannot apply after its original control authority is revoked", () => {
  const h = harness([{ id: "work", agent: "producer", prompt: "Original instructions" }]);
  const ticket = h.send("work"), before = h.view();
  const proposal = { ticket, step: "work", controlKey: before.state.pipelines[0].runs.work.proposalControlKey };
  const plan = structuredClone(before.config); plan.steps[0].prompt = "Old AI replacement";
  assert.equal(h.action("update", { plan, revision: before.revision, origin: "AI", proposal, defer: true }).pending, true);
  for (const status of ["PAUSED", "READY"]) h.action("control", { status });
  const { backup } = h.action("export");
  const recovered = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: 1000 });
  assert.equal(recovered.state.pipelines[0].pending.issueCode, "CONTROL_REVOKED");
  h.finish(ticket);
  assert.equal(h.view().config.steps[0].prompt, "Original instructions");
  assert.equal(h.view().pending.issueCode, "CONTROL_REVOKED");
});
