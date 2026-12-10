((root, factory) => {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./preferences.js"), require("../lifecycle.js"), require("./browser-binding.js"));
  } else {
    root.YOLOPipeline = factory(root.YOLOOrchestratorPreferences, root.YOLOLifecycle, root.YOLOStudioBinding);
  }
})(globalThis, (Preferences, Lifecycle, Binding) => {
  "use strict";

  const rootGroup = "$workflow";
  const historyLimit = 200;
  const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
  const active = new Set(["RESERVED", "SUBMITTING", "UNKNOWN", "WORKING", "APPROVAL", "BLOCKED", "OBSERVING"]);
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

  function need(condition, message, code, path) {
    if (!condition) throw Object.assign(new Error(message), { code, path });
  }

  function at(path, operation, code = "INVALID_PLAN") {
    try { return operation(); } catch (error) {
      error.path ??= path;
      error.code ??= code;
      throw error;
    }
  }

  function positive(n) {
    return Number.isSafeInteger(n) && n > 0;
  }

  function milliseconds(value) {
    need(Number.isSafeInteger(value) && value >= 0, "Ungültige Zeitdauer oder Zeitüberschreitung.");
    return value;
  }

  const after = (time, delay = 0) => milliseconds(time + delay);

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

  function preferenceLayer(raw, path = "preferences") {
    try { return Preferences.normalize(raw); } catch (error) {
      error.path = path + (error.path ? "." + error.path : "");
      throw error;
    }
  }

  function executionMode(raw, path = "execution") {
    try { return Preferences.normalize({ execution: raw }).execution; } catch (error) {
      error.path = path;
      throw error;
    }
  }

  function settingsFor(plan, step, state = {}) {
    const agent = lookup(plan.agents, step.agent);
    return Preferences.resolve({
      global: state.preferences,
      project: Preferences.normalize(plan.preferences, { execution: plan.execution }),
      groups: ancestry(plan, step.group).reverse().map(group => Preferences.normalize(
        value(plan.groupPreferences ?? {}, group), { execution: value(plan.groupExecution ?? {}, group) })),
      agent: Preferences.normalize(agent.preferences, { execution: agent.execution }),
      task: Preferences.normalize(step.preferences, { execution: step.execution, delayMs: step.delayMs }),
      locked: [plan.lockedPreferences, state.lockedPreferences]
    });
  }

  function repeatCount(raw = 1) {
    need(raw === null || positive(raw), "Ein Arbeitszyklus braucht eine positive Wiederholungsgrenze oder ausdrücklich null.");
    return raw;
  }

  const repeats = limit => limit === null || limit > 1;
  const belowLimit = (used, limit) => limit === null || used < limit;
  const withinLimit = (used, limit) => limit === null || used <= limit;
  const limitWithin = (next, previous) => previous === null || (next !== null && next <= previous);
  const stepRepeat = step => step.repeat === undefined ? 1 : step.repeat;
  const hasBudget = (pipeline, agentId) => belowLimit(value(pipeline.agents, agentId).used, lookup(pipeline.plan.agents, agentId).budget);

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

  function targetBinding(entry, projectUrl, chatId, previous, path) {
    let target = entry.target ?? { kind: "EXISTING", url: entry.url };
    // Existing editor callers still edit url; an explicit target edit wins over that projection.
    if (target.kind === "EXISTING" && previous?.target && equal(target, previous.target) && entry.url != null && entry.url !== previous.url) {
      target = { kind: "EXISTING", url: entry.url };
    }
    need(target && typeof target === "object" && !Array.isArray(target) && ["EXISTING", "NEW"].includes(target.kind),
      "Ein bestehendes oder neues Chatziel ist erforderlich.", "INVALID_TARGET", path + ".target");
    let binding = entry.binding;
    if (previous && !equal(target, previous.target) && equal(binding, previous.binding)) binding = undefined;
    if (target.kind === "EXISTING") {
      at(path + ".target.url", () => chatId(target.url, projectUrl), "INVALID_TARGET");
      target = { kind: "EXISTING", url: target.url };
      binding ??= { url: target.url };
      need(binding.url === target.url, "Chatziel und Chatbindung widersprechen sich.", "INVALID_BINDING", path + ".binding.url");
    } else {
      need(!(target.projectUrl != null && target.projectName != null) && !(projectUrl && target.projectName != null) &&
        (!projectUrl || target.projectUrl == null || projectUrl === target.projectUrl),
      "Wähle ein vorhandenes oder ein neu anzulegendes Projekt.", "CONFLICTING_PROJECT", path + ".target");
      target = { kind: "NEW",
        ...(target.projectUrl != null && { projectUrl: target.projectUrl }),
        ...(target.projectName != null && { projectName: at(path + ".target.projectName", () => info(target.projectName, 100), "INVALID_TARGET") }) };
      if (target.projectUrl != null) at(path + ".target.projectUrl", () => chatId("https://chatgpt.com/c/workflow-validation", target.projectUrl), "INVALID_TARGET");
    }
    const nativeProjectUrl = target.projectUrl ?? projectUrl ?? (target.projectName ? binding?.projectUrl : undefined);
    const normalized = {};
    if (binding != null) {
      need(typeof binding === "object" && !Array.isArray(binding), "Ungültige technische Chatbindung.", "INVALID_BINDING", path + ".binding");
      if (Object.hasOwn(binding, "url") && binding.url != null) {
        at(path + ".binding.url", () => chatId(binding.url, nativeProjectUrl), "INVALID_BINDING");
        normalized.url = binding.url;
      }
      if (Object.hasOwn(binding, "tabId") && binding.tabId != null) {
        need(Number.isSafeInteger(binding.tabId) && binding.tabId >= 0, "Ungültige Tabkennung.", "INVALID_BINDING", path + ".binding.tabId");
        normalized.tabId = binding.tabId;
      }
      for (const key of ["documentId", "visitId"]) {
        if (Object.hasOwn(binding, key) && binding[key] != null) normalized[key] = at(path + ".binding." + key, () => info(binding[key], 256), "INVALID_BINDING");
      }
    }
    for (const key of ["documentUrl", "projectUrl", "chatType"]) {
      if (binding?.[key] == null) continue;
      if (key === "chatType") need(["REGULAR", "TEMPORARY"].includes(binding[key]), "Unbekannter Chattyp.", "INVALID_BINDING", path + ".binding.chatType");
      else {
        const parsed = Binding.parse(binding[key]);
        need(parsed && !parsed.chat && (key === "projectUrl" ? parsed.project && /\/project$/.test(parsed.canonical) :
          parsed.project || parsed.canonical === "https://chatgpt.com"), "Ungültige native Zieladresse.", "INVALID_BINDING", path + ".binding." + key);
      }
      normalized[key] = binding[key];
    }
    if (normalized.projectUrl) need(Binding.parse(normalized.projectUrl)?.project === Binding.parse(nativeProjectUrl)?.project,
      "Das gebundene Projekt stimmt nicht mit dem Ziel überein.", "INVALID_BINDING", path + ".binding.projectUrl");
    if (target.projectName && (normalized.url || normalized.documentUrl)) need(normalized.projectUrl,
      "Das angelegte Projekt braucht eine beobachtete Identität.", "INVALID_BINDING", path + ".binding.projectUrl");
    if (normalized.documentUrl) need(Number.isSafeInteger(normalized.tabId) && normalized.documentId && normalized.visitId &&
      Binding.parse(normalized.documentUrl)?.project === (Binding.parse(nativeProjectUrl)?.project ?? null),
      "Die native Bindung braucht Tab, Dokument, Besuch und passendes Projekt.", "INVALID_BINDING", path + ".binding");
    if (normalized.chatType === "TEMPORARY") need(!normalized.url, "Temporäre Chats haben keine dauerhafte URL.", "INVALID_BINDING", path + ".binding.url");
    return { target, ...(Object.keys(normalized).length && { binding: normalized }),
      ...(normalized.url && { url: normalized.url, chatId: chatId(normalized.url, nativeProjectUrl) }) };
  }

  function edges(raw) {
    return list(raw).map(edge => {
      const on = edge.on ?? "SUCCESS";
      need(["SUCCESS", "FAILURE", "DONE", "RESULT"].includes(on) &&
        (edge.step != null) !== (edge.group != null), "Ungültige Abhängigkeitsbedingung.");
      need(edge.resultStep == null || (edge.group != null && on === "RESULT"), "Ungültiger Gruppen-Ergebnisschritt.");
      return { ...(edge.step != null ? { step: id(edge.step) } : { group: id(edge.group) }), on,
        ...(on === "RESULT" && { equals: info(edge.equals, 120), ...(edge.group != null && { resultStep: id(edge.resultStep) }) }) };
    });
  }

  function normalize(config, chatId, state = {}) {
    need(config && typeof config === "object" && !Array.isArray(config), "Ein Ablaufplan ist erforderlich.");
    const projectUrl = config.projectUrl ?? null;
    if (projectUrl != null) at("projectUrl", () => chatId("https://chatgpt.com/c/workflow-validation", projectUrl), "INVALID_TARGET");
    const concurrency = config.concurrency ?? null;
    need(concurrency === null || positive(concurrency), "Die Parallelität braucht eine positive Ganzzahl oder null.", "INVALID_PLAN", "concurrency");
    const previous = state.pipelines?.find(pipeline => pipeline.plan.id === config.id)?.plan;
    const agents = at("agents", () => list(config.agents).map((entry, index) => at(`agents[${index}]`, () => {
      need(entry && typeof entry === "object" && (entry.budget == null || positive(entry.budget)), "Ein positives, genehmigtes Agentenbudget oder null ist erforderlich.");
      return {
        id: id(entry.id), name: info(entry.name ?? entry.id, 100),
        ...targetBinding(entry, projectUrl, chatId, previous && lookup(previous.agents, entry.id), `agents[${index}]`),
        budget: entry.budget ?? null, ...(entry.execution != null && { execution: executionMode(entry.execution, `agents[${index}].execution`) }),
        permissions: unique(list(entry.permissions).map(id)), preferences: preferenceLayer(entry.preferences, `agents[${index}].preferences`)
      };
    })));
    at("agents", () => unique(agents.map(agent => agent.id)));
    const templates = at("templates", () => Object.fromEntries(Object.entries(config.templates ?? {}).map(([key, text]) => [id(key), info(text, 12000)])));
    const groupParents = at("groupParents", () => Object.fromEntries(Object.entries(config.groupParents ?? {}).map(([group, parent]) => [id(group), id(parent)])));
    const steps = at("steps", () => list(config.steps).map((entry, index) => at(`steps[${index}]`, () => {
      need(entry && lookup(agents, entry.agent), "Ungültige Chat-Zuordnung für einen Schritt.");
      const source = entry.source ?? "MANUAL";
      const completion = entry.completion ?? "RESULT";
      const maxAttempts = entry.maxAttempts ?? 1;
      need(["MANUAL", "AI"].includes(source) && ["RESULT", "APPROVAL", "RESPONSE"].includes(completion) && positive(maxAttempts),
        "Ungültiger Ausführungsmodus, Abschluss oder Versuchszähler.");
      const action = entry.action ?? "SEND";
      const observeWhen = entry.observeWhen ?? "NEXT_COMPLETED";
      need(["SEND", "OBSERVE"].includes(action) && ["NEXT_COMPLETED", "CURRENT_COMPLETED"].includes(observeWhen) &&
        (action === "OBSERVE" || entry.observeWhen == null), "Ungültige Schrittaktion oder Antwortauswahl.", "INVALID_ACTION", `steps[${index}].action`);
      need(action !== "OBSERVE" || lookup(agents, entry.agent).binding,
        "Beobachtung braucht eine bestehende Chatbindung.", "OBSERVE_REQUIRES_BINDING", `steps[${index}].agent`);
      const promptSources = list(entry.promptSources).map(promptSource);
      const join = entry.join ?? "ALL";
      const priority = entry.priority ?? 0;
      need(["ALL", "ANY"].includes(join) && Number.isSafeInteger(priority), "Ungültige Zusammenführung oder Priorität.");
      need(action === "OBSERVE" || entry.prompt != null || entry.reference != null || promptSources.length,
        "Prompt oder Auftragsreferenz fehlt.", "MISSING_SOURCE", `steps[${index}].prompt`);
      return {
        id: id(entry.id), agent: entry.agent, group: id(entry.group ?? "default"),
        source, completion, maxAttempts, action, ...(action === "OBSERVE" && { observeWhen }),
        ...(entry.execution != null && { execution: executionMode(entry.execution, `steps[${index}].execution`) }),
        ...(entry.join != null && { join }),
        ...(entry.priority != null && { priority }),
        ...(entry.delayMs != null && { delayMs: milliseconds(entry.delayMs) }),
        ...(entry.repeat !== undefined && { repeat: repeatCount(entry.repeat) }),
        ...(entry.repeatWhile != null && { repeatWhile: info(entry.repeatWhile, 120) }),
        ...(entry.title != null && { title: info(entry.title, 160) }),
        ...(entry.prompt != null && { prompt: info(entry.prompt, 12000) }),
        ...(entry.reference != null && { reference: info(entry.reference, 512) }),
        ...(promptSources.length && { promptSources }),
        ...(entry.variables != null && { variables: variables(entry.variables) }),
        permissions: unique(list(entry.permissions).map(id)),
        needs: edges(entry.needs),
        events: unique(list(entry.events).map(id)), resources: unique(list(entry.resources).map(id)),
        preferences: preferenceLayer(entry.preferences, `steps[${index}].preferences`)
      };
    })));
    at("steps", () => unique(steps.map(step => step.id)));
    at("groupParents", () => Object.keys(groupParents).forEach(group => ancestry({ groupParents }, group)), "GROUP_CYCLE");
    const descendants = at("groupParents", () => new Map(steps.map(step => [step.id, ancestry({ groupParents }, step.group)])), "GROUP_CYCLE");
    const groupExists = group => [...descendants.values()].some(groups => groups.includes(group));
    need(Object.keys(groupParents).every(groupExists), "Verschachtelung einer unbekannten Gruppe.", "INVALID_PLAN", "groupParents");
    const groupValues = (field, normalizeValue) => at(field, () => Object.fromEntries(Object.entries(config[field] ?? {}).map(([group, raw]) => {
      need(groupExists(group), "Unbekannte Gruppe.");
      return [id(group), normalizeValue(raw, group)];
    }).filter(([, value]) => value !== undefined)));
    const groupRepeats = groupValues("groupRepeats", repeatCount);
    const groupPreferences = groupValues("groupPreferences", (raw, group) => preferenceLayer(raw, "groupPreferences." + group));
    const groupExecution = groupValues("groupExecution", (raw, group) => executionMode(raw, "groupExecution." + group));
    const groupRepeatWhile = groupValues("groupRepeatWhile", (rule, group) => {
      need((value(groupRepeats, group) === null || positive(value(groupRepeats, group))) && descendants.get(rule?.step)?.includes(group), "Ungültige Gruppen-Wiederholungsbedingung.");
      return { step: id(rule.step), equals: info(rule.equals, 120) };
    });
    const groupTriggers = groupValues("groupTriggers", rule => {
      need(rule && ["ALL", "ANY"].includes(rule.join ?? "ALL"), "Ungültiger Gruppen-Auslöser.");
      return { needs: edges(rule.needs), join: rule.join ?? "ALL", delayMs: milliseconds(rule.delayMs ?? 0) };
    });
    const visited = new Map();
    const stepsById = new Map(steps.map(step => [step.id, step]));
    function sources(edge, path) {
      if (edge.step) return [edge.step];
      need(groupExists(edge.group), "Unbekannte Gruppen-Abhängigkeit.", "UNKNOWN_DEPENDENCY", path);
      need(edge.on !== "RESULT" || descendants.get(edge.resultStep)?.includes(edge.group),
        "Das Gruppenergebnis braucht einen zugehörigen Ergebnisschritt.", "UNKNOWN_DEPENDENCY", path);
      return steps.filter(step => descendants.get(step.id).includes(edge.group)).map(step => step.id);
    }
    function validateEdges(links, path) {
      at(path, () => unique(links.map(edge => edge.step ? "step:" + edge.step : "group:" + edge.group)));
      return links.flatMap(edge => sources(edge, path));
    }
    function validateStep(step) {
      const path = `steps[${steps.indexOf(step)}]`;
      const status = visited.get(step.id);
      need(status !== "visiting", "Zyklus in den Schritt-Abhängigkeiten.", "DEPENDENCY_CYCLE", path + ".needs");
      if (status === "done") return;
      visited.set(step.id, "visiting");
      need(step.permissions.every(permission => lookup(agents, step.agent).permissions.includes(permission)),
        "Ein Schritt überschreitet die Berechtigungen seiner Chatbindung.", "PERMISSION_EXCEEDED", path + ".permissions");
      const dependencies = validateEdges(step.needs, path + ".needs");
      for (const group of descendants.get(step.id)) {
        dependencies.push(...validateEdges(value(groupTriggers, group)?.needs ?? [], "groupTriggers." + group + ".needs"));
      }
      const inputs = (step.promptSources ?? []).filter(source => source.type === "RESULT").map(source => source.step);
      for (const source of step.promptSources ?? []) {
        need(source.type !== "TEMPLATE" || (source.pipeline && source.pipeline !== config.id) || Object.hasOwn(templates, source.template),
          "Unbekannte Prompt-Vorlage.", "UNKNOWN_TEMPLATE", path + ".promptSources");
      }
      for (const input of new Set([...dependencies, ...inputs])) {
        const previous = stepsById.get(input);
        need(previous, "Unbekannte Abhängigkeit oder Prompt-Quelle.", "UNKNOWN_DEPENDENCY", path + (inputs.includes(input) ? ".promptSources" : ".needs"));
        validateStep(previous);
        for (const group of descendants.get(input)) {
          if (repeats(value(groupRepeats, group)) && !descendants.get(step.id).includes(group)) {
            steps.filter(member => descendants.get(member.id).includes(group)).forEach(validateStep);
          }
        }
      }
      visited.set(step.id, "done");
    }
    steps.forEach(validateStep);
    const groupLimits = groupValues("groupLimits", limit => {
      need(limit === null || positive(limit), "Ungültige Gruppenparallelität.");
      return limit;
    });
    const plan = {
      id: id(config.id), name: info(config.name ?? config.id, 100), projectUrl, concurrency, groupLimits, agents, steps,
      templates, groupParents, groupRepeats, groupPreferences, groupRepeatWhile, groupExecution, groupTriggers,
      ...(config.schedule != null && { schedule: at("schedule", () => {
        const startAt = milliseconds(config.schedule.startAt);
        if (config.schedule.intervalMs == null) return { startAt };
        need(positive(config.schedule.intervalMs), "Ungültiges Zeitintervall.");
        after(startAt, config.schedule.intervalMs);
        return { startAt, intervalMs: config.schedule.intervalMs };
      }) }),
      ...(config.repeat !== undefined && { repeat: repeatCount(config.repeat) }),
      ...(config.repeatWhile != null && { repeatWhile: at("repeatWhile", () => {
        need(stepsById.has(config.repeatWhile.step), "Ungültige Workflow-Wiederholungsbedingung.");
        return { step: id(config.repeatWhile.step), equals: info(config.repeatWhile.equals, 120) };
      }) }),
      ...(config.execution != null && { execution: executionMode(config.execution) }),
      ...(config.variables != null && { variables: variables(config.variables) }),
      preferences: preferenceLayer(config.preferences), lockedPreferences: preferenceLayer(config.lockedPreferences, "lockedPreferences"),
      ...(config.reference != null && { reference: info(config.reference, 512) })
    };
    steps.forEach((step, index) => {
      const settings = settingsFor(plan, step, state);
      need(settings.approval.mode !== "DELEGATE" || lookup(agents, settings.approval.agentId),
        "Die Freigabeweiterleitung braucht einen vorhandenen Agenten.", "MISSING_DELEGATE", `steps[${index}].preferences.approval.agentId`);
      const agent = lookup(agents, step.agent);
      need(agent.target.kind !== "NEW" || settings.chatType !== "TEMPORARY" || !agent.binding?.url,
        "Ein temporärer Chat darf keine dauerhafte Gesprächsadresse speichern.", "INVALID_BINDING", `agents[${agents.indexOf(agent)}].binding.url`);
    });
    return plan;
  }

  function migrate(state, chatId) {
    if (state.automation != null) need(typeof state.automation.stopped === "boolean" &&
      Number.isSafeInteger(state.automation.version) && state.automation.version >= 0, "Ungültige globale Ausführungssteuerung.", "INVALID_CONTROL", "automation");
    for (const key of ["preferences", "lockedPreferences"]) {
      if (Object.hasOwn(state, key)) state[key] = preferenceLayer(state[key], key);
    }
    for (const pipeline of state.pipelines ?? []) {
      pipeline.plan = normalize(pipeline.plan, chatId, state);
      pipeline.history = (pipeline.history ?? []).map(plan => normalize(plan, chatId));
      if (pipeline.pending) pipeline.pending.plan = normalize(pipeline.pending.plan, chatId, state);
      compactHistory(pipeline);
    }
  }

  function validate(state, config, chatId) {
    try {
      const plan = normalize(config, chatId, state);
      routeAvailable(state, plan, state.pipelines?.find(pipeline => pipeline.plan.id === plan.id));
      return plan.agents.map((agent, index) => ({
        code: agent.target.kind === "NEW" && !agent.binding ? "CHAT_CREATION_PENDING" : "CHAT_AVAILABILITY_PENDING",
        path: `agents[${index}].target`, severity: "PENDING",
        message: agent.target.kind === "NEW" && !agent.binding ? "Dieser Chat wird erst beim Start erstellt." : "Die Verfügbarkeit der Chatbindung wird beim Start geprüft."
      }));
    } catch (error) {
      return [{ code: error.code ?? "INVALID_PLAN", path: error.path ?? "$", message: error.message, severity: "ERROR" }];
    }
  }

  const unsent = run => run.status === "RESERVED" && run.startedAt == null && run.sentAt == null;
  const suspended = run => run.suspended === true && unsent(run);

  function liveRuns(pipeline) {
    return pipeline.plan.steps.filter(step => active.has(current(pipeline, step.id).status) && !suspended(current(pipeline, step.id)));
  }

  const nativeIdentity = binding => ["tabId", "documentId", "visitId"].map(key => binding?.[key] ?? null);
  // Missing components do not establish independence; authorization must read back every known component.
  const compatibleIdentity = (before, after, required = false) => before.every((part, index) =>
    part === null || (!required && after[index] === null) || part === after[index]);

  function conflictingResource(before, after) {
    if (before === after) return true;
    if (!before.startsWith('["DOCUMENT",') || !after.startsWith('["DOCUMENT",')) return false;
    return compatibleIdentity(JSON.parse(before).slice(1), JSON.parse(after).slice(1));
  }

  function physicalKey(pipeline, agent) {
    if (agent.chatId) return JSON.stringify(["CHAT", agent.chatId]);
    const binding = agent.binding;
    if (binding?.documentId || binding?.visitId) return JSON.stringify(["DOCUMENT", ...nativeIdentity(binding)]);
    return JSON.stringify(["NEW", pipeline.plan.id, agent.id]);
  }

  function sendIdentity(pipeline, agent) {
    return agent?.chatId ?? (agent?.target.kind === "NEW" && agent.binding?.documentUrl ?
      physicalKey(pipeline, { ...agent, chatId: undefined }) : undefined);
  }

  function matchesSendIdentity(pipeline, agent, identity) {
    // Keep an already-issued document ticket after its matching native receipt adds the durable URL.
    return identity === sendIdentity(pipeline, agent) || Boolean(agent?.target.kind === "NEW" && agent.binding?.documentUrl &&
      identity === physicalKey(pipeline, { ...agent, chatId: undefined }));
  }

  function physicalResources(pipeline, agent) {
    const keys = [physicalKey(pipeline, agent)];
    // Keep the observed document claimed when a new chat receives its durable URL.
    if (agent.chatId && (agent.binding?.documentId || agent.binding?.visitId)) keys.push(physicalKey(pipeline, { ...agent, chatId: undefined }));
    return keys;
  }

  function resources(pipeline, step) {
    return [...(step.action === "SEND" ? physicalResources(pipeline, lookup(pipeline.plan.agents, step.agent)) : []), ...step.resources];
  }

  function creationResources(pipeline, agentId, creation = value(pipeline.agents, agentId).creation) {
    const step = lookup(pipeline.plan.steps, creation.step);
    return [JSON.stringify(["NEW", pipeline.plan.id, agentId]),
      ...(nativeIdentity(creation).some(part => part != null) ? [JSON.stringify(["DOCUMENT", ...nativeIdentity(creation)])] : []),
      ...(step?.resources ?? [])];
  }

  function claims(pipelines) {
    return pipelines.flatMap(pipeline => [
      ...liveRuns(pipeline).map(step => ({
        ticket: current(pipeline, step.id).ticket ?? current(pipeline, step.id).observationTicket, resources: resources(pipeline, step)
      })),
      ...Object.entries(pipeline.agents).flatMap(([agentId, agent]) => agent.creation ? [{
        ticket: agent.creation.id, resources: creationResources(pipeline, agentId)
      }] : []),
      ...Object.entries(pipeline.agents).flatMap(([agentId, agent]) => pendingBootstrap(agent) ? [{
        ticket: agent.bootstrap.ticket,
        resources: agent.bootstrap.destination ? physicalResources(pipeline, { id: agentId, ...agent.bootstrap.destination }) :
          [JSON.stringify(["HANDOFF", pipeline.plan.id, agentId, agent.bootstrap.generation])]
      }] : [])
    ]);
  }

  function resourcesAvailable(state, needed, ticket) {
    return !claims(state.pipelines ?? []).some(claim => claim.ticket !== ticket &&
      claim.resources.some(key => needed.some(other => conflictingResource(key, other))));
  }

  function ownsSend(state, pipeline, step, run) {
    return !suspended(run) && resourcesAvailable(state, resources(pipeline, step), run.ticket);
  }

  function destinationBinding(pipeline, agentId, raw, chatId, completed = false) {
    const source = lookup(pipeline.plan.agents, agentId);
    const projectUrl = source?.binding?.projectUrl ?? source?.target.projectUrl ?? pipeline.plan.projectUrl;
    const url = raw?.conversationUrl;
    const durable = typeof url === "string" && url.includes("/c/");
    if (url != null && !durable) need(projectUrl ? [projectUrl, projectUrl.replace(/\/project$/, "")].includes(url) :
      ["https://chatgpt.com", "https://chatgpt.com/"].includes(url), "Ungültiges Chatwechsel-Ziel.");
    const { binding, chatId: identity } = targetBinding({ target: { kind: "NEW" }, binding: {
      ...(durable && { url }), ...Object.fromEntries(["tabId", "documentId", "visitId"]
        .filter(key => raw?.[key] != null).map(key => [key, raw[key]]))
    } }, projectUrl, chatId, null, "destination");
    if (!binding) return undefined;
    need(completed || !identity || identity !== source?.chatId, "Der Ersatzchat braucht eine neue Chatidentität.");
    return { binding, ...(identity && { chatId: identity }), ...(!durable && url != null && { documentUrl: url }) };
  }

  function claimDestination(state, pipeline, agentId, raw, chatId) {
    const bootstrap = value(pipeline.agents, agentId).bootstrap;
    const before = bootstrap.destination;
    if (!raw || !["conversationUrl", "tabId", "documentId", "visitId"].some(key => raw[key] != null)) return before;
    const next = destinationBinding(pipeline, agentId, { ...before?.binding,
      conversationUrl: before?.binding.url ?? before?.documentUrl,
      ...Object.fromEntries(["conversationUrl", "tabId", "documentId", "visitId"].filter(key => raw[key] != null).map(key => [key, raw[key]])) }, chatId);
    need(!before?.chatId || next?.chatId === before.chatId, "Das beobachtete Chatwechsel-Ziel ist veraltet.");
    need(compatibleIdentity(nativeIdentity(before?.binding), nativeIdentity(raw)), "Das Chatwechsel-Dokument oder sein Besuch ist veraltet.");
    if (next) need(resourcesAvailable(state, physicalResources(pipeline, { id: agentId, ...next }), bootstrap.ticket),
      "Der Zielchat des Chatwechsels ist bereits reserviert.");
    return next;
  }

  function canSendBootstrap(state, pipeline, agentId, observed) {
    const bootstrap = value(pipeline.agents, agentId)?.bootstrap;
    const destination = bootstrap?.destination;
    const binding = destination?.binding;
    if (!binding || !canHandoff(state, pipeline, lookup(pipeline.plan.steps, bootstrap.step)) || bootstrap.status !== "SUBMITTING" ||
      bootstrap.sendControlKey !== controlKey(state, pipeline, lookup(pipeline.plan.steps, bootstrap.step))) return false;
    const matches = destination.chatId ? binding.url === observed?.conversationUrl :
      Number.isSafeInteger(binding.tabId) && Boolean(binding.documentId) && binding.tabId === observed?.tabId &&
      binding.documentId === observed?.documentId && destination.documentUrl === observed?.conversationUrl;
    return matches && compatibleIdentity(nativeIdentity(binding), nativeIdentity(observed), true) &&
      resourcesAvailable(state, physicalResources(pipeline, { id: agentId, ...destination }), bootstrap.ticket);
  }

  function capacityReason(pipeline, step, inProgress = liveRuns(pipeline)) {
    const preparing = Object.values(pipeline.agents).flatMap(agent => agent.creation && agent.creation.step !== step.id ?
      [lookup(pipeline.plan.steps, agent.creation.step)].filter(Boolean) : []);
    const capacity = [...inProgress.filter(other => !["BLOCKED", "APPROVAL"].includes(current(pipeline, other.id).status)), ...preparing];
    if (!belowLimit(capacity.length, pipeline.plan.concurrency)) return "Projektparallelität ausgeschöpft.";
    if (ancestry(pipeline.plan, step.group).some(group => !belowLimit(
      capacity.filter(other => ancestry(pipeline.plan, other.group).includes(group)).length,
      value(pipeline.plan.groupLimits, group) ?? null))) return "Gruppenparallelität ausgeschöpft.";
    return "";
  }

  function refreshClaims(state, pipeline) {
    for (const step of pipeline.plan.steps) {
      const run = current(pipeline, step.id);
      if (!unsent(run)) continue;
      if (!maySend(state, pipeline, step)) run.suspended = true;
      else if (suspended(run) && !capacityReason(pipeline, step) && reservationRevision(pipeline, step, run) && currentInputs(state, pipeline, step, run) &&
        resourcesAvailable(state, resources(pipeline, step), run.ticket)) delete run.suspended;
    }
  }

  function cancelObservations(pipeline, matches = () => true) {
    for (const step of pipeline.plan.steps) {
      const run = current(pipeline, step.id);
      if (run.status !== "OBSERVING" || !matches(step)) continue;
      run.status = "WAITING";
      archiveRun(pipeline, step);
    }
  }

  function pauseAll(state) {
    for (const pipeline of state.pipelines ?? []) {
      pipeline.controlVersion = after(pipeline.controlVersion ?? 0, 1);
      if (pipeline.status !== "STOPPED") pipeline.status = "PAUSED";
      if (pipeline.schedule) pipeline.schedule.enabled = false;
      refreshClaims(state, pipeline);
      cancelObservations(pipeline);
    }
  }

  function routeAvailable(state, plans, except) {
    const occupied = new Set(state.projects.flatMap(project => project.roles.flatMap(role => [
      ...(role.conversation_url ? [role.conversation_url.split("/").at(-1)] : []), ...role.retired
    ])));
    need(plans.agents.every(agent => !agent.chatId || (!occupied.has(agent.chatId) && !except?.retired.includes(agent.chatId))),
      "Dieser Chat ist bereits gebunden oder wurde abgelöst.");
  }

  function expected(state, pipeline, step) {
    return settingsFor(pipeline.plan, step, state);
  }

  const iteration = (pipeline, step) => value(pipeline.iterations ?? {}, step.id) ?? 1;
  const iterationRound = (pipeline, step) => iteration(pipeline, step) - (value(pipeline.iterationStarts ?? {}, step.id) ?? 1) + 1;
  const cycle = (pipeline, group) => value(pipeline.cycles ?? {}, group) ?? 1;
  const repeatLimit = (pipeline, group) => group === rootGroup ? stepRepeat(pipeline.plan) : repeatCount(value(pipeline.plan.groupRepeats ?? {}, group));
  const cycleKey = key => key === rootGroup ? key : id(key);
  const scopeGroups = (pipeline, step) => [...ancestry(pipeline.plan, step.group),
    ...(pipeline.plan.schedule || repeats(stepRepeat(pipeline.plan)) || cycle(pipeline, rootGroup) > 1 ? [rootGroup] : [])];
  const groupPaused = (pipeline, step) => ancestry(pipeline.plan, step.group).some(group => value(pipeline.groups, group));
  const pendingFor = (pipeline, step) => !pipeline.pending?.issue && pipeline.pending?.blocked.includes(step.id) &&
    !(current(pipeline, step.id).checkpoint && pipeline.pending.active.includes(step.id));
  const handoffPendingFor = (pipeline, step) => {
    const agent = value(pipeline.agents, step.agent);
    return pendingBootstrap(agent) && agent.bootstrap.step === step.id;
  };
  const hasSendBinding = (pipeline, step) => step?.action === "SEND" && Boolean(sendIdentity(pipeline, lookup(pipeline.plan.agents, step.agent)));
  const inScope = (pipeline, step) => Boolean(step) && (pipeline.execution?.stepIds == null || pipeline.execution.stepIds.includes(step.id));
  const controlsAllow = (state, pipeline, step) => !state.automation?.stopped && inScope(pipeline, step) &&
    pipeline.status === "READY" && !groupPaused(pipeline, step) && !value(pipeline.stepControls ?? {}, step.id);
  const mayAct = (state, pipeline, step) => controlsAllow(state, pipeline, step) &&
    value(pipeline.agents, step.agent).status === "READY" && !pendingBootstrap(value(pipeline.agents, step.agent)) && !pendingFor(pipeline, step);

  // A correlated native operation must retain the authority it started with across awaits.
  // This also supports target preparation before a SEND reservation exists.
  function controlKey(state, pipeline, step) {
    if (!step || !lookup(pipeline.plan.steps, step.id)) return null;
    const agent = value(pipeline.agents, step.agent);
    const binding = lookup(pipeline.plan.agents, step.agent);
    const nativeBinding = binding.target.kind === "NEW" && binding.binding?.documentUrl ?
      Object.fromEntries(Object.entries(binding.binding).filter(([key]) => key !== "url")) : binding.binding;
    return JSON.stringify([pipeline.plan.id, step.id, state.automation?.version ?? 0, pipeline.controlVersion ?? 0,
      ancestry(pipeline.plan, step.group).map(group => [group, value(pipeline.groupControlVersions ?? {}, group) ?? 0]),
      value(pipeline.stepControlVersions ?? {}, step.id) ?? 0, agent.generation, agent.controlVersion ?? 0,
      pipeline.revision, scope(pipeline, step).key, binding.target, nativeBinding, expected(state, pipeline, step)]);
  }

  function canHandoff(state, pipeline, step) {
    return controlsAllow(state, pipeline, step) && (!pendingFor(pipeline, step) || pipeline.pending?.active.includes(step.id));
  }
  const maySend = (state, pipeline, step) => hasSendBinding(pipeline, step) && mayAct(state, pipeline, step);

  function scope(pipeline, step) {
    const groups = scopeGroups(pipeline, step);
    return {
      key: JSON.stringify([pipeline.plan.id, step.id, groups.map(group => [group, cycle(pipeline, group)]), iteration(pipeline, step)]),
      scoped: Boolean(pipeline.plan.schedule) || repeats(stepRepeat(step)) || iteration(pipeline, step) > 1 ||
        groups.some(group => repeats(repeatLimit(pipeline, group)) || cycle(pipeline, group) > 1)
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
        versions.push(["RESULT", producer.ticket ?? producer.observationTicket]);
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

  const joined = (links, join) => join === "ANY" && links.length ?
    (links.includes("MATCH") ? "MATCH" : links.includes("WAITING") ? "WAITING" : "SKIPPED") :
    (links.includes("SKIPPED") ? "SKIPPED" : links.includes("WAITING") ? "WAITING" : "MATCH");
  const membersOf = (pipeline, group) => pipeline.plan.steps.filter(step => ancestry(pipeline.plan, step.group).includes(group));

  function groupScope(pipeline, group) {
    const groups = scopeGroups(pipeline, { group });
    return JSON.stringify([pipeline.plan.id, group, groups.map(key => [key, cycle(pipeline, key)])]);
  }

  function groupTiming(pipeline, group) {
    const saved = value(pipeline.timing?.groups ?? {}, group);
    return saved?.scope === groupScope(pipeline, group) ? saved : undefined;
  }

  function dependencyStates(pipeline) {
    const statuses = new Map();
    const resolutionTimes = new Map();
    function groupStatus(group) {
      const members = membersOf(pipeline, group);
      if ([group, ...members.flatMap(step => ancestry(pipeline.plan, step.group))].some(key =>
        (key === group || ancestry(pipeline.plan, key).includes(group)) && repeats(repeatLimit(pipeline, key)) &&
        !value(pipeline.closedGroups ?? {}, key))) return "WAITING";
      const states = members.map(dependencyStatus);
      return states.some(status => !terminal.has(status) && status !== "SKIPPED") ? "WAITING" :
        states.includes("FAILURE") ? "FAILURE" : states.includes("SUCCESS") ? "SUCCESS" : "SKIPPED";
    }
    function linkStatus(owner, edge) {
      const sources = edge.step ? [lookup(pipeline.plan.steps, edge.step)] : membersOf(pipeline, edge.group);
      if (sources.some(source => ancestry(pipeline.plan, source.group).some(group =>
        repeats(repeatLimit(pipeline, group)) && !ancestry(pipeline.plan, owner.group).includes(group) &&
        !value(pipeline.closedGroups ?? {}, group)))) return "WAITING";
      const status = edge.step ? dependencyStatus(sources[0]) : groupStatus(edge.group);
      if (status === "SKIPPED") return "SKIPPED";
      if (!terminal.has(status)) return "WAITING";
      const match = edge.on === "RESULT" ? status === "SUCCESS" && current(pipeline, edge.step ?? edge.resultStep).output?.route === edge.equals :
        edge.on === "DONE" || status === edge.on;
      return match ? "MATCH" : "SKIPPED";
    }
    function resolutionTime(step) {
      if (resolutionTimes.has(step.id)) return resolutionTimes.get(step.id);
      const run = current(pipeline, step.id);
      if (dependencyStatus(step) !== "SKIPPED") {
        const time = run.finishedAt ?? 0;
        resolutionTimes.set(step.id, time);
        return time;
      }
      // A skipped branch has no terminal run; use the time of its confirming dependencies.
      const times = [];
      if (stepTiming(pipeline, step)?.triggeredAt == null && triggerStatus(step, step) === "SKIPPED") {
        times.push(triggerTime(step, step, 0, "SKIPPED"));
      }
      for (const source of (step.promptSources ?? []).filter(source => source.type === "RESULT")) {
        const edge = { step: source.step, on: "SUCCESS" };
        if (linkStatus(step, edge) === "SKIPPED") times.push(linkTime(edge));
      }
      for (const group of ancestry(pipeline.plan, step.group)) if (gateStatus(group) === "SKIPPED") {
        times.push(triggerTime({ group }, pipeline.plan.groupTriggers[group], 0, "SKIPPED"));
      }
      const time = Math.max(stepTiming(pipeline, step)?.startedAt ?? 0, times.length ? Math.min(...times) : 0);
      resolutionTimes.set(step.id, time);
      return time;
    }
    function linkTime(edge) {
      const sources = edge.step ? [lookup(pipeline.plan.steps, edge.step)] : membersOf(pipeline, edge.group);
      return Math.max(0, ...sources.map(resolutionTime));
    }
    function triggerStatus(owner, rule) {
      return joined((rule?.needs ?? []).map(edge => linkStatus(owner, edge)), rule?.join);
    }
    function triggerTime(owner, rule, fallback, status = "MATCH") {
      const times = (rule?.needs ?? []).filter(edge => linkStatus(owner, edge) === status).map(linkTime);
      const first = (rule?.join === "ANY") === (status === "MATCH");
      return times.length ? (first ? Math.min(...times) : Math.max(...times)) : fallback;
    }
    function gateStatus(group) {
      if (groupTiming(pipeline, group)?.triggeredAt != null) return "MATCH";
      return triggerStatus({ group }, value(pipeline.plan.groupTriggers ?? {}, group));
    }
    function dependencyStatus(step) {
      const recorded = current(pipeline, step.id).status;
      if (recorded !== "WAITING") return recorded;
      if (statuses.has(step.id)) return statuses.get(step.id);
      const status = entryStatus(step);
      statuses.set(step.id, status);
      return status;
    }
    function entryStatus(step) {
      const trigger = stepTiming(pipeline, step)?.triggeredAt != null ? "MATCH" : triggerStatus(step, step);
      const inputs = (step.promptSources ?? []).filter(source => source.type === "RESULT")
        .map(source => linkStatus(step, { step: source.step, on: "SUCCESS" }));
      const gates = ancestry(pipeline.plan, step.group).map(gateStatus);
      return joined([trigger, ...inputs, ...gates]);
    }
    return { dependencyStatus, entryStatus, linkStatus, triggerStatus, triggerTime, gateStatus, groupStatus };
  }

  function stepTiming(pipeline, step) {
    const saved = value(pipeline.timing?.steps ?? {}, step.id);
    return saved?.scope === scope(pipeline, step).key ? saved : undefined;
  }

  function refreshTiming(state, pipeline, now) {
    if (!pipeline.timing) return;
    const gates = Object.keys(pipeline.plan.groupTriggers ?? {}).sort((a, b) => ancestry(pipeline.plan, a).length - ancestry(pipeline.plan, b).length);
    const groupTimes = {};
    for (const group of gates) put(groupTimes, group, groupTiming(pipeline, group) ?? { scope: groupScope(pipeline, group), startedAt: now });
    pipeline.timing.groups = groupTimes;
    const gateReadyAt = group => {
      const timing = groupTiming(pipeline, group);
      return timing?.triggeredAt == null ? 0 : after(timing.triggeredAt, pipeline.plan.groupTriggers[group].delayMs);
    };
    for (const group of gates) {
      const saved = groupTimes[group];
      const dependencies = dependencyStates(pipeline);
      const parents = ancestry(pipeline.plan, group).slice(1);
      if (saved.triggeredAt == null && parents.every(parent => dependencies.gateStatus(parent) === "MATCH") &&
          dependencies.triggerStatus({ group }, pipeline.plan.groupTriggers[group]) === "MATCH") {
        saved.triggeredAt = Math.max(saved.startedAt, ...parents.map(gateReadyAt),
          dependencies.triggerTime({ group }, pipeline.plan.groupTriggers[group], saved.startedAt));
      }
      gateReadyAt(group);
    }
    const dependencies = dependencyStates(pipeline);
    const timings = {};
    for (const step of pipeline.plan.steps) {
      const saved = stepTiming(pipeline, step) ?? { scope: scope(pipeline, step).key, startedAt: now };
      if (saved.triggeredAt == null && dependencies.entryStatus(step) === "MATCH") {
        const eventScope = scope(pipeline, step);
        const scopedEvents = value(pipeline.eventScopes ?? {}, step.id);
        const events = [...(eventScope.scoped ? [] : pipeline.events),
          ...(scopedEvents?.key === eventScope.key ? scopedEvents.events : [])];
        if (step.events.every(event => events.includes(event))) {
          const inputs = (step.promptSources ?? []).filter(source => source.type === "RESULT")
            .map(source => current(pipeline, source.step).finishedAt ?? saved.startedAt);
          const eventTimes = step.events.map(event => value(scopedEvents?.times ?? {}, event) ??
            value(pipeline.eventTimes ?? {}, event) ?? saved.startedAt);
          saved.triggeredAt = Math.max(saved.startedAt, dependencies.triggerTime(step, step, saved.startedAt),
            ...ancestry(pipeline.plan, step.group).map(gateReadyAt), ...inputs, ...eventTimes);
        }
      }
      if (saved.triggeredAt != null) after(saved.triggeredAt, settingsFor(pipeline.plan, step, state).delayMs);
      put(timings, step.id, saved);
    }
    pipeline.timing.steps = timings;
  }

  function inspect(state, pipeline, now) {
    const inProgress = liveRuns(pipeline);
    const { dependencyStatus, linkStatus } = dependencyStates(pipeline);
    const steps = pipeline.plan.steps.map(step => {
      const run = current(pipeline, step.id);
      const agent = value(pipeline.agents, step.agent);
      const eventScope = scope(pipeline, step);
      const eventState = value(pipeline.eventScopes ?? {}, step.id);
      const events = [...(eventScope.scoped ? [] : pipeline.events),
        ...(eventState?.key === eventScope.key ? eventState.events : [])];
      const groups = ancestry(pipeline.plan, step.group);
      const selectedCycle = groups.find(group => repeats(repeatLimit(pipeline, group))) ??
        (repeats(stepRepeat(pipeline.plan)) ? rootGroup : step.group);
      const settings = expected(state, pipeline, step);
      const timing = stepTiming(pipeline, step);
      const readyAt = timing?.triggeredAt == null ? undefined : after(timing.triggeredAt, settings.delayMs);
      const row = { ...run, id: step.id, agent: step.agent, action: step.action, group: step.group, cycle: cycle(pipeline, selectedCycle),
        physicalKey: physicalKey(pipeline, lookup(pipeline.plan.agents, step.agent)),
        ...(readyAt != null && { readyAt }),
        iteration: iterationRound(pipeline, step), eventScope: eventScope.key, expected: settings, execution: settings.execution,
        repeatStop: run.repeatStop ?? scopeGroups(pipeline, step).map(group => repeatMessages[value(pipeline.closedGroups ?? {}, group)]).find(Boolean),
        missingEvents: step.events.filter(event => !events.includes(event)),
        dependencies: step.needs.map(edge => ({ ...edge, status: linkStatus(step, edge) })),
        liveObservation: run.generation === agent.generation && run.observedAt <= now && now - run.observedAt <= 15000 ? run.technical : "UNKNOWN"
      };
      if (run.status !== "WAITING" && !suspended(run)) return row;
      const dependency = dependencyStatus(step);
      const capacity = capacityReason(pipeline, step, inProgress);
      if (dependency === "SKIPPED") return { ...row, status: "SKIPPED", reason: "Abhängigkeitsbedingung nicht eingetreten." };
      if (state.automation?.stopped) return { ...row, status: "WAITING", reasonCode: "GLOBAL_STOPPED", reason: "Globaler Notstopp; ausdrücklich neu starten." };
      if (!inScope(pipeline, step)) return { ...row, status: "WAITING", reasonCode: "OUTSIDE_SCOPE", reason: "Außerhalb der gewählten Ausführung." };
      if (value(pipeline.stepControls ?? {}, step.id)) return { ...row, status: "WAITING", reasonCode: "STEP_PAUSED", reason: "Schritt pausiert oder gestoppt." };
      let reason = "";
      if (pendingFor(pipeline, step)) reason = "Wartet auf eine bestätigte Planänderung.";
      else if (pendingBootstrap(agent)) reason = "Wartet auf die Klärung des vorbereiteten Chatwechsels.";
      else if (!mayAct(state, pipeline, step)) reason = "Pausiert oder gestoppt.";
      else if (dependency === "WAITING") reason = "Wartet auf vorherige Ergebnisse.";
      else if (row.missingEvents.length) reason = "Wartet auf bestätigtes Ereignis.";
      else if (!pipeline.timing && (settings.delayMs > 0 || groups.some(group => value(pipeline.plan.groupTriggers, group))))
        reason = "Wartet auf einen bestätigten Ausführungsstart.";
      else if (readyAt > now) reason = "Wartet auf den konfigurierten Zeitpunkt.";
      else if (step.action === "SEND" && !suspended(run) && !hasBudget(pipeline, step.agent)) reason = "Agentenbudget ausgeschöpft.";
      else if (run.retryAt > now) reason = "Wartet auf das Ende der Wiederholungsfrist.";
      else if (step.action === "SEND" && inProgress.some(other => other.action === "SEND" && other.agent === step.agent)) reason = "Ein früherer Vorgang im Chat ist offen.";
      else if (capacity) reason = capacity;
      else if (!resourcesAvailable(state, resources(pipeline, step), agent.creation?.step === step.id ? agent.creation.id : run.ticket)) reason = "Der Chat oder eine benötigte Ressource ist bereits reserviert.";
      else if (suspended(run) && (!reservationRevision(pipeline, step, run) || !currentInputs(state, pipeline, step, run)))
        reason = "Die pausierte Reservierung ist veraltet.";
      else reason = promptInputs(state, pipeline, step).reason ?? "";
      const unbound = step.action === "SEND" ? !hasSendBinding(pipeline, step) : JSON.parse(row.physicalKey)[0] === "NEW";
      const creationReady = !reason && unbound && step.action === "SEND" && lookup(pipeline.plan.agents, step.agent).target.kind === "NEW";
      if (!reason && unbound) reason = "Die Chatbindung steht noch aus.";
      return { ...row, reason, ...(creationReady && { creationReady: true, reasonCode: "CHAT_CREATION_PENDING" }), status: reason ? "WAITING" : "READY" };
    });
    const metrics = {
      reserved: Object.values(pipeline.agents).reduce((total, agent) => total + agent.used, 0),
      confirmed: consumption(pipeline).confirmed, observed: pipeline.observedCount ?? 0,
      unknown: recordedRuns(pipeline).filter(run => run.status === "UNKNOWN").length
    };
    const priorities = new Map(pipeline.plan.steps.map(step => [step.id, step.priority ?? 0]));
    const wakes = steps.filter(row => row.status === "WAITING" && mayAct(state, pipeline, lookup(pipeline.plan.steps, row.id)))
      .flatMap(row => [row.readyAt, row.retryAt]).filter(time => time > now);
    if (pipeline.schedule?.enabled && pipeline.schedule.nextAt > now) wakes.push(pipeline.schedule.nextAt);
    return {
      ...(wakes.length && { nextWakeAt: Math.min(...wakes) }),
      ...(pipeline.plan.schedule && { schedule: { enabled: false, ...pipeline.schedule } }),
      globalStopped: state.automation?.stopped === true,
      execution: pipeline.execution ?? { stepIds: null, test: false },
      config: pipeline.plan, revision: pipeline.revision, steps, metrics, workflowCycle: cycle(pipeline, rootGroup),
      budgetRemaining: pipeline.plan.agents.some(agent => agent.budget === null) ? null :
        pipeline.plan.agents.reduce((total, agent) => total + agent.budget - value(pipeline.agents, agent.id).used, 0),
      pending: pipeline.pending && { active: pipeline.pending.active, issue: pipeline.pending.issue,
        issueCode: pipeline.pending.issueCode, issuePath: pipeline.pending.issuePath },
      ready: steps.filter(step => step.status === "READY" && step.action === "SEND").map(step => step.id).sort((a, b) => priorities.get(b) - priorities.get(a)),
      creationReady: steps.filter(step => step.creationReady).map(step => step.id),
      observeReady: steps.filter(step => step.status === "READY" && step.action === "OBSERVE").map(step => step.id)
    };
  }

  function recordedRuns(pipeline) {
    return [...Object.values(pipeline.runs ?? {}), ...(pipeline.archived ?? []),
      ...Object.values(pipeline.agents ?? {}).flatMap(agent => agent.bootstrap ? [agent.bootstrap] : [])];
  }

  function consumption(pipeline) {
    const ledger = pipeline.consumption ??= {
      before: Object.fromEntries(Object.entries(pipeline.agents).map(([agent, run]) => [agent, run.used])),
      reservations: []
    };
    ledger.through ??= pipeline.sequence - ledger.reservations.length;
    ledger.confirmed ??= recordedRuns(pipeline).filter(run => Number.isSafeInteger(run.sentAt)).length;
    return ledger;
  }

  function technicalReceipt(run) {
    const receipt = {};
    for (const field of ["status", "ticket", "attempts", "generation", "reservedAt", "sentAt", "finishedAt", "retryAt",
      "scope", "adoptedScope", "checkpoint", "repeatStop", "owner", "selected", "step", "agent",
      "observationTicket", "baselineReplySequence", "baselineReplyId", "replySequence", "replyId"]) {
      if (run[field] != null) receipt[field] = run[field];
    }
    if (run.delivery) receipt.delivery = run.sentAt == null ? "NOT_SENT" : "SENT";
    if (run.proof) receipt.proof = "CONFIRMED";
    return receipt;
  }

  function compactHistory(pipeline) {
    const ledger = consumption(pipeline);
    const excess = Math.max(0, ledger.reservations.length - historyLimit);
    for (const agent of ledger.reservations.splice(0, excess)) {
      put(ledger.before, agent, (value(ledger.before, agent) ?? 0) + 1);
    }
    ledger.through += excess;
    if (pipeline.archived) pipeline.archived = pipeline.archived.slice(-historyLimit).map(technicalReceipt);
  }

  function consume(pipeline, agentId) {
    consumption(pipeline).reservations.push(agentId);
    value(pipeline.agents, agentId).used += 1;
    pipeline.sequence += 1;
    compactHistory(pipeline);
  }

  function reserve(state, pipeline, stepId, now, owner) {
    const step = lookup(pipeline.plan.steps, stepId);
    need(step && inspect(state, pipeline, now).ready.includes(stepId), "Dieser Schritt ist nicht zur Reservierung bereit.");
    const binding = lookup(pipeline.plan.agents, step.agent);
    const agent = value(pipeline.agents, step.agent);
    const before = current(pipeline, stepId);
    const inputs = promptInputs(state, pipeline, step);
    if (suspended(before)) {
      delete before.suspended;
      return { ticket: before.ticket, draft: formatDraft(state, pipeline, step, before, inputs, reservationRevision(pipeline, step, before)) };
    }
    consume(pipeline, step.agent);
    const ticket = JSON.stringify([pipeline.plan.id, pipeline.revision, stepId, agent.generation, sendIdentity(pipeline, binding), pipeline.sequence]);
    const run = {
      status: "RESERVED", ticket, attempts: before.attempts + 1, generation: agent.generation,
      reservedAt: now, scope: scope(pipeline, step).key, reservedAgent: step.agent, proposalControlKey: controlKey(state, pipeline, step),
      ...(owner != null && { owner: info(owner, 128) }),
      ...(inputs.versions.length && { inputVersions: inputs.versions }),
      ...(before.checkpoint && { checkpoint: before.checkpoint })
    };
    put(pipeline.runs, stepId, run);
    return { ticket, draft: formatDraft(state, pipeline, step, run, inputs, pipeline.revision) };
  }

  function observeReply(state, pipeline, step, run, observation, output, now) {
    need(run.status === "OBSERVING" && run.generation === value(pipeline.agents, step.agent).generation &&
      run.scope === scope(pipeline, step).key && mayAct(state, pipeline, step) && observation?.bindingKey === run.observationTicket &&
      JSON.parse(run.observationTicket)[4] === physicalKey(pipeline, lookup(pipeline.plan.agents, step.agent)),
    "Die Antwortbeobachtung ist pausiert oder veraltet.");
    watch(run, observation, now);
    if (observation.status !== "ANSWERED") {
      need(output == null, "Ergebnisse brauchen eine abgeschlossene Antwort.");
      return false;
    }
    const replyId = info(observation.replyId, 256);
    need(positive(observation.replySequence), "Eine stabile Antwortsequenz ist erforderlich.");
    if (observation.replySequence <= run.baselineReplySequence || replyId === run.baselineReplyId) return false;
    run.replyId = replyId;
    run.replySequence = observation.replySequence;
    if (output != null) run.output = outputFor(pipeline, step, output);
    settle(run, step, now, step.completion === "APPROVAL" ? "APPROVAL" : "SUCCESS", info(observation.proof, 512), false);
    put(pipeline.observationCursors ??= {}, step.id, { binding: JSON.parse(run.observationTicket)[4],
      generation: run.generation, replyId, replySequence: run.replySequence, epoch: JSON.parse(run.observationTicket)[5] });
    pipeline.observedCount = (pipeline.observedCount ?? 0) + 1;
    return true;
  }

  function startObservation(state, pipeline, action, now) {
    const step = lookup(pipeline.plan.steps, action.step);
    need(step && inspect(state, pipeline, now).observeReady.includes(step.id), "Dieser Schritt ist nicht zur Beobachtung bereit.");
    const physical = physicalKey(pipeline, lookup(pipeline.plan.agents, step.agent));
    need(action.observation?.bindingKey === physical, "Die Beobachtung gehört zu einer anderen Chatbindung.");
    const agent = value(pipeline.agents, step.agent);
    const saved = value(pipeline.observationCursors ?? {}, step.id);
    const cursor = saved?.binding === physical && saved.generation === agent.generation ? saved : null;
    const existing = action.observation.status === "ANSWERED" && step.observeWhen === "NEXT_COMPLETED";
    if (existing) need(positive(action.observation.replySequence) && info(action.observation.replyId, 256), "Eine stabile Antwortsequenz ist erforderlich.");
    need(Number.isSafeInteger(action.observation.observedAt) && action.observation.observedAt <= now &&
      now - action.observation.observedAt <= 15000, "Die native Antwortbeobachtung ist veraltet.", "OBSERVATION_STALE", "observation");
    pipeline.observationSequence = (pipeline.observationSequence ?? 0) + 1;
    const observationTicket = JSON.stringify([pipeline.plan.id, pipeline.revision, step.id, agent.generation, physical,
      pipeline.observationSequence, "OBSERVE"]);
    const run = { status: "OBSERVING", attempts: 0, generation: agent.generation, observationTicket, reservedAt: action.observation.observedAt,
      scope: scope(pipeline, step).key, baselineReplySequence: Math.max(cursor?.replySequence ?? 0, existing ? action.observation.replySequence : 0),
      ...((existing || cursor) && { baselineReplyId: existing ? action.observation.replyId : cursor.replyId }) };
    put(pipeline.runs, step.id, run);
    const accepted = observeReply(state, pipeline, step, run, { ...action.observation, bindingKey: observationTicket }, action.output, now);
    return { observationTicket, accepted };
  }

  function formatDraft(state, pipeline, step, run, inputs, revision) {
    const text = [
      ...inputs.parts,
      pipeline.plan.reference && "Berücksichtige die bestätigten Projektanweisungen: " + pipeline.plan.reference,
      step.reference && "Lies die aktuelle Anweisung und die letzte Quittung an dieser Referenz: " + step.reference,
      run.checkpoint && "Setze ausschließlich den bestätigten offenen Schritt ab diesem Checkpoint fort: " + run.checkpoint,
      "Ausführung " + step.id + " · Plan " + revision + " · Chat-Generation " + run.generation +
        " · Durchlauf " + iterationRound(pipeline, step) + "."
    ].filter(Boolean).join("\n\n");
    return { text, expected: expected(state, pipeline, step), url: lookup(pipeline.plan.agents, step.agent).url ?? lookup(pipeline.plan.agents, step.agent).binding?.documentUrl, revision, proposalControlKey: run.proposalControlKey };
  }

  function reservationRevision(pipeline, step, run) {
    let tuple;
    try { tuple = JSON.parse(run.ticket); } catch { return null; }
    const agent = value(pipeline.agents, step.agent);
    const binding = lookup(pipeline.plan.agents, step.agent);
    return Array.isArray(tuple) && tuple.length === 6 && tuple[0] === pipeline.plan.id &&
      positive(tuple[1]) && tuple[1] <= pipeline.revision && tuple[2] === step.id &&
      tuple[3] === run.generation && run.generation === agent?.generation && matchesSendIdentity(pipeline, binding, tuple[4]) &&
      positive(tuple[5]) && tuple[5] <= pipeline.sequence && (run.reservedAgent == null || run.reservedAgent === step.agent) &&
      (run.scope == null ? !scope(pipeline, step).scoped : run.scope === scope(pipeline, step).key) ? tuple[1] : null;
  }

  function reservedDrafts(state, pipeline) {
    return liveRuns(pipeline).flatMap(step => {
      const run = current(pipeline, step.id);
      if (!unsent(run) || !maySend(state, pipeline, step) || !ownsSend(state, pipeline, step, run)) return [];
      const revision = reservationRevision(pipeline, step, run);
      const inputs = currentInputs(state, pipeline, step, run);
      return revision && inputs ? [{
        step: step.id, ticket: run.ticket, draft: formatDraft(state, pipeline, step, run, inputs, revision)
      }] : [];
    });
  }

  function permissionsWithin(before, after) {
    const capped = Preferences.resolve({ task: after, locked: {
      ...before, approval: { ...before.approval, includeVisibleThinking: before.approval.includeVisibleThinking === true },
      recovery: { reload: before.recovery?.reload === true, maxReloads: before.recovery?.maxReloads ?? 0 }
    } });
    return ["execution", "autoHandoff", "resumeOnRestart", "chatType", "helperChatType", "helperDisposition",
      "temporaryPersonalization", "helperTemporaryPersonalization"].every(key => after[key] === capped[key]) &&
      after.approval.mode === capped.approval.mode &&
      (after.approval.mode !== "DELEGATE" || after.approval.agentId === capped.approval.agentId) &&
      (after.approval.includeVisibleThinking === true) === (capped.approval.includeVisibleThinking === true) &&
      (after.recovery?.reload === true) === (capped.recovery?.reload === true) &&
      (after.recovery?.maxReloads ?? 0) === (capped.recovery?.maxReloads ?? 0);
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
    const groupSettings = (candidate, step) => [
      [rootGroup, stepRepeat(candidate), candidate.repeatWhile, Boolean(candidate.schedule)],
      ...ancestry(candidate, step.group).map(group => [group, value(candidate.groupRepeats ?? {}, group),
        value(candidate.groupRepeatWhile ?? {}, group), value(candidate.groupTriggers ?? {}, group)])
    ];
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
      if (old && physicalKey(pipeline, agent) !== physicalKey(pipeline, old)) {
        need(origin !== "AI" && value(pipeline.agents, agent.id)?.status === "PAUSED" &&
          !pipeline.plan.steps.some(step => step.agent === agent.id && (active.has(current(pipeline, step.id).status) ||
            (current(pipeline, step.id).status === "WAITING" && current(pipeline, step.id).checkpoint))),
        "Pausiere eine inaktive Chatbindung vor dem Ersatz. Nutze bei offener Arbeit einen bestätigten Checkpoint.");
      }
      need(!value(pipeline.agents, agent.id) || withinLimit(value(pipeline.agents, agent.id).used, agent.budget),
        "Ein Budget darf bereits verbrauchte Zyklen nicht unterschreiten.");
    }
    if (origin === "AI") {
      need(equal(plan.schedule, pipeline.plan.schedule), "KI-Pläne dürfen genehmigte Zeitpläne nicht ändern.");
      need(pipeline.plan.steps.every(step => step.completion !== "APPROVAL" ||
        lookup(plan.steps, step.id)?.completion === "APPROVAL"),
      "KI-Pläne dürfen bestehende menschliche Freigaben nicht entfernen oder abschwächen.");
      need(pipeline.plan.steps.every(step => {
        if (settingsFor(pipeline.plan, step, state).execution !== "MANUAL") return true;
        const next = lookup(plan.steps, step.id);
        return next && settingsFor(plan, next, state).execution === "MANUAL";
      }), "KI-Pläne dürfen bestehende manuelle Ausführung nicht entfernen oder automatisieren.");
      need(equal(plan.lockedPreferences, pipeline.plan.lockedPreferences), "KI-Pläne dürfen verbindliche Nutzervorgaben nicht ändern.");
      need(equal(plan.preferences.fallback, pipeline.plan.preferences.fallback), "KI-Pläne dürfen keinen neuen Modell-Fallback genehmigen.");
      need(limitWithin(plan.concurrency, pipeline.plan.concurrency) && plan.agents.every(agent => {
        const old = lookup(pipeline.plan.agents, agent.id);
        return old && limitWithin(agent.budget, old.budget) && equal(old.preferences.fallback, agent.preferences.fallback) &&
          agent.permissions.every(permission => old.permissions.includes(permission));
      }), "KI-Pläne dürfen den genehmigten Ausführungsrahmen nicht erweitern.");
      need(Object.entries(pipeline.plan.groupLimits).every(([group, limit]) => limitWithin(value(plan.groupLimits, group) ?? null, limit)) &&
        Object.entries(plan.groupPreferences).every(([group, preference]) =>
          equal(preference.fallback, value(pipeline.plan.groupPreferences ?? {}, group)?.fallback)) &&
        plan.steps.every(step => equal(step.preferences.fallback, lookup(pipeline.plan.steps, step.id)?.preferences.fallback)),
      "KI-Pläne dürfen Gruppenlimits und genehmigte Modell-Fallbacks nicht erweitern.");
      need(limitWithin(stepRepeat(plan), stepRepeat(pipeline.plan)) &&
        (!pipeline.plan.repeatWhile || equal(plan.repeatWhile, pipeline.plan.repeatWhile)) &&
        plan.steps.every(step => limitWithin(stepRepeat(step), stepRepeat(lookup(pipeline.plan.steps, step.id) ?? {})) &&
          (!lookup(pipeline.plan.steps, step.id)?.repeatWhile || step.repeatWhile === lookup(pipeline.plan.steps, step.id).repeatWhile)) &&
        Object.entries(plan.groupRepeats).every(([group, limit]) => limitWithin(limit, repeatLimit(pipeline, group))) &&
        Object.entries(pipeline.plan.groupRepeatWhile).every(([group, rule]) => equal(value(plan.groupRepeatWhile, group), rule)),
      "KI-Pläne dürfen genehmigte Wiederholungsgrenzen und Bedingungen nicht erweitern.");
      const sendingAgents = new Set(pipeline.plan.steps.filter(step => step.action === "SEND").map(step => step.agent));
      need(plan.steps.every(step => step.action !== "SEND" || sendingAgents.has(step.agent)),
        "KI-Pläne dürfen einem Chat keine neue Berechtigung zum Senden erteilen.");
      need(pipeline.plan.steps.every(step => step.action !== "OBSERVE" ||
        !lookup(plan.steps, step.id) || lookup(plan.steps, step.id).action === "OBSERVE"),
      "KI-Pläne dürfen Beobachtung nicht in eine Nachrichtenzustellung umwandeln.");
      need(plan.steps.every(step => {
        const previous = lookup(pipeline.plan.steps, step.id) ?? { ...step, preferences: {}, execution: undefined };
        return permissionsWithin(settingsFor(pipeline.plan, previous, state), settingsFor(plan, step, state));
      }), "KI-Pläne dürfen konfigurierte Berechtigungen nicht erweitern.");
      need(plan.agents.every(agent => {
        const previous = lookup(pipeline.plan.agents, agent.id);
        return previous && equal(agent.target, previous.target) && equal(agent.binding, previous.binding);
      }), "KI-Pläne dürfen das genehmigte Chatziel nicht ändern.");
    }
    return { agents, steps, active: affected, invalidated };
  }

  function executionScope(plan, raw, allowEmpty = false) {
    if (raw == null) return null;
    need(Array.isArray(raw) && (allowEmpty || raw.length > 0) && raw.every(key => typeof key === "string" && lookup(plan.steps, key)),
      "Wähle vorhandene Schritte für die Ausführung.");
    return unique(raw);
  }

  function initial(plan) {
    return {
      plan, status: "PAUSED", revision: 1, sequence: 0, events: [], groups: {}, runs: {}, retired: [], history: [],
      execution: { stepIds: null, test: false },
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
      (pipeline.archived ??= []).push(technicalReceipt({ ...run, step: step.id,
        agent: run.reservedAgent ?? step.agent, scope: run.scope ?? scope(pipeline, step).key }));
      delete pipeline.runs[step.id];
      compactHistory(pipeline);
    }
    if (pipeline.eventScopes) delete pipeline.eventScopes[step.id];
  }

  function resetCycle(pipeline, group, members, children) {
    for (const step of members) {
      const next = after(iteration(pipeline, step), 1);
      archiveRun(pipeline, step);
      if (group == null) {
        put(pipeline.iterations ??= {}, step.id, next);
        put(pipeline.iterationStarts ??= {}, step.id, next);
      } else {
        if (pipeline.iterations) delete pipeline.iterations[step.id];
        if (pipeline.iterationStarts) delete pipeline.iterationStarts[step.id];
      }
    }
    if (group == null) return;
    for (const child of children) {
      if (pipeline.cycles) delete pipeline.cycles[child];
      if (pipeline.closedGroups) delete pipeline.closedGroups[child];
      if (pipeline.groupStarts) delete pipeline.groupStarts[child];
    }
    if (pipeline.closedGroups) delete pipeline.closedGroups[group];
    put(pipeline.cycles ??= {}, group, after(cycle(pipeline, group), 1));
  }

  function advanceCycles(pipeline) {
    const remaining = id => {
      const limit = lookup(pipeline.plan.agents, id).budget;
      return limit === null ? Infinity : limit - value(pipeline.agents, id).used;
    };
    for (const step of pipeline.plan.steps) {
      const run = current(pipeline, step.id);
      if (!inScope(pipeline, step) || run.status !== "SUCCESS" || run.repeatStop || handoffPendingFor(pipeline, step) || !belowLimit(iterationRound(pipeline, step), stepRepeat(step))) continue;
      if (step.repeatWhile && run.output?.route !== step.repeatWhile) run.repeatStop = repeatMessages.CONDITION;
      else if (step.action === "SEND" && remaining(step.agent) < 1) run.repeatStop = repeatMessages.BUDGET;
      else {
        archiveRun(pipeline, step);
        put(pipeline.iterations ??= {}, step.id, iteration(pipeline, step) + 1);
      }
    }
    const repeating = [...Object.entries(pipeline.plan.groupRepeats ?? {}), [rootGroup, stepRepeat(pipeline.plan)]]
      .filter(([, limit]) => repeats(limit))
      .sort(([a], [b]) => (b === rootGroup ? 0 : ancestry(pipeline.plan, b).length) -
        (a === rootGroup ? 0 : ancestry(pipeline.plan, a).length));
    let updated = true;
    while (updated) {
      updated = false;
      for (const [group, limit] of repeating) {
        if (value(pipeline.closedGroups ?? {}, group)) continue;
        const members = pipeline.plan.steps.filter(step => group === rootGroup || ancestry(pipeline.plan, step.group).includes(group));
        if (!members.every(step => inScope(pipeline, step)) || members.some(step => handoffPendingFor(pipeline, step))) continue;
        const children = repeating.filter(([child]) => child !== group &&
          (group === rootGroup || (child !== rootGroup && ancestry(pipeline.plan, child).includes(group))));
        if (children.some(([child]) => !value(pipeline.closedGroups ?? {}, child))) continue;
        const { dependencyStatus } = dependencyStates(pipeline);
        const statuses = members.map(dependencyStatus);
        if (statuses.some(status => !terminal.has(status) && status !== "SKIPPED")) continue;
        updated = true;
        const rule = group === rootGroup ? pipeline.plan.repeatWhile : value(pipeline.plan.groupRepeatWhile ?? {}, group);
        const minimum = new Map();
        members.forEach((step, index) => {
          if (statuses[index] === "SUCCESS" && step.action === "SEND") minimum.set(step.agent, (minimum.get(step.agent) ?? 0) + 1);
        });
        const status = statuses.includes("FAILURE") || !statuses.includes("SUCCESS") ? "UNSUCCESSFUL" :
          !belowLimit(cycle(pipeline, group) - (group === rootGroup ? pipeline.activation?.cycle ?? 1 : value(pipeline.groupStarts ?? {}, group) ?? 1) + 1, limit) ? "COMPLETE" :
          rule && current(pipeline, rule.step).output?.route !== rule.equals ? "CONDITION" :
          [...minimum].some(([agent, used]) => remaining(agent) < used) ? "BUDGET" : null;
        if (status) {
          put(pipeline.closedGroups ??= {}, group, status);
          continue;
        }
        resetCycle(pipeline, group, members, children.map(([child]) => child));
      }
    }
  }

  function runComplete(pipeline, members = pipeline.plan.steps) {
    const { dependencyStatus } = dependencyStates(pipeline);
    return members.every(step => terminal.has(dependencyStatus(step)) || dependencyStatus(step) === "SKIPPED") &&
      !members.some(step => pendingBootstrap(value(pipeline.agents, step.agent)));
  }

  function activate(state, pipeline, now, source, scheduledAt) {
    const selected = pipeline.execution?.stepIds && pipeline.plan.steps.filter(step => inScope(pipeline, step));
    if (selected && selected.length < pipeline.plan.steps.length && runComplete(pipeline, selected)) {
      const groups = [...new Set(selected.flatMap(step => ancestry(pipeline.plan, step.group)))];
      const completeGroups = groups.filter(group => membersOf(pipeline, group).every(step => inScope(pipeline, step)));
      const roots = completeGroups.filter(group => !ancestry(pipeline.plan, group).slice(1).some(parent => completeGroups.includes(parent)));
      for (const group of roots) {
        resetCycle(pipeline, group, membersOf(pipeline, group), groups.filter(child => child !== group && ancestry(pipeline.plan, child).includes(group)));
        put(pipeline.groupStarts ??= {}, group, cycle(pipeline, group));
      }
      resetCycle(pipeline, null, selected.filter(step => !ancestry(pipeline.plan, step.group).some(group => roots.includes(group))), []);
    } else if (runComplete(pipeline)) {
      resetCycle(pipeline, rootGroup, pipeline.plan.steps, Object.keys(pipeline.plan.groupRepeats));
      delete pipeline.timing;
    }
    if (!pipeline.timing) {
      pipeline.timing = { activatedAt: now, steps: {} };
      pipeline.activation = { source, at: now, cycle: cycle(pipeline, rootGroup), ...(scheduledAt != null && { scheduledAt }) };
    }
    pipeline.status = "READY";
    pipeline.controlVersion = after(pipeline.controlVersion ?? 0, 1);
    refreshTiming(state, pipeline, now);
    refreshClaims(state, pipeline);
  }

  function schedule(state, pipeline, action, now) {
    const config = pipeline.plan.schedule;
    if (action.enabled != null) {
      need(typeof action.enabled === "boolean" && action.origin !== "AI" && (!action.enabled || config), "Ein genehmigter Zeitplan ist erforderlich.");
      pipeline.schedule = { ...pipeline.schedule, enabled: action.enabled,
        ...(action.enabled && { nextAt: pipeline.schedule?.nextAt ?? config.startAt }) };
      if (action.enabled) {
        pipeline.controlVersion = after(pipeline.controlVersion ?? 0, 1);
        pipeline.execution = { stepIds: null, test: false };
        if (state.automation) state.automation.stopped = false;
      }
      if (action.enabled && pipeline.status === "STOPPED") pipeline.status = "PAUSED";
      return false;
    }
    const scheduled = pipeline.schedule;
    if (state.automation?.stopped || !config || !scheduled?.enabled || pipeline.status === "STOPPED" || now < scheduled.nextAt) return false;
    const due = config.intervalMs == null ? scheduled.nextAt : after(scheduled.nextAt,
      Math.floor((now - scheduled.nextAt) / config.intervalMs) * config.intervalMs);
    if (config.intervalMs != null) scheduled.nextAt = after(due, config.intervalMs);
    if ((pipeline.timing || Object.keys(pipeline.runs).length || Object.values(pipeline.agents).some(pendingBootstrap)) && !runComplete(pipeline)) return false;
    if (config.intervalMs == null) { scheduled.enabled = false; delete scheduled.nextAt; }
    scheduled.lastStartedAt = due;
    activate(state, pipeline, now, "SCHEDULE", due);
    return true;
  }

  function revise(pipeline, plan, changes, rollback) {
    if (!equal(pipeline.plan.schedule, plan.schedule)) delete pipeline.schedule;
    if (pipeline.timing) {
      const changedGroups = [...new Set([...Object.keys(pipeline.plan.groupTriggers), ...Object.keys(plan.groupTriggers)])]
        .filter(group => !equal(value(pipeline.plan.groupTriggers, group), value(plan.groupTriggers, group)) ||
          !equal(ancestry(pipeline.plan, group), ancestry(plan, group)));
      for (const group of Object.keys(pipeline.timing.groups ?? {})) {
        if (ancestry(plan, group).some(parent => changedGroups.includes(parent))) delete pipeline.timing.groups[group];
      }
      for (const step of plan.steps) {
        if (changes.steps.includes(step.id) || changes.agents.includes(step.agent) ||
          ancestry(plan, step.group).some(group => changedGroups.includes(group))) delete pipeline.timing.steps[step.id];
      }
    }
    for (const stepId of changes.invalidated) {
      const run = current(pipeline, stepId);
      const { ticket, technical, observedAt, recovery, inputVersions, suspended, ...safe } = run;
      if (run.attempts > 1 || run.checkpoint) pipeline.runs[stepId] = { ...safe, status: "WAITING", attempts: Math.max(1, run.attempts - 1) };
      else delete pipeline.runs[stepId];
    }
    if (rollback) pipeline.history.pop();
    else pipeline.history = [...pipeline.history.slice(-7), pipeline.plan];
    for (const agent of plan.agents) {
      const old = lookup(pipeline.plan.agents, agent.id);
      if (old && physicalKey(pipeline, old) !== physicalKey(pipeline, agent)) {
        if (old.chatId) pipeline.retired.push(old.chatId);
        value(pipeline.agents, agent.id).generation += 1;
      }
    }
    for (const [key, text] of Object.entries(plan.templates)) {
      if (value(pipeline.plan.templates ?? {}, key) !== text) put(pipeline.templateRevisions ??= {}, key, pipeline.revision + 1);
    }
    for (const step of pipeline.plan.steps) {
      if (!lookup(plan.steps, step.id)) archiveRun(pipeline, step);
    }
    pipeline.plan = plan;
    for (const field of ["stepControls", "stepControlVersions"]) if (pipeline[field]) {
      pipeline[field] = Object.fromEntries(Object.entries(pipeline[field]).filter(([key]) => lookup(plan.steps, key)));
    }
    if (pipeline.groupControlVersions) pipeline.groupControlVersions = Object.fromEntries(Object.entries(pipeline.groupControlVersions)
      .filter(([key]) => plan.steps.some(step => ancestry(plan, step.group).includes(key))));
    if (pipeline.execution?.stepIds) pipeline.execution.stepIds = pipeline.execution.stepIds.filter(key => lookup(plan.steps, key));
    pipeline.revision += 1;
    pipeline.agents = { ...Object.fromEntries(plan.agents.map(agent => [agent.id, { used: 0, generation: 1, status: "READY" }])), ...pipeline.agents };
    delete pipeline.pending;
    for (const step of plan.steps) {
      const run = current(pipeline, step.id);
      if (terminal.has(run.status) && run.scope && run.scope !== scope(pipeline, step).key) {
        run.adoptedScope = scope(pipeline, step).key;
      }
      if (run.status === "WAITING" && run.retryAt != null &&
        (run.attempts >= step.maxAttempts || !hasBudget(pipeline, step.agent))) {
        run.status = "FAILURE";
        delete run.retryAt;
      }
    }
  }

  function verifyProposal(state, pipeline, proposal, revision) {
    const source = lookup(pipeline.plan.steps, proposal.step);
    const run = source && current(pipeline, source.id);
    need(source && run?.ticket === proposal.ticket && reservationRevision(pipeline, source, run) === revision &&
      controlsAllow(state, pipeline, source) && value(pipeline.agents, source.agent).status === "READY" &&
      run.proposalControlKey === proposal.controlKey && proposal.controlKey === controlKey(state, pipeline, source),
      "Der Planvorschlag gehört zu einer veralteten Ausführungsfreigabe.", "CONTROL_REVOKED", "proposal");
  }

  function deferUpdate(pipeline, plan, changes, origin, proposal) {
    const blocked = [...new Set([...changes.steps, ...changes.active, ...changes.invalidated,
      ...pipeline.plan.steps.filter(step => changes.agents.includes(step.agent)).map(step => step.id)])];
    pipeline.pending = { revision: pipeline.revision, plan, origin, active: changes.active, blocked, ...(proposal && { proposal }) };
  }

  function transition(state, pipeline, now) {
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
        if (pending.proposal) verifyProposal(state, pipeline, pending.proposal, pending.revision);
        const changes = edits(state, pipeline, pending.plan, pending.origin);
        if (changes.active.length) pending.active = changes.active;
        else revise(pipeline, pending.plan, changes, false);
      } catch (error) {
        pending.issue = error.message;
        pending.issueCode = error.code ?? "PLAN_CHANGE_REJECTED";
        pending.issuePath = error.path ?? "plan";
      }
    }
    advanceCycles(pipeline);
    refreshTiming(state, pipeline, now);
  }

  function currentInputs(state, pipeline, step, run) {
    const inputs = promptInputs(state, pipeline, step);
    return !inputs.reason && equal(run.inputVersions ?? [], inputs.versions) ? inputs : null;
  }

  function canCopy(state, pipeline, step, run) {
    return maySend(state, pipeline, step) && ownsSend(state, pipeline, step, run) &&
      (run.status !== "SUBMITTING" || run.sendControlKey === controlKey(state, pipeline, step)) &&
      Boolean(reservationRevision(pipeline, step, run) && currentInputs(state, pipeline, step, run));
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

  function readObservation(restored, key, run, seen) {
    let tuple;
    try { tuple = JSON.parse(run.observationTicket); } catch { throw new Error("Ungültige Antwortbeobachtung in der Sicherung."); }
    need(Array.isArray(tuple) && tuple.length === 7 && tuple[0] === restored.plan.id && positive(tuple[1]) &&
      tuple[1] <= restored.revision && tuple[2] === key && tuple[3] === run.generation && info(tuple[4], 1024) &&
      positive(tuple[5]) && tuple[5] <= restored.observationSequence && !seen.has(tuple[5]) && tuple[6] === "OBSERVE" &&
      run.attempts === 0 && ["OBSERVING", "APPROVAL", "BLOCKED", "SUCCESS", "FAILURE", "WAITING"].includes(run.status) &&
      run.ticket == null && run.delivery == null && run.sentAt == null &&
      Number.isSafeInteger(run.baselineReplySequence) && run.baselineReplySequence >= 0,
    "Ungültige Antwortbeobachtung in der Sicherung.");
    const step = lookup(restored.plan.steps, key);
    if (active.has(run.status)) need(step?.action === "OBSERVE" &&
      (run.status === "OBSERVING" || step.completion === "APPROVAL") &&
      tuple[4] === physicalKey(restored, lookup(restored.plan.agents, step.agent)) &&
      run.generation === value(restored.agents, step.agent).generation, "Die gespeicherte Beobachtung gehört zu einer veralteten Chatbindung.");
    const completed = ["APPROVAL", "BLOCKED", "SUCCESS", "FAILURE"].includes(run.status);
    need(!completed || (positive(run.replySequence) && run.replySequence > run.baselineReplySequence &&
      info(run.replyId, 256) && run.replyId !== run.baselineReplyId && run.proof), "Der Nachweis einer abgeschlossenen Antwort fehlt.");
    const cursor = value(restored.observationCursors, key);
    const matching = cursor?.binding === tuple[4] && cursor.generation === run.generation;
    need(!completed || (cursor && cursor.epoch >= tuple[5] && (!matching || cursor.replySequence >= run.replySequence) &&
      (cursor.epoch !== tuple[5] || cursor.replyId === run.replyId)), "Der Beobachtungscheckpoint widerspricht der gespeicherten Antwort.");
    need(run.status !== "OBSERVING" || !matching || run.baselineReplySequence >= cursor.replySequence,
      "Die Antwortbeobachtung unterschreitet ihren bestätigten Checkpoint.");
    seen.add(tuple[5]);
    return { observationTicket: run.observationTicket, baselineReplySequence: run.baselineReplySequence,
      ...(run.baselineReplyId != null && { baselineReplyId: info(run.baselineReplyId, 256) }),
      ...(run.replyId != null && { replyId: info(run.replyId, 256), replySequence: run.replySequence }) };
  }

  function restoreObservationState(saved, restored) {
    restored.observationSequence = saved.observationSequence ?? 0;
    restored.observedCount = saved.observedCount ?? 0;
    need(Number.isSafeInteger(restored.observationSequence) && restored.observationSequence >= 0 &&
      Number.isSafeInteger(restored.observedCount) && restored.observedCount >= 0 && restored.observedCount <= restored.observationSequence,
    "Ungültiger Beobachtungscheckpoint in der Sicherung.");
    restored.observationCursors = Object.fromEntries(Object.entries(saved.observationCursors ?? {}).map(([step, cursor]) => {
      need(positive(cursor.generation) && positive(cursor.replySequence) && positive(cursor.epoch) && cursor.epoch <= restored.observationSequence,
        "Ungültige Antwortsequenz in der Sicherung.");
      return [id(step), { binding: info(cursor.binding, 1024), generation: cursor.generation,
        replySequence: cursor.replySequence, replyId: info(cursor.replyId, 256), epoch: cursor.epoch }];
    }));
  }

  function savedScope(planId, key, raw) {
    let tuple;
    try { tuple = JSON.parse(raw); } catch { throw new Error("Ein gespeicherter Zyklus ist ungültig."); }
    need(Array.isArray(tuple) && tuple.length === 4 && tuple[0] === planId && tuple[1] === key && list(tuple[2]).length &&
      tuple[2].every(group => Array.isArray(group) && group.length === 2 && cycleKey(group[0]) && positive(group[1])) &&
      positive(tuple[3]), "Ein gespeicherter Zyklus ist ungültig.");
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
    if (run.suspended != null) {
      need(run.suspended === true && unsent(run), "Eine ausgesetzte Reservierung darf noch nicht begonnen haben.");
      frozen.suspended = true;
    }
    if (run.selected != null) frozen.selected = preferenceLayer({ model: run.selected.model, effort: run.selected.effort });
    if (run.output != null) {
      need(run.status === "SUCCESS" || (run.observationTicket && ["APPROVAL", "BLOCKED"].includes(run.status)),
        "In der Sicherung fehlt der bestätigte Ergebnisstatus.");
      frozen.output = outputData(run.output);
    }
    return frozen;
  }

  function restoreCycles(saved, restored, seenSequences, reservedByAgent, seenObservations) {
    for (const field of ["cycles", "iterations", "iterationStarts", "groupStarts"]) {
      if (saved[field] != null) restored[field] = Object.fromEntries(Object.entries(saved[field]).map(([key, count]) => {
        need(positive(count) && (field !== "iterationStarts" || count <= (value(restored.iterations ?? {}, key) ?? 1)) &&
          (field !== "groupStarts" || count <= cycle(restored, key)), "Ungültiger gespeicherter Zyklus.");
        return [["cycles", "groupStarts"].includes(field) ? cycleKey(key) : id(key), count];
      }));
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
        return [cycleKey(group), status];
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
        need(value(restored.agents, agent) && (run.observationTicket ? run.attempts === 0 : positive(run.attempts)) && positive(run.generation) &&
          ["SUCCESS", "FAILURE", "WAITING"].includes(run.status) && Number.isSafeInteger(run.reservedAt) && run.reservedAt >= 0,
        "Ungültiger archivierter Arbeitszyklus in der Sicherung.");
        const receipt = copyReceipt(run, restored.plan.id, key);
        if (run.observationTicket) Object.assign(receipt, readObservation(restored, key, run, seenObservations));
        if (run.ticket) {
          readTicket(restored, key, run, seenSequences);
          receipt.ticket = run.ticket;
          const count = restored.consumption ? 1 : run.attempts;
          reservedByAgent.set(agent, (reservedByAgent.get(agent) ?? 0) + count);
        }
        need(receipt.status !== "SUCCESS" || receipt.observationTicket || (receipt.ticket && receipt.delivery && receipt.proof &&
          receipt.sentAt >= receipt.reservedAt), "In der Sicherung fehlt der archivierte Zustellnachweis.");
        return { ...receipt, step: key, agent };
      });
    }
  }

  function restoreTiming(state, saved, restored, now) {
    const times = (raw, allowed) => Object.fromEntries(Object.entries(raw ?? {}).map(([key, time]) => {
      need(allowed.includes(key), "Unbekannter gespeicherter Zeitauslöser.");
      return [id(key), milliseconds(time)];
    }));
    if (saved.eventTimes) restored.eventTimes = times(saved.eventTimes, restored.events);
    for (const [step, entry] of Object.entries(restored.eventScopes ?? {})) {
      entry.times = times(saved.eventScopes[step].times, entry.events);
    }
    if (!saved.timing) return;
    restored.timing = { activatedAt: milliseconds(saved.timing.activatedAt), steps: {}, groups: {} };
    const latched = [];
    for (const field of ["groups", "steps"]) for (const [key, entry] of Object.entries(saved.timing[field] ?? {})) {
      const step = field === "steps" && lookup(restored.plan.steps, key);
      const keyScope = step ? scope(restored, step).key : field === "groups" &&
        value(restored.plan.groupTriggers, key) && groupScope(restored, key);
      need(keyScope && entry.scope === keyScope && entry.startedAt >= restored.timing.activatedAt,
        "Die gespeicherte Zeitbedingung gehört zu einem anderen Arbeitszyklus.");
      const timing = { scope: entry.scope, startedAt: milliseconds(entry.startedAt) };
      if (entry.triggeredAt != null) {
        need(entry.triggeredAt >= timing.startedAt, "Ungültiger gespeicherter Auslöserzeitpunkt.");
        latched.push({ field, key, triggeredAt: milliseconds(entry.triggeredAt) });
      }
      put(restored.timing[field], key, timing);
    }
    refreshTiming(state, restored, now);
    for (const entry of latched) need(restored.timing[entry.field][entry.key]?.triggeredAt === entry.triggeredAt,
      "Der gespeicherte Auslöserzeitpunkt hat keinen passenden Nachweis.");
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
    const through = Object.values(before).reduce((sum, used) => sum + used, 0);
    const confirmed = saved.consumption.confirmed ?? recordedRuns(saved).filter(run => Number.isSafeInteger(run.sentAt)).length;
    need((saved.consumption.through == null || saved.consumption.through === through) &&
      Number.isSafeInteger(confirmed) && confirmed >= 0 && confirmed <= restored.sequence,
    "Ungültiger Budget- oder Zustellcheckpoint in der Sicherung.");
    restored.consumption = { before, reservations, through, confirmed };
  }

  function restoreBootstraps(saved, restored, seenSequences, reservedByAgent, chatId) {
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
      if (bootstrap.destination) {
        const raw = bootstrap.destination;
        frozen.destination = destinationBinding(restored, agentId, { ...raw.binding,
          conversationUrl: raw.binding?.url ?? raw.documentUrl }, chatId, bootstrap.status === "COMPLETE");
        need(equal(frozen.destination, raw), "Ungültiges Chatwechsel-Ziel in der Sicherung.");
      }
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

  function restore(state, backup, chatId, now) {
    const saved = backup?.pipeline;
    need(backup?.format === 1 && saved && positive(saved.revision) && Number.isSafeInteger(saved.sequence) && saved.sequence >= 0,
      "Ungültiges Sicherungsformat.");
    const plan = normalize(saved.plan, chatId, state);
    need(!state.pipelines.some(item => item.plan.id === plan.id), "Stelle nur einen fehlenden Ablauf wieder her.");
    routeAvailable(state, plan);
    const restored = initial(plan);
    restored.revision = saved.revision;
    restored.sequence = saved.sequence;
    restored.execution = { stepIds: executionScope(plan, saved.execution?.stepIds, true), test: saved.execution?.test === true };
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
      let creation;
      if (agent.creation != null) {
        const raw = agent.creation, step = lookup(plan.steps, raw.step), target = lookup(plan.agents, key);
        need(step?.action === "SEND" && step.agent === key && target?.target.kind === "NEW" && !target.binding &&
          raw.generation === agent.generation && ["DISPATCHED", "WAITING", "BLOCKED"].includes(raw.phase),
          "Ungültiger gespeicherter Anlageauftrag.", "INVALID_CREATION", "creation");
        creation = { id: info(raw.id, 128), step: step.id, generation: raw.generation, phase: raw.phase,
          controlKey: info(raw.controlKey, 65536), createdAt: milliseconds(raw.createdAt) };
        if (raw.tabId != null) creation.tabId = milliseconds(raw.tabId);
        for (const field of ["documentId", "visitId", "reasonCode"]) if (raw[field] != null) creation[field] = info(raw[field], 256);
        if (raw.projectUrl != null) {
          need(Binding.parse(raw.projectUrl)?.project && /\/project$/.test(Binding.parse(raw.projectUrl).canonical),
            "Ungültiges Anlageprojekt.", "INVALID_CREATION", "creation.projectUrl");
          creation.projectUrl = raw.projectUrl;
        }
        if (raw.modeSubmitted != null) {
          need(["REGULAR", "TEMPORARY"].includes(raw.modeSubmitted), "Ungültiger gespeicherter Moduswechsel.", "INVALID_CREATION", "modeSubmitted");
          creation.modeSubmitted = raw.modeSubmitted;
        }
        for (const field of ["projectSubmitted", "chatOpened"]) if (raw[field] === true) creation[field] = true;
      }
      return [id(key), { generation: agent.generation, used: agent.used, status: agent.status === "STOPPED" ? "STOPPED" : "PAUSED",
        ...(creation && { creation }), ...(agent.controlVersion != null && { controlVersion: agent.controlVersion }) }];
    }));
    need(plan.agents.every(agent => Number.isSafeInteger(value(restored.agents, agent.id)?.used) && withinLimit(value(restored.agents, agent.id).used, agent.budget)),
      "In der Sicherung fehlt ein gültiger Agentenstand.");
    const spent = Object.values(restored.agents).reduce((total, agent) => total + agent.used, 0);
    need(spent === restored.sequence, "Der Budgetverbrauch widerspricht der Zustellsequenz in der Sicherung.");
    restoreConsumption(saved, restored);
    restoreObservationState(saved, restored);
    const seenObservations = new Set();
    need(saved.controlVersion == null || Number.isSafeInteger(saved.controlVersion) && saved.controlVersion >= 0, "Ungültige Ausführungssteuerung.");
    restored.controlVersion = after(saved.controlVersion ?? 0, 1);
    for (const [field, valid] of [["stepControlVersions", key => lookup(plan.steps, key)],
      ["groupControlVersions", key => plan.steps.some(step => ancestry(plan, step.group).includes(key))]]) {
      restored[field] = Object.fromEntries(Object.entries(saved[field] ?? {}).map(([key, version]) => {
        need(valid(key) && Number.isSafeInteger(version) && version >= 0, "Ungültige Ausführungssteuerung.");
        return [key, version];
      }));
    }
    restored.stepControls = Object.fromEntries(Object.entries(saved.stepControls ?? {}).map(([key, status]) => {
      need(lookup(plan.steps, key) && ["PAUSED", "STOPPED"].includes(status), "Ungültige Schrittsteuerung.");
      return [key, status];
    }));
    restored.groups = Object.fromEntries(Object.entries(saved.groups ?? {}).filter(([, status]) => ["PAUSED", "STOPPED"].includes(status)));
    const seenSequences = new Set();
    const reservedByAgent = new Map();
    restored.runs = Object.fromEntries(Object.entries(saved.runs ?? {}).map(([key, run]) => {
      const step = lookup(plan.steps, key);
      need(run && (run.observationTicket ? run.attempts === 0 : positive(run.attempts)) && positive(run.generation) &&
        (terminal.has(run.status) || run.status === "WAITING" || (step && active.has(run.status))), "Ungültiger Ausführungsstand in der Sicherung.");
      need(Number.isSafeInteger(run.reservedAt) && run.reservedAt >= 0, "Ungültiger Zeitstempel in der Sicherung.");
      const frozen = copyReceipt(run, plan.id, key);
      if (run.observationTicket) Object.assign(frozen, readObservation(restored, key, run, seenObservations));
      if (run.inputVersions != null) {
        frozen.inputVersions = list(run.inputVersions).map(tuple => {
          need(Array.isArray(tuple) &&
            ((tuple[0] === "TEMPLATE" && tuple.length === 4 && id(tuple[1]) && positive(tuple[2]) && id(tuple[3])) ||
              (tuple[0] === "RESULT" && tuple.length === 2 && info(tuple[1], 2048))),
            "Ungültige Vorlagenversion in der Sicherung.");
          return tuple;
        });
      }
      if (run.ticket) {
        const tuple = readTicket(restored, key, run, seenSequences);
        // Legacy receipts conservatively retain every observed attempt.
        const count = restored.consumption ? 1 : run.attempts;
        if (active.has(run.status)) {
          need(value(restored.agents, step.agent)?.generation === run.generation && matchesSendIdentity(restored, lookup(plan.agents, step.agent), tuple[4]),
            "Die Sicherung enthält eine Zustellung mit veralteter Chatbindung.");
        }
        if (run.reservedAgent != null) {
          const agent = id(run.reservedAgent);
          need(value(restored.agents, agent) &&
            (!(active.has(run.status) || tuple[1] === restored.revision) ||
              (agent === step?.agent && matchesSendIdentity(restored, lookup(plan.agents, agent), tuple[4]))),
            "Ungültige Chatbindung in der Sicherung.");
          frozen.reservedAgent = agent;
          reservedByAgent.set(agent, (reservedByAgent.get(agent) ?? 0) + count);
        } else if (active.has(run.status) || tuple[1] === restored.revision) {
          need(step && matchesSendIdentity(restored, lookup(plan.agents, step.agent), tuple[4]), "Ungültige Chatbindung in der Sicherung.");
          reservedByAgent.set(step.agent, (reservedByAgent.get(step.agent) ?? 0) + count);
        }
        frozen.ticket = run.ticket;
      } else need(run.observationTicket || !active.has(run.status), "Eine offene Zustellreservierung fehlt in der Sicherung.");
      if (!frozen.observationTicket && ["WORKING", "APPROVAL", "BLOCKED", "SUCCESS"].includes(frozen.status)) {
        need(frozen.ticket && frozen.delivery && frozen.sentAt != null && frozen.sentAt >= frozen.reservedAt &&
          (frozen.status === "WORKING" || frozen.proof), "In der Sicherung fehlt der bestätigte Zustellnachweis.");
      }
      if (["RESERVED", "SUBMITTING"].includes(frozen.status) && !frozen.suspended) frozen.status = "UNKNOWN";
      return [id(key), frozen];
    }));
    restoreCycles(saved, restored, seenSequences, reservedByAgent, seenObservations);
    restoreTiming(state, saved, restored, now);
    if (saved.activation) {
      need(["MANUAL", "SCHEDULE"].includes(saved.activation.source) && positive(saved.activation.cycle) &&
        saved.activation.cycle <= cycle(restored, rootGroup), "Ungültiger gespeicherter Durchlaufstart.");
      restored.activation = { source: saved.activation.source, at: milliseconds(saved.activation.at), cycle: saved.activation.cycle,
        ...(saved.activation.scheduledAt != null && { scheduledAt: milliseconds(saved.activation.scheduledAt) }) };
    }
    if (saved.schedule && plan.schedule) restored.schedule = { enabled: false,
      ...(saved.schedule.nextAt != null && { nextAt: milliseconds(saved.schedule.nextAt) }),
      ...(saved.schedule.lastStartedAt != null && { lastStartedAt: milliseconds(saved.schedule.lastStartedAt) }) };
    restoreBootstraps(saved, restored, seenSequences, reservedByAgent, chatId);
    for (const step of plan.steps) {
      const run = current(restored, step.id);
      if (run === empty) continue;
      const expectedScope = scope(restored, step);
      const previous = run.scope && JSON.parse(run.scope);
      const previousGroups = previous?.[2].map(([group]) => group);
      const relocated = terminal.has(run.status) && run.ticket && previous &&
        JSON.parse(run.ticket)[1] < restored.revision && previous[3] === iteration(restored, step) &&
        !equal(previousGroups, scopeGroups(restored, step)) &&
        restored.history.some(plan => {
          const earlier = lookup(plan.steps, step.id);
          return earlier && equal(previousGroups, scopeGroups({ ...restored, plan }, earlier));
        });
      need((run.adoptedScope ?? run.scope) === expectedScope.key || (run.scope == null && !expectedScope.scoped) || relocated,
        "Der gespeicherte Ergebnis- oder Zustellnachweis gehört zu einem anderen Arbeitszyklus.");
    }
    need([...reservedByAgent].every(([agent, count]) => value(restored.agents, agent).used >= count),
      "Der Budgetverbrauch eines Agenten unterschreitet seine Zustellreservierungen in der Sicherung.");
    if (saved.pending != null) {
      need(saved.pending.revision === restored.revision, "Die vorgemerkte Ablaufversion in der Sicherung ist veraltet.");
      const next = normalize(saved.pending.plan, chatId, state);
      const changes = edits(state, restored, next, saved.pending.origin);
      deferUpdate(restored, next, changes, saved.pending.origin, saved.pending.proposal);
      if (saved.pending.proposal) {
        restored.pending.issue = "Der wiederhergestellte Planvorschlag braucht eine aktuelle Freigabe.";
        restored.pending.issueCode = "CONTROL_REVOKED";
        restored.pending.issuePath = "proposal";
      } else if (saved.pending.issue) restored.pending.issue = info(saved.pending.issue, 512);
      else if (!changes.active.length) {
        revise(restored, next, changes, false);
        transition(state, restored, now);
      }
    }
    need(consumption(restored).confirmed >= recordedRuns(restored).filter(run => Number.isSafeInteger(run.sentAt)).length,
      "Der Zustellcheckpoint unterschreitet die gespeicherten Zustellnachweise.");
    need(restored.observedCount >= recordedRuns(restored).filter(run => run.observationTicket && run.replyId != null).length,
      "Der Beobachtungscheckpoint unterschreitet die gespeicherten Antworten.");
    compactHistory(restored);
    const occupied = [];
    for (const claim of claims([...state.pipelines, restored])) {
      need(claim.resources.every(key => !occupied.some(other => conflictingResource(key, other))),
        "Die Sicherung kollidiert mit einer offenen Chat- oder Ressourcenreservierung.");
      occupied.push(...claim.resources);
    }
    state.pipelines.push(restored);
    return { state };
  }

  function apply(state, action, chatId) {
    const type = action.type.slice("pipeline/".length);
    const now = action.now ?? Date.now();
    need(Number.isSafeInteger(now) && now >= 0, "Ungültiger Zeitpunkt.");
    if (type === "validate") return { state, issues: validate(state, action.plan, chatId) };
    state.pipelines ??= [];
    if (!["view", "preview", "export", "pickerTarget"].includes(type)) {
      need(action.confirmed === true, "Eine ausdrückliche Bestätigung ist erforderlich.");
    }
    if (type === "stopAll") {
      state.automation = { stopped: true, version: after(state.automation?.version ?? 0, 1) };
      pauseAll(state);
      for (const pipeline of state.pipelines) pipeline.status = "STOPPED";
      return { state };
    }
    if (type === "pickerTarget") {
      const targets = state.pipelines.flatMap(pipeline => liveRuns(pipeline).flatMap(step => {
        const run = current(pipeline, step.id);
        const agent = lookup(pipeline.plan.agents, step.agent);
        return run.status === "RESERVED" && agent.url === action.conversationUrl && canCopy(state, pipeline, step, run) ?
          [{ ticket: run.ticket, expected: expected(state, pipeline, step), controlKey: controlKey(state, pipeline, step) }] : [];
      }));
      return { state, target: targets.length === 1 ? targets[0] : null };
    }
    if (type === "preferences") {
      state.preferences = preferenceLayer(action.preferences);
      state.lockedPreferences = preferenceLayer(action.lockedPreferences, "lockedPreferences");
      for (const pipeline of state.pipelines) normalize(pipeline.plan, chatId, state);
      need(!state.pipelines.some(pipeline => liveRuns(pipeline).some(step => current(pipeline, step.id).status === "SUBMITTING") ||
        Object.values(pipeline.agents).some(agent => agent.bootstrap?.status === "SUBMITTING")),
        "Kläre begonnene Zustellungen vor einer Änderung der globalen Vorgaben.");
      return { state };
    }
    if (type === "add") {
      const plan = normalize(action.plan, chatId, state);
      need(!state.pipelines.some(item => item.plan.id === plan.id), "Der Ablauf existiert bereits.");
      routeAvailable(state, plan);
      state.pipelines.push(initial(plan));
      return { state };
    }
    if (type === "restore") return restore(state, action.backup, chatId, now);

    const pipeline = state.pipelines.find(item => item.plan.id === action.pipelineId);
    need(pipeline, "Unbekannter Ablauf.");
    if (type === "view") return { state, ...inspect(state, pipeline, now),
      ...(action.includeReservedDrafts === true && { reservedDrafts: reservedDrafts(state, pipeline) }) };
    if (["reserve", "reserveBatch", "observe", "preview", "update", "rollback"].includes(type)) {
      need(action.revision === pipeline.revision, "Die Ablaufversion ist veraltet.", "STALE_REVISION", "revision");
    }
    if (type === "createTarget" || type === "targetProgress" || type === "bind") {
      const step = lookup(pipeline.plan.steps, action.step);
      const agent = step && value(pipeline.agents, step.agent);
      const target = step && lookup(pipeline.plan.agents, step.agent);
      need(step?.action === "SEND" && target.target.kind === "NEW", "Dieses Ziel wird nicht neu angelegt.", "INVALID_TARGET", "target");
      if (type === "targetProgress") {
        need(agent.creation?.id === action.creationId, "Der Anlageauftrag ist veraltet.", "CREATION_STALE", "creationId");
        const next = action.progress ?? {};
        need(resourcesAvailable(state, creationResources(pipeline, step.agent, { ...agent.creation, ...next }), action.creationId),
          "Das beobachtete Anlagedokument ist bereits reserviert.", "TARGET_BUSY", "binding");
        for (const key of ["tabId", "documentId", "visitId", "projectUrl"]) {
          if (next[key] == null) continue;
          need(agent.creation[key] == null || agent.creation[key] === next[key], "Die Anlageidentität hat sich geändert.", "BINDING_CHANGED", key);
          agent.creation[key] = key === "tabId" ? milliseconds(next[key]) : info(next[key], key === "projectUrl" ? 512 : 256);
        }
        if (next.modeSubmitted != null) {
          need(["REGULAR", "TEMPORARY"].includes(next.modeSubmitted) &&
            (agent.creation.modeSubmitted == null || agent.creation.modeSubmitted === next.modeSubmitted),
            "Der angeforderte Moduswechsel ist nicht zugeordnet.", "INVALID_CREATION", "modeSubmitted");
          agent.creation.modeSubmitted = next.modeSubmitted;
        }
        if (next.projectSubmitted === true) agent.creation.projectSubmitted = true;
        if (next.chatOpened === true) agent.creation.chatOpened = true;
        if (next.phase != null) {
          need(["WAITING", "BLOCKED"].includes(next.phase), "Ungültige Anlagephase.", "INVALID_CREATION", "phase");
          agent.creation.phase = next.phase;
        }
        if (next.reasonCode != null) agent.creation.reasonCode = info(next.reasonCode, 128);
        return { state, creation: agent.creation };
      }
      need(action.controlKey === controlKey(state, pipeline, step) && mayAct(state, pipeline, step),
        "Die Ausführungssteuerung wurde inzwischen geändert.", "CONTROL_REVOKED", "control");
      need(action.generation === agent.generation, "Die Chat-Generation ist veraltet.", "BINDING_CHANGED", "generation");
      need(inspect(state, pipeline, now).creationReady.includes(step.id) &&
        (expected(state, pipeline, step).execution !== "MANUAL" || pipeline.execution?.stepIds?.includes(step.id)),
        "Das neue Ziel ist noch nicht ausführbar.", "TARGET_NOT_READY", "step");
      if (type === "createTarget") {
        const previous = agent.creation;
        need(previous || !claims(state.pipelines).some(claim => claim.ticket === action.creationId),
          "Der Anlageauftrag ist bereits vergeben.", "CREATION_PENDING", "creationId");
        need(!previous || previous.id === action.creationId && previous.step === step.id &&
          (previous.phase === "WAITING" || previous.phase === "BLOCKED" && previous.controlKey !== action.controlKey) && Number.isSafeInteger(previous.tabId),
          "Die native Anlage ist noch ungeklärt.", "CREATION_PENDING", "creationId");
        agent.creation = { ...previous, id: info(action.creationId, 128), step: step.id, generation: agent.generation,
          controlKey: action.controlKey, phase: "DISPATCHED", createdAt: previous?.createdAt ?? now };
        return { state, creation: agent.creation };
      }
      const creation = agent.creation, observed = action.observation;
      need(creation?.id === action.creationId && creation.step === step.id && creation.controlKey === action.controlKey,
        "Die native Anlage ist nicht zugeordnet.", "CREATION_STALE", "creationId");
      need(observed?.status === "READY" && observed.empty === true && Number.isSafeInteger(observed.observedAt) &&
        observed.observedAt <= now && now - observed.observedAt <= 15000,
        "Ein leeres natives Ziel muss frisch beobachtet werden.", "BINDING_UNVERIFIED", "observation");
      const settings = expected(state, pipeline, step);
      need(observed.chatType === settings.chatType, "Der native Chattyp stimmt nicht überein.", "CHAT_TYPE_MISMATCH", "chatType");
      const verified = Preferences.verify(settings, observed);
      need(verified.ok, "Native Einstellungen sind nicht bestätigt.", verified.reason, "observation");
      const projectUrl = target.target.projectUrl ?? pipeline.plan.projectUrl;
      const project = Binding.parse(observed.projectUrl)?.project;
      if (target.target.projectName) need(creation.projectSubmitted === true && creation.projectUrl === observed.projectUrl,
        "Die Projektanlage ist nicht nativ bestätigt.", "PROJECT_IDENTITY_UNVERIFIED", "projectUrl");
      need(projectUrl ? project === Binding.parse(projectUrl)?.project : target.target.projectName ?
        project && observed.projectName === target.target.projectName : !project, "Das native Projekt stimmt nicht überein.", "PROJECT_MISMATCH", "projectUrl");
      need(Binding.parse(observed.conversationUrl)?.project === (project || null) && !Binding.durable(observed.conversationUrl),
        "Das native Ziel ist kein neuer Chat im gewählten Projekt.", "PROJECT_MISMATCH", "conversationUrl");
      for (const key of ["tabId", "documentId", "visitId"]) need(creation[key] == null || creation[key] === observed[key],
        "Die beobachtete Anlageidentität ist veraltet.", "BINDING_CHANGED", key);
      const normalized = targetBinding({ target: target.target, binding: { tabId: observed.tabId, documentId: observed.documentId,
        visitId: observed.visitId, documentUrl: observed.conversationUrl, chatType: observed.chatType,
        ...(project && { projectUrl: observed.projectUrl }) } }, projectUrl, chatId, null, "binding");
      need(resourcesAvailable(state, physicalResources(pipeline, { ...target, ...normalized }), creation.id),
        "Das beobachtete Ziel ist bereits reserviert.", "TARGET_BUSY", "binding");
      Object.assign(target, normalized);
      agent.generation += 1;
      delete agent.creation;
      transition(state, pipeline, now);
      return { state, binding: target.binding, generation: agent.generation };
    }
    if (type === "observe") {
      need(action.controlKey == null || action.controlKey === controlKey(state, pipeline, lookup(pipeline.plan.steps, action.step)),
        "Die Beobachtungssteuerung wurde geändert.", "CONTROL_REVOKED", "control");
      const result = startObservation(state, pipeline, action, now);
      transition(state, pipeline, now);
      return { state, ...result };
    }
    if (type === "observed") {
      const step = pipeline.plan.steps.find(entry => action.observationTicket && current(pipeline, entry.id).observationTicket === action.observationTicket);
      need(step?.action === "OBSERVE", "Die Antwortbeobachtung ist veraltet.");
      need(action.controlKey == null || action.controlKey === controlKey(state, pipeline, step),
        "Die Beobachtungssteuerung wurde geändert.", "CONTROL_REVOKED", "control");
      const accepted = observeReply(state, pipeline, step, current(pipeline, step.id), action.observation, action.output, now);
      transition(state, pipeline, now);
      return { state, accepted };
    }
    if (type === "reserve") return { state, ...reserve(state, pipeline, action.step, now, action.owner) };
    if (type === "reserveBatch") return { state, drafts: unique(list(action.steps)).map(step => reserve(state, pipeline, step, now)) };
    if (["preview", "update", "rollback"].includes(type)) {
      if (action.proposal != null) {
        need(action.origin === "AI" && !pipeline.pending, "Ein neuerer Planvorschlag wartet bereits auf Prüfung.", "CONTROL_REVOKED", "proposal");
        verifyProposal(state, pipeline, action.proposal, action.revision);
      }
      const previous = pipeline.history.at(-1);
      need(type !== "rollback" || previous, "Keine frühere Ablaufversion vorhanden.");
      const target = type === "rollback" ? {
        ...previous, agents: previous.agents.map(agent => {
          const current = lookup(pipeline.plan.agents, agent.id);
          return current ? { ...agent, target: current.target, binding: current.binding, url: current.url, chatId: current.chatId } : agent;
        })
      } : action.plan;
      const plan = normalize(target, chatId, state);
      const changes = edits(state, pipeline, plan, action.origin);
      if (type === "preview") return { state, changes };
      if (changes.active.length) {
        need(type === "update" && action.defer === true, "Klär die betroffenen laufenden Vorgänge vor der Änderung.");
        deferUpdate(pipeline, plan, changes, action.origin, action.proposal);
        return { state, changes, pending: true };
      }
      revise(pipeline, plan, changes, type === "rollback");
      transition(state, pipeline, now);
      return { state, changes };
    }
    if (type === "schedule") return { state, started: schedule(state, pipeline, action, now) };
    if (type === "start") {
      need(action.origin !== "AI" && (action.source ?? "MANUAL") === "MANUAL", "Ein automatischer Start braucht einen fälligen genehmigten Zeitplan.");
      if (state.automation) state.automation.stopped = false;
      if (pipeline.schedule) pipeline.schedule.enabled = false;
      pipeline.execution = { stepIds: executionScope(pipeline.plan, action.stepIds), test: action.test === true };
      activate(state, pipeline, now, "MANUAL");
      return { state };
    }
    if (type === "cancelUpdate") {
      delete pipeline.pending;
      return { state };
    }
    if (type === "control") {
      const status = action.status;
      if (action.controlKey != null) {
        const source = lookup(pipeline.plan.steps, action.sourceStep);
        need(source && source.agent === action.agent && controlsAllow(state, pipeline, source) &&
          action.controlKey === controlKey(state, pipeline, source), "Die Ausführungssteuerung wurde inzwischen geändert.", "CONTROL_REVOKED", "control");
      }
      need([action.agent, action.group, action.step].filter(key => key != null).length <= 1, "Wähle genau einen Steuerungsbereich.", "CONTROL_SCOPE", "control");
      need(["PAUSED", "READY", "STOPPED"].includes(status), "Ungültiger Betriebszustand.");
      need(status !== "READY" || !state.automation?.stopped, "Globaler Notstopp; ausdrücklich neu starten.", "GLOBAL_STOPPED", "control");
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
        put(pipeline.groupControlVersions ??= {}, action.group, after(value(pipeline.groupControlVersions ?? {}, action.group) ?? 0, 1));
        if (status === "READY") delete pipeline.groups[action.group];
        else put(pipeline.groups, action.group, status);
      } else if (action.step) {
        need(lookup(pipeline.plan.steps, action.step), "Unbekannter Schritt.", "CONTROL_SCOPE", "step");
        put(pipeline.stepControlVersions ??= {}, action.step, after(value(pipeline.stepControlVersions ?? {}, action.step) ?? 0, 1));
        if (status === "READY") delete (pipeline.stepControls ?? {})[action.step];
        else put(pipeline.stepControls ??= {}, action.step, status);
      } else {
        pipeline.controlVersion = after(pipeline.controlVersion ?? 0, 1);
        pipeline.status = status;
        if (status === "READY" && !pipeline.timing) {
          pipeline.timing = { activatedAt: now, steps: {} };
          pipeline.activation = { source: "MANUAL", at: now, cycle: cycle(pipeline, rootGroup) };
        }
        if (status !== "READY" && pipeline.schedule) pipeline.schedule.enabled = false;
      }
      refreshClaims(state, pipeline);
      cancelObservations(pipeline, step => action.agent ? step.agent === action.agent :
        action.group ? ancestry(pipeline.plan, step.group).includes(action.group) : action.step ? step.id === action.step : true);
      refreshTiming(state, pipeline, now);
      return { state };
    }
    if (type === "event") {
      const event = id(action.event);
      const targets = pipeline.plan.steps.filter(step => step.events.includes(event));
      need(targets.length, "Unbekannte Voraussetzung.");
      if (action.scopes == null) {
        need(targets.every(step => !scope(pipeline, step).scoped), "Bestätige das Ereignis für den aktuellen Arbeitszyklus.");
        if (!pipeline.events.includes(event)) {
          pipeline.events.push(event);
          put(pipeline.eventTimes ??= {}, event, now);
        }
      } else {
        const scoped = new Map(targets.map(step => [scope(pipeline, step).key, step.id]));
        const keys = unique(list(action.scopes));
        need(keys.length && keys.every(key => scoped.has(key)), "Das Ereignis gehört zu einem veralteten Arbeitszyklus.");
        for (const key of keys) {
          const stepId = scoped.get(key);
          const entry = value(pipeline.eventScopes ?? {}, stepId);
          const events = entry?.key === key ? entry.events : [];
          const times = entry?.key === key ? entry.times ?? {} : {};
          if (!events.includes(event)) put(times, event, now);
          put(pipeline.eventScopes ??= {}, stepId, { key, events: [...new Set([...events, event])], times });
        }
      }
      refreshTiming(state, pipeline, now);
      return { state };
    }
    if (type === "handoffReserve") {
      if (action.autoPause === true) {
        const agent = value(pipeline.agents, action.agent);
        const step = lookup(pipeline.plan.steps, action.step);
        need(agent?.status === "READY" && step && mayAct(state, pipeline, step) &&
          (action.controlKey == null || action.controlKey === controlKey(state, pipeline, step)) &&
          action.controlVersion === (agent.controlVersion ?? 0), "Der automatische Chatwechsel wurde inzwischen pausiert oder verändert.");
        agent.status = "PAUSED";
        agent.controlVersion = (agent.controlVersion ?? 0) + 1;
        delete agent.pauseReason;
      }
      return { state, ...reserveHandoff(state, pipeline, action, now) };
    }
    if (type === "handoff") {
      const report = handoff(state, pipeline, action, chatId, now);
      transition(state, pipeline, now);
      return { state, ...report };
    }
    if (type === "export") {
      consumption(pipeline);
      return { state, backup: { format: 1, pipeline } };
    }

    const bootstrapAgent = Object.keys(pipeline.agents).find(agent =>
      action.ticket && value(pipeline.agents, agent).bootstrap?.ticket === action.ticket);
    if (bootstrapAgent && ["begin", "delivery"].includes(type)) {
      updateBootstrap(state, pipeline, bootstrapAgent, action, now, chatId);
      transition(state, pipeline, now);
      return { state };
    }

    const observationResult = type === "result" && action.observationTicket != null;
    const step = pipeline.plan.steps.find(entry => observationResult ?
      current(pipeline, entry.id).observationTicket === action.observationTicket :
      current(pipeline, entry.id).ticket === action.ticket && action.ticket);
    need(step, observationResult ? "Die Antwortfreigabe ist veraltet." : "Die Zustellreservierung ist veraltet.");
    const run = current(pipeline, step.id);
    const agent = value(pipeline.agents, step.agent);
    need(run.generation === agent.generation, "Die Chat-Generation ist veraltet.");
    if (type === "begin") {
      need(action.controlKey == null || action.controlKey === controlKey(state, pipeline, step), "Die Ausführungssteuerung wurde inzwischen geändert.", "CONTROL_REVOKED", "control");
      need(run.status === "RESERVED" && run.startedAt == null && run.sentAt == null && reservationRevision(pipeline, step, run) && maySend(state, pipeline, step) && ownsSend(state, pipeline, step, run),
        "Diese Reservierung ist nicht zur Zustellung freigegeben.");
      need(currentInputs(state, pipeline, step, run), "Die bestätigte Prompt-Quelle hat sich geändert. Kläre zuerst diesen Entwurf.");
      need(run.observedAt == null || action.observation?.observedAt > run.observedAt,
        "Die Sichtprüfung ist älter als die letzte technische Beobachtung.");
      const target = lookup(pipeline.plan.agents, step.agent);
      if (target.binding?.documentUrl && !target.url) {
        need(Binding.matches(target.binding, action.observation) && action.observation?.conversationUrl === target.binding.documentUrl,
          "Das vorbereitete Dokument wurde gewechselt.", "BINDING_CHANGED", "observation");
      } else if (action.observation?.conversationUrl) {
        need(chatId(action.observation.conversationUrl, target.binding?.projectUrl ?? target.target.projectUrl ?? pipeline.plan.projectUrl) === target.chatId,
          "Die beobachtete Chatadresse gehört nicht zur Zustellreservierung.");
      }
      const check = Preferences.checkDelivery({
        expected: expected(state, pipeline, step), bindingKey: run.ticket, armedAt: run.reservedAt, observation: action.observation, now
      });
      need(check.ok, "Native Einstellungsprüfung: " + check.reason, check.reason, "observation");
      run.status = "SUBMITTING";
      run.sendControlKey = controlKey(state, pipeline, step);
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
          const target = lookup(pipeline.plan.agents, step.agent);
          if (target.binding?.documentUrl && !target.url && target.binding.chatType === "REGULAR") {
            need(Binding.matches(target.binding, action) && Binding.durable(action.conversationUrl),
              "Die neue Chatadresse braucht die ursprüngliche native Zustellidentität.", "BINDING_CHANGED", "delivery");
            const identity = chatId(action.conversationUrl, target.binding.projectUrl);
            need(resourcesAvailable(state, [JSON.stringify(["CHAT", identity])], run.ticket), "Der Zielchat ist bereits reserviert.", "TARGET_BUSY", "delivery");
            target.binding.url = action.conversationUrl;
            target.url = action.conversationUrl;
            target.chatId = identity;
          }
          consumption(pipeline).confirmed += 1;
          run.status = "WORKING";
          run.sentAt = now;
        } else settle(run, step, now, "FAILURE", run.delivery, hasBudget(pipeline, step.agent));
      }
      transition(state, pipeline, now);
      return { state };
    }
    if (type === "result") {
      const outcome = action.outcome;
      if (observationResult) need(action.ticket == null && step.action === "OBSERVE" && step.completion === "APPROVAL" &&
        ["APPROVAL", "BLOCKED"].includes(run.status) && run.scope === scope(pipeline, step).key &&
        JSON.parse(run.observationTicket)[4] === physicalKey(pipeline, lookup(pipeline.plan.agents, step.agent)),
        "Die Antwortfreigabe braucht die passende abgeschlossene Beobachtung.");
      need(["WORKING", "BLOCKED", "APPROVAL"].includes(run.status), "Die fachliche Quittung braucht eine bestätigte Zustellung.");
      need(["SUCCESS", "FAILURE", "BLOCKED", "APPROVAL"].includes(outcome), "Ungültiger fachlicher Zustand.");
      need(outcome !== "SUCCESS" || step.completion !== "RESPONSE", "Der vollständig beobachtete Antwortabschluss steht aus.");
      need(outcome !== "SUCCESS" || step.completion !== "APPROVAL" || run.status === "APPROVAL", "Die fachliche Freigabe steht aus.");
      need(action.output == null || outcome === "SUCCESS", "Ergebnisse brauchen einen bestätigten Erfolg.");
      need(action.failureKind == null || (outcome === "FAILURE" && ["TECHNICAL", "DOMAIN"].includes(action.failureKind)), "Ungültige Fehlerart.");
      if (action.output != null) run.output = outputFor(pipeline, step, action.output);
      if (observationResult && outcome === "FAILURE") delete run.output;
      settle(run, step, now, outcome, info(action.proof, 512),
        !observationResult && action.failureKind !== "DOMAIN" && hasBudget(pipeline, step.agent));
      transition(state, pipeline, now);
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
      if (run.technical === "DRAFT" && agent.status !== "STOPPED") {
        if (agent.status !== "PAUSED" || agent.pauseReason) agent.controlVersion = after(agent.controlVersion ?? 0, 1);
        agent.status = "PAUSED";
        delete agent.pauseReason;
      }
      if (["DISCONNECTED", "LOGIN", "LIMIT", "UNSUPPORTED"].includes(run.technical) && agent.status !== "STOPPED") {
        if (agent.status !== "PAUSED" || agent.pauseReason) agent.pauseReason = run.technical;
        agent.status = "PAUSED";
      }
      run.recovery = report.recovery;
      transition(state, pipeline, now);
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
    need(hasSendBinding(pipeline, step), "Dieser Schritt hat keine gültige Sendebindung für einen Chatwechsel.");
    return { binding, agent, step, run, reference: info(checkpoint.reference, 512) };
  }

  function reserveHandoff(state, pipeline, action, now) {
    const { binding, agent, step, run, reference } = handoffSource(pipeline, action, true);
    need(canHandoff(state, pipeline, step), "Der Chatwechsel ist pausiert, gestoppt oder außerhalb der Auswahl.", "CONTROL_REVOKED", "control");
    if (pendingBootstrap(agent)) {
      const previous = agent.bootstrap;
      need(previous.sourceTicket === run.ticket && previous.generation === agent.generation &&
        previous.step === step.id && previous.checkpoint === reference, "Ein anderer Chatwechsel ist noch ungeklärt.");
      return { ticket: previous.ticket, expected: expected(state, pipeline, step), status: previous.status, existing: true };
    }
    need(hasBudget(pipeline, binding.id), "Das Agentenbudget erlaubt keine weitere Chatwechsel-Zustellung.");
    consume(pipeline, binding.id);
    const ticket = JSON.stringify([pipeline.plan.id, pipeline.revision, step.id, agent.generation, sendIdentity(pipeline, binding), pipeline.sequence]);
    agent.bootstrap = {
      ticket, status: "RESERVED", attempts: 1, generation: agent.generation, step: step.id,
      reservedAgent: binding.id, reservedAt: now, scope: scope(pipeline, step).key, controlVersion: agent.controlVersion ?? 0,
      sourceTicket: run.ticket, checkpoint: reference, ...(run.status === "RESERVED" && { sourceUnsent: true }),
      ...(action.owner != null && { owner: info(action.owner, 128) })
    };
    return { ticket, expected: expected(state, pipeline, step), status: "RESERVED", existing: false };
  }

  function updateBootstrap(state, pipeline, agentId, action, now, chatId) {
    const agent = value(pipeline.agents, agentId);
    const bootstrap = agent.bootstrap;
    need(bootstrap.generation === agent.generation, "Die Chatwechsel-Generation ist veraltet.");
    if (action.type === "pipeline/begin") {
      const { step } = handoffSource(pipeline, { agent: agentId, generation: bootstrap.generation, step: bootstrap.step,
        checkpoint: { step: bootstrap.step, generation: bootstrap.generation, ticket: bootstrap.sourceTicket, reference: bootstrap.checkpoint } }, bootstrap.sourceUnsent === true);
      need(bootstrap.status === "RESERVED" && bootstrap.startedAt == null &&
        bootstrap.controlVersion === (agent.controlVersion ?? 0) && canHandoff(state, pipeline, step) &&
        (action.controlKey == null || action.controlKey === controlKey(state, pipeline, step)) &&
        (!pendingFor(pipeline, step) || pipeline.pending?.active.includes(step.id)),
        "Diese Chatwechsel-Reservierung ist nicht zur Zustellung freigegeben.");
      const check = Preferences.checkDelivery({ expected: expected(state, pipeline, step), bindingKey: bootstrap.ticket,
        armedAt: bootstrap.reservedAt, observation: action.observation, now });
      need(check.ok, "Native Einstellungsprüfung: " + check.reason, check.reason, "observation");
      const destination = claimDestination(state, pipeline, agentId, action.observation, chatId);
      if (destination) bootstrap.destination = destination;
      bootstrap.status = "SUBMITTING";
      bootstrap.sendControlKey = controlKey(state, pipeline, step);
      bootstrap.startedAt = now;
      bootstrap.selected = check.selected;
      bootstrap.selectedAt = action.observation.observedAt;
      return;
    }
    const outcome = action.outcome;
    need(["SENT", "NOT_SENT", "UNKNOWN"].includes(outcome) &&
      (["SUBMITTING", "UNKNOWN"].includes(bootstrap.status) || (bootstrap.status === "RESERVED" && outcome === "NOT_SENT")),
    "Diese Chatwechsel-Zustellung kann nicht erneut dokumentiert werden.");
    const destination = claimDestination(state, pipeline, agentId, action, chatId);
    if (destination) bootstrap.destination = destination;
    if (outcome === "UNKNOWN") bootstrap.status = "UNKNOWN";
    else {
      bootstrap.delivery = info(action.proof, 512);
      bootstrap.status = outcome === "SENT" ? "SENT" : "FAILURE";
      if (outcome === "SENT") {
        consumption(pipeline).confirmed += 1;
        bootstrap.sentAt = now;
      }
      else bootstrap.finishedAt = now;
    }
  }

  function handoff(state, pipeline, action, chatId, now) {
    const allowReserved = Boolean(action.bootstrapTicket && value(pipeline.agents, action.agent)?.bootstrap?.sourceUnsent);
    const { binding, agent, step, run, reference } = handoffSource(pipeline, action, allowReserved);
    const bootstrap = agent.bootstrap;
    if (action.resume === true) {
      need(canHandoff(state, pipeline, step) &&
        (action.controlKey == null || action.controlKey === controlKey(state, pipeline, step)) &&
        action.controlVersion === (agent.controlVersion ?? 0) && bootstrap?.controlVersion === action.controlVersion,
        "Der automatische Chatwechsel wurde inzwischen pausiert oder verändert.");
    }
    if (action.bootstrapTicket != null || pendingBootstrap(agent)) {
      need(bootstrap?.ticket === action.bootstrapTicket && bootstrap.status === "SENT" &&
        bootstrap.sourceTicket === run.ticket && bootstrap.generation === agent.generation &&
        bootstrap.step === step.id && bootstrap.checkpoint === reference,
      "Der Chatwechsel braucht die bestätigte Zustellung seiner eigenen Vorbereitung.");
    }
    const next = chatId(action.url, binding.binding?.projectUrl ?? binding.target.projectUrl ?? pipeline.plan.projectUrl);
    need(next !== binding.chatId, "Der Ersatzchat braucht eine neue stabile Adresse.");
    const destination = action.bootstrapTicket ? claimDestination(state, pipeline, action.agent, { ...action, conversationUrl: action.url }, chatId) : undefined;
    if (destination) bootstrap.destination = destination;
    need(!destination?.chatId || destination.chatId === next, "Das bestätigte Chatwechsel-Ziel ist veraltet.");
    need(resourcesAvailable(state, [JSON.stringify(["CHAT", next])], action.bootstrapTicket), "Der Ersatzchat ist bereits reserviert.");
    const replacement = { ...binding, target: binding.target.kind === "EXISTING" ? { kind: "EXISTING", url: action.url } : binding.target,
      binding: { ...destination?.binding, ...(binding.binding?.projectUrl && { projectUrl: binding.binding.projectUrl }), url: action.url }, url: action.url, chatId: next };
    const updated = { ...pipeline.plan, agents: pipeline.plan.agents.map(entry => entry === binding ? replacement : entry) };
    routeAvailable(state, updated, pipeline);
    pipeline.retired.push(binding.chatId);
    pipeline.plan = updated;
    pipeline.revision += 1;
    if (pipeline.pending && !pipeline.pending.issue && pipeline.pending.revision === pipeline.revision - 1) {
      pipeline.pending.revision = pipeline.revision;
      pipeline.pending.plan.agents = pipeline.pending.plan.agents.map(entry =>
        entry.id === binding.id ? { ...entry, target: replacement.target, binding: replacement.binding, url: action.url, chatId: next } : entry);
    }
    agent.generation += 1;
    run.checkpoint = reference;
    if (action.bootstrapTicket) {
      bootstrap.status = "COMPLETE";
      bootstrap.finishedAt = now;
    }
    run.status = "WAITING";
    delete run.suspended;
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

  return Object.freeze({ apply, canCopy, canSendBootstrap, canAct: mayAct, canHandoff, controlKey, migrate, pauseAll });
});
