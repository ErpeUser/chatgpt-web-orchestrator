"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");

const projectId = "00000000000000000000000000000001";
const projectUrl = `https://chatgpt.com/g/g-p-${projectId}/project`;
const model = "available-model";
const effort = "available-effort";
const page = "https://chatgpt.com/space/page_recovery_checkpoint";

function plan(id = "one") {
  const projectChat = (agent) => `https://chatgpt.com/g/g-p-${projectId}-sample/c/${id}-${agent}`;
  return {
    id, projectUrl, concurrency: 3,
    agents: [
      { id: "primary", url: projectChat("primary"), budget: 8, permissions: ["research"], preferences: { model, effort } },
      { id: "independent", url: projectChat("independent"), budget: 8 },
      { id: "dependent", url: projectChat("dependent"), budget: 8 }
    ],
    steps: [
      { id: "research", agent: "primary", group: "main", maxAttempts: 2, permissions: ["research"], resources: ["lab"], prompt: "Research" },
      { id: "follow", agent: "dependent", needs: [{ step: "research" }], group: "main", prompt: "Follow up" },
      { id: "outside", agent: "independent", group: "independent", prompt: "Independent" }
    ]
  };
}

function harness(config = plan()) {
  let state;
  let now = 1000;
  function run(type, fields = {}) {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: config.id, confirmed: true, now, ...fields });
    state = JSON.parse(JSON.stringify(result.state));
    return result;
  }
  run("add", { plan: config });
  run("control", { status: "READY" });
  const inspect = () => run("view");
  const observe = (ticket, fields = {}) => ({ bindingKey: ticket, observedAt: now, status: "READY", model, effort, ...fields });
  const reserve = (step = "research", fields = {}) => run("reserve", { step, revision: inspect().revision, ...fields });
  const begin = (ticket, fields) => run("begin", { ticket, observation: observe(ticket, fields) });
  const delivery = (ticket, outcome = "SENT") => run("delivery", { ticket, outcome, proof: "Visible outgoing turn" });
  const result = (ticket, outcome) => run("result", { ticket, outcome, proof: "Independently confirmed result" });
  const watch = (ticket, status, fields = {}) => run("watch", { ticket, observation: { status, observedAt: now, ...fields } });
  const tick = (elapsed) => { now += elapsed; return now; };
  const get = () => state.pipelines.find(({ plan }) => plan.id === config.id);
  return { run, inspect, observe, reserve, begin, delivery, result, watch, tick, get };
}

test("persisted unsent reservations recover the original draft and spend with fresh preferences", () => {
  const h = harness();
  const { ticket, draft } = h.reserve();
  const recovered = () => h.run("view", { includeReservedDrafts: true }).reservedDrafts;
  const entry = { step: "research", ticket, draft };
  assert.equal(h.inspect().reservedDrafts, undefined);
  assert.deepEqual(recovered(), [entry]);
  delete h.get().runs.research.scope;
  delete h.get().runs.research.reservedAgent;
  assert.deepEqual(recovered(), [entry]);

  const before = h.inspect();
  const edited = structuredClone(before.config);
  edited.steps[0].title = "A new visual title";
  edited.steps[0].preferences = { model: "new-model" };
  h.run("update", { plan: edited, revision: before.revision });
  assert.deepEqual(recovered(), [{ ...entry, draft: { ...draft, expected: { ...draft.expected, model: "new-model", effort } } }]);
  assert.equal(h.get().sequence, 1);
  assert.equal(h.get().agents.primary.used, 1);
});

test("restart hydration excludes paused, stale, and potentially submitted drafts", () => {
  const h = harness();
  const { ticket } = h.reserve();
  const recovered = () => h.run("view", { includeReservedDrafts: true }).reservedDrafts;
  h.run("control", { group: "main", status: "PAUSED" });
  assert.deepEqual(recovered(), []);
  h.run("control", { group: "main", status: "READY" });
  h.get().agents.primary.generation = 2;
  assert.deepEqual(recovered(), []);
  h.get().agents.primary.generation = 1;
  h.get().runs.research.inputVersions = [["RESULT", "obsolete-ticket"]];
  assert.deepEqual(recovered(), []);
  delete h.get().runs.research.inputVersions;
  h.begin(ticket);
  assert.deepEqual(recovered(), []);
  h.delivery(ticket, "UNKNOWN");
  assert.deepEqual(recovered(), []);
  assert.equal(h.get().agents.primary.used, 1);
});

