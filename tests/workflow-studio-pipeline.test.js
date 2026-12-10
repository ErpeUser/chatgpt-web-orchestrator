"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");

function workflow(steps, options = {}) {
  return {
    id: "studio", concurrency: 4, steps,
    agents: ["research", "review", "writer", "outside"].map(id => ({
      id, url: `https://chatgpt.com/c/fixture-studio-${id}`, budget: 12
    })),
    ...options
  };
}

function harness(plan, initialState) {
  let state = initialState;
  let now = 1000;
  const action = (type, options = {}) => {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: plan.id, confirmed: true, now, ...options });
    state = JSON.parse(JSON.stringify(result.state));
    return result;
  };
  if (!initialState) action("add", { plan });
  action("control", { status: "READY" });
  const view = () => action("view");
  const reserve = step => action("reserve", { step, revision: view().revision });
  const result = (ticket, output, options = {}) => action("result", {
    ticket, outcome: "SUCCESS", proof: "Verified result", output, ...options
  });
  const begin = ticket => action("begin", {
    ticket, observation: { status: "READY", chatType: "REGULAR", observedAt: now, bindingKey: ticket, model: "fixture-model", effort: "standard" }
  });
  const send = step => {
    const { ticket } = reserve(step);
    begin(ticket);
    action("delivery", { ticket, outcome: "SENT", proof: "Visible original turn" });
    return ticket;
  };
  return { action, view, reserve, result, begin, send, tick: elapsed => { now += elapsed; } };
}

test("ANY and explicit result edges route selected parallel output to a composed prompt without waiting for unrelated work", () => {
  const plan = workflow([
    { id: "generator", agent: "research", group: "research", prompt: "Generate a brief" },
    { id: "parallel", agent: "review", group: "review", prompt: "Independent check" },
    { id: "write", agent: "writer", group: "delivery", join: "ANY", priority: 10,
      needs: [{ step: "generator", on: "RESULT", equals: "accept" }, { step: "parallel" }],
      prompt: "Write in {{language}} for {{generator.audience}}.",
      promptSources: [{ type: "TEMPLATE", template: "format" }, { type: "RESULT", step: "generator" }] },
    { id: "repair", agent: "outside", needs: [{ step: "generator", on: "RESULT", equals: "repair" }], prompt: "Correct it" }
  ], { templates: { format: "Keep it brief." }, variables: { language: "German" } });
  const h = harness(plan);
  const generator = h.send("generator");
  const parallel = h.send("parallel");
  assert.deepEqual(h.view().ready, []);
  assert.throws(() => h.result(generator, { text: "Wrong target", targets: ["repair"] }), /falschen Ziel/);
  h.result(generator, { route: "accept", reference: "https://chatgpt.com/space/page_fixture", variables: { audience: "readers" }, targets: ["write"] });
  assert.deepEqual(h.view().ready, ["write"]);
  assert.equal(h.view().steps.find(step => step.id === "repair").status, "SKIPPED");
  const { draft } = h.reserve("write");
  assert.match(draft.text, /Write in German for readers\./);
  assert.match(draft.text, /Keep it brief\./);
  assert.match(draft.text, /https:\/\/chatgpt\.com\/space\/page_fixture/);
  assert.equal(h.view().steps.find(step => step.id === "parallel").ticket, parallel);
  assert.equal(h.view().metrics.reserved, 3);
});

test("successful repeat scopes each confirmed event and result to its own iteration, independently of technical retry", () => {
  const h = harness(workflow([
    { id: "work", agent: "research", prompt: "Review next item", repeat: 4, repeatWhile: "more", maxAttempts: 2, events: ["review"] },
    { id: "done", agent: "writer", prompt: "Close", needs: [{ step: "work" }] }
  ]));
  const work = () => h.view().steps.find(step => step.id === "work");
  const firstScope = work().eventScope;
  assert.throws(() => h.action("event", { event: "review" }), /Arbeitszyklus/);
  h.action("event", { event: "review", scopes: [firstScope] });
  const technical = h.reserve("work").ticket;
  h.action("delivery", { ticket: technical, outcome: "NOT_SENT", proof: "Verified no outgoing turn" });
  assert.equal(work().eventScope, firstScope);
  assert.equal(work().attempts, 1);
  assert.deepEqual(h.view().ready, []);
  h.tick(5000);
  const first = h.send("work");
  h.result(first, { route: "more" });
  assert.equal(work().iteration, 2);
  assert.equal(work().attempts, 0);
  assert.deepEqual(h.view().ready, []);
  assert.throws(() => h.action("event", { event: "review", scopes: [firstScope] }), /veralteten Arbeitszyklus/);
  assert.throws(() => h.result(first, { route: "more" }), /veraltet/);
  h.action("event", { event: "review", scopes: [work().eventScope] });
  const second = h.send("work");
  h.result(second, { route: "done" });
  assert.deepEqual(h.view().ready, ["done"]);
  assert.equal(h.view().metrics.confirmed, 2);
  assert.equal(h.view().metrics.reserved, 3);
  assert.equal(h.view().state.pipelines[0].archived[0].ticket, first);
  assert.equal(h.view().state.pipelines[0].archived[0].attempts, 2);
});

