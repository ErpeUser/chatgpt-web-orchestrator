"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const root = join(__dirname, "..");
const extensionId = "studio-worker-fixture";
const defaultUrl = "https://chatgpt.com/c/worker-source";
const alarmName = "orchestrator.resume";
const clone = value => structuredClone(value);
const flush = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function packagedSources() {
  // Evaluate the real package declarations without building React assets or loading esbuild.
  // Every import and injected file must resolve through this production package map.
  const builder = readFileSync(join(root, "scripts/package-orchestrator.mjs"), "utf8");
  const declarations = builder.match(/^const visualOutput[\s\S]+?(?=^export async function buildVisualAssets)/m)?.[0];
  assert.ok(declarations, "package declarations are available to the VM package loader");
  const entries = vm.runInNewContext(declarations.replace("export const packageEntries", "const packageEntries") + "\npackageEntries;");
  return new Map(entries.map(([source, destination]) => [destination, join(root, source)]));
}

// VM integration only: the actual launch, Store, Core, Pipeline, Runner and Worker execute.
// Chrome APIs, the host lock/timer facilities and the page's Chrome scripting boundary are fixtures.
function fixture({ omittedFiles = [], url = defaultUrl, clock } = {}) {
  let time = clock;
  const Clock = clock == null ? Date : class extends Date {
    constructor(...args) { super(...(args.length ? args : [time])); }
    static now() { return time; }
  };
  const sources = packagedSources();
  for (const file of omittedFiles) sources.delete(file);
  const imports = [], injections = [], sent = [], messages = [], errors = [], timers = new Map(), alarms = new Map();
  const local = {}, session = {}, pages = new Map(), observations = new Map(), locks = new Map();
  const hooks = {};
  let nextTimer = 0, nextTab = 10;
  const tabs = new Map([[1, { id: 1, url, title: "Fixture chat", active: true, status: "complete", documentId: "document-1" }]]);
  const event = () => ({ listeners: [], addListener(callback) { this.listeners.push(callback); },
    emit(...args) { for (const callback of this.listeners) callback(...args); } });
  const onMessage = event(), onAlarm = event(), onUpdated = event(), onClicked = event();
  const storage = values => ({
    get(keys, callback) {
      const selected = typeof keys === "string" ? { [keys]: values[keys] } :
        Array.isArray(keys) ? Object.fromEntries(keys.map(key => [key, values[key]])) : { ...values };
      const result = clone(selected);
      if (callback) queueMicrotask(() => callback(result));
      return Promise.resolve(result);
    },
    set(items, callback) {
      Object.assign(values, clone(items));
      if (callback) queueMicrotask(callback);
      return Promise.resolve();
    }
  });
  const senderFor = tab => ({ id: extensionId, url: tab.url, tab: { id: tab.id }, documentId: tab.documentId });
  const studioSender = { id: extensionId, url: `chrome-extension://${extensionId}/index.html` };
  function message(value, sender = studioSender) {
    messages.push(clone(value));
    return new Promise((resolve, reject) => {
      try {
        let handled = false;
        for (const listener of onMessage.listeners) {
          if (listener(clone(value), clone(sender), result => resolve(clone(result))) === true) handled = true;
        }
        if (!handled) resolve(undefined);
      } catch (error) { reject(error); }
    });
  }
  const source = file => {
    const path = sources.get(file);
    if (!path) throw new Error(`Not packaged: ${file}`);
    return readFileSync(path, "utf8");
  };
  const chrome = {
    runtime: { id: extensionId, getURL: file => `chrome-extension://${extensionId}/${file}`,
      onMessage, onStartup: event(), onInstalled: event(), openOptionsPage: async () => {} },
    action: { onClicked },
    storage: { local: storage(local), session: storage(session), onChanged: event() },
    alarms: { onAlarm, get: async name => clone(alarms.get(name)),
      create: async (name, settings) => { alarms.set(name, { name, ...settings }); },
      clear: async name => alarms.delete(name) },
    tabs: { onUpdated,
      get: async id => { if (!tabs.has(id)) throw new Error("Tab closed"); return clone(tabs.get(id)); },
      query: async () => { await hooks.query?.(); return [...tabs.values()].filter(tab => tab.url.startsWith("https://chatgpt.com/")).map(clone); },
      create: async properties => {
        const id = ++nextTab;
        const tab = { ...properties, id, status: "complete", documentId: `document-${id}` };
        tabs.set(id, tab);
        return clone(tab);
      },
      reload: async id => {
        const tab = tabs.get(id);
        tab.documentId += "-reloaded";
        pages.delete(id);
        onUpdated.emit(id, { status: "complete" }, clone(tab));
      }
    },
    scripting: { executeScript: async details => {
      const tab = tabs.get(details.target.tabId);
      if (!tab || details.target.documentIds && !details.target.documentIds.includes(tab.documentId)) throw new Error("Target document is no longer present");
      injections.push(clone({ target: details.target, files: details.files, args: details.args }));
      let page = pages.get(tab.id);
      if (!page) {
        page = vm.createContext({ URL, console, Date: Clock, document: { visibilityState: "visible" },
          chrome: { runtime: { sendMessage: request => message(request, senderFor(tab)) } } });
        pages.set(tab.id, page);
      }
      if (details.files) {
        for (const file of details.files) vm.runInContext(source(file), page, { filename: file });
        if (details.files.includes("browser-page.js")) assert.equal(typeof page.YOLOStudioPage?.send, "function", "the injected package establishes its public page protocol");
        page.YOLOOrchestratorPicker = { configure: async options => {
          await hooks.picker?.(options, clone(tab));
          return { status: "READY", chatType: "REGULAR", model: options.model || "fixture-model", effort: options.effort || "high" };
        } };
        // These are responses at the Chrome scripting boundary, not a browser/DOM simulation.
        page.YOLOStudioPage = {
          prepare: async job => {
            const result = await hooks.prepare?.(clone(job), clone(tab));
            return result ?? { status: "READY", chatType: "REGULAR", model: job.expected.model || "fixture-model",
              effort: job.expected.effort || "high", observedAt: Clock.now() };
          },
          send: async job => {
            await hooks.beforeSend?.(clone(job), clone(tab));
            const authorization = await message({ type: "studio/authorize", ticket: job.ticket, url: job.url, controlKey: job.controlKey }, senderFor(tab));
            if (!authorization?.allowed) return { outcome: "NOT_SENT", proof: "Page boundary received no authorization" };
            if (job.kind === "HANDOFF" || job.binding?.documentUrl && job.expected?.chatType !== "TEMPORARY") {
              const project = job.projectUrl && new URL(job.projectUrl).pathname.replace(/\/project$/, "");
              tab.url = `https://chatgpt.com${project || ""}/c/replacement-${tab.id}`;
            }
            sent.push({ ...clone(job), observedUrl: tab.url });
            return { outcome: "SENT", proof: "Fixture matching user turn", url: tab.url, tabId: tab.id, documentId: tab.documentId, visitId: job.visitId };
          },
          observe: async job => {
            const delivered = sent.some(entry => entry.ticket === job.ticket && entry.observedUrl === tab.url);
            return { status: job.kind === "HANDOFF" && delivered ? "ANSWERED" : "THINKING", delivered,
              ...(job.kind === "HANDOFF" && delivered && { text: "BINDUNG_BEREIT" }),
              observedAt: Clock.now(), url: tab.url, proof: tab.url, ...clone(observations.get(job.ticket) ?? {}) };
          }
        };
        return [{ documentId: tab.documentId }];
      }
      page.argumentsFromChrome = clone(details.args);
      const result = await vm.runInContext(`(${details.func.toString()})(...argumentsFromChrome)`, page);
      return [{ documentId: tab.documentId, result: clone(result) }];
    } }
  };
  const context = vm.createContext({ URL, console: { ...console, error: (...args) => errors.push(args.join(" ")) },
    Date: Clock, chrome, structuredClone,
    navigator: { locks: { request(name, operation) {
      const pending = (locks.get(name) || Promise.resolve()).then(operation, operation);
      locks.set(name, pending.catch(() => {}));
      return pending;
    } } },
    setTimeout: (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay, at: Clock.now() + delay }); return id; },
    clearTimeout: id => timers.delete(id)
  });
  context.importScripts = (...files) => {
    for (const file of files) { imports.push(file); vm.runInContext(source(file), context, { filename: file }); }
  };
  const manifest = JSON.parse(source("manifest.json"));
  vm.runInContext(source(manifest.background.service_worker), context, { filename: manifest.background.service_worker });
  async function drain() {
    for (let count = 0; count < 10; count++) {
      await flush();
      const pending = [...timers].find(([, timer]) => timer.delay === 200);
      if (!pending) return;
      timers.delete(pending[0]);
      await pending[1].callback();
    }
    throw new Error("Worker failed to become idle after ten scheduled ticks");
  }
  const run = (type, fields = {}) => context.YOLOOrchestratorStore.run({ type: `pipeline/${type}`, pipelineId: "worker", confirmed: true, ...clone(fields) });
  return { imports, injections, sent, messages, errors, hooks, alarms, tabs, message, senderFor, drain, run,
    toolbar: () => onClicked.listeners[0](clone(tabs.get(1))),
    advance: async ms => {
      time += ms;
      for (const [id, timer] of [...timers]) if (timer.delay !== 200 && timer.at <= time) {
        timers.delete(id); await timer.callback();
      }
      await drain();
    },
    restart: async ms => {
      time += ms; timers.clear(); alarms.clear();
      for (const event of [onMessage, onAlarm, onUpdated, chrome.runtime.onStartup, chrome.runtime.onInstalled]) event.listeners.length = 0;
      vm.runInContext(source("browser-worker.js"), context, { filename: "browser-worker.js" });
      await drain();
    },
    state: async () => clone((await context.YOLOOrchestratorStore.run({ type: "read" })).state),
    runtime: async () => (await message({ type: "studio/status" })).runtime,
    pulse: async () => { onAlarm.emit({ name: alarmName }); await drain(); },
    observe: (ticket, value) => observations.set(ticket, clone(value)),
    add: async (plan = {}) => run("add", { plan: { id: "worker", agents: [{ id: "author", url, budget: 6 }],
      steps: [{ id: "task", agent: "author", prompt: "Complete the worker task" }], ...plan } }) };
}

