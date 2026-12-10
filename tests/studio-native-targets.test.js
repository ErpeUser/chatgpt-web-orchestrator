"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");
const Pipeline = require("../orchestrator/pipeline.js");
const Binding = require("../orchestrator/browser-binding.js");

function fixture(extra = {}) {
  let time = 1000;
  let state = Core.apply(undefined, { type: "pipeline/add", confirmed: true, now: time, plan: {
    id: "native", agents: [{ id: "author", target: { kind: "NEW" }, budget: 2 }],
    steps: [{ id: "work", agent: "author", prompt: "Native task" }], ...extra
  } }).state;
  const run = (type, fields = {}) => {
    const result = Core.apply(state, { type: "pipeline/" + type, pipelineId: "native", confirmed: true, now: time, ...fields });
    state = structuredClone(result.state); return result;
  };
  const pipeline = () => state.pipelines[0];
  const key = () => Pipeline.controlKey(state, pipeline(), pipeline().plan.steps[0]);
  const claim = (id = "creation-one") => run("createTarget", { step: "work", creationId: id, generation: 1, controlKey: key() });
  const observed = (fields = {}) => ({ status: "READY", observedAt: time, tabId: 7, documentId: "doc", visitId: "visit",
    conversationUrl: "https://chatgpt.com", empty: true, model: "native", effort: "high", chatType: "REGULAR", ...fields });
  const bind = (fields = {}) => run("bind", { step: "work", agent: "author", generation: 1,
    creationId: "creation-one", controlKey: key(), observation: observed(fields) });
  return { run, pipeline, key, claim, bind, observed, state: () => structuredClone(state), time: value => { time = value; } };
}

test("native creation is eligible only after canonical timing and its atomic claim spends no send budget", () => {
  const h = fixture({ steps: [{ id: "work", agent: "author", prompt: "Native task", delayMs: 2000 }] });
  assert.deepEqual(h.run("view").creationReady, []);
  h.run("start");
  assert.deepEqual(h.run("view").creationReady, []);
  h.time(2999); assert.throws(() => h.claim(), { code: "TARGET_NOT_READY" });
  h.time(3000); assert.deepEqual(h.run("view").creationReady, ["work"]);
  h.claim();
  assert.equal(h.pipeline().agents.author.used, 0);
  assert.throws(() => h.claim("competing-creation"), { code: "CREATION_PENDING" });
  h.bind();
  assert.deepEqual(h.run("view").ready, ["work"]);
  assert.equal(h.pipeline().plan.agents[0].binding.documentId, "doc");
  assert.equal(h.pipeline().agents.author.used, 0);
  assert.equal(h.pipeline().plan.agents[0].url, undefined);
});

test("new regular first-send promotion retains original authority and ticket through export and restore", () => {
  const h = fixture(); h.run("start"); h.claim(); h.bind();
  const key = h.key();
  const { ticket, draft } = h.run("reserve", { step: "work", revision: 1 });
  h.run("begin", { ticket, controlKey: key, observation: { ...h.observed(), bindingKey: ticket } });
  h.time(1001);
  h.run("delivery", { ticket, outcome: "SENT", proof: "Matching native user receipt", conversationUrl: "https://chatgpt.com/c/created",
    tabId: 7, documentId: "doc", visitId: "visit" });
  assert.equal(h.pipeline().plan.agents[0].url, "https://chatgpt.com/c/created");
  assert.equal(h.key(), key, "same conversation promotion does not relabel old control authority");
  assert.equal(h.pipeline().runs.work.ticket, ticket);
  assert.equal(h.pipeline().runs.work.proposalControlKey, draft.proposalControlKey);
  assert.equal(h.pipeline().agents.author.used, 1);
  assert.equal(h.pipeline().agents.author.generation, JSON.parse(ticket)[3]);
  h.run("result", { ticket, outcome: "SUCCESS", proof: "Verified result", output: { text: "Complete" } });
  const proposal = structuredClone(h.pipeline().plan); proposal.name = "Valid first-send proposal";
  assert.doesNotThrow(() => h.run("update", { plan: proposal, origin: "AI", revision: 1,
    proposal: { step: "work", ticket, controlKey: draft.proposalControlKey } }));
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, now: 1002, backup: h.run("export").backup });
  assert.equal(restored.state.pipelines[0].agents.author.used, 1);
});

