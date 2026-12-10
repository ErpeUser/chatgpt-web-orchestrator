"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createContext, runInContext } = require("node:vm");
const Core = require("../orchestrator/core.js");
const Preferences = require("../orchestrator/preferences.js");

const sessionKey = "orchestrator.pickerChecks";
const url = "https://chatgpt.com/c/picker-bridge";
const tab = { id: 8, url, active: true, status: "complete" };
const preferred = { model: "primary", effort: "high" };
const alternative = { model: "backup", effort: "medium" };
const worker = readFileSync(join(__dirname, "../orchestrator/launch.js"), "utf8");

function fixture() {
  let state;
  function run(type, fields) {
    const result = Core.apply(state, { type: `pipeline/${type}`, pipelineId: "picker", confirmed: true, ...fields });
    state = result.state;
    return result;
  }
  run("add", { plan: { id: "picker", name: "Picker", concurrency: 1,
    agents: [{ id: "agent", url, budget: 1, preferences: { ...preferred, fallback: alternative } }],
    steps: [{ id: "task", agent: "agent", prompt: "Check the fixture." }] } });
  run("control", { status: "READY" });
  const { ticket } = run("reserve", { step: "task", revision: 1 });

  let onClick;
  const session = {};
  const injections = [];
  let activeTab = tab;
  let studioOpens = 0;
  let configure = async (options) => ({ status: "READY", chatType: "REGULAR", model: options.model, effort: options.effort });
  const context = createContext({
    YOLOOrchestratorCore: Core,
    YOLOOrchestratorPreferences: Preferences,
    YOLOOrchestratorStore: { inspect: async callback => callback(state) },
    YOLOOrchestratorPicker: { configure: options => configure(options) },
    document: { visibilityState: "visible" },
    console, setTimeout, clearTimeout, importScripts() {},
    chrome: {
      action: { onClicked: { addListener: callback => { onClick = callback; } } },
      runtime: { onMessage: { addListener: () => {} }, openOptionsPage: async () => { studioOpens += 1; } },
      storage: { session: {
        get: async key => ({ [key]: session[key] }),
        set: async value => Object.assign(session, value)
      } },
      tabs: { get: async () => activeTab },
      scripting: { executeScript: async details => {
        injections.push(details);
        return details.files ? [{ documentId: "document8" }] : [{ result: await details.func(...details.args) }];
      } }
    }
  });
  runInContext(worker, context);
  return {
    run, ticket, injections, click: clicked => onClick(clicked ?? tab), opens: () => studioOpens,
    observed: () => session[sessionKey]?.[ticket],
    configure: callback => { configure = callback; },
    navigate: newUrl => { activeTab = { ...tab, url: newUrl }; }
  };
}

test("toolbar opens the studio without probing unrelated, unbound, or paused chats", async () => {
  const bridge = fixture();
  await bridge.click({ ...tab, url: "https://example.com/" });
  await bridge.click({ ...tab, url: `${url}-wrong` });
  bridge.run("control", { status: "PAUSED" });
  await bridge.click();
  assert.equal(bridge.opens(), 3);
  assert.equal(bridge.injections.length, 0);
  assert.equal(bridge.observed(), undefined);
});

test("toolbar binds the native observation to the exact reserved chat and same injected document", async () => {
  const bridge = fixture();
  await bridge.click();
  assert.equal(bridge.injections[0].files[0], "picker.js");
  assert.equal(bridge.injections[1].target.documentIds[0], "document8");
  assert.deepEqual({ ...bridge.observed(), observedAt: undefined }, {
    status: "READY", chatType: "REGULAR", ...preferred, preferredUnavailable: false, observedAt: undefined,
    bindingKey: bridge.ticket, conversationUrl: url
  });
  assert.equal(bridge.run("view").state.pipelines[0].runs.task.status, "RESERVED");
  bridge.navigate(`${url}-wrong`);
  await bridge.click();
  assert.equal(bridge.observed().status, "UI_CHANGED");
  assert.equal(bridge.observed().model, undefined);
});

test("a verified unavailable choice can use its explicit fallback but blockers cannot", async () => {
  const bridge = fixture();
  const choice = [];
  bridge.configure(async ({ model, effort }) => {
    choice.push(model);
    if (model === preferred.model) throw new Error("PREFERRED_UNAVAILABLE");
    return { status: "READY", chatType: "REGULAR", model, effort };
  });
  await bridge.click();
  assert.deepEqual(choice, [preferred.model, alternative.model]);
  assert.equal(bridge.observed().model, alternative.model);
  assert.equal(bridge.observed().preferredUnavailable, true);

  choice.length = 0;
  bridge.configure(async ({ model }) => { choice.push(model); throw new Error("USER_DRAFT"); });
  await bridge.click();
  assert.deepEqual(choice, [preferred.model]);
  assert.equal(bridge.observed().status, "USER_DRAFT");
});


test("toolbar preserves native mode readback and does not erase it when applying an explicit model fallback", async () => {
  const bridge = fixture();
  const modes = [];
  bridge.configure(async ({ model, effort, chatType }) => {
    modes.push(chatType);
    if (model === preferred.model) throw new Error("PREFERRED_UNAVAILABLE");
    return { status: "READY", chatType: "REGULAR", model, effort };
  });
  await bridge.click();
  assert.deepEqual(modes, ["REGULAR", "REGULAR"]);
  assert.equal(bridge.observed().chatType, "REGULAR");
  assert.equal(bridge.observed().model, alternative.model);
});
