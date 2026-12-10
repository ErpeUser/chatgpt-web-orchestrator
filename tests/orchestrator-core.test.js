const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");

function fixture(name = "test") {
  return {
    project_url: `https://chatgpt.com/g/g-p-${name}/project`,
    supervisor_page_url: `https://chatgpt.com/space/page_${name}_supervisor`,
    master_page_url: `https://chatgpt.com/space/page_${name}_master`,
    roles: [
      { role: "R01", page_url: `https://chatgpt.com/space/page_${name}_worker`, generation: 1, scope: "PREPARE_ONLY",
        conversation_url: `https://chatgpt.com/g/g-p-${name}/c/${name}-worker` },
      { role: "R03", page_url: `https://chatgpt.com/space/page_${name}_worker-three`, generation: 1, scope: "PREPARE_ONLY",
        conversation_url: `https://chatgpt.com/c/${name}-worker-three` },
      { role: "R07", page_url: `https://chatgpt.com/space/page_${name}_supervisor`, generation: 1, scope: "SUPERVISE",
        conversation_url: `https://chatgpt.com/c/${name}-supervisor` }
    ]
  };
}

function roleAction(config, extra, role = "R01", generation = 1) {
  return { projectUrl: config.project_url, role, generation, ...extra };
}

function prepareAction(config, extra = {}, role = "R01", generation = 1) {
  return roleAction(config, {
    type: "prepare", confirmed: true, conversationUrl: config.roles.find((entry) => entry.role === role).conversation_url,
    taskId: `${role}-0001`, revision: 1, spaceState: "OPEN", ...extra
  }, role, generation);
}

function install(config = fixture(), state) {
  return Core.apply(state, { type: "addProject", config }).state;
}

function resume(state, config, role, generation) {
  return Core.apply(state, roleAction(config, { type: "resume", confirmed: true }, role, generation)).state;
}

function reloaded(state) {
  return Core.apply(JSON.parse(JSON.stringify(state)), { type: "read" }).state;
}

function roleState(state, role = "R01", project = 0) {
  return state.projects[project].roles.find((entry) => entry.role === role);
}

test("duplicate_task_has_no_second_dispatch after recording and reloading", () => {
  const config = fixture();
  const ready = resume(install(config), config);
  const action = prepareAction(config);
  const { state: pending, draft } = Core.apply(ready, action);
  assert.equal(draft.taskId, "R01-0001");
  assert.equal(draft.revision, 1);
  assert.equal(draft.projectUrl, config.project_url);
  assert.match(draft.text, /R01-0001/);
  assert.equal(roleState(ready).used, 0);
  assert.equal(roleState(pending).used, 1);
  assert.throws(() => Core.apply(reloaded(pending), action), /Zustellung/);

  const recorded = Core.apply(pending, roleAction(config, {
    type: "record", outcome: "SENT", reservation: roleState(pending).pending.reservation
  })).state;
  assert.throws(() => Core.apply(reloaded(recorded), action), /bereits/i);
  assert.equal(roleState(recorded).used, 1);
});

test("unknown delivery remains unresolved after reload and cannot be recorded by a stale tab", () => {
  const config = fixture();
  const ready = resume(install(config), config);
  const first = Core.apply(ready, prepareAction(config)).state;
  const recordAction = roleAction(config, { type: "record", outcome: "UNKNOWN", reservation: 1 });
  const uncertain = reloaded(Core.apply(first, recordAction).state);
  assert.equal(roleState(uncertain).status, "PAUSED");
  assert.equal(roleState(uncertain).pending.outcome, "UNKNOWN");
  assert.throws(() => resume(uncertain, config), /Zustellung/);
  const settled = Core.apply(uncertain, { ...recordAction, outcome: "NOT_SENT" }).state;
  const resumed = resume(settled, config);
  const second = Core.apply(resumed, prepareAction(config)).state;
  assert.throws(() => Core.apply(second, { ...recordAction, outcome: "SENT" }), /reservierung/i);
  assert.equal(roleState(second).used, 2);
  assert.equal(roleState(second).pending.taskId, "R01-0001");
});

