import dagre from "@dagrejs/dagre";

export const nodeSize = { width: 220, height: 104 };
export const stepName = step => step?.title || step?.prompt?.split("\n")[0]?.slice(0, 100) || "Aufgabe offen";
export const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
export const observationFreshness = 15000;
export const nullableNumber = value => value == null || String(value).trim() === "" ? null : Number(value);

const statusNames = {
  READY: "Bereit", WAITING: "Wartet", PAUSED: "Pausiert", STOPPED: "Gestoppt",
  RESERVED: "Reserviert", SUBMITTING: "Zustellung offen", UNKNOWN: "Zustellung unklar",
  WORKING: "Zugestellt", APPROVAL: "Freigabe erteilt", SUCCESS: "Abgeschlossen",
  FAILURE: "Fehlgeschlagen", SKIPPED: "Übersprungen", BLOCKED: "Blockiert"
};
const observedNames = {
  THINKING: "Denkt", GENERATING: "Antwortet", ANSWERED: "Antwort beobachtet",
  DISCONNECTED: "Verbindung fehlt", LOGIN: "Anmeldung nötig", LIMIT: "Limit erreicht",
  HUNG: "Stillstand bestätigt", UNSUPPORTED: "Beobachtung nicht verfügbar"
};

export function displayStatus(row, now) {
  if (!row) return { tone: "draft", label: "Entwurf", liveActive: false };
  const { status, technical, observedAt } = row;
  const observedCurrent = Number.isFinite(observedAt) && observedAt <= now && now - observedAt < observationFreshness;
  const stale = Number.isFinite(observedAt) && now - observedAt >= observationFreshness;
  const liveActive = status === "WORKING" && observedCurrent && ["THINKING", "GENERATING"].includes(technical);
  if (status === "WORKING" && (!observedCurrent || !observedNames[technical])) return {
    tone: "unknown", label: stale ? "Veraltet" : "Unbekannt", liveActive,
    reason: row.reason || (stale ? "Zugestellt · letzte Beobachtung veraltet" : "Zugestellt · aktueller Chatzustand unbekannt")
  };
  const observed = status === "WORKING" && observedCurrent ? observedNames[technical] : null;
  const deadline = status === "WAITING" && Number.isSafeInteger(row.readyAt) && row.readyAt > now
    ? new Date(row.readyAt).toLocaleString() : "";
  return {
    tone: status === "SUCCESS" ? "done" : ["UNKNOWN", "BLOCKED", "FAILURE"].includes(status) ? "blocked"
      : liveActive ? "active" : statusNames[status] ? status.toLowerCase() : "unknown",
    label: observed ?? statusNames[status] ?? "Unbekannt",
    reason: [row.reason || (status === "BLOCKED" && observedCurrent ? observedNames[technical] : "") || "", deadline].filter(Boolean).join(" · "), liveActive
  };
}

// Every configured agent counts once. Fresh activity wins, then blockers, unknown,
// open work and finally all-success/skipped work. Agents without steps remain open.
export function countAgents(agents, rows, now) {
  const grouped = new Map(agents.map(agent => [agent.id, []]));
  for (const row of rows) grouped.get(row.agent)?.push(row);
  const counts = { active: 0, blocked: 0, unknown: 0, waiting: 0, done: 0 };
  for (const steps of grouped.values()) {
    const shown = steps.map(row => displayStatus(row, now));
    const status = shown.some(row => row.liveActive) ? "active"
      : steps.some(row => ["UNKNOWN", "BLOCKED", "FAILURE"].includes(row.status)) ? "blocked"
      : shown.some(row => row.tone === "unknown") ? "unknown"
      : !steps.length || steps.some(row => !["SUCCESS", "SKIPPED"].includes(row.status)) ? "waiting" : "done";
    counts[status]++;
  }
  return counts;
}

export function groupAncestry(plan, group) {
  const names = [];
  while (group && group !== "default" && !names.includes(group)) {
    names.push(group);
    group = plan.groupParents?.[group];
  }
  return names;
}

export function executionStepIds(plan, selected) {
  const ids = new Set(selected);
  return plan.steps.filter(step => ids.has(step.id) || groupAncestry(plan, step.group).some(group => ids.has(`group:${group}`)))
    .map(step => step.id);
}

export function groupMembers(plan, group) {
  return plan.steps.filter(step => groupAncestry(plan, step.group).includes(group));
}

