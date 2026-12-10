import { useState } from "react";
import { changeConnection, displayStatus, groupAncestry, identifier, stepName, updateStep, withTemplateSource } from "./visual-workflow-model.mjs";

const variableName = /^[A-Za-z][A-Za-z0-9_-]{0,62}$/;
const kinds = {
  RESULT: "Bestätigtes Ergebnis eines Schritts",
  GENERATOR: "Prompt von einem Chat erzeugen",
  TEMPLATE: "Vorlage aus einem Ablauf",
  NEW_TEMPLATE: "Neue lokale Vorlage",
  TEXT: "Fester Text",
  REFERENCE: "Space-Referenz"
};

function PromptVariables({ plan, step, apply }) {
  const [scope, setScope] = useState("step");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const entries = scope === "step" ? step.variables : plan.variables;
  const assign = variables => apply(scope === "step" ?
    updateStep(plan, step.id, entry => ({ ...entry, variables })) : { ...plan, variables });
  return <details>
    <summary>Prompt-Variablen</summary>
    <label>Geltungsbereich<select value={scope} onChange={event => setScope(event.target.value)}>
      <option value="step">Dieser Schritt</option><option value="plan">Gesamter Ablauf</option>
    </select></label>
    {Object.entries(entries ?? {}).map(([key, value]) => <div className="studio-source" key={key}>
      <span>{`{{${key}}}`} · {String(value)}</span>
      <button type="button" className="button" aria-label={`Variable ${key} entfernen`} onClick={() =>
        assign(Object.fromEntries(Object.entries(entries).filter(([candidate]) => candidate !== key)))}>×</button>
    </div>)}
    <label>Name der Variable<input value={name} onChange={event => setName(event.target.value)} maxLength={63} /></label>
    <label>Wert<input value={text} onChange={event => setText(event.target.value)} maxLength={1000} /></label>
    <button type="button" className="button" disabled={!variableName.test(name.trim()) || !text.trim()} onClick={() => {
      assign({ ...entries, [name.trim()]: text.trim() });
      setName("");
      setText("");
    }}>Variable übernehmen</button>
  </details>;
}

