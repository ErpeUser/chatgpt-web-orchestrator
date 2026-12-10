"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const Core = require("../orchestrator/core.js");
const path = require("node:path").join(__dirname, "../orchestrator/browser-runner.js");
const Runner = existsSync(path) ? require(path) : {};

function fixture(steps, options = {}, clock) {
  assert.equal(typeof Runner.create, "function", "the packaged browser runner is required");
  let time = clock ?? 100000;
  const now = () => clock == null ? ++time : time;
  const plan = { id: "live", concurrency: 3,
    agents: ["a", "b", "c"].map(id => ({ id, url: `https://chatgpt.com/c/${id}`, budget: 8 })),
    steps, ...options };
  let state = Core.apply(undefined, { type: "pipeline/add", plan, confirmed: true, now: now() }).state;
  const saved = {};
  const store = { run: async action => {
    const result = Core.apply(state, { now: now(), ...action });
    state = structuredClone(result.state);
    return result;
  }, inspect: async callback => callback(structuredClone(state)) };
  const storage = { get: async () => structuredClone(saved), set: async value => {
    for (const key of Object.keys(saved)) delete saved[key];
    Object.assign(saved, structuredClone(value));
  } };
  const sent = [], checked = [], reloaded = [], observations = new Map();
  let failure, preparation, sendCheck;
  const driver = {
    prepare: async job => {
      checked.push(structuredClone(job));
      if (preparation) return typeof preparation === "function" ? preparation(job) : preparation;
      return { status: "READY", chatType: "REGULAR", model: job.expected.model || "fixture-model", effort: job.expected.effort || "high",
        observedAt: now(), conversationUrl: job.url, tabId: job.url.charCodeAt(job.url.length - 1), documentId: "fixture" };
    },
    send: async job => { const receipt = sendCheck && await sendCheck(job); sent.push(structuredClone(job)); if (failure) throw new Error(failure); return receipt || { outcome: "SENT", proof: "Visible matching user turn", ...(job.kind === "HANDOFF" && { url: "https://chatgpt.com/c/replacement" }) }; },
    observe: async job => {
      const observed = observations.get(job.observationTicket ?? job.ticket);
      return typeof observed === "function" ? observed(job) : observed ?? (job.kind === "HANDOFF" ?
        { status: "ANSWERED", observedAt: now(), delivered: true, url: "https://chatgpt.com/c/replacement", text: "BINDUNG_BEREIT" } :
        { status: "THINKING", observedAt: now(), delivered: true });
    },
    reload: async job => { reloaded.push(job.ticket); }
  };
  const create = () => Runner.create({ store, storage, driver, now });
  const reply = (job, output = { text: "Complete" }) => {
    observations.set(job.ticket, { status: "ANSWERED", observedAt: now(), delivered: true,
      text: `[STUDIO_RESULT]\n${JSON.stringify({ ticket: job.ticket, status: "SUCCESS", output })}\n[/STUDIO_RESULT]`, proof: job.url });
  };
  return { runner: create(), create, sent, checked, reloaded, reply, store, saved, now,
    state: () => structuredClone(state), observations, advance: ms => { time += ms; },
    onSend: value => { sendCheck = value; }, fail: value => { failure = value; }, prepare: value => { preparation = value; } };
}

test("browser runner sends parallel work once and starts a result-fed join only after its chosen inputs", async () => {
  const h = fixture([
    { id: "first", agent: "a", prompt: "First" },
    { id: "second", agent: "b", prompt: "Second" },
    { id: "join", agent: "c", prompt: "Combine", needs: [{ step: "first" }, { step: "second" }],
      promptSources: [{ type: "RESULT", step: "first" }, { type: "RESULT", step: "second" }] }
  ]);
  await h.runner.start("live");
  await h.runner.tick();
  assert.equal(h.sent.length, 2);
  await h.runner.tick();
  assert.equal(h.sent.length, 2);
  h.reply(h.sent[0], { text: "one" });
  await h.runner.tick();
  assert.equal(h.sent.length, 2);
  h.reply(h.sent[1], { text: "two" });
  await h.runner.tick();
  assert.equal(h.sent.length, 3);
  assert.match(h.sent[2].text, /one/);
  assert.match(h.sent[2].text, /two/);
  assert.equal(h.checked.length, 3, "actual preferences are checked before every managed message");
});

test("a service worker restart reconciles a sent turn and never retries an ambiguous send", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Do it" }]);
  h.fail("channel closed after click");
  await h.runner.start("live");
  await h.runner.tick();
  const restarted = h.create();
  await restarted.tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].runs.task.status, "WORKING", "observed matching turn reconciles delivery");
  h.reply(h.sent[0]);
  await restarted.tick();
  assert.equal(h.state().pipelines[0].runs.task.status, "SUCCESS");
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});

test("unconfirmed output does not pretend a result or approval was accepted", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Do it", completion: "APPROVAL" }]);
  await h.runner.start("live"); await h.runner.tick();
  h.reply(h.sent[0]); await h.runner.tick();
  assert.equal(h.state().pipelines[0].runs.task.status, "WORKING");
  assert.equal(h.sent.length, 1);
});

test("long thinking never triggers reload and pause prevents new messages", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Do it", repeat: 2 }]);
  await h.runner.start("live"); await h.runner.tick();
  await h.runner.pause("live");
  h.reply(h.sent[0]); await h.runner.tick();
  assert.equal(h.sent.length, 1);
  assert.deepEqual(h.reloaded, []);
});

