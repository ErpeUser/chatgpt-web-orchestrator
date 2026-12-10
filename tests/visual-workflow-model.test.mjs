import Core from "../orchestrator/core.js";
import assert from "node:assert/strict";
import test from "node:test";
import { applyNodeMoves, changeConnection, copyGroup, countAgents, nullableNumber, displayStatus, insertOnConnection, moveToGroup, placeSteps, removeSteps, withTemplateSource } from "../orchestrator/visual-workflow-model.mjs";

const plan = {
  steps: [
    { id: "research", agent: "a", group: "review" },
    { id: "review", agent: "b", group: "review", needs: [{ step: "research", on: "FAILURE" }] },
    { id: "publish", agent: "c", group: "default", needs: [{ step: "review", on: "SUCCESS" }] }
  ], groupLimits: { review: 1 }, groupRepeats: { review: 2 }
};

test("visual insertion preserves downstream guards and shows a new dependency chain", () => {
  const updated = insertOnConnection(plan, { id: "repair", agent: "c" }, "research", "review");
  assert.deepEqual(updated.steps.at(-1), {
    id: "repair", agent: "c", group: "review", needs: [{ step: "research", on: "FAILURE" }]
  });
  assert.deepEqual(updated.steps[1].needs, [{ step: "repair", on: "SUCCESS" }]);
  assert.deepEqual(updated.steps[2], plan.steps[2]);
  assert.equal(plan.steps.length, 3);
});

test("visual prompt links are distinct from dependency edges and removable independently", () => {
  const connected = changeConnection(plan, "research", "review", "prompt");
  assert.deepEqual(connected.steps[1].needs, plan.steps[1].needs);
  assert.deepEqual(connected.steps[1].promptSources, [{ type: "RESULT", step: "research" }]);
  const disconnected = changeConnection(connected, "research", "review", "prompt", true);
  assert.deepEqual(disconnected.steps[1].promptSources, []);
  assert.deepEqual(disconnected.steps[1].needs, plan.steps[1].needs);
});

test("visual group moves clear orphaned group settings and auto-layout only yields positions", () => {
  const moved = moveToGroup(plan, ["research", "review"], "new-group");
  assert.deepEqual(moved.steps.map(step => step.group), ["new-group", "new-group", "default"]);
  assert.deepEqual(moved.groupLimits, {});
  assert.deepEqual(moved.groupRepeats, {});
  const positions = placeSteps(moved.steps, "TB");
  assert.ok(positions.research.y < positions.review.y && positions.review.y < positions.publish.y);
  assert.equal(plan.steps[0].group, "review");
});

test("nested group edits preserve ancestor controls and end a conditional repeat whose source moves away", () => {
  const nested = {
    ...plan, groupParents: { review: "delivery" }, groupLimits: { delivery: 2, review: 1 },
    groupRepeats: { delivery: 3, review: 2 }, groupRepeatWhile: { delivery: { step: "research", equals: "continue" } },
    groupPreferences: { delivery: { effort: "high" } }, groupExecution: { delivery: "MANUAL", review: "AUTO" }
  };
  const moved = moveToGroup(nested, ["research"], "unrelated");
  assert.deepEqual(moved.groupParents, { review: "delivery" });
  assert.deepEqual(moved.groupPreferences, nested.groupPreferences);
  assert.deepEqual(moved.groupLimits, nested.groupLimits);
  assert.deepEqual(moved.groupExecution, nested.groupExecution);
  assert.deepEqual(moved.groupRepeats, { review: 2 });
  assert.deepEqual(moved.groupRepeatWhile, {});
  const removed = removeSteps(moved, ["review"]);
  assert.deepEqual(removed.groupParents, {});
  assert.deepEqual(removed.groupLimits, {});
  assert.deepEqual(removed.groupPreferences, {});
  assert.deepEqual(removed.groupExecution, {});
  assert.deepEqual(removed.groupRepeats, {});
});

