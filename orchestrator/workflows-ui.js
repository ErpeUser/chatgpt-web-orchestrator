"use strict";

(() => {
  const store = globalThis.YOLOOrchestratorStore;
  const byId = (id) => document.getElementById(`pipeline-${id}`);
  const planForm = byId("plan");
  const statusLabels = {
    READY: "Bereit", PAUSED: "Pausiert", STOPPED: "Gestoppt", WAITING: "Wartet",
    RESERVED: "Reserviert", SUBMITTING: "Zur Zustellung freigegeben", UNKNOWN: "Zustellung unklar",
    WORKING: "Zugestellt · Ergebnis offen", APPROVAL: "Freigabe bestätigt · Abschluss offen",
    SUCCESS: "Erfolg bestätigt", FAILURE: "Fehlgeschlagen", BLOCKED: "Blockiert", SKIPPED: "Übersprungen"
  };
  const deliveryStatuses = new Set(["RESERVED", "SUBMITTING", "UNKNOWN"]);
  const resultStatuses = new Set(["WORKING", "BLOCKED", "APPROVAL"]);
  const watchedStatuses = new Set([...deliveryStatuses, ...resultStatuses]);
  const recoveryLabels = {
    CONFIRM_RELOAD: "Zustand vor einem möglichen Neuladen im gebundenen Chat prüfen.",
    RECONCILE: "Zuerst die letzte Zustellung im gebundenen Chat klären.",
    PREPARE_HANDOFF: "Bestätigten Checkpoint sichern und einen verifizierten Ersatzchat vorbereiten.",
    OBSERVE: "Zustand dokumentiert. Weitere Browseraktionen richten sich nach der sichtbaren Beobachtung."
  };
  const modelErrors = {
    MODEL_MISMATCH: "Das sichtbare Modell entspricht nicht der freigegebenen Einstellung.",
    EFFORT_MISMATCH: "Die sichtbare Thinking-Stufe entspricht nicht der freigegebenen Einstellung.",
    PREFERRED_UNAVAILABLE: "Die gewünschte Einstellung fehlt und es gibt keine freigegebene Alternative.",
    SELECTOR_UNKNOWN: "Die aktuelle Modellauswahl oder Thinking-Stufe ist nicht verifiziert.",
    BUSY: "Der Zielchat arbeitet oder zeigt einen Dialog.",
    USER_DRAFT: "Im Zielchat liegt ein Entwurf. Die Einstellungen wurden nicht weiter geändert.",
    UI_CHANGED: "Das Studio konnte den sichtbaren Selektor nicht verifizieren. Prüfe Modell und Thinking im Chat."
  };
  const example = {
    id: "redaktion", name: "Redaktion", concurrency: 1,
    agents: [{ id: "lektorat", name: "Lektorat", url: "https://chatgpt.com/c/beispiel-chat", budget: 4 }],
    steps: [{ id: "erstpruefung", agent: "lektorat", source: "MANUAL", prompt: "Prüfe den vorliegenden Text." }]
  };

  let pipelineId = null;
  let stepId = null;
  let pipelines = [];
  let view = null;
  let busy = false;
  let refreshOrder = 0;
  let editing = false;
  let preview = null;
  let backupText = "";
  let exportKind = "backup";
  let formIdentity = "";
  let preferencesIdentity = "";
  const pickerKey = "orchestrator.pickerChecks";
  let pickerChecks = {};
  let importedCheck = null;
  let pickerExpiry;
  let browserRuntime = { pipelines: {}, jobs: {} };
  let automationIdentity = "";
  let executionSelection = [];
  let selectionDirty = false;
  const drafts = new Map();

  const latest = () => pipelines.find(({ plan }) => plan.id === pipelineId);
  const selected = () => view?.steps.find(({ id }) => id === stepId);
  const agentId = (value) => typeof value === "string" ? value : value?.id;
  const agentFor = (id) => view?.config?.agents.find(agent => agent.id === id);
  const label = (status) => statusLabels[status] ?? status ?? "Unbekannt";
  const tell = (message, surface = "feedback") => { byId(surface).textContent = message; };
  const browser = async (type, fields = {}) => {
    const result = await chrome.runtime.sendMessage({ type: `studio/${type}`, pipelineId, ...fields });
    if (!result?.ok) throw new Error(result?.error || "Die Browser-Anbindung ist nicht erreichbar.");
    return result;
  };
  const automationOptions = () => ({ autoHandoff: byId("auto-handoff").checked,
    supervisors: byId("supervisor").value ? [byId("supervisor").value] : [] });
  const visualActions = {
    importPlan: () => openPlan("add"),
    editPlan: () => openPlan("edit"),
    select(id) {
      if (stepId === id || busy) return;
      stepId = id;
      render();
    },
    async create(plan) {
      await store.run({ type: "pipeline/add", plan, confirmed: true });
      pipelineId = plan.id;
      stepId = null;
      await refresh();
    },
    async save(plan, revision, defer, acceptInvalidation) {
      const fields = { pipelineId, plan: JSON.parse(JSON.stringify(plan)), revision, confirmed: true, defer };
      const { changes } = await store.run({ type: "pipeline/preview", ...fields });
      if ((changes.active.length && !defer) || (changes.invalidated.length && !acceptInvalidation)) return { conflict: changes };
      const { pending } = await store.run({ type: "pipeline/update", ...fields });
      await refresh();
      return { pending };
    },
    pause: agent => agent && run("control", { status: "PAUSED", agent, confirmed: true }, "Agent pausiert."),
    control: (status, scope = {}) => run("control", { status, ...scope, confirmed: true }, "Ausführung aktualisiert."),
    selection(ids, dirty) {
      executionSelection = [...ids];
      selectionDirty = dirty === true;
      renderExecutionControl();
    },
    runStep: id => visualActions.runSteps([id]),
    async runSteps(stepIds, options = {}) {
      if (selectionDirty || !stepIds.length) return;
      try { await browser("start", { options: { ...automationOptions(), stepIds: [...stepIds], test: options.test === true } }); await refresh(); }
      catch (error) { tell(error.message); }
    },
    result(id) {
      stepId = id; render();
      byId("result").scrollIntoView({ block: "nearest", behavior: "smooth" });
      byId("result").elements.proof.focus();
    },
    chats: async () => (await browser("chats")).chats,
    cancelUpdate: () => run("cancelUpdate", { confirmed: true }, "Vorgemerkte Änderung verworfen.")
  };

  function option(value, text) {
    const node = document.createElement("option");
    node.value = value;
    node.textContent = text;
    return node;
  }

  function setChatLink(url) {
    const link = byId("chat");
    const parsed = typeof url === "string" && URL.canParse(url) ? new URL(url) : null;
    link.hidden = !parsed || parsed.origin !== "https://chatgpt.com" || parsed.username !== "" || parsed.password !== "";
    if (link.hidden) link.removeAttribute("href");
    else link.href = url;
  }

  function renderScopes(config, steps) {
    const field = byId("control").elements.scope;
    const current = field.value;
    const groups = [...new Set(steps.map(step => step.group).filter(Boolean))];
    const choices = [option("pipeline", "Gesamter Ablauf")];
    choices.push(...groups.map(group => option(`group:${group}`, `Gruppe ${group}`)));
    choices.push(...config.agents.map(agent => option(`agent:${agent.id}`, agent.name)));
    choices.push(...config.steps.map(step => option(`step:${step.id}`, step.title || step.id)));
    field.replaceChildren(...choices);
    if (choices.some(node => node.value === current)) field.value = current;
  }

  function renderSteps(steps) {
    const list = byId("step-list");
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.step : null;
    list.replaceChildren(...steps.map(step => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      const agent = agentFor(agentId(step.agent));
      button.type = "button";
      button.className = "role-entry";
      button.dataset.step = step.id;
      if (step.id === stepId) button.setAttribute("aria-current", "true");
      for (const [name, value] of [
        ["role-id", step.id], ["state-tag", label(step.status)],
        ["role-stat", agent?.name ?? agentId(step.agent)], ["role-stat", step.group ?? ""]
      ]) {
        const cell = document.createElement("span");
        cell.className = name;
        cell.textContent = value;
        if (name === "state-tag") cell.dataset.status = step.status;
        button.append(cell);
      }
      item.append(button);
      return item;
    }));
    if (focused) [...list.querySelectorAll("button")].find(button => button.dataset.step === focused)?.focus();
  }

  function renderStep(step) {
    byId("step-detail").hidden = !step;
    if (!step) return;
    const run = latest()?.runs[step.id];
    const ticket = step.ticket ?? run?.ticket;
    const draft = drafts.get(ticket);
    const identity = JSON.stringify([pipelineId, step.id, ticket, step.status]);
    if (identity !== formIdentity) {
      for (const name of ["reserve", "begin", "delivery", "result", "handoff", "watch"]) byId(name).reset();
      for (const name of ["result-output", "watch-output"]) byId(name).querySelector("[data-output-variables]").replaceChildren();
      formIdentity = identity;
      importedCheck = null;
    }
    const config = view.config.steps.find(entry => entry.id === step.id);
    byId("step-heading").textContent = config?.title || config?.prompt?.split("\n")[0]?.slice(0, 100) || agentFor(step.agent)?.name;
    const observed = Array.from(byId("watch").elements.status.options).find(option => option.value === run?.technical);
    byId("step-status").textContent = [label(step.status), step.reason,
      step.cycle ? `Zyklus ${step.cycle}` : null, step.iteration ? `Durchlauf ${step.iteration}` : null,
      run?.effort ? `Thinking: ${run.effort}` : step.expected?.effort ? `Thinking-Vorgabe: ${step.expected.effort}` : null,
      observed && step.liveObservation !== "UNKNOWN" ? observed.textContent : observed ? "Beobachtung veraltet" : null,
      recoveryLabels[run?.recovery]
    ].filter(Boolean).join(" · ");
    setChatLink(agentFor(agentId(step.agent))?.url);
    byId("reserve").hidden = !view.ready.includes(step.id);
    const available = Boolean(draft && run && config && globalThis.YOLOPipeline.canCopy(view.state, latest(), config, run));
    byId("begin").hidden = step.status !== "RESERVED" || !draft || !available;
    byId("expectation").textContent = draft ? preferenceLabel(step.expected ?? draft.expected) : "";
    renderPicker();
    byId("copy-panel").hidden = step.status !== "SUBMITTING" || !draft?.beganHere || draft.copied || draft.expired || !available;
    byId("draft").textContent = byId("copy-panel").hidden ? "" : draft.text;
    byId("delivery").hidden = !ticket || !deliveryStatuses.has(step.status);
    byId("delivery").querySelector('[value="SENT"]').hidden = step.status === "RESERVED";
    byId("delivery").querySelector('[value="UNKNOWN"]').hidden = step.status !== "SUBMITTING";
    byId("result").hidden = !ticket || !resultStatuses.has(step.status);
    const completion = config?.completion;
    const requiresApproval = completion === "APPROVAL";
    byId("result").querySelector('[value="APPROVAL"]').hidden = !requiresApproval || step.status === "APPROVAL";
    byId("result").querySelector('[value="SUCCESS"]').hidden = completion === "RESPONSE" || (requiresApproval && step.status !== "APPROVAL");
    byId("watch").hidden = !ticket || !watchedStatuses.has(step.status);
    byId("quiet").hidden = byId("watch").elements.status.value !== "HUNG";
    byId("watch-output").hidden = completion !== "RESPONSE" || byId("watch").elements.status.value !== "ANSWERED";
    const consumers = view.config.steps.filter(entry => entry.promptSources?.some(link => link.type === "RESULT" && link.step === step.id));
    for (const name of ["result-output", "watch-output"]) renderOutputTargets(byId(name), consumers);
  }

  function preferenceLabel(expected = {}) {
    const display = (settings) => [settings.model, settings.effort].filter(Boolean).join(" · ") || "sichtbare Ist-Einstellungen";
    return `Gewünscht: ${display(expected)}${expected.fallback ? ` · Freigegebene Alternative: ${display(expected.fallback)}` : ""}`;
  }

  function renderPicker() {
    clearTimeout(pickerExpiry);
    const ticket = selectTicket();
    const checked = Object.hasOwn(pickerChecks, ticket) ? pickerChecks[ticket] : null;
    const expiry = checked?.observedAt + 15000;
    const fresh = checked && Date.now() <= expiry;
    byId("picker-use").hidden = !(fresh && checked.status === "READY" && importedCheck !== checked);
    if (fresh) {
      byId("picker-status").textContent = checked.status === "READY"
        ? `Im Chat geprüft: ${checked.model} · ${checked.effort}${checked.preferredUnavailable ? " · freigegebene Alternative" : ""}`
        : modelErrors[checked.status] ?? "Native Prüfung nicht verfügbar. Verwende die manuelle Bestätigung.";
      pickerExpiry = setTimeout(renderPicker, Math.max(1, expiry - Date.now() + 1));
    } else {
      byId("picker-status").textContent = importedCheck ? "Die Prüfung ist abgelaufen. Prüfe erneut im Chat oder gib die aktuelle Auswahl manuell ein."
        : "Für einen Abgleich das Studio-Symbol im geöffneten Zielchat anklicken.";
    }
  }

  function render() {
    const select = byId("select");
    if (pipelines.length && !latest()) pipelineId = pipelines[0].plan.id;
    select.replaceChildren(...pipelines.map(({ plan }) => option(plan.id, plan.name)));
    if (pipelineId) select.value = pipelineId;
    const hasPipeline = Boolean(latest());
    const active = hasPipeline && Boolean(view);
    byId("overview").hidden = !hasPipeline;
    byId("new").hidden = !hasPipeline;
    document.getElementById("studio-inspector").hidden = !active;
    globalThis.VisualWorkflow?.show({
      view: active ? view : null, runtime: latest(), browserRuntime, selected: stepId, loading: hasPipeline, plans: pipelines.map(item => item.plan)
    }, visualActions);
    byId("edit").disabled = !active;
    byId("backup").disabled = !active;
    byId("control").hidden = !active;
    byId("steps").hidden = !active;
    byId("admin").hidden = !active || !selected();
    byId("reserve-batch").hidden = !active || view.ready.length < 2;
    if (!active) {
      byId("status").textContent = hasPipeline ? "Arbeitsstand wird gelesen." : "";
      return renderStep(null);
    }
    if (stepId && !selected()) stepId = null;
    byId("status").textContent = `${label(latest().status)} · Planrevision ${view.revision}`;
    const automation = browserRuntime.pipelines?.[pipelineId] ?? {};
    renderExecutionControl();
    const issues = Object.values(browserRuntime.jobs ?? {}).filter(job => job.pipelineId === pipelineId && job.issue);
    byId("runtime-status").textContent = issues[0]?.issue || automation.issue || (automationActive() ? "Browser-Ausführung aktiv" : "Manuell oder bereit zum Start");
    const supervisor = byId("supervisor");
    const identity = JSON.stringify([pipelineId, automation.supervisors ?? [], automation.autoHandoff]);
    const hydrate = identity !== automationIdentity;
    const chosenSupervisor = hydrate ? automation.supervisors?.[0] || "" : supervisor.value;
    supervisor.replaceChildren(option("", "Keine automatische Planänderung"), ...view.config.agents.map(agent => option(agent.id, agent.name)));
    if ([...supervisor.options].some(entry => entry.value === chosenSupervisor)) supervisor.value = chosenSupervisor;
    if (hydrate) byId("auto-handoff").checked = automation.autoHandoff ?? true;
    automationIdentity = identity;
    const { reserved, confirmed, unknown } = view.metrics;
    byId("metrics").textContent = `${reserved} Budgetplätze belegt · ${confirmed} bestätigte Zustellungen in aktuellen Schrittständen · ${unknown} Zustellungen unklar`;
    renderScopes(view.config, view.steps);
    const batch = byId("reserve-batch").elements.steps;
    const chosen = new Set([...batch.selectedOptions].map(node => node.value));
    batch.replaceChildren(...view.ready.map(id => {
      const node = option(id, id);
      node.selected = chosen.has(id);
      return node;
    }));
    renderSteps(view.steps);
    renderStep(selected());
  }

  function showPreferences(snapshot) {
    const preferences = snapshot.preferences ?? {};
    const locked = snapshot.lockedPreferences ?? {};
    const values = [preferences.model, preferences.effort, preferences.fallback?.model, preferences.fallback?.effort, locked.model, locked.effort];
    const identity = JSON.stringify(values);
    if (preferencesIdentity === identity) return;
    preferencesIdentity = identity;
    const form = byId("preferences");
    form.reset();
    ["model", "effort", "fallbackModel", "fallbackEffort", "lockedModel", "lockedEffort"].forEach((name, index) => {
      form.elements[name].value = values[index] ?? "";
    });
  }

  const automationActive = () => browserRuntime.pipelines?.[pipelineId]?.enabled === true && !view?.globalStopped && latest()?.status !== "STOPPED";
  function renderExecutionControl() {
    const active = automationActive();
    byId("auto").textContent = active ? "Automatik pausieren" : executionSelection.length ? "Auswahl starten" : "Workflow starten";
    byId("auto").disabled = !active && selectionDirty;
  }

  async function refresh() {
    const order = ++refreshOrder;
    try {
      const response = await store.run({ type: "read" });
      if (order !== refreshOrder) return;
      const available = response.state.pipelines ?? [];
      const initial = available.find(item => item.plan.id === pipelineId) ?? available[0];
      const current = initial ? await store.run({ type: "pipeline/view", pipelineId: initial.plan.id, includeReservedDrafts: true }) : null;
      if (order !== refreshOrder) return;
      pipelines = current?.state.pipelines ?? available;
      pipelineId = initial?.plan.id ?? null;
      view = current;
      try { browserRuntime = (await browser("status")).runtime; } catch { /* Manual workflows also run in an isolated offline fixture. */ }
      if (order !== refreshOrder) return;
      for (const [ticket, draft] of drafts) {
        const run = pipelines.find(item => item.plan.id === draft.pipelineId)?.runs[draft.step];
        if (run?.ticket !== ticket || !["RESERVED", "SUBMITTING"].includes(run.status)) drafts.delete(ticket);
      }
      for (const { ticket, step, draft } of current?.reservedDrafts ?? []) {
        drafts.set(ticket, { ...draft, step, pipelineId });
      }
      showPreferences(current?.state ?? response.state);
      render();
    } catch (error) {
      if (order === refreshOrder) tell(error.message);
    }
  }

  async function run(type, fields, message, onResult, surface = "feedback") {
    if (busy) return;
    busy = true;
    try {
      const result = await store.run({ type: `pipeline/${type}`, pipelineId, ...fields });
      const detail = onResult?.(result);
      tell(result.notice || (typeof detail === "string" ? detail : message), surface);
      await refresh();
      void browser("wake").catch(() => {});
    } catch (error) {
      const explanation = modelErrors[error.message.split(": ").at(-1)];
      tell(explanation ?? error.message, surface);
    } finally {
      busy = false;
    }
  }

  function submit(name, handler) {
    byId(name).addEventListener("submit", event => {
      event.preventDefault();
      if (!busy) handler(new FormData(event.currentTarget), event.submitter?.value);
    });
  }

  function parse(value) {
    const object = JSON.parse(value);
    if (!object || typeof object !== "object" || Array.isArray(object)) throw new Error("Ein JSON-Objekt ist erforderlich.");
    return object;
  }

  function openPlan(mode) {
    editing = mode === "edit";
    clearPreview();
    planForm.reset();
    if (editing) planForm.elements.plan.value = JSON.stringify(view.config, null, 2);
    byId("plan-heading").textContent = editing ? "Ablaufplan bearbeiten" : "Ablaufplan importieren";
    byId("example").hidden = editing;
    byId("add").hidden = editing;
    byId("restore").hidden = editing;
    byId("preview").hidden = !editing;
    byId("update").hidden = !editing;
    byId("plan-origin").hidden = !editing;
    byId("plan-dialog").showModal();
  }

  function clearPreview() {
    preview = null;
    byId("update").disabled = true;
    tell("", "plan-feedback");
  }

  function selectTicket() {
    const step = selected();
    return step?.ticket ?? latest()?.runs[stepId]?.ticket;
  }

  byId("select").addEventListener("change", event => {
    if (busy) {
      event.target.value = pipelineId;
      return;
    }
    pipelineId = event.target.value;
    executionSelection = []; selectionDirty = false;
    stepId = null;
    view = null;
    render();
    void refresh();
  });
  byId("auto").addEventListener("click", async () => {
    if (busy || !pipelineId) return;
    busy = true;
    try {
      const active = automationActive();
      if (!active && selectionDirty) return;
      await browser(active ? "pause" : "start", active ? {} : { options: {
        ...automationOptions(), ...(executionSelection.length && { stepIds: executionSelection })
      } });
      await refresh();
    } catch (error) { tell(error.message); }
    finally { busy = false; }
  });
  byId("stop-all").addEventListener("click", async () => {
    try { await browser("stopAll"); await refresh(); tell("Alle neuen Browseraktionen gestoppt. Ausdrücklich neu starten, um fortzusetzen."); }
    catch (error) { tell(error.message); }
  });
  byId("step-list").addEventListener("click", event => {
    const button = event.target.closest("button[data-step]");
    if (busy || !button) return;
    stepId = button.dataset.step;
    tell("");
    render();
  });
  byId("open-plan").addEventListener("click", () => openPlan("add"));
  byId("new").addEventListener("click", () => document.dispatchEvent(new Event("studio-new")));
  const applyTheme = (value) => { document.documentElement.dataset.theme = value; };
  applyTheme(localStorage.getItem("studio-theme") ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));
  document.getElementById("studio-theme").addEventListener("click", () => {
    const value = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    applyTheme(value);
    localStorage.setItem("studio-theme", value);
  });
  byId("edit").addEventListener("click", () => openPlan("edit"));
  byId("close-plan").addEventListener("click", () => byId("plan-dialog").close());
  byId("example").addEventListener("click", () => { planForm.elements.plan.value = JSON.stringify(example, null, 2); });
  planForm.elements.plan.addEventListener("input", clearPreview);
  planForm.elements.origin.addEventListener("change", clearPreview);
  planForm.elements.file.addEventListener("change", async event => {
    const field = event.target;
    const file = field.files[0];
    if (!file) return;
    try {
      const content = await file.text();
      if (field.files[0] !== file || !byId("plan-dialog").open) return;
      planForm.elements.plan.value = content;
      clearPreview();
    } catch (error) {
      tell(error.message, "plan-feedback");
    }
  });
  submit("plan", (data, operation) => {
    const input = data.get("plan");
    let plan;
    try { plan = parse(input); } catch { return tell("Füge ein gültiges JSON-Objekt ein.", "plan-feedback"); }
    const confirmed = data.has("confirmed");
    const revision = view?.revision;
    const origin = data.get("origin");
    if (operation === "preview") {
      if (!editing) return;
      return run("preview", { revision, plan, origin }, "", ({ changes }) => {
        preview = { input, pipelineId, revision, origin };
        byId("update").disabled = changes.active.length > 0;
        const describe = (items) => items?.length ? items.join(", ") : "keine";
        return `Chats ${describe(changes.agents)} · Schritte ${describe(changes.steps)} · Laufende Vorgänge ${describe(changes.active)} · Veraltete Entwürfe ${describe(changes.invalidated)}`;
      }, "plan-feedback");
    }
    if (operation === "update" && (preview?.input !== input || preview.pipelineId !== pipelineId || preview.revision !== revision || preview.origin !== origin)) {
      return tell("Prüfe die Änderungen für die aktuelle Revision erneut.", "plan-feedback");
    }
    if (!["add", "update", "restore"].includes(operation)) return;
    const fields = operation === "restore" ? { backup: plan, confirmed } : { plan, revision, origin, confirmed };
    return run(operation, fields, "", () => {
      if (operation === "add" || operation === "restore") pipelineId = plan.id ?? plan.pipeline?.plan?.id;
      byId("plan-dialog").close();
      tell("Ablauf gespeichert.");
    }, "plan-feedback");
  });

  submit("control", (data, status) => {
    const [scope, value] = data.get("scope").split(":");
    if (!["READY", "PAUSED", "STOPPED"].includes(status)) return;
    const message = status === "READY" ? "Fortgesetzt." : `${label(status)}. Verwirf bereits kopierte Entwürfe, sofern sie ungesendet sind.`;
    return run("control", { status, [scope]: value, confirmed: data.has("confirmed") }, message, () => {
      byId("control").elements.confirmed.checked = false;
    });
  });
  submit("preferences", data => {
    const read = (model, effort) => Object.fromEntries([["model", data.get(model).trim()], ["effort", data.get(effort).trim()]].filter(([, value]) => value));
    const preferences = read("model", "effort");
    const fallback = read("fallbackModel", "fallbackEffort");
    if (Object.keys(fallback).length) preferences.fallback = fallback;
    return run("preferences", { preferences, lockedPreferences: read("lockedModel", "lockedEffort"), confirmed: data.has("confirmed") }, "Globale Vorgaben gespeichert.");
  });
  submit("reserve", data => run("reserve", { step: stepId, revision: view.revision, confirmed: data.has("confirmed") }, "Entwurf reserviert."));
  submit("reserve-batch", data => {
    const steps = data.getAll("steps");
    return run("reserveBatch", { steps, revision: view.revision, confirmed: data.has("confirmed") }, "Entwürfe reserviert.", () => {
      byId("reserve-batch").reset();
      stepId = steps[0];
    });
  });
  byId("picker-use").addEventListener("click", () => {
    const ticket = selectTicket();
    const candidate = Object.hasOwn(pickerChecks, ticket) ? pickerChecks[ticket] : null;
    if (candidate?.status !== "READY" || Date.now() - candidate.observedAt > 15000) return renderPicker();
    importedCheck = candidate;
    const { elements } = byId("begin");
    elements.url.value = candidate.conversationUrl;
    elements.model.value = candidate.model;
    elements.effort.value = candidate.effort;
    elements.chatType.value = candidate.chatType ?? "";
    elements.temporaryPersonalization.value = candidate.temporaryPersonalization ?? "";
    elements.preferredUnavailable.checked = candidate.preferredUnavailable;
    elements.confirmed.checked = false;
    renderPicker();
  });
  byId("begin").addEventListener("input", event => {
    if (["url", "model", "effort", "chatType", "temporaryPersonalization", "preferredUnavailable"].includes(event.target.name)) {
      importedCheck = null;
      renderPicker();
    }
  });
  submit("begin", data => {
    const ticket = selectTicket();
    const conversationUrl = data.get("url").trim();
    if (conversationUrl !== agentFor(agentId(selected()?.agent))?.url) {
      return tell("Die aktuelle Chatadresse stimmt nicht mit der gespeicherten Zuordnung überein.");
    }
    const observation = importedCheck ?? {
      bindingKey: ticket, conversationUrl, observedAt: Date.now(), status: "READY",
      model: data.get("model").trim(), effort: data.get("effort").trim(), chatType: data.get("chatType"),
      ...(data.get("temporaryPersonalization") && { temporaryPersonalization: data.get("temporaryPersonalization") }),
      preferredUnavailable: data.has("preferredUnavailable")
    };
    if (importedCheck && (pickerChecks[ticket]?.observedAt !== importedCheck.observedAt || Date.now() - importedCheck.observedAt > 15000)) {
      return tell("Die im Chat erfasste Prüfung ist abgelaufen oder wurde ersetzt.");
    }
    return run("begin", { ticket, observation, confirmed: data.has("confirmed") }, "Geprüfter Entwurf zur Zustellung freigegeben.", () => {
      const draft = drafts.get(ticket);
      if (draft) draft.beganHere = true;
    });
  });
  byId("copy").addEventListener("click", async () => {
    const ticket = selectTicket();
    const draft = drafts.get(ticket);
    if (busy || !draft?.beganHere || draft.copied || draft.expired) return;
    busy = true;
    try {
      let writing;
      await store.inspect((state) => {
        const pipeline = state.pipelines.find(({ plan }) => plan.id === draft.pipelineId);
        const active = pipeline?.runs[draft.step];
        const step = pipeline?.plan.steps.find(entry => entry.id === draft.step);
        if (!step || active?.ticket !== ticket || active.status !== "SUBMITTING" ||
            !globalThis.YOLOPipeline.canCopy(state, pipeline, step, active) ||
            (active.observedAt != null && active.observedAt >= active.selectedAt && active.technical !== "IDLE")) {
          throw new Error("Der Entwurf ist nicht mehr zur Zustellung freigegeben.");
        }
        const age = Date.now() - active.selectedAt;
        if (!Number.isSafeInteger(active.selectedAt) || age < 0 || age > 15000) {
          draft.expired = true;
          throw new Error("Die Einstellungsprüfung ist abgelaufen. Kläre zuerst die Zustellung dieses Entwurfs.");
        }
        writing = navigator.clipboard.writeText(draft.text);
      });
      await writing;
      draft.copied = true;
      tell("Entwurf kopiert. Prüfe die Einstellungen vor dem Senden und dokumentiere die Zustellung danach.");
    } catch (error) {
      tell(error.message);
    } finally {
      busy = false;
      render();
    }
  });

  for (const name of ["result-output", "watch-output"]) {
    const fields = byId(name);
    fields.append(byId("output-fields").content.cloneNode(true));
    fields.addEventListener("click", event => {
      if (event.target.matches("[data-add-output-variable]")) {
        const row = byId("output-variable").content.cloneNode(true);
        const input = row.querySelector("input");
        fields.querySelector("[data-output-variables]").append(row);
        input.focus();
      }
      if (event.target.matches("[data-remove-output-variable]")) event.target.closest(".studio-output-variable").remove();
    });
  }

  function renderOutputTargets(fields, consumers) {
    const label = fields.querySelector("[data-output-targets]");
    const field = label.querySelector("select");
    const chosen = new Set([...field.selectedOptions].map(node => node.value));
    const choices = consumers.map(step => [step.id, step.title || step.prompt?.split("\n")[0]?.slice(0, 100) || agentFor(step.agent)?.name || step.id]);
    label.hidden = !choices.length;
    if (JSON.stringify(choices) === JSON.stringify([...field.options].map(node => [node.value, node.textContent]))) return;
    field.replaceChildren(...choices.map(([id, title]) => {
      const node = option(id, title);
      node.selected = chosen.has(id);
      return node;
    }));
  }

  function readOutput(data) {
    const parts = { text: data.get("outputText")?.trim(), reference: data.get("outputReference")?.trim(), route: data.get("outputRoute")?.trim() };
    const values = data.getAll("outputVariableValue");
    const entries = data.getAll("outputVariableName").map((name, index) => [name.trim(), values[index].trim()])
      .filter(pair => pair.some(Boolean));
    if (entries.some(([name, value]) => !/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(name) || !value) ||
      new Set(entries.map(([name]) => name)).size !== entries.length) {
      tell("Gib für jede Ergebnisvariable einen eigenen gültigen Namen und einen Wert ein.");
      return null;
    }
    const output = Object.fromEntries(Object.entries(parts).filter(([, value]) => value));
    if (entries.length) output.variables = Object.fromEntries(entries);
    const targets = data.getAll("outputTargets");
    if (targets.length && !Object.keys(output).length) {
      tell("Gib für die ausgewählten Folgeschritte ein Ergebnis ein.");
      return null;
    }
    if (targets.length) output.targets = targets;
    return Object.keys(output).length ? { output } : {};
  }
  submit("delivery", (data, outcome) => run("delivery", {
    ticket: selectTicket(), outcome, proof: data.get("proof").trim(), confirmed: data.has("confirmed")
  }, "Zustellung gespeichert."));
  submit("result", (data, outcome) => {
    const output = outcome === "SUCCESS" ? readOutput(data) : {};
    if (!output) return;
    const technical = outcome === "TECHNICAL_FAILURE";
    return run("result", {
      ticket: selectTicket(), outcome: technical ? "FAILURE" : outcome,
      proof: data.get("proof").trim(), confirmed: data.has("confirmed"),
      ...(technical && { failureKind: "TECHNICAL" }),
      ...(outcome === "FAILURE" && { failureKind: "DOMAIN" }),
      ...output
    }, "Beobachtung gespeichert.");
  });
  submit("event", data => {
    const event = data.get("event").trim();
    const scopes = view.steps.filter(row => row.missingEvents?.includes(event)).map(row => row.eventScope);
    return run("event", { event, ...(scopes.length && { scopes }), confirmed: data.has("confirmed") },
      "Ereignis festgehalten.", () => byId("event").reset());
  });
  byId("watch").elements.status.addEventListener("change", event => {
    byId("quiet").hidden = event.target.value !== "HUNG";
    byId("watch-output").hidden = event.target.value !== "ANSWERED" ||
      view.config.steps.find(step => step.id === stepId)?.completion !== "RESPONSE";
  });
  submit("watch", data => {
    const status = data.get("status");
    const output = status === "ANSWERED" && view.config.steps.find(step => step.id === stepId)?.completion === "RESPONSE" ? readOutput(data) : {};
    if (!output) return;
    const observedAt = Date.now();
    const seconds = Number(data.get("quietSeconds"));
    const verifiedQuiet = status === "HUNG" && data.has("safeToReload") && Number.isSafeInteger(seconds) && seconds >= 60;
    const observation = {
      status, observedAt, proof: data.get("proof").trim(),
      ...(verifiedQuiet && { quietSince: observedAt - seconds * 1000, hydrated: true, composerEmpty: true, generating: false })
    };
    return run("watch", { ticket: selectTicket(), observation, confirmed: data.has("confirmed"), ...output }, "Zustand dokumentiert.", ({ recovery }) => {
      byId("watch").reset();
      return recoveryLabels[recovery];
    });
  });
  submit("rollback", data => run("rollback", { revision: view.revision, confirmed: data.has("confirmed") }, "Planrevision wiederhergestellt.", () => byId("rollback").reset()));
  submit("handoff", data => {
    let checkpoint;
    try { checkpoint = parse(data.get("checkpoint")); } catch { return tell("Füge einen gültigen Checkpoint als JSON ein."); }
    const agent = agentFor(agentId(selected()?.agent));
    if (!agent) return tell("Wähle zuerst den zu übergebenden Schritt aus.");
    return run("handoff", {
      agent: agent.id, generation: latest().agents[agent.id].generation, step: stepId, checkpoint,
      url: data.get("url").trim(), confirmed: data.has("confirmed")
    }, "Ersatzchat gebunden.", () => byId("handoff").reset());
  });
  function showExport(value, kind) {
    exportKind = kind;
    backupText = JSON.stringify(value, null, 2);
    byId("backup-text").value = backupText;
    byId("backup-heading").textContent = kind === "template" ? "Ablaufvorlage" : "Technischen Arbeitsstand exportieren";
    byId("reuse-template").hidden = kind !== "template";
    byId("backup-dialog").showModal();
  }
  byId("backup").addEventListener("click", () => run("export", { confirmed: true }, "Technischen Arbeitsstand erstellt.", ({ backup }) => {
    showExport(backup, "backup");
  }));
  byId("template").addEventListener("click", () => {
    if (busy || !view) return;
    const { reference, ...plan } = view.config;
    const agents = plan.agents.map(({ chatId, ...agent }) => ({ ...agent, url: "" }));
    const steps = plan.steps.map(step => ({
      ...step,
      ...(step.reference && { reference: "" }),
      ...(step.prompt && { prompt: step.prompt.replace(/https:\/\/chatgpt\.com\/(?:c\/|g\/|space\/)[^\s<>"']+/g, "[neue Referenz]") })
    }));
    showExport({ ...plan, id: "", projectUrl: null, agents, steps }, "template");
  });
  byId("reuse-template").addEventListener("click", () => {
    byId("backup-dialog").close();
    openPlan("add");
    planForm.elements.plan.value = backupText;
    tell("Vergib eine neue Kennung und ergänze die bestätigten Chat- und Space-Verweise.", "plan-feedback");
  });
  byId("download").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([backupText], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `orchestrator-${pipelineId}-${exportKind}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  store.onChange(refresh);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, "orchestrator.browserRuntime")) return;
    browserRuntime = changes["orchestrator.browserRuntime"].newValue ?? { pipelines: {}, jobs: {} };
    render();
  });
  if (chrome.storage.session) {
    chrome.storage.session.onChanged.addListener(changes => {
      if (!Object.hasOwn(changes, pickerKey)) return;
      pickerChecks = changes[pickerKey].newValue ?? {};
      renderPicker();
    });
    chrome.storage.session.get(pickerKey).then(saved => {
      pickerChecks = saved[pickerKey] ?? {};
      renderPicker();
    }).catch(() => {});
  }
  void refresh();
})();
