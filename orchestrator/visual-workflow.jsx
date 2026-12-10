import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, useUpdateNodeInternals } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./visual-workflow.css";
import {
  applyNodeMoves, changeConnection, copyGroup, countAgents, displayStatus, executionStepIds, groupAncestry, groupMembers, identifier,
  insertOnConnection, moveToGroup, nodeSize, nullableNumber, observationFreshness, placeSteps, removeSteps, stepName, updateStep
} from "./visual-workflow-model.mjs";
import { PromptSources } from "./visual-workflow-sources.jsx";

const paletteType = "application/x-workflow-chat";
const groupKey = group => `group:${group}`;
const edgeKey = (kind, from, to) => JSON.stringify([kind, from, to]);
const edgeConditions = { SUCCESS: "Bei Erfolg", FAILURE: "Bei Fehler", DONE: "Bei Abschluss", RESULT: "Bei Ergebniswert" };
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const makeId = label => `${label}-${crypto.randomUUID().slice(0, 12)}`;
const stepLabel = (plan, id) => stepName(plan.steps.find(step => step.id === id));

function Ports({ direction, enabled }) {
  return <>
    <Handle type="target" position={direction === "LR" ? Position.Left : Position.Top} isConnectable={enabled} />
    <Handle type="source" position={direction === "LR" ? Position.Right : Position.Bottom} isConnectable={enabled} />
  </>;
}

const StepCard = memo(function StepCard({ id, data }) {
  const updateHandles = useUpdateNodeInternals();
  useEffect(() => updateHandles(id), [id, data.direction, updateHandles]);
  return <article className="studio-node" data-tone={data.tone}>
    <Ports direction={data.direction} enabled />
    <div className="studio-node-top"><strong>{data.agent}</strong><span>{data.label}</span></div>
    <div className="studio-task" title={data.title}>{data.draft && <span className="studio-draft-mark" title="Ungespeicherte Konfiguration">Entwurf · </span>}{data.title}</div>
    {data.reason && <small className="studio-blocker" title={data.reason}>{data.reason}</small>}
  </article>;
});

const GroupCard = memo(function GroupCard({ id, data }) {
  const updateHandles = useUpdateNodeInternals();
  useEffect(() => updateHandles(id), [id, data.direction, updateHandles]);
  return <div className="studio-group" data-collapsed={data.collapsed}>
    {data.collapsed && <Ports direction={data.direction} enabled={false} />}
    <strong>{data.name}</strong><span>{data.count} {data.count === 1 ? "Schritt" : "Schritte"}</span>
  </div>;
});

const nodeTypes = { step: StepCard, bundle: GroupCard };

function visualGraph(plan, layout, rows, selected, edgeSelection, mode, moving, now, config, hoverEdge, jobs) {
  const placements = placeFallback(plan.steps, layout);
  const agents = new Map(plan.agents.map(agent => [agent.id, agent.name]));
  const activeRows = new Map(rows.map(row => [row.id, row]));
  const stepById = new Map(plan.steps.map(step => [step.id, step]));
  const groups = new Map();
  const ancestors = new Map();
  function family(group) {
    if (ancestors.has(group)) return ancestors.get(group);
    const members = [];
    while (group && group !== "default" && !members.includes(group)) {
      members.push(group);
      group = plan.groupParents?.[group];
    }
    if (members.length) ancestors.set(members[0], members);
    return members;
  }
  for (const step of plan.steps) {
    for (const name of family(step.group)) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(step.id);
    }
  }
  const collapsed = new Set(layout.collapsed);
  const parentByStep = new Map();
  const groupPositions = new Map([...groups].map(([name, members]) => {
    const points = members.map(id => placements[id]);
    const nesting = Math.max(0, ...members.map(id => family(stepById.get(id).group).indexOf(name)));
    const x = Math.min(...points.map(point => point.x)) - 24 - nesting * 18;
    const y = Math.min(...points.map(point => point.y)) - 41 - nesting * 34;
    return [name, { x, y, maxX: Math.max(...points.map(point => point.x)), maxY: Math.max(...points.map(point => point.y)) }];
  }));
  const groupNodes = [...groups].sort(([a], [b]) => family(a).length - family(b).length).map(([name, members]) => {
    const { x, y, maxX, maxY } = groupPositions.get(name);
    const id = groupKey(name);
    const parents = family(name).slice(1);
    const parent = parents[0];
    const parentPosition = groupPositions.get(parent);
    const position = parentPosition ? { x: x - parentPosition.x, y: y - parentPosition.y } : { x, y };
    const bounds = collapsed.has(name) ? { width: nodeSize.width, height: 66 } : {
      width: maxX - x + nodeSize.width + 24,
      height: maxY - y + nodeSize.height + 24
    };
    return {
      id, type: "bundle", position: moving[id] ?? position, ...bounds, zIndex: -1 + parents.length,
      ...(parentPosition && { parentId: groupKey(parent), hidden: parents.some(name => collapsed.has(name)) }),
      dragHandle: ".studio-group", selected: selected.includes(id),
      data: { name, count: members.length, collapsed: collapsed.has(name), direction: layout.direction }
    };
  });
  const stepNodes = plan.steps.map(step => {
    const parent = groupPositions.get(step.group);
    const wrapper = family(step.group).findLast(name => collapsed.has(name));
    if (wrapper) parentByStep.set(step.id, groupKey(wrapper));
    const point = placements[step.id];
    const position = parent ? { x: point.x - parent.x, y: point.y - parent.y } : point;
    const row = activeRows.get(step.id);
    const shown = displayStatus(row, now);
    const missing = row?.dependencies?.filter(edge => edge.status === "WAITING") ?? [];
    if (row?.reason === "Wartet auf vorherige Ergebnisse." && missing.length) {
      shown.reason = `Wartet: ${missing.slice(0, 2).map(edge => stepLabel(plan, edge.step)).join(", ")}${missing.length > 2 ? ` +${missing.length - 2}` : ""}`;
    } else if (row?.reason === "Wartet auf bestätigtes Ereignis." && row.missingEvents?.length) {
      shown.reason = `Ereignis fehlt: ${row.missingEvents.join(", ")}`;
    }
    if (row?.ticket && jobs?.[row.ticket]?.issue) shown.reason = jobs[row.ticket].issue;
    return {
      id: step.id, type: "step", ...nodeSize, position: moving[step.id] ?? position, selected: selected.includes(step.id),
      ...(parent && { parentId: groupKey(step.group), hidden: Boolean(wrapper), zIndex: family(step.group).length }),
      data: {
        title: stepName(step), agent: agents.get(step.agent) ?? "Chat fehlt", direction: layout.direction,
        draft: Boolean(activeRows.has(step.id) && !same(step, config.steps.find(entry => entry.id === step.id))),
        ...shown
      }
    };
  });
  const edges = [];
  function addEdge(kind, from, to, condition, equals) {
    if (!stepById.has(from) || mode !== "all" && mode !== kind) return;
    const source = parentByStep.get(from) ?? from;
    const target = parentByStep.get(to) ?? to;
    if (source === target) return;
    const observed = activeRows.get(to)?.dependencies?.find(link => link.step === from && link.on === condition && link.equals === equals);
    const fulfilled = observed?.status === "MATCH";
    const id = edgeKey(kind, from, to);
    edges.push({
      id, source, target, type: "smoothstep", interactionWidth: 24,
      ariaLabel: `${kind === "dependency" ? "Ausführung" : "Prompt"}: ${stepLabel(plan, from)} → ${stepLabel(plan, to)}`,
      selected: edgeSelection === id, reconnectable: false,
      className: `studio-edge ${kind} ${kind === "dependency" && fulfilled ? "met" : ""} ${id === hoverEdge ? "inserting" : ""}`,
      markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15 },
      label: kind === "dependency" && condition !== "SUCCESS" ? condition === "RESULT" ? `Ergebnis: ${equals}` : edgeConditions[condition] : undefined,
      data: { kind, from, to, condition, equals, state: observed?.status }
    });
  }
  for (const step of plan.steps) {
    for (const { step: from, on, equals } of step.needs ?? []) addEdge("dependency", from, step.id, on ?? "SUCCESS", equals);
    for (const link of step.promptSources ?? []) if (link.type === "RESULT") addEdge("prompt", link.step, step.id);
  }
  return { nodes: [...groupNodes, ...stepNodes], edges, placements, groupPositions, groups };
}