test("visual cross-workflow template links and local copies stay distinct on name clashes", () => {
  const local = { ...plan, id: "local", templates: { handbook: "previous local template" } };
  const source = { id: "origin", templates: { handbook: "shared instructions" } };
  const linked = withTemplateSource(local, "research", source, "handbook");
  assert.deepEqual(linked.steps[0].promptSources, [{ type: "TEMPLATE", pipeline: "origin", template: "handbook" }]);
  assert.deepEqual(linked.templates, local.templates);
  const copied = withTemplateSource(linked, "research", source, "handbook", true);
  assert.deepEqual(copied.steps[0].promptSources.at(-1), { type: "TEMPLATE", template: "handbook-2" });
  assert.equal(copied.templates.handbook, "previous local template");
  assert.equal(copied.templates["handbook-2"], "shared instructions");
  const localCopy = withTemplateSource(copied, "research", copied, "handbook", true);
  assert.deepEqual(localCopy.steps[0].promptSources.at(-1), { type: "TEMPLATE", template: "handbook-3" });
  assert.equal(localCopy.templates["handbook-3"], "previous local template");
});

test("group copies retain nested members, internal inputs and scoped repeat conditions", () => {
  const nested = {
    ...plan, id: "source", agents: [{ id: "a" }, { id: "b" }, { id: "c" }],
    groupParents: { review: "delivery" }, groupLimits: { delivery: 2, review: 1 },
    groupRepeats: { delivery: 3, review: 2 },
    groupRepeatWhile: { delivery: { step: "review", equals: "continue" } },
    groupPreferences: { review: { effort: "high" } },
    groupExecution: { delivery: "MANUAL" },
    steps: plan.steps.map(step => step.id === "review" ? { ...step, promptSources: [{ type: "RESULT", step: "research" }] } : step)
  };
  let nextId = 0;
  const result = copyGroup(nested, nested, "delivery", { createId: () => `copy-${++nextId}` });
  assert.equal(result.ids.length, 2);
  const [research, review] = result.plan.steps.slice(-2);
  assert.notEqual(research.group, "review");
  assert.equal(result.plan.groupParents[research.group], result.group);
  assert.deepEqual(review.needs, [{ step: research.id, on: "FAILURE" }]);
  assert.deepEqual(review.promptSources, [{ type: "RESULT", step: research.id }]);
  assert.deepEqual(result.plan.groupRepeatWhile[result.group], { step: review.id, equals: "continue" });
  assert.equal(result.plan.groupRepeats[result.group], 3);
  assert.deepEqual(result.plan.groupPreferences[research.group], { effort: "high" });
  assert.equal(result.plan.groupExecution[result.group], "MANUAL");
  assert.deepEqual(nested.steps.map(step => step.id), ["research", "review", "publish"]);
});

test("cross-workflow group reuse binds existing approved chats and preserves template and variable scope", () => {
  const origin = {
    id: "origin", agents: [{ id: "writer", budget: 50 }], variables: { brief: "original" },
    templates: { task: "Write {{brief}}" },
    steps: [{ id: "write", agent: "writer", group: "draft", variables: { style: "clear" }, promptSources: [{ type: "TEMPLATE", template: "task" }] }]
  };
  const destination = { id: "destination", agents: [{ id: "approved", budget: 2 }], variables: { brief: "other" }, steps: [] };
  assert.throws(() => copyGroup(destination, origin, "draft"), /Chat/);
  const result = copyGroup(destination, origin, "draft", { agentMap: { writer: "approved" }, createId: () => "new-step" });
  assert.deepEqual(result.plan.agents, destination.agents);
  assert.deepEqual(result.plan.variables, destination.variables);
  assert.equal(result.plan.steps[0].agent, "approved");
  assert.deepEqual(result.plan.steps[0].variables, { brief: "original", style: "clear" });
  assert.deepEqual(result.plan.steps[0].promptSources, [{ type: "TEMPLATE", template: "task", pipeline: "origin" }]);
  assert.throws(() => copyGroup(destination, { ...origin, steps: [{ ...origin.steps[0], needs: [{ step: "outside" }] }] }, "draft", {
    agentMap: { writer: "approved" }
  }), /außerhalb/);
});

test("moving parent and nested nodes together resolves relative positions once without changing configuration", () => {
  const nodes = [
    { id: "group:outer", type: "bundle", position: { x: 100, y: 80 } },
    { id: "group:inner", type: "bundle", parentId: "group:outer", position: { x: 20, y: 30 } },
    { id: "work", type: "step", parentId: "group:inner", position: { x: 24, y: 41 } },
    { id: "peer", type: "step", position: { x: 500, y: 200 } }
  ];
  const result = applyNodeMoves(nodes, [
    { id: "group:outer", position: { x: 150, y: 100 } },
    { id: "group:inner", position: { x: 40, y: 35 } },
    { id: "work", position: { x: 24, y: 41 } }
  ]);
  assert.deepEqual(result, { work: { x: 214, y: 176 }, peer: { x: 500, y: 200 } });
  assert.deepEqual(nodes[0].position, { x: 100, y: 80 });
});