test("no_task_pauses, and manual prerequisite faults preserve budget and reveal no draft", () => {
  const config = fixture();
  for (const fields of [
    { taskId: null, revision: null, spaceState: "OPEN" },
    { spaceState: "DELIVERED" },
    { conversationUrl: "occupied composer or unavailable", confirmed: false }
  ]) {
    const ready = resume(install(config), config);
    const result = Core.apply(ready, prepareAction(config, fields));
    assert.ok(result.notice);
    assert.equal(result.draft, undefined);
    assert.equal(roleState(result.state).status, "PAUSED");
    assert.equal(roleState(result.state).used, 0);
    assert.equal(roleState(result.state).pending, null);
  }
});

test("budget_exhaustion_pauses and does not permit another reservation", () => {
  const config = fixture();
  config.roles[0].budget = 1;
  const ready = resume(install(config), config);
  const pending = Core.apply(ready, prepareAction(config)).state;
  const exhausted = Core.apply(pending, roleAction(config, { type: "record", outcome: "SENT", reservation: 1 })).state;
  assert.equal(roleState(exhausted).status, "PAUSED");
  assert.throws(() => resume(reloaded(exhausted), config), /Budget/i);
});

test("pauseAll preserves reservations and terminal stop survives reopening", () => {
  const config = fixture();
  let state = resume(resume(install(config), config), config, "R03");
  state = Core.apply(state, prepareAction(config)).state;
  state = Core.apply(state, roleAction(config, { type: "stop" }, "R03")).state;
  state = reloaded(Core.apply(state, { type: "pauseAll" }).state);
  assert.throws(() => resume(state, config, "R03"), /gestoppt/i);
  assert.throws(() => resume(state, config), /Zustellung/);
  assert.equal(roleState(state).status, "PAUSED");
});

test("same_snapshot_twice_no_new_task for an R07 evidence key", () => {
  const config = fixture();
  const ready = resume(install(config), config, "R07");
  const action = prepareAction(config, { evidenceKey: "REPORT-1", taskId: null, revision: null, spaceState: null }, "R07");
  const { state: pending, draft } = Core.apply(ready, action);
  assert.match(draft.text, /REPORT-1/);
  assert.equal(draft.taskId, null);
  const recorded = Core.apply(pending, roleAction(config, { type: "record", outcome: "SENT", reservation: 1 }, "R07")).state;
  assert.throws(() => Core.apply(reloaded(recorded), action), /bereits/i);
  assert.equal(Core.apply(recorded, { ...action, evidenceKey: "REPORT-2" }).draft.role, "R07");
});

test("wrong_role_rejected and independent workers keep their own reservations after reload", () => {
  const config = fixture();
  let state = resume(resume(install(config), config), config, "R03");
  assert.throws(() => Core.apply(state, prepareAction(config, { taskId: "R03-0001" })), /Aufgaben-ID/);
  const mismatched = Core.apply(state, prepareAction(config, { conversationUrl: config.roles[1].conversation_url }));
  assert.match(mismatched.notice, /Gespräch/);
  assert.equal(mismatched.draft, undefined);
  assert.equal(roleState(mismatched.state).status, "PAUSED");
  state = Core.apply(state, prepareAction(config)).state;
  const independent = Core.apply(reloaded(state), prepareAction(config, {}, "R03"));
  assert.equal(independent.draft.taskId, "R03-0001");
  assert.equal(roleState(independent.state).pending.taskId, "R01-0001");
  assert.equal(roleState(independent.state, "R03").pending.taskId, "R03-0001");
});

test("bind requires confirmation, the matching project route and a previously unused chat ID", () => {
  const config = fixture();
  delete config.roles[0].conversation_url;
  const state = install(config);
  const bind = roleAction(config, { type: "bind", confirmed: true, conversationUrl: "https://chatgpt.com/c/confirmed-chat" });
  assert.throws(() => resume(state, config), /Zuordnung/);
  assert.throws(() => Core.apply(state, { ...bind, confirmed: false }), /Bestätig/i);
  assert.throws(() => Core.apply(state, { ...bind, conversationUrl: "https://chatgpt.com/g/g-p-other/c/confirmed-chat" }), /anderen Projekt/);
  assert.throws(() => Core.apply(state, { ...bind, conversationUrl: "https://chatgpt.com/g/g-p-test/c/test-worker-three" }), /bereits/);
  const bound = Core.apply(state, bind).state;
  assert.equal(roleState(bound).conversation_url, "https://chatgpt.com/c/confirmed-chat");
  assert.equal(roleState(bound).status, "PAUSED");
  assert.throws(() => Core.apply(bound, bind), /bereits/);
});