function retainUnchanged(previous, current) {
  const map = new Map(previous.map(item => [item.id, item]));
  return current.map(item => same(map.get(item.id), item) ? map.get(item.id) : item);
}

function placeFallback(steps, layout) {
  return steps.every(step => Object.hasOwn(layout.positions, step.id)) ? layout.positions
    : { ...placeSteps(steps, layout.direction), ...layout.positions };
}

function readLayout(id) {
  try {
    const value = JSON.parse(localStorage.getItem(`studio-layout:${id}`));
    if (value && value.positions && Array.isArray(value.collapsed) && ["LR", "TB"].includes(value.direction)) return value;
  } catch {
    // The graph works without persisted layout.
  }
  return { positions: {}, direction: "LR", collapsed: [] };
}

function Dialog({ title, children, onClose }) {
  const dialog = useRef(null);
  useEffect(() => dialog.current.showModal(), []);
  return <dialog ref={dialog} onClose={onClose} aria-label={title}>
    <div className="panel studio-dialog">
      <div className="section-header"><h2>{title}</h2><button className="button" onClick={onClose} aria-label="Schließen">×</button></div>
      {children}
    </div>
  </dialog>;
}

function ChatFields({ includeWorkflow, onSubmit, loadChats }) {
  const [chats, setChats] = useState([]);
  const [choice, setChoice] = useState("");
  const form = useRef(null);
  useEffect(() => {
    if (!loadChats) return;
    let active = true;
    Promise.resolve().then(loadChats).then(available => {
      if (active) setChats(available.filter(chat => typeof chat.url === "string" && URL.canParse(chat.url) && new URL(chat.url).origin === "https://chatgpt.com"));
    }).catch(() => { /* Manual links remain available if tab discovery is unavailable. */ });
    return () => { active = false; };
  }, [loadChats]);
  return <form ref={form} className="studio-form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSubmit(data.get("workflow")?.trim(), {
      id: makeId("chat"), name: data.get("name").trim(), url: data.get("url").trim(), budget: nullableNumber(data.get("budget"))
    }, data.get("projectUrl")?.trim());
  }}>
    {includeWorkflow && <label>Ablaufname<input name="workflow" required maxLength={100} autoFocus /></label>}
    {includeWorkflow && <label>ChatGPT-Projektlink <small>Optional</small><input type="url" name="projectUrl" /></label>}
    {chats.length > 0 && <label>Geöffneter Chat<select aria-label="Geöffnete Chats" value={choice} onChange={event => {
      setChoice(event.target.value);
      const selected = chats[Number(event.target.value)];
      if (event.target.value !== "" && selected) {
        form.current.elements.name.value = (selected.title || "Chat").slice(0, 100);
        form.current.elements.url.value = selected.url;
      }
    }}>
      <option value="">Chat auswählen oder Link eingeben …</option>
      {chats.map((chat, index) => <option key={chat.url} value={index}>{chat.title || "ChatGPT-Chat"}</option>)}
    </select></label>}
    <label>Chatname<input name="name" required maxLength={100} autoFocus={!includeWorkflow} /></label>
    <details open={choice === ""}><summary>Chat-Verknüpfung</summary>
      <label>ChatGPT-Chatlink<input type="url" name="url" placeholder="https://chatgpt.com/c/…" required /></label>
    </details>
    <label>Genehmigtes Arbeitsbudget<input type="number" name="budget" min="1" defaultValue="" /></label>
    <button className="button primary">{includeWorkflow ? "Ablauf erstellen" : "Chat hinzufügen"}</button>
  </form>;
}

function EmptyStudio({ actions }) {
  const [dialog, showDialog] = useState(false);
  const [error, setError] = useState("");
  return <div className="studio-empty">
    <div className="studio-empty-symbol" aria-hidden="true"><i /><i /><i /></div>
    <h2>Dein erster Ablauf</h2>
    <p>Füge einen Chat hinzu und verbinde seine Aufgaben mit weiteren Schritten.</p>
    <div className="actions">
      <button className="button primary" onClick={() => { showDialog(true); setError(""); }}>Neuer Ablauf</button>
      <button className="button" onClick={actions.importPlan}>Ablauf importieren</button>
    </div>
    {dialog && <Dialog title="Neuer Ablauf" onClose={() => showDialog(false)}>
      <ChatFields includeWorkflow loadChats={actions.chats} onSubmit={async (name, agent, projectUrl) => {
        setError("");
        try {
          await actions.create({ id: makeId("ablauf"), name, projectUrl: projectUrl || null, agents: [agent], steps: [] });
          showDialog(false);
        } catch (failure) { setError(failure.message); }
      }} />
      {error && <p className="feedback" role="alert">{error}</p>}
    </Dialog>}
  </div>;
}

function ExecutionField({ value }) {
  return <label>Ausführung<select name="execution" defaultValue={value ?? ""}>
    <option value="">Übernehmen</option><option value="AUTO">Automatisch</option><option value="MANUAL">Manuell</option>
  </select></label>;
}