test("only fresh observed activity is live; stale, future and missing observations stay explicit", () => {
  const now = 100000;
  assert.equal(displayStatus({ status: "WORKING", technical: "THINKING", observedAt: now - 1 }, now).label, "Denkt");
  assert.equal(displayStatus({ status: "WORKING", technical: "GENERATING", observedAt: now - 1 }, now).liveActive, true);
  for (const observedAt of [undefined, now - 15000, now + 1]) {
    const displayed = displayStatus({ status: "WORKING", technical: "THINKING", observedAt }, now);
    assert.equal(displayed.liveActive, false);
    assert.equal(displayed.tone, "unknown");
    assert.match(displayed.label, /Unbekannt|Veraltet/);
  }
  assert.equal(displayStatus({ status: "RESERVED" }, now).liveActive, false);
  assert.equal(displayStatus({ status: "SUCCESS", technical: "THINKING", observedAt: now }, now).label, "Abgeschlossen");
  assert.equal(displayStatus({ status: "BLOCKED", technical: "THINKING", observedAt: now }, now).label, "Blockiert");
  assert.equal(displayStatus({}, now).label, "Unbekannt");
});

test("agent overview counts each configured chat once with observed activity before blockers, unknown and open work", () => {
  const now = 100000;
  const agents = ["active", "blocked", "unknown", "waiting", "done", "unused"].map(id => ({ id }));
  const rows = [
    { agent: "active", status: "WORKING", technical: "THINKING", observedAt: now - 1 },
    { agent: "active", status: "WAITING" },
    { agent: "active", status: "FAILURE" },
    { agent: "blocked", status: "BLOCKED" },
    { agent: "blocked", status: "WORKING", technical: "THINKING", observedAt: now - 15000 },
    { agent: "unknown", status: "WORKING", technical: "GENERATING", observedAt: now - 15000 },
    { agent: "unknown", status: "READY" },
    { agent: "waiting", status: "SUCCESS" },
    { agent: "waiting", status: "READY" },
    { agent: "done", status: "SUCCESS" },
    { agent: "done", status: "SKIPPED" },
    { agent: "removed-agent", status: "WORKING", technical: "THINKING", observedAt: now - 1 }
  ];
  const counts = countAgents(agents, rows, now);
  assert.deepEqual(counts, { active: 1, blocked: 1, unknown: 1, waiting: 2, done: 1 });
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), agents.length);
  assert.deepEqual(countAgents([], rows, now), { active: 0, blocked: 0, unknown: 0, waiting: 0, done: 0 });
});


test("existing numeric editors and group copies preserve intentional unlimited limits", () => {
  assert.equal(nullableNumber(""), null);
  assert.equal(nullableNumber(null), null);
  assert.equal(nullableNumber("40"), 40);
  assert.equal(nullableNumber("0"), 0, "invalid zero remains visible to shared validation");
  const unlimited = { ...plan, id: "source", repeat: null, concurrency: null,
    groupLimits: { review: null }, groupRepeats: { review: null },
    steps: plan.steps.map(step => ({ ...step, repeat: null })) };
  let sequence = 0;
  const copied = copyGroup(unlimited, unlimited, "review", { createId: () => `copy-${++sequence}` });
  assert.equal(copied.plan.repeat, null);
  assert.equal(copied.plan.concurrency, null);
  assert.equal(copied.plan.groupLimits[copied.group], null);
  assert.equal(copied.plan.groupRepeats[copied.group], null);
  assert.ok(copied.plan.steps.slice(-2).every(step => step.repeat === null));
});