test("native bind rejects wrong mode, wrong project, stale control and conflicting known visit", () => {
  const projectUrl = "https://chatgpt.com/g/g-p-chosen/project";
  const h = fixture({ agents: [{ id: "author", target: { kind: "NEW", projectUrl }, preferences: { chatType: "TEMPORARY" } }] });
  h.run("start"); h.claim();
  assert.throws(() => h.bind({ conversationUrl: projectUrl, projectUrl }), { code: "CHAT_TYPE_MISMATCH" });
  assert.throws(() => h.bind({ chatType: "TEMPORARY", conversationUrl: "https://chatgpt.com/g/g-p-wrong/project",
    projectUrl: "https://chatgpt.com/g/g-p-wrong/project" }), { code: "PROJECT_MISMATCH" });
  const control = h.key(); h.run("stopAll");
  assert.throws(() => h.run("bind", { step: "work", agent: "author", generation: 1, creationId: "creation-one", controlKey: control,
    observation: h.observed({ chatType: "TEMPORARY", conversationUrl: projectUrl, projectUrl }) }), { code: "CONTROL_REVOKED" });
  assert.equal(h.pipeline().plan.agents[0].binding, undefined);
  assert.equal(Binding.matches({ tabId: 1, documentId: "a", visitId: "v1" }, { tabId: 1, documentId: "a", visitId: "v2" }), false);
  assert.equal(Binding.matches({ tabId: 1, documentId: "a", visitId: "v1" }, { tabId: 1, documentId: "a", visitId: "v1" }), true);
});


test("a pending native creation owns its document and concurrency slot before any send reservation", () => {
  const h = fixture({ concurrency: 1, agents: [{ id: "author", target: { kind: "NEW" } }, { id: "second", target: { kind: "NEW" } }],
    steps: [{ id: "work", agent: "author", prompt: "First" }, { id: "other", agent: "second", prompt: "Second" }] });
  h.run("start"); h.claim();
  assert.deepEqual(h.run("view").creationReady, ["work"]);
  h.run("targetProgress", { step: "work", creationId: "creation-one", progress: { tabId: 7, documentId: "doc", visitId: "visit" } });
  h.run("add", { plan: { id: "other-workflow", agents: [{ id: "other", target: { kind: "NEW" },
    binding: { tabId: 7, documentId: "doc", visitId: "visit", documentUrl: "https://chatgpt.com", chatType: "REGULAR" } }],
    steps: [{ id: "compete", agent: "other", prompt: "Competing send" }] } });
  const other = Core.apply(h.state(), { type: "pipeline/view", pipelineId: "other-workflow", now: 1000 });
  assert.deepEqual(other.ready, [], "the pre-reservation creation already owns the physical document");
  h.bind();
  assert.equal(h.pipeline().agents.author.used, 0);
});

test("export and restore retain an unknown creation instead of authorizing a replacement", () => {
  const h = fixture(); h.run("start"); h.claim();
  h.run("targetProgress", { step: "work", creationId: "creation-one", progress: { tabId: 7, documentId: "doc", projectSubmitted: true } });
  let state = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, now: 1001, backup: h.run("export").backup }).state;
  assert.equal(state.pipelines[0].agents.author.creation.id, "creation-one");
  assert.equal(state.pipelines[0].agents.author.creation.projectSubmitted, true);
  state = Core.apply(state, { type: "pipeline/start", pipelineId: "native", confirmed: true, now: 1002 }).state;
  state = Core.apply(state, { type: "pipeline/control", pipelineId: "native", agent: "author", status: "READY", confirmed: true, now: 1003 }).state;
  const pipeline = state.pipelines[0];
  assert.throws(() => Core.apply(state, { type: "pipeline/createTarget", pipelineId: "native", step: "work", creationId: "different",
    generation: 1, controlKey: Pipeline.controlKey(state, pipeline, pipeline.plan.steps[0]), confirmed: true, now: 1004 }), { code: "CREATION_PENDING" });
  assert.equal(pipeline.agents.author.used, 0);
});

test("ordinary OBSERVE seeds reject stale, future and revoked controls while accepting asynchronous readback", () => {
  const h = fixture({ agents: [{ id: "author", url: "https://chatgpt.com/c/manual" }],
    steps: [{ id: "work", agent: "author", action: "OBSERVE", observeWhen: "CURRENT_COMPLETED" }] });
  h.run("start"); const controlKey = h.key();
  const observation = { status: "ANSWERED", observedAt: 1000, replyId: "manual-reply", replySequence: 4,
    proof: "Visible native completion", bindingKey: h.run("view").steps[0].physicalKey };
  h.time(17000);
  assert.throws(() => h.run("observe", { step: "work", revision: 1, controlKey, observation }), { code: "OBSERVATION_STALE" });
  assert.throws(() => h.run("observe", { step: "work", revision: 1, controlKey,
    observation: { ...observation, observedAt: 17001 } }), { code: "OBSERVATION_STALE" });
  h.run("control", { status: "PAUSED" }); h.run("start");
  assert.throws(() => h.run("observe", { step: "work", revision: 1, controlKey,
    observation: { ...observation, observedAt: 16999 } }), { code: "CONTROL_REVOKED" });
  h.run("observe", { step: "work", revision: 1, controlKey: h.key(), observation: { ...observation, observedAt: 16999 } });
  assert.equal(h.pipeline().runs.work.status, "SUCCESS");
  assert.equal(h.pipeline().sequence, 0);
});