test("VM packaged worker imports its real dependencies and dispatches through the bound document", async () => {
  const h = fixture();
  await h.add();
  assert.equal((await h.message({ type: "studio/start", pipelineId: "worker" })).ok, true);
  await h.drain();
  assert.equal(h.sent.length, 1);
  assert.match(h.sent[0].text, /Complete the worker task/);
  assert.equal(h.sent[0].url, defaultUrl);
  assert.equal(h.alarms.get(alarmName).periodInMinutes, 0.5);
  const calls = h.injections.filter(entry => entry.args);
  assert.deepEqual(calls.map(entry => entry.args[0]), ["prepare", "send"]);
  assert.ok(calls.every(entry => entry.target.tabId === 1 && entry.target.documentIds?.[0] === "document-1"));
  await h.pulse();
  assert.equal(h.sent.length, 1, "alarm wakeups observe the existing ticket instead of resending");
  const pipeline = (await h.state()).pipelines[0];
  assert.equal(pipeline.runs.task.status, "WORKING");
  assert.equal(pipeline.agents.author.used, 1);
  assert.deepEqual(h.errors, []);
});

test("VM package loading rejects absent worker imports and absent page injection dependencies", async () => {
  assert.throws(() => fixture({ omittedFiles: ["browser-binding.js"] }), /Not packaged: browser-binding\.js/);
  const h = fixture({ omittedFiles: ["platforms.js"] });
  await h.add();
  await h.message({ type: "studio/start", pipelineId: "worker" });
  await h.drain();
  assert.equal(h.sent.length, 0);
  const jobs = Object.values((await h.runtime()).jobs);
  assert.equal(jobs.length, 1);
  assert.match(jobs[0].issue, /Not packaged: platforms\.js/);
  assert.equal((await h.state()).pipelines[0].runs.task.status, "RESERVED");
});

