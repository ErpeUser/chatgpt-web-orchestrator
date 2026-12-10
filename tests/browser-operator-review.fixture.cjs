// Evaluate on a fresh isolated Chromium extension page. URLs and receipts are synthetic.
(async () => {
  const checks = [];
  const get = name => document.getElementById(`pipeline-${name}`);
  const { run } = globalThis.YOLOOrchestratorStore;
  const id = `template-${Date.now()}`;
  const oldProject = "https://chatgpt.com/g/g-p-source-fixture/project";
  const oldChat = `https://chatgpt.com/g/g-p-source-fixture/c/${id}-source`;
  const oldReference = "https://chatgpt.com/space/page_source_fixture";
  const newProject = "https://chatgpt.com/g/g-p-target-fixture/project";
  const newChat = `https://chatgpt.com/g/g-p-target-fixture/c/${id}-target`;
  const route = { pipelineId: id, confirmed: true };

  function check(condition, name) {
    if (!condition) throw new Error(name);
    checks.push(name);
  }

  async function waitFor(condition) {
    for (let pass = 0; pass < 100; pass++) {
      if (await condition()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out after ${checks.at(-1) ?? "start"}: ${get("feedback").textContent} / ${get("plan-feedback").textContent}`);
  }

  await run({ type: "pipeline/add", ...route, plan: {
    id, name: "Template source", projectUrl: oldProject, reference: oldReference, concurrency: 2,
    agents: [{ id: "author", url: oldChat, budget: 3 }],
    steps: [
      { id: "draft", agent: "author", prompt: "Draft a review", group: "review" },
      { id: "followup", agent: "author", needs: [{ step: "draft" }], reference: oldReference }
    ]
  } });
  await run({ type: "pipeline/control", ...route, status: "READY" });
  const { ticket } = await run({ type: "pipeline/reserve", ...route, step: "draft", revision: 1 });
  await run({ type: "pipeline/begin", ...route, ticket, observation: {
    status: "READY", observedAt: Date.now(), bindingKey: ticket, conversationUrl: oldChat,
    model: "fixture-model", effort: "fixture-effort"
  } });
  await run({ type: "pipeline/delivery", ...route, ticket, outcome: "SENT", proof: "Visible synthetic send" });
  await run({ type: "pipeline/result", ...route, ticket, outcome: "SUCCESS", proof: "Private fixture result" });

  await waitFor(() => [...get("select").options].some(option => option.value === id));
  get("select").value = id;
  get("select").dispatchEvent(new Event("change", { bubbles: true }));
  await waitFor(() => !get("backup").disabled);
  check(get("template") && !get("template").disabled, "T097 offers a template from a saved plan in the control center");
  get("template").click();
  await waitFor(() => get("backup-dialog").open);
  const json = get("backup-text").value;
  const template = JSON.parse(json);
  check(template.id === "" && template.projectUrl === null && template.agents[0].url === "" &&
    template.steps[1].reference === "" && ![oldProject, oldChat, oldReference, ticket, "Private fixture result"].some(value => json.includes(value)),
  "T097 exported plan requires explicit rebinding and omits old routes and confirmed results");
  check(template.steps[0].prompt === "Draft a review" && template.steps[1].needs[0].step === "draft" && template.agents[0].budget === 3,
    "T097 template retains reusable steps, dependencies and the configured budget");

  get("reuse-template").click();
  check(get("plan-dialog").open && get("plan").elements.plan.value === json, "T097 template opens in the existing plan importer");
  const form = get("plan");
  const previousFeedback = get("plan-feedback").textContent;
  form.elements.confirmed.checked = true;
  form.requestSubmit(get("add"));
  await waitFor(() => get("plan-feedback").textContent !== previousFeedback);
  check(form.elements.confirmed.checked && get("plan-dialog").open, "T097 unfinished template cannot create a runnable plan");

  const rebound = `${id}-new`;
  template.id = rebound;
  template.projectUrl = newProject;
  template.agents[0].url = newChat;
  template.steps[1].reference = "https://chatgpt.com/space/page_target_fixture";
  form.elements.plan.value = JSON.stringify(template);
  form.requestSubmit(get("add"));
  await waitFor(() => !get("plan-dialog").open && get("select").value === rebound && !get("backup").disabled);
  const { state } = await run({ type: "read" });
  const source = state.pipelines.find(item => item.plan.id === id);
  const copy = state.pipelines.find(item => item.plan.id === rebound);
  check(copy.status === "PAUSED" && copy.plan.projectUrl === newProject && copy.plan.agents[0].url === newChat &&
    copy.sequence === 0 && copy.agents.author.used === 0 && Object.keys(copy.runs).length === 0 && source.runs.draft.status === "SUCCESS",
  "T097 rebound workflow starts paused with new bindings, zero consumption and no results while retaining the source workflow");

  await run({ type: "pipeline/control", pipelineId: rebound, confirmed: true, status: "READY" });
  const reservedAt = Date.now() - 61000;
  const turn = { pipelineId: rebound, confirmed: true };
  const reserved = await run({ ...turn, type: "pipeline/reserve", step: "draft", revision: 1, now: reservedAt });
  const hungAt = Date.now();
  const hung = await run({ ...turn, type: "pipeline/watch", ticket: reserved.ticket, now: hungAt, observation: {
    status: "HUNG", observedAt: hungAt, quietSince: reservedAt, hydrated: true, composerEmpty: true, generating: false
  } });
  check(hung.recovery === "CONFIRM_RELOAD" && hung.state.pipelines.find(item => item.plan.id === rebound).runs.draft.ticket === reserved.ticket,
    "T119 T166 a verified stall recommends recovery and never resends");
  const checkedAt = Math.max(Date.now(), hungAt + 1);
  await waitFor(() => get("step-list").querySelector('[data-step="draft"]'));
  get("step-list").querySelector('[data-step="draft"]').click();
  await run({ ...turn, type: "pipeline/begin", ticket: reserved.ticket, now: checkedAt, observation: {
    status: "READY", observedAt: checkedAt, bindingKey: reserved.ticket, conversationUrl: newChat,
    model: "fixture-model", effort: "fixture-effort"
  } });
  await waitFor(() => get("step-status").textContent.includes("Zur Zustellung freigegeben"));
  const observation = get("watch");
  observation.elements.status.value = "DISCONNECTED";
  observation.elements.confirmed.checked = true;
  observation.requestSubmit(observation.querySelector("button[type=submit]"));
  await waitFor(() => get("step-status").textContent.includes("Zustellung unklar"));
  check(get("step-status").textContent.includes("Verbindung unterbrochen") &&
    get("step-status").textContent.includes("Zuerst die letzte Zustellung") &&
    get("chat").href === newChat && !get("delivery").hidden,
  "T091 T095 T142 a disconnected send shows the cause, exact chat and reconciliation action");
  check(get("metrics").textContent.includes("1 Zustellungen unklar") && get("metrics").textContent.includes("0 bestätigte Zustellungen"),
    "T098 pending and unknown events do not count as confirmed delivery");
  return { checks, recovery: { pipelineId: rebound, ticket: reserved.ticket, generation: 1, url: newChat + "-replacement" } };
})();