test("model mismatch blocks sending and loading retries reuse the same reservation", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Do it", preferences: { effort: "max" } }]);
  h.prepare({ status: "LOADING" });
  await h.runner.start("live"); await h.runner.tick(); await h.runner.tick();
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
  assert.equal(h.sent.length, 0);
  h.prepare({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: h.now() });
  await h.runner.tick();
  assert.equal(h.sent.length, 0);
});

test("structured feedback is bound to the exact ticket and cannot supply authority or unbounded output", () => {
  assert.equal(typeof Runner.parseReply, "function");
  const receipt = value => `[STUDIO_RESULT]${JSON.stringify(value)}[/STUDIO_RESULT]`;
  assert.equal(Runner.parseReply(receipt({ ticket: "old", status: "SUCCESS" }), "new").status, "INVALID");
  assert.equal(Runner.parseReply("I am done", "new").status, "MISSING");
  assert.equal(Runner.parseReply(receipt({ ticket: "new", status: "SUCCESS", output: { text: "x".repeat(12001) } }), "new").status, "INVALID");
  const parsed = Runner.parseReply(receipt({ ticket: "new", status: "SUCCESS", permissions: ["write"], budget: 999, output: { text: "ok" } }), "new");
  assert.equal(parsed.status, "SUCCESS");
  assert.equal(parsed.budget, undefined);
  assert.equal(parsed.permissions, undefined);
});

test("context handoff spends a bootstrap reservation and resumes the same step only after binding the replacement", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue verified work" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const original = h.sent[0];
  h.observations.set(original.ticket, { status: "CONTEXT", delivered: true, observedAt: h.now(), proof: original.url });
  await h.runner.tick();
  assert.equal(h.sent[1]?.kind, "HANDOFF");
  assert.match(h.sent[1].text, /BINDUNG_BEREIT/);
  await h.runner.tick();
  const pipeline = h.state().pipelines[0];
  assert.equal(pipeline.agents.a.generation, 2);
  assert.equal(pipeline.plan.agents[0].url, "https://chatgpt.com/c/replacement");
  assert.equal(h.sent.length, 3);
  assert.equal(pipeline.agents.a.used, 3, "original, neutral bootstrap and continuation are all charged");
  assert.match(h.sent[2].text, /page_checkpoint/);
  assert.equal(pipeline.runs.task.status, "WORKING");
});

test("missing checkpoint never turns a context-full response into a blind resend", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Non-idempotent work" }]);
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const original = h.sent[0];
  h.observations.set(original.ticket, { status: "CONTEXT", delivered: true, observedAt: h.now(), proof: original.url });
  await h.runner.tick(); await h.runner.tick();
  assert.equal(h.sent.length, 1);
  assert.match(h.saved.jobs[original.ticket].issue, /Checkpoint/);
});

test("generated result instructions include downstream route choices and reject an empty required prompt source", async () => {
  const h = fixture([
    { id: "decide", agent: "a", prompt: "Decide" },
    { id: "use", agent: "b", prompt: "Execute brief", needs: [{ step: "decide", on: "RESULT", equals: "accept" }],
      promptSources: [{ type: "RESULT", step: "decide" }] }
  ]);
  await h.runner.start("live"); await h.runner.tick();
  assert.match(h.sent[0].text, /accept/);
  const job = h.sent[0];
  h.observations.set(job.ticket, { status: "ANSWERED", observedAt: h.now(), delivered: true, text:
    `[STUDIO_RESULT]${JSON.stringify({ ticket: job.ticket, status: "SUCCESS" })}[/STUDIO_RESULT]` });
  await h.runner.tick();
  assert.equal(h.state().pipelines[0].runs.decide.status, "WORKING");
  assert.match(h.saved.jobs[job.ticket].issue, /Prompt-Quelle/);
});

test("an earlier task checkpoint is never relabeled as the current task's handoff", async () => {
  const h = fixture([
    { id: "old", agent: "a", prompt: "Old task" },
    { id: "current", agent: "a", prompt: "Different task", needs: [{ step: "old" }] }
  ]);
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const old = h.sent[0];
  h.observations.set(old.ticket, { status: "ANSWERED", observedAt: h.now(), delivered: true, text:
    `[STUDIO_RESULT]${JSON.stringify({ ticket: old.ticket, status: "SUCCESS", output: { text: "Old result" }, checkpoint: "Old task checkpoint" })}[/STUDIO_RESULT]` });
  await h.runner.tick();
  const current = h.sent[1];
  h.observations.set(current.ticket, { status: "CONTEXT", delivered: true, observedAt: h.now(), proof: current.url });
  await h.runner.tick();
  assert.equal(h.sent.length, 2);
  assert.match(h.saved.jobs[current.ticket].issue, /Checkpoint/);
});

test("manual execution is skipped by automation but a selected reserved step can be explicitly sent", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Manual work", execution: "MANUAL" }]);
  await h.runner.start("live"); await h.runner.tick();
  assert.equal(h.sent.length, 0);
  await h.store.run({ type: "pipeline/reserve", pipelineId: "live", step: "task", revision: 1, confirmed: true });
  await h.runner.start("live", { onlyStep: "task" }); await h.runner.tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});

test("network recovery resumes only an automatic pause and preserves an explicit agent pause", async () => {
  const steps = [{ id: "first", agent: "a", prompt: "First" }, { id: "next", agent: "a", prompt: "Next", needs: [{ step: "first" }] }];
  for (const manual of [false, true]) {
    const h = fixture(steps);
    await h.runner.start("live"); await h.runner.tick();
    if (manual) await h.store.run({ type: "pipeline/control", pipelineId: "live", agent: "a", status: "PAUSED", confirmed: true });
    const job = h.sent[0];
    h.observations.set(job.ticket, { status: "DISCONNECTED", observedAt: h.now(), delivered: true });
    await h.runner.tick();
    h.reply(job); await h.runner.tick();
    assert.equal(h.sent.length, manual ? 1 : 2);
  }
});