test("VM worker authorizes only the live ticket, extension, tab, document and target route", async () => {
  const h = fixture(), entered = deferred(), release = deferred();
  h.hooks.beforeSend = async () => { entered.resolve(); await release.promise; };
  await h.add();
  await h.message({ type: "studio/start", pipelineId: "worker" });
  const pending = h.drain();
  try {
    await entered.promise;
    const [job] = Object.values((await h.runtime()).jobs);
    const sender = h.senderFor(h.tabs.get(job.tabId));
    const request = { type: "studio/authorize", ticket: job.ticket, url: job.url, controlKey: job.controlKey };
    assert.equal((await h.message(request, sender)).allowed, true);
    for (const altered of [
      { ...sender, id: "another-extension" }, { ...sender, tab: { id: 999 } },
      { ...sender, documentId: undefined }, { ...sender, documentId: "retired-document" },
      { ...sender, url: "https://chatgpt.com/c/other" }, { ...sender, url: "https://example.com/c/worker-source" }
    ]) assert.equal((await h.message(request, altered)).allowed, false);
    assert.equal((await h.message({ ...request, url: "https://chatgpt.com/c/other" }, sender)).allowed, false);
    assert.deepEqual(await h.message({ ...request, ticket: "retired-ticket" }, sender), { allowed: false, stop: true });
    assert.equal((await h.message({ type: "studio/pause", pipelineId: "worker" }, sender)).ok, false);
    assert.equal((await h.message({ type: "studio/changed", ticket: job.ticket }, { ...sender, documentId: "retired-document" })).allowed, false);
  } finally { release.resolve(); await pending; }
  assert.equal(h.sent.length, 1, "valid authorization still permits the intended message");
});

