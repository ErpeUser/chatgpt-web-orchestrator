/* SPDX-License-Identifier: MIT */
((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./pipeline.js"), require("./core.js"));
  else root.YOLOStudioRunner = factory(root.YOLOPipeline, root.YOLOOrchestratorCore);
})(globalThis, (Pipeline, Core) => {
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

  function create({ store, storage, driver, now = Date.now, core = Core }) {
    let tail = Promise.resolve();
    const canceled = new Set();
    let allStopped = false;
    const isCanceled = id => allStopped || canceled.has(id);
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
    const controlFor = job => store.inspect(state => {
      const pipeline = find(state, job.pipelineId);
      return pipeline && Pipeline.controlKey(state, pipeline, pipeline.plan.steps.find(step => step.id === job.step));
    });
    const reportIssue = (target, error) => Object.assign(target, { issue: String(error.message).slice(0, 512),
      issueCode: error.code ?? "NATIVE_ACTION_FAILED", issuePath: error.path ?? "$" });
    async function observeTarget(job) {
      const target = { ...job };
      let observed;
      try { observed = await driver.observe(target); }
      finally {
        // The worker refreshes native identity on this argument; do not copy authority back.
        for (const key of ["tabId", "documentId", "visitId"]) {
          const actual = observed?.[key] ?? target[key];
          if (actual != null) job[key] = actual;
        }
      }
      return observed;
    }
    const terminal = run => !run || ["SUCCESS", "FAILURE", "SKIPPED"].includes(run.status);
    const owner = () => globalThis.crypto?.randomUUID?.() || `${now()}-${Math.random().toString(36).slice(2)}`;
    function makeJob(view, stepId, ticket, draft, manualApproved = false) {
      const step = view.config.steps.find(entry => entry.id === stepId);
      const run = find(view.state, view.config.id)?.runs[stepId];
      const target = view.config.agents.find(agent => agent.id === step.agent);
      const edges = [...view.config.steps.flatMap(other => other.needs),
        ...Object.values(view.config.groupTriggers ?? {}).flatMap(trigger => trigger.needs)];
      return { ticket, pipelineId: view.config.id, step: stepId, agent: step.agent, completion: step.completion,
        phase: "RESERVED", url: draft.url, target: target.target, binding: target.binding, projectUrl: target.binding?.projectUrl ?? target.target.projectUrl ?? view.config.projectUrl,
        createdAt: now(), manualApproved,
        revision: draft.revision ?? JSON.parse(ticket)[1], proposalControlKey: draft.proposalControlKey ?? run?.proposalControlKey,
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
      const target = pipeline.plan.agents.find(agent => agent.id === source.agent);
      const projectUrl = target.binding?.projectUrl ?? target.target.projectUrl ?? pipeline.plan.projectUrl;
      const job = { kind: "HANDOFF", ticket: bootstrap.ticket, pipelineId: source.pipelineId, step: source.step,
        agent: source.agent, sourceTicket: source.ticket, sourceUrl: source.url, sourceGeneration: bootstrap.generation,
        checkpoint: { step: source.step, generation: bootstrap.generation, ticket: source.ticket, reference: bootstrap.checkpoint },
        expected, completion: "RESPONSE", projectUrl,
        url: projectUrl || "https://chatgpt.com/", phase: bootstrap.status === "RESERVED" ? "RESERVED" : "OBSERVING",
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
        const stepIds = options.stepIds ?? (options.onlyStep ? [options.onlyStep] : null);
        if (options.scheduled === true && (!pipeline.plan.schedule || stepIds)) throw new Error("Zeitplanung braucht einen konfigurierten vollständigen Workflow.");
        if (stepIds != null && (!Array.isArray(stepIds) || !stepIds.length || stepIds.some(id => !pipeline.plan.steps.some(step => step.id === id)))) throw new Error("Unbekannter Schritt.");
        const supervisors = options.supervisors ?? [];
        if (!Array.isArray(supervisors) || supervisors.some(id => !pipeline.plan.agents.some(agent => agent.id === id))) throw new Error("Unbekannter Supervisor.");
        const runtime = await load();
        canceled.delete(pipelineId);
        runtime.pipelines[pipelineId] = { ...configuration(runtime, pipelineId), enabled: true,
          supervisors, autoHandoff: options.autoHandoff === true };
        delete runtime.pipelines[pipelineId].onlyStep;
        if (options.scheduled === true) {
          await action(pipelineId, "schedule", { enabled: true });
          allStopped = false;
          await save(runtime);
          return;
        }
        await action(pipelineId, "start", { source: "MANUAL", stepIds, test: options.test === true });
        allStopped = false;
        await save(runtime);
        for (const [agent, record] of Object.entries(pipeline.agents)) {
          if (["DISCONNECTED", "LOGIN", "LIMIT"].includes(record.pauseReason)) await action(pipelineId, "control", {
            agent, status: "READY", ifControlVersion: record.controlVersion ?? 0, ifPauseReason: record.pauseReason });
        }
        if (stepIds) {
          const view = await action(pipelineId, "view", { includeReservedDrafts: true });
          for (const reserved of view.reservedDrafts ?? []) {
            if (!stepIds.includes(reserved.step)) continue;
            runtime.jobs[reserved.ticket] ??= makeJob(view, reserved.step, reserved.ticket, reserved.draft, true);
            runtime.jobs[reserved.ticket].manualApproved = true;
          }
          await save(runtime);
        }
      });
    }

    async function pause(pipelineId) {
      // Revoke a running tick immediately; persistence may wait for its current I/O.
      canceled.add(pipelineId);
      await action(pipelineId, "control", { status: "PAUSED" });
      return serial(async () => {
        const runtime = await load();
        runtime.pipelines[pipelineId] = { ...configuration(runtime, pipelineId), enabled: false };
        await save(runtime);
      });
    }

    function stopAll() {
      allStopped = true;
      // The durable revocation cannot queue behind a pending browser operation.
      return action(undefined, "stopAll");
    }

    async function creationProgress(creationId, progress) {
      const { state } = await read();
      for (const pipeline of state.pipelines) {
        const creation = Object.values(pipeline.agents).find(agent => agent.creation?.id === creationId)?.creation;
        if (creation) return action(pipeline.plan.id, "targetProgress", { step: creation.step, creationId, progress });
      }
      throw Object.assign(new Error("CREATION_STALE"), { code: "CREATION_STALE" });
    }

    async function authorizeCreation(creationId, control) {
      const runtime = await load();
      return store.inspect(state => state.pipelines.some(pipeline => {
        if (isCanceled(pipeline.plan.id) || !configuration(runtime, pipeline.plan.id).enabled) return false;
        const creation = Object.values(pipeline.agents).find(agent => agent.creation?.id === creationId)?.creation;
        const step = creation && pipeline.plan.steps.find(step => step.id === creation.step);
        if (!step || creation.phase !== "DISPATCHED" || creation.controlKey !== control ||
          control !== Pipeline.controlKey(state, pipeline, step) || !Pipeline.canAct(state, pipeline, step)) return false;
        const view = core.apply(state, { type: "pipeline/view", pipelineId: pipeline.plan.id, now: now() });
        return view.creationReady.includes(step.id) && (view.execution.stepIds?.includes(step.id) ||
          view.steps.find(row => row.id === step.id).execution !== "MANUAL");
      }));
    }

    async function prepareTarget(runtime, view, stepId) {
      const pipeline = find(view.state, view.config.id);
      const row = view.steps.find(step => step.id === stepId);
      if (!view.execution.stepIds?.includes(stepId) && row.execution === "MANUAL") return;
      const target = view.config.agents.find(agent => agent.id === row.agent);
      const agent = pipeline.agents[row.agent];
      const previous = agent.creation;
      const controlKey = Pipeline.controlKey(view.state, pipeline, view.config.steps.find(step => step.id === stepId));
      const { creation } = await action(view.config.id, "createTarget", { step: stepId,
        creationId: previous?.id ?? owner(), generation: agent.generation, controlKey });
      const job = { kind: "CREATE", creationId: creation.id, pipelineId: view.config.id, step: stepId, agent: row.agent,
        generation: agent.generation, target: target.target, expected: row.expected, controlKey,
        projectUrl: creation.projectUrl ?? target.target.projectUrl ?? view.config.projectUrl,
        url: creation.projectUrl ?? target.target.projectUrl ?? view.config.projectUrl ?? "https://chatgpt.com/",
        ...Object.fromEntries(["tabId", "documentId", "visitId", "projectSubmitted", "chatOpened", "modeSubmitted"].filter(key => creation[key] != null).map(key => [key, creation[key]])) };
      if (!await authorizeCreation(creation.id, controlKey)) return;
      const prepared = await driver.prepare(job);
      const progress = Object.fromEntries(["tabId", "documentId", "visitId", "projectUrl"].filter(key => prepared[key] != null).map(key => [key, prepared[key]]));
      if (prepared.status !== "READY") {
        Object.assign(progress, { phase: prepared.status === "LOADING" || prepared.status === "TRANSITION" ? "WAITING" : "BLOCKED",
          reasonCode: prepared.reasonCode ?? prepared.status });
        await creationProgress(creation.id, progress);
        Object.assign(configuration(runtime, view.config.id), { issue: prepared.status, issueCode: progress.reasonCode });
        if (["USER_DRAFT", "MANUAL_INPUT"].includes(prepared.status)) await action(view.config.id, "control", {
          agent: row.agent, status: "PAUSED", sourceStep: stepId, controlKey });
        return;
      }
      await creationProgress(creation.id, progress);
      if (!await authorizeCreation(creation.id, controlKey)) return;
      await action(view.config.id, "bind", { step: stepId, agent: row.agent, generation: agent.generation,
        creationId: creation.id, controlKey, observation: prepared });
    }

    function refreshJobBinding(job, state) {
      if (!job.binding?.documentUrl) return;
      const target = find(state, job.pipelineId).plan.agents.find(agent => agent.id === job.agent);
      job.binding = target.binding;
      job.url = target.url ?? target.binding.documentUrl;
    }

    async function deliver(runtime, job, draft) {
      if (isCanceled(job.pipelineId)) return;
      const currentView = await action(job.pipelineId, "view");
      if (currentView.execution.stepIds && !currentView.execution.stepIds.includes(job.step)) return;
      if (!currentView.execution.stepIds?.includes(job.step) && currentView.steps.find(step => step.id === job.step)?.execution === "MANUAL") {
        job.issue = "Dieser Schritt wartet auf manuelle Ausführung."; return;
      }
      job.controlKey = await controlFor(job);
      await save(runtime);
      if (!await authorize(job.ticket, job.url, "PREPARE", job.controlKey)) return;
      const prepared = await driver.prepare({ ...job, expected: draft.expected });
      Object.assign(job, ...["tabId", "documentId", "visitId"].map(key => prepared[key] == null ? {} : { [key]: prepared[key] }));
      if (prepared.status === "LOADING") { job.issue = "Chat wird geladen."; return save(runtime); }
      if (prepared.status !== "READY") {
        job.issue = prepared.status;
        job.issueCode = prepared.status;
        if (["USER_DRAFT", "MANUAL_INPUT"].includes(prepared.status) && job.kind !== "HANDOFF" &&
          await authorize(job.ticket, job.url, "PREPARE", job.controlKey)) await action(job.pipelineId, "control", {
          agent: job.agent, status: "PAUSED", sourceStep: job.step, controlKey: job.controlKey });
        if (prepared.status === "CONTEXT" && job.kind !== "HANDOFF") {
          const { state } = await read();
          await beginHandoff(runtime, job, find(state, job.pipelineId));
        }
        await save(runtime);
        return;
      }
      if (!await authorize(job.ticket, job.url, "PREPARE", job.controlKey)) return;
      job.expected = draft.expected;
      job.preparedUrl = prepared.conversationUrl ?? job.url;
      const observation = { ...prepared, bindingKey: job.ticket, conversationUrl: job.preparedUrl };
      await action(job.pipelineId, "begin", { ticket: job.ticket, observation, controlKey: job.controlKey });
      // Persist the possible side effect before crossing the browser boundary.
      job.phase = "ARMED";
      delete job.issue; delete job.issueCode; delete job.issuePath;
      await save(runtime);
      let receipt;
      try {
        receipt = !await authorize(job.ticket, job.url, "SEND", job.controlKey) ?
          { outcome: "NOT_SENT", proof: "CONTROL_REVOKED" } : await driver.send({ ...job, selected: { model: prepared.model, effort: prepared.effort, chatType: prepared.chatType, temporaryPersonalization: prepared.temporaryPersonalization },
          text: managedPrompt(draft.text, job.ticket, job.completion, job.contract) });
      } catch (error) { receipt = { outcome: "UNKNOWN", proof: String(error.message).slice(0, 512) }; }
      const outcome = ["SENT", "NOT_SENT"].includes(receipt.outcome) ? receipt.outcome : "UNKNOWN";
      const { state } = await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome, proof: receipt.proof || "Zustellung nicht eindeutig beobachtet.",
        ...((job.kind === "HANDOFF" || job.binding?.documentUrl) && { conversationUrl: receipt.url, tabId: receipt.tabId ?? job.tabId,
          documentId: receipt.documentId ?? job.documentId, visitId: receipt.visitId ?? job.visitId }) });
      job.phase = outcome === "NOT_SENT" ? "DONE" : "OBSERVING";
      if (receipt.url) job.observedUrl = receipt.url;
      if (outcome === "SENT") refreshJobBinding(job, state);
      await save(runtime);
    }

    function observationJob(view, stepId, observationTicket) {
      const pipeline = find(view.state, view.config.id);
      const step = view.config.steps.find(step => step.id === stepId), row = view.steps.find(step => step.id === stepId);
      const target = view.config.agents.find(agent => agent.id === step.agent);
      return { kind: "OBSERVE", pipelineId: view.config.id, step: stepId, agent: step.agent, target: target.target, binding: target.binding,
        url: target.url ?? target.binding?.documentUrl, expected: row.expected, ...(observationTicket && { observationTicket }),
        controlKey: Pipeline.controlKey(view.state, pipeline, step) };
    }

    async function observeOnly(runtime, job) {
      const { state } = await read(), pipeline = find(state, job.pipelineId);
      const run = pipeline.runs[job.step];
      if (run?.observationTicket !== job.observationTicket || terminal(run)) { delete runtime.jobs[job.observationTicket]; return; }
      if (run.status !== "OBSERVING") return;
      const step = pipeline.plan.steps.find(step => step.id === job.step);
      if (!step || !Pipeline.canAct(state, pipeline, step)) return;
      const view = core.apply(state, { type: "pipeline/view", pipelineId: job.pipelineId, now: now() });
      if (!view.execution.stepIds?.includes(job.step) && view.steps.find(row => row.id === job.step).execution === "MANUAL") return;
      job.controlKey = Pipeline.controlKey(state, pipeline, step);
      const observed = await observeTarget(job);
      if (!observed || ["LOADING", "BINDING_CHANGED"].includes(observed.status)) return;
      await action(job.pipelineId, "observed", { observationTicket: job.observationTicket, controlKey: job.controlKey,
        observation: { ...observed, bindingKey: job.observationTicket },
        ...(observed.status === "ANSWERED" && observed.text?.trim() && { output: { text: observed.text } }) });
    }

    async function startObservation(runtime, view, stepId) {
      const row = view.steps.find(step => step.id === stepId);
      if (!view.execution.stepIds?.includes(stepId) && row.execution === "MANUAL") return;
      const job = observationJob(view, stepId);
      const prepared = await driver.prepare({ ...job });
      for (const key of ["tabId", "documentId", "visitId"]) if (prepared[key] != null) job[key] = prepared[key];
      if (prepared.status !== "READY") {
        Object.assign(configuration(runtime, job.pipelineId), { issue: prepared.status, issueCode: prepared.reasonCode ?? prepared.status }); return;
      }
      const observed = await observeTarget(job);
      if (!observed || ["LOADING", "BINDING_CHANGED"].includes(observed.status)) return;
      const result = await action(job.pipelineId, "observe", { step: stepId, revision: view.revision, controlKey: job.controlKey,
        observation: { ...observed, bindingKey: row.physicalKey },
        ...(observed.status === "ANSWERED" && observed.text?.trim() && { output: { text: observed.text } }) });
      job.observationTicket = result.observationTicket;
      runtime.jobs[job.observationTicket] = job;
    }

    async function observe(runtime, job, pipeline) {
      if (job.kind === "OBSERVE") return observeOnly(runtime, job, pipeline);
      if (job.kind === "HANDOFF") return advanceHandoff(runtime, job, pipeline);
      let run = pipeline.runs[job.step];
      if (run?.ticket !== job.ticket || terminal(run)) { delete runtime.jobs[job.ticket]; return; }
      if (run.status === "RESERVED") return;
      if (job.handoffTicket && runtime.jobs[job.handoffTicket]) return;
      job.controlKey = await controlFor(job);
      const observed = await observeTarget(job);
      if (!observed || observed.status === "LOADING") return;
      if (observed.status === "LIMIT") job.limitedAt ??= now();
      const pausedFor = pipeline.agents[job.agent]?.pauseReason;
      if (configuration(runtime, job.pipelineId).enabled && pipeline.status === "READY" && !isCanceled(job.pipelineId) &&
          ["DISCONNECTED", "LOGIN", "LIMIT"].includes(pausedFor) &&
          ["IDLE", "THINKING", "GENERATING", "ANSWERED"].includes(observed.status) &&
          (pausedFor !== "LIMIT" || now() - (job.limitedAt ?? now()) >= 60000)) {
        await action(job.pipelineId, "control", { agent: job.agent, status: "READY",
          ifControlVersion: pipeline.agents[job.agent].controlVersion ?? 0, ifPauseReason: pausedFor,
          sourceStep: job.step, controlKey: job.controlKey });
      }
      if (["SUBMITTING", "UNKNOWN"].includes(run.status)) {
        if (observed.delivered) {
          const { state } = await action(job.pipelineId, "delivery", { ticket: job.ticket, outcome: "SENT", proof: observed.proof || "Exakte Ticket-Nachricht im Zielchat beobachtet.",
            ...(job.binding?.documentUrl && { conversationUrl: observed.url, tabId: job.tabId, documentId: job.documentId, visitId: job.visitId }) });
          refreshJobBinding(job, state);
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
            try { await action(job.pipelineId, "update", { plan: feedback.plan, revision: job.revision, origin: "AI", defer: true,
              proposal: { step: job.step, ticket: job.ticket, controlKey: job.proposalControlKey } }); }
            catch (error) {
              settings.issue = `Planvorschlag abgelehnt: ${error.message}`;
              settings.issueCode = error.code ?? "PROPOSAL_REJECTED";
              settings.issuePath = error.path ?? "plan";
            }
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
      if (observed.reasonCode === "MANUAL_INPUT") {
        job.issue = "Manuelle Eingabe im Chat; ausdrücklich fortsetzen.";
        job.issueCode = "MANUAL_INPUT";
        if (await authorize(job.ticket, job.url, "OPEN", job.controlKey)) await action(job.pipelineId, "control", {
          agent: job.agent, status: "PAUSED", sourceStep: job.step, controlKey: job.controlKey });
        return;
      }
      if (["HUNG", "INTERRUPTED"].includes(observed.status) && observed.hydrated && observed.composerEmpty && observed.generating === false &&
        now() - observed.quietSince >= 60000 && (job.reloads ?? 0) < 2 &&
        await authorize(job.ticket, job.url, "RELOAD", job.controlKey)) {
        job.reloads = (job.reloads ?? 0) + 1;
        await save(runtime);
        if (await authorize(job.ticket, job.url, "RELOAD", job.controlKey)) await driver.reload({ ...job });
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
      if (!pipeline || !settings.enabled || !settings.autoHandoff || isCanceled(source.pipelineId) || pipeline.status !== "READY") return;
      if (source.handoffTicket && runtime.jobs[source.handoffTicket]) return;
      const step = pipeline.plan.steps.find(entry => entry.id === source.step);
      const agent = pipeline.agents[source.agent];
      if (agent.status !== "READY" || !await authorize(source.ticket, source.url, "HANDOFF", source.controlKey)) return;
      const view = await action(source.pipelineId, "view");
      const expected = view.steps.find(row => row.id === source.step).expected;
      if (expected.chatType === "TEMPORARY" || expected.helperChatType === "TEMPORARY") {
        source.issueCode = "TEMPORARY_HANDOFF_UNAVAILABLE";
        source.issue = "Temporärer Ersatzchat braucht eine bestätigte native Wiederaufnahme; die bestehende Chatbindung bleibt erhalten.";
        return;
      }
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
        autoPause: true, controlVersion: agent.controlVersion ?? 0, controlKey: source.controlKey, owner: intent.owner });
      const current = find(reserved.state, source.pipelineId);
      const job = attachHandoff(runtime, current, source, current.agents[source.agent].bootstrap, reserved.expected);
      await save(runtime);
      await advanceHandoff(runtime, job, current);
    }

    async function advanceHandoff(runtime, job, pipeline) {
      const settings = configuration(runtime, job.pipelineId);
      const bootstrap = pipeline.agents[job.agent]?.bootstrap;
      if (!bootstrap || bootstrap.ticket !== job.ticket) {
        // beginHandoff has just reserved it; refresh instead of assuming a stale snapshot.
        const { state } = await read();
        pipeline = find(state, job.pipelineId);
      }
      const current = pipeline?.agents[job.agent]?.bootstrap;
      if (!current || current.ticket !== job.ticket || ["COMPLETE", "FAILURE"].includes(current.status)) { delete runtime.jobs[job.ticket]; return; }
      const mayContinue = settings.enabled && settings.autoHandoff && !isCanceled(job.pipelineId) && pipeline.status === "READY" &&
        (current.controlVersion ?? 0) === (pipeline.agents[job.agent].controlVersion ?? 0) && pipeline.agents[job.agent].status === "PAUSED";
      if (!mayContinue) {
        job.issue = "Chatwechsel pausiert; vorhandene Zustellbelege werden weiterhin abgeglichen.";
        job.issueCode = "CONTROL_REVOKED";
      }
      if (current.status === "RESERVED") {
        if (!mayContinue) return;
        const view = await action(job.pipelineId, "view");
        await deliver(runtime, job, { expected: view.steps.find(step => step.id === job.step).expected, text:
          `Dies ist nur die technische Bindung eines Ersatzchats. Führe noch keine fachliche Arbeit aus und wiederhole keine Aktionen. ` +
          `Rolle ${job.agent}; bestätigter Checkpoint: ${job.checkpoint.reference}. Antworte ausschließlich BINDUNG_BEREIT. Der eigentliche Folgeauftrag kommt separat.` });
        return;
      }
      job.controlKey = await controlFor(job);
      const observed = await observeTarget(job);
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
      if (!mayContinue || !await authorize(job.ticket, job.url, "OPEN", job.controlKey)) return;
      await action(job.pipelineId, "handoff", { agent: job.agent, generation: job.sourceGeneration, step: job.step,
        checkpoint: job.checkpoint, bootstrapTicket: job.ticket, url: observed.url,
        tabId: observed.tabId ?? job.tabId, documentId: observed.documentId ?? job.documentId, visitId: observed.visitId ?? job.visitId,
        resume: true, controlVersion: current.controlVersion ?? 0, controlKey: job.controlKey });
      delete runtime.jobs[job.sourceTicket];
      delete runtime.jobs[job.ticket];
    }

    async function tick() {
      return serial(async () => {
        const runtime = await load();
        for (const [pipelineId, settings] of Object.entries(runtime.pipelines)) {
          if (settings.onlyStep == null) continue;
          await action(pipelineId, "control", { status: "PAUSED" });
          settings.enabled = false;
          settings.issueCode = "LEGACY_SCOPE_REVIEW";
          settings.issue = "Gespeicherte Einzelausführung ausdrücklich neu starten.";
        }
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
        const snapshot = await read();
        for (const pipeline of snapshot.state.pipelines) {
          if (!configuration(runtime, pipeline.plan.id).enabled) continue;
          const view = core.apply(snapshot.state, { type: "pipeline/view", pipelineId: pipeline.plan.id, now: now() });
          for (const row of view.steps) if (row.observationTicket && row.status === "OBSERVING") {
            runtime.jobs[row.observationTicket] ??= observationJob(view, row.id, row.observationTicket);
          }
        }
        await save(runtime);
        for (const job of Object.values(runtime.jobs)) {
          try {
            const { state } = await read();
            const pipeline = find(state, job.pipelineId);
            if (!pipeline) { delete runtime.jobs[job.ticket]; continue; }
            await observe(runtime, job, pipeline);
          } catch (error) { reportIssue(job, error); }
        }
        await save(runtime);
        for (const [pipelineId, settings] of Object.entries(runtime.pipelines)) {
          if (!settings.enabled || isCanceled(pipelineId)) continue;
          let view;
          try {
            await action(pipelineId, "schedule");
            view = await action(pipelineId, "view", { includeReservedDrafts: true });
          } catch { continue; }
          for (const stepId of view.creationReady ?? []) {
            try {
              const fresh = await action(pipelineId, "view");
              if (fresh.creationReady.includes(stepId)) await prepareTarget(runtime, fresh, stepId);
            } catch (error) { reportIssue(settings, error); }
          }
          view = await action(pipelineId, "view", { includeReservedDrafts: true });
          for (const stepId of view.observeReady ?? []) {
            try {
              const fresh = await action(pipelineId, "view");
              if (fresh.observeReady.includes(stepId)) await startObservation(runtime, fresh, stepId);
            } catch (error) { reportIssue(settings, error); }
          }
          // Resume only reservations owned by this runner; manual drafts stay manual.
          for (const { ticket, draft } of view.reservedDrafts ?? []) {
            const job = runtime.jobs[ticket];
            if (!job || job.phase !== "RESERVED" || job.handoffTicket) continue;
            try { await deliver(runtime, job, draft); }
            catch (error) { reportIssue(job, error); }
          }
          for (const stepId of view.ready) {
            if (isCanceled(pipelineId)) break;
            let job;
            try {
              const fresh = await action(pipelineId, "view");
              if (!fresh.ready.includes(stepId)) continue;
              const manualApproved = fresh.execution.stepIds?.includes(stepId) === true;
              if (!manualApproved && fresh.steps.find(step => step.id === stepId)?.execution === "MANUAL") continue;
              const reservationKey = `${pipelineId}:${stepId}`;
              runtime.reservations[reservationKey] = { pipelineId, stepId, owner: owner(), manualApproved };
              await save(runtime);
              const { ticket, draft } = await action(pipelineId, "reserve", {
                step: stepId, revision: fresh.revision, owner: runtime.reservations[reservationKey].owner });
              job = makeJob(fresh, stepId, ticket, draft, manualApproved);
              runtime.jobs[ticket] = job;
              delete runtime.reservations[reservationKey];
              await save(runtime);
              await deliver(runtime, job, draft);
            } catch (error) {
              if (job) reportIssue(job, error);
              else reportIssue(settings, error);
            }
          }
        }
        // Keep only active jobs; the pipeline owns durable results and budget receipts.
        const { state } = await read();
        for (const [ticket, job] of Object.entries(runtime.jobs)) {
          if (job.kind === "HANDOFF") continue;
          const run = find(state, job.pipelineId)?.runs[job.step];
          if (job.phase === "DONE" || (job.kind === "OBSERVE" ? run?.observationTicket : run?.ticket) !== ticket || terminal(run)) delete runtime.jobs[ticket];
        }
        await save(runtime);
        const wakes = [];
        for (const pipeline of state.pipelines) {
          if (!configuration(runtime, pipeline.plan.id).enabled || isCanceled(pipeline.plan.id)) continue;
          const { nextWakeAt } = await action(pipeline.plan.id, "view");
          if (nextWakeAt != null) wakes.push(nextWakeAt);
        }
        return { ...runtime, ...(wakes.length && { nextWakeAt: Math.min(...wakes) }) };
      });
    }

    async function authorize(ticket, url, operation = "SEND", control = null) {
      const runtime = await load();
      const job = runtime.jobs[ticket];
      if (!job || job.url !== url || isCanceled(job.pipelineId) || !configuration(runtime, job.pipelineId).enabled) return false;
      return store.inspect(state => {
        const pipeline = find(state, job.pipelineId);
        const step = pipeline?.plan.steps.find(entry => entry.id === job.step);
        const run = pipeline?.runs[job.step];
        if (!step || !control && !job.controlKey || (control ?? job.controlKey) !== Pipeline.controlKey(state, pipeline, step)) return false;
        const row = core.apply(state, { type: "pipeline/view", pipelineId: job.pipelineId, now: now() }).steps.find(row => row.id === job.step);
        if (!pipeline.execution?.stepIds?.includes(job.step) && row.execution === "MANUAL") return false;
        if (operation === "RELOAD" && (row.expected.recovery?.reload === false ||
          (row.expected.recovery?.maxReloads != null && (row.expected.recovery.maxReloads === 0 || (job.reloads ?? 0) > row.expected.recovery.maxReloads)))) return false;
        if (job.kind === "HANDOFF") {
          if (!configuration(runtime, job.pipelineId).autoHandoff) return false;
          const agent = pipeline.agents[job.agent];
          const bootstrap = agent?.bootstrap;
          if (!Pipeline.canHandoff(state, pipeline, step) || agent.status !== "PAUSED" ||
            !bootstrap || bootstrap.controlVersion !== (agent.controlVersion ?? 0) || bootstrap.ticket !== ticket ||
            bootstrap.sourceTicket !== run?.ticket || bootstrap.generation !== agent.generation) return false;
          if (operation === "PREPARE") return bootstrap.status === "RESERVED";
          if (operation === "OPEN") return ["RESERVED", "SUBMITTING", "UNKNOWN", "SENT"].includes(bootstrap.status);
          return operation === "SEND" && bootstrap.status === "SUBMITTING" && now() - bootstrap.selectedAt <= 15000 &&
            Pipeline.canSendBootstrap(state, pipeline, job.agent, { conversationUrl: job.preparedUrl,
              tabId: job.tabId, documentId: job.documentId, visitId: job.visitId });
        }
        if (run?.ticket !== ticket || !Pipeline.canAct(state, pipeline, step)) return false;
        if (operation === "PREPARE") return run.status === "RESERVED" && Pipeline.canCopy(state, pipeline, step, run);
        if (operation === "SEND") return run.status === "SUBMITTING" && now() - run.selectedAt <= 15000 && Pipeline.canCopy(state, pipeline, step, run);
        if (operation === "HANDOFF") return ["RESERVED", "WORKING", "BLOCKED"].includes(run.status);
        return ["OPEN", "RELOAD"].includes(operation) && ["RESERVED", "SUBMITTING", "UNKNOWN", "WORKING", "BLOCKED", "APPROVAL"].includes(run.status);
      });
    }

    return Object.freeze({ start, pause, stopAll, tick, authorize, authorizeCreation, creationProgress, status: load });
  }
  return Object.freeze({ create, parseReply, managedPrompt });
});