test("crash recovery reconnects its durable reservation intent without another budget charge", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Work" }]);
  await h.runner.start("live");
  const original = h.store.run;
  let lost = false;
  h.store.run = async action => {
    const result = await original(action);
    if (action.type === "pipeline/reserve" && !lost) { lost = true; throw new Error("Worker lost the reserve response"); }
    return result;
  };
  await h.runner.tick();
  assert.equal(h.sent.length, 0);
  await h.create().tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});

test("a durable reservation intent survives a paused restart and does not adopt a competing manual reservation", async () => {
  for (const manual of [false, true]) {
    const h = fixture([{ id: "task", agent: "a", prompt: "Work" }]);
    await h.runner.start("live");
    const original = h.store.run;
    h.store.run = async action => {
      if (action.type !== "pipeline/reserve") return original(action);
      await original(manual ? { ...action, owner: undefined } : action);
      throw new Error("Reservation response interrupted");
    };
    await h.runner.tick();
    h.store.run = original;
    await h.store.run({ type: "pipeline/control", pipelineId: "live", status: "PAUSED", confirmed: true });
    const restarted = h.create();
    await restarted.tick();
    assert.equal(h.sent.length, 0);
    await restarted.start("live"); await restarted.tick();
    assert.equal(h.sent.length, manual ? 0 : 1);
    assert.equal(h.state().pipelines[0].agents.a.used, 1);
  }
});

test("plain response text remains usable by a following prompt without relying on cross-chat link access", async () => {
  const h = fixture([{ id: "source", agent: "a", prompt: "Generate", completion: "RESPONSE" },
    { id: "next", agent: "b", prompt: "Use generated brief", promptSources: [{ type: "RESULT", step: "source" }] }]);
  await h.runner.start("live"); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "ANSWERED", observedAt: h.now(), delivered: true, text: "Specific generated brief XYZ" });
  await h.runner.tick();
  assert.equal(h.sent.length, 2);
  assert.match(h.sent[1].text, /Specific generated brief XYZ/);
});

test("a handoff reservation lost before runtime persistence reconnects without spending another bootstrap budget", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "CONTEXT", delivered: true, observedAt: h.now() });
  const original = h.store.run;
  let lost = false;
  h.store.run = async action => {
    const result = await original(action);
    if (action.type === "pipeline/handoffReserve" && !lost) { lost = true; throw new Error("Worker lost the handoff receipt"); }
    return result;
  };
  await h.runner.tick();
  assert.equal(h.state().pipelines[0].agents.a.bootstrap.status, "RESERVED");
  assert.equal(h.sent.length, 1);
  const restarted = h.create();
  await restarted.tick();
  assert.equal(h.sent[1]?.kind, "HANDOFF");
  await restarted.tick();
  assert.equal(h.sent.length, 3);
  assert.equal(h.state().pipelines[0].agents.a.used, 3);
});

test("pausing during replacement observation prevents automatic binding and continuation at every scope", async () => {
  for (const scope of [{ agent: "a" }, { group: "g" }, {}]) {
    const h = fixture([{ id: "task", agent: "a", group: "g", prompt: "Continue" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
    await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
    h.observations.set(h.sent[0].ticket, { status: "CONTEXT", delivered: true, observedAt: h.now() });
    await h.runner.tick();
    const bootstrap = h.sent[1];
    h.observations.set(bootstrap.ticket, async () => {
      await h.store.run({ type: "pipeline/control", pipelineId: "live", status: "PAUSED", ...scope, confirmed: true });
      return { status: "ANSWERED", observedAt: h.now(), delivered: true, url: "https://chatgpt.com/c/replacement", text: "BINDUNG_BEREIT" };
    });
    await h.runner.tick();
    assert.equal(h.state().pipelines[0].agents.a.generation, 1);
    assert.equal(h.sent.length, 2);
  }
});

test("a manual pause during a fresh network observation cannot be undone by stale automatic recovery", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Work" }]);
  await h.runner.start("live"); await h.runner.tick();
  const job = h.sent[0];
  h.observations.set(job.ticket, { status: "DISCONNECTED", delivered: true, observedAt: h.now() });
  await h.runner.tick();
  h.observations.set(job.ticket, async () => {
    await h.store.run({ type: "pipeline/control", pipelineId: "live", agent: "a", status: "PAUSED", confirmed: true });
    return { status: "THINKING", delivered: true, observedAt: h.now() };
  });
  await h.runner.tick();
  assert.equal(h.state().pipelines[0].agents.a.status, "PAUSED");
  assert.equal(h.state().pipelines[0].agents.a.pauseReason, undefined);
});

test("recovery observes the second reload result before escalating to another conversation", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const original = h.sent[0];
  h.observations.set(original.ticket, { status: "HUNG", delivered: true, hydrated: true,
    composerEmpty: true, generating: false, quietSince: 1, observedAt: h.now() });
  await h.runner.tick(); await h.runner.tick();
  assert.equal(h.reloaded.length, 2);
  assert.equal(h.sent.length, 1, "the second reload may have repaired the current conversation");
  h.reply(original); await h.runner.tick();
  assert.equal(h.state().pipelines[0].runs.task.status, "SUCCESS");
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});


test("handoff keeps actual prepared destination identity and unlimited budgets through the send caller", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue verified work" }], {
    reference: "https://chatgpt.com/space/page_checkpoint",
    agents: [{ id: "a", url: "https://chatgpt.com/c/a", budget: null }]
  });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "CONTEXT", observedAt: h.now(), delivered: true, proof: "Context limit" });
  h.prepare(job => ({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: h.now(),
    conversationUrl: job.kind === "HANDOFF" ? "https://chatgpt.com/c/replacement" : job.url, tabId: 8, documentId: "handoff-destination" }));
  await h.runner.tick();
  const bootstrap = h.state().pipelines[0].agents.a.bootstrap;
  assert.equal(bootstrap.destination.chatId, "replacement");
  assert.equal(bootstrap.destination.binding.documentId, "handoff-destination");
  assert.equal(h.sent.length, 2);
});


