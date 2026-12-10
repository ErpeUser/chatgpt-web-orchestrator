const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

const source = () => readFileSync(join(__dirname, "../orchestrator/store.js"), "utf8");

function fixture(core) {
  const saved = {};
  let tail = Promise.resolve();
  let failWrite = false;
  const locks = {
    request(key, operation) {
      assert.equal(key, "orchestrator.v1");
      const current = tail.then(operation);
      tail = current.catch(() => {});
      return current;
    }
  };
  const YOLOShared = {
    async storageGet() {
      return structuredClone(saved);
    },
    async storageSet(changes) {
      if (failWrite) throw new Error("disk write failed");
      Object.assign(saved, structuredClone(changes));
    }
  };
  const YOLOOrchestratorCore = core ?? {
    apply(state = { count: 0 }, action) {
      if (action.type === "read") return { state };
      if (state.count) throw new Error("duplicate scheduling attempt");
      return { state: { count: 1 }, draft: "one draft" };
    }
  };
  function openTab() {
    const context = { navigator: { locks }, structuredClone, YOLOShared, YOLOOrchestratorCore };
    runInNewContext(source(), context);
    return context.YOLOOrchestratorStore;
  }
  return { openTab, failNextWrite: () => { failWrite = true; } };
}

test("two tabs share one reservation and a reopened tab observes it", async () => {
  const { openTab } = fixture();
  const first = openTab();
  const second = openTab();
  const results = await Promise.allSettled([
    first.run({ type: "prepare" }), second.run({ type: "prepare" })
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(results.find(result => result.status === "rejected").reason.message, "duplicate scheduling attempt");
  assert.equal((await openTab().run({ type: "read" })).state.count, 1);
});

test("an unsuccessful storage commit never exposes a draft", async () => {
  const { openTab, failNextWrite } = fixture();
  failNextWrite();
  await assert.rejects(openTab().run({ type: "prepare" }), /disk write failed/);
  assert.equal(await openTab().inspect(state => state.count), 0);
});

test("inspection and explicit copy share the same lock as mutations", async () => {
  const { openTab } = fixture();
  const steps = [];
  let finishCopy;
  const copied = new Promise(resolve => { finishCopy = resolve; });
  const read = openTab().inspect(async () => {
    steps.push("inspect");
    await copied;
    steps.push("copied");
  });
  const write = openTab().run({ type: "prepare" }).then(() => steps.push("prepared"));
  await Promise.resolve();
  finishCopy();
  await Promise.all([read, write]);
  assert.deepEqual(steps, ["inspect", "copied", "prepared"]);
});


test("validating fresh and invalid imported plans does not initialize or write storage", async () => {
  const saved = {};
  let writes = 0;
  const context = {
    navigator: { locks: { request: async (_key, operation) => operation() } },
    YOLOShared: { storageGet: async () => structuredClone(saved), storageSet: async () => { writes++; } },
    YOLOOrchestratorCore: require("../orchestrator/core.js")
  };
  runInNewContext(source(), context);
  const plan = { id: "planned", agents: [{ id: "new", target: { kind: "NEW" }, budget: 1 }], steps: [{ id: "work", agent: "new", prompt: "Work" }] };
  const checked = await context.YOLOOrchestratorStore.run({ type: "pipeline/validate", plan, now: 1000 });
  assert.equal(checked.issues.some(issue => issue.severity === "ERROR"), false);
  plan.agents[0].target = { kind: "EXISTING" };
  const invalid = await context.YOLOOrchestratorStore.run({ type: "pipeline/validate", plan, now: 1000 });
  assert.equal(invalid.issues.some(issue => issue.severity === "ERROR"), true);
  assert.equal(writes, 0);
  assert.deepEqual(saved, {});
});


test("concurrent workflow reservations use the shared store lock for one canonical physical chat", async () => {
  const { openTab } = fixture(require("../orchestrator/core.js"));
  const one = openTab(), two = openTab();
  for (const id of ["one", "two"]) {
    await one.run({ type: "pipeline/add", confirmed: true, now: 1000, plan: {
      id, agents: [{ id: "chat", url: "https://chatgpt.com/c/shared-atomic", budget: null }],
      steps: [{ id: "work", agent: "chat", prompt: "Work" }]
    } });
    await one.run({ type: "pipeline/control", pipelineId: id, status: "READY", confirmed: true, now: 1000 });
  }
  const result = await Promise.allSettled([one, two].map((tab, index) => tab.run({
    type: "pipeline/reserve", pipelineId: index ? "two" : "one", step: "work", revision: 1, confirmed: true, now: 1000
  })));
  assert.equal(result.filter(entry => entry.status === "fulfilled").length, 1);
  assert.match(result.find(entry => entry.status === "rejected").reason.message, /bereit/);
  const { state } = await openTab().run({ type: "read" });
  assert.equal(state.pipelines.reduce((sum, pipeline) => sum + pipeline.sequence, 0), 1);
});


test("two stores atomically claim one scheduled occurrence and reopening preserves the due marker", async () => {
  const { openTab } = fixture(require("../orchestrator/core.js"));
  const first = openTab(), second = openTab();
  await first.run({ type: "pipeline/add", confirmed: true, now: 1000, plan: {
    id: "scheduled", schedule: { startAt: 2000, intervalMs: 10000 },
    agents: [{ id: "a", url: "https://chatgpt.com/c/atomic-schedule" }],
    steps: [{ id: "work", agent: "a", prompt: "Work" }]
  } });
  await first.run({ type: "pipeline/schedule", pipelineId: "scheduled", enabled: true, confirmed: true, now: 1000 });
  const claims = await Promise.all([first, second].map(store => store.run({
    type: "pipeline/schedule", pipelineId: "scheduled", confirmed: true, now: 2000
  })));
  assert.equal(claims.filter(result => result.started).length, 1);
  const reopened = openTab();
  assert.equal((await reopened.run({ type: "pipeline/schedule", pipelineId: "scheduled", confirmed: true, now: 2000 })).started, false);
  assert.equal((await reopened.run({ type: "pipeline/view", pipelineId: "scheduled", now: 2000 })).nextWakeAt, 12000);
  await first.run({ type: "pipeline/control", pipelineId: "scheduled", status: "STOPPED", confirmed: true, now: 3000 });
  assert.equal((await second.run({ type: "pipeline/schedule", pipelineId: "scheduled", confirmed: true, now: 30000 })).started, false);
});
