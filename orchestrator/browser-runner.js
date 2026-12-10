/* SPDX-License-Identifier: MIT */
((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./pipeline.js"));
  else root.YOLOStudioRunner = factory(root.YOLOPipeline);
})(globalThis, (Pipeline) => {
  "use strict";

  function parseReply(text, ticket) {
    const matches = [...String(text).matchAll(/\[STUDIO_RESULT\]([\s\S]*?)\[\/STUDIO_RESULT\]/g)];
    if (!matches.length) return { status: "MISSING" };
    if (matches.length !== 1 || matches[0][1].length > 65000) return { status: "INVALID" };
    try {
      const data = JSON.parse(matches[0][1]);
      if (data.ticket !== ticket || !["SUCCESS", "FAILURE", "BLOCKED"].includes(data.status)) return { status: "INVALID" };
      const output = data.output;
      if (output != null && (!output || typeof output !== "object" || Array.isArray(output) ||
        (output.text != null && (typeof output.text !== "string" || output.text.length > 12000)))) return { status: "INVALID" };
      return { status: data.status, ...(output && { output }),
        ...(typeof data.checkpoint === "string" && data.checkpoint.length <= 512 && { checkpoint: data.checkpoint }),
        ...(data.plan && typeof data.plan === "object" && { plan: data.plan }) };
    } catch { return { status: "INVALID" }; }
  }

  function managedPrompt(text, ticket, completion, contract = {}) {
    const receipt = JSON.stringify({ ticket, status: "SUCCESS", output: { text: "Kompaktes Ergebnis oder genauer Folgeauftrag", route: "done" } });
    return `${text}\n\n[STUDIO_TICKET:${ticket}]\n` +
      (completion === "RESPONSE" && !contract.routes?.length ? "" :
        "Wenn der Auftrag tatsächlich abgeschlossen ist, ergänze genau eine maschinenlesbare Rückmeldung. " +
        "SUCCESS bedeutet dein berichtetes Ergebnis, keine unabhängige Prüfung. Bei offenen Voraussetzungen BLOCKED, bei fachlichem Fehlschlag FAILURE. " +
        "Eine menschliche Freigabe darfst du nicht ersetzen. Setze output.route passend zur vereinbarten Ergebnisbedingung. " +
        "output.text enthält nur benötigte Ergebnisse (maximal 12000 Zeichen), alternativ output.reference eine bestehende Space-Seite. " +
        "Übernimm das Ticket unverändert, verändere keine Rechte oder Budgets. Ergänze checkpoint: bestehende Übergabereferenz oder knapper Wiederaufnahmestand (maximal 512 Zeichen).\n" +
        (contract.routes?.length ? `Konfigurierte Ergebnisbedingungen: ${contract.routes.join(", ")}. Wähle die tatsächlich zutreffende Route; erfinde keinen Erfolg.\n` : "") +
        (contract.targets?.length ? `Benötigte Prompt-/Ergebnisempfänger: ${contract.targets.join(", ")}. Liefere den verwendbaren Inhalt oder die vereinbarten Variablen.\n` : "") +
        `[STUDIO_RESULT]\n${receipt}\n[/STUDIO_RESULT]`);
  }

  function create({ store, storage, driver, now = Date.now, core = globalThis.YOLOOrchestratorCore }) {
    let tail = Promise.resolve();
    const canceled = new Set();
    const serial = operation => {
      const next = tail.then(operation, operation);
      tail = next.catch(() => {});
      return next;
    };
    const action = (pipelineId, type, fields = {}) => store.run({ type: `pipeline/${type}`, pipelineId, confirmed: true, now: now(), ...fields });
    const read = () => store.run({ type: "read" });
    const load = async () => ({ pipelines: {}, jobs: {}, reservations: {}, handoffs: {}, ...await storage.get() });
    const save = runtime => storage.set(runtime);
    const configuration = (runtime, id) => Object.hasOwn(runtime.pipelines, id) ? runtime.pipelines[id] : {};
    const find = (state, id) => state.pipelines.find(pipeline => pipeline.plan.id === id);
    const terminal = run => !run || ["SUCCESS", "FAILURE", "SKIPPED"].includes(run.status);
    const owner = () => globalThis.crypto?.randomUUID?.() || `${now()}-${Math.random().toString(36).slice(2)}`;
    function makeJob(view, stepId, ticket, draft, manualApproved = false) {
      const step = view.config.steps.find(entry => entry.id === stepId);
      const edges = [...view.config.steps.flatMap(other => other.needs),
        ...Object.values(view.config.groupTriggers ?? {}).flatMap(trigger => trigger.needs)];
      return { ticket, pipelineId: view.config.id, step: stepId, agent: step.agent, completion: step.completion,
        phase: "RESERVED", url: draft.url, createdAt: now(), manualApproved,
        contract: {
          targets: view.config.steps.filter(other => other.promptSources?.some(source => source.type === "RESULT" && source.step === stepId)).map(other => other.id),
          routes: [...new Set([step.repeatWhile,
            view.config.repeatWhile?.step === stepId && view.config.repeatWhile.equals,
            ...Object.values(view.config.groupRepeatWhile ?? {}).filter(rule => rule.step === stepId).map(rule => rule.equals),
            ...edges.filter(edge => (edge.step ?? edge.resultStep) === stepId && edge.on === "RESULT").map(edge => edge.equals)].filter(Boolean))]
        } };
    }

    function attachHandoff(runtime, pipeline, source, bootstrap, expected) {
      source.handoffTicket = bootstrap.ticket;
      const job = { kind: "HANDOFF", ticket: bootstrap.ticket, pipelineId: source.pipelineId, step: source.step,
        agent: source.agent, sourceTicket: source.ticket, sourceUrl: source.url, sourceGeneration: bootstrap.generation,
        checkpoint: { step: source.step, generation: bootstrap.generation, ticket: source.ticket, reference: bootstrap.checkpoint },
        expected, completion: "RESPONSE", projectUrl: pipeline.plan.projectUrl,
        url: pipeline.plan.projectUrl || "https://chatgpt.com/", phase: bootstrap.status === "RESERVED" ? "RESERVED" : "OBSERVING",
        manualApproved: source.manualApproved, createdAt: bootstrap.reservedAt };
      runtime.jobs[job.ticket] ??= job;
      delete runtime.handoffs[source.ticket];
      return runtime.jobs[job.ticket];
    }

    async function start(pipelineId, options = {}) {
      return serial(async () => {
        const { state } = await read();
        const pipeline = find(state, pipelineId);
        if (!pipeline) throw new Error("Unbekannter Ablauf.");
        if (options.scheduled === true && (!pipeline.plan.schedule || options.onlyStep)) throw new Error("Zeitplanung braucht einen konfigurierten vollständigen Workflow.");
        if (options.onlyStep && !pipeline.plan.steps.some(step => step.id === options.onlyStep)) throw new Error("Unbekannter Schritt.");
        const supervisors = options.supervisors ?? [];
        if (!Array.isArray(supervisors) || supervisors.some(id => !pipeline.plan.agents.some(agent => agent.id === id))) throw new Error("Unbekannter Supervisor.");
        const runtime = await load();
        canceled.delete(pipelineId);
        runtime.pipelines[pipelineId] = { ...configuration(runtime, pipelineId), enabled: true,
          onlyStep: options.onlyStep || null, supervisors, autoHandoff: options.autoHandoff === true };
        await save(runtime);
        if (options.scheduled === true) {
          await action(pipelineId, "schedule", { enabled: true });
          return;
        }
        await action(pipelineId, "start", { source: "MANUAL" });
        for (const [agent, record] of Object.entries(pipeline.agents)) {
          if (["DISCONNECTED", "LOGIN", "LIMIT"].includes(record.pauseReason)) await action(pipelineId, "control", {
            agent, status: "READY", ifControlVersion: record.controlVersion ?? 0, ifPauseReason: record.pauseReason });
        }
        if (options.onlyStep) {
          const view = await action(pipelineId, "view", { includeReservedDrafts: true });
          const reserved = view.reservedDrafts?.find(entry => entry.step === options.onlyStep);
          if (reserved) {
            runtime.jobs[reserved.ticket] ??= makeJob(view, options.onlyStep, reserved.ticket, reserved.draft, true);
            runtime.jobs[reserved.ticket].manualApproved = true;
            await save(runtime);
          }
        }
      });
    }

    async function pause(pipelineId) {
      // Revoke a running tick immediately; persistence may wait for its current I/O.
      canceled.add(pipelineId);
      return serial(async () => {
        const runtime = await load();
        runtime.pipelines[pipelineId] = { ...configuration(runtime, pipelineId), enabled: false };
        await save(runtime);
        await action(pipelineId, "control", { status: "PAUSED" });
      });
    }

    async function deliver(runtime, job, draft) {
      if (canceled.has(job.pipelineId)) return;
      const currentView = await action(job.pipelineId, "view");
      if (!job.manualApproved && currentView.steps.find(step => step.id === job.step)?.execution === "MANUAL") {
        job.issue = "Dieser Schritt wartet auf manuelle Ausführung."; return;
      }
      const prepared = await driver.prepare({ ...job, expected: draft.expected });
      Object.assign(job, ...["tabId", "documentId", "visitId"].map(key => prepared[key] == null ? {} : { [key]: prepared[key] }));
      if (prepared.status === "LOADING") { job.issue = "Chat wird geladen."; return save(runtime); }
      if (prepared.status !== "READY") {
        job.issue = prepared.status;
        if (prepared.status === "CONTEXT" && job.kind !== "HANDOFF") {
          const { state } = await read();
          await beginHandoff(runtime, job, find(state, job.pipelineId));
        }
        await save(runtime);
        return;
      }
      if (canceled.has(job.pipelineId)) return;
      job.expected = draft.expected;
      job.preparedUrl = prepared.conversationUrl ?? job.url;
      const observation = { ...prepared, bindingKey: job.ticket, conversationUrl: job.preparedUrl };
      await action(job.pipelineId, "begin", { ticket: job.ticket, observation });
      // Persist the possible side effect before crossing the browser boundary.
      job.phase = "ARMED";
      delete job.issue;
      await save(runtime);
      let receipt;
      try {
        receipt = await driver.send({ ...job, selected: { model: prepared.model, effort: prepared.effort },
          text: managedPrompt(draft.text, job.ticket, job.completion, job.contract) });
      } catch (error) { receipt = { outcome: "UNKNOWN", proof: String(error.message).slice(0, 512) }; }
      const outcome = ["SENT", "NOT_SENT"].includes(receipt.outcome) ? receipt.outcome : "UNKNOWN";
      await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome, proof: receipt.proof || "Zustellung nicht eindeutig beobachtet.",
        ...(job.kind === "HANDOFF" && { conversationUrl: receipt.url, tabId: receipt.tabId ?? job.tabId,
          documentId: receipt.documentId ?? job.documentId, visitId: receipt.visitId ?? job.visitId }) });
      job.phase = outcome === "NOT_SENT" ? "DONE" : "OBSERVING";
      if (receipt.url) job.observedUrl = receipt.url;
      await save(runtime);
    }

    async function observe(runtime, job, pipeline) {
      if (job.kind === "HANDOFF") return advanceHandoff(runtime, job, pipeline);
      let run = pipeline.runs[job.step];
      if (run?.ticket !== job.ticket || terminal(run)) { delete runtime.jobs[job.ticket]; return; }
      if (run.status === "RESERVED") return;
      if (job.handoffTicket && runtime.jobs[job.handoffTicket]) return;
      const observed = await driver.observe(job);
      if (!observed || observed.status === "LOADING") return;
      if (observed.status === "LIMIT") job.limitedAt ??= now();
      const pausedFor = pipeline.agents[job.agent]?.pauseReason;
      if (configuration(runtime, job.pipelineId).enabled && pipeline.status === "READY" && !canceled.has(job.pipelineId) &&
          ["DISCONNECTED", "LOGIN", "LIMIT"].includes(pausedFor) &&
          ["IDLE", "THINKING", "GENERATING", "ANSWERED"].includes(observed.status) &&
          (pausedFor !== "LIMIT" || now() - (job.limitedAt ?? now()) >= 60000)) {
        await action(job.pipelineId, "control", { agent: job.agent, status: "READY",
          ifControlVersion: pipeline.agents[job.agent].controlVersion ?? 0, ifPauseReason: pausedFor });
      }
      if (["SUBMITTING", "UNKNOWN"].includes(run.status)) {
        if (observed.delivered) {
          await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome: "SENT", proof: observed.proof || "Exakte Ticket-Nachricht im Zielchat beobachtet." });
          run = { ...run, status: "WORKING" };
        } else {
          if (run.status === "SUBMITTING") await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome: "UNKNOWN" });
          job.issue = "Zustellung unklar. Kein automatischer Neuversand.";
          return;
        }
      }
      if (["SUCCESS", "FAILURE", "SKIPPED"].includes(run.status)) return;
      const known = new Set(["THINKING", "GENERATING", "ANSWERED", "EMPTY", "TRUNCATED", "HUNG", "DISCONNECTED", "LOGIN", "LIMIT", "UNSUPPORTED", "DRAFT", "IDLE", "INTERRUPTED", "CONTEXT", "UNUSABLE"]);
      if (!known.has(observed.status)) return;
      const proof = (observed.proof || job.url).slice(0, 512);
      if (observed.status === "ANSWERED") {
        if (!observed.delivered) { job.issue = "Antwort ist keiner bestätigten Zustellung zugeordnet."; return; }
        const feedback = parseReply(observed.text, job.ticket);
        if (job.contract?.targets?.length && feedback.status === "SUCCESS" &&
            !feedback.output?.text && !feedback.output?.reference && !Object.keys(feedback.output?.variables ?? {}).length) {
          job.issue = "Die benötigte Prompt-Quelle fehlt in der Rückmeldung; Ergebnis noch nicht übernommen."; return;
        }
        if (job.completion === "RESPONSE") {
          if (!observed.text?.trim() || observed.text.length > 12000) {
            job.issue = "Antwort ist leer oder zu lang für die konfigurierte Ergebnisübergabe. Kompakte Referenz bestätigen.";
            return;
          }
          if (job.contract?.routes?.length && (feedback.status !== "SUCCESS" || !feedback.output?.route)) {
            job.issue = "Die konfigurierte Ergebnisbedingung fehlt in der Antwort."; return;
          }
          await action(job.pipelineId, "watch", { ticket: job.ticket, observation: { status: "ANSWERED", observedAt: observed.observedAt, proof },
            output: feedback.status === "SUCCESS" && feedback.output ? feedback.output : { text: observed.text } });
        } else {
          if (run.status !== "APPROVAL") await action(job.pipelineId, "watch", { ticket: job.ticket, observation: { status: "ANSWERED", observedAt: observed.observedAt, proof } });
          if (job.completion === "APPROVAL" && run.status !== "APPROVAL") { job.issue = "Antwort geliefert; fachliche Freigabe steht aus."; return; }
          if (["MISSING", "INVALID"].includes(feedback.status)) { job.issue = "Antwort geliefert; gültige Ticket-Rückmeldung oder manuelle Ergebnisbestätigung fehlt."; return; }
          await action(job.pipelineId, "result", { ticket: job.ticket, outcome: feedback.status,
            proof: `Vom zugeordneten Chat gemeldet: ${proof}`.slice(0, 512), ...(feedback.status === "SUCCESS" && feedback.output && { output: feedback.output }),
            ...(feedback.status === "FAILURE" && { failureKind: "DOMAIN" }) });
          const settings = configuration(runtime, job.pipelineId);
          if (feedback.checkpoint) settings.checkpoints = { ...settings.checkpoints, [job.agent]: {
            reference: feedback.checkpoint, ticket: job.ticket, step: job.step, generation: run.generation, scope: run.scope
          } };
          if (feedback.plan && settings.supervisors?.includes(job.agent)) {
            const current = await action(job.pipelineId, "view");
            try { await action(job.pipelineId, "update", { plan: feedback.plan, revision: current.revision, origin: "AI", defer: true }); }
            catch (error) { settings.issue = `Planvorschlag abgelehnt: ${error.message}`; }
          }
        }
        if (feedback.status !== "BLOCKED") delete runtime.jobs[job.ticket];
        return;
      }
      await action(job.pipelineId, "watch", { ticket: job.ticket, observation: {
        status: observed.status, observedAt: observed.observedAt, proof,
        ...(observed.status === "HUNG" && { quietSince: observed.quietSince, hydrated: observed.hydrated,
          composerEmpty: observed.composerEmpty, generating: observed.generating })
      } });
      if (["HUNG", "INTERRUPTED"].includes(observed.status) && observed.hydrated && observed.composerEmpty && observed.generating === false &&
        now() - observed.quietSince >= 60000 && (job.reloads ?? 0) < 2) {
        job.reloads = (job.reloads ?? 0) + 1;
        await save(runtime);
        await driver.reload(job);
        return;
      }
      if (["LOGIN", "LIMIT", "UNSUPPORTED", "DRAFT", "CONTEXT", "UNUSABLE"].includes(observed.status)) job.issue = observed.status;
      if (["CONTEXT", "UNUSABLE"].includes(observed.status) || ["HUNG", "INTERRUPTED"].includes(observed.status) && job.reloads >= 2) {
        const { state } = await read();
        await beginHandoff(runtime, job, find(state, job.pipelineId));
      }
    }

    async function beginHandoff(runtime, source, pipeline) {
      const settings = configuration(runtime, source.pipelineId);
      if (!pipeline || !settings.enabled || !settings.autoHandoff || canceled.has(source.pipelineId) || pipeline.status !== "READY") return;
      if (source.handoffTicket && runtime.jobs[source.handoffTicket]) return;
      const step = pipeline.plan.steps.find(entry => entry.id === source.step);
      const agent = pipeline.agents[source.agent];
      if (agent.status !== "READY") return;
      const currentRun = pipeline.runs[source.step];
      const saved = settings.checkpoints?.[source.agent];
      const matching = saved?.ticket === source.ticket && saved.step === source.step && saved.generation === agent.generation && saved.scope === currentRun?.scope;
      const reference = currentRun?.checkpoint || (matching && saved.reference) || step.reference || pipeline.plan.reference;
      if (!reference) { source.issue = "Chatwechsel wartet auf einen bestätigten Checkpoint; kein blinder Neustart."; return; }
      const binding = pipeline.plan.agents.find(entry => entry.id === source.agent);
      if (binding.budget !== null && binding.budget - agent.used < 2) { source.issue = "Chatwechsel braucht Budget für Bindung und Fortsetzung."; return; }
      const checkpoint = { step: source.step, generation: agent.generation, ticket: source.ticket, reference };
      const intent = { owner: owner(), pipelineId: source.pipelineId, sourceTicket: source.ticket };
      runtime.handoffs[source.ticket] = intent;
      await save(runtime);
      const reserved = await action(source.pipelineId, "handoffReserve", { agent: source.agent,
        generation: agent.generation, step: source.step, checkpoint,
        autoPause: true, controlVersion: agent.controlVersion ?? 0, owner: intent.owner });
      const current = find(reserved.state, source.pipelineId);
      const job = attachHandoff(runtime, current, source, current.agents[source.agent].bootstrap, reserved.expected);
      await save(runtime);
      await advanceHandoff(runtime, job, current);
    }

    async function advanceHandoff(runtime, job, pipeline) {
      const settings = configuration(runtime, job.pipelineId);
      if (!settings.enabled || canceled.has(job.pipelineId) || pipeline.status !== "READY") return;
      const bootstrap = pipeline.agents[job.agent]?.bootstrap;
      if (!bootstrap || bootstrap.ticket !== job.ticket) {
        // beginHandoff has just reserved it; refresh instead of assuming a stale snapshot.
        const { state } = await read();
        pipeline = find(state, job.pipelineId);
      }
      const current = pipeline?.agents[job.agent]?.bootstrap;
      if (!current || current.ticket !== job.ticket || ["COMPLETE", "FAILURE"].includes(current.status)) { delete runtime.jobs[job.ticket]; return; }
      if ((current.controlVersion ?? 0) !== (pipeline.agents[job.agent].controlVersion ?? 0) || pipeline.agents[job.agent].status !== "PAUSED") {
        job.issue = "Chatwechsel wurde manuell pausiert oder verändert; die Bindung bleibt zur Klärung erhalten."; return;
      }
      if (current.status === "RESERVED") {
        const view = await action(job.pipelineId, "view");
        await deliver(runtime, job, { expected: view.steps.find(step => step.id === job.step).expected, text:
          `Dies ist nur die technische Bindung eines Ersatzchats. Führe noch keine fachliche Arbeit aus und wiederhole keine Aktionen. ` +
          `Rolle ${job.agent}; bestätigter Checkpoint: ${job.checkpoint.reference}. Antworte ausschließlich BINDUNG_BEREIT. Der eigentliche Folgeauftrag kommt separat.` });
        return;
      }
      const observed = await driver.observe(job);
      if (!observed?.delivered || !observed.url || observed.url === job.sourceUrl) {
        job.issue = "Neue Chatbindung noch nicht eindeutig beobachtet; keine erneute Bootstrap-Nachricht.";
        return;
      }
      if (["SUBMITTING", "UNKNOWN"].includes(current.status)) {
        await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome: "SENT", proof: observed.proof || observed.url,
          conversationUrl: observed.url, tabId: observed.tabId ?? job.tabId,
          documentId: observed.documentId ?? job.documentId, visitId: observed.visitId ?? job.visitId });
      }
      if (observed.status !== "ANSWERED" || !/\bBINDUNG_BEREIT\b/.test(observed.text || "")) {
        job.issue = "Ersatzchat ist zugestellt; Bindungsbestätigung steht aus."; return;
      }
      if (canceled.has(job.pipelineId)) return;
      await action(job.pipelineId, "handoff", { agent: job.agent, generation: job.sourceGeneration, step: job.step,
        checkpoint: job.checkpoint, bootstrapTicket: job.ticket, url: observed.url,
        tabId: observed.tabId ?? job.tabId, documentId: observed.documentId ?? job.documentId, visitId: observed.visitId ?? job.visitId,
        resume: true, controlVersion: current.controlVersion ?? 0 });
      delete runtime.jobs[job.sourceTicket];
      delete runtime.jobs[job.ticket];
    }

    async function tick() {
      return serial(async () => {
        const runtime = await load();
        for (const [sourceTicket, intent] of Object.entries(runtime.handoffs)) {
          try {
            const view = await action(intent.pipelineId, "view");
            const pipeline = find(view.state, intent.pipelineId);
            const source = runtime.jobs[sourceTicket];
            const bootstrap = source && pipeline.agents[source.agent]?.bootstrap;
            if (source && bootstrap?.owner === intent.owner && bootstrap.sourceTicket === sourceTicket) {
              attachHandoff(runtime, pipeline, source, bootstrap, view.steps.find(step => step.id === source.step).expected);
            }
            delete runtime.handoffs[sourceTicket];
          } catch { /* Retain the durable intent if storage is temporarily unavailable. */ }
        }
        for (const [key, intent] of Object.entries(runtime.reservations)) {
          try {
            const view = await action(intent.pipelineId, "view", { includeReservedDrafts: true });
            const reserved = view.reservedDrafts?.find(entry => entry.step === intent.stepId);
            const run = view.state.pipelines.find(item => item.plan.id === intent.pipelineId)?.runs[intent.stepId];
            if (run?.owner === intent.owner && intent.owner && !terminal(run)) {
              if (run.status === "RESERVED" && !reserved) continue; // A pause does not discard ownership.
              const step = view.config.steps.find(step => step.id === intent.stepId);
              const draft = reserved?.draft || { url: view.config.agents.find(agent => agent.id === step.agent).url };
              const job = makeJob(view, intent.stepId, run.ticket, draft, intent.manualApproved);
              if (run.status !== "RESERVED") job.phase = "OBSERVING";
              runtime.jobs[run.ticket] ??= job;
            }
            delete runtime.reservations[key];
          } catch { /* Retain the durable intent if storage is temporarily unavailable. */ }
        }
        await save(runtime);
        for (const job of Object.values(runtime.jobs)) {
          try {
            const { state } = await read();
            const pipeline = find(state, job.pipelineId);
            if (!pipeline) { delete runtime.jobs[job.ticket]; continue; }
            await observe(runtime, job, pipeline);
          } catch (error) { job.issue = String(error.message).slice(0, 512); }
        }
        await save(runtime);
        for (const [pipelineId, settings] of Object.entries(runtime.pipelines)) {
          if (!settings.enabled || canceled.has(pipelineId)) continue;
          let view;
          try {
            await action(pipelineId, "schedule");
            view = await action(pipelineId, "view", { includeReservedDrafts: true });
          } catch { continue; }
          // Resume only reservations owned by this runner; manual drafts stay manual.
          for (const { ticket, draft } of view.reservedDrafts ?? []) {
            const job = runtime.jobs[ticket];
            if (!job || job.phase !== "RESERVED" || job.handoffTicket) continue;
            try { await deliver(runtime, job, draft); }
            catch (error) { job.issue = String(error.message).slice(0, 512); }
          }
          for (const stepId of view.ready) {
            if (canceled.has(pipelineId)) break;
            if (settings.onlyStep && settings.onlyStep !== stepId) continue;
            let job;
            try {
              const fresh = await action(pipelineId, "view");
              if (!fresh.ready.includes(stepId)) continue;
              if (!settings.onlyStep && fresh.steps.find(step => step.id === stepId)?.execution === "MANUAL") continue;
              const reservationKey = `${pipelineId}:${stepId}`;
              runtime.reservations[reservationKey] = { pipelineId, stepId, owner: owner(), manualApproved: settings.onlyStep === stepId };
              await save(runtime);
              const { ticket, draft } = await action(pipelineId, "reserve", {
                step: stepId, revision: fresh.revision, owner: runtime.reservations[reservationKey].owner });
              job = makeJob(fresh, stepId, ticket, draft, settings.onlyStep === stepId);
              runtime.jobs[ticket] = job;
              delete runtime.reservations[reservationKey];
              await save(runtime);
              await deliver(runtime, job, draft);
            } catch (error) {
              if (job) job.issue = String(error.message).slice(0, 512);
              else settings.issue = String(error.message).slice(0, 512);
            }
          }
        }
        // Keep only active jobs; the pipeline owns durable results and budget receipts.
        const { state } = await read();
        for (const [ticket, job] of Object.entries(runtime.jobs)) {
          if (job.kind === "HANDOFF") continue;
          const run = find(state, job.pipelineId)?.runs[job.step];
          if (job.phase === "DONE" || run?.ticket !== ticket || terminal(run)) delete runtime.jobs[ticket];
        }
        await save(runtime);
        const wakes = [];
        for (const pipeline of state.pipelines) {
          if (!configuration(runtime, pipeline.plan.id).enabled || canceled.has(pipeline.plan.id)) continue;
          const { nextWakeAt } = await action(pipeline.plan.id, "view");
          if (nextWakeAt != null) wakes.push(nextWakeAt);
        }
        return { ...runtime, ...(wakes.length && { nextWakeAt: Math.min(...wakes) }) };
      });
    }

    async function authorize(ticket, url) {
      const runtime = await load();
      const job = runtime.jobs[ticket];
      if (!job || job.url !== url || canceled.has(job.pipelineId) || !configuration(runtime, job.pipelineId).enabled) return false;
      return store.inspect(state => {
        const pipeline = find(state, job.pipelineId);
        const step = pipeline?.plan.steps.find(entry => entry.id === job.step);
        const run = pipeline?.runs[job.step];
        if (!job.manualApproved && core?.apply(state, { type: "pipeline/view", pipelineId: job.pipelineId, now: now() }).steps.find(row => row.id === job.step)?.execution === "MANUAL") return false;
        if (job.kind === "HANDOFF") {
          const agent = pipeline?.agents[job.agent];
          const bootstrap = agent?.bootstrap;
          let group = step?.group;
          const seen = new Set();
          while (group && !seen.has(group)) {
            if (["PAUSED", "STOPPED"].includes(pipeline.groups[group])) return false;
            seen.add(group); group = pipeline.plan.groupParents[group];
          }
          return Boolean(pipeline?.status === "READY" && agent?.status === "PAUSED" &&
            (bootstrap.controlVersion ?? 0) === (agent.controlVersion ?? 0) &&
            bootstrap?.ticket === ticket && bootstrap.status === "SUBMITTING" && now() - bootstrap.selectedAt <= 15000 &&
            bootstrap.sourceTicket === run?.ticket && bootstrap.generation === agent.generation &&
            Pipeline.canSendBootstrap(state, pipeline, job.agent, { conversationUrl: job.preparedUrl,
              tabId: job.tabId, documentId: job.documentId, visitId: job.visitId }));
        }
        return Boolean(step && run?.ticket === ticket && run.status === "SUBMITTING" &&
          now() - run.selectedAt <= 15000 && Pipeline.canCopy(state, pipeline, step, run));
      });
    }

    return Object.freeze({ start, pause, tick, authorize, status: load });
  }
  return Object.freeze({ create, parseReply, managedPrompt });
});