test("final handoff authorization requires its claimed native document and prepared URL", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue verified work" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "CONTEXT", observedAt: h.now(), delivered: true, proof: "Context limit" });
  h.prepare(job => ({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: h.now(),
    conversationUrl: job.kind === "HANDOFF" ? "https://chatgpt.com/c/replacement" : job.url, tabId: 8, documentId: "handoff-destination" }));
  const authorizations = [];
  h.onSend(async job => {
    if (job.kind !== "HANDOFF") return;
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    h.saved.jobs[job.ticket].documentId = "stale-document";
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    h.saved.jobs[job.ticket].documentId = job.documentId;
    h.saved.jobs[job.ticket].preparedUrl = "https://chatgpt.com/c/stale-destination";
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    h.saved.jobs[job.ticket].preparedUrl = job.preparedUrl;
  });
  await h.runner.tick();
  assert.deepEqual(authorizations, [true, false, false]);
  assert.equal(h.sent.length, 2);
});


test("runner carries recorded visit identity through final handoff authorization", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue verified work" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "CONTEXT", observedAt: h.now(), delivered: true, proof: "Context limit" });
  h.prepare(job => ({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: h.now(),
    conversationUrl: job.kind === "HANDOFF" ? "https://chatgpt.com/c/replacement" : job.url,
    tabId: 8, documentId: "handoff-destination", visitId: "visit-one" }));
  const authorizations = [], visits = [];
  h.onSend(async job => {
    if (job.kind !== "HANDOFF") return;
    visits.push(job.visitId);
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    h.saved.jobs[job.ticket].visitId = "visit-two";
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    delete h.saved.jobs[job.ticket].visitId;
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
    h.saved.jobs[job.ticket].visitId = job.visitId;
    authorizations.push(await h.runner.authorize(job.ticket, job.url));
  });
  await h.runner.tick();
  assert.deepEqual(visits, ["visit-one"]);
  assert.deepEqual(authorizations, [true, false, false, true]);
  assert.equal(h.state().pipelines[0].agents.a.bootstrap.destination.binding.visitId, "visit-one");
});

for (const status of ["UNKNOWN", "SENT"]) test(`runner handoff reconciliation forwards a changed native visit from ${status} and waits for the matching visit`, async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Continue verified work" }], { reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  h.observations.set(h.sent[0].ticket, { status: "CONTEXT", observedAt: h.now(), delivered: true, proof: "Context limit" });
  h.prepare(job => ({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", observedAt: h.now(),
    conversationUrl: job.url, tabId: 8, documentId: "handoff-destination", visitId: "visit-one" }));
  if (status === "UNKNOWN") h.fail("Bootstrap receipt uncertain");
  await h.runner.tick();
  const ticket = h.state().pipelines[0].agents.a.bootstrap.ticket;
  const observed = { status: "ANSWERED", observedAt: h.now(), delivered: true, proof: "Visible bootstrap",
    url: "https://chatgpt.com/c/replacement", tabId: 8, documentId: "handoff-destination", text: "BINDUNG_BEREIT" };
  h.observations.set(ticket, { ...observed, visitId: "visit-two" });
  await h.runner.tick();
  assert.equal(h.state().pipelines[0].agents.a.bootstrap.status, status);
  assert.equal(h.state().pipelines[0].plan.agents[0].url, "https://chatgpt.com/c/a");
  h.fail(undefined);
  h.observations.set(ticket, { ...observed, visitId: "visit-one" });
  await h.runner.tick();
  assert.equal(h.state().pipelines[0].agents.a.generation, 2);
  assert.equal(h.state().pipelines[0].plan.agents[0].binding.visitId, "visit-one");
});


test("runner schedules only after explicit arming and two restarted runners retain one complete due run", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Scheduled" }], { schedule: { startAt: 2000, intervalMs: 10000 } }, 1000);
  await h.runner.start("live", { scheduled: true });
  assert.equal((await h.runner.tick()).nextWakeAt, 2000);
  assert.equal(h.sent.length, 0);
  h.advance(1000);
  const restarted = h.create();
  await Promise.all([h.runner.tick(), restarted.tick()]);
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].activation.scheduledAt, 2000);
  await h.create().tick();
  assert.equal(h.sent.length, 1);
  h.advance(1000); h.reply(h.sent[0]);
  await h.create().tick();
  assert.equal(h.state().pipelines[0].runs.task.status, "SUCCESS", "concurrent tick persistence retains the one active job");
  h.advance(35000);
  assert.equal((await h.create().tick()).nextWakeAt, 42000);
  assert.equal(h.sent.length, 2, "three missed intervals produce one new run");
  await h.runner.pause("live");
  h.advance(20000); await h.create().tick();
  assert.equal(h.sent.length, 2);
});