test("VM manual Core pause revokes a pending worker send even while browser runtime remains enabled", async () => {
  const h = fixture(), entered = deferred(), release = deferred();
  h.hooks.beforeSend = async () => { entered.resolve(); await release.promise; };
  await h.add();
  await h.message({ type: "studio/start", pipelineId: "worker" });
  const pending = h.drain();
  try {
    await entered.promise;
    const [job] = Object.values((await h.runtime()).jobs);
    await h.run("control", { status: "PAUSED" });
    assert.equal((await h.runtime()).pipelines.worker.enabled, true);
    const sender = h.senderFor(h.tabs.get(job.tabId));
    assert.equal((await h.message({ type: "studio/authorize", ticket: job.ticket, url: job.url, controlKey: job.controlKey }, sender)).allowed, false);
  } finally { release.resolve(); await pending; }
  await h.pulse();
  assert.equal(h.sent.length, 0);
  assert.equal((await h.state()).pipelines[0].status, "PAUSED");
  assert.equal((await h.state()).pipelines[0].agents.author.used, 1);
});

test("VM bootstrap authorization stays in its project and binds a distinct replacement before continuation", async () => {
  const project = "g-p-0123456789abcdef0123456789abcdef";
  const projectUrl = `https://chatgpt.com/g/${project}/project`;
  const url = `https://chatgpt.com/g/${project}-named/c/source`;
  const h = fixture({ url }), entered = deferred(), release = deferred();
  await h.add({ projectUrl, reference: "https://chatgpt.com/space/page_checkpoint" });
  await h.message({ type: "studio/start", pipelineId: "worker", options: { autoHandoff: true } });
  await h.drain();
  const original = h.sent[0];
  assert.ok(original, "the original work was submitted before the context failure");
  h.observe(original.ticket, { status: "CONTEXT" });
  h.hooks.beforeSend = async job => { if (job.kind === "HANDOFF") { entered.resolve(); await release.promise; } };
  const pending = h.pulse();
  try {
    await entered.promise;
    const job = Object.values((await h.runtime()).jobs).find(entry => entry.kind === "HANDOFF");
    assert.equal(job.url, projectUrl);
    const sender = h.senderFor(h.tabs.get(job.tabId));
    const request = { type: "studio/authorize", ticket: job.ticket, url: job.url, controlKey: job.controlKey };
    assert.equal((await h.message(request, sender)).allowed, true);
    for (const route of ["https://chatgpt.com/", "https://chatgpt.com/c/replacement",
      "https://chatgpt.com/g/g-p-other/c/replacement", url, `https://chatgpt.com/g/${project}/c/source`]) {
      assert.equal((await h.message(request, { ...sender, url: route })).allowed, false, route);
    }
    assert.equal((await h.message(request, { ...sender, url: `https://chatgpt.com/g/${project}-renamed/c/replacement` })).allowed, true);
  } finally { release.resolve(); await pending; }
  assert.equal(h.sent.length, 2);
  assert.equal(h.sent[1].kind, "HANDOFF");
  await h.pulse();
  const pipeline = (await h.state()).pipelines[0];
  assert.equal(pipeline.agents.author.generation, 2);
  assert.equal(pipeline.plan.agents[0].url, h.sent[1].observedUrl);
  assert.equal(h.sent.length, 3);
  assert.equal(h.sent[2].url, h.sent[1].observedUrl);
  assert.match(h.sent[2].text, /page_checkpoint/);
  assert.equal(pipeline.agents.author.used, 3);
});