test("an hours-long Thinking or generating turn only asks to keep observing", () => {
  const h = harness();
  const { ticket } = h.reserve();
  h.begin(ticket);
  h.delivery(ticket);
  for (const phase of ["THINKING", "GENERATING", "THINKING"]) {
    h.tick(4 * 60 * 60 * 1000);
    assert.equal(h.watch(ticket, phase, { quietSince: 1000, hydrated: true, composerEmpty: true }).recovery, "OBSERVE");
    assert.equal(h.get().runs.research.status, "WORKING");
    assert.deepEqual(h.inspect().ready, ["outside"]);
  }
  h.result(ticket, "SUCCESS");
  assert.deepEqual(h.inspect().ready, ["follow", "outside"]);
});

test("a quiet hydrated HUNG reservation recommends confirmation without reloading or retrying", () => {
  const h = harness();
  const { ticket } = h.reserve();
  const signals = { quietSince: 1000, hydrated: true, composerEmpty: true, generating: false };
  h.tick(59999);
  assert.equal(h.watch(ticket, "HUNG", signals).recovery, "OBSERVE");
  h.tick(1);
  for (const override of [{ generating: true }, { composerEmpty: false }, { hydrated: false }, { quietSince: 999 }]) {
    assert.equal(h.watch(ticket, "HUNG", { ...signals, ...override }).recovery, "OBSERVE");
  }
  const suggestion = h.watch(ticket, "HUNG", signals);
  assert.equal(suggestion.recovery, "CONFIRM_RELOAD");
  assert.equal(h.get().runs.research.ticket, ticket);
  assert.equal(h.get().agents.primary.used, 1);
  assert.equal(h.get().runs.research.status, "RESERVED");
  assert.throws(() => h.reserve(), /bereit|Reservier/i);
  h.tick(1);
  assert.equal(h.watch(ticket, "DRAFT").recovery, "OBSERVE");
  assert.throws(() => h.watch(ticket, "HUNG", { ...signals, observedAt: 1000 }), /veraltet/i);
});

test("interrupted SUBMITTING becomes UNKNOWN across restart and retains the resource claim", () => {
  const h = harness();
  const { ticket } = h.reserve();
  h.begin(ticket);
  assert.equal(h.get().runs.research.status, "SUBMITTING");
  h.tick(8 * 60 * 60 * 1000);
  assert.equal(h.watch(ticket, "INTERRUPTED").recovery, "RECONCILE");
  assert.equal(h.get().runs.research.status, "UNKNOWN");
  h.tick(1);
  assert.equal(h.watch(ticket, "HUNG", { quietSince: 1000, hydrated: true, composerEmpty: true, generating: false }).recovery, "RECONCILE");
  assert.throws(() => h.begin(ticket), /Reservier|Zustellung/i);
  const competing = plan("two");
  h.run("add", { plan: competing });
  h.run("control", { pipelineId: competing.id, status: "READY" });
  const view = () => h.run("view", { pipelineId: competing.id });
  assert.deepEqual(view().ready, ["outside"]);
  assert.match(view().steps.find(({ id }) => id === "research").reason, /Ressource/i);
  assert.throws(() => h.result(ticket, "SUCCESS"), /bestätigte Zustellung/i);
  h.delivery(ticket);
  h.result(ticket, "SUCCESS");
  assert.deepEqual(view().ready, ["research", "outside"]);
});