test("runner obeys inherited delay and exposes the earliest future wake", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Timed" }], { preferences: { delayMs: 5000 } }, 1000);
  await h.runner.start("live");
  assert.equal((await h.runner.tick()).nextWakeAt, 6000);
  h.advance(4999); await h.runner.tick(); assert.equal(h.sent.length, 0);
  h.advance(1); await h.runner.tick(); assert.equal(h.sent.length, 1);
});

test("runner includes configured group result routes in the existing result contract", async () => {
  const h = fixture([
    { id: "source", agent: "a", group: "source", prompt: "Choose", completion: "RESPONSE" },
    { id: "next", agent: "b", group: "next", prompt: "Next" }
  ], { groupTriggers: { next: { needs: [{ group: "source", on: "RESULT", resultStep: "source", equals: "approved-route" }] } } });
  await h.runner.start("live"); await h.runner.tick();
  assert.equal(h.sent.length, 1);
  assert.match(h.sent[0].text, /approved-route/);
});


test("selected steps remain the only execution scope across ticks and runner restart", async () => {
  const h = fixture([
    { id: "first", agent: "a", prompt: "First" },
    { id: "second", agent: "b", prompt: "Second" },
    { id: "third", agent: "c", prompt: "Third", execution: "MANUAL" }
  ]);
  await h.runner.start("live", { stepIds: ["first", "third"], test: true });
  await h.runner.tick();
  assert.deepEqual(h.sent.map(job => job.step), ["first", "third"]);
  h.sent.forEach(job => h.reply(job));
  await h.create().tick();
  assert.deepEqual(h.sent.map(job => job.step), ["first", "third"]);
  const view = await h.store.run({ type: "pipeline/view", pipelineId: "live" });
  assert.equal(view.steps.find(row => row.id === "second").reasonCode, "OUTSIDE_SCOPE");
  assert.deepEqual(view.execution.stepIds, ["first", "third"]);
  assert.equal(view.execution.test, true);
});


test("selected rerun preserves unrelated completion and live claims with a fresh cycle", async () => {
  const h = fixture([
    { id: "first", agent: "a", prompt: "First" },
    { id: "working", agent: "b", prompt: "Long work" },
    { id: "complete", agent: "c", prompt: "Independent" }
  ]);
  await h.runner.start("live"); await h.runner.tick();
  h.reply(h.sent[0]); h.reply(h.sent[2]); await h.runner.tick();
  const before = h.state().pipelines[0];
  await h.runner.start("live", { stepIds: ["first"] }); await h.runner.tick();
  assert.deepEqual(h.sent.map(job => job.step), ["first", "working", "complete", "first"]);
  const after = h.state().pipelines[0];
  assert.notEqual(after.runs.first.ticket, before.runs.first.ticket);
  assert.notEqual(after.runs.first.scope, before.runs.first.scope);
  assert.deepEqual(after.runs.complete, before.runs.complete);
  assert.equal(after.runs.working.ticket, before.runs.working.ticket);
  assert.equal(after.runs.working.status, "WORKING");
  assert.equal(after.agents.a.used, 2);
  assert.equal(after.agents.b.used, 1);
  assert.equal(after.agents.c.used, 1);
  await assert.rejects(h.store.run({ type: "pipeline/result", pipelineId: "live", ticket: before.runs.first.ticket,
    outcome: "SUCCESS", proof: "old completion", confirmed: true }), /veraltet/);
  h.reply(h.sent[1], { text: "Unrelated work finished" });
  await h.create().tick();
  const settled = h.state().pipelines[0];
  assert.equal(settled.runs.working.status, "SUCCESS");
  assert.equal(settled.runs.working.ticket, before.runs.working.ticket);
  assert.equal(settled.runs.working.output.text, "Unrelated work finished");
  assert.equal(h.sent.length, 4, "reconciliation does not authorize an out-of-scope send");
  assert.equal(settled.agents.b.used, 1);
});

test("a selected dependent waits visibly and narrowed loading reservations stay unsent", async () => {
  const waiting = fixture([
    { id: "first", agent: "a", prompt: "Prerequisite" },
    { id: "after", agent: "b", prompt: "Selected", needs: [{ step: "first" }] }
  ]);
  await waiting.runner.start("live", { onlyStep: "after" }); await waiting.runner.tick();
  assert.deepEqual(waiting.sent, []);
  const view = await waiting.store.run({ type: "pipeline/view", pipelineId: "live" });
  assert.equal(view.steps.find(row => row.id === "after").dependencies[0].status, "WAITING");
  assert.match(view.steps.find(row => row.id === "after").reason, /vorherige Ergebnisse/);
  const loading = fixture([
    { id: "first", agent: "a", prompt: "First" }, { id: "second", agent: "b", prompt: "Second" }
  ]);
  loading.prepare({ status: "LOADING" });
  await loading.runner.start("live"); await loading.runner.tick();
  const firstTicket = loading.state().pipelines[0].runs.first.ticket;
  await loading.runner.pause("live"); loading.prepare(null);
  await loading.runner.start("live", { onlyStep: "first" }); await loading.create().tick();
  assert.deepEqual(loading.sent.map(job => job.step), ["first"]);
  assert.equal(loading.state().pipelines[0].runs.first.ticket, firstTicket);
  assert.equal(loading.state().pipelines[0].agents.a.used, 1);
  assert.equal(loading.state().pipelines[0].runs.second.suspended, true);
});