test("VM worker schedules the earliest delay using its timer and alarm wake hints", async () => {
  const h = fixture({ clock: 1000 });
  await h.add({ preferences: { delayMs: 5000 } });
  await h.message({ type: "studio/start", pipelineId: "worker" });
  await h.drain();
  assert.equal(h.sent.length, 0);
  assert.equal(h.alarms.get("orchestrator.due")?.when, 6000);
  await h.advance(4999); assert.equal(h.sent.length, 0);
  await h.advance(1); assert.equal(h.sent.length, 1);
  assert.equal(h.alarms.has("orchestrator.due"), false);
});

test("VM worker resumes one overdue scheduled run after lost alarms and stop suppresses stale wake", async () => {
  const h = fixture({ clock: 1000 });
  await h.add({ schedule: { startAt: 2000, intervalMs: 10000 } });
  assert.equal((await h.message({ type: "studio/start", pipelineId: "worker", options: { scheduled: true } })).ok, true);
  await h.drain();
  assert.equal(h.sent.length, 0);
  await h.restart(64000);
  assert.equal(h.sent.length, 1);
  assert.equal((await h.state()).pipelines[0].activation.scheduledAt, 62000);
  assert.equal(h.alarms.get("orchestrator.due")?.when, 72000);
  assert.equal(h.alarms.get(alarmName)?.periodInMinutes, 0.5);
  await h.message({ type: "studio/pause", pipelineId: "worker" });
  await h.drain();
  assert.equal(h.alarms.has("orchestrator.due"), false);
  await h.advance(60000); await h.pulse();
  assert.equal(h.sent.length, 1);
});


test("VM paused observation reads an existing tab but never reopens a closed chat", async () => {
  const h = fixture(); await h.add();
  await h.message({ type: "studio/start", pipelineId: "worker" }); await h.drain();
  const job = h.sent[0];
  await h.run("control", { status: "PAUSED" });
  await h.pulse();
  assert.ok(h.injections.some(entry => entry.args?.[0] === "observe"));
  h.tabs.delete(job.tabId);
  await h.pulse();
  assert.equal(h.tabs.size, 0, "read-only reconciliation cannot create a replacement tab");
  assert.equal(h.sent.length, 1);
});

test("VM StopAll revokes tab creation after a pending target lookup", { timeout: 3000 }, async () => {
  const h = fixture(), entered = deferred(), release = deferred(); await h.add(); h.tabs.clear();
  h.hooks.query = async () => { entered.resolve(); await release.promise; };
  await h.message({ type: "studio/start", pipelineId: "worker" });
  const pending = h.drain();
  try {
    await entered.promise;
    assert.equal((await h.message({ type: "studio/stopAll" })).ok, true);
    assert.equal((await h.state()).automation.stopped, true);
  } finally { release.resolve(); await pending; }
  assert.equal(h.tabs.size, 0);
  assert.equal(h.sent.length, 0);
});


test("VM Store and toolbar picker release the lock before native waiting so StopAll commits", async () => {
  const h = fixture(), entered = deferred(), release = deferred(); await h.add();
  await h.run("control", { status: "READY" }); await h.run("reserve", { step: "task", revision: 1 });
  let mutated = false, committed = false;
  h.hooks.picker = async options => {
    assert.equal(await options.guard(), true, "the serialized injection obtains initial Core authorization");
    entered.resolve(); await release.promise;
    if (!await options.guard()) throw new Error("CHECK_REQUIRED");
    mutated = true;
  };
  const picker = h.toolbar(); await entered.promise;
  const request = h.messages.find(message => message.type === "studio/pickerAuthorize");
  assert.equal(typeof request.controlKey, "string");
  assert.equal((await h.message(request, { ...h.senderFor(h.tabs.get(1)), documentId: "old-document" })).allowed, false);
  const stopping = h.message({ type: "studio/stopAll" }).then(result => { committed = result.ok; });
  try { await flush(); assert.equal(committed, true, "StopAll must not queue behind a native picker promise held under Store.inspect"); }
  finally { release.resolve(); await Promise.all([picker, stopping]); }
  assert.equal((await h.state()).automation.stopped, true);
  assert.equal(mutated, false, "the late native callback must recheck the revoked Core authority");
});