export function PromptSources({ plan, step, plans = [], rows = [], now, apply, openPlan }) {
  const [kind, setKind] = useState("RESULT");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const origins = [plan, ...plans.filter(item => item.id !== plan.id)];
  const templateOrigins = origins.filter(item => Object.keys(item.templates ?? {}).length);
  const agentName = id => plan.agents.find(agent => agent.id === id)?.name ?? "Chat fehlt";
  const resultGroups = new Map();
  for (const candidate of plan.steps) {
    const label = `${stepName(candidate)} · ${agentName(candidate.agent)}`;
    const group = groupAncestry(plan, candidate.group).reverse().join(" / ") || "Ohne Gruppe";
    if (candidate.id === step.id || !`${label} ${group}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()) ||
        step.promptSources?.some(source => source.type === "RESULT" && source.step === candidate.id)) continue;
    const row = rows.find(row => row.id === candidate.id);
    if (!resultGroups.has(group)) resultGroups.set(group, []);
    resultGroups.get(group).push({ id: candidate.id, label: `${label}${row ? ` · ${displayStatus(row, now).label}` : ""}` });
  }
  const references = origins.flatMap(origin => [
    ...(origin.reference ? [{ text: origin.reference, label: origin.name }] : []),
    ...origin.steps.filter(entry => entry.reference).map(entry => ({ text: entry.reference, label: `${origin.name} · ${stepName(entry)}` }))
  ]);
  const applySource = source => apply(updateStep(plan, step.id, entry => ({
    ...entry, promptSources: [...(entry.promptSources ?? []), source]
  })));
  const choose = (form, copy = false) => {
    const text = form.elements.sourceValue.value.trim();
    if (!text) {
      setError("Wähle eine Quelle oder gib den Text ein.");
      return;
    }
    if (kind === "NEW_TEMPLATE") {
      const name = form.elements.templateName.value.trim();
      if (!identifier.test(name) || Object.hasOwn(plan.templates ?? {}, name)) {
        setError("Gib einen freien Vorlagennamen mit Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich ein.");
        return;
      }
      const origin = { ...plan, templates: { ...plan.templates, [name]: text } };
      setError("");
      apply(withTemplateSource(origin, step.id, origin, name));
      return;
    }
    setError("");
    if (kind === "RESULT") {
      apply(changeConnection(plan, text, step.id, "prompt"));
    } else if (kind === "GENERATOR") {
      const agent = form.elements.generatorAgent.value;
      if (!plan.agents.some(entry => entry.id === agent)) { setError("Wähle einen vorhandenen Chat als Prompt-Generator."); return; }
      const generator = { id: `generator-${crypto.randomUUID().slice(0, 12)}`, agent, group: step.group ?? "default",
        title: `Prompt für ${stepName(step)}`.slice(0, 100), prompt: text };
      apply(changeConnection({ ...plan, steps: [...plan.steps, generator] }, generator.id, step.id, "prompt"));
    } else if (kind === "TEMPLATE") {
      const [sourceId, name] = JSON.parse(text);
      const origin = origins.find(item => item.id === sourceId);
      if (origin) apply(withTemplateSource(plan, step.id, origin, name, copy));
    } else {
      applySource({ type: kind, [kind === "TEXT" ? "text" : "reference"]: text });
    }
  };
  const title = source => {
    if (source.type === "RESULT") {
      const candidate = plan.steps.find(item => item.id === source.step);
      return candidate ? `Ergebnis · ${stepName(candidate)} · ${agentName(candidate.agent)}` : "Ergebnisquelle fehlt";
    }
    if (source.type === "TEMPLATE") {
      const origin = origins.find(item => item.id === (source.pipeline ?? plan.id));
      return source.pipeline ? `${source.template} · ${origin?.name ?? "Ablauf nicht verfügbar"}` : source.template;
    }
    return source.text ?? source.reference;
  };
  return <details>
    <summary>Prompt-Quellen</summary>
    {(step.promptSources ?? []).map((source, index) => <div className="studio-source" key={index}>
      <span title={title(source)}>{title(source)}</span>
      <div className="studio-source-actions">
      {[[-1, "Nach oben", "↑"], [1, "Nach unten", "↓"]].map(([offset, label, icon]) => <button key={offset} type="button" className="button"
        aria-label={`${label}: Prompt-Quelle ${index + 1}`} disabled={index + offset < 0 || index + offset >= step.promptSources.length}
        onClick={() => apply(updateStep(plan, step.id, entry => {
          const sources = [...entry.promptSources];
          [sources[index], sources[index + offset]] = [sources[index + offset], sources[index]];
          return { ...entry, promptSources: sources };
        }))}>{icon}</button>)}
      <button type="button" className="button" aria-label="Prompt-Quelle entfernen" onClick={() =>
        apply(updateStep(plan, step.id, entry => ({ ...entry, promptSources: entry.promptSources.filter((_, n) => n !== index) })))
      }>×</button>
      </div>
    </div>)}
    <select aria-label="Art der Prompt-Quelle" value={kind} onChange={event => {
      setKind(event.target.value);
      setError("");
    }}>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
    {kind === "RESULT" && <>
      <input type="search" aria-label="Prompt-Quellen durchsuchen" placeholder="Aufgabe, Chat oder Gruppe suchen" value={search} onChange={event => setSearch(event.target.value)} />
      <select key={kind} name="sourceValue" aria-label="Prompt-Quelle auswählen" defaultValue="">
      <option value="">Auswählen …</option>
      {[...resultGroups].map(([group, entries]) => <optgroup key={group} label={group}>
        {entries.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </optgroup>)}
      </select>
      <small>Wählt eine Ergebnisquelle. Ausführungsverbindungen lassen sich separat bearbeiten.</small>
    </>}
    {kind === "GENERATOR" && <>
      <label>Generator-Chat<select name="generatorAgent" defaultValue={plan.agents.find(agent => agent.id !== step.agent)?.id ?? step.agent}>
        {plan.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
      </select></label>
      <small>Legt einen eigenen Arbeitsschritt an und verbindet dessen bestätigtes Ergebnis mit dieser Aufgabe.</small>
    </>}
    {kind === "TEMPLATE" && <select key={kind} name="sourceValue" aria-label="Vorlage auswählen" defaultValue="">
      <option value="">Auswählen …</option>
      {templateOrigins.map(origin => <optgroup key={origin.id} label={origin.id === plan.id ? "Dieser Ablauf" : origin.name}>
        {Object.keys(origin.templates).map(name => <option key={name} value={JSON.stringify([origin.id, name])}>{name}</option>)}
      </optgroup>)}
    </select>}
    {kind === "NEW_TEMPLATE" && <label>Vorlagenname<input name="templateName" maxLength={63} /></label>}
    {["TEXT", "NEW_TEMPLATE", "GENERATOR"].includes(kind) && <label key={kind}>{kind === "GENERATOR" ? "Auftrag an den Generator" : "Prompt-Text"}
      <textarea name="sourceValue" rows="3" maxLength={12000} />
    </label>}
    {kind === "REFERENCE" && <label key={kind}>Space-Referenz<input name="sourceValue" list="studio-references" maxLength={512} placeholder="Vorhandene Referenz auswählen oder einfügen" />
      <datalist id="studio-references">{references.map((entry, index) => <option key={index} value={entry.text}>{entry.label}</option>)}</datalist>
    </label>}
    <div className="actions">
      <button type="button" className="button" onClick={event => choose(event.currentTarget.form)}>
        {kind === "TEMPLATE" ? "Vorlage verknüpfen" : kind === "GENERATOR" ? "Generator-Schritt anlegen" : "Quelle hinzufügen"}
      </button>
      {kind === "TEMPLATE" && <button type="button" className="button" onClick={event => choose(event.currentTarget.form, true)}>
        Vorlage als Kopie übernehmen
      </button>}
    </div>
    {error && <small role="alert">{error}</small>}
    <PromptVariables plan={plan} step={step} apply={apply} />
    <details><summary>Erweitert</summary><button type="button" className="button" onClick={openPlan}>Plan im JSON-Editor öffnen</button></details>
  </details>;
}