test("selected nested group reruns its configured rounds without replaying independent work", async () => {
  const h = fixture([
    { id: "first", agent: "a", prompt: "First", group: "inner" },
    { id: "second", agent: "b", prompt: "Second", group: "inner", needs: [{ step: "first" }] },
    { id: "outside", agent: "c", prompt: "Independent" }
  ], { groupParents: { inner: "outer" }, groupRepeats: { outer: 2 } });
  await h.runner.start("live");
  for (let i = 0; i < 6; i++) { await h.runner.tick(); h.sent.forEach(job => h.reply(job)); }
  assert.equal(h.sent.filter(job => job.step === "first").length, 2);
  const before = h.state().pipelines[0];
  await h.runner.start("live", { stepIds: ["first", "second"] });
  for (let i = 0; i < 6; i++) { await h.runner.tick(); h.sent.forEach(job => h.reply(job)); }
  assert.equal(h.sent.filter(job => job.step === "first").length, 4);
  assert.equal(h.sent.filter(job => job.step === "second").length, 4);
  assert.equal(h.sent.filter(job => job.step === "outside").length, 1);
  const after = h.state().pipelines[0];
  assert.deepEqual(after.runs.outside, before.runs.outside);
  assert.equal(after.cycles.outer, 4);
  const { backup } = await h.store.run({ type: "pipeline/export", pipelineId: "live" });
  const restored = Core.apply(undefined, { type: "pipeline/restore", backup, confirmed: true, now: h.now() }).state;
  assert.equal(restored.pipelines[0].cycles.outer, 4);
  assert.deepEqual(restored.pipelines[0].execution.stepIds, ["first", "second"]);
});


test("durable global stop spans workflows, stale runtime and automatic schedule claims", async () => {
  const h = fixture([{ id: "first", agent: "a", prompt: "First" }], { schedule: { startAt: 100000, intervalMs: 1000 } }, 100000);
  await h.store.run({ type: "pipeline/add", confirmed: true, plan: { id: "other",
    schedule: { startAt: 100000, intervalMs: 1000 },
    agents: [{ id: "other", url: "https://chatgpt.com/c/other" }], steps: [{ id: "task", agent: "other", prompt: "Other" }] } });
  await h.runner.start("live", { scheduled: true }); await h.runner.start("other", { scheduled: true });
  const stale = structuredClone(h.saved);
  await h.runner.stopAll();
  Object.assign(h.saved, stale);
  await h.create().tick();
  assert.deepEqual(h.sent, []);
  for (const id of ["live", "other"]) {
    const claim = await h.store.run({ type: "pipeline/schedule", pipelineId: id, confirmed: true });
    assert.equal(claim.started, false);
    assert.equal(claim.state.pipelines.find(p => p.plan.id === id).schedule.enabled, false);
  }
  await h.create().start("live"); await h.create().tick();
  assert.deepEqual(h.sent.map(job => job.pipelineId), ["live"]);
  assert.equal(h.state().pipelines.find(p => p.plan.id === "other").status, "STOPPED");
});


test("step pause suspends only that reservation and a current resume reacquires it once", async () => {
  const h = fixture([{ id: "first", agent: "a", prompt: "First" }, { id: "second", agent: "b", prompt: "Second" }]);
  h.prepare({ status: "LOADING" });
  await h.runner.start("live"); await h.runner.tick();
  const firstTicket = h.state().pipelines[0].runs.first.ticket;
  await h.store.run({ type: "pipeline/control", pipelineId: "live", step: "first", status: "PAUSED", confirmed: true });
  const view = await h.store.run({ type: "pipeline/view", pipelineId: "live" });
  assert.equal(view.state.pipelines[0].status, "READY");
  assert.equal(view.steps[0].reasonCode, "STEP_PAUSED");
  h.prepare(null); await h.create().tick();
  assert.deepEqual(h.sent.map(job => job.step), ["second"]);
  await h.store.run({ type: "pipeline/control", pipelineId: "live", step: "first", status: "READY", confirmed: true });
  await h.create().tick();
  assert.equal(h.sent[1].ticket, firstTicket);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});

test("paused HUNG observation reconciles its receipt without reloading or handing off", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Task" }], { reference: "checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const job = h.sent[0];
  await h.runner.pause("live"); h.advance(61000);
  h.observations.set(job.ticket, { status: "HUNG", delivered: true, observedAt: h.now(), quietSince: 100000,
    hydrated: true, composerEmpty: true, generating: false });
  await h.create().tick();
  assert.deepEqual(h.reloaded, []);
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].runs.task.technical, "HUNG");
});


test("a recovered supervisor proposal retains its original revision and cannot overwrite a newer user plan", async () => {
  const h = fixture([{ id: "plan", agent: "a", prompt: "Plan" },
    { id: "work", agent: "b", prompt: "Work", execution: "MANUAL", needs: [{ step: "plan" }] }], { reference: "old strategy" });
  const original = h.state().pipelines[0].plan;
  await h.runner.start("live", { supervisors: ["a"] }); await h.runner.tick();
  const job = h.sent[0];
  await h.store.run({ type: "pipeline/update", pipelineId: "live", revision: 1,
    plan: { ...original, reference: "new user strategy" }, defer: true, confirmed: true });
  h.observations.set(job.ticket, { status: "ANSWERED", delivered: true, observedAt: h.now(),
    text: `[STUDIO_RESULT]${JSON.stringify({ ticket: job.ticket, status: "SUCCESS", plan: original })}[/STUDIO_RESULT]` });
  await h.create().tick();
  assert.equal(h.state().pipelines[0].plan.reference, "new user strategy");
  assert.equal(h.state().pipelines[0].revision, 2);
  assert.equal(h.saved.pipelines.live.issueCode, "STALE_REVISION");
});