// Copy configuration only. Existing runtime results, deliveries and budgets are never cloned.
export function copyGroup(plan, origin, group, { agentMap = {}, createId = () => `schritt-${crypto.randomUUID().slice(0, 12)}` } = {}) {
  const members = groupMembers(origin, group);
  if (!members.length) throw new Error("Die Gruppe enthält keine Schritte.");
  const crossPlan = origin.id !== plan.id;
  const ids = new Map(members.map(step => [step.id, createId()]));
  if (crossPlan && members.some(step => !plan.agents.some(agent => agent.id === agentMap[step.agent]))) {
    throw new Error("Ordne jede Rolle einem vorhandenen Chat dieses Ablaufs zu.");
  }
  const occupied = new Set(plan.steps.flatMap(step => groupAncestry(plan, step.group)));
  const groups = new Map();
  for (const step of members) {
    for (const name of groupAncestry(origin, step.group)) {
      if (!groups.has(name)) {
        const base = `${name.slice(0, 54)}-kopie`;
        let candidate = base;
        for (let index = 2; occupied.has(candidate); index++) {
          const suffix = `-${index}`;
          candidate = `${base.slice(0, 63 - suffix.length)}${suffix}`;
        }
        groups.set(name, candidate);
        occupied.add(candidate);
      }
      if (name === group) break;
    }
  }
  const contained = edge => edge.group ? groups.has(edge.group) && (!edge.resultStep || ids.has(edge.resultStep)) : ids.has(edge.step);
  if (crossPlan && (members.some(step => (step.needs ?? []).some(link => !contained(link)) ||
      (step.promptSources ?? []).some(link => link.type === "RESULT" && !ids.has(link.step))) ||
      [...groups.keys()].some(group => origin.groupTriggers?.[group]?.needs?.some(link => !contained(link))))) {
    throw new Error("Die Gruppe verwendet Schritte außerhalb ihrer Gruppe. Übernimm die übergeordnete, vollständige Gruppe.");
  }
  const remapEdge = edge => edge.group ? { ...edge, group: groups.get(edge.group) ?? edge.group,
    ...(edge.resultStep && { resultStep: ids.get(edge.resultStep) ?? edge.resultStep }) } :
    { ...edge, step: ids.get(edge.step) ?? edge.step };
  const steps = members.map(step => ({
    ...step, id: ids.get(step.id), group: groups.get(step.group), agent: crossPlan ? agentMap[step.agent] : step.agent,
    ...(crossPlan && { variables: { ...origin.variables, ...step.variables } }),
    needs: step.needs?.map(remapEdge),
    promptSources: step.promptSources?.map(link => link.type === "RESULT" ? { ...link, step: ids.get(link.step) ?? link.step }
      : crossPlan && link.type === "TEMPLATE" && (!link.pipeline || link.pipeline === origin.id) ? { ...link, pipeline: origin.id } : { ...link })
  }));
  const updated = { ...plan, steps: [...plan.steps, ...steps] };
  for (const key of ["groupParents", "groupLimits", "groupRepeats", "groupPreferences", "groupRepeatWhile", "groupExecution", "groupTriggers"]) {
    const values = { ...plan[key] };
    for (const [source, target] of groups) {
      const value = origin[key]?.[source];
      if (value === undefined) continue;
      if (key === "groupParents") { if (groups.has(value)) values[target] = groups.get(value); }
      else if (key === "groupRepeatWhile") values[target] = { ...value, step: ids.get(value.step) };
      else if (key === "groupTriggers") values[target] = { ...value, needs: value.needs.map(remapEdge) };
      else values[target] = value && typeof value === "object" ? { ...value } : value;
    }
    if (Object.keys(values).length) updated[key] = values;
  }
  return { plan: updated, ids: [...ids.values()], group: groups.get(group) };
}

// React Flow supplies relative positions. Resolve moved parents and children together once.
export function applyNodeMoves(nodes, changes) {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const positions = new Map(changes.map(change => [change.id, change.position]));
  const absolute = new Map();
  function resolve(id) {
    if (absolute.has(id)) return absolute.get(id);
    const node = byId.get(id);
    const point = positions.get(id) ?? node.position;
    const parent = node.parentId && byId.has(node.parentId) ? resolve(node.parentId) : { x: 0, y: 0 };
    const resolved = { x: point.x + parent.x, y: point.y + parent.y };
    absolute.set(id, resolved);
    return resolved;
  }
  return Object.fromEntries(nodes.filter(node => node.type === "step").map(node => [node.id, resolve(node.id)]));
}

export function updateStep(plan, id, update) {
  return { ...plan, steps: plan.steps.map(step => step.id === id ? update(step) : step) };
}

export function changeConnection(plan, from, to, kind, remove = false) {
  if (from === to || !plan.steps.some(step => step.id === from)) return plan;
  return updateStep(plan, to, step => {
    if (kind === "prompt") {
      const links = step.promptSources ?? [];
      const match = link => link.type === "RESULT" && link.step === from;
      if (!remove && links.some(match)) return step;
      return { ...step, promptSources: remove ? links.filter(link => !match(link)) : [...links, { type: "RESULT", step: from }] };
    }
    const needs = step.needs ?? [];
    if (!remove && needs.some(edge => edge.step === from)) return step;
    return { ...step, needs: remove ? needs.filter(edge => edge.step !== from) : [...needs, { step: from, on: "SUCCESS" }] };
  });
}