test("a disconnected send waits for evidence, then observes the retry interval and attempt limit", () => {
  const config = plan();
  config.steps.push({ id: "repair", agent: "dependent", needs: [{ step: "research", on: "FAILURE" }], prompt: "Investigate failure" });
  const h = harness(config);
  const first = h.reserve();
  h.begin(first.ticket);
  h.tick(1000);
  assert.equal(h.watch(first.ticket, "DISCONNECTED").recovery, "RECONCILE");
  assert.equal(h.get().runs.research.status, "UNKNOWN");
  assert.equal(h.get().agents.primary.status, "PAUSED");
  assert.deepEqual(h.inspect().ready, ["outside"]);
  assert.throws(() => h.reserve(), /bereit|Reservier/i);
  h.delivery(first.ticket, "NOT_SENT");
  assert.equal(h.get().runs.research.status, "WAITING");
  assert.equal(h.get().runs.research.retryAt, 7000);
  h.tick(4999);
  assert.deepEqual(h.inspect().ready, ["outside"]);
  h.tick(1);
  assert.deepEqual(h.inspect().ready, ["outside"]);
  h.run("control", { agent: "primary", status: "READY" });
  const retry = h.reserve();
  assert.notEqual(retry.ticket, first.ticket);
  assert.throws(() => h.delivery(first.ticket), /veraltet/i);
  h.begin(retry.ticket);
  h.delivery(retry.ticket);
  h.result(retry.ticket, "FAILURE");
  assert.equal(h.get().runs.research.attempts, 2);
  assert.equal(h.get().runs.research.status, "FAILURE");
  assert.deepEqual(h.inspect().ready, ["outside", "repair"]);
});

test("the last permitted cycle releases its failure branch even when more attempts were configured", () => {
  const config = plan();
  config.agents[0].budget = 1;
  config.steps.push({ id: "repair", agent: "dependent", needs: [{ step: "research", on: "FAILURE" }], prompt: "Investigate failure" });
  const h = harness(config);
  const { ticket } = h.reserve();
  h.begin(ticket);
  h.delivery(ticket);
  h.result(ticket, "FAILURE");
  assert.equal(h.get().runs.research.status, "FAILURE");
  assert.equal(h.get().runs.research.attempts, 1);
  assert.equal(h.get().runs.research.retryAt, undefined);
  assert.deepEqual(h.inspect().ready, ["outside", "repair"]);
});

test("model, effort and confirmed readiness are independently checked for every send", () => {
  const h = harness();
  const { ticket } = h.reserve();
  for (const [observation, reason] of [
    [{ status: "PLATFORM_LIMIT" }, "PLATFORM_LIMIT"],
    [{ status: "USER_DRAFT" }, "USER_DRAFT"],
    [{ status: "UI_CHANGED" }, "UI_CHANGED"],
    [{ status: "OFFLINE" }, "OFFLINE"],
    [{ preferredUnavailable: true }, "PREFERRED_UNAVAILABLE"],
    [{ bindingKey: "another-reservation" }, "WRONG_BINDING"],
    [{ model: undefined }, "SELECTOR_UNKNOWN"],
    [{ effort: undefined }, "SELECTOR_UNKNOWN"],
    [{ model: "manually-changed" }, "MODEL_MISMATCH"],
    [{ effort: "different-effort" }, "EFFORT_MISMATCH"]
  ]) {
    assert.throws(() => h.begin(ticket, observation), new RegExp(reason));
    assert.equal(h.get().runs.research.status, "RESERVED");
    assert.equal(h.get().agents.primary.used, 1);
  }
  h.tick(16000);
  assert.throws(() => h.begin(ticket, { observedAt: 1000 }), /STALE_CHECK/);
  h.begin(ticket);
  assert.equal(h.get().runs.research.status, "SUBMITTING");
});

