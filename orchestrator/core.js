((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../config.js"), require("./pipeline.js"));
  else root.YOLOOrchestratorCore = factory(root.YOLOConfig, root.YOLOPipeline);
})(globalThis, (Config, Pipeline) => {
  "use strict";

  const projectPattern = /^https:\/\/chatgpt\.com\/g\/(g-p-[A-Za-z0-9_-]+)\/project$/;
  const projectIdWithOptionalName = /^(g-p-[0-9a-f]{32})(?:-[A-Za-z0-9_-]+)?$/;
  const pagePattern = /^https:\/\/chatgpt\.com\/space\/page_[A-Za-z0-9_-]+$/;
  const chatPattern = /^https:\/\/chatgpt\.com\/(?:g\/(g-p-[A-Za-z0-9_-]+)\/)?c\/([A-Za-z0-9_-]+)$/;
  const taskPattern = /^(R[0-9]{2})-[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

  const unfinished = new Set(["OPEN", "RUNNING", "BLOCKED"]);
  const finished = new Set(["DELIVERED", "ACCEPTED", "SUPERSEDED"]);

  function requireCondition(condition, message) {
    if (!condition) throw new Error(message);
  }

  function positive(value) {
    return Number.isSafeInteger(value) && value > 0;
  }

  function projectIdentity(segment) {
    return segment.match(projectIdWithOptionalName)?.[1] ?? segment;
  }

  function validateProjectLinks(project) {
    requireCondition(project && typeof project.project_url === "string" && projectPattern.test(project.project_url),
      "Ein gültiger ChatGPT-Projektlink ist erforderlich.");
    for (const url of [project.supervisor_page_url, project.master_page_url]) {
      requireCondition(typeof url === "string" && pagePattern.test(url), "Ein gültiger Space-Seitenlink ist erforderlich.");
    }
  }

  function validateRole(entry) {
    requireCondition(entry && typeof entry.role === "string" && /^R[0-9]{2}$/.test(entry.role),
      "Eine Rollen-ID im Format R01 ist erforderlich.");
    requireCondition(typeof entry.page_url === "string" && pagePattern.test(entry.page_url), "Ein gültiger Space-Seitenlink ist erforderlich.");
    requireCondition(positive(entry.generation), "Eine positive Generation ist erforderlich.");
    const scope = { R00: "INTEGRATE_ONLY", R07: "SUPERVISE" }[entry.role] ?? "PREPARE_ONLY";
    requireCondition(entry.scope === scope, "Der Freigabeumfang passt nicht zur Rolle.");
  }

  function chatIdentity(url, projectUrl) {
    const canonical = typeof url === "string" && Config.pageId(url);
    const chat = typeof url === "string" && url.match(chatPattern);
    const project = typeof projectUrl === "string" && projectUrl.match(projectPattern);
    requireCondition(chat && chat[2] !== "local-chatgpt" && canonical === url && Config.isDurablePageId(canonical),
      "Eine stabile ChatGPT-Gesprächsadresse ist erforderlich.");
    requireCondition((projectUrl == null || project) && (!chat[1] || (project && projectIdentity(chat[1]) === projectIdentity(project[1]))),
      "Das Gespräch gehört zu einem anderen Projekt.");
    return chat[2];
  }

  function sameChat(actual, bound, projectUrl) {
    try {
      return chatIdentity(actual, projectUrl) === chatIdentity(bound, projectUrl);
    } catch {
      return false;
    }
  }

  function validateNewChat(state, projectUrl, url) {
    const identity = chatIdentity(url, projectUrl);
    const existing = state.projects.some((project) => project.roles.some((role) => {
      const current = role.conversation_url && chatIdentity(role.conversation_url, project.project_url);
      return current === identity || role.retired.includes(identity);
    }));
    const inPipeline = state.pipelines?.some(pipeline => pipeline.plan.agents.some(agent => agent.chatId === identity) ||
      pipeline.retired.includes(identity));
    requireCondition(!existing && !inPipeline, "Dieses Gespräch ist bereits einer Rolle zugeordnet.");
  }

  function addProject(state, project) {
    validateProjectLinks(project);
    requireCondition(Array.isArray(project.roles) && project.roles.length > 0, "Mindestens eine Rolle ist erforderlich.");
    const identity = projectIdentity(project.project_url.match(projectPattern)[1]);
    requireCondition(!state.projects.some((entry) => projectIdentity(entry.project_url.match(projectPattern)[1]) === identity),
      "Das Projekt ist bereits eingerichtet. Der Arbeitsstand bleibt erhalten.");
    requireCondition(project.supervisor_page_url !== project.master_page_url, "Master und Supervisor brauchen getrennte Space-Seiten.");
    const assignedPages = new Set(state.projects.flatMap(entry => [
      entry.supervisor_page_url, entry.master_page_url, ...entry.roles.map(role => role.page_url)
    ]));
    requireCondition(![project.supervisor_page_url, project.master_page_url].some(url => assignedPages.has(url)),
      "Diese Space-Seite ist bereits einem anderen Projekt zugeordnet.");
    const added = {
      project_url: project.project_url,
      supervisor_page_url: project.supervisor_page_url,
      master_page_url: project.master_page_url,
      roles: []
    };
    if (typeof project.label === "string" && project.label.trim()) added.label = project.label.trim().slice(0, 80);
    state.projects.push(added);
    for (const config of project.roles) {
      validateRole(config);
      requireCondition(!assignedPages.has(config.page_url), "Diese Space-Seite ist bereits einem anderen Projekt zugeordnet.");
      requireCondition(!added.roles.some((entry) => entry.role === config.role), "Jede Rollen-ID darf im Projekt nur einmal vorkommen.");
      const sharedPage = { R00: added.master_page_url, R07: added.supervisor_page_url }[config.role];
      const reservedPage = [added.master_page_url, added.supervisor_page_url].includes(config.page_url);
      requireCondition(sharedPage ? config.page_url === sharedPage : !reservedPage,
        "Der Rollenbereich passt nicht zur zugeordneten Space-Seite.");
      requireCondition(!added.roles.some((entry) => entry.page_url === config.page_url),
        "Jede Rolle braucht einen eigenen Space-Schreibbereich.");
      const budget = config.budget ?? 3;
      requireCondition(positive(budget) && budget <= 3, "Das Rollenbudget muss zwischen 1 und 3 liegen.");
      const conversationUrl = config.conversation_url ?? null;
      if (conversationUrl !== null) validateNewChat(state, added.project_url, conversationUrl);
      added.roles.push({
        role: config.role, page_url: config.page_url, generation: config.generation, scope: config.scope,
        conversation_url: conversationUrl, status: "PAUSED", budget, used: 0, pending: null, attempts: [], retired: [], closed: [], checkpoint: null
      });
    }
  }

  function hasBudget(role) {
    return Config.limitStatus([], 0, role.used, role.budget).allowed;
  }

  function targetRole(state, action) {
    const project = state.projects.find((entry) => entry.project_url === action.projectUrl);
    requireCondition(project, "Unbekanntes Projekt.");
    const role = project.roles.find((entry) => entry.role === action.role);
    requireCondition(role, "Unbekannte Rolle.");
    requireCondition(role.generation === action.generation, "Die Rollengeneration ist veraltet.");
    return { project, role };
  }

  function validateTask(taskId, revision, role) {
    const match = typeof taskId === "string" && taskId.match(taskPattern);
    requireCondition(match && match[1] === role, "Die Aufgaben-ID gehört nicht zu dieser Rolle oder ist ungültig.");
    requireCondition(positive(revision), "Eine positive Auftragsrevision ist erforderlich.");
  }

  function draftFor(project, role, taskId, revision, text) {
    return {
      projectUrl: project.project_url, role: role.role, generation: role.generation, taskId, revision,
      text: [
        `Du bist ${role.role}, autorisierte Generation ${role.generation}, im Projekt ${project.project_url}.`,
        `Nutze deine Space-Seite ${role.page_url}, die R07-Auftragsseite ${project.supervisor_page_url} und den Masterplan ${project.master_page_url}.`,
        text
      ].join("\n")
    };
  }

  function buildResumeDraft(config, roleId, checkpoint, nextGeneration) {
    validateProjectLinks(config);
    const role = Array.isArray(config.roles) && config.roles.find((entry) => entry?.role === roleId);
    requireCondition(role, "Unbekannte Rolle.");
    validateRole(role);
    requireCondition(positive(nextGeneration) && nextGeneration === role.generation + 1,
      "Die neue Generation muss exakt auf die aktuelle folgen.");
    requireCondition(checkpoint && checkpoint.project_url === config.project_url && checkpoint.role === roleId &&
      checkpoint.generation === role.generation && checkpoint.page_url === role.page_url,
      "Der Checkpoint passt nicht zu Projekt, Rolle, Generation oder Space-Seite.");
    const taskId = checkpoint.task_id;
    const revision = checkpoint.revision;
    const checkpointState = checkpoint.state;
    const context = "Lies den letzten verifizierten Checkpoint in Space. Prüfe Rollen- und Generationszuordnung. Bei Widerspruch pausieren. Geltende Freigaben und verbleibende Budgets bleiben bestehen.";
    if (checkpointState === "IDLE") {
      requireCondition(taskId === null && revision === null, "Ein IDLE-Checkpoint enthält keinen Auftrag.");
      return draftFor(config, { ...role, generation: nextGeneration }, null, null,
        `${context} Dokumentiere IDLE, falls kein neuer autorisierter Auftrag vorliegt.`);
    }
    requireCondition(unfinished.has(checkpointState) || finished.has(checkpointState), "Unbekannter Checkpoint-Status.");
    validateTask(taskId, revision, roleId);
    const next = { ...role, generation: nextGeneration };
    if (finished.has(checkpointState)) {
      const guidance = checkpointState === "DELIVERED"
        ? `Prüfe für ${taskId} in Revision ${revision} ausschließlich die vorhandene Lieferung anhand ihrer Nachweise. Bei Unsicherheit pausieren.`
        : "Bereits abgenommene oder abgelöste Arbeit bleibt abgeschlossen.";
      return draftFor(config, next, null, null, `${context} ${guidance}`);
    }

    requireCondition(positive(revision + 1), "Die Auftragsrevision kann nicht weiter erhöht werden.");
    const bounds = role.scope === "INTEGRATE_ONLY"
      ? "Führe ausschließlich bereits autorisierte Tests aus. Erteile keine neuen Freigaben."
      : "Führe keine lokalen Befehle aus und erteile keine neuen Freigaben.";
    return draftFor(config, next, taskId, revision + 1,
      `${context} Setze ${taskId} in Revision ${revision + 1} erst nach der Bestätigung durch R07 und Prüfung der letzten Quittung fort. Kläre offene Blocker und überprüfe im Zweifel die letzte Aktion. Wiederhole keine bereits erfolgten Seiteneffekte. ${bounds}`);
  }

  function unresolvedCheckpoint(role) {
    const checkpoint = role.checkpoint;
    if (!checkpoint || !unfinished.has(checkpoint.state) || wasClosed(role, checkpoint.task_id, checkpoint.revision)) return null;
    const dispatched = role.attempts.some((entry) =>
      entry.taskId === checkpoint.task_id && entry.revision === checkpoint.revision && entry.outcome === "SENT");
    return dispatched ? null : checkpoint;
  }

  function outstandingTask(role) {
    const checkpoint = role.checkpoint;
    if (checkpoint && unfinished.has(checkpoint.state) && !wasClosed(role, checkpoint.task_id, checkpoint.revision)) return checkpoint;
    const sent = role.attempts.findLast(entry => entry.outcome === "SENT" && entry.taskId && (entry.generation ?? 1) === role.generation);
    return sent && !wasClosed(role, sent.taskId, sent.revision)
      ? { task_id: sent.taskId, revision: sent.revision }
      : null;
  }

  function wasClosed(role, taskId, revision) {
    return role.closed.some((entry) =>
      entry.taskId === taskId && (entry.state !== "SUPERSEDED" || entry.revision >= revision));
  }

  function rememberClosure(role, taskId, revision, state) {
    const known = role.closed.some((entry) => entry.taskId === taskId &&
      (entry.state === "ACCEPTED" || (entry.state === state && entry.revision >= revision)));
    if (!known) role.closed.push({ taskId, revision, state });
  }

  function rollover(state, project, role, action) {
    requireCondition(role.status === "PAUSED" && role.conversation_url,
      "Pausiere zuerst die Rolle mit ihrer bisherigen Gesprächszuordnung.");
    requireCondition(!role.pending, "Klär zuerst die letzte Zustellung.");
    const checkpoint = action.checkpoint;
    const draft = buildResumeDraft(project, role.role, checkpoint, role.generation + 1);
    const unresolved = outstandingTask(role);
    if (unresolved) {
      requireCondition(checkpoint.task_id === unresolved.task_id && checkpoint.revision === unresolved.revision,
        "Der Checkpoint muss den zuletzt übergebenen offenen Auftrag in seiner aktuellen Revision klären.");
    }
    requireCondition(!role.attempts.some((entry) => entry.taskId === checkpoint.task_id && entry.revision > checkpoint.revision),
      "Die Checkpoint-Revision ist veraltet.");
    requireCondition(!draft.taskId || !wasClosed(role, draft.taskId, checkpoint.revision),
      "Abgenommene, abgelöste oder zur Prüfung gelieferte Arbeit darf nicht erneut aufgenommen werden.");
    if (action.type === "rolloverDraft") return { state, draft };

    requireCondition(action.confirmed === true, "Bestätige die Zuordnung im selben Projekt und den verifizierten Space-Checkpoint.");
    validateNewChat(state, project.project_url, action.conversationUrl);
    role.retired.push(chatIdentity(role.conversation_url, project.project_url));
    if (finished.has(checkpoint.state)) rememberClosure(role, checkpoint.task_id, checkpoint.revision, checkpoint.state);
    role.checkpoint = {
      task_id: draft.taskId ?? checkpoint.task_id, revision: draft.revision ?? checkpoint.revision,
      state: draft.taskId ? "OPEN" : checkpoint.state
    };
    role.generation = draft.generation;
    role.conversation_url = action.conversationUrl;
    return { state, draft };
  }

  function pause(role) {
    if (role.status !== "STOPPED") role.status = "PAUSED";
  }

  function pauseWithNotice(state, role, notice) {
    pause(role);
    return { state, notice };
  }

  function prepare(state, project, role, action) {
    if (role.scope !== "SUPERVISE" && finished.has(action.spaceState) && action.confirmed === true && !role.pending &&
        sameChat(action.conversationUrl, role.conversation_url, project.project_url)) {
      validateTask(action.taskId, action.revision, role.role);
      const last = outstandingTask(role);
      requireCondition(last?.task_id !== action.taskId || last.revision === action.revision,
        "Die Quittung muss zur Revision des Checkpoints gehören.");
      rememberClosure(role, action.taskId, action.revision, action.spaceState);
      return pauseWithNotice(state, role, "Space-Quittung bestätigt. Kein neuer Entwurf.");
    }
    requireCondition(role.status === "READY", "Die Rolle muss vor der Vorbereitung fortgesetzt werden.");
    if (action.confirmed !== true) return pauseWithNotice(state, role, "Die Voraussetzungen sind ungeklärt.");
    requireCondition(!role.pending, "Die vorige Zustellung ist noch ungeklärt.");
    if (!sameChat(action.conversationUrl, role.conversation_url, project.project_url)) {
      return pauseWithNotice(state, role, "Das Gespräch stimmt nicht mit der bestätigten Zuordnung überein.");
    }
    if (!hasBudget(role)) return pauseWithNotice(state, role, "Das Rollenbudget ist ausgeschöpft.");
    if (role.scope === "SUPERVISE") {
      const { evidenceKey } = action;
      if (!evidenceKey) return pauseWithNotice(state, role, "Es liegt kein neuer bestätigter Befund vor.");
      requireCondition(typeof evidenceKey === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(evidenceKey),
        "Der Befund braucht eine kurze, eindeutige Referenz.");
      requireCondition(!role.attempts.some((entry) => entry.evidenceKey === evidenceKey && entry.outcome === "SENT"),
        "Für diese Befundreferenz wurde bereits ein Entwurf gesendet.");
      return reserve(state, project, role, null, null, evidenceKey,
        `Prüfe den neuen, bestätigten Befund ${evidenceKey} und offene Nachweise in Space. Gleiche die Quittungen mit den Akzeptanzkriterien ab. DELIVERED erfordert eine Nachweisprüfung vor der Abnahme. Erstelle je verfügbarer Rolle höchstens einen konkreten, nachweisbasierten Auftrag mit eindeutiger ID, Ziel, Lieferobjekt, Akzeptanzkriterien, Abhängigkeiten und geltenden Freigaben. Laufende Aufträge bleiben bestehen. Ohne neue sinnvolle Arbeit dokumentiere IDLE. Führe keine lokalen Befehle aus und erteile keine neuen Freigaben.`);
    }
    if (!action.taskId) return pauseWithNotice(state, role, "Es liegt kein bestätigter offener Auftrag vor.");
    validateTask(action.taskId, action.revision, role.role);
    const checkpoint = role.checkpoint;
    requireCondition(checkpoint?.task_id !== action.taskId || action.revision >= checkpoint.revision,
      "Die Auftragsrevision ist älter als der letzte Checkpoint.");
    requireCondition(!role.attempts.some((entry) => entry.taskId === action.taskId && entry.revision > action.revision),
      "Die Auftragsrevision ist veraltet.");
    if (action.spaceState !== "OPEN") {
      return pauseWithNotice(state, role, "Es liegt kein bestätigter offener Auftrag vor.");
    }
    const continuation = unresolvedCheckpoint(role);
    if (continuation) {
      requireCondition(action.taskId === continuation.task_id && action.revision === continuation.revision,
        "Der bestätigte Auftrag folgt nicht dem Checkpoint der neuen Generation.");
    }
    const outstanding = outstandingTask(role);
    requireCondition(!outstanding || outstanding.task_id === action.taskId,
      "Bestätige die Quittung des vorherigen Auftrags vor der nächsten Arbeit.");
    requireCondition(!wasClosed(role, action.taskId, action.revision), "Abgenommene, abgelöste oder gelieferte Aufgaben werden nicht erneut bearbeitet.");
    requireCondition(!role.attempts.some((entry) => entry.taskId === action.taskId &&
      entry.revision === action.revision && entry.outcome === "SENT"),
    "Für diese Aufgabe und Revision wurde bereits ein Entwurf gesendet.");
    requireCondition(continuation || !role.attempts.some((entry) => entry.taskId === action.taskId && entry.outcome === "SENT"),
      "Eine neue Revision eines zugestellten Auftrags braucht einen bestätigten Chatwechsel.");
    const bounds = role.scope === "INTEGRATE_ONLY"
      ? "Führe ausschließlich bereits autorisierte Tests aus und erhalte die vorhandenen Test-IDs, Nachweise und Freigabegrenzen. Erteile keine neuen Freigaben."
      : "Führe keine lokalen Befehle aus und erteile keine neuen Freigaben.";
    const handoff = continuation
      ? "Lies den letzten verifizierten Checkpoint und prüfe bei Unsicherheit die letzte Aktion, bevor du weiterarbeitest. Wiederhole keine bereits erfolgten Seiteneffekte. "
      : "";
    return reserve(state, project, role, action.taskId, action.revision, null,
      `${handoff}Prüfe Rolle, Generation und letzte Quittung in Space. Pausiere bei laufendem Claim oder mehreren offenen Aufträgen. Bearbeite genau den dort offenen Auftrag ${action.taskId} in Revision ${action.revision}. Dokumentiere Nachweise, Blocker und Checkpoint auf deiner Space-Seite. Bei Widerspruch pausieren. ${bounds}`);
  }

  function reserve(state, project, role, taskId, revision, evidenceKey, text) {
    role.used += 1;
    role.pending = { reservation: role.used, taskId, revision, evidenceKey, outcome: "PENDING" };
    return { state, draft: draftFor(project, role, taskId, revision, text) };
  }

  function record(role, action) {
    requireCondition(role.pending && role.pending.reservation === action.reservation,
      "Die zugehörige Zustellreservierung ist nicht mehr aktuell.");
    requireCondition(["SENT", "NOT_SENT", "UNKNOWN"].includes(action.outcome), "Ungültiger Zustellstatus.");
    if (action.outcome === "UNKNOWN") {
      role.pending.outcome = "UNKNOWN";
      pause(role);
      return;
    }
    role.attempts.push({ ...role.pending, generation: role.generation, outcome: action.outcome });
    role.pending = null;
    if (action.outcome === "NOT_SENT" || !hasBudget(role)) pause(role);
  }

  function apply(saved, action) {
    const state = saved == null ? { projects: [] } : structuredClone(saved);
    requireCondition(Array.isArray(state.projects), "Der lokale Arbeitsstand ist ungültig.");
    if (action.type !== "pipeline/validate") Pipeline.migrate(state, chatIdentity);
    if (action.type === "read") return { state };
    if (action.type.startsWith("pipeline/")) return Pipeline.apply(state, action, chatIdentity);
    if (action.type === "addProject") {
      addProject(state, action.config);
      return { state };
    }
    if (action.type === "pauseAll") {
      for (const project of state.projects) project.roles.forEach(pause);
      for (const pipeline of state.pipelines ?? []) {
        if (pipeline.status !== "STOPPED") pipeline.status = "PAUSED";
      }
      return { state };
    }
    const { project, role } = targetRole(state, action);

    switch (action.type) {
      case "bind":
        requireCondition(action.confirmed === true, "Bestätige die Projektzuordnung des Gesprächs.");
        requireCondition(role.status === "PAUSED" && !role.conversation_url, "Die Rolle hat bereits eine Zuordnung oder wurde gestoppt.");
        validateNewChat(state, project.project_url, action.conversationUrl);
        role.conversation_url = action.conversationUrl;
        break;
      case "pause":
        pause(role);
        break;
      case "stop":
        role.status = "STOPPED";
        break;
      case "resume":
        requireCondition(role.status !== "STOPPED", "Die Rolle wurde gestoppt.");
        requireCondition(action.confirmed === true && role.conversation_url, "Bestätige die Zuordnung und Voraussetzungen.");
        requireCondition(!role.pending, "Die vorige Zustellung ist noch ungeklärt.");
        requireCondition(hasBudget(role), "Das Rollenbudget ist ausgeschöpft.");
        role.status = "READY";
        break;
      case "rolloverDraft":
      case "rollover":
        return rollover(state, project, role, action);
      case "prepare":
        return prepare(state, project, role, action);
      case "record":
        record(role, action);
        break;
      default:
        throw new Error("Unbekannte Aktion.");
    }
    return { state };
  }

  return Object.freeze({ apply, buildResumeDraft, outstandingTask });
});