test("editing numeric form data and copying the graph round-trips nullable limits through real plan validation", () => {
  const config = { id: "editor", repeat: null, concurrency: null,
    agents: [{ id: "chat", url: "https://chatgpt.com/c/editor" }],
    groupRepeats: { loop: null }, groupLimits: { loop: null },
    steps: [{ id: "work", agent: "chat", group: "loop", prompt: "Work", repeat: null }] };
  let state = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true }).state;
  const normalized = state.pipelines[0].plan;
  const form = new FormData();
  for (const key of ["budget", "repeat", "concurrency"]) form.set(key, "");
  const edited = { ...normalized, concurrency: nullableNumber(form.get("concurrency")),
    agents: normalized.agents.map(agent => ({ ...agent, budget: nullableNumber(form.get("budget")) })),
    steps: normalized.steps.map(step => ({ ...step, title: "Edited title", repeat: nullableNumber(form.get("repeat")) })) };
  const copied = copyGroup(edited, edited, "loop", { createId: () => "copy" }).plan;
  state = Core.apply(state, { type: "pipeline/update", pipelineId: "editor", revision: 1, plan: copied, confirmed: true }).state;
  const { backup } = Core.apply(state, { type: "pipeline/export", pipelineId: "editor" });
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup: JSON.parse(JSON.stringify(backup)), confirmed: true }).state.pipelines[0].plan;
  assert.equal(restored.agents[0].budget, null);
  assert.equal(restored.concurrency, null);
  assert.equal(restored.repeat, null);
  assert.equal(restored.steps[0].repeat, null);
  assert.equal(restored.steps[0].title, "Edited title");
  assert.equal(restored.groupRepeats[restored.steps[1].group], null);
  assert.equal(restored.groupLimits[restored.steps[1].group], null);
});


test("waiting presentation includes the confirmed deadline without changing the engine timestamp", () => {
  const row = { status: "WAITING", reason: "Wartet auf den konfigurierten Zeitpunkt.", readyAt: 6000 };
  const shown = displayStatus(row, 1000);
  assert.match(shown.reason, /Wartet/);
  assert.ok(shown.reason.includes(new Date(6000).toLocaleString()));
  assert.equal(row.readyAt, 6000);
});

test("existing graph copies and editor changes round-trip group timing and schedule configuration", () => {
  const config = { id: "timed-editor", schedule: { startAt: 2000, intervalMs: 10000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/a" }, { id: "b", url: "https://chatgpt.com/c/b" }],
    groupParents: { source: "outer", work: "outer" },
    groupTriggers: { work: { needs: [{ group: "source", on: "RESULT", resultStep: "source", equals: "go" }], delayMs: 3000 } },
    steps: [{ id: "source", agent: "a", group: "source", prompt: "Source" },
      { id: "work", agent: "b", group: "work", prompt: "Work", delayMs: 5000, needs: [{ group: "source" }] }] };
  let state = Core.apply(undefined, { type: "pipeline/add", plan: config, confirmed: true, now: 1000 }).state;
  const original = state.pipelines[0].plan;
  let sequence = 0;
  const copied = copyGroup(original, original, "outer", { createId: () => `copy-${++sequence}` }).plan;
  const source = copied.steps.find(step => step.id === "copy-1");
  const work = copied.steps.find(step => step.id === "copy-2");
  assert.equal(work.needs[0].group, source.group);
  assert.equal(copied.groupTriggers[work.group].needs[0].resultStep, source.id);
  assert.equal(copied.groupTriggers[work.group].delayMs, 3000);
  const edited = moveToGroup(copied, [work.id], work.group);
  state = Core.apply(state, { type: "pipeline/update", pipelineId: config.id, revision: 1, plan: edited, confirmed: true, now: 1000 }).state;
  const backup = Core.apply(state, { type: "pipeline/export", pipelineId: config.id }).backup;
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup: JSON.parse(JSON.stringify(backup)), confirmed: true, now: 1000 }).state.pipelines[0];
  assert.deepEqual(restored.plan.schedule, config.schedule);
  assert.equal(restored.schedule?.enabled ?? false, false);
  assert.equal(restored.plan.steps.find(step => step.id === work.id).delayMs, 5000);
  const removed = removeSteps(restored.plan, [source.id]);
  assert.deepEqual(removed.groupTriggers[work.group].needs, []);
  assert.equal(Core.apply(undefined, { type: "pipeline/validate", plan: removed }).issues.some(issue => issue.severity === "ERROR"), false);
});


test("editor execution selection expands nested groups and keeps independent selections exact", async () => {
  const { executionStepIds } = await import("../orchestrator/visual-workflow-model.mjs");
  assert.equal(typeof executionStepIds, "function");
  const grouped = { ...plan, groupParents: { review: "outer" } };
  assert.deepEqual(executionStepIds(grouped, ["group:outer", "review"]), ["research", "review"]);
  assert.deepEqual(executionStepIds(grouped, ["publish", "research"]), ["research", "publish"]);
  assert.deepEqual(executionStepIds(grouped, ["group:missing"]), []);
});