function StepInspector({ plan, plans, step, update, snapshot, apply, actions, selectedIds, rows, now, runtimeAgents }) {
  const [agentId, setAgentId] = useState(step.agent);
  const agent = plan.agents.find(entry => entry.id === agentId);
  useEffect(() => setAgentId(step.agent), [step.agent]);
  return <form className="studio-form" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = name => data.get(name).trim();
    const preferences = { ...step.preferences, model: field("model") || undefined, effort: field("effort") || undefined };
    const { preferences: old, ...rest } = step;
    const changes = {
      ...rest, title: field("title") || undefined, agent: field("agent"), prompt: field("prompt") || undefined,
      reference: field("reference") || undefined, join: field("join"), source: field("source"), execution: field("execution") || undefined,
      maxAttempts: Number(data.get("attempts")), repeat: nullableNumber(data.get("repeat")),
      repeatWhile: field("repeatWhile") || undefined, priority: Number(data.get("priority")),
      events: field("events").split(/\s*,\s*/).filter(Boolean),
      resources: field("resources").split(/\s*,\s*/).filter(Boolean), preferences
    };
    update(changes, field("group") || "default", selectedIds, nullableNumber(data.get("budget")));
  }}>
    <h3>Schritt bearbeiten</h3>
    <label>Aufgabe<input name="title" defaultValue={step.title} maxLength={100} /></label>
    <label>Agent<select name="agent" value={agentId} onChange={event => setAgentId(event.target.value)}>
      {plan.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
    </select></label>
    <label>Gruppe<input name="group" list="studio-groups" defaultValue={step.group === "default" ? "" : step.group}
      placeholder="Ohne Gruppe" maxLength={63} />
    </label>
    <datalist id="studio-groups">{[...new Set(plan.steps.map(item => item.group).filter(Boolean))].map(group =>
      <option key={group} value={group} />)}</datalist>
    {selectedIds.length > 1 && <small>{selectedIds.length} markierte Schritte wechseln gemeinsam die Gruppe.</small>}
    <label>Grundprompt<textarea name="prompt" rows="3" defaultValue={step.prompt} maxLength={12000} /></label>
    <label>Space- oder Auftragsreferenz<input name="reference" defaultValue={step.reference} maxLength={512} /></label>
    <PromptSources plan={plan} plans={plans} step={step} rows={rows} now={now} apply={apply} openPlan={actions.editPlan} />
    <details>
      <summary>Ausführung und Thinking</summary>
      <ExecutionField value={step.execution} />
      <label>Genehmigtes Chatbudget<input key={`${agentId}:${agent?.budget}`} name="budget" type="number" min="1" defaultValue={agent?.budget ?? ""} /></label>
      <small>Für alle Schritte von {agent?.name}. Davon {runtimeAgents?.[agentId]?.used ?? 0} belegt.</small>
      {snapshot?.execution && <small>Gespeichert: {snapshot.execution === "MANUAL" ? "Manuell · Start für diesen Schritt erforderlich" : "Automatisch bei gestartetem Ablauf"}</small>}
      <label>Auftragsherkunft<select name="source" defaultValue={step.source}>
        <option value="MANUAL">Manuell</option><option value="AI">KI-Plan mit Freigabe</option>
      </select></label>
      <label>Abhängigkeiten<select name="join" defaultValue={step.join ?? "ALL"}>
        <option value="ALL">Alle Bedingungen</option><option value="ANY">Mindestens eine Bedingung</option>
      </select></label>
      {(step.needs ?? []).map(edge => <div className="studio-source" key={edge.step}>
        <span>{stepLabel(plan, edge.step)} · {edgeConditions[edge.on ?? "SUCCESS"]}</span>
        <button type="button" className="button" aria-label="Abhängigkeit trennen" onClick={() =>
          apply(changeConnection(plan, edge.step, step.id, "dependency", true))}>×</button>
      </div>)}
      <label>Vorbedingung<select name="dependency" defaultValue="">
        <option value="">Schritt auswählen …</option>
        {plan.steps.filter(item => item.id !== step.id && !step.needs?.some(edge => edge.step === item.id))
          .map(item => <option key={item.id} value={item.id}>{stepName(item)}</option>)}
      </select></label>
      <button type="button" className="button" onClick={event => {
        const from = event.currentTarget.form.elements.dependency.value;
        if (from) apply(changeConnection(plan, from, step.id, "dependency"));
      }}>Abhängigkeit hinzufügen</button>
      <label>Erfolgreiche Durchläufe<input type="number" min="1" name="repeat" defaultValue={step.repeat === undefined ? 1 : step.repeat ?? ""} /></label>
      <label>Wiederholen bei Ergebniswert<input name="repeatWhile" defaultValue={step.repeatWhile} /></label>
      <label>Technische Versuche<input type="number" min="1" name="attempts" defaultValue={step.maxAttempts ?? 1} required /></label>
      <label>Priorität<input type="number" name="priority" defaultValue={step.priority ?? 0} required /></label>
      <label>Bestätigte Ereignisse <small>Kommagetrennt</small><input name="events" defaultValue={step.events?.join(", ")} /></label>
      <label>Ressourcen <small>Kommagetrennt</small><input name="resources" defaultValue={step.resources?.join(", ")} /></label>
      <label>Modell<input name="model" defaultValue={step.preferences?.model} placeholder="Standard übernehmen" /></label>
      <label>Thinking-Stufe<input name="effort" defaultValue={step.preferences?.effort} placeholder="Standard übernehmen" /></label>
      {snapshot?.expected?.effort && <small>Effektive Vorgabe: {snapshot.expected.effort}</small>}
    </details>
    <button className="button" type="submit">Schritt in Entwurf übernehmen</button>
  </form>;
}