test("a readiness check cannot overtake a newer watcher block", () => {
  const h = harness();
  const { ticket } = h.reserve();
  const older = h.observe(ticket);
  const blockedAt = h.tick(1);
  h.watch(ticket, "LIMIT");
  assert.equal(h.get().agents.primary.status, "PAUSED");
  assert.throws(() => h.begin(ticket, older), /nicht zur Zustellung/);
  h.run("control", { agent: "primary", status: "READY" });
  assert.throws(() => h.begin(ticket, older), /letzte technische Beobachtung/);
  assert.throws(() => h.begin(ticket, { observedAt: blockedAt }), /letzte technische Beobachtung/);
  h.tick(1);
  assert.throws(() => h.begin(ticket, { status: "PLATFORM_LIMIT" }), /PLATFORM_LIMIT/);
  assert.throws(() => h.begin(ticket, { effort: "different-effort" }), /EFFORT_MISMATCH/);
  assert.equal(h.get().runs.research.status, "RESERVED");
  h.begin(ticket);
  assert.equal(h.get().runs.research.status, "SUBMITTING");
});

test("handoff requires the exact active checkpoint, then keeps dependencies, scope, preferences and spent budget", () => {
  const config = plan();
  const h = harness(config);
  const first = h.reserve();
  h.begin(first.ticket);
  h.delivery(first.ticket);
  h.run("control", { agent: "primary", status: "PAUSED" });
  const next = `https://chatgpt.com/g/g-p-${projectId}-sample/c/replacement`;
  const checkpoint = { step: "research", generation: 1, ticket: first.ticket, reference: page };
  const transfer = { agent: "primary", generation: 1, step: "research", url: next, checkpoint };
  assert.throws(() => h.run("handoff", { ...transfer, checkpoint: { ...checkpoint, ticket: "obsolete" } }), /Checkpoint/i);
  assert.throws(() => h.run("handoff", { ...transfer, url: next.replace(projectId, "00000000000000000000000000000002") }), /anderen Projekt/i);
  assert.equal(h.run("handoff", transfer).generation, 2);
  const { plan: rebound, agents, runs, retired } = h.get();
  assert.deepEqual(agents.primary, { generation: 2, used: 1, status: "PAUSED", controlVersion: 1 });
  assert.deepEqual(rebound.agents[0].target, { kind: "EXISTING", url: next });
  assert.deepEqual(rebound.agents[0].binding, { url: next });
  assert.equal(rebound.agents[0].url, next);
  assert.equal(rebound.agents[0].chatId, "replacement");
  assert.equal(rebound.agents[0].budget, config.agents[0].budget);
  assert.deepEqual(rebound.agents[0].permissions, ["research"]);
  assert.deepEqual(rebound.steps[1].needs, [{ step: "research", on: "SUCCESS" }]);
  assert.equal(runs.research.checkpoint, page);
  assert.equal(runs.research.attempts, 1);
  assert.deepEqual(retired, ["one-primary"]);
  assert.deepEqual(h.inspect().ready, ["outside"]);
  assert.throws(() => h.begin(first.ticket), /veraltet/i);
  h.run("control", { agent: "primary", status: "READY" });
  const reopened = h.reserve();
  assert.equal(reopened.draft.url, next);
  assert.equal(reopened.draft.text.includes(page), true);
  assert.equal(reopened.draft.expected.model, model);
  assert.equal(reopened.draft.expected.effort, effort);
  assert.notEqual(reopened.ticket, first.ticket);
  assert.equal(h.get().agents.primary.used, 2);
  h.begin(reopened.ticket);
  h.delivery(reopened.ticket);
  h.result(reopened.ticket, "SUCCESS");
  assert.deepEqual(h.inspect().ready, ["follow", "outside"]);
});

test("an unrelated plan edit preserves an in-flight turn and its result", () => {
  const config = plan();
  const h = harness(config);
  const { ticket } = h.reserve();
  h.begin(ticket);
  h.delivery(ticket);
  const unrelated = structuredClone(config);
  unrelated.steps.find(step => step.id === "outside").prompt = "Refined independent instruction";
  assert.deepEqual(h.run("preview", { revision: 1, plan: unrelated }).changes, { agents: [], steps: ["outside"], active: [], invalidated: [] });
  h.run("update", { revision: 1, plan: unrelated });
  assert.equal(h.inspect().revision, 2);
  assert.equal(h.get().runs.research.ticket, ticket);
  const conflicts = structuredClone(unrelated);
  conflicts.steps.find(step => step.id === "research").prompt = "Change in-flight work";
  assert.deepEqual(h.run("preview", { revision: 2, plan: conflicts }).changes.active, ["research"]);
  assert.throws(() => h.run("update", { revision: 2, plan: conflicts }), /laufend|Vorgänge/i);
  h.result(ticket, "SUCCESS");
  assert.equal(h.get().runs.research.status, "SUCCESS");
  assert.match(h.reserve("outside").draft.text, /Refined independent instruction/);
});

