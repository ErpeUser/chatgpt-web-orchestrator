"use strict";

(() => {
  const store = globalThis.YOLOOrchestratorStore;
  const { outstandingTask } = globalThis.YOLOOrchestratorCore;
  const preferences = globalThis.YOLOOrchestratorPreferences;
  const byId = (id) => document.getElementById(id);
  const scopeNames = {
    PREPARE_ONLY: "Vorbereitende Arbeit",
    INTEGRATE_ONLY: "Integration im freigegebenen Rahmen",
    SUPERVISE: "Supervisor"
  };
  const labels = { READY: "Bereit", PAUSED: "Pausiert", STOPPED: "Gestoppt" };
  const outcomes = {
    SENT: "Zustellung als gesendet dokumentiert.",
    NOT_SENT: "Zustellung als nicht gesendet dokumentiert.",
    UNKNOWN: "Zustellung ungeklärt. Prüfe den Chat und kläre anschließend das Ergebnis."
  };

  let state = null;
  let projectUrl = null;
  let roleId = null;
  let formIdentity = "";
  const drafts = new Map();
  let preview = null;
  let working = false;
  let refreshes = 0;

  const selectedProject = () => state?.projects.find((project) => project.project_url === projectUrl);
  const selectedRole = () => selectedProject()?.roles.find((role) => role.role === roleId);
  const projectName = (project) => project.label || project.project_url.split("/").at(-2);
  const draftKey = (project, role) => JSON.stringify([project, role]);

  function announce(message, surface = "role-feedback") {
    byId(surface).textContent = message;
  }

  function link(id, url) {
    const anchor = byId(id);
    const safe = typeof url === "string" && URL.canParse(url) && new URL(url).origin === "https://chatgpt.com";
    anchor.hidden = !safe;
    if (safe) {
      anchor.href = url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    } else {
      anchor.removeAttribute("href");
    }
  }

  function statusLabel(role) {
    if (role.status === "STOPPED") return labels.STOPPED;
    if (role.pending?.outcome === "UNKNOWN") return "Zustellung unklar";
    if (role.pending && role.status === "READY") return "Entwurf reserviert";
    if (role.used >= role.budget && !role.pending) return "Budget ausgeschöpft";
    if (!role.conversation_url) return "Chat fehlt";
    return labels[role.status];
  }

  function listItem(id, cssClass, current, onSelect) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = cssClass;
    button.dataset.id = id;
    if (current) button.setAttribute("aria-current", "true");
    button.addEventListener("click", onSelect);
    item.append(button);
    return { item, button };
  }

  function replaceList(id, entries) {
    const list = byId(id);
    const activeId = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    list.replaceChildren(...entries);
    if (activeId) Array.from(list.querySelectorAll("button")).find((button) => button.dataset.id === activeId)?.focus();
  }

  function selectProject(id) {
    if (working) return;
    projectUrl = id;
    roleId = null;
    announce("");
    render();
  }

  function selectRole(id) {
    if (working) return;
    roleId = id;
    announce("");
    render();
  }

  function renderLists(project) {
    replaceList("project-list", state.projects.map((entry) => {
      const row = listItem(entry.project_url, "project-entry", entry === project, () => selectProject(entry.project_url));
      row.button.textContent = projectName(entry);
      return row.item;
    }));
    replaceList("role-list", project?.roles.map((entry) => {
      const row = listItem(entry.role, "role-entry", entry.role === roleId, () => selectRole(entry.role));
      for (const [cssClass, value] of [
        ["role-id", entry.role],
        ["state-tag", statusLabel(entry)],
        ["role-stat", `Generation ${entry.generation}`],
        ["role-stat", `${entry.used} / ${entry.budget} Zyklen`]
      ]) {
        const cell = document.createElement("span");
        cell.className = cssClass;
        cell.textContent = value;
        if (cssClass === "state-tag") cell.dataset.status = entry.status;
        row.button.append(cell);
      }
      return row.item;
    }) ?? []);
  }

  function roleIn(snapshot, identity) {
    return snapshot?.projects.find((project) => project.project_url === identity.projectUrl)
      ?.roles.find((role) => role.role === identity.role && role.generation === identity.generation);
  }

  function canCopy(snapshot, entry) {
    if (!entry || !entry.reservation) return false;
    const role = roleIn(snapshot, entry);
    return role?.status === "READY" && role.pending?.outcome === "PENDING" && role.pending.reservation === entry.reservation;
  }

  function renderPending(role) {
    for (const [key, draft] of drafts) {
      if (!canCopy(state, draft)) drafts.delete(key);
    }
    const pending = role?.pending;
    const draft = drafts.get(draftKey(projectUrl, roleId));
    byId("pending-panel").hidden = !pending;
    byId("pending-info").textContent = pending?.taskId
      ? `${pending.taskId} · Revision ${pending.revision}`
      : pending?.evidenceKey ?? "";
    byId("pending-guidance").textContent = draft
      ? "Prüfe den Entwurf und sende ihn im gebundenen Chat. Dokumentiere danach das beobachtete Ergebnis."
      : "Prüfe im gebundenen Chat, ob diese Zustellung erfolgt ist. Dokumentiere danach das beobachtete Ergebnis.";
    if (pending && role.status !== "READY") {
      byId("pending-guidance").textContent += " Verwirf bereits kopierte oder eingefügte Entwürfe, sofern sie noch ungesendet sind.";
    }
    byId("draft-panel").hidden = !draft || refreshes > 0;
    byId("draft-text").textContent = draft && refreshes === 0 ? draft.text : "";
    byId("copy-draft").disabled = working || refreshes > 0 || Boolean(draft?.copied);
    for (const control of byId("pending-panel").querySelectorAll("[data-outcome]")) {
      control.disabled = working || control.dataset.outcome === pending?.outcome;
    }
  }

  function clearPreview() {
    preview = null;
    byId("rollover-text").textContent = "";
    byId("replace-form").hidden = true;
    byId("replace-form").reset();
  }

  function resetRoleForms() {
    for (const id of ["bind-form", "resume-form", "prepare-form", "rollover-form", "receipt-form", "legacy-preflight"]) byId(id).reset();
    byId("rollover-panel").open = false;
    clearPreview();
  }

  function renderSpaceConfirmation(isSupervisor) {
    const { spaceState, spaceConfirmed } = byId("prepare-form").elements;
    const required = !isSupervisor && spaceState.value === "OPEN";
    byId("space-confirmation").hidden = !required;
    spaceConfirmed.required = required;
    spaceConfirmed.disabled = !required;
    if (!required) spaceConfirmed.checked = false;
  }

  function renderRole(role) {
    const identity = role && JSON.stringify([projectUrl, roleId, role.generation, role.conversation_url, role.status]);
    if (formIdentity !== identity) {
      resetRoleForms();
      formIdentity = identity;
    }
    byId("role-detail").hidden = !role;
    renderPending(role);
    if (!role) return;

    const available = role.used < role.budget && !role.pending;
    const paused = role.status === "PAUSED";
    const bound = Boolean(role.conversation_url);
    const isSupervisor = role.scope === "SUPERVISE";
    const outstanding = isSupervisor ? null : outstandingTask(role);
    byId("receipt-form").hidden = !outstanding || Boolean(role.pending);
    byId("receipt-tuple").textContent = outstanding
      ? `${outstanding.task_id} · Generation ${role.generation} · Revision ${outstanding.revision}`
      : "";
    byId("role-title").textContent = role.role;
    byId("role-meta").textContent = [scopeNames[role.scope], statusLabel(role), `Generation ${role.generation}`].filter(Boolean).join(" · ");
    const checkpoint = role.checkpoint;
    const hasOpenCheckpoint = checkpoint?.state === "OPEN" && Boolean(checkpoint.task_id);
    byId("checkpoint-state").hidden = !hasOpenCheckpoint;
    byId("checkpoint-state").textContent = hasOpenCheckpoint
      ? `Übergebener Auftrag ${checkpoint.task_id} · Revision ${checkpoint.revision}`
      : "";
    link("open-page", role.page_url);
    link("open-chat", role.conversation_url);
    byId("pause-role").disabled = working || role.status !== "READY";
    byId("stop-role").disabled = working || role.status === "STOPPED";
    byId("bind-form").hidden = !paused || bound;
    byId("resume-form").hidden = !paused || !available || !bound;
    byId("prepare-form").hidden = role.status !== "READY" || !available ||
      Boolean(outstanding && role.attempts.some(entry => entry.outcome === "SENT" && entry.taskId === outstanding.task_id && entry.revision === outstanding.revision));
    byId("prepare-heading").textContent = isSupervisor ? "Supervisor-Zyklus vorbereiten" : "Auftrag vorbereiten";
    byId("task-fields").hidden = isSupervisor;
    byId("evidence-field").hidden = !isSupervisor;
    renderSpaceConfirmation(isSupervisor);
    byId("rollover-panel").hidden = !paused || !bound || Boolean(role.pending);
    if (byId("rollover-panel").hidden && preview) clearPreview();
  }

  function render() {
    byId("open-import").disabled = working || !state;
    byId("pause-all").disabled = working || !state?.projects.length;
    if (!state) {
      byId("workspace").hidden = true;
      byId("empty").hidden = true;
      return;
    }
    if (!selectedProject()) {
      projectUrl = state.projects[0]?.project_url;
      roleId = null;
    }
    const project = selectedProject();
    if (!selectedRole()) roleId = project?.roles[0]?.role;
    byId("no-projects").hidden = Boolean(project);
    byId("empty").hidden = Boolean(project);
    byId("workspace").hidden = !project;
    renderLists(project);
    if (project) {
      byId("project-title").textContent = projectName(project);
      link("open-project", project.project_url);
      link("open-supervisor", project.supervisor_page_url);
      link("open-master", project.master_page_url);
    }
    renderRole(selectedRole());
  }

  function roleAction(type, extra = {}) {
    const role = selectedRole();
    return { type, projectUrl, role: role.role, generation: role.generation, ...extra };
  }

  async function run(action, success, { surface, onResult, focus } = {}) {
    if (working) return;
    const activePanel = document.activeElement?.closest("form, #pending-panel");
    working = true;
    render();
    let result;
    try {
      result = await store.run(action);
      state = result.state;
      onResult?.(result);
      announce(result.notice || success, surface);
    } catch (error) {
      announce(error.message, surface);
    } finally {
      working = false;
      render();
    }
    if (result && focus) {
      const target = byId(focus);
      if (!target.closest("[hidden]")) {
        target.focus();
        return result;
      }
    }
    if (result && action.role === selectedRole()?.role && activePanel?.closest("[hidden]")) byId("role-title").focus();
    return result;
  }

  function submit(id, handler) {
    byId(id).addEventListener("submit", (event) => {
      event.preventDefault();
      if (!working) handler(new FormData(event.currentTarget));
    });
  }

  function readJson(value, surface) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // The form shows the same message for malformed JSON and other JSON values.
    }
    announce("Füge ein gültiges JSON-Objekt ein.", surface);
    return null;
  }

  byId("open-import").addEventListener("click", () => {
    announce("", "import-feedback");
    byId("import-dialog").showModal();
  });
  byId("close-import").addEventListener("click", () => byId("import-dialog").close());
  byId("config-file").addEventListener("change", async (event) => {
    const field = event.currentTarget;
    const file = field.files[0];
    if (!file) return;
    try {
      const value = await file.text();
      if (field.files[0] === file) byId("import-form").elements.configuration.value = value;
    } catch {
      announce("Die Datei konnte nicht gelesen werden.", "import-feedback");
    }
  });

  submit("import-form", async (data) => {
    const config = readJson(data.get("configuration"), "import-feedback");
    if (!config) return;
    await run({ type: "addProject", config }, "", {
      surface: "import-feedback",
      onResult() {
        projectUrl = config.project_url;
        roleId = null;
        byId("import-form").reset();
        byId("import-dialog").close();
        announce("Projekt hinzugefügt.", "feedback");
      }
    });
  });

  byId("pause-all").addEventListener("click", () => run({ type: "pauseAll" },
    "Alle Rollen pausiert. Verwirf bereits kopierte oder eingefügte Entwürfe, sofern sie noch ungesendet sind.",
    { surface: "feedback" }));
  byId("pause-role").addEventListener("click", () => run(roleAction("pause"), "Rolle pausiert."));
  byId("stop-role").addEventListener("click", () => {
    if (window.confirm("Diese Rollenbindung dauerhaft stoppen? Eine offene Zustellung kann weiterhin dokumentiert werden.")) {
      run(roleAction("stop"), "Rolle gestoppt.");
    }
  });

  submit("bind-form", (data) => run(roleAction("bind", {
    conversationUrl: data.get("conversationUrl").trim(), confirmed: data.has("confirmed")
  }), "Chat zugeordnet. Prüfe die Voraussetzungen für die Aktivierung."));
  submit("receipt-form", (data) => {
    const role = selectedRole();
    const outstanding = role && outstandingTask(role);
    if (!outstanding) return;
    return run(roleAction("prepare", {
      spaceState: data.get("spaceState"), conversationUrl: role.conversation_url, confirmed: data.has("confirmed"),
      taskId: outstanding.task_id, revision: outstanding.revision
    }), "Space-Quittung bestätigt.");
  });
  submit("resume-form", (data) => run(roleAction("resume", {
    confirmed: data.has("confirmed")
  }), "Rolle aktiviert."));
  byId("prepare-form").elements.spaceState.addEventListener("change", () => {
    renderSpaceConfirmation(selectedRole()?.scope === "SUPERVISE");
  });
  submit("prepare-form", (data) => {
    const supervisor = selectedRole()?.scope === "SUPERVISE";
    const spaceConfirmed = supervisor || data.get("spaceState") !== "OPEN" || data.has("spaceConfirmed");
    const action = roleAction("prepare", {
      conversationUrl: data.get("conversationUrl").trim(),
      confirmed: data.has("confirmed") && spaceConfirmed,
      taskId: data.get("taskId").trim() || null,
      revision: data.get("revision") ? Number(data.get("revision")) : null,
      spaceState: data.get("spaceState") || null,
      evidenceKey: data.get("evidenceKey").trim() || null
    });
    run(action, "Entwurf reserviert.", {
      focus: "pending-heading",
      onResult(result) {
        if (!result.draft) return;
        const reservation = roleIn(result.state, action)?.pending?.reservation;
        drafts.set(draftKey(action.projectUrl, action.role), { ...result.draft, reservation, reservedAt: Date.now() });
        byId("prepare-form").reset();
        byId("legacy-preflight").reset();
      }
    });
  });

  byId("pending-panel").addEventListener("click", (event) => {
    const outcome = event.target.dataset.outcome;
    const reservation = selectedRole()?.pending?.reservation;
    if (outcome && reservation) run(roleAction("record", { outcome, reservation }), outcomes[outcome]);
  });

  submit("legacy-preflight", async (data) => {
    const entry = drafts.get(draftKey(projectUrl, roleId));
    if (working || refreshes || !entry || entry.copying || entry.copied || !data.has("confirmed")) return;
    const bindingKey = JSON.stringify([projectUrl, roleId, entry.generation, entry.reservation]);
    const observation = {
      bindingKey, status: "READY", observedAt: Date.now(), model: data.get("model"), effort: data.get("effort"), chatType: data.get("chatType"),
      ...(data.get("temporaryPersonalization") && { temporaryPersonalization: data.get("temporaryPersonalization") }),
      preferredUnavailable: data.has("fallback")
    };
    try {
      let writing;
      entry.copying = true;
      await store.inspect((snapshot) => {
        if (!canCopy(snapshot, entry)) throw new Error("Der Entwurf ist nicht mehr zur Zustellung freigegeben.");
        const check = preferences.checkDelivery({
          expected: preferences.resolve({ global: snapshot.preferences, locked: snapshot.lockedPreferences }),
          bindingKey, observation, armedAt: entry.reservedAt, now: Date.now()
        });
        if (!check.ok) throw new Error("Modell- und Thinking-Prüfung: " + check.reason);
        if (entry.copied) throw new Error("Der Entwurf wurde bereits kopiert.");
        writing = navigator.clipboard.writeText(entry.text);
      });
      await writing;
      entry.copied = true;
      announce("Entwurf kopiert. Prüfe Modell und Thinking unmittelbar vor dem Send und dokumentiere die Zustellung.");
    } catch (error) {
      announce(error.message);
    } finally { entry.copying = false; }
    renderPending(selectedRole());
  });

  byId("rollover-form").addEventListener("input", clearPreview);
  submit("rollover-form", (data) => {
    const checkpoint = readJson(data.get("checkpoint"), "role-feedback");
    if (!checkpoint) return;
    const action = roleAction("rolloverDraft", { checkpoint });
    run(action, "Fortsetzungsentwurf geprüft. Prüfe den neuen Projektchat vor der Bindung.", {
      focus: "rollover-text",
      onResult(result) {
        preview = action;
        byId("rollover-text").textContent = result.draft.text;
        byId("replace-form").hidden = false;
      }
    });
  });

  submit("replace-form", (data) => {
    if (!preview) return;
    run({ ...preview, type: "rollover", conversationUrl: data.get("conversationUrl").trim(),
      confirmed: data.has("confirmed") }, "Neuen Projektchat gebunden. Die Rolle bleibt pausiert.");
  });

  async function refresh() {
    refreshes += 1;
    renderPending(selectedRole());
    try {
      await store.inspect((snapshot) => { state = snapshot; });
    } catch (error) {
      drafts.clear();
      state = null;
      announce(error.message, "feedback");
    } finally {
      refreshes -= 1;
      render();
    }
  }

  store.onChange(refresh);

  void refresh();
})();
