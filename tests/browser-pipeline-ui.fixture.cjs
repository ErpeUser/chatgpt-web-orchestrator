// Evaluate on an isolated Chromium extension page. All chat addresses are synthetic.
(async () => {
  const checks = [];
  const id = `ui-${Date.now()}`;
  const get = name => document.getElementById(`pipeline-${name}`);
  const firstUrl = `https://chatgpt.com/c/workflow-ui-a-${id}`;
  const secondUrl = `https://chatgpt.com/c/workflow-ui-b-${id}`;
  const plan = {
    id, name: "Control Center Fixture", concurrency: 2,
    agents: [{ id: "alpha", url: firstUrl, budget: 4 }, { id: "beta", url: secondUrl, budget: 4 }],
    steps: [
      { id: "first", agent: "alpha", prompt: "First prompt", preferences: { model: "fixture-model", effort: "high" } },
      { id: "independent", agent: "beta", prompt: "Independent prompt", completion: "RESPONSE" },
      { id: "later", agent: "alpha", needs: [{ step: "first" }], prompt: "Later prompt" },
      { id: "response-consumer", title: "Complete response consumer", agent: "beta", prompt: "Use {{independent.audience}}.",
        promptSources: [{ type: "RESULT", step: "independent" }] }
    ]
  };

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

  async function pipeline() {
    return (await YOLOOrchestratorStore.run({ type: "read" })).state.pipelines?.find(item => item.plan.id === id);
  }

  function submit(form, values, button) {
    for (const [name, value] of Object.entries(values)) {
      const field = form.elements[name];
      if (field.type === "checkbox") field.checked = value;
      else field.value = value;
    }
    form.requestSubmit(button);
  }

  get("open-plan").click();
  submit(get("plan"), { plan: JSON.stringify(plan), confirmed: true }, get("add"));
  await waitFor(() => get("select").value === id && get("status").textContent.includes("Pausiert"));
  check(!get("plan-dialog").open, "imported plan starts paused in the visible selector");
  submit(get("control"), { confirmed: true }, get("control").querySelector('[value="READY"]'));
  await waitFor(() => !get("reserve-batch").hidden);
  const reserveBatch = get("reserve-batch");
  for (const step of reserveBatch.elements.steps.options) step.selected = true;
  submit(reserveBatch, { confirmed: true });
  await waitFor(() => !get("begin").hidden);
  const reserved = await pipeline();
  check(reserved.runs.first.status === "RESERVED" && reserved.runs.independent.status === "RESERVED", "batch button reserves distinct ready chats");

  const begin = get("begin");
  const verify = { url: secondUrl, model: "fixture-model", effort: "high", chatType: "REGULAR", confirmed: true };
  submit(begin, verify);
  check(get("feedback").textContent.includes("Chatadresse"), "wrong chat address blocks pre-send validation");
  submit(begin, { ...verify, url: firstUrl, model: "wrong-model" });
  await waitFor(() => get("feedback").textContent.includes("sichtbare Modell"));
  check((await pipeline()).runs.first.status === "RESERVED", "model mismatch leaves the reservation intact");

  const observation = {
    bindingKey: reserved.runs.first.ticket, conversationUrl: firstUrl, observedAt: Date.now(),
    status: "READY", chatType: "REGULAR", model: "fixture-model", effort: "high", preferredUnavailable: false
  };
  await chrome.storage.session.set({ "orchestrator.pickerChecks": { [observation.bindingKey]: observation } });
  await waitFor(() => !get("picker-use").hidden);
  get("picker-use").click();
  check(begin.elements.url.value === firstUrl && begin.elements.model.value === "fixture-model" && !begin.elements.confirmed.checked,
    "an exact browser observation fills the settings but requires fresh human confirmation");

  let copied = 0;
  Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: async text => {
    if (!text.includes("First prompt")) throw new Error("Wrong draft");
    copied += 1;
  } });
  try {
    submit(begin, { confirmed: true });
    await waitFor(() => !get("copy-panel").hidden);
    get("copy").click();
    get("copy").click();
    await waitFor(() => get("copy-panel").hidden);
    check(copied === 1, "fresh attestation allows one clipboard action for the exact draft");
  } finally {
    delete navigator.clipboard.writeText;
  }

  const delivery = get("delivery");
  submit(delivery, { proof: "Visible synthetic outgoing message", confirmed: true }, delivery.querySelector('[value="SENT"]'));
  await waitFor(() => !get("result").hidden);
  check((await pipeline()).runs.first.status === "WORKING", "confirmed transport is shown separately from work result");
  const result = get("result");
  submit(result, { proof: "Synthetic result verified", confirmed: true }, result.querySelector('[value="SUCCESS"]'));
  await waitFor(async () => (await pipeline()).runs.first.status === "SUCCESS");
  await waitFor(() => get("step-list").querySelector('[data-step="later"] .state-tag').textContent === "Bereit");
  check(true, "dependent work becomes ready only after the confirmed result");

  get("edit").click();
  const edited = structuredClone(plan);
  edited.steps[2].prompt = "Refined by confirmed plan";
  submit(get("plan"), { plan: JSON.stringify(edited), origin: "AI", confirmed: true }, get("preview"));
  await waitFor(() => get("plan-feedback").textContent.includes("Schritte later"));
  check(!get("update").disabled, "preview identifies the affected step and no active conflict");
  submit(get("plan"), { confirmed: true }, get("update"));
  await waitFor(() => get("status").textContent.includes("Planrevision 2"));
  const updated = await pipeline();
  check(updated.runs.first.status === "SUCCESS" && updated.runs.independent.status === "RESERVED", "unrelated results and reservations survive an approved AI plan update");

  get("backup").click();
  await waitFor(() => get("backup-dialog").open);
  const backup = JSON.parse(get("backup-text").value);
  check(backup.pipeline.plan.id === id, "export contains the selected technical work state");
  get("backup-dialog").close();

  const peer = window.open(location.href, "_blank");
  if (!peer) throw new Error("Could not open a second extension tab for the reservation race");
  try {
    await waitFor(() => Boolean(peer.YOLOOrchestratorStore));
    const action = { type: "pipeline/reserve", pipelineId: id, step: "later", revision: 2, confirmed: true };
    const contender = await Promise.allSettled([YOLOOrchestratorStore.run(action), peer.YOLOOrchestratorStore.run(action)]);
    check(contender.filter(entry => entry.status === "fulfilled").length === 1 && (await pipeline()).agents.alpha.used === 2,
      "two real Chromium tabs persist exactly one reservation and budget charge");
    const peerGet = name => peer.document.getElementById(`pipeline-${name}`);
    await waitFor(() => [...peerGet("select").options].some(option => option.value === id));
    if (peerGet("select").value !== id) {
      peerGet("select").value = id;
      peerGet("select").dispatchEvent(new peer.Event("change", { bubbles: true }));
    }
    await waitFor(() => peerGet("step-list").querySelector('[data-step="independent"]'));
    peerGet("step-list").querySelector('[data-step="independent"]').click();
    get("step-list").querySelector('[data-step="independent"]').click();
    await waitFor(() => !get("begin").hidden && !peerGet("begin").hidden);
    submit(begin, verify);
    await waitFor(() => !get("copy-panel").hidden && peerGet("begin").hidden);
    check(peerGet("copy-panel").hidden && !peerGet("draft").textContent,
      "a second tab with the same restored reservation cannot expose a draft it did not confirm");
  } finally {
    peer.close();
  }
  await waitFor(() => !delivery.querySelector('[value="SENT"]').hidden);
  submit(delivery, { proof: "Visible original response turn", confirmed: true }, delivery.querySelector('[value="SENT"]'));
  await waitFor(async () => (await pipeline()).runs.independent.status === "WORKING");
  get("admin").open = true;
  const watch = get("watch");
  watch.elements.status.value = "ANSWERED";
  watch.elements.status.dispatchEvent(new Event("change", { bubbles: true }));
  get("watch-output").open = true;
  check(!get("watch-output").hidden && watch.elements.outputTargets.options[0]?.textContent === "Complete response consumer",
    "confirmed response form offers only actual prompt consumers as targets");
  get("watch-output").querySelector("[data-add-output-variable]").click();
  submit(watch, { proof: "Synthetic answer observed in full", confirmed: true, outputRoute: "complete",
    outputVariableName: "audience", outputVariableValue: "technical readers", outputTargets: "response-consumer" });
  await waitFor(async () => (await pipeline()).runs.independent.status === "SUCCESS");
  const { output } = (await pipeline()).runs.independent;
  check(output.targets.join(",") === "response-consumer" && output.variables.audience === "technical readers" &&
    get("step-list").querySelector('[data-step="response-consumer"] .state-tag').textContent === "Bereit",
  "installed response completion routes a confirmed structured output to the chosen downstream step");

  const pending = await YOLOOrchestratorStore.run({ type: "pipeline/reserve", pipelineId: id,
    step: "response-consumer", revision: 2, confirmed: true });
  await YOLOOrchestratorStore.run({ type: "pipeline/begin", pipelineId: id, ticket: pending.ticket, confirmed: true,
    observation: { status: "READY", chatType: "REGULAR", bindingKey: pending.ticket, observedAt: Date.now(), model: "fixture-model", effort: "high" } });

  const secondId = `${id}-alt`;
  await YOLOOrchestratorStore.run({ type: "pipeline/add", confirmed: true, plan: {
    id: secondId, name: "Other fixture", agents: [{ id: "solo", url: `https://chatgpt.com/c/${secondId}`, budget: 1 }],
    steps: [{ id: "other", agent: "solo", prompt: "Other pipeline" }]
  } });
  const chooser = get("select");
  await waitFor(() => [...chooser.options].some(entry => entry.value === secondId));
  chooser.value = secondId;
  chooser.dispatchEvent(new Event("change", { bubbles: true }));
  check(get("steps").hidden && get("step-detail").hidden, "switching plans immediately hides the previous controls during storage read");
  await waitFor(() => !get("steps").hidden && Boolean(get("step-list").querySelector('[data-step="other"]')));
  check(chooser.value === secondId && !get("step-list").querySelector('[data-step="first"]'), "switching plans isolates the selected work state");
  return { checks, pipelineId: id };
})();
