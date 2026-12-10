const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../orchestrator/core.js");

const projectUrl = "https://chatgpt.com/g/g-p-regression/project";
const conversationUrl = "https://chatgpt.com/g/g-p-regression/c/worker-original";
const pageUrl = "https://chatgpt.com/space/page_regression_worker";
const nextUrl = "https://chatgpt.com/g/g-p-regression/c/worker-replacement";
const worker = {
  role: "R01", generation: 1, scope: "PREPARE_ONLY", page_url: pageUrl,
  conversation_url: conversationUrl
};

function sendToCore(state, type, fields) {
  return Core.apply(state, { type, projectUrl, role: worker.role, generation: worker.generation, ...fields });
}

function prepare(state, taskId, spaceState = "OPEN") {
  return sendToCore(state, "prepare", { taskId, revision: 1, spaceState, conversationUrl, confirmed: true });
}

function deliveredToChat(taskId = "R01-0001") {
  const config = {
    project_url: projectUrl,
    supervisor_page_url: "https://chatgpt.com/space/page_regression_supervisor",
    master_page_url: "https://chatgpt.com/space/page_regression_master",
    roles: [worker]
  };
  const installed = Core.apply(null, { type: "addProject", config }).state;
  const ready = sendToCore(installed, "resume", { confirmed: true }).state;
  const earlier = taskId === "R01-0001" ? ready
    : sendToCore(prepare(ready, "R01-0001", "ACCEPTED").state, "resume", { confirmed: true }).state;
  const prepared = prepare(earlier, taskId).state;
  const state = sendToCore(prepared, "record", { reservation: 1, outcome: "SENT" }).state;
  return JSON.parse(JSON.stringify(state));
}

function checkpoint(fields) {
  return {
    project_url: projectUrl, page_url: pageUrl, role: worker.role, generation: worker.generation,
    task_id: "R01-0002", revision: 1, state: "RUNNING", ...fields
  };
}

test("a transport receipt preserves the previous work until Space verifies its terminal state", () => {
  const sent = deliveredToChat();
  assert.throws(() => prepare(sent, "R01-0002"), /Auftrag|Quittung|Checkpoint/);
  const closed = prepare(sent, "R01-0001", "DELIVERED");
  assert.equal(closed.draft, undefined);
  const resumed = sendToCore(closed.state, "resume", { confirmed: true }).state;
  assert.equal(prepare(resumed, "R01-0002").draft.taskId, "R01-0002");
});

test("a same-generation older, idle, or wrong-revision checkpoint cannot replace active work", () => {
  const paused = sendToCore(deliveredToChat("R01-0002"), "pause").state;
  const switchChat = { conversationUrl: nextUrl, confirmed: true };
  const invalid = [
    checkpoint({ task_id: "R01-0001", state: "ACCEPTED" }),
    checkpoint({ task_id: null, revision: null, state: "IDLE" }),
    checkpoint({ revision: 2 })
  ];
  for (const candidate of invalid) {
    for (const operation of ["rolloverDraft", "rollover"]) {
      assert.throws(() => sendToCore(paused, operation, { ...switchChat, checkpoint: candidate }), /Checkpoint|Revision/i);
    }
  }
  const eligible = sendToCore(paused, "rollover", { ...switchChat, checkpoint: checkpoint() });
  assert.equal(eligible.draft.taskId, "R01-0002");
  assert.equal(eligible.draft.revision, 2);
  assert.equal(eligible.state.projects[0].roles[0].used, 1);
});