test("supervisor proposal cannot outlive a pause and resume even with an unchanged plan revision", async () => {
  const h = fixture([{ id: "plan", agent: "a", prompt: "Plan" }]);
  await h.runner.start("live", { supervisors: ["a"] }); await h.runner.tick();
  const job = h.sent[0];
  for (const status of ["PAUSED", "READY"]) await h.store.run({ type: "pipeline/control", pipelineId: "live", status, confirmed: true });
  const proposed = { ...h.state().pipelines[0].plan, name: "Stale decision" };
  h.observations.set(job.ticket, { status: "ANSWERED", delivered: true, observedAt: h.now(),
    text: `[STUDIO_RESULT]${JSON.stringify({ ticket: job.ticket, status: "SUCCESS", plan: proposed })}[/STUDIO_RESULT]` });
  await h.create().tick();
  assert.equal(h.state().pipelines[0].revision, 1);
  assert.equal(h.saved.pipelines.live.issueCode, "CONTROL_REVOKED");
});

test("a current supervisor proposal is accepted only within its existing authority ceiling", async () => {
  for (const widen of [false, true]) {
    const h = fixture([{ id: "plan", agent: "a", prompt: "Plan" }]);
    await h.runner.start("live", { supervisors: ["a"] }); await h.runner.tick();
    const job = h.sent[0], proposed = { ...h.state().pipelines[0].plan, name: "Approved proposal" };
    if (widen) proposed.agents[0].budget += 1;
    h.observations.set(job.ticket, { status: "ANSWERED", delivered: true, observedAt: h.now(),
      text: `[STUDIO_RESULT]${JSON.stringify({ ticket: job.ticket, status: "SUCCESS", plan: proposed })}[/STUDIO_RESULT]` });
    await h.create().tick();
    assert.equal(h.state().pipelines[0].revision, widen ? 1 : 2);
    if (widen) assert.match(h.saved.pipelines.live.issue, /erweitern/);
    else assert.equal(h.state().pipelines[0].plan.name, "Approved proposal");
  }
});


test("a manual draft pauses an unsent job until the user explicitly resumes that chat", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Task" }]);
  h.prepare({ status: "USER_DRAFT" });
  await h.runner.start("live"); await h.runner.tick();
  const ticket = h.state().pipelines[0].runs.task.ticket;
  assert.equal(h.state().pipelines[0].agents.a.status, "PAUSED");
  h.prepare(null); await h.create().tick();
  assert.equal(h.sent.length, 0);
  await h.store.run({ type: "pipeline/control", pipelineId: "live", agent: "a", status: "READY", confirmed: true });
  await h.create().tick();
  assert.equal(h.sent[0].ticket, ticket);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
});


test("stopped handoff reconciles its dispatched bootstrap without binding or sending a continuation", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Task" }], { reference: "checkpoint" });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const source = h.sent[0];
  h.observations.set(source.ticket, { status: "CONTEXT", delivered: true, observedAt: h.now(), proof: source.url });
  h.fail("Native channel closed after dispatch"); await h.runner.tick();
  assert.equal(h.sent[1].kind, "HANDOFF");
  assert.equal(h.state().pipelines[0].agents.a.bootstrap.status, "UNKNOWN");
  await h.runner.stopAll(); h.fail(null);
  const recovered = h.create(); await recovered.tick();
  const stopped = h.state().pipelines[0];
  assert.equal(stopped.agents.a.bootstrap.status, "SENT", "only the existing receipt is reconciled");
  assert.equal(stopped.agents.a.generation, 1);
  assert.equal(stopped.plan.agents[0].url, source.url);
  assert.equal(stopped.status, "STOPPED");
  assert.equal(h.sent.length, 2);
  await recovered.start("live", { autoHandoff: true }); await recovered.tick();
  assert.equal(h.state().pipelines[0].agents.a.generation, 2);
  assert.equal(h.sent.length, 3, "the explicit restart authorizes one continuation after binding");
  assert.equal(h.state().pipelines[0].agents.a.used, 3);
});


test("NEW target preparation respects selection and time before its first budget charge and send", async () => {
  const h = fixture([{ id: "work", agent: "a", prompt: "New task", delayMs: 2000 },
    { id: "later", agent: "b", prompt: "Not selected" }], { agents: ["a", "b"].map(id => ({ id, target: { kind: "NEW" }, budget: 2 })) }, 100000);
  h.prepare(job => ({ status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high",
    observedAt: h.now(), empty: true, conversationUrl: "https://chatgpt.com", tabId: 7, documentId: "created", visitId: "visit" }));
  h.onSend(job => ({ outcome: "SENT", proof: "Matching receipt", url: "https://chatgpt.com/c/first-native",
    tabId: job.tabId, documentId: job.documentId, visitId: job.visitId }));
  await h.runner.start("live", { stepIds: ["work"] }); await h.runner.tick();
  assert.equal(h.checked.length, 0); assert.equal(h.state().pipelines[0].agents.a.used, 0);
  h.advance(2000); await h.runner.tick();
  assert.equal(h.checked.filter(job => job.kind === "CREATE").length, 1);
  assert.equal(h.checked[0].ticket, undefined, "creation has no fabricated send ticket");
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].plan.agents[0].url, "https://chatgpt.com/c/first-native");
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
  assert.equal(h.state().pipelines[0].plan.agents[1].binding, undefined);
});