test("an imported config cannot overwrite working state or extend a worker's scope", () => {
  const config = fixture();
  const state = Core.apply(resume(install(config), config), prepareAction(config)).state;
  assert.throws(() => install(config, state), /bereits/);
  assert.equal(roleState(state).used, 1);
  const second = fixture("second");
  const separate = install(second, state);
  assert.equal(Core.apply(resume(separate, second), prepareAction(second)).draft.projectUrl, second.project_url);
  assert.throws(() => install({ ...second, roles: [{ ...second.roles[0], scope: "INTEGRATE_ONLY" }] }), /Freigabeumfang/);
});

test("ChatGPT project URLs with a readable suffix bind to the same project ID", () => {
  const projectId = "00000000000000000000000000000001";
  const config = fixture(projectId);
  config.roles[0].conversation_url = null;
  const state = install(config);
  const route = `https://chatgpt.com/g/g-p-${projectId}-example-project/c/worker-chat`;
  const bind = roleAction(config, { type: "bind", conversationUrl: route, confirmed: true });
  const bound = Core.apply(state, bind).state;
  assert.equal(roleState(bound).conversation_url, route);
  assert.throws(() => Core.apply(state, { ...bind, conversationUrl: route.replace(projectId, "00000000000000000000000000000002") }), /anderen Projekt/);
  assert.throws(() => install({ ...config, project_url: config.project_url.replace("/project", "-example-project/project") }, state), /Projekt ist bereits/);
});

test("the provisional local-chatgpt route cannot be bound as a conversation", () => {
  const config = fixture();
  config.roles[0].conversation_url = null;
  const state = install(config);
  for (const conversationUrl of [
    "https://chatgpt.com/c/local-chatgpt",
    "https://chatgpt.com/g/g-p-test/c/local-chatgpt",
    "https://chatgpt.com/g/g-p-test/c/local-chatgpt%3A00000000-0000-4000-8000-000000000001"
  ]) {
    assert.throws(() => Core.apply(state, roleAction(config, { type: "bind", conversationUrl, confirmed: true })), /stabile.*Gesprächsadresse/);
  }
});

test("a project's renamed URL suffix remains equivalent for an already bound chat", () => {
  const projectId = "00000000000000000000000000000001";
  const config = fixture(projectId);
  const state = resume(install(config), config);
  const renamedUrl = `https://chatgpt.com/g/g-p-${projectId}-renamed-project/c/${projectId}-worker`;
  const result = Core.apply(state, prepareAction(config, { conversationUrl: renamedUrl }));
  assert.equal(result.draft?.taskId, "R01-0001");
  const different = Core.apply(state, prepareAction(config, { conversationUrl: renamedUrl.replace(`${projectId}-worker`, "other-chat") }));
  assert.equal(different.state.projects[0].roles[0].status, "PAUSED");
});

function checkpointFor(config, fields = {}) {
  return {
    project_url: config.project_url, role: "R01", generation: 1, task_id: "R01-0001",
    revision: 1, state: "RUNNING", page_url: config.roles[0].page_url, ...fields
  };
}

test("draft_preserves_role_and_task without retaining checkpoint payload", () => {
  const config = fixture();
  const checkpoint = checkpointFor(config, { history: "PRIVATE_TEST_SENTINEL", evidence: ["PRIVATE_TEST_ARTIFACT"] });
  const draft = Core.buildResumeDraft(config, "R01", checkpoint, 2);
  assert.equal(draft.projectUrl, config.project_url);
  assert.equal(draft.role, "R01");
  assert.equal(draft.generation, 2);
  assert.equal(draft.taskId, "R01-0001");
  assert.equal(draft.revision, 2);
  assert.match(draft.text, /R01-0001/);
  assert.match(draft.text, /Revision 2/);
  assert.doesNotMatch(draft.text, /PRIVATE_TEST/);
});