function EdgeInspector({ plan, edge, apply, onRemove, onInsert }) {
  const [condition, setCondition] = useState(edge.condition);
  return <section className="studio-form">
    <h3>{edge.kind === "dependency" ? "Ausführungsabhängigkeit" : "Prompt-Verknüpfung"}</h3>
    <p>{stepLabel(plan, edge.from)} → {stepLabel(plan, edge.to)}</p>
    {edge.kind === "dependency" && edge.state && <p className="minimal">{{ MATCH: "Bedingung erfüllt", WAITING: "Voraussetzung noch offen", SKIPPED: "Bedingung nicht eingetreten" }[edge.state]}</p>}
    {edge.kind === "dependency" && <form className="studio-form" onSubmit={event => {
      event.preventDefault();
      const equals = new FormData(event.currentTarget).get("equals");
      apply(updateStep(plan, edge.to, step => ({ ...step, needs: step.needs.map(entry => entry.step === edge.from
        ? { step: entry.step, on: condition, ...(condition === "RESULT" && { equals }) } : entry) })));
    }}>
      <label>Folgepfad<select value={condition} onChange={event => setCondition(event.target.value)}>
        {Object.entries(edgeConditions).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      {condition === "RESULT" && <label>Ergebniswert<input name="equals" defaultValue={edge.equals} required /></label>}
      <button className="button">Bedingung übernehmen</button>
    </form>}
    <div className="actions">
      {edge.kind === "dependency" && <button className="button" onClick={onInsert}>Schritt einfügen</button>}
      <button className="button" onClick={onRemove}>Verbindung trennen</button>
    </div>
  </section>;
}

function Stats({ rows, runtime, plan, now }) {
  const agents = countAgents(plan.agents, rows, now);
  const counts = [
    [agents.active, "Arbeiten", "active"],
    [agents.waiting, "Offen", "waiting"],
    [agents.done, "Abgeschlossen", "done"],
    [agents.blocked, "Blockiert / Fehler", "blocked"],
    [agents.unknown, "Unbekannt / veraltet", "unknown"]
  ];
  const remaining = plan.agents.some(agent => agent.budget == null) ? "∞" : plan.agents.reduce((sum, agent) => sum + Math.max(0, agent.budget - (runtime?.agents?.[agent.id]?.used ?? 0)), 0);
  return <div className="studio-stats" aria-label="Agentenübersicht">
    <span title="Jeder Agent zählt einmal. Vorrang bei mehreren Schritten: beobachtete Arbeit, Blocker/Fehler/unklare Zustellung, unbekannt, offen, abgeschlossen. Ohne Schritte: offen. Alle Schritte erfolgreich oder übersprungen: abgeschlossen.">Agenten</span>
    {counts.map(([count, label, tone]) => <div key={tone}><i data-tone={tone} /><strong>{count}</strong> {label}</div>)}
    <div className="studio-budget" title="Gespeichertes genehmigtes Budget abzüglich belegter Plätze"><strong>{remaining}</strong> Budget verfügbar</div>
  </div>;
}

function referenceLink(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
}

function StepEvidence({ plan, step, snapshot, now, issue }) {
  if (!snapshot) return null;
  const shown = displayStatus(snapshot, now);
  const checkpoint = referenceLink(snapshot.checkpoint);
  const reference = referenceLink(step?.reference || plan.reference);
  const resultReference = referenceLink(snapshot.output?.reference);
  const lastChange = Math.max(...[snapshot.observedAt, snapshot.finishedAt, snapshot.sentAt].filter(Number.isFinite));
  return <section className="studio-evidence" aria-label="Bestätigter Arbeitsstand">
    <div className="studio-evidence-heading"><strong>Arbeitsstand</strong><span data-tone={shown.tone}>{shown.label}</span></div>
    <dl>
      <dt>Auftrag</dt><dd>{stepName(step)}</dd>
      {snapshot.cycle && <><dt>Arbeitszyklus</dt><dd>{snapshot.cycle}{snapshot.iteration > 1 ? ` · Durchlauf ${snapshot.iteration}` : ""}</dd></>}
      <dt>Thinking</dt><dd>{snapshot.selected?.effort ? `${snapshot.selected.effort} · zuletzt geprüft` : snapshot.expected?.effort ? `${snapshot.expected.effort} · Vorgabe` : "Nicht bestätigt"}</dd>
      {snapshot.selected?.model && <><dt>Modell</dt><dd>{snapshot.selected.model} · zuletzt geprüft</dd></>}
      {Number.isFinite(lastChange) && lastChange <= now && <><dt>Letzter Nachweis</dt><dd>{new Date(lastChange).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</dd></>}
    </dl>
    {shown.reason && <p className="minimal">{shown.reason}</p>}
    {issue && <p className="studio-runtime-issue">{issue}</p>}
    {snapshot.proof && <p className="studio-evidence-proof" title={snapshot.proof}>{snapshot.proof}</p>}
    {(reference || checkpoint || resultReference) && <div className="studio-tools">
      {reference && <a href={reference} target="_blank" rel="noopener noreferrer">Auftrag / Space ↗</a>}
      {resultReference && <a href={resultReference} target="_blank" rel="noopener noreferrer">Ergebnis / Space ↗</a>}
      {checkpoint && <a href={checkpoint} target="_blank" rel="noopener noreferrer">Checkpoint ↗</a>}
    </div>}
    {snapshot.output?.text && <details><summary>Bestätigtes Ergebnis</summary><p>{snapshot.output.text}</p></details>}
    {snapshot.checkpoint && !checkpoint && <details><summary>Letzter Checkpoint</summary><p>{snapshot.checkpoint}</p></details>}
  </section>;
}

function ReuseGroup({ plan, plans, onCopy }) {
  const origins = [plan, ...(plans ?? []).filter(entry => entry.id !== plan.id)];
  const options = origins.flatMap(origin => [...new Set(origin.steps.flatMap(step => groupAncestry(origin, step.group)))]
    .map(group => ({ key: JSON.stringify([origin.id, group]), origin, group })));
  const [chosen, setChosen] = useState(options[0]?.key ?? "");
  const [error, setError] = useState("");
  const current = options.find(option => option.key === chosen);
  const members = current ? groupMembers(current.origin, current.group) : [];
  const agents = current?.origin.agents.filter(agent => members.some(step => step.agent === agent.id)) ?? [];
  return <form className="studio-form" onSubmit={event => {
    event.preventDefault();
    if (!current) return;
    const data = new FormData(event.currentTarget);
    try { onCopy(current.origin, current.group, Object.fromEntries(agents.map(agent => [agent.id, data.get(`map:${agent.id}`)]))); }
    catch (failure) { setError(failure.message); }
  }}>
    <label>Vorhandene Gruppe<select value={chosen} onChange={event => { setChosen(event.target.value); setError(""); }}>
      {options.map(option => <option key={option.key} value={option.key}>{option.origin.name ?? "Dieser Ablauf"} · {option.group}</option>)}
    </select></label>
    {current && <p className="minimal">{members.length} Schritte einschließlich Untergruppen. Interne Verbindungen, Wiederholungen und Thinking-Vorgaben werden kopiert.</p>}
    {current?.origin.id !== plan.id && agents.map(agent => <label key={`${chosen}:${agent.id}`}>{agent.name} zuordnen
      <select name={`map:${agent.id}`} defaultValue={plan.agents.find(target => target.url === agent.url)?.id ?? ""} required>
        <option value="">Vorhandenen Chat wählen …</option>
        {plan.agents.map(target => <option key={target.id} value={target.id}>{target.name}</option>)}
      </select>
    </label>)}
    {current?.origin.id !== plan.id && <small>Es gelten die genehmigten Budgets der zugeordneten Chats. Vorlagen bleiben mit ihrem ursprünglichen Ablauf verknüpft.</small>}
    {error && <p role="alert" className="feedback">{error}</p>}
    {!options.length && <p className="minimal">Fasse zuerst Schritte zu einer Gruppe zusammen.</p>}
    <button className="button primary" disabled={!current}>Gruppe in Entwurf übernehmen</button>
  </form>;
}

function localChatLink(plan, step) {
  const url = plan.agents.find(agent => agent.id === step?.agent)?.url;
  return typeof url === "string" && URL.canParse(url) && new URL(url).origin === "https://chatgpt.com" &&
    !new URL(url).username && !new URL(url).password ? url : null;
}

function GraphStudio({ model, actions }) {
  const { config, steps: rows, revision, pending } = model.view;
  const [draft, setDraft] = useState(null);
  const [baseRevision, setBaseRevision] = useState(revision);
  const [layout, setLayout] = useState(() => readLayout(config.id));
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [selected, setSelected] = useState(model.selected ? [model.selected] : []);
  const [edgeId, setEdgeId] = useState(null);
  const [moving, setMoving] = useState({});
  const [mode, setMode] = useState("all");
  const [connectMode, setConnectMode] = useState("dependency");
  const [agentId, setAgentId] = useState(config.agents[0]?.id ?? "");
  const [dialog, showDialog] = useState(null);
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(null);
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(null);
  const [dragAgent, setDragAgent] = useState(null);
  const [hoverEdge, setHoverEdge] = useState(null);
  const [insertion, setInsertion] = useState(null);
  const [formEpoch, setFormEpoch] = useState(0);
  const [now, setNow] = useState(Date.now);
  const flow = useRef(null);
  const previous = useRef({ nodes: [], edges: [] });
  const plan = draft ?? config;
  const dirty = Boolean(draft) && !same(draft, config);
  const step = plan.steps.find(entry => entry.id === selected.at(-1));
  const selectedIds = selected.filter(id => plan.steps.some(entry => entry.id === id));
  const executionIds = executionStepIds(plan, selected);
  const group = selected.at(-1)?.startsWith("group:") ? selected.at(-1).slice(6) : null;
  const runtimeStep = rows.find(row => row.id === step?.id);
  const currentAgentId = plan.agents.some(agent => agent.id === agentId) ? agentId : plan.agents[0]?.id ?? "";
  const graph = useMemo(() => {
    const projected = visualGraph(plan, layout, rows, selected, edgeId, mode, moving, now, config, hoverEdge, model.browserRuntime?.jobs);
    projected.nodes = retainUnchanged(previous.current.nodes, projected.nodes);
    projected.edges = retainUnchanged(previous.current.edges, projected.edges);
    previous.current = projected;
    return projected;
  }, [plan, layout, rows, selected, edgeId, mode, moving, now, config, hoverEdge, model.browserRuntime]);
  const selectedEdge = graph.edges.find(edge => edge.id === edgeId)?.data;
  const insertionEdge = graph.edges.find(edge => edge.id === hoverEdge)?.data;
  const insertionPaths = menu ? plan.steps.flatMap(target => (target.needs ?? []).filter(link => link.step === menu.id)
    .map(link => ({ kind: "dependency", from: menu.id, to: target.id, condition: link.on ?? "SUCCESS", equals: link.equals }))) : [];

  useEffect(() => {
    const open = () => showDialog("new");
    document.addEventListener("studio-new", open);
    return () => document.removeEventListener("studio-new", open);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(`studio-layout:${config.id}`, JSON.stringify(layout)); }
    catch { /* The layout remains available in this tab. */ }
  }, [config.id, layout]);
  useEffect(() => {
    if (model.selected && !selected.includes(model.selected)) {
      setSelected([model.selected]);
      setEdgeId(null);
    }
  }, [model.selected]);
  useEffect(() => { actions.selection?.(executionIds, dirty); }, [config.id, selected, dirty, config.steps]);
  useEffect(() => {
    const changedAt = Date.now();
    setNow(changedAt);
    const expires = rows.map(row => row.observedAt + observationFreshness).filter(time => time > changedAt);
    const timers = [...new Set(expires)].map(time => setTimeout(() => setNow(Date.now()), time - changedAt + 1));
    return () => timers.forEach(clearTimeout);
  }, [rows]);
  useEffect(() => {
    if (menu) document.querySelector('.studio-menu [role="menuitem"]')?.focus();
  }, [menu]);

  function remember(nextPlan, nextLayout = layout) {
    if (same(nextPlan, plan) && same(nextLayout, layout)) return;
    setPast(entries => [...entries.slice(-49), { plan, layout, configuration: !same(nextPlan, plan) }]);
    setFuture([]);
    if (!same(nextPlan, plan)) {
      if (!draft) setBaseRevision(revision);
      setDraft(nextPlan);
      setConflict(null);
    }
    setLayout(nextLayout);
  }

  function historyStep(reverse) {
    const source = reverse ? past : future;
    if (!source.length || saving) return;
    const target = source.at(-1);
    const restoredPlan = target.configuration ? target.plan : plan;
    setDraft(same(restoredPlan, config) ? null : restoredPlan);
    const restoredIds = new Set(restoredPlan.steps.flatMap(step => [step.id, ...groupAncestry(restoredPlan, step.group).map(groupKey)]));
    setSelected(current => current.filter(id => restoredIds.has(id)));
    if (selected.length && !selected.some(id => restoredIds.has(id))) actions.select(null);
    if (!draft) setBaseRevision(revision);
    setLayout(target.layout);
    (reverse ? setPast : setFuture)(source.slice(0, -1));
    (reverse ? setFuture : setPast)(entries => [...entries, { plan, layout, configuration: target.configuration }]);
    setConflict(null);
    setMessage("");
    setFormEpoch(epoch => epoch + 1);
  }

  function select(ids) {
    setSelected(ids);
    setEdgeId(null);
    const id = ids.at(-1);
    actions.select(plan.steps.some(item => item.id === id) ? id : null);
  }

  async function save(defer = false, acceptInvalidation = false) {
    if (!dirty || saving) return;
    setSaving(true);
    setMessage("");
    try {
      if (baseRevision !== revision || pending) throw new Error("Ein neuerer Plan oder eine vorgemerkte Änderung liegt vor. Prüfe deinen Entwurf vor einer erneuten Übernahme.");
      const result = await actions.save(plan, revision, defer, acceptInvalidation);
      if (result.conflict) {
        setConflict(result.conflict);
        const names = [...new Set([...result.conflict.active, ...result.conflict.invalidated])].map(id => stepLabel(plan, id));
        setMessage(`Betroffene Schritte: ${names.join(", ")}.`);
        return;
      }
      setDraft(null);
      setConflict(null);
      setMessage(result.pending ? "Änderung für den nächsten sicheren Übergang vorgemerkt." : "Ablauf gespeichert.");
    } catch (failure) { setMessage(failure.message); }
    finally { setSaving(false); }
  }

  function addStep(id, position, edge = null) {
    const agent = plan.agents.find(item => item.id === id);
    if (!agent) return;
    const created = { id: makeId("schritt"), agent: id, title: agent.name, group: "default" };
    const next = edge ? insertOnConnection(plan, created, edge.from, edge.to) : { ...plan, steps: [...plan.steps, created] };
    if (edge && next === plan) { setMessage("Die Verbindung wurde inzwischen geändert. Wähle sie erneut aus."); return; }
    const positions = { ...graph.placements };
    if (position) positions[created.id] = position;
    remember(next, { ...layout, positions });
    setSelected([created.id]);
    setEdgeId(null);
    actions.select(null);
    if (edge) setMessage(`Vorschau: ${stepLabel(plan, edge.from)} → ${agent.name} → ${stepLabel(plan, edge.to)}. Speichere den Ablauf zur Übernahme.`);
    else setMessage("");
  }

  function duplicate(ids, group = null) {
    if (group) {
      reuse(plan, group);
      return;
    }
    const selected = plan.steps.filter(item => ids.includes(item.id));
    const duplicates = new Map(selected.map(item => [item.id, makeId("schritt")]));
    const copies = selected.map(item => ({
      ...item, id: duplicates.get(item.id), title: `${stepName(item).slice(0, 90)} (Kopie)`,
      needs: item.needs?.map(edge => ({ ...edge, step: duplicates.get(edge.step) ?? edge.step })),
      promptSources: item.promptSources?.map(link => link.type === "RESULT" && duplicates.has(link.step)
        ? { ...link, step: duplicates.get(link.step) } : link)
    }));
    const positions = { ...graph.placements };
    for (const [source, target] of duplicates) positions[target] = { x: positions[source].x + 56, y: positions[source].y + 140 };
    remember({ ...plan, steps: [...plan.steps, ...copies] }, { ...layout, positions });
    setSelected(copies.map(item => item.id));
    actions.select(null);
  }

  function reuse(origin, group, agentMap) {
    const result = copyGroup(plan, origin, group, { agentMap, createId: () => makeId("schritt") });
    const members = groupMembers(origin, group);
    const sourcePositions = origin.id === plan.id ? graph.placements : placeSteps(members, layout.direction);
    const offsetX = Math.max(0, ...Object.values(graph.placements).map(point => point.x)) + nodeSize.width + 108;
    const minX = Math.min(...members.map(step => sourcePositions[step.id].x));
    const minY = Math.min(...members.map(step => sourcePositions[step.id].y));
    const positions = { ...graph.placements };
    members.forEach((step, index) => {
      positions[result.ids[index]] = { x: sourcePositions[step.id].x - minX + offsetX, y: sourcePositions[step.id].y - minY + 68 };
    });
    remember(result.plan, { ...layout, positions });
    select([groupKey(result.group)]);
    showDialog(null);
    requestAnimationFrame(() => flow.current?.fitView({ padding: 0.18 }));
  }

  function rearrange(direction) {
    remember(plan, { ...layout, direction, positions: placeSteps(plan.steps, direction) });
    requestAnimationFrame(() => flow.current?.fitView({ padding: 0.18 }));
  }

  function commitMove(changes) {
    const positions = applyNodeMoves(graph.nodes, changes);
    remember(plan, { ...layout, positions });
    setMoving({});
  }

  function onNodesChange(changes) {
    const positionChanges = changes.getByType("position").filter(change => change.position);
    if (positionChanges.length) {
      if (positionChanges.some(change => change.dragging === false)) commitMove(positionChanges);
      else setMoving(current => ({ ...current, ...Object.fromEntries(positionChanges.map(change => [change.id, change.position])) }));
    }
    const selections = changes.getByType("select");
    if (selections.length) {
      const ids = new Set(selected);
      for (const change of selections) change.selected ? ids.add(change.id) : ids.delete(change.id);
      select([...ids]);
    }
  }

  function onDrop(event) {
    const value = event.dataTransfer.getData(paletteType);
    if (!value || !flow.current) return;
    event.preventDefault();
    const target = event.target.closest(".react-flow__edge");
    const edge = graph.edges.find(entry => entry.id === target?.getAttribute("data-id"))?.data;
    const position = flow.current.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    setHoverEdge(null);
    setDragAgent(null);
    if (edge?.kind === "dependency") previewInsertion(edge, value, position);
    else addStep(value, position);
  }

  function previewInsertion(edge, agent = currentAgentId, position = null, paths = null) {
    setInsertion({ edge, agent, position, paths });
    showDialog("insert");
  }

  function focusInspector(field) {
    setMenu(null);
    const details = document.querySelector("#studio-inspector-edit > div > details");
    if (details) details.open = true;
    document.querySelector(`#studio-inspector-edit [name="${field}"]`)?.focus();
  }

  function toggleGroup(name) {
    const collapsed = layout.collapsed.includes(name) ? layout.collapsed.filter(item => item !== name) : [...layout.collapsed, name];
    remember(plan, { ...layout, collapsed });
  }

  function deleteSelection() {
    if (selectedEdge) {
      remember(changeConnection(plan, selectedEdge.from, selectedEdge.to, selectedEdge.kind, true));
      setEdgeId(null);
    } else if (selectedIds.length) {
      remember(removeSteps(plan, selectedIds));
      select([]);
    }
  }

  function settings(value) {
    const data = new FormData(value);
    const field = name => data.get(name).trim();
    const preferences = { ...plan.preferences, model: field("model") || undefined, effort: field("effort") || undefined };
    remember({ ...plan, name: field("name"), concurrency: nullableNumber(field("concurrency")), reference: field("reference") || undefined,
      execution: field("execution") || undefined, preferences });
    showDialog(null);
  }

  const portal = document.getElementById("studio-inspector-edit");
  return <>
    <Stats rows={rows} runtime={model.runtime} plan={config} now={now} />
    <div className="studio-toolbar">
      <div className="studio-tools">
        <button className="button studio-icon" aria-label="Rückgängig" title="Konfiguration / Layout rückgängig (Strg+Z). Zustellungen bleiben erhalten." disabled={!past.length || saving} onClick={() => historyStep(true)}>↶</button>
        <button className="button studio-icon" aria-label="Wiederholen" title="Konfiguration / Layout wiederholen (Strg+Umschalt+Z)" disabled={!future.length || saving} onClick={() => historyStep(false)}>↷</button>
        <button className="button" onClick={() => rearrange(layout.direction)}>Layout</button>
        <button className="button studio-icon" title="Anordnung wechseln" aria-label="Anordnung wechseln" onClick={() =>
          rearrange(layout.direction === "LR" ? "TB" : "LR")}>{layout.direction === "LR" ? "↔" : "↕"}</button>
        <select value={mode} onChange={event => setMode(event.target.value)} aria-label="Sichtbare Verbindungen">
          <option value="all">Alle Verbindungen</option><option value="dependency">Nur Ausführung</option><option value="prompt">Nur Prompts</option>
        </select>
      </div>
      <div className="studio-tools">
        {dirty && <button className="button" onClick={() => {
          setDraft(null); setConflict(null); setMessage(""); setPast([]); setFuture([]); setFormEpoch(epoch => epoch + 1);
        }}>Entwurf verwerfen</button>}
        <button className="button" onClick={() => showDialog("settings")}>Ablaufeinstellungen</button>
        <button className="button primary" disabled={!dirty || saving || !!pending} onClick={() => save()}>Ablauf speichern</button>
      </div>
    </div>
    <div className="studio-palette">
      <div className="studio-tools">
        <label>Chat <select aria-label="Chat-Auswahl" value={currentAgentId} onChange={event => setAgentId(event.target.value)}>
          {plan.agents.map(agent => <option value={agent.id} key={agent.id}>{agent.name}</option>)}
        </select></label>
        <button className="button" disabled={!currentAgentId} draggable={Boolean(currentAgentId)} onClick={() => addStep(currentAgentId)}
          onDragStart={event => {
            setDragAgent(currentAgentId);
            event.dataTransfer.setData(paletteType, currentAgentId);
            event.dataTransfer.effectAllowed = "copy";
          }} onDragEnd={() => { setDragAgent(null); setHoverEdge(null); }}>＋ Schritt</button>
        <button className="button" onClick={() => showDialog("chat")}>Chat hinzufügen</button>
        <button className="button" disabled={!currentAgentId} onClick={() => showDialog("agent")}>Chat-Einstellungen</button>
        <button className="button" onClick={() => showDialog("reuse")}>Gruppe übernehmen</button>
      </div>
      <label className="studio-link-mode">Neu verbinden <select aria-label="Verbindungstyp" value={connectMode} onChange={event => setConnectMode(event.target.value)}>
        <option value="dependency">Ausführung</option><option value="prompt">Prompt</option>
      </select></label>
    </div>
    {executionIds.length > 0 && <div className="studio-selection" role="status">
      <span>{executionIds.length} Schritte ausgewählt</span>
      {actions.runSteps && <>
        <button className="button" disabled={dirty || saving || !!pending} onClick={() => actions.runSteps(executionIds)}>Auswahl ausführen</button>
        <button className="button" disabled={dirty || saving || !!pending} onClick={() => actions.runSteps(executionIds, { test: true })}>Auswahl testen</button>
      </>}
      {selectedIds.length > 1 && <>
        <button className="button" onClick={() => showDialog("group")}>Gruppieren</button>
        <button className="button" onClick={() => duplicate(selectedIds)}>Kopieren</button>
        <button className="button" onClick={deleteSelection}>Entfernen</button>
      </>}
    </div>}
    {(message || pending) && <div className="studio-notice" role="status">
      <span>{message || pending.issue || "Planänderung für einen sicheren Übergang vorgemerkt."}</span>
      {pending && <button className="button" onClick={actions.cancelUpdate}>Vormerkung verwerfen</button>}
      {conflict && <button className="button" disabled={saving} onClick={() => save(Boolean(conflict.active.length), true)}>
        {conflict.active.length ? "Am sicheren Übergang anwenden" : "Betroffene Entwürfe verwerfen und speichern"}
      </button>}
    </div>}
    <div className="studio-canvas" tabIndex={0} aria-label="Workflow-Arbeitsfläche"
      onDragOver={event => {
        if (event.dataTransfer.types.includes(paletteType)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          const target = event.target.closest(".react-flow__edge");
          const edge = graph.edges.find(entry => entry.id === target?.getAttribute("data-id"));
          setHoverEdge(edge?.data.kind === "dependency" ? edge.id : null);
        }
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHoverEdge(null); }}
      onDrop={onDrop}
      onKeyDown={event => {
        if (event.target.closest("input,textarea,select") || saving) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
          event.preventDefault();
          historyStep(!event.shiftKey);
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") { event.preventDefault(); historyStep(false); }
        if (event.key === "ContextMenu" || event.shiftKey && event.key === "F10") {
          const target = event.target.closest(".react-flow__node");
          if (target) {
            event.preventDefault();
            const id = target.getAttribute("data-id");
            if (!selected.includes(id)) select([id]);
            const bounds = target.getBoundingClientRect();
            setMenu({ id, x: bounds.left + 20, y: bounds.top + 20 });
          }
        }
        if (event.key === "Delete") { event.preventDefault(); deleteSelection(); }
        if (event.key === "Escape") setMenu(null);
      }}>
      <ReactFlow nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} onInit={instance => { flow.current = instance; }}
        fitView fitViewOptions={{ padding: 0.18, maxZoom: 1 }} minZoom={0.2} maxZoom={2.2}
        deleteKeyCode={null} multiSelectionKeyCode={["Control", "Meta"]} nodesConnectable
        onNodesChange={onNodesChange}
        onNodeClick={() => setMenu(null)}
        onNodeDoubleClick={(_, node) => { if (node.type === "bundle") toggleGroup(node.data.name); }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          if (!selected.includes(node.id)) select([node.id]);
          setMenu({ id: node.id, x: event.clientX, y: event.clientY });
        }}
        onPaneClick={() => { select([]); setMenu(null); }}
        onEdgeClick={(_, edge) => { select([]); setEdgeId(edge.id); setMenu(null); }}
        onConnect={({ source, target }) => {
          if (source && target) remember(changeConnection(plan, source, target, connectMode));
        }}
      >
        <Background gap={24} size={1.25} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
      {!plan.steps.length && <div className="studio-canvas-empty">
        <strong>Der Ablauf hat noch keine Schritte</strong><span>Ziehe „Schritt“ auf die Arbeitsfläche oder füge ihn per Klick hinzu.</span>
      </div>}
      {insertionEdge && dragAgent && <div className="studio-insertion-preview" role="status">
        <strong>Schritt einfügen</strong>
        <span>{stepLabel(plan, insertionEdge.from)} → {plan.agents.find(agent => agent.id === dragAgent)?.name} → {stepLabel(plan, insertionEdge.to)}</span>
        <small>Loslassen, um die neue Reihenfolge zu prüfen.</small>
      </div>}
      <div className="studio-legend"><span>Ausführung</span><span>Prompt-Quelle</span></div>
    </div>
    {menu && <div className="studio-menu" role="menu" style={{ left: Math.min(menu.x, innerWidth - 245), top: Math.max(8, Math.min(menu.y, innerHeight - 345)) }}
      onKeyDown={event => {
        if (event.key === "Escape") setMenu(null);
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault();
          const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]:not(:disabled)')];
          items[(items.indexOf(document.activeElement) + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
        }
      }}>
      {menu.id.startsWith("group:") ? <>
        <button role="menuitem" className="button" onClick={() => { toggleGroup(menu.id.slice(6)); setMenu(null); }}>Gruppe ein- / ausklappen</button>
        <button role="menuitem" className="button" onClick={() => {
          const name = menu.id.slice(6);
          duplicate([], name); setMenu(null);
        }}>Gruppe duplizieren</button>
        {actions.runSteps && <button role="menuitem" className="button" disabled={dirty || saving || !!pending} onClick={() => {
          actions.runSteps(executionStepIds(config, [menu.id])); setMenu(null);
        }}>Gruppe ausführen</button>}
        {actions.control && <>
          <button role="menuitem" className="button" onClick={() => { actions.control("PAUSED", { group: menu.id.slice(6) }); setMenu(null); }}>Gruppe pausieren</button>
          <button role="menuitem" className="button" onClick={() => { actions.control("READY", { group: menu.id.slice(6) }); setMenu(null); }}>Gruppe fortsetzen</button>
        </>}
      </> : <>
        <button role="menuitem" className="button" onClick={() => focusInspector("prompt")}>Prompt bearbeiten</button>
        <button role="menuitem" className="button" onClick={() => focusInspector("agent")}>Agent austauschen</button>
        <button role="menuitem" className="button" disabled={!insertionPaths.length} title={!insertionPaths.length ? "Dieser Schritt hat noch keine ausgehende Abhängigkeit." : undefined}
          onClick={() => { previewInsertion(insertionPaths[0], currentAgentId, null, insertionPaths); setMenu(null); }}>Schritt einfügen</button>
        <button role="menuitem" className="button" onClick={() => { showDialog("connect"); setMenu(null); }}>Verbinden / Ergebnis übernehmen</button>
        <button role="menuitem" className="button" onClick={() => { showDialog("group"); setMenu(null); }}>Gruppieren</button>
        <button role="menuitem" className="button" onClick={() => { duplicate(selectedIds); setMenu(null); }}>Schritt kopieren</button>
        {actions.runStep && <button role="menuitem" className="button" disabled={dirty || saving || !!pending || !runtimeStep} onClick={() => { actions.runStep(step.id); setMenu(null); }}>Schritt ausführen</button>}
        {actions.control && <>
          <button role="menuitem" className="button" disabled={!runtimeStep} onClick={() => { actions.control("PAUSED", { step: step.id }); setMenu(null); }}>Schritt pausieren</button>
          <button role="menuitem" className="button" disabled={!runtimeStep} onClick={() => { actions.control("READY", { step: step.id }); setMenu(null); }}>Schritt fortsetzen</button>
        </>}
        {actions.result && <button role="menuitem" className="button" disabled={!runtimeStep} onClick={() => { actions.result(step.id); setMenu(null); }}>Ergebnis bestätigen</button>}
        <button role="menuitem" className="button" onClick={() => { actions.pause(step?.agent); setMenu(null); }} disabled={!runtimeStep}>Agent pausieren</button>
        {localChatLink(plan, step) && <a role="menuitem" href={localChatLink(plan, step)} target="_blank" rel="noopener noreferrer">Chat öffnen ↗</a>}
      </>}
    </div>}
    {createPortal(<div className="studio-inspector-config">
      {step && <StepEvidence plan={config} step={config.steps.find(entry => entry.id === step.id)} snapshot={runtimeStep} now={now} issue={model.browserRuntime?.jobs?.[runtimeStep?.ticket]?.issue} />}
      {step && <details open={!runtimeStep || undefined}>
        <summary>Schritt konfigurieren</summary>
        <StepInspector key={`${step.id}:${formEpoch}`} plan={plan} plans={model.plans} step={step} snapshot={runtimeStep} apply={remember} actions={actions}
          rows={rows} now={now} runtimeAgents={model.runtime?.agents} selectedIds={selectedIds} update={(updated, group, ids, budget) => {
            const changed = moveToGroup(updateStep(plan, step.id, () => updated), ids, group);
            remember({ ...changed, agents: changed.agents.map(agent => agent.id === updated.agent ? { ...agent, budget } : agent) });
            setMessage("");
          }} />
        <div className="studio-tools">
          <button className="button" onClick={() => duplicate(selectedIds)}>Duplizieren</button>
          <button className="button" onClick={deleteSelection}>Entfernen</button>
        </div>
      </details>}
      {selectedEdge && <EdgeInspector key={edgeId + selectedEdge.condition} plan={plan} edge={selectedEdge} apply={remember} onRemove={deleteSelection}
        onInsert={() => previewInsertion(selectedEdge)} />}
      {group && <form className="studio-form" key={`${group}:${formEpoch}`} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const limit = nullableNumber(data.get("limit"));
        const name = data.get("parent");
        const parents = { ...plan.groupParents, [group]: name || undefined };
        const preferences = { ...plan.groupPreferences?.[group], model: data.get("model").trim() || undefined,
          effort: data.get("effort").trim() || undefined };
        remember({
          ...plan, groupLimits: { ...plan.groupLimits, [group]: limit },
          groupRepeats: { ...plan.groupRepeats, [group]: nullableNumber(data.get("repeat")) },
          groupRepeatWhile: { ...plan.groupRepeatWhile, [group]: data.get("whileStep") && data.get("whileRoute").trim()
            ? { step: data.get("whileStep"), equals: data.get("whileRoute").trim() } : undefined },
          groupPreferences: { ...plan.groupPreferences, [group]: preferences }, groupParents: parents,
          groupExecution: { ...plan.groupExecution, [group]: data.get("execution") || undefined }
        });
      }}>
        <h3>Gruppe {group}</h3>
        <ExecutionField value={plan.groupExecution?.[group]} />
        <label>Parallele Schritte<input type="number" min="1" name="limit" defaultValue={plan.groupLimits?.[group] ?? ""} /></label>
        <label>Erfolgreiche Durchläufe<input type="number" min="1" name="repeat" defaultValue={plan.groupRepeats?.[group] === undefined ? 1 : plan.groupRepeats[group] ?? ""} /></label>
        <label>Ergebnisbedingung der Wiederholung<select name="whileStep" defaultValue={plan.groupRepeatWhile?.[group]?.step ?? ""}>
          <option value="">Feste Anzahl</option>
          {(graph.groups.get(group) ?? []).map(id => <option key={id} value={id}>{stepLabel(plan, id)}</option>)}
        </select></label>
        <label>Ergebniswert<input name="whileRoute" defaultValue={plan.groupRepeatWhile?.[group]?.equals} /></label>
        <label>Übergeordnete Gruppe<select name="parent" defaultValue={plan.groupParents?.[group] ?? ""}>
          <option value="">Keine</option>
          {[...graph.groups.keys()].filter(name => name !== group && !groupAncestry(plan, name).includes(group))
            .map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Modell<input name="model" defaultValue={plan.groupPreferences?.[group]?.model} placeholder="Standard übernehmen" /></label>
        <label>Thinking-Stufe<input name="effort" defaultValue={plan.groupPreferences?.[group]?.effort} placeholder="Standard übernehmen" /></label>
        <button className="button">Gruppe in Entwurf übernehmen</button>
        <button className="button" type="button" onClick={() => toggleGroup(group)}>{layout.collapsed.includes(group) ? "Ausklappen" : "Einklappen"}</button>
        <button className="button" type="button" onClick={() => duplicate([], group)}>Gruppe duplizieren</button>
      </form>}
      {!step && !selectedEdge && !group && <p className="minimal studio-inspector-empty">Wähle einen Schritt oder eine Verbindung.</p>}
    </div>, portal)}
    {dialog === "chat" && <Dialog title="Chat hinzufügen" onClose={() => showDialog(null)}>
      <ChatFields loadChats={actions.chats} onSubmit={(_, agent) => {
        remember({ ...plan, agents: [...plan.agents, agent] });
        setAgentId(agent.id);
        showDialog(null);
      }} />
    </Dialog>}
    {dialog === "agent" && <Dialog title="Chat-Einstellungen" onClose={() => showDialog(null)}>
      {plan.agents.filter(agent => agent.id === currentAgentId).map(agent => <form className="studio-form" key={agent.id} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const field = name => data.get(name).trim();
        const updated = {
          ...agent, name: field("name"), budget: nullableNumber(field("budget")),
          execution: field("execution") || undefined,
          preferences: { ...agent.preferences, model: field("model") || undefined, effort: field("effort") || undefined }
        };
        remember({ ...plan, agents: plan.agents.map(item => item.id === agent.id ? updated : item) });
        showDialog(null);
      }}>
        <label>Chatname<input name="name" defaultValue={agent.name} required maxLength={100} /></label>
        <label>Genehmigtes Arbeitsbudget<input name="budget" min="1" type="number" defaultValue={agent.budget ?? ""} /></label>
        <ExecutionField value={agent.execution} />
        <label>Modell<input name="model" defaultValue={agent.preferences?.model} placeholder="Standard übernehmen" /></label>
        <label>Thinking-Stufe<input name="effort" defaultValue={agent.preferences?.effort} placeholder="Standard übernehmen" /></label>
        <button className="button primary">In Entwurf übernehmen</button>
      </form>)}
    </Dialog>}
    {dialog === "new" && <Dialog title="Neuer Ablauf" onClose={() => showDialog(null)}>
      {dirty && <p className="minimal">Beim Wechsel gehen ungespeicherte Ablaufänderungen verloren.</p>}
      <ChatFields includeWorkflow loadChats={actions.chats} onSubmit={async (name, agent, projectUrl) => {
        try {
          await actions.create({ id: makeId("ablauf"), name, projectUrl: projectUrl || null, agents: [agent], steps: [] });
          showDialog(null);
        } catch (failure) { setMessage(failure.message); }
      }} />
      {message && <p className="feedback" role="alert">{message}</p>}
    </Dialog>}
    {dialog === "group" && <Dialog title="Schritte gruppieren" onClose={() => showDialog(null)}>
      <form className="studio-form" onSubmit={event => {
        event.preventDefault();
        const name = new FormData(event.currentTarget).get("group").trim();
        if (!identifier.test(name)) return;
        remember(moveToGroup(plan, selectedIds, name));
        select([groupKey(name)]);
        showDialog(null);
      }}>
        <p>{selectedIds.length} ausgewählte Schritte gemeinsam verwalten und verschieben.</p>
        <label>Gruppe<input name="group" list="studio-groups" required maxLength={63} pattern="[A-Za-z0-9][A-Za-z0-9_.-]{0,62}" autoFocus placeholder="z. B. Recherche" /></label>
        <small>Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich.</small>
        <button className="button primary">Gruppe bilden</button>
      </form>
    </Dialog>}
    {dialog === "reuse" && <Dialog title="Gruppe wiederverwenden" onClose={() => showDialog(null)}>
      <ReuseGroup plan={plan} plans={model.plans} onCopy={reuse} />
    </Dialog>}
    {dialog === "connect" && step && <Dialog title="Schritt verbinden" onClose={() => showDialog(null)}>
      <form className="studio-form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        remember(changeConnection(plan, data.get("from"), step.id, data.get("kind")));
        showDialog(null);
      }}>
        <p>Verbindung zu {stepName(step)}</p>
        <label>Quelle<select name="from" required defaultValue="">
          <option value="">Schritt auswählen …</option>
          {plan.steps.filter(entry => entry.id !== step.id).map(entry => <option key={entry.id} value={entry.id}>{stepName(entry)} · {plan.agents.find(agent => agent.id === entry.agent)?.name}</option>)}
        </select></label>
        <label>Verwendung<select name="kind" defaultValue={connectMode}>
          <option value="dependency">Ausführung: Auf diesen Schritt warten</option>
          <option value="prompt">Bestätigtes Ergebnis als Prompt-Quelle</option>
        </select></label>
        <button className="button primary">Verbindung in Entwurf übernehmen</button>
      </form>
    </Dialog>}
    {dialog === "insert" && insertion && <Dialog title="Schritt einfügen" onClose={() => { showDialog(null); setInsertion(null); }}>
      <form className="studio-form" onSubmit={event => {
        event.preventDefault();
        addStep(insertion.agent, insertion.position, insertion.edge);
        showDialog(null);
        setInsertion(null);
      }}>
        {insertion.paths?.length > 1 && <label>Ausgehender Pfad<select name="path" value={insertion.edge.to}
          onChange={event => setInsertion(current => ({ ...current, edge: current.paths.find(path => path.to === event.target.value) }))}>
          {insertion.paths.map(path => <option key={path.to} value={path.to}>{stepLabel(plan, path.to)} · {edgeConditions[path.condition]}</option>)}
        </select></label>}
        <div className="studio-route-preview" aria-label="Neue Reihenfolge">
          <span>{stepLabel(plan, insertion.edge.from)}</span><b aria-hidden="true">→</b>
          <strong>{plan.agents.find(agent => agent.id === insertion.agent)?.name}</strong><b aria-hidden="true">→</b>
          <span>{stepLabel(plan, insertion.edge.to)}</span>
        </div>
        <small>Die bisherige Bedingung ({edgeConditions[insertion.edge.condition] ?? "Bei Erfolg"}{insertion.edge.equals ? `: ${insertion.edge.equals}` : ""}) bleibt vor dem neuen Schritt erhalten. Der nachfolgende Schritt wartet auf dessen Erfolg.</small>
        <label>Chat<select name="chat" value={insertion.agent} onChange={event => setInsertion(current => ({ ...current, agent: event.target.value }))}>
          {plan.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
        </select></label>
        <button className="button primary">In Entwurf einfügen</button>
      </form>
    </Dialog>}
    {dialog === "settings" && <Dialog title="Ablaufeinstellungen" onClose={() => showDialog(null)}>
      <form className="studio-form" onSubmit={event => { event.preventDefault(); settings(event.currentTarget); }}>
        <label>Name<input name="name" defaultValue={plan.name} required maxLength={100} /></label>
        <label>Parallele Chats<input name="concurrency" type="number" min="1" defaultValue={plan.concurrency ?? ""} /></label>
        <ExecutionField value={plan.execution} />
        <small>Übernehmen verwendet automatisch. Einzelne Chats, Gruppen und Schritte können abweichen.</small>
        <label>Gemeinsame Auftragsreferenz<input name="reference" defaultValue={plan.reference} /></label>
        <label>Projektmodell<input name="model" defaultValue={plan.preferences?.model} /></label>
        <label>Projekt-Thinking-Stufe<input name="effort" defaultValue={plan.preferences?.effort} /></label>
        <button className="button primary">In Entwurf übernehmen</button>
      </form>
    </Dialog>}
  </>;
}

const mount = document.getElementById("visual-workflow");
const root = createRoot(mount);
globalThis.VisualWorkflow = Object.freeze({
  show(model, actions) {
    root.render(model.view ? <GraphStudio key={model.view.config.id} model={model} actions={actions} />
      : model.loading ? null : <EmptyStudio actions={actions} />);
  }
});