test("VM serialized prepare authorization rejects an old control generation before any send", async () => {
  const h = fixture(); await h.add();
  let requests = 0;
  h.hooks.prepare = async (job, tab) => {
    const request = { type: "studio/authorize", operation: "PREPARE", ticket: job.ticket, url: job.url, controlKey: job.controlKey };
    assert.equal(typeof job.controlKey, "string");
    assert.equal((await h.message(request, h.senderFor(tab))).allowed, true);
    assert.equal((await h.message(request, { ...h.senderFor(tab), documentId: "old" })).allowed, false);
    for (const status of ["PAUSED", "READY"]) await h.run("control", { status });
    assert.equal((await h.message(request, h.senderFor(tab))).allowed, false);
    requests++;
    return { status: "CONTROL_REVOKED" };
  };
  await h.message({ type: "studio/start", pipelineId: "worker" }); await h.drain();
  assert.equal(requests, 1);
  assert.equal(h.sent.length, 0);
  assert.equal((await h.state()).pipelines[0].agents.author.used, 1);
});


test("VM refreshed bootstrap document reaches Core validation without stale binding or continuation", async () => {
  const h = fixture();
  await h.add({ reference: "confirmed checkpoint" });
  await h.message({ type: "studio/start", pipelineId: "worker", options: { autoHandoff: true } });
  await h.drain();
  h.observe(h.sent[0].ticket, { status: "CONTEXT" });
  await h.pulse();
  assert.equal(h.sent.length, 2);
  const bootstrap = h.sent[1], tab = h.tabs.get(bootstrap.tabId);
  const claimed = (await h.state()).pipelines[0].agents.author.bootstrap.destination.binding;
  assert.equal(claimed.documentId, tab.documentId);
  tab.documentId = "replacement-document-after-reload";
  await h.pulse();
  const pipeline = (await h.state()).pipelines[0];
  assert.equal(pipeline.agents.author.generation, 1, "the changed document must reach the existing Core identity check");
  assert.equal(pipeline.plan.agents[0].url, defaultUrl);
  assert.equal(pipeline.agents.author.bootstrap.destination.binding.documentId, claimed.documentId);
  assert.equal(pipeline.agents.author.used, 2);
  const job = (await h.runtime()).jobs[bootstrap.ticket];
  assert.equal(job.documentId, tab.documentId, "Runtime retains the actual observed document even when binding is rejected");
  assert.match(job.issue, /Dokument|Besuch/);
  const observed = h.injections.filter(entry => entry.args?.[0] === "observe" && entry.args[1].ticket === bootstrap.ticket).at(-1);
  assert.equal(observed.target.documentIds[0], tab.documentId);
  assert.equal(observed.args[1].documentId, tab.documentId, "the real worker passes the newly installed target across serialization");
  await h.pulse();
  assert.equal(h.sent.length, 2, "a mismatching destination never binds or sends a continuation on a later tick");
});

test("VM ordinary observation retains refreshed document identity for notifications and its later receipt", async () => {
  const h = fixture();
  await h.add();
  await h.message({ type: "studio/start", pipelineId: "worker" });
  await h.drain();
  const original = h.sent[0], tab = h.tabs.get(original.tabId), oldSender = h.senderFor(tab);
  tab.documentId = "source-document-after-reload";
  await h.pulse();
  const job = (await h.runtime()).jobs[original.ticket];
  assert.equal(job.documentId, tab.documentId, "the worker's observation identity must not be discarded by the Runner");
  const changed = { type: "studio/changed", ticket: original.ticket };
  assert.equal((await h.message(changed, oldSender)).allowed, false);
  assert.equal((await h.message(changed, h.senderFor(tab))).ok, true);
  h.observe(original.ticket, { status: "ANSWERED", text: `[STUDIO_RESULT]${JSON.stringify({ ticket: original.ticket, status: "SUCCESS" })}[/STUDIO_RESULT]` });
  await h.drain();
  const pipeline = (await h.state()).pipelines[0];
  assert.equal(pipeline.runs.task.status, "SUCCESS");
  assert.equal(pipeline.runs.task.ticket, original.ticket);
  assert.equal(pipeline.agents.author.used, 1);
  assert.equal(h.sent.length, 1, "ordinary receipt reconciliation after reload does not resend");
});