test("named projects require correlated creation evidence and keep their observed identity through promotion and restore", () => {
  const h = fixture({ agents: [{ id: "author", target: { kind: "NEW", projectName: "Requested Project" }, budget: 4 }] });
  const projectUrl = "https://chatgpt.com/g/g-p-created/project";
  const project = { projectUrl, projectName: "Requested Project", conversationUrl: projectUrl };
  h.run("start"); h.claim();
  assert.throws(() => h.bind(project), { code: "PROJECT_IDENTITY_UNVERIFIED" });
  h.run("targetProgress", { step: "work", creationId: "creation-one", progress: { projectSubmitted: true, projectUrl,
    tabId: 7, documentId: "doc", visitId: "visit" } });
  h.bind(project);
  const { ticket } = h.run("reserve", { step: "work", revision: 1 });
  h.run("begin", { ticket, controlKey: h.key(), observation: { ...h.observed(project), bindingKey: ticket } });
  h.run("delivery", { ticket, outcome: "SENT", proof: "Matching user turn", conversationUrl: projectUrl.replace("/project", "/c/created"),
    tabId: 7, documentId: "doc", visitId: "visit" });
  assert.equal(h.run("view").config.agents[0].binding.projectUrl, projectUrl);
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, now: 1001, backup: h.run("export").backup });
  assert.equal(restored.state.pipelines[0].plan.agents[0].chatId, "created");
});

test("first-send URL enrichment rejects every changed known identity component and retains its original claim", () => {
  for (const changed of [{ tabId: 8 }, { documentId: "other" }, { visitId: "other" }]) {
    const h = fixture(); h.run("start"); h.claim(); h.bind();
    const { ticket } = h.run("reserve", { step: "work", revision: 1 });
    h.run("begin", { ticket, controlKey: h.key(), observation: { ...h.observed(), bindingKey: ticket } });
    assert.throws(() => h.run("delivery", { ticket, outcome: "SENT", proof: "Unrelated turn", conversationUrl: "https://chatgpt.com/c/other",
      tabId: 7, documentId: "doc", visitId: "visit", ...changed }), { code: "BINDING_CHANGED" });
    assert.equal(h.pipeline().runs.work.status, "SUBMITTING");
    assert.equal(h.pipeline().plan.agents[0].url, undefined);
    assert.equal(h.pipeline().agents.author.used, 1);
  }
});

test("a promoted regular NEW source retains the existing paid handoff and restorable receipt", () => {
  const h = fixture({ agents: [{ id: "author", target: { kind: "NEW" }, budget: 5 }] });
  h.run("start"); h.claim(); h.bind();
  const { ticket } = h.run("reserve", { step: "work", revision: 1 });
  h.run("begin", { ticket, observation: { ...h.observed(), bindingKey: ticket } });
  h.run("delivery", { ticket, outcome: "SENT", proof: "Matching source", conversationUrl: "https://chatgpt.com/c/created", tabId: 7, documentId: "doc", visitId: "visit" });
  const checkpoint = { step: "work", ticket, generation: 2, reference: "Confirmed checkpoint" };
  h.run("control", { agent: "author", status: "PAUSED" });
  const bootstrap = h.run("handoffReserve", { agent: "author", step: "work", generation: 2, checkpoint });
  h.run("begin", { ticket: bootstrap.ticket, observation: { ...h.observed({ tabId: 9, documentId: "replacement", visitId: "replacement-visit" }), bindingKey: bootstrap.ticket } });
  h.run("delivery", { ticket: bootstrap.ticket, outcome: "SENT", proof: "Matching replacement", conversationUrl: "https://chatgpt.com/c/replacement", tabId: 9, documentId: "replacement", visitId: "replacement-visit" });
  h.run("handoff", { agent: "author", step: "work", generation: 2, checkpoint, bootstrapTicket: bootstrap.ticket,
    url: "https://chatgpt.com/c/replacement", tabId: 9, documentId: "replacement", visitId: "replacement-visit" });
  const restored = Core.apply(undefined, { type: "pipeline/restore", confirmed: true, now: 1001, backup: h.run("export").backup });
  assert.equal(restored.state.pipelines[0].agents.author.used, 2);
  assert.equal(restored.state.pipelines[0].plan.agents[0].chatId, "replacement");
});