test("restoring a serialized backup preserves receipts and sequence and quarantines unverified sends", () => {
  const config = plan();
  config.steps.find(step => step.id === "outside").maxAttempts = 2;
  const origin = harness(config);
  const completed = origin.reserve().ticket;
  origin.begin(completed);
  origin.delivery(completed);
  origin.result(completed, "SUCCESS");
  const waiting = origin.reserve("outside").ticket;
  const submitting = origin.reserve("follow").ticket;
  origin.begin(submitting);
  const backup = JSON.parse(JSON.stringify(origin.run("export").backup));
  assert.equal(backup.pipeline.runs.outside.status, "RESERVED");
  assert.equal(backup.pipeline.runs.follow.status, "SUBMITTING");

  const destination = harness(plan("fresh"));
  const view = (type, fields = {}) => destination.run(type, { pipelineId: config.id, ...fields });
  const restored = view("restore", { backup }).state.pipelines.find(({ plan }) => plan.id === config.id);
  assert.equal(restored.status, "PAUSED");
  assert.equal(restored.sequence, 3);
  assert.equal(restored.runs.research.status, "SUCCESS");
  assert.equal(restored.runs.research.proof, "Independently confirmed result");
  assert.equal(restored.runs.research.delivery, "Visible outgoing turn");
  assert.equal(restored.runs.outside.status, "UNKNOWN");
  assert.equal(restored.runs.outside.ticket, waiting);
  assert.equal(restored.runs.follow.status, "UNKNOWN");
  assert.equal(restored.runs.follow.ticket, submitting);
  assert.equal(restored.agents.primary.used, 1);
  assert.throws(() => view("restore", { backup }), /fehlenden Ablauf/);
  assert.throws(() => view("begin", { ticket: submitting, observation: destination.observe(submitting) }), /Reservier|Zustellung/i);
  const tampered = structuredClone(backup);
  tampered.pipeline.runs.follow.ticket = JSON.stringify([config.id, 1, "follow", 1, "wrong-chat", 3]);
  assert.throws(() => Core.apply(null, { type: "pipeline/restore", backup: tampered, confirmed: true, now: 1000 }), /Chatbindung/i);

  view("control", { status: "READY" });
  view("control", { agent: "independent", status: "READY" });
  view("delivery", { ticket: waiting, outcome: "NOT_SENT", proof: "Visible conversation checked" });
  destination.tick(5000);
  const next = view("reserve", { step: "outside", revision: 1 });
  assert.equal(JSON.parse(next.ticket).at(-1), 4);
  assert.equal(next.state.pipelines.find(({ plan }) => plan.id === config.id).runs.follow.status, "UNKNOWN");
});

test("T096 restores only a budget ledger consistent with the sequence and retained reservations", () => {
  const config = plan();
  config.steps.push({ id: "second", agent: "primary", prompt: "Second step" });
  const origin = harness(config);
  const first = origin.reserve().ticket;
  origin.begin(first);
  origin.delivery(first);
  origin.result(first, "SUCCESS");
  origin.reserve("second");
  const backup = origin.run("export").backup;
  const restore = backup => Core.apply(null, { type: "pipeline/restore", backup, confirmed: true, now: 1000 });
  assert.equal(restore(backup).state.pipelines[0].agents.primary.used, 2);

  const erased = structuredClone(backup);
  erased.pipeline.agents.primary.used = 0;
  assert.throws(() => restore(erased), /Budget/);

  const reassigned = structuredClone(backup);
  reassigned.pipeline.agents.primary.used = 1;
  reassigned.pipeline.agents.independent.used = 1;
  assert.throws(() => restore(reassigned), /Budget/);

  const retry = harness(config);
  retry.delivery(retry.reserve().ticket, "NOT_SENT");
  retry.tick(5000);
  retry.reserve();
  const lowered = structuredClone(retry.run("export").backup);
  assert.equal(restore(lowered).state.pipelines[0].agents.primary.used, 2);
  lowered.pipeline.agents.primary.used = 1;
  lowered.pipeline.agents.independent.used = 1;
  assert.throws(() => restore(lowered), /Budget/);
});

