((root, factory) => {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./preferences.js"), require("../lifecycle.js"));
  } else {
    root.YOLOPipeline = factory(root.YOLOOrchestratorPreferences, root.YOLOLifecycle);
  }
})(globalThis, (Preferences, Lifecycle) => {
  "use strict";

  const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
  const active = new Set(["RESERVED", "SUBMITTING", "UNKNOWN", "WORKING", "APPROVAL", "BLOCKED"]);
  const terminal = new Set(["SUCCESS", "FAILURE"]);
  const bootstrapStates = new Set(["RESERVED", "SUBMITTING", "UNKNOWN", "SENT"]);
  const pendingBootstrap = agent => bootstrapStates.has(agent?.bootstrap?.status);
  const observations = new Set(["THINKING", "GENERATING", "HUNG", "DISCONNECTED", "LOGIN", "LIMIT", "UNSUPPORTED", "DRAFT", "IDLE",
    "INTERRUPTED", "ANSWERED", "EMPTY", "TRUNCATED", "CONTEXT", "UNUSABLE"]);
  const repeatMessages = {
    UNSUCCESSFUL: "Gruppendurchlauf ohne bestätigten Erfolg beendet.",
    CONDITION: "Ergebnisbedingung beendet die Wiederholung.",
    BUDGET: "Das genehmigte Budget erlaubt keinen weiteren Durchlauf."
  };
  const empty = { status: "WAITING", attempts: 0 };
  const lookup = (array, id) => array.find(item => item.id === id);
  const value = (map, id) => Object.hasOwn(map, id) ? map[id] : undefined;
  const current = (pipeline, id) => value(pipeline.runs, id) ?? empty;
  const put = (map, key, entry) => Object.defineProperty(map, key, { value: entry, enumerable: true, configurable: true, writable: true });
  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  }

  function need(condition, message) {
    if (!condition) throw new Error(message);
  }

  function positive(n) {
    return Number.isSafeInteger(n) && n > 0;
  }

  function id(value) {
    need(typeof value === "string" && identifier.test(value), "Ungültige Kennung.");
    return value;
  }

  function list(value = []) {
    need(Array.isArray(value), "Eine Liste ist erforderlich.");
    return value;
  }

  function info(value, size) {
    need(typeof value === "string" && value.trim() && value.length <= size, "Ein gültiger Text oder Nachweis ist erforderlich.");
    return value.trim();
  }

  function unique(items) {
    need(new Set(items).size === items.length, "Eine Kennung ist doppelt.");
    return items;
  }

  function preferenceLayer(raw = {}) {
    need(raw && typeof raw === "object" && !Array.isArray(raw), "Ungültige Modellvorgabe.");
    const model = raw.model == null ? undefined : info(raw.model, 120);
    const effort = raw.effort == null ? undefined : info(raw.effort, 120);
    need(![model, effort].some(text => text && /[\u0000-\u001f\u007f]/.test(text)), "Ungültige Modellvorgabe.");
    const fallback = raw.fallback == null ? undefined : preferenceLayer({
      model: raw.fallback.model, effort: raw.fallback.effort
    });
    need(raw.fallback == null || typeof raw.fallback === "object", "Ungültiger Modell-Fallback.");
    return { ...(model && { model }), ...(effort && { effort }), ...(fallback && { fallback }) };
  }

  function executionMode(raw) {
    need(["AUTO", "MANUAL"].includes(raw), "Der Ausführungsmodus muss AUTO oder MANUAL sein.");
    return raw;
  }

  function executionFor(plan, step) {
    return step.execution ?? lookup(plan.agents, step.agent).execution ??
      ancestry(plan, step.group).map(group => value(plan.groupExecution ?? {}, group)).find(Boolean) ?? plan.execution ?? "AUTO";
  }

  function repeatCount(raw = 1) {
    need(positive(raw) && raw <= 32, "Ein Arbeitszyklus braucht eine Wiederholungsgrenze zwischen 1 und 32.");
    return raw;
  }

  function promptSource(entry) {
    need(entry && typeof entry === "object", "Ungültige Prompt-Quelle.");
    if (entry.type === "TEXT") return { type: entry.type, text: info(entry.text, 12000) };
    if (entry.type === "REFERENCE") return { type: entry.type, reference: info(entry.reference, 512) };
    if (entry.type === "RESULT") return { type: entry.type, step: id(entry.step) };
    if (entry.type === "TEMPLATE") return {
      type: entry.type, template: id(entry.template),
      ...(entry.pipeline != null && { pipeline: id(entry.pipeline) })
    };
    throw new Error("Unbekannte Prompt-Quelle.");
  }

  function variables(raw = {}, limit = 1000) {
    need(raw && typeof raw === "object" && !Array.isArray(raw), "Ungültige Prompt-Variablen.");
    return Object.fromEntries(Object.entries(raw).map(([key, item]) => {
      need(/^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(key), "Ungültige Prompt-Variable.");
      return [key, typeof item === "boolean" || Number.isFinite(item) ? item : info(item, limit)];
    }));
  }

  function ancestry(plan, group) {
    const groups = [];
    for (let cursor = group; cursor; cursor = value(plan.groupParents ?? {}, cursor)) {
      need(!groups.includes(cursor), "Zyklus in den verschachtelten Gruppen.");
      groups.push(cursor);
    }
    return groups;
  }

  function normalize(config, chatId) {
    need(config && typeof config === "object", "Ein Ablaufplan ist erforderlich.");
    const projectUrl = config.projectUrl ?? null;
    if (projectUrl) chatId("https://chatgpt.com/c/workflow-validation", projectUrl);
    const concurrency = config.concurrency ?? 1;
    need(positive(concurrency), "Die Parallelität braucht eine positive Ganzzahl.");
    const agents = list(config.agents).map(entry => {
      need(positive(entry.budget), "Ein positives, genehmigtes Agentenbudget ist erforderlich.");
      return {
        id: id(entry.id), name: info(entry.name ?? entry.id, 100), url: entry.url,
        chatId: chatId(entry.url, projectUrl), budget: entry.budget,
        ...(entry.execution != null && { execution: executionMode(entry.execution) }),
        permissions: unique(list(entry.permissions).map(id)), preferences: preferenceLayer(entry.preferences)
      };
    });
    unique(agents.map(agent => agent.id));
    unique(agents.map(agent => agent.chatId));
    const templates = Object.fromEntries(Object.entries(config.templates ?? {}).map(([key, text]) => [id(key), info(text, 12000)]));
    const groupParents = Object.fromEntries(Object.entries(config.groupParents ?? {}).map(([group, parent]) => [id(group), id(parent)]));
    const steps = list(config.steps).map(entry => {
      need(lookup(agents, entry.agent), "Ungültige Chat-Zuordnung für einen Schritt.");
      const source = entry.source ?? "MANUAL";
      const completion = entry.completion ?? "RESULT";
      const maxAttempts = entry.maxAttempts ?? 1;
      need(["MANUAL", "AI"].includes(source) && ["RESULT", "APPROVAL", "RESPONSE"].includes(completion) && positive(maxAttempts),
        "Ungültiger Ausführungsmodus, Abschluss oder Versuchszähler.");
      const promptSources = list(entry.promptSources).map(promptSource);
      const join = entry.join ?? "ALL";
      const priority = entry.priority ?? 0;
      need(["ALL", "ANY"].includes(join) && Number.isSafeInteger(priority), "Ungültige Zusammenführung oder Priorität.");
      need(entry.prompt != null || entry.reference != null || promptSources.length, "Prompt oder Auftragsreferenz fehlt.");
      return {
        id: id(entry.id), agent: entry.agent, group: id(entry.group ?? "default"),
        source, completion, maxAttempts,
        ...(entry.execution != null && { execution: executionMode(entry.execution) }),
        ...(entry.join != null && { join }),
        ...(entry.priority != null && { priority }),
        ...(entry.repeat != null && { repeat: repeatCount(entry.repeat) }),
        ...(entry.repeatWhile != null && { repeatWhile: info(entry.repeatWhile, 120) }),
        ...(entry.title != null && { title: info(entry.title, 160) }),
        ...(entry.prompt != null && { prompt: info(entry.prompt, 12000) }),
        ...(entry.reference != null && { reference: info(entry.reference, 512) }),
        ...(promptSources.length && { promptSources }),
        ...(entry.variables != null && { variables: variables(entry.variables) }),
        permissions: unique(list(entry.permissions).map(id)),
        needs: list(entry.needs).map(edge => {
          const on = edge.on ?? "SUCCESS";
          need(["SUCCESS", "FAILURE", "DONE", "RESULT"].includes(on), "Ungültige Abhängigkeitsbedingung.");
          return { step: id(edge.step), on, ...(on === "RESULT" && { equals: info(edge.equals, 120) }) };
        }),
        events: unique(list(entry.events).map(id)), resources: unique(list(entry.resources).map(id)),
        preferences: preferenceLayer(entry.preferences)
      };
    });
    unique(steps.map(step => step.id));
    const descendants = new Map(steps.map(step => [step.id, ancestry({ groupParents }, step.group)]));
    const groupExists = group => [...descendants.values()].some(groups => groups.includes(group));
    need(Object.keys(groupParents).every(groupExists), "Verschachtelung einer unbekannten Gruppe.");
    const groupValues = (entries, normalizeValue) => Object.fromEntries(Object.entries(entries ?? {}).map(([group, raw]) => {
      need(groupExists(group), "Unbekannte Gruppe.");
      return [id(group), normalizeValue(raw, group)];
    }));
    const groupRepeats = groupValues(config.groupRepeats, repeatCount);
    const groupPreferences = groupValues(config.groupPreferences, preferenceLayer);
    const groupExecution = groupValues(config.groupExecution, executionMode);
    const groupRepeatWhile = groupValues(config.groupRepeatWhile, (rule, group) => {
      need(positive(value(groupRepeats, group)) && descendants.get(rule?.step)?.includes(group), "Ungültige Gruppen-Wiederholungsbedingung.");
      return { step: id(rule.step), equals: info(rule.equals, 120) };
    });
    const visited = new Map();
    const stepsById = new Map(steps.map(step => [step.id, step]));
    function validateStep(step) {
      const status = visited.get(step.id);
      need(status !== "visiting", "Zyklus in den Schritt-Abhängigkeiten.");
      if (status === "done") return;
      visited.set(step.id, "visiting");
      need(step.permissions.every(permission => lookup(agents, step.agent).permissions.includes(permission)),
        "Ein Schritt überschreitet die Berechtigungen seiner Chatbindung.");
      unique(step.needs.map(edge => edge.step));
      const inputs = (step.promptSources ?? []).filter(source => source.type === "RESULT").map(source => source.step);
      for (const source of step.promptSources ?? []) {
        need(source.type !== "TEMPLATE" || (source.pipeline && source.pipeline !== config.id) || Object.hasOwn(templates, source.template),
          "Unbekannte Prompt-Vorlage.");
      }
      for (const input of new Set([...step.needs.map(edge => edge.step), ...inputs])) {
        const previous = stepsById.get(input);
        need(previous, "Unbekannte Abhängigkeit oder Prompt-Quelle.");
        validateStep(previous);
        for (const group of descendants.get(input)) {
          if (value(groupRepeats, group) > 1 && !descendants.get(step.id).includes(group)) {
            steps.filter(member => descendants.get(member.id).includes(group)).forEach(validateStep);
          }
        }
      }
      visited.set(step.id, "done");
    }
    steps.forEach(validateStep);
    const groupLimits = groupValues(config.groupLimits, limit => {
      need(positive(limit), "Ungültige Gruppenparallelität.");
      return limit;
    });
    return {
      id: id(config.id), name: info(config.name ?? config.id, 100), projectUrl, concurrency, groupLimits, agents, steps,
      templates, groupParents, groupRepeats, groupPreferences, groupRepeatWhile, groupExecution,
      ...(config.execution != null && { execution: executionMode(config.execution) }),
      ...(config.variables != null && { variables: variables(config.variables) }),
      preferences: preferenceLayer(config.preferences), lockedPreferences: preferenceLayer(config.lockedPreferences),
      ...(config.reference != null && { reference: info(config.reference, 512) })
    };
  }

  function liveRuns(pipeline) {
    return pipeline.plan.steps.filter(step => active.has(current(pipeline, step.id).status));
  }

  function routeAvailable(state, plans, except) {
    const occupied = new Set(state.projects.flatMap(project => project.roles.flatMap(role => [
      ...(role.conversation_url ? [role.conversation_url.split("/").at(-1)] : []), ...role.retired
    ])));
    for (const pipeline of state.pipelines ?? []) {
      if (pipeline === except) continue;
      for (const agent of pipeline.plan.agents) occupied.add(agent.chatId);
      for (const chat of pipeline.retired) occupied.add(chat);
    }
    need(plans.agents.every(agent => !occupied.has(agent.chatId) && !except?.retired.includes(agent.chatId)),
      "Dieser Chat ist bereits gebunden oder wurde abgelöst.");
  }

  function expected(state, pipeline, step) {
    return Preferences.resolve({
      global: state.preferences, project: pipeline.plan.preferences, agent: lookup(pipeline.plan.agents, step.agent).preferences,
      groups: ancestry(pipeline.plan, step.group).reverse().map(group => value(pipeline.plan.groupPreferences ?? {}, group)),
      task: step.preferences, locked: { ...pipeline.plan.lockedPreferences, ...state.lockedPreferences }
    });
  }

  const iteration = (pipeline, step) => value(pipeline.iterations ?? {}, step.id) ?? 1;
  const cycle = (pipeline, group) => value(pipeline.cycles ?? {}, group) ?? 1;
  const repeatLimit = (pipeline, group) => value(pipeline.plan.groupRepeats ?? {}, group) ?? 1;
  const groupPaused = (pipeline, step) => ancestry(pipeline.plan, step.group).some(group => value(pipeline.groups, group));
  const pendingFor = (pipeline, step) => !pipeline.pending?.issue && pipeline.pending?.blocked.includes(step.id) &&
    !(current(pipeline, step.id).checkpoint && pipeline.pending.active.includes(step.id));
  const handoffPendingFor = (pipeline, step) => {
    const agent = value(pipeline.agents, step.agent);
    return pendingBootstrap(agent) && agent.bootstrap.step === step.id;
  };
  const maySend = (pipeline, step) => pipeline.status === "READY" && !groupPaused(pipeline, step) &&
    value(pipeline.agents, step.agent).status === "READY" && !pendingBootstrap(value(pipeline.agents, step.agent)) && !pendingFor(pipeline, step);

  function scope(pipeline, step) {
    const groups = ancestry(pipeline.plan, step.group);
    return {
      key: JSON.stringify([pipeline.plan.id, step.id, groups.map(group => [group, cycle(pipeline, group)]), iteration(pipeline, step)]),
      scoped: (step.repeat ?? 1) > 1 || iteration(pipeline, step) > 1 ||
        groups.some(group => repeatLimit(pipeline, group) > 1 || cycle(pipeline, group) > 1)
    };
  }

  function outputData(raw) {
    if (raw == null) return undefined;
    need(raw && typeof raw === "object" && !Array.isArray(raw), "Ungültiges strukturiertes Ergebnis.");
    const data = {
      ...(raw.route != null && { route: info(raw.route, 120) }),
      ...(raw.reference != null && { reference: info(raw.reference, 512) }),
      ...(raw.text != null && { text: info(raw.text, 12000) }),
      ...(raw.variables != null && { variables: variables(raw.variables, 512) }),
      ...(raw.targets != null && { targets: unique(list(raw.targets).map(id)) })
    };
    need(JSON.stringify(data.variables ?? {}).length <= 2400, "Zu viele Daten in den Ergebnisvariablen.");
    need(Object.keys(data).some(key => key !== "targets"), "Das bestätigte Ergebnis ist leer.");
    return data;
  }

  function outputFor(pipeline, step, raw) {
    const output = outputData(raw);
    need(!output?.targets || output.targets.every(target => lookup(pipeline.plan.steps, target)?.promptSources
      ?.some(source => source.type === "RESULT" && source.step === step.id)), "Ein Ergebnis ist einem falschen Ziel zugeordnet.");
    return output;
  }

  function templateFor(state, plan, source) {
    const origin = source.pipeline && source.pipeline !== plan.id ? state.pipelines.find(({ plan }) => plan.id === source.pipeline) : null;
    const templates = origin?.plan.templates ?? (source.pipeline && source.pipeline !== plan.id ? {} : plan.templates);
    const text = value(templates ?? {}, source.template);
    const revision = origin && (value(origin.templateRevisions ?? {}, source.template) ?? 1);
    return { text, version: origin && ["TEMPLATE", origin.plan.id, revision, source.template] };
  }

  function promptInputs(state, pipeline, step) {
    const parts = step.prompt ? [{ text: step.prompt, expand: true }] : [];
    const versions = [];
    const values = { ...pipeline.plan.variables, ...step.variables };
    let hasVariableSource = pipeline.plan.variables != null || step.variables != null;
    for (const source of step.promptSources ?? []) {
      if (source.type === "TEXT") parts.push({ text: source.text, expand: true });
      if (source.type === "REFERENCE") parts.push({ text: "Lies die bestätigte Anweisung: " + source.reference });
      if (source.type === "TEMPLATE") {
        const { text, version } = templateFor(state, pipeline.plan, source);
        if (!text) return { reason: "Verknüpfte Prompt-Vorlage fehlt." };
        parts.push({ text, expand: true });
        if (version) versions.push(version);
      }
      if (source.type === "RESULT") {
        hasVariableSource = true;
        const producer = current(pipeline, source.step);
        if (producer.status !== "SUCCESS") return { reason: "Wartet auf eine bestätigte Prompt-Quelle." };
        const output = producer.output;
        if (output?.targets && !output.targets.includes(step.id)) return { reason: "Ergebnis ist für einen anderen Schritt bestätigt." };
        if (output?.reference) parts.push({ text: "Verwende das bestätigte Ergebnis an dieser Referenz: " + output.reference });
        else if (output?.text) parts.push({ text: output.text });
        else if (!Object.keys(output?.variables ?? {}).length) return { reason: "Der bestätigten Prompt-Quelle fehlt ein verwendbares Ergebnis." };
        for (const [key, item] of Object.entries(output.variables ?? {})) put(values, source.step + "." + key, item);
        versions.push(["RESULT", producer.ticket]);
      }
    }
    let missing;
    const texts = parts.map(({ text, expand }) => hasVariableSource && expand ? text.replace(/\{\{([A-Za-z0-9_.-]+)\}\}/g, (original, key) => {
      if (Object.hasOwn(values, key)) return String(values[key]);
      missing ??= key;
      return original;
    }) : text);
    if (missing) return { reason: `Wartet auf die Prompt-Variable „${missing}“.` };
    if (texts.join("\n\n").length > 24000) return { reason: "Zusammengesetzter Prompt ist zu lang." };
    return { parts: texts, versions };
  }

  function dependencyStates(pipeline) {
    const statuses = new Map();
    const groups = new Map(pipeline.plan.steps.map(step => [step.id, ancestry(pipeline.plan, step.group)]));
    function linkStatus(step, edge) {
      if (groups.get(edge.step).some(group => repeatLimit(pipeline, group) > 1 && !groups.get(step.id).includes(group) &&
          !value(pipeline.closedGroups ?? {}, group))) return "WAITING";
      const status = dependencyStatus(lookup(pipeline.plan.steps, edge.step));
      if (status === "SKIPPED") return "SKIPPED";
      if (!terminal.has(status)) return "WAITING";
      const match = edge.on === "RESULT" ? status === "SUCCESS" && current(pipeline, edge.step).output?.route === edge.equals :
        edge.on === "DONE" || status === edge.on;
      return match ? "MATCH" : "SKIPPED";
    }
    function dependencyStatus(step) {
      const recorded = current(pipeline, step.id).status;
      if (recorded !== "WAITING") return recorded;
      if (statuses.has(step.id)) return statuses.get(step.id);
      const links = step.needs.map(edge => linkStatus(step, edge));
      const joined = step.join === "ANY" && links.length ?
        (links.includes("MATCH") ? "MATCH" : links.includes("WAITING") ? "WAITING" : "SKIPPED") :
        (links.includes("SKIPPED") ? "SKIPPED" : links.includes("WAITING") ? "WAITING" : "MATCH");
      const inputs = (step.promptSources ?? []).filter(source => source.type === "RESULT")
        .map(source => linkStatus(step, { step: source.step, on: "SUCCESS" }));
      const status = [joined, ...inputs].includes("SKIPPED") ? "SKIPPED" :
        [joined, ...inputs].includes("WAITING") ? "WAITING" : "MATCH";
      statuses.set(step.id, status);
      return status;
    }
    return { dependencyStatus, linkStatus };
  }

  function inspect(state, pipeline, now) {
    const inProgress = liveRuns(pipeline);
    const capacity = inProgress.filter(step => !["BLOCKED", "APPROVAL"].includes(current(pipeline, step.id).status));
    const occupied = new Set(state.pipelines.flatMap(other => liveRuns(other).flatMap(step => step.resources)));
    const { dependencyStatus, linkStatus } = dependencyStates(pipeline);
    const steps = pipeline.plan.steps.map(step => {
      const run = current(pipeline, step.id);
      const agent = value(pipeline.agents, step.agent);
      const eventScope = scope(pipeline, step);
      const eventState = value(pipeline.eventScopes ?? {}, step.id);
      const events = [...(eventScope.scoped ? [] : pipeline.events),
        ...(eventState?.key === eventScope.key ? eventState.events : [])];
      const groups = ancestry(pipeline.plan, step.group);
      const selectedCycle = groups.find(group => repeatLimit(pipeline, group) > 1) ?? step.group;
      const row = { ...run, id: step.id, agent: step.agent, group: step.group, cycle: cycle(pipeline, selectedCycle),
        iteration: iteration(pipeline, step), eventScope: eventScope.key, expected: expected(state, pipeline, step), execution: executionFor(pipeline.plan, step),
        repeatStop: run.repeatStop ?? groups.map(group => repeatMessages[value(pipeline.closedGroups ?? {}, group)]).find(Boolean),
        missingEvents: step.events.filter(event => !events.includes(event)),
        dependencies: step.needs.map(edge => ({ ...edge, status: linkStatus(step, edge) })),
        liveObservation: run.generation === agent.generation && run.observedAt <= now && now - run.observedAt <= 15000 ? run.technical : "UNKNOWN"
      };
      if (run.status !== "WAITING") return row;
      const dependency = dependencyStatus(step);
      if (dependency === "SKIPPED") return { ...row, status: "SKIPPED", reason: "Abhängigkeitsbedingung nicht eingetreten." };
      let reason = "";
      if (pendingFor(pipeline, step)) reason = "Wartet auf eine bestätigte Planänderung.";
      else if (pendingBootstrap(agent)) reason = "Wartet auf die Klärung des vorbereiteten Chatwechsels.";
      else if (!maySend(pipeline, step)) reason = "Pausiert oder gestoppt.";
      else if (dependency === "WAITING") reason = "Wartet auf vorherige Ergebnisse.";
      else if (row.missingEvents.length) reason = "Wartet auf bestätigtes Ereignis.";
      else if (agent.used >= lookup(pipeline.plan.agents, step.agent).budget) reason = "Agentenbudget ausgeschöpft.";
      else if (run.retryAt > now) reason = "Wartet auf das Ende der Wiederholungsfrist.";
      else if (inProgress.some(other => other.agent === step.agent)) reason = "Ein früherer Vorgang im Chat ist offen.";
      else if (capacity.length >= pipeline.plan.concurrency) reason = "Projektparallelität ausgeschöpft.";
      else if (groups.some(group => capacity.filter(other => ancestry(pipeline.plan, other.group).includes(group)).length >=
        (value(pipeline.plan.groupLimits, group) ?? Infinity))) reason = "Gruppenparallelität ausgeschöpft.";
      else if (step.resources.some(resource => occupied.has(resource))) reason = "Eine benötigte Ressource ist bereits reserviert.";
      else reason = promptInputs(state, pipeline, step).reason ?? "";
      return { ...row, reason, status: reason ? "WAITING" : "READY" };
    });
    const recorded = [...Object.values(pipeline.runs), ...(pipeline.archived ?? [])];
    const metrics = {
      reserved: Object.values(pipeline.agents).reduce((total, agent) => total + agent.used, 0),
      confirmed: recorded.filter(run => Number.isSafeInteger(run.sentAt)).length,
      unknown: recorded.filter(run => run.status === "UNKNOWN").length
    };
    const priorities = new Map(pipeline.plan.steps.map(step => [step.id, step.priority ?? 0]));
    return {
      config: pipeline.plan, revision: pipeline.revision, steps, metrics,
      budgetRemaining: pipeline.plan.agents.reduce((total, agent) => total + agent.budget - value(pipeline.agents, agent.id).used, 0),
      pending: pipeline.pending && { active: pipeline.pending.active, issue: pipeline.pending.issue },
      ready: steps.filter(step => step.status === "READY").map(step => step.id).sort((a, b) => priorities.get(b) - priorities.get(a))
    };
  }

  function consumption(pipeline) {
    return pipeline.consumption ??= {
      before: Object.fromEntries(Object.entries(pipeline.agents).map(([agent, run]) => [agent, run.used])),
      reservations: []
    };
  }

  function consume(pipeline, agentId) {
    consumption(pipeline).reservations.push(agentId);
    value(pipeline.agents, agentId).used += 1;
    pipeline.sequence += 1;
  }

  function reserve(state, pipeline, stepId, now, owner) {
    const step = lookup(pipeline.plan.steps, stepId);
    need(step && inspect(state, pipeline, now).ready.includes(stepId), "Dieser Schritt ist nicht zur Reservierung bereit.");
    const binding = lookup(pipeline.plan.agents, step.agent);
    const agent = value(pipeline.agents, step.agent);
    const before = current(pipeline, stepId);
    const inputs = promptInputs(state, pipeline, step);
    consume(pipeline, step.agent);
    const ticket = JSON.stringify([pipeline.plan.id, pipeline.revision, stepId, agent.generation, binding.chatId, pipeline.sequence]);
    const run = {
      status: "RESERVED", ticket, attempts: before.attempts + 1, generation: agent.generation,
      reservedAt: now, scope: scope(pipeline, step).key, reservedAgent: step.agent,
      ...(owner != null && { owner: info(owner, 128) }),
      ...(inputs.versions.length && { inputVersions: inputs.versions }),
      ...(before.checkpoint && { checkpoint: before.checkpoint })
    };
    put(pipeline.runs, stepId, run);
    return { ticket, draft: formatDraft(state, pipeline, step, run, inputs, pipeline.revision) };
  }

  function formatDraft(state, pipeline, step, run, inputs, revision) {
    const text = [
      ...inputs.parts,
      pipeline.plan.reference && "Berücksichtige die bestätigten Projektanweisungen: " + pipeline.plan.reference,
      step.reference && "Lies die aktuelle Anweisung und die letzte Quittung an dieser Referenz: " + step.reference,
      run.checkpoint && "Setze ausschließlich den bestätigten offenen Schritt ab diesem Checkpoint fort: " + run.checkpoint,
      "Ausführung " + step.id + " · Plan " + revision + " · Chat-Generation " + run.generation +
        " · Durchlauf " + iteration(pipeline, step) + "."
    ].filter(Boolean).join("\n\n");
    return { text, expected: expected(state, pipeline, step), url: lookup(pipeline.plan.agents, step.agent).url };
  }

  function reservationRevision(pipeline, step, run) {
    let tuple;
    try { tuple = JSON.parse(run.ticket); } catch { return null; }
    const agent = value(pipeline.agents, step.agent);
    const binding = lookup(pipeline.plan.agents, step.agent);
    return Array.isArray(tuple) && tuple.length === 6 && tuple[0] === pipeline.plan.id &&
      positive(tuple[1]) && tuple[1] <= pipeline.revision && tuple[2] === step.id &&
      tuple[3] === run.generation && run.generation === agent?.generation && tuple[4] === binding?.chatId &&
      positive(tuple[5]) && tuple[5] <= pipeline.sequence && (run.reservedAgent == null || run.reservedAgent === step.agent) &&
      (run.scope == null ? !scope(pipeline, step).scoped : run.scope === scope(pipeline, step).key) ? tuple[1] : null;
  }

  function reservedDrafts(state, pipeline) {
    return liveRuns(pipeline).flatMap(step => {
      const run = current(pipeline, step.id);
      if (run.status !== "RESERVED" || run.startedAt != null || run.sentAt != null || !maySend(pipeline, step)) return [];
      const revision = reservationRevision(pipeline, step, run);
      const inputs = currentInputs(state, pipeline, step, run);
      return revision && inputs ? [{
        step: step.id, ticket: run.ticket, draft: formatDraft(state, pipeline, step, run, inputs, revision)
      }] : [];
    });
  }

  function edits(state, pipeline, plan, origin) {
    need(plan.id === pipeline.plan.id && plan.projectUrl === pipeline.plan.projectUrl, "Die Projektidentität darf sich nicht ändern.");
    routeAvailable(state, plan, pipeline);
    const changes = (before, after) => [...new Set([...before, ...after].map(item => item.id))]
      .filter(id => !equal(lookup(before, id), lookup(after, id)));
    const agents = changes(pipeline.plan.agents, plan.agents);
    const steps = changes(pipeline.plan.steps, plan.steps);
    const instructionsChanged = plan.reference !== pipeline.plan.reference || !equal(plan.variables, pipeline.plan.variables);
    const preferencesChanged = !equal(pipeline.plan.preferences, plan.preferences) || !equal(pipeline.plan.lockedPreferences, plan.lockedPreferences);
    const executionFields = ({ preferences, title, priority, name, execution, ...rest } = {}) => rest;
    const groupSettings = (candidate, step) => ancestry(candidate, step.group).map(group => [
      group, value(candidate.groupRepeats ?? {}, group), value(candidate.groupRepeatWhile ?? {}, group)
    ]);
    const groupPreferences = (candidate, step) => ancestry(candidate, step.group)
      .map(group => value(candidate.groupPreferences ?? {}, group));
    const templateChanged = step => (step.promptSources ?? []).some(source => source.type === "TEMPLATE" &&
      templateFor(state, pipeline.plan, source).text !== templateFor(state, plan, source).text);
    const affected = [];
    const invalidated = [];
    for (const step of pipeline.plan.steps) {
      const run = current(pipeline, step.id);
      if (!active.has(run.status) && !(run.status === "WAITING" && run.checkpoint) &&
          !handoffPendingFor(pipeline, step)) continue;
      const next = lookup(plan.steps, step.id);
      const structural = instructionsChanged || !next || !equal(executionFields(step), executionFields(next)) ||
        !equal(executionFields(lookup(pipeline.plan.agents, step.agent)), executionFields(lookup(plan.agents, step.agent))) ||
        !equal(groupSettings(pipeline.plan, step), groupSettings(plan, next)) || templateChanged(step);
      if (run.status === "RESERVED" && !handoffPendingFor(pipeline, step)) {
        if (structural) (run.checkpoint ? affected : invalidated).push(step.id);
      } else if (structural || preferencesChanged || !equal(groupPreferences(pipeline.plan, step), groupPreferences(plan, next)) ||
        !equal(step.preferences, next.preferences) ||
        !equal(lookup(pipeline.plan.agents, step.agent).preferences, lookup(plan.agents, step.agent)?.preferences)) {
        affected.push(step.id);
      }
    }
    for (const agent of plan.agents) {
      const old = lookup(pipeline.plan.agents, agent.id);
      if (old && agent.chatId !== old.chatId) {
        need(origin !== "AI" && value(pipeline.agents, agent.id)?.status === "PAUSED" &&
          !pipeline.plan.agents.some(binding => binding.id !== agent.id && binding.chatId === agent.chatId) &&
          !pipeline.plan.steps.some(step => step.agent === agent.id && (active.has(current(pipeline, step.id).status) ||
            (current(pipeline, step.id).status === "WAITING" && current(pipeline, step.id).checkpoint))),
        "Pausiere eine inaktive Chatbindung vor dem Ersatz. Nutze bei offener Arbeit einen bestätigten Checkpoint.");
      }
      need(!value(pipeline.agents, agent.id) || agent.budget >= value(pipeline.agents, agent.id).used,
        "Ein Budget darf bereits verbrauchte Zyklen nicht unterschreiten.");
    }
    if (origin === "AI") {
      need(pipeline.plan.steps.every(step => step.completion !== "APPROVAL" ||
        lookup(plan.steps, step.id)?.completion === "APPROVAL"),
      "KI-Pläne dürfen bestehende menschliche Freigaben nicht entfernen oder abschwächen.");
      need(pipeline.plan.steps.every(step => {
        if (executionFor(pipeline.plan, step) !== "MANUAL") return true;
        const next = lookup(plan.steps, step.id);
        return next && executionFor(plan, next) === "MANUAL";
      }), "KI-Pläne dürfen bestehende manuelle Ausführung nicht entfernen oder automatisieren.");
      need(equal(plan.lockedPreferences, pipeline.plan.lockedPreferences), "KI-Pläne dürfen verbindliche Nutzervorgaben nicht ändern.");
      need(equal(plan.preferences.fallback, pipeline.plan.preferences.fallback), "KI-Pläne dürfen keinen neuen Modell-Fallback genehmigen.");
      need(plan.concurrency <= pipeline.plan.concurrency && plan.agents.every(agent => {
        const old = lookup(pipeline.plan.agents, agent.id);
        return old && old.budget >= agent.budget && equal(old.preferences.fallback, agent.preferences.fallback) &&
          agent.permissions.every(permission => old.permissions.includes(permission));
      }), "KI-Pläne dürfen den genehmigten Ausführungsrahmen nicht erweitern.");
      need(Object.entries(pipeline.plan.groupLimits).every(([group, limit]) => (value(plan.groupLimits, group) ?? Infinity) <= limit) &&
        Object.entries(plan.groupPreferences).every(([group, preference]) =>
          equal(preference.fallback, value(pipeline.plan.groupPreferences ?? {}, group)?.fallback)) &&
        plan.steps.every(step => equal(step.preferences.fallback, lookup(pipeline.plan.steps, step.id)?.preferences.fallback)),
      "KI-Pläne dürfen Gruppenlimits und genehmigte Modell-Fallbacks nicht erweitern.");
    }
    return { agents, steps, active: affected, invalidated };
  }

  function initial(plan) {
    return {
      plan, status: "PAUSED", revision: 1, sequence: 0, events: [], groups: {}, runs: {}, retired: [], history: [],
      agents: Object.fromEntries(plan.agents.map(agent => [agent.id, { generation: 1, used: 0, status: "READY" }]))
    };
  }

  function settle(run, step, now, status, proof, hasBudget) {
    run.proof = proof;
    run.finishedAt = now;
    if (status === "FAILURE" && hasBudget && run.attempts < step.maxAttempts) {
      run.status = "WAITING";
      run.retryAt = now + Math.min(300000, 5000 * (2 ** Math.min(run.attempts - 1, 6)));
    } else {
      run.status = status;
    }
  }

  function archiveRun(pipeline, step) {
    const run = current(pipeline, step.id);
    if (run !== empty) {
      const { inputVersions, reservedAgent, ...receipt } = run;
      (pipeline.archived ??= []).push({ ...receipt, step: step.id, agent: reservedAgent ?? step.agent, scope: run.scope ?? scope(pipeline, step).key });
      delete pipeline.runs[step.id];
    }
    if (pipeline.eventScopes) delete pipeline.eventScopes[step.id];
  }

  function advanceCycles(pipeline) {
    const remaining = id => lookup(pipeline.plan.agents, id).budget - value(pipeline.agents, id).used;
    for (const step of pipeline.plan.steps) {
      const run = current(pipeline, step.id);
      if (run.status !== "SUCCESS" || run.repeatStop || handoffPendingFor(pipeline, step) || iteration(pipeline, step) >= (step.repeat ?? 1)) continue;
      if (step.repeatWhile && run.output?.route !== step.repeatWhile) run.repeatStop = repeatMessages.CONDITION;
      else if (remaining(step.agent) < 1) run.repeatStop = repeatMessages.BUDGET;
      else {
        archiveRun(pipeline, step);
        put(pipeline.iterations ??= {}, step.id, iteration(pipeline, step) + 1);
      }
    }
    const repeating = Object.entries(pipeline.plan.groupRepeats ?? {}).filter(([, limit]) => limit > 1)
      .sort(([a], [b]) => ancestry(pipeline.plan, b).length - ancestry(pipeline.plan, a).length);
    let updated = true;
    while (updated) {
      updated = false;
      for (const [group, limit] of repeating) {
        if (value(pipeline.closedGroups ?? {}, group)) continue;
        const members = pipeline.plan.steps.filter(step => ancestry(pipeline.plan, step.group).includes(group));
        if (members.some(step => handoffPendingFor(pipeline, step))) continue;
        const children = repeating.filter(([child]) => child !== group && ancestry(pipeline.plan, child).includes(group));
        if (children.some(([child]) => !value(pipeline.closedGroups ?? {}, child))) continue;
        const { dependencyStatus } = dependencyStates(pipeline);
        const statuses = members.map(dependencyStatus);
        if (statuses.some(status => !terminal.has(status) && status !== "SKIPPED")) continue;
        updated = true;
        const rule = value(pipeline.plan.groupRepeatWhile ?? {}, group);
        const minimum = new Map();
        members.forEach((step, index) => {
          if (statuses[index] === "SUCCESS") minimum.set(step.agent, (minimum.get(step.agent) ?? 0) + 1);
        });
        const status = statuses.includes("FAILURE") || !statuses.includes("SUCCESS") ? "UNSUCCESSFUL" :
          cycle(pipeline, group) >= limit ? "COMPLETE" :
          rule && current(pipeline, rule.step).output?.route !== rule.equals ? "CONDITION" :
          [...minimum].some(([agent, used]) => remaining(agent) < used) ? "BUDGET" : null;
        if (status) {
          put(pipeline.closedGroups ??= {}, group, status);
          continue;
        }
        for (const step of members) {
          archiveRun(pipeline, step);
          if (pipeline.iterations) delete pipeline.iterations[step.id];
        }
        for (const [child] of children) {
          if (pipeline.cycles) delete pipeline.cycles[child];
          if (pipeline.closedGroups) delete pipeline.closedGroups[child];
        }
        put(pipeline.cycles ??= {}, group, cycle(pipeline, group) + 1);
      }
    }
  }

  function revise(pipeline, plan, changes, rollback) {
    for (const stepId of changes.invalidated) {
      const run = current(pipeline, stepId);
      const { ticket, technical, observedAt, recovery, inputVersions, ...safe } = run;
      if (run.attempts > 1 || run.checkpoint) pipeline.runs[stepId] = { ...safe, status: "WAITING", attempts: Math.max(1, run.attempts - 1) };
      else delete pipeline.runs[stepId];
    }
    if (rollback) pipeline.history.pop();
    else pipeline.history = [...pipeline.history.slice(-7), pipeline.plan];
    for (const agent of plan.agents) {
      const old = lookup(pipeline.plan.agents, agent.id);
      if (old && old.chatId !== agent.chatId) {
        pipeline.retired.push(old.chatId);
        value(pipeline.agents, agent.id).generation += 1;
      }
    }
    for (const [key, text] of Object.entries(plan.templates)) {
      if (value(pipeline.plan.templates ?? {}, key) !== text) put(pipeline.templateRevisions ??= {}, key, pipeline.revision + 1);
    }
    pipeline.plan = plan;
    pipeline.revision += 1;
    pipeline.agents = { ...Object.fromEntries(plan.agents.map(agent => [agent.id, { used: 0, generation: 1, status: "READY" }])), ...pipeline.agents };
    delete pipeline.pending;
    for (const step of plan.steps) {
      const run = current(pipeline, step.id);
      if (terminal.has(run.status) && run.scope && run.scope !== scope(pipeline, step).key) {
        run.adoptedScope = scope(pipeline, step).key;
      }
      if (run.status === "WAITING" && run.retryAt != null &&
        (run.attempts >= step.maxAttempts || value(pipeline.agents, step.agent).used >= lookup(plan.agents, step.agent).budget)) {
        run.status = "FAILURE";
        delete run.retryAt;
      }
    }
  }

  function deferUpdate(pipeline, plan, changes, origin) {
    const blocked = [...new Set([...changes.steps, ...changes.active, ...changes.invalidated,
      ...pipeline.plan.steps.filter(step => changes.agents.includes(step.agent)).map(step => step.id)])];
    pipeline.pending = { revision: pipeline.revision, plan, origin, active: changes.active, blocked };
  }

  function transition(state, pipeline) {
    for (const agent of Object.values(pipeline.agents)) {
      const bootstrap = agent.bootstrap;
      const source = bootstrap && current(pipeline, bootstrap.step);
      const unsent = bootstrap?.sourceUnsent && source.status === "RESERVED" && source.startedAt == null && source.sentAt == null;
      if (bootstrap?.status === "SENT" && (source.ticket !== bootstrap.sourceTicket || (!["WORKING", "BLOCKED"].includes(source.status) && !unsent))) {
        bootstrap.status = "COMPLETE";
        bootstrap.finishedAt = source.finishedAt ?? bootstrap.sentAt;
      }
    }
    const pending = pipeline.pending;
    if (pending && !pending.issue) {
      try {
        need(pending.revision === pipeline.revision, "Die Ablaufversion der vorgemerkten Änderung ist veraltet.");
        const changes = edits(state, pipeline, pending.plan, pending.origin);
        if (changes.active.length) pending.active = changes.active;
        else revise(pipeline, pending.plan, changes, false);
      } catch (error) {
        pending.issue = error.message;
      }
    }
    advanceCycles(pipeline);
  }

  function currentInputs(state, pipeline, step, run) {
    const inputs = promptInputs(state, pipeline, step);
    return !inputs.reason && equal(run.inputVersions ?? [], inputs.versions) ? inputs : null;
  }

  function canCopy(state, pipeline, step, run) {
    return maySend(pipeline, step) && Boolean(reservationRevision(pipeline, step, run) && currentInputs(state, pipeline, step, run));
  }

  function readTicket(restored, key, run, seenSequences) {
    let tuple;
    try { tuple = JSON.parse(run.ticket); } catch { throw new Error("Ungültige Zustellreservierung in der Sicherung."); }
    need(Array.isArray(tuple) && tuple.length === 6 && tuple[0] === restored.plan.id &&
      positive(tuple[1]) && tuple[1] <= restored.revision && tuple[2] === key && tuple[3] === run.generation &&
      positive(tuple[5]) && tuple[5] <= restored.sequence && !seenSequences.has(tuple[5]),
    "Ungültige Zustellreservierung in der Sicherung.");
    const ledger = restored.consumption;
    const index = tuple[5] - (restored.sequence - (ledger?.reservations.length ?? 0)) - 1;
    if (index >= 0) {
      const owner = run.reservedAgent ?? run.agent ?? lookup(restored.plan.steps, key)?.agent;
      need(ledger.reservations[index] === owner, "Der Budgetverbrauch widerspricht der gespeicherten Zustellzuordnung.");
    }
    seenSequences.add(tuple[5]);
    return tuple;
  }

  function savedScope(planId, key, raw) {
    let tuple;
    try { tuple = JSON.parse(raw); } catch { throw new Error("Ein gespeicherter Zyklus ist ungültig."); }
    need(Array.isArray(tuple) && tuple.length === 4 && tuple[0] === planId && tuple[1] === key && list(tuple[2]).length &&
      tuple[2].every(group => Array.isArray(group) && group.length === 2 && id(group[0]) && repeatCount(group[1])) &&
      repeatCount(tuple[3]), "Ein gespeicherter Zyklus ist ungültig.");
    return raw;
  }

  function copyReceipt(run, planId, key) {
    const frozen = { status: run.status, attempts: run.attempts, generation: run.generation, reservedAt: run.reservedAt };
    for (const field of ["delivery", "proof", "checkpoint", "repeatStop", "owner"]) {
      if (run[field] != null) frozen[field] = info(run[field], 512);
    }
    for (const field of ["retryAt", "sentAt", "finishedAt"]) {
      if (Number.isSafeInteger(run[field]) && run[field] >= 0) frozen[field] = run[field];
    }
    if (run.scope != null) frozen.scope = savedScope(planId, key, run.scope);
    if (run.adoptedScope != null) {
      need(terminal.has(run.status), "Eine Ergebnisübernahme braucht einen abgeschlossenen Arbeitszyklus.");
      frozen.adoptedScope = savedScope(planId, key, run.adoptedScope);
    }
    if (run.selected != null) frozen.selected = preferenceLayer(run.selected);
    if (run.output != null) {
      need(run.status === "SUCCESS", "In der Sicherung fehlt der bestätigte Ergebnisstatus.");
      frozen.output = outputData(run.output);
    }
    return frozen;
  }

  function restoreCycles(saved, restored, seenSequences, reservedByAgent) {
    for (const field of ["cycles", "iterations"]) {
      if (saved[field] != null) restored[field] = Object.fromEntries(Object.entries(saved[field]).map(([key, count]) => [id(key), repeatCount(count)]));
    }
    if (saved.templateRevisions != null) {
      restored.templateRevisions = Object.fromEntries(Object.entries(saved.templateRevisions).map(([key, revision]) => {
        need(positive(revision) && revision <= restored.revision, "Ungültige Vorlagenversion in der Sicherung.");
        return [id(key), revision];
      }));
    }
    if (saved.closedGroups != null) {
      restored.closedGroups = Object.fromEntries(Object.entries(saved.closedGroups).map(([group, status]) => {
        need(["UNSUCCESSFUL", "COMPLETE", "CONDITION", "BUDGET"].includes(status), "Ungültiger Gruppenabschluss in der Sicherung.");
        return [id(group), status];
      }));
    }
    if (saved.eventScopes != null) {
      restored.eventScopes = Object.fromEntries(Object.entries(saved.eventScopes)
        .map(([step, event]) => [id(step), { key: savedScope(restored.plan.id, step, event.key), events: unique(list(event.events).map(id)) }]));
    }
    if (saved.archived != null) {
      restored.archived = list(saved.archived).map(run => {
        const key = id(run.step);
        const agent = id(run.agent);
        need(value(restored.agents, agent) && positive(run.attempts) && positive(run.generation) &&
          ["SUCCESS", "FAILURE", "WAITING"].includes(run.status) && Number.isSafeInteger(run.reservedAt) && run.reservedAt >= 0,
        "Ungültiger archivierter Arbeitszyklus in der Sicherung.");
        const receipt = copyReceipt(run, restored.plan.id, key);
        if (run.ticket) {
          readTicket(restored, key, run, seenSequences);
          receipt.ticket = run.ticket;
          const count = restored.consumption ? 1 : run.attempts;
          reservedByAgent.set(agent, (reservedByAgent.get(agent) ?? 0) + count);
        }
        need(receipt.status !== "SUCCESS" || (receipt.ticket && receipt.delivery && receipt.proof &&
          receipt.sentAt >= receipt.reservedAt), "In der Sicherung fehlt der archivierte Zustellnachweis.");
        return { ...receipt, step: key, agent };
      });
    }
  }

  function restoreConsumption(saved, restored) {
    if (saved.consumption == null) return;
    const before = Object.fromEntries(Object.entries(saved.consumption.before ?? {}).map(([agent, used]) => {
      need(value(restored.agents, agent) && Number.isSafeInteger(used) && used >= 0,
        "Ungültiger vorheriger Budgetverbrauch in der Sicherung.");
      return [id(agent), used];
    }));
    const reservations = list(saved.consumption.reservations).map(agent => {
      need(value(restored.agents, agent), "Unbekannte Budgetzuordnung in der Sicherung.");
      return id(agent);
    });
    const totals = new Map(Object.entries(before));
    for (const agent of reservations) totals.set(agent, (totals.get(agent) ?? 0) + 1);
    need(Object.entries(restored.agents).every(([agent, run]) => run.used === (totals.get(agent) ?? 0)) &&
      Object.values(before).reduce((sum, used) => sum + used, 0) + reservations.length === restored.sequence,
    "Der Budgetverbrauch widerspricht dem Zustellprotokoll in der Sicherung.");
    restored.consumption = { before, reservations };
  }

  function restoreBootstraps(saved, restored, seenSequences, reservedByAgent) {
    for (const [agentId, savedAgent] of Object.entries(saved.agents ?? {})) {
      const bootstrap = savedAgent.bootstrap;
      if (bootstrap == null) continue;
      const agent = value(restored.agents, agentId);
      const step = lookup(restored.plan.steps, bootstrap.step);
      need(bootstrap && bootstrap.attempts === 1 && positive(bootstrap.generation) &&
        bootstrap.generation <= agent.generation && bootstrap.reservedAgent === agentId &&
        (bootstrap.sourceUnsent == null || bootstrap.sourceUnsent === true) &&
        Number.isSafeInteger(bootstrap.controlVersion ?? 0) && (bootstrap.controlVersion ?? 0) >= 0 &&
        (bootstrap.controlVersion ?? 0) <= (agent.controlVersion ?? 0) &&
        [...bootstrapStates, "FAILURE", "COMPLETE"].includes(bootstrap.status) &&
        Number.isSafeInteger(bootstrap.reservedAt) && bootstrap.reservedAt >= 0,
      "Ungültige Chatwechsel-Reservierung in der Sicherung.");
      const frozen = copyReceipt(bootstrap, restored.plan.id, id(bootstrap.step));
      const tuple = readTicket(restored, bootstrap.step, bootstrap, seenSequences);
      const binding = lookup(restored.plan.agents, agentId);
      need(tuple[4] === binding?.chatId || restored.retired.includes(tuple[4]),
        "Ungültige Chatbindung der Chatwechsel-Reservierung in der Sicherung.");
      if (bootstrapStates.has(bootstrap.status)) {
        if (bootstrap.sourceUnsent) {
          const source = value(saved.runs ?? {}, bootstrap.step);
          need(source?.ticket === bootstrap.sourceTicket && ["RESERVED", "WAITING", "FAILURE"].includes(source.status) &&
            source.startedAt == null && source.sentAt == null, "Der ungesendete Ursprung des Chatwechsels ist nicht belegt.");
          if (source.status === "RESERVED") current(restored, bootstrap.step).status = "RESERVED";
        }
        need(step?.agent === agentId && bootstrap.generation === agent.generation &&
          current(restored, step.id).ticket === bootstrap.sourceTicket &&
          bootstrap.scope === scope(restored, step).key && tuple[4] === binding?.chatId,
        "Der vorbereitete Chatwechsel gehört nicht zum aktuellen Arbeitszyklus.");
      }
      if (["SENT", "COMPLETE"].includes(bootstrap.status)) {
        need(frozen.delivery && frozen.sentAt >= frozen.reservedAt,
          "In der Sicherung fehlt der bestätigte Chatwechsel-Zustellnachweis.");
      }
      if (["RESERVED", "SUBMITTING"].includes(frozen.status)) frozen.status = "UNKNOWN";
      agent.bootstrap = { ...frozen, ticket: bootstrap.ticket, step: bootstrap.step, reservedAgent: agentId,
        sourceTicket: info(bootstrap.sourceTicket, 512), checkpoint: info(bootstrap.checkpoint, 512), controlVersion: bootstrap.controlVersion ?? 0,
        ...(bootstrap.sourceUnsent && { sourceUnsent: true }) };
      reservedByAgent.set(agentId, (reservedByAgent.get(agentId) ?? 0) + 1);
    }
  }

  function restore(state, backup, chatId) {
    const saved = backup?.pipeline;
    need(backup?.format === 1 && saved && positive(saved.revision) && Number.isSafeInteger(saved.sequence) && saved.sequence >= 0,
      "Ungültiges Sicherungsformat.");
    const plan = normalize(saved.plan, chatId);
    need(!state.pipelines.some(item => item.plan.id === plan.id), "Stelle nur einen fehlenden Ablauf wieder her.");
    routeAvailable(state, plan);
    const restored = initial(plan);
    restored.revision = saved.revision;
    restored.sequence = saved.sequence;
    restored.events = unique(list(saved.events).map(id));
    restored.retired = unique(list(saved.retired).map(id));
    need(plan.agents.every(agent => !restored.retired.includes(agent.chatId)), "Die Sicherung bindet einen abgelösten Chat.");
    routeAvailable(state, { agents: restored.retired.map(chatId => ({ chatId })) });
    restored.history = list(saved.history).slice(-8).map(item => {
      const historical = normalize(item, chatId);
      need(historical.id === plan.id && historical.projectUrl === plan.projectUrl, "Die Sicherung enthält eine fremde Ablaufversion.");
      return historical;
    });
    restored.agents = Object.fromEntries(Object.entries(saved.agents ?? {}).map(([key, agent]) => {
      need(positive(agent.generation) && Number.isSafeInteger(agent.used) && agent.used >= 0 &&
        (agent.controlVersion == null || (Number.isSafeInteger(agent.controlVersion) && agent.controlVersion >= 0)),
      "Ungültiger Agentenstand in der Sicherung.");
      return [id(key), { generation: agent.generation, used: agent.used, status: agent.status === "STOPPED" ? "STOPPED" : "PAUSED",
        ...(agent.controlVersion != null && { controlVersion: agent.controlVersion }) }];
    }));
    need(plan.agents.every(agent => Number.isSafeInteger(value(restored.agents, agent.id)?.used) && value(restored.agents, agent.id).used <= agent.budget),
      "In der Sicherung fehlt ein gültiger Agentenstand.");
    const spent = Object.values(restored.agents).reduce((total, agent) => total + agent.used, 0);
    need(spent === restored.sequence, "Der Budgetverbrauch widerspricht der Zustellsequenz in der Sicherung.");
    restoreConsumption(saved, restored);
    restored.groups = Object.fromEntries(Object.entries(saved.groups ?? {}).filter(([, status]) => ["PAUSED", "STOPPED"].includes(status)));
    const seenSequences = new Set();
    const reservedByAgent = new Map();
    restored.runs = Object.fromEntries(Object.entries(saved.runs ?? {}).map(([key, run]) => {
      const step = lookup(plan.steps, key);
      need(run && positive(run.attempts) && positive(run.generation) &&
        (terminal.has(run.status) || run.status === "WAITING" || (step && active.has(run.status))), "Ungültiger Ausführungsstand in der Sicherung.");
      need(Number.isSafeInteger(run.reservedAt) && run.reservedAt >= 0, "Ungültiger Zeitstempel in der Sicherung.");
      const frozen = copyReceipt(run, plan.id, key);
      if (run.inputVersions != null) {
        frozen.inputVersions = list(run.inputVersions).map(tuple => {
          need(Array.isArray(tuple) &&
            ((tuple[0] === "TEMPLATE" && tuple.length === 4 && id(tuple[1]) && positive(tuple[2]) && id(tuple[3])) ||
              (tuple[0] === "RESULT" && tuple.length === 2 && info(tuple[1], 512))),
            "Ungültige Vorlagenversion in der Sicherung.");
          return tuple;
        });
      }
      if (run.ticket) {
        const tuple = readTicket(restored, key, run, seenSequences);
        // Legacy receipts conservatively retain every observed attempt.
        const count = restored.consumption ? 1 : run.attempts;
        if (active.has(run.status)) {
          need(value(restored.agents, step.agent)?.generation === run.generation && lookup(plan.agents, step.agent)?.chatId === tuple[4],
            "Die Sicherung enthält eine Zustellung mit veralteter Chatbindung.");
        }
        if (run.reservedAgent != null) {
          const agent = id(run.reservedAgent);
          need(value(restored.agents, agent) &&
            (!(active.has(run.status) || tuple[1] === restored.revision) ||
              (agent === step?.agent && lookup(plan.agents, agent)?.chatId === tuple[4])),
            "Ungültige Chatbindung in der Sicherung.");
          frozen.reservedAgent = agent;
          reservedByAgent.set(agent, (reservedByAgent.get(agent) ?? 0) + count);
        } else if (active.has(run.status) || tuple[1] === restored.revision) {
          need(step && lookup(plan.agents, step.agent)?.chatId === tuple[4], "Ungültige Chatbindung in der Sicherung.");
          reservedByAgent.set(step.agent, (reservedByAgent.get(step.agent) ?? 0) + count);
        }
        frozen.ticket = run.ticket;
      } else need(!active.has(run.status), "Eine offene Zustellreservierung fehlt in der Sicherung.");
      if (["WORKING", "APPROVAL", "BLOCKED", "SUCCESS"].includes(frozen.status)) {
        need(frozen.ticket && frozen.delivery && frozen.sentAt != null && frozen.sentAt >= frozen.reservedAt &&
          (frozen.status === "WORKING" || frozen.proof), "In der Sicherung fehlt der bestätigte Zustellnachweis.");
      }
      if (["RESERVED", "SUBMITTING"].includes(frozen.status)) frozen.status = "UNKNOWN";
      return [id(key), frozen];
    }));
    restoreCycles(saved, restored, seenSequences, reservedByAgent);
    restoreBootstraps(saved, restored, seenSequences, reservedByAgent);
    for (const step of plan.steps) {
      const run = current(restored, step.id);
      if (run === empty) continue;
      const expectedScope = scope(restored, step);
      const previous = run.scope && JSON.parse(run.scope);
      const previousGroups = previous?.[2].map(([group]) => group);
      const relocated = terminal.has(run.status) && run.ticket && previous &&
        JSON.parse(run.ticket)[1] < restored.revision && previous[3] === iteration(restored, step) &&
        !equal(previousGroups, ancestry(plan, step.group)) &&
        restored.history.some(plan => {
          const earlier = lookup(plan.steps, step.id);
          return earlier && equal(previousGroups, ancestry(plan, earlier.group));
        });
      need((run.adoptedScope ?? run.scope) === expectedScope.key || (run.scope == null && !expectedScope.scoped) || relocated,
        "Der gespeicherte Ergebnis- oder Zustellnachweis gehört zu einem anderen Arbeitszyklus.");
    }
    need([...reservedByAgent].every(([agent, count]) => value(restored.agents, agent).used >= count),
      "Der Budgetverbrauch eines Agenten unterschreitet seine Zustellreservierungen in der Sicherung.");
    if (saved.pending != null) {
      need(saved.pending.revision === restored.revision, "Die vorgemerkte Ablaufversion in der Sicherung ist veraltet.");
      const next = normalize(saved.pending.plan, chatId);
      const changes = edits(state, restored, next, saved.pending.origin);
      deferUpdate(restored, next, changes, saved.pending.origin);
      if (saved.pending.issue) restored.pending.issue = info(saved.pending.issue, 512);
      else if (!changes.active.length) {
        revise(restored, next, changes, false);
        transition(state, restored);
      }
    }
    state.pipelines.push(restored);
    return { state };
  }

  function apply(state, action, chatId) {
    const type = action.type.slice("pipeline/".length);
    const now = action.now ?? Date.now();
    need(Number.isSafeInteger(now) && now >= 0, "Ungültiger Zeitpunkt.");
    state.pipelines ??= [];
    if (!["view", "preview", "export", "pickerTarget"].includes(type)) {
      need(action.confirmed === true, "Eine ausdrückliche Bestätigung ist erforderlich.");
    }
    if (type === "pickerTarget") {
      const targets = state.pipelines.flatMap(pipeline => liveRuns(pipeline).flatMap(step => {
        const run = current(pipeline, step.id);
        const agent = lookup(pipeline.plan.agents, step.agent);
        return run.status === "RESERVED" && agent.url === action.conversationUrl && canCopy(state, pipeline, step, run) ?
          [{ ticket: run.ticket, expected: expected(state, pipeline, step) }] : [];
      }));
      return { state, target: targets.length === 1 ? targets[0] : null };
    }
    if (type === "preferences") {
      state.preferences = preferenceLayer(action.preferences);
      state.lockedPreferences = preferenceLayer(action.lockedPreferences);
      need(!state.pipelines.some(pipeline => liveRuns(pipeline).some(step => current(pipeline, step.id).status === "SUBMITTING") ||
        Object.values(pipeline.agents).some(agent => agent.bootstrap?.status === "SUBMITTING")),
        "Kläre begonnene Zustellungen vor einer Änderung der globalen Vorgaben.");
      return { state };
    }
    if (type === "add") {
      const plan = normalize(action.plan, chatId);
      need(!state.pipelines.some(item => item.plan.id === plan.id), "Der Ablauf existiert bereits.");
      routeAvailable(state, plan);
      state.pipelines.push(initial(plan));
      return { state };
    }
    if (type === "restore") return restore(state, action.backup, chatId);

    const pipeline = state.pipelines.find(item => item.plan.id === action.pipelineId);
    need(pipeline, "Unbekannter Ablauf.");
    if (type === "view") return { state, ...inspect(state, pipeline, now),
      ...(action.includeReservedDrafts === true && { reservedDrafts: reservedDrafts(state, pipeline) }) };
    if (["reserve", "reserveBatch", "preview", "update", "rollback"].includes(type)) {
      need(action.revision === pipeline.revision, "Die Ablaufversion ist veraltet.");
    }
    if (type === "reserve") return { state, ...reserve(state, pipeline, action.step, now, action.owner) };
    if (type === "reserveBatch") return { state, drafts: unique(list(action.steps)).map(step => reserve(state, pipeline, step, now)) };
    if (["preview", "update", "rollback"].includes(type)) {
      const previous = pipeline.history.at(-1);
      need(type !== "rollback" || previous, "Keine frühere Ablaufversion vorhanden.");
      const target = type === "rollback" ? {
        ...previous, agents: previous.agents.map(agent => ({ ...agent, url: lookup(pipeline.plan.agents, agent.id)?.url ?? agent.url }))
      } : action.plan;
      const plan = normalize(target, chatId);
      const changes = edits(state, pipeline, plan, action.origin);
      if (type === "preview") return { state, changes };
      if (changes.active.length) {
        need(type === "update" && action.defer === true, "Klär die betroffenen laufenden Vorgänge vor der Änderung.");
        deferUpdate(pipeline, plan, changes, action.origin);
        return { state, changes, pending: true };
      }
      revise(pipeline, plan, changes, type === "rollback");
      transition(state, pipeline);
      return { state, changes };
    }
    if (type === "cancelUpdate") {
      delete pipeline.pending;
      return { state };
    }
    if (type === "control") {
      const status = action.status;
      need(["PAUSED", "READY", "STOPPED"].includes(status), "Ungültiger Betriebszustand.");
      if (action.agent) {
        const agent = value(pipeline.agents, action.agent);
        need(agent && lookup(pipeline.plan.agents, action.agent), "Unbekannter Agent.");
        need(action.ifControlVersion == null || action.ifControlVersion === (agent.controlVersion ?? 0), "Die Chatsteuerung wurde inzwischen geändert.");
        need(action.ifPauseReason == null || action.ifPauseReason === agent.pauseReason, "Die automatische Pause ist nicht mehr aktuell.");
        agent.status = status;
        agent.controlVersion = (agent.controlVersion ?? 0) + 1;
        delete agent.pauseReason;
      } else if (action.group) {
        need(pipeline.plan.steps.some(step => ancestry(pipeline.plan, step.group).includes(action.group)), "Unbekannte Gruppe.");
        if (status === "READY") delete pipeline.groups[action.group];
        else put(pipeline.groups, action.group, status);
      } else pipeline.status = status;
      return { state };
    }
    if (type === "event") {
      const event = id(action.event);
      const targets = pipeline.plan.steps.filter(step => step.events.includes(event));
      need(targets.length, "Unbekannte Voraussetzung.");
      if (action.scopes == null) {
        need(targets.every(step => !scope(pipeline, step).scoped), "Bestätige das Ereignis für den aktuellen Arbeitszyklus.");
        if (!pipeline.events.includes(event)) pipeline.events.push(event);
      } else {
        const scoped = new Map(targets.map(step => [scope(pipeline, step).key, step.id]));
        const keys = unique(list(action.scopes));
        need(keys.length && keys.every(key => scoped.has(key)), "Das Ereignis gehört zu einem veralteten Arbeitszyklus.");
        for (const key of keys) {
          const stepId = scoped.get(key);
          const entry = value(pipeline.eventScopes ?? {}, stepId);
          const events = entry?.key === key ? entry.events : [];
          put(pipeline.eventScopes ??= {}, stepId, { key, events: [...new Set([...events, event])] });
        }
      }
      return { state };
    }
    if (type === "handoffReserve") {
      if (action.autoPause === true) {
        const agent = value(pipeline.agents, action.agent);
        const step = lookup(pipeline.plan.steps, action.step);
        need(agent?.status === "READY" && pipeline.status === "READY" && step && !groupPaused(pipeline, step) &&
          action.controlVersion === (agent.controlVersion ?? 0), "Der automatische Chatwechsel wurde inzwischen pausiert oder verändert.");
        agent.status = "PAUSED";
        agent.controlVersion = (agent.controlVersion ?? 0) + 1;
        delete agent.pauseReason;
      }
      return { state, ...reserveHandoff(state, pipeline, action, now) };
    }
    if (type === "handoff") {
      const report = handoff(state, pipeline, action, chatId, now);
      transition(state, pipeline);
      return { state, ...report };
    }
    if (type === "export") {
      consumption(pipeline);
      return { state, backup: { format: 1, pipeline } };
    }

    const bootstrapAgent = Object.keys(pipeline.agents).find(agent =>
      action.ticket && value(pipeline.agents, agent).bootstrap?.ticket === action.ticket);
    if (bootstrapAgent && ["begin", "delivery"].includes(type)) {
      updateBootstrap(state, pipeline, bootstrapAgent, action, now);
      transition(state, pipeline);
      return { state };
    }

    const step = pipeline.plan.steps.find(entry => current(pipeline, entry.id).ticket === action.ticket && action.ticket);
    need(step, "Die Zustellreservierung ist veraltet.");
    const run = current(pipeline, step.id);
    const agent = value(pipeline.agents, step.agent);
    need(run.generation === agent.generation, "Die Chat-Generation ist veraltet.");
    if (type === "begin") {
      need(run.status === "RESERVED" && run.startedAt == null && run.sentAt == null && reservationRevision(pipeline, step, run) && maySend(pipeline, step),
        "Diese Reservierung ist nicht zur Zustellung freigegeben.");
      need(currentInputs(state, pipeline, step, run), "Die bestätigte Prompt-Quelle hat sich geändert. Kläre zuerst diesen Entwurf.");
      need(run.observedAt == null || action.observation?.observedAt > run.observedAt,
        "Die Sichtprüfung ist älter als die letzte technische Beobachtung.");
      if (action.observation?.conversationUrl) {
        need(chatId(action.observation.conversationUrl, pipeline.plan.projectUrl) === lookup(pipeline.plan.agents, step.agent).chatId,
          "Die beobachtete Chatadresse gehört nicht zur Zustellreservierung.");
      }
      const check = Preferences.checkDelivery({
        expected: expected(state, pipeline, step), bindingKey: run.ticket, armedAt: run.reservedAt, observation: action.observation, now
      });
      need(check.ok, "Modell- und Thinking-Prüfung: " + check.reason);
      run.status = "SUBMITTING";
      run.startedAt = now;
      run.selectedAt = action.observation.observedAt;
      run.selected = check.selected;
      return { state };
    }
    if (type === "delivery") {
      const outcome = action.outcome;
      need(["SENT", "NOT_SENT", "UNKNOWN"].includes(outcome) &&
        (["SUBMITTING", "UNKNOWN"].includes(run.status) || (run.status === "RESERVED" && outcome === "NOT_SENT")),
      "Diese Zustellung kann nicht erneut dokumentiert werden.");
      if (outcome === "UNKNOWN") run.status = "UNKNOWN";
      else {
        run.delivery = info(action.proof, 512);
        if (outcome === "SENT") {
          run.status = "WORKING";
          run.sentAt = now;
        } else settle(run, step, now, "FAILURE", run.delivery, agent.used < lookup(pipeline.plan.agents, step.agent).budget);
      }
      transition(state, pipeline);
      return { state };
    }
    if (type === "result") {
      const outcome = action.outcome;
      need(["WORKING", "BLOCKED", "APPROVAL"].includes(run.status), "Die fachliche Quittung braucht eine bestätigte Zustellung.");
      need(["SUCCESS", "FAILURE", "BLOCKED", "APPROVAL"].includes(outcome), "Ungültiger fachlicher Zustand.");
      need(outcome !== "SUCCESS" || step.completion !== "RESPONSE", "Der vollständig beobachtete Antwortabschluss steht aus.");
      need(outcome !== "SUCCESS" || step.completion !== "APPROVAL" || run.status === "APPROVAL", "Die fachliche Freigabe steht aus.");
      need(action.output == null || outcome === "SUCCESS", "Ergebnisse brauchen einen bestätigten Erfolg.");
      need(action.failureKind == null || (outcome === "FAILURE" && ["TECHNICAL", "DOMAIN"].includes(action.failureKind)), "Ungültige Fehlerart.");
      if (action.output != null) run.output = outputFor(pipeline, step, action.output);
      settle(run, step, now, outcome, info(action.proof, 512),
        action.failureKind !== "DOMAIN" && agent.used < lookup(pipeline.plan.agents, step.agent).budget);
      transition(state, pipeline);
      return { state };
    }
    if (type === "watch") {
      const status = action.observation?.status;
      const needsProof = ["ANSWERED", "CONTEXT", "UNUSABLE"].includes(status);
      const proof = needsProof && info(action.observation.proof, 512);
      if (needsProof) need(["WORKING", "BLOCKED"].includes(run.status), "Diese Beobachtung braucht eine bestätigte Zustellung.");
      const report = watch(run, action.observation, now);
      if (proof) run.observationProof = proof;
      else delete run.observationProof;
      if (status === "ANSWERED" && step.completion === "RESPONSE") {
        if (action.output != null) run.output = outputFor(pipeline, step, action.output);
        settle(run, step, now, "SUCCESS", proof, true);
      }
      if (["DISCONNECTED", "LOGIN", "LIMIT", "UNSUPPORTED"].includes(run.technical) && agent.status !== "STOPPED") {
        if (agent.status !== "PAUSED" || agent.pauseReason) agent.pauseReason = run.technical;
        agent.status = "PAUSED";
      }
      run.recovery = report.recovery;
      transition(state, pipeline);
      return { state, ...report };
    }
    throw new Error("Unbekannte Ablaufaktion.");
  }

  function handoffSource(pipeline, action, allowReserved = false) {
    const binding = lookup(pipeline.plan.agents, action.agent);
    const agent = value(pipeline.agents, action.agent);
    const step = lookup(pipeline.plan.steps, action.step);
    const checkpoint = action.checkpoint;
    const run = current(pipeline, action.step);
    need(binding && agent?.generation === action.generation && agent.status === "PAUSED", "Pausiere zuerst die passende Chat-Generation.");
    const unsent = allowReserved && run.status === "RESERVED" && run.startedAt == null && run.sentAt == null;
    need(step?.agent === binding.id && (["WORKING", "BLOCKED"].includes(run.status) || unsent) &&
      checkpoint?.step === step.id && checkpoint.generation === agent.generation && checkpoint.ticket === run.ticket,
    "Der Checkpoint gehört nicht zum letzten bestätigten offenen Ausführungsschritt.");
    return { binding, agent, step, run, reference: info(checkpoint.reference, 512) };
  }

  function reserveHandoff(state, pipeline, action, now) {
    const { binding, agent, step, run, reference } = handoffSource(pipeline, action, true);
    need(!pendingFor(pipeline, step) || pipeline.pending?.active.includes(step.id), "Klär zuerst die vorgemerkte Änderung dieses Schritts.");
    if (pendingBootstrap(agent)) {
      const previous = agent.bootstrap;
      need(previous.sourceTicket === run.ticket && previous.generation === agent.generation &&
        previous.step === step.id && previous.checkpoint === reference, "Ein anderer Chatwechsel ist noch ungeklärt.");
      return { ticket: previous.ticket, expected: expected(state, pipeline, step), status: previous.status, existing: true };
    }
    need(agent.used < binding.budget, "Das Agentenbudget erlaubt keine weitere Chatwechsel-Zustellung.");
    consume(pipeline, binding.id);
    const ticket = JSON.stringify([pipeline.plan.id, pipeline.revision, step.id, agent.generation, binding.chatId, pipeline.sequence]);
    agent.bootstrap = {
      ticket, status: "RESERVED", attempts: 1, generation: agent.generation, step: step.id,
      reservedAgent: binding.id, reservedAt: now, scope: scope(pipeline, step).key, controlVersion: agent.controlVersion ?? 0,
      sourceTicket: run.ticket, checkpoint: reference, ...(run.status === "RESERVED" && { sourceUnsent: true }),
      ...(action.owner != null && { owner: info(action.owner, 128) })
    };
    return { ticket, expected: expected(state, pipeline, step), status: "RESERVED", existing: false };
  }

  function updateBootstrap(state, pipeline, agentId, action, now) {
    const agent = value(pipeline.agents, agentId);
    const bootstrap = agent.bootstrap;
    need(bootstrap.generation === agent.generation, "Die Chatwechsel-Generation ist veraltet.");
    if (action.type === "pipeline/begin") {
      const { step } = handoffSource(pipeline, { agent: agentId, generation: bootstrap.generation, step: bootstrap.step,
        checkpoint: { step: bootstrap.step, generation: bootstrap.generation, ticket: bootstrap.sourceTicket, reference: bootstrap.checkpoint } }, bootstrap.sourceUnsent === true);
      need(bootstrap.status === "RESERVED" && bootstrap.startedAt == null &&
        bootstrap.controlVersion === (agent.controlVersion ?? 0) && pipeline.status === "READY" && !groupPaused(pipeline, step) &&
        (!pendingFor(pipeline, step) || pipeline.pending?.active.includes(step.id)),
        "Diese Chatwechsel-Reservierung ist nicht zur Zustellung freigegeben.");
      const check = Preferences.checkDelivery({ expected: expected(state, pipeline, step), bindingKey: bootstrap.ticket,
        armedAt: bootstrap.reservedAt, observation: action.observation, now });
      need(check.ok, "Modell- und Thinking-Prüfung: " + check.reason);
      bootstrap.status = "SUBMITTING";
      bootstrap.startedAt = now;
      bootstrap.selected = check.selected;
      bootstrap.selectedAt = action.observation.observedAt;
      return;
    }
    const outcome = action.outcome;
    need(["SENT", "NOT_SENT", "UNKNOWN"].includes(outcome) &&
      (["SUBMITTING", "UNKNOWN"].includes(bootstrap.status) || (bootstrap.status === "RESERVED" && outcome === "NOT_SENT")),
    "Diese Chatwechsel-Zustellung kann nicht erneut dokumentiert werden.");
    if (outcome === "UNKNOWN") bootstrap.status = "UNKNOWN";
    else {
      bootstrap.delivery = info(action.proof, 512);
      bootstrap.status = outcome === "SENT" ? "SENT" : "FAILURE";
      if (outcome === "SENT") bootstrap.sentAt = now;
      else bootstrap.finishedAt = now;
    }
  }

  function handoff(state, pipeline, action, chatId, now) {
    const allowReserved = Boolean(action.bootstrapTicket && value(pipeline.agents, action.agent)?.bootstrap?.sourceUnsent);
    const { binding, agent, step, run, reference } = handoffSource(pipeline, action, allowReserved);
    const bootstrap = agent.bootstrap;
    if (action.resume === true) {
      need(pipeline.status === "READY" && !groupPaused(pipeline, step) &&
        action.controlVersion === (agent.controlVersion ?? 0) && bootstrap?.controlVersion === action.controlVersion,
        "Der automatische Chatwechsel wurde inzwischen pausiert oder verändert.");
    }
    if (action.bootstrapTicket != null || pendingBootstrap(agent)) {
      need(bootstrap?.ticket === action.bootstrapTicket && bootstrap.status === "SENT" &&
        bootstrap.sourceTicket === run.ticket && bootstrap.generation === agent.generation &&
        bootstrap.step === step.id && bootstrap.checkpoint === reference,
      "Der Chatwechsel braucht die bestätigte Zustellung seiner eigenen Vorbereitung.");
    }
    const next = chatId(action.url, pipeline.plan.projectUrl);
    need(next !== binding.chatId, "Der Ersatzchat braucht eine neue stabile Adresse.");
    const replacement = { ...binding, url: action.url, chatId: next };
    const updated = { ...pipeline.plan, agents: pipeline.plan.agents.map(entry => entry === binding ? replacement : entry) };
    routeAvailable(state, updated, pipeline);
    pipeline.retired.push(binding.chatId);
    pipeline.plan = updated;
    pipeline.revision += 1;
    if (pipeline.pending && !pipeline.pending.issue && pipeline.pending.revision === pipeline.revision - 1) {
      pipeline.pending.revision = pipeline.revision;
      pipeline.pending.plan.agents = pipeline.pending.plan.agents.map(entry =>
        entry.id === binding.id ? { ...entry, url: action.url, chatId: next } : entry);
    }
    agent.generation += 1;
    run.checkpoint = reference;
    if (action.bootstrapTicket) {
      bootstrap.status = "COMPLETE";
      bootstrap.finishedAt = now;
    }
    run.status = "WAITING";
    delete run.ticket;
    if (action.resume === true) {
      agent.status = "READY";
      agent.controlVersion = (agent.controlVersion ?? 0) + 1;
      delete agent.pauseReason;
    }
    return { generation: agent.generation };
  }

  function watch(run, observation, now) {
    const phaseAt = Math.max(run.reservedAt, run.startedAt ?? 0, run.sentAt ?? 0, run.finishedAt ?? 0);
    need(active.has(run.status) && observations.has(observation?.status) &&
      Number.isSafeInteger(observation.observedAt) && observation.observedAt <= now &&
      observation.observedAt >= phaseAt && observation.observedAt >= (run.observedAt ?? 0) &&
      (observation.observedAt !== run.observedAt || observation.status === run.technical) && now - observation.observedAt <= 15000,
    "Die technische Beobachtung ist veraltet oder unbekannt.");
    run.observedAt = observation.observedAt;
    run.technical = observation.status;
    if (run.status === "SUBMITTING" && (observation.status === "INTERRUPTED" || observation.status === "DISCONNECTED")) run.status = "UNKNOWN";
    const safeToReviewReload = run.status === "RESERVED" && observation.status === "HUNG" &&
      observation.quietSince >= run.reservedAt && Lifecycle.canAutomaticRefresh({
        hydrated: observation.hydrated === true, composerBusy: observation.composerEmpty !== true,
        generating: observation.generating !== false, lastDomActivityAt: observation.quietSince, now
      });
    let recovery = "OBSERVE";
    if (["CONTEXT", "UNUSABLE"].includes(observation.status)) recovery = "PREPARE_HANDOFF";
    else if (["SUBMITTING", "UNKNOWN"].includes(run.status)) recovery = "RECONCILE";
    else if (safeToReviewReload) recovery = "CONFIRM_RELOAD";
    return { recovery };
  }

  return Object.freeze({ apply, canCopy });
});