test("nested group cycles restart scoped group work across backup restore and publish only final output to outside steps", () => {
  const plan = workflow([
    { id: "work", agent: "research", group: "child", prompt: "Group task", events: ["start"] },
    { id: "outside", agent: "outside", prompt: "Integrate", needs: [{ step: "work" }] }
  ], { groupParents: { child: "parent" }, groupRepeats: { parent: 2, child: 2 }, groupLimits: { parent: 1 } });
  let h = harness(plan);
  assert.equal(h.view().steps[0].cycle, 1);
  h.action("control", { group: "parent", status: "PAUSED" });
  h.action("event", { event: "start", scopes: [h.view().steps[0].eventScope] });
  assert.deepEqual(h.view().ready, []);
  h.action("control", { group: "parent", status: "READY" });
  const scopes = new Set();
  for (let count = 0; count < 4; count++) {
    const work = h.view().steps[0];
    assert.ok(!scopes.has(work.eventScope));
    scopes.add(work.eventScope);
    if (count > 0) h.action("event", { event: "start", scopes: [work.eventScope] });
    assert.deepEqual(h.view().ready, ["work"]);
    h.result(h.send("work"), { text: `Result ${count}` });
    if (count === 0) {
      const { backup } = h.action("export");
      const { state } = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true });
      h = harness(plan, state);
      h.action("control", { agent: "research", status: "READY" });
      h.action("control", { agent: "outside", status: "READY" });
    }
  }
  assert.deepEqual(h.view().ready, ["outside"]);
  assert.equal(h.view().metrics.confirmed, 4);
  assert.equal(h.view().state.pipelines[0].archived.length, 3);
});

test("a confirmed live dependency change waits for its affected turn and preserves independent execution", () => {
  const plan = workflow([
    { id: "active", agent: "research", prompt: "Original request" },
    { id: "independent", agent: "review", prompt: "Continue independently" },
    { id: "extra", agent: "outside", prompt: "Independent input" },
    { id: "next", agent: "writer", needs: [{ step: "active" }], prompt: "Next" }
  ]);
  const h = harness(plan);
  const active = h.send("active");
  const independent = h.send("independent");
  const target = structuredClone(plan);
  target.steps[0].prompt = "Changed future instruction";
  target.steps[3].needs.push({ step: "extra" });
  assert.deepEqual(h.action("preview", { revision: 1, plan: target }).changes.active, ["active"]);
  assert.equal(h.action("update", { revision: 1, plan: target, defer: true }).pending, true);
  const extra = h.send("extra");
  assert.equal(h.view().revision, 1);
  h.result(active);
  assert.equal(h.view().revision, 2);
  assert.equal(h.view().pending, undefined);
  assert.deepEqual(h.view().ready, []);
  assert.equal(h.view().steps.find(step => step.id === "independent").ticket, independent);
  assert.equal(h.view().steps.find(step => step.id === "active").status, "SUCCESS");
  h.result(extra);
  assert.deepEqual(h.view().ready, ["next"]);
});

test("a copied template stays independent while a link blocks an obsolete reserved draft after the source text changes", () => {
  const source = workflow([], { id: "source", agents: [], templates: { shared: "Initial shared guidance" } });
  const plan = workflow([
    { id: "linked", agent: "research", promptSources: [{ type: "TEMPLATE", pipeline: source.id, template: "shared" }] },
    { id: "copied", agent: "review", promptSources: [{ type: "TEMPLATE", template: "shared" }] }
  ], { templates: source.templates });
  const h = harness(plan);
  h.action("add", { plan: source, pipelineId: source.id });
  const { ticket, draft } = h.reserve("linked");
  assert.match(draft.text, /Initial shared guidance/);
  h.action("update", { revision: 1, pipelineId: source.id, plan: { ...source, templates: { shared: "New shared guidance" } } });
  assert.throws(() => h.begin(ticket), /Prompt-Quelle hat sich geändert/);
  assert.match(h.reserve("copied").draft.text, /Initial shared guidance/);
});

test("invalid prompt cycles and unreachable execution behind repeating group barriers fail preflight", () => {
  const cycle = workflow([
    { id: "first", agent: "research", promptSources: [{ type: "RESULT", step: "second" }] },
    { id: "second", agent: "writer", prompt: "Second", needs: [{ step: "first" }] }
  ]);
  assert.throws(() => harness(cycle), /Zyklus/);
  const barriers = workflow([
    { id: "first", agent: "research", group: "loop", prompt: "First" },
    { id: "second", agent: "writer", prompt: "Second", needs: [{ step: "first" }] },
    { id: "third", agent: "review", group: "loop", prompt: "Third", needs: [{ step: "second" }] }
  ], { groupRepeats: { loop: 2 } });
  assert.throws(() => harness(barriers), /Zyklus/);
});