test("rolling back the plan restores instructions without reverting the chat or spent cycle", () => {
  const config = plan();
  const h = harness(config);
  const amended = structuredClone(config);
  amended.steps.find(step => step.id === "outside").prompt = "Temporary instruction";
  h.run("update", { plan: amended, revision: 1 });
  const prior = h.reserve().ticket;
  h.begin(prior);
  h.delivery(prior);
  h.run("control", { agent: "primary", status: "PAUSED" });
  const url = `https://chatgpt.com/g/g-p-${projectId}/c/after-rollback`;
  h.run("handoff", { agent: "primary", generation: 1, step: "research", url,
    checkpoint: { step: "research", generation: 1, ticket: prior, reference: page } });
  assert.throws(() => h.run("rollback", { revision: 2 }), /veraltet/i);
  h.run("rollback", { revision: 3 });
  const after = h.get();
  assert.equal(after.revision, 4);
  assert.equal(after.plan.steps.find(({ id }) => id === "outside").prompt, "Independent");
  assert.equal(after.plan.agents.find(({ id }) => id === "primary").url, url);
  assert.equal(after.agents.primary.used, 1);
  assert.equal(after.agents.primary.generation, 2);
  assert.equal(after.runs.research.checkpoint, page);
  assert.deepEqual(after.retired, ["one-primary"]);
});

for (const sourceKind of ["OBSERVE", "unbound NEW"]) {
  const makeSourceInert = h => {
    if (sourceKind === "OBSERVE") {
      h.get().plan.steps[0].action = "OBSERVE";
      delete h.get().plan.steps[0].prompt;
    } else {
      const agent = h.get().plan.agents[0];
      agent.target = { kind: "NEW" };
      delete agent.binding;
      delete agent.url;
      delete agent.chatId;
    }
  };

  test(`${sourceKind} cannot reserve a handoff from an old ordinary send reservation`, () => {
    const h = harness();
    const { ticket } = h.reserve();
    h.run("control", { agent: "primary", status: "PAUSED" });
    makeSourceInert(h);
    const transfer = { agent: "primary", generation: 1, step: "research",
      checkpoint: { step: "research", generation: 1, ticket, reference: page } };
    assert.throws(() => h.run("handoffReserve", transfer), /Sendebindung/);
    assert.equal(h.get().agents.primary.used, 1);
    assert.equal(h.get().agents.primary.bootstrap, undefined);
    assert.equal(h.get().runs.research.ticket, ticket);
  });

  test(`${sourceKind} cannot begin an already persisted handoff bootstrap`, () => {
    const h = harness();
    const original = h.reserve();
    h.run("control", { agent: "primary", status: "PAUSED" });
    const transfer = { agent: "primary", generation: 1, step: "research",
      checkpoint: { step: "research", generation: 1, ticket: original.ticket, reference: page } };
    const bootstrap = h.run("handoffReserve", transfer);
    assert.equal(h.get().agents.primary.used, 2);
    makeSourceInert(h);
    assert.throws(() => h.begin(bootstrap.ticket), /Sendebindung/);
    assert.equal(h.get().agents.primary.bootstrap.status, "RESERVED");
    assert.equal(h.get().agents.primary.bootstrap.startedAt, undefined);
    assert.equal(h.get().agents.primary.used, 2);
    assert.equal(h.get().runs.research.ticket, original.ticket);
  });
}