test("rollover rejects unknown role, stale generation and mismatched project or Space page", () => {
  const config = fixture();
  const checkpoint = checkpointFor(config);
  for (const [invalidConfig, role, invalidCheckpoint, generation] of [
    [config, "R99", checkpoint, 2],
    [config, "R01", checkpoint, 1],
    [config, "R01", { ...checkpoint, generation: 2 }, 2],
    [config, "R01", { ...checkpoint, project_url: "https://chatgpt.com/g/g-p-other/project" }, 2],
    [config, "R01", { ...checkpoint, page_url: config.master_page_url }, 2],
    [{ ...config, project_url: "https://example.com/" }, "R01", checkpoint, 2],
    [{ ...config, master_page_url: `${config.master_page_url}?token=PRIVATE_TEST_TOKEN` }, "R01", checkpoint, 2]
  ]) {
    assert.throws(() => Core.buildResumeDraft(invalidConfig, role, invalidCheckpoint, generation));
  }
});

test("completed_task_not_replayed and DELIVERED requests only verification", () => {
  const config = fixture();
  const accepted = Core.buildResumeDraft(config, "R01", checkpointFor(config, { state: "ACCEPTED" }), 2);
  assert.equal(accepted.taskId, null);
  assert.equal(accepted.revision, null);
  assert.doesNotMatch(accepted.text, /R01-0001/);
  const delivered = Core.buildResumeDraft(config, "R01", checkpointFor(config, { state: "DELIVERED" }), 2);
  assert.equal(delivered.taskId, null);
  assert.match(delivered.text, /prüfe/i);
  assert.doesNotMatch(delivered.text, /bearbeite|führe.*aus/i);
});

test("confirmed rollover preserves budget and resumes only the new open tuple after reload", () => {
  const config = fixture();
  let state = resume(install(config), config);
  state = Core.apply(state, prepareAction(config)).state;
  const checkpoint = checkpointFor(config);
  const action = roleAction(config, {
    type: "rollover", checkpoint, conversationUrl: "https://chatgpt.com/g/g-p-test/c/test-next-chat", confirmed: true
  });
  assert.throws(() => Core.apply(state, action), /pausier/i);
  state = Core.apply(state, roleAction(config, { type: "pause" })).state;
  assert.throws(() => Core.apply(state, action), /Zustellung/);
  state = Core.apply(state, roleAction(config, { type: "record", outcome: "SENT", reservation: 1 })).state;

  const preview = Core.apply(state, { ...action, type: "rolloverDraft" });
  assert.equal(preview.draft.revision, 2);
  assert.equal(roleState(preview.state).generation, 1);
  assert.throws(() => Core.apply(state, { ...action, confirmed: false }), /Bestätig/i);
  assert.throws(() => Core.apply(state, { ...action, conversationUrl: "https://chatgpt.com/g/g-p-other/c/test-next-chat" }), /anderen Projekt/);
  state = reloaded(Core.apply(state, action).state);
  assert.equal(roleState(state).generation, 2);
  assert.equal(roleState(state).used, 1);
  assert.equal(roleState(state).status, "PAUSED");
  assert.throws(() => resume(state, config), /veraltet/);
  assert.throws(() => Core.apply(state, roleAction(config, {
    type: "rollover", checkpoint: checkpointFor(config, { generation: 2, revision: 2 }),
    conversationUrl: "https://chatgpt.com/c/test-worker", confirmed: true
  }, "R01", 2)), /bereits/);
  state = resume(state, config, "R01", 2);
  const prepared = (fields) => prepareAction(config, { conversationUrl: action.conversationUrl, ...fields }, "R01", 2);
  assert.throws(() => Core.apply(state, prepared({ taskId: "R01-0002", revision: 2 })), /Checkpoint/);
  assert.throws(() => Core.apply(state, prepared({ revision: 1 })), /Checkpoint|bereits/);
  const result = Core.apply(state, prepared({ revision: 2 }));
  assert.match(result.draft.text, /Checkpoint/);
  assert.equal(result.draft.taskId, "R01-0001");
  assert.equal(roleState(result.state).used, 2);
});

