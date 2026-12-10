// Runs against the isolated extension after the same Chromium profile restarts.
(async ({ pipelineId, ticket, generation, url, reservedPipelineId, abrupt }) => {
  const checks = [];
  const { run } = YOLOOrchestratorStore;
  const get = name => document.getElementById(`pipeline-${name}`);
  async function waitFor(condition) {
    for (let pass = 0; pass < 100; pass++) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error("The recovered workflow controls did not appear.");
  }

  const restored = await run({ type: "pipeline/view", pipelineId: reservedPipelineId, includeReservedDrafts: true });
  const draft = restored.reservedDrafts.find(entry => entry.step === "later");
  const reserved = restored.steps.find(entry => entry.id === "later");
  if (!draft || draft.ticket !== reserved?.ticket || !draft.draft.text.includes("Later prompt") || restored.metrics.reserved !== 4) {
    throw new Error("The original unsent reservation or its budget was not recovered.");
  }
  await waitFor(() => [...get("select").options].some(option => option.value === reservedPipelineId));
  get("select").value = reservedPipelineId;
  get("select").dispatchEvent(new Event("change", { bubbles: true }));
  const stepButton = name => get("step-list").querySelector(`[data-step="${name}"]`);
  await waitFor(() => stepButton("response-consumer") && !get("steps").hidden);
  stepButton("response-consumer").click();
  if (restored.steps.find(entry => entry.id === "response-consumer")?.status !== "SUBMITTING" ||
      !get("begin").hidden || !get("copy-panel").hidden || get("draft").textContent) {
    throw new Error("A previously started draft was available for copying after restart.");
  }
  stepButton("later").click();
  if (get("begin").hidden || !get("copy-panel").hidden) throw new Error("The unsent draft did not require a fresh preflight.");
  checks.push("T166 the same unsent draft and budget survive restart and a previously started draft stays unavailable");
  if (abrupt === true) checks.push("installed browser preserves workflow state after abrupt exit and restart");

  const base = { pipelineId, confirmed: true };
  const step = "draft";
  const checkpoint = { step, generation, ticket, reference: "verified synthetic checkpoint" };
  const swap = { ...base, type: "pipeline/handoff", agent: "author", step, generation, url, checkpoint };
  const old = await run({ ...base, type: "pipeline/view" });
  if (old.steps.find(task => task.id === step)?.status !== "UNKNOWN") throw new Error("Unclear outgoing turn was not retained.");
  const denied = await Promise.allSettled([run(swap), run({ ...base, type: "pipeline/reserve", step, revision: 1 })]);
  if (!denied.every(result => result.status === "rejected")) throw new Error("Unknown outgoing turn did not block duplicate work.");
  checks.push("T166 restart retains the unknown send and refuses replay or replacement");

  await run({ ...base, type: "pipeline/delivery", ticket, outcome: "SENT", proof: "synthetic outgoing turn confirmed after restart" });
  const recovered = await run({ ...base, type: "pipeline/watch", ticket, observation: {
    status: "UNUSABLE", observedAt: Date.now(), proof: "synthetic bounded recovery unsuccessful after readback"
  } });
  if (recovered.recovery !== "PREPARE_HANDOFF") throw new Error("Failed recovery did not recommend a checkpoint handoff.");
  const next = await run(swap);
  const rebound = next.state.pipelines.find(item => item.plan.id === pipelineId);
  if (next.generation !== 2 || rebound.agents.author.used !== 1 || rebound.agents.author.status !== "PAUSED") {
    throw new Error("Handoff did not keep the old budget or pause the new binding.");
  }
  checks.push("T123 T166 confirmed recovery and checkpoint move the exact step to a paused new generation");

  await run({ ...base, type: "pipeline/control", agent: "author", status: "READY" });
  const continued = await run({ ...base, type: "pipeline/reserve", step, revision: 2 });
  if (continued.ticket === ticket || continued.draft.url !== url || !continued.draft.text.includes(checkpoint.reference)) {
    throw new Error("The new reservation did not reference the retained checkpoint.");
  }
  checks.push("T166 continuation uses a new reservation and the retained checkpoint");
  return { checks };
})(RECOVERY_INPUT);