test("competing Runners cannot duplicate pending native creation and StopAll revokes its final bind", { timeout: 3000 }, async () => {
  const h = fixture([{ id: "work", agent: "a", prompt: "New task" }], { agents: [{ id: "a", target: { kind: "NEW" } }] });
  let release, entered;
  const pending = new Promise(resolve => { release = resolve; });
  const waiting = new Promise(resolve => { entered = resolve; });
  h.prepare(async job => { entered(job); await pending; return { status: "READY", chatType: "REGULAR", model: "fixture", effort: "high",
    observedAt: h.now(), empty: true, conversationUrl: "https://chatgpt.com", tabId: 4, documentId: "d", visitId: "v" }; });
  await h.runner.start("live"); const ticking = h.runner.tick();
  const job = await waiting;
  await h.create().tick();
  assert.equal(h.checked.length, 1);
  assert.equal(await h.runner.authorizeCreation(job.creationId, job.controlKey), true);
  await h.runner.stopAll();
  assert.equal(await h.runner.authorizeCreation(job.creationId, job.controlKey), false);
  release(); await ticking;
  assert.equal(h.sent.length, 0);
  assert.equal(h.state().pipelines[0].plan.agents[0].binding, undefined);
  assert.equal(h.state().pipelines[0].agents.a.used, 0);
});

test("unknown native creation stays correlated after Runner reconstruction without another open", async () => {
  const h = fixture([{ id: "work", agent: "a", prompt: "New task" }], { agents: [{ id: "a", target: { kind: "NEW" } }] });
  h.prepare(async () => { throw new Error("Native create result lost"); });
  await h.runner.start("live"); await h.runner.tick(); await h.create().tick(); await h.create().tick();
  assert.equal(h.checked.length, 1);
  assert.equal(h.state().pipelines[0].agents.a.used, 0);
  assert.ok(h.state().pipelines[0].agents.a.creation.id);
  assert.equal((await h.runner.status()).pipelines.live.issueCode, "CREATION_PENDING");
});


test("OBSERVE consumes an ordinary current or next completed manual turn without any send reservation", async () => {
  for (const observeWhen of ["CURRENT_COMPLETED", "NEXT_COMPLETED"]) {
    const h = fixture([{ id: "read", agent: "a", action: "OBSERVE", observeWhen, completion: "RESPONSE" }]);
    const answer = { status: "ANSWERED", observedAt: h.now(), replyId: "manual-answer-1", replySequence: 1,
      text: "Manual native answer", proof: "Visible completed manual answer" };
    h.observations.set(undefined, answer);
    await h.runner.start("live"); await h.runner.tick();
    assert.ok(h.state().pipelines[0].runs.read, JSON.stringify(await h.runner.status()));
    if (observeWhen === "NEXT_COMPLETED") {
      assert.equal(h.state().pipelines[0].runs.read.status, "OBSERVING");
      const token = h.state().pipelines[0].runs.read.observationTicket;
      h.observations.set(token, { ...answer, observedAt: h.now(), replyId: "manual-answer-2", replySequence: 2, text: "Next native answer" });
      delete h.saved.jobs[token]; // Core owns the epoch even if the derived runtime job was not saved.
      await h.create().tick();
    }
    assert.equal(h.state().pipelines[0].runs.read.status, "SUCCESS");
    assert.equal(h.state().pipelines[0].agents.a.used, 0);
    assert.equal(h.state().pipelines[0].sequence, 0);
    assert.equal(h.sent.length, 0);
    assert.equal(h.checked.every(job => job.kind === "OBSERVE"), true);
  }
});


test("temporary helper requests block the legacy durable handoff without conversion or another charge", async () => {
  const h = fixture([{ id: "task", agent: "a", prompt: "Task" }], { reference: "checkpoint", preferences: { helperChatType: "TEMPORARY" } });
  await h.runner.start("live", { autoHandoff: true }); await h.runner.tick();
  const source = h.sent[0];
  h.observations.set(source.ticket, { status: "CONTEXT", delivered: true, observedAt: h.now(), proof: source.url });
  await h.runner.tick(); await h.create().tick();
  assert.equal(h.sent.length, 1);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
  assert.equal(h.state().pipelines[0].plan.agents[0].url, source.url);
  assert.equal((await h.runner.status()).jobs[source.ticket].issueCode, "TEMPORARY_HANDOFF_UNAVAILABLE");
});


test("an ambiguous first NEW send promotes the later matching receipt into the derived Runner job without refreshing authority", async () => {
  const h = fixture([{ id: "work", agent: "a", prompt: "New task" }], { agents: [{ id: "a", target: { kind: "NEW" }, budget: 2 }] });
  h.prepare(job => ({ status: "READY", model: "fixture-model", effort: "high", chatType: "REGULAR",
    observedAt: h.now(), empty: true, conversationUrl: "https://chatgpt.com", tabId: 7, documentId: "created", visitId: "visit" }));
  h.fail("Native return lost after click");
  await h.runner.start("live"); await h.runner.tick();
  const sent = h.sent[0], controlKey = (await h.runner.status()).jobs[sent.ticket].controlKey;
  h.observations.set(sent.ticket, { status: "THINKING", delivered: true, observedAt: h.now(),
    url: "https://chatgpt.com/c/observed-later", tabId: 7, documentId: "created", visitId: "visit" });
  h.fail(null); const restarted = h.create(); await restarted.tick();
  const job = (await restarted.status()).jobs[sent.ticket];
  assert.equal(job.url, "https://chatgpt.com/c/observed-later");
  assert.equal(job.binding.url, job.url);
  assert.equal(job.controlKey, controlKey);
  assert.equal(job.proposalControlKey, sent.proposalControlKey);
  assert.equal(h.state().pipelines[0].agents.a.used, 1);
  assert.equal(h.sent.length, 1);
});