test("VM NEW target opens only its claimed native document and promotes the first observed receipt", async () => {
  const h = fixture();
  await h.add({ agents: [{ id: "author", target: { kind: "NEW" }, budget: 2 }] });
  h.hooks.prepare = (job, tab) => ({ status: "READY", empty: true, model: "fixture-model", effort: "high", chatType: "REGULAR",
    observedAt: Date.now(), conversationUrl: tab.url.replace(/\/$/, ""), visitId: "new-visit" });
  await h.message({ type: "studio/start", pipelineId: "worker" }); await h.drain();
  assert.equal(h.sent.length, 1);
  assert.notEqual(h.sent[0].tabId, 1, "never borrows an unrelated existing tab");
  const state = await h.state();
  assert.match(state.pipelines[0].plan.agents[0].url, /\/c\/replacement-/);
  assert.equal(state.pipelines[0].agents.author.used, 1);
  assert.equal(state.pipelines[0].plan.agents[0].binding.visitId, "new-visit");
});

test("VM closed temporary targets never reopen a home URL or switch to another same-URL document", async () => {
  const h = fixture({ url: "https://chatgpt.com/" });
  await h.add({ agents: [{ id: "author", target: { kind: "NEW" }, preferences: { chatType: "TEMPORARY" }, budget: 2 }] });
  h.hooks.prepare = (_job, tab) => ({ status: "READY", empty: true, model: "fixture-model", effort: "high", chatType: "TEMPORARY",
    observedAt: Date.now(), conversationUrl: tab.url.replace(/\/$/, ""), visitId: "temporary-visit" });
  await h.message({ type: "studio/start", pipelineId: "worker" }); await h.drain();
  assert.equal(h.sent.length, 1);
  const id = h.sent[0].tabId;
  assert.notEqual(id, 1);
  h.tabs.delete(id);
  const count = h.tabs.size;
  await h.pulse(); await h.pulse();
  assert.equal(h.tabs.size, count);
  assert.equal(h.sent.length, 1);
  assert.equal((await h.state()).pipelines[0].plan.agents[0].url, undefined);
});


test("VM two temporary chats sharing the home URL retain separate actual documents and single charges", async () => {
  const h = fixture({ url: "https://chatgpt.com/" });
  await h.add({ concurrency: 2, agents: ["author", "second"].map(id => ({ id, target: { kind: "NEW" }, preferences: { chatType: "TEMPORARY" }, budget: 1 })),
    steps: ["author", "second"].map(agent => ({ id: agent, agent, prompt: "Work in this temporary chat" })) });
  h.hooks.prepare = (_job, tab) => ({ status: "READY", empty: true, model: "fixture-model", effort: "high", chatType: "TEMPORARY",
    observedAt: Date.now(), conversationUrl: tab.url.replace(/\/$/, ""), visitId: "same-native-visit-label" });
  await h.message({ type: "studio/start", pipelineId: "worker" }); await h.drain();
  assert.equal(h.sent.length, 2);
  assert.notEqual(h.sent[0].tabId, h.sent[1].tabId);
  assert.notEqual(h.sent[0].documentId, h.sent[1].documentId);
  assert.equal(h.sent[0].observedUrl, h.sent[1].observedUrl);
  await h.pulse();
  const pipeline = (await h.state()).pipelines[0];
  assert.equal(pipeline.agents.author.used, 1); assert.equal(pipeline.agents.second.used, 1);
  assert.equal(pipeline.plan.agents.every(agent => !agent.url && !agent.chatId), true);
  assert.equal(h.sent.length, 2);
});