test("a locally verified acceptance is not replayed after a later rollover", () => {
  const config = fixture();
  const action = roleAction(config, {
    type: "rollover", checkpoint: checkpointFor(config, { state: "ACCEPTED" }),
    conversationUrl: "https://chatgpt.com/c/after-acceptance", confirmed: true
  });
  let state = Core.apply(install(config), action).state;
  state = Core.apply(state, { ...action, generation: 2, conversationUrl: "https://chatgpt.com/c/idle-chat",
    checkpoint: checkpointFor(config, { generation: 2, task_id: null, revision: null, state: "IDLE" }) }).state;
  const ready = resume(reloaded(state), config, "R01", 3);
  assert.throws(() => Core.apply(ready, prepareAction(config, { conversationUrl: "https://chatgpt.com/c/idle-chat", revision: 2 }, "R01", 3)),
    /ACCEPTED|abgenommen/i);
});

test("an obsolete Space receipt cannot close a task after rebinding its revision", () => {
  const config = fixture();
  const conversationUrl = "https://chatgpt.com/c/resume-after-old-receipt";
  const moved = Core.apply(install(config), roleAction(config, {
    type: "rollover", checkpoint: checkpointFor(config), conversationUrl, confirmed: true
  })).state;
  const ready = resume(reloaded(moved), config, "R01", 2);
  const staleReceipt = prepareAction(config, { conversationUrl, spaceState: "DELIVERED", revision: 1 }, "R01", 2);
  assert.throws(() => Core.apply(ready, staleReceipt), /Revision|Checkpoint/);
  assert.equal(Core.apply(ready, { ...staleReceipt, spaceState: "OPEN", revision: 2 }).draft.revision, 2);
});

test("separate projects cannot claim the same Space queue or worker write area", () => {
  const config = fixture();
  const second = fixture("new-project");
  const state = install(config);
  assert.throws(() => install({ ...second, supervisor_page_url: config.supervisor_page_url,
    roles: [{ ...second.roles[2], page_url: config.supervisor_page_url }] }, state), /Space.*bereits/);
  assert.throws(() => install({ ...second,
    roles: [{ ...second.roles[0], page_url: config.roles[0].page_url }] }, state), /Space.*bereits/);
  assert.equal(install(second, state).projects.length, 2);
});

test("a SENT task cannot be revised in place and the next open task waits for its Space receipt", () => {
  const config = fixture();
  let state = Core.apply(resume(install(config), config), prepareAction(config)).state;
  state = Core.apply(state, roleAction(config, { type: "record", outcome: "SENT", reservation: 1 })).state;
  assert.throws(() => Core.apply(reloaded(state), prepareAction(config, { revision: 2 })), /Chatwechsel/);
  assert.throws(() => Core.apply(state, prepareAction(config, { taskId: "R01-0002" })), /Quittung/);
  state = Core.apply(state, prepareAction(config, { spaceState: "ACCEPTED" })).state;
  state = resume(state, config);
  assert.equal(Core.apply(state, prepareAction(config, { taskId: "R01-0002" })).draft.taskId, "R01-0002");
});

test("a verified delivered or accepted observation pauses and never becomes another work prompt", () => {
  const config = fixture();
  for (const spaceState of ["DELIVERED", "ACCEPTED"]) {
    const ready = resume(install(config), config);
    const paused = Core.apply(ready, prepareAction(config, { spaceState }));
    assert.equal(paused.draft, undefined);
    const state = resume(reloaded(paused.state), config);
    assert.throws(() => Core.apply(state, prepareAction(config, { revision: 2 })), /Abgenommene|gelieferte/);
    assert.equal(roleState(state).used, 0);
  }
});

test("later verified acceptance replaces a revision-only superseded observation", () => {
  const config = fixture();
  let state = resume(install(config), config);
  state = Core.apply(state, prepareAction(config, { spaceState: "SUPERSEDED" })).state;
  state = resume(state, config);
  state = Core.apply(state, prepareAction(config, { spaceState: "ACCEPTED" })).state;
  state = resume(reloaded(state), config);
  assert.throws(() => Core.apply(state, prepareAction(config, { revision: 2 })), /Abgenommene/);
});
