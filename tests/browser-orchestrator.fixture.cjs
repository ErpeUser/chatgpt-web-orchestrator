// Evaluate on the packaged extension page of a fresh, isolated Chromium profile.
// Every URL below is synthetic. The test only calls the local extension store.
(async () => {
  const projectId = "g-p-00000000000000000000000000000003";
  const projectUrl = `https://chatgpt.com/g/${projectId}/project`;
  const supervisor = "https://chatgpt.com/space/page_fixture_supervisor";
  const master = "https://chatgpt.com/space/page_fixture_master";
  const worker = "https://chatgpt.com/space/page_fixture_worker";
  const checkResults = [];
  function check(condition, name) {
    if (!condition) throw new Error(name);
    checkResults.push(name);
  }
  async function rejects(action, name) {
    const [result] = await Promise.allSettled([run(action)]);
    check(result.status === "rejected", name);
  }
  const { run } = globalThis.YOLOOrchestratorStore;
  const conversationUrl = role => `https://chatgpt.com/g/${projectId}-browser-fixture/c/synthetic-${role}`;
  const config = {
    label: "Isolierter Browserpilot",
    project_url: projectUrl,
    supervisor_page_url: supervisor,
    master_page_url: master,
    roles: [
      { role: "R01", page_url: worker, scope: "PREPARE_ONLY" },
      { role: "R02", page_url: "https://chatgpt.com/space/page_fixture_worker_two", scope: "PREPARE_ONLY" },
      { role: "R07", page_url: supervisor, scope: "SUPERVISE" }
    ].map(role => ({ ...role, generation: 1, conversation_url: conversationUrl(role.role) }))
  };
  function forRole(role, fields, generation = 1) {
    return { projectUrl, role, generation, ...fields };
  }
  function prepare(role, fields = {}, generation = 1) {
    return forRole(role, { type: "prepare", conversationUrl: conversationUrl(role), confirmed: true, ...fields }, generation);
  }
  const open = (taskId, revision = 1) => ({ taskId, revision, spaceState: "OPEN" });
  const lookup = (state, role) => state.projects.find(candidate => candidate.project_url === projectUrl)
    .roles.find(candidate => candidate.role === role);
  const ready = (role, generation = 1) => run(forRole(role, { type: "resume", confirmed: true }, generation));
  const record = (role, reservation, outcome, generation = 1) =>
    run(forRole(role, { type: "record", reservation, outcome }, generation));

  try {
    await run({ type: "addProject", config });
    await Promise.all(config.roles.map(role => ready(role.role)));
    const first = await run(prepare("R07", { evidenceKey: "fixture-seed" }));
    check(first.draft.text.includes(supervisor), "supervisor routes to the assigned Space page");
    await record("R07", 1, "SENT");
    await rejects(prepare("R07", { evidenceKey: "fixture-seed" }), "same evidence identifier cannot reserve again");
    await rejects(prepare("R01", open("R02-0001")), "worker rejects another role's task");

    const action = prepare("R01", open("R01-0001"));
    const parallel = await Promise.allSettled([run(action), run(action), run(prepare("R02", open("R02-0001")))]);
    check(parallel.filter(entry => entry.status === "fulfilled").length === 2, "one reservation per worker, despite concurrent duplicate");
    check(parallel[2].value.draft.taskId === "R02-0001", "second worker receives only its own task");
    check(parallel.filter(entry => entry.value?.draft?.taskId === "R01-0001").length === 1, "first worker receives only its own task");
    await record("R01", 1, "SENT");
    await record("R02", 1, "UNKNOWN");
    await rejects(forRole("R02", { type: "resume", confirmed: true }), "unknown outcome blocks resume");

    const followup = await run(prepare("R07", { evidenceKey: "fixture-delivered-evidence" }));
    check(followup.draft.text.includes("fixture-delivered-evidence"), "fresh evidence creates a different supervisor draft");
    await record("R07", 2, "SENT");
    const receipt = await run(prepare("R01", { ...open("R01-0001"), spaceState: "ACCEPTED" }));
    check(!receipt.draft, "a verified Space receipt closes the previous worker order without another draft");
    await ready("R01");
    const nextTask = await run(prepare("R01", open("R01-0002")));
    check(nextTask.draft.taskId === "R01-0002", "fixture followup reaches R01 with the new task ID");
    await record("R01", 2, "SENT");
    await run(forRole("R01", { type: "pause" }));

    const checkpoint = { project_url: projectUrl, role: "R01", generation: 1, task_id: "R01-0002",
      revision: 1, page_url: worker, state: "RUNNING" };
    const newChat = conversationUrl("R01-replacement");
    const handoff = { type: "rollover", confirmed: true, checkpoint, conversationUrl: newChat };
    await rejects(forRole("R01", { ...handoff, conversationUrl: "https://chatgpt.com/g/g-p-wrong/c/synthetic-chat" }),
      "rollover rejects a different project");
    const moved = await run(forRole("R01", handoff));
    const nextRole = lookup(moved.state, "R01");
    check(nextRole.status === "PAUSED" && nextRole.used === 2 && nextRole.generation === 2, "rollover preserves budget and starts paused");
    check(moved.draft.taskId === "R01-0002" && moved.draft.revision === 2, "rollover rebinds the open ID to its next revision");
    await rejects(forRole("R01", { type: "resume", confirmed: true }), "stale generation cannot resume");
    await ready("R01", 2);
    const wrongChat = await run(prepare("R01", open("R01-0002", 2), 2));
    check(!wrongChat.draft && lookup(wrongChat.state, "R01").status === "PAUSED", "previous chat URL pauses without a draft");
    await ready("R01", 2);
    const resumed = await run(prepare("R01", { ...open("R01-0002", 2), conversationUrl: newChat }, 2));
    check(resumed.draft.text.includes("Checkpoint"), "new draft requests the Space checkpoint");
    const final = await record("R01", 3, "SENT", 2);
    check(lookup(final.state, "R01").status === "PAUSED", "budget exhaustion pauses the role");
    const paused = await run({ type: "pauseAll" });
    check(config.roles.every(role => lookup(paused.state, role.role).status === "PAUSED"), "global pause holds all roles");
    return { passed: checkResults, projectUrl };
  } catch (error) {
    return { failed: error.message, passed: checkResults };
  }
})();