export function insertOnConnection(plan, step, from, to) {
  const downstream = plan.steps.find(entry => entry.id === to);
  const previous = downstream?.needs?.find(edge => edge.step === from);
  if (!previous) return plan;
  const updated = updateStep(plan, to, entry => ({
    ...entry, needs: entry.needs.map(edge => edge.step === from ? { step: step.id, on: "SUCCESS" } : edge)
  }));
  return { ...updated, steps: [...updated.steps, { ...step, group: downstream.group, needs: [previous] }] };
}

function retainGroups(plan, steps) {
  const memberships = new Map(steps.map(step => {
    const groups = new Set();
    let group = step.group ?? "default";
    while (group && !groups.has(group)) {
      groups.add(group);
      group = Object.hasOwn(plan.groupParents ?? {}, group) ? plan.groupParents[group] : undefined;
    }
    return [step.id, groups];
  }));
  const groups = new Set([...memberships.values()].flatMap(parentGroups => [...parentGroups]));
  const validEdge = edge => edge.group ? groups.has(edge.group) && (!edge.resultStep || memberships.get(edge.resultStep)?.has(edge.group)) : memberships.has(edge.step);
  const updated = { ...plan, steps: steps.map(step => ({ ...step, needs: step.needs?.filter(validEdge) })) };
  if (plan.groupTriggers) updated.groupTriggers = Object.fromEntries(Object.entries(plan.groupTriggers)
    .filter(([group]) => groups.has(group)).map(([group, trigger]) => [group, { ...trigger, needs: trigger.needs.filter(validEdge) }]));
  for (const key of ["groupLimits", "groupRepeats", "groupPreferences", "groupParents", "groupExecution"]) {
    if (plan[key]) updated[key] = Object.fromEntries(Object.entries(plan[key]).filter(([group]) => groups.has(group)));
  }
  if (plan.groupRepeatWhile) {
    updated.groupRepeatWhile = Object.fromEntries(Object.entries(plan.groupRepeatWhile)
      .filter(([group, rule]) => memberships.get(rule.step)?.has(group)));
    for (const group of Object.keys(plan.groupRepeatWhile)) {
      if (!Object.hasOwn(updated.groupRepeatWhile, group) && updated.groupRepeats) delete updated.groupRepeats[group];
    }
  }
  return updated;
}

export function moveToGroup(plan, ids, group) {
  return retainGroups(plan, plan.steps.map(step => ids.includes(step.id) ? { ...step, group } : step));
}

export function removeSteps(plan, ids) {
  return retainGroups(plan, plan.steps.filter(step => !ids.includes(step.id)).map(step => ({
    ...step,
    needs: step.needs?.filter(edge => !ids.includes(edge.step)),
    promptSources: step.promptSources?.filter(link => link.type !== "RESULT" || !ids.includes(link.step))
  })));
}

export function withTemplateSource(plan, stepId, origin, template, copy = false) {
  if (!Object.hasOwn(origin.templates ?? {}, template)) return plan;
  const crossProject = origin.id !== plan.id;
  let updated = plan;
  if (copy) {
    const text = origin.templates[template];
    const original = template;
    for (let index = 2; Object.hasOwn(plan.templates ?? {}, template); index++) {
      const suffix = "-" + index;
      template = original.slice(0, 63 - suffix.length) + suffix;
    }
    updated = { ...plan, templates: { ...plan.templates, [template]: text } };
  }
  const pipeline = crossProject && !copy ? origin.id : undefined;
  return updateStep(updated, stepId, step => {
    const sources = step.promptSources ?? [];
    if (sources.some(source => source.type === "TEMPLATE" && source.template === template && source.pipeline === pipeline)) return step;
    return { ...step, promptSources: [...sources, { type: "TEMPLATE", template, ...(pipeline && { pipeline }) }] };
  });
}

export function placeSteps(steps, direction) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: direction, ranksep: 108, nodesep: 54 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const step of steps) graph.setNode(step.id, { ...nodeSize });
  for (const step of steps) {
    for (const edge of step.needs ?? []) if (graph.hasNode(edge.step)) graph.setEdge(edge.step, step.id);
  }
  dagre.layout(graph);
  return Object.fromEntries(steps.map(({ id }) => {
    const { x, y } = graph.node(id);
    return [id, { x: x - nodeSize.width / 2 + 44, y: y - nodeSize.height / 2 + 68 }];
  }));
}
