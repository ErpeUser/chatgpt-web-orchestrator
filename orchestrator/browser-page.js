/* SPDX-License-Identifier: MIT
 * Composer editing and explicit send receipts reuse YOLOPlatforms (MIT).
 * Current visible selectors adapted from Prompt Stacker f0a860e (MIT).
 * See docs/orchestrator/source-audit.md for pinned provenance.
 */
(() => {
  "use strict";
  if (globalThis.YOLOStudioPage) return;
  const P = globalThis.YOLOPlatforms;
  const Binding = globalThis.YOLOStudioBinding;
  const base = P.ADAPTERS.chatgpt;
  const adapter = { ...base,
    composerSelectors: [...base.composerSelectors, '.ProseMirror[contenteditable="true"][aria-label*="ChatGPT" i]'],
    sendSelectors: [...base.sendSelectors, 'button[aria-label="Nachricht senden"]'],
    generationSelectors: [...base.generationSelectors, '[data-talvt-turn-state="in_progress"]', '[data-is-streaming="true"]'],
    assistantSelectors: [...base.assistantSelectors, '[data-response-body]'],
    userSelectors: [...base.userSelectors, '[data-conversation-role="user"]']
  };
  const records = new Map();
  let observer, heartbeat, observedJob, observedRoot, scheduled, lastNotification = 0;
  const shown = el => P.visible(el) && !el.closest('[hidden], [inert], [aria-hidden="true"], [data-app-shell-active-page="false"]');
  const all = (root, selector) => [...root.querySelectorAll(selector)].filter(shown);
  const text = node => String(node?.innerText || node?.textContent || "").trim();
  const marker = ticket => `[STUDIO_TICKET:${ticket}]`;
  const canonical = url => { try { const u = new URL(url); return u.origin + u.pathname.replace(/\/$/, ""); } catch { return ""; } };
  const same = url => location.origin === "https://chatgpt.com" && canonical(location.href) === canonical(url);
  const matches = job => (Binding ? Binding.accepts(job, location.href) : same(job.url)) &&
    (!job.binding?.documentUrl || job.binding.url || Binding.matches(job.binding, identity(job)));
  const page = () => all(document, '[data-app-shell-active-page="true"]').at(-1) || all(document, "main").at(-1);
  const composer = () => { const root = page(); return root && P.findComposer(adapter, root); };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function status() {
    const root = page();
    if (!navigator.onLine) return "DISCONNECTED";
    if (all(document, 'a[href*="auth/login"], button[data-testid="login-button"]').length && !root?.querySelector('[data-message-author-role]')) return "LOGIN";
    if (!root || !composer()) return "LOADING";
    const notices = all(root, '[role="alert"], [data-testid*="error" i], [data-testid*="limit" i]').map(text).join(" ");
    if (/maximum length|conversation.*too long|maximum.*conversation|Unterhaltung.*zu lang|maximale.*Länge/i.test(notices)) return "CONTEXT";
    if (/rate limit|usage limit|message limit|reached.*limit|Limit.*erreicht|Nachrichtenlimit/i.test(notices)) return "LIMIT";
    if (all(document, 'dialog[open], [role="dialog"]').some(el => el.getAttribute("data-state") !== "closed")) return "UNSUPPORTED";
    if (P.composerText(composer()).trim()) return "DRAFT";
    if (P.isGenerating(adapter, root)) {
      const thinking = all(root, '[data-testid="thinking-status"], [data-testid="reasoning-status"], [data-thinking="true"]');
      return thinking.length ? "THINKING" : "GENERATING";
    }
    if (P.findErrorState(adapter, root)) return "INTERRUPTED";
    return "IDLE";
  }

  const operationId = job => job.creationId ?? job.observationTicket ?? job.ticket;
  const unique = nodes => nodes.length === 1 ? nodes[0] : null;
  const labels = node => [node?.getAttribute("aria-label"), node?.getAttribute("title"), text(node)].filter(Boolean);
  const enabled = node => shown(node) && !node.disabled && node.getAttribute("aria-disabled") !== "true" && !node.matches('[disabled], [data-disabled="true"]');
  function identity(job) {
    return { tabId: job.tabId, documentId: job.documentId, visitId: page()?.getAttribute?.("data-rail-home-visit") ?? undefined,
      url: canonical(location.href), conversationUrl: canonical(location.href) };
  }
  async function creationProgress(job, progress) {
    const result = await chrome.runtime.sendMessage({ type: "studio/creationProgress", creationId: job.creationId,
      controlKey: job.controlKey, url: job.url, progress });
    if (result?.allowed !== true) throw new Error("CONTROL_REVOKED");
    Object.assign(job, progress);
  }
  async function prepareNewTarget(job) {
    const root = page(), originUrl = canonical(location.href), originVisit = identity(job).visitId;
    let targetUrl = originUrl, submittedDialog;
    const empty = () => !users(page() || document).length && !P.composerText(composer()).trim();
    const currentTarget = () => matches(job) && page() === root && identity(job).visitId === originVisit &&
      (canonical(location.href) === targetUrl || submittedDialog && (!submittedDialog.isConnected || !shown(submittedDialog)) &&
        !all(document, 'dialog[open], [role="dialog"]').length && Boolean(actualProject()));
    const guard = async () => Date.now() < job.deadline && currentTarget() && empty() &&
      await authorized(job, "PREPARE") && Date.now() < job.deadline && currentTarget() && empty();
    const wait = async read => {
      const end = Math.min(job.deadline, Date.now() + 1300);
      do { if (!await guard()) throw new Error("CONTROL_REVOKED"); const found = read(); if (found) return found; await sleep(45); } while (Date.now() < end);
      return null;
    };
    if (!empty()) throw new Error("MANUAL_INPUT");
    const named = job.target?.projectName;
    const actualProject = () => {
      const parsed = Binding.parse(location.href);
      if (!parsed?.project || parsed.chat) return null;
      const name = unique(all(page() || document, 'h1, [role="heading"]').filter(el => text(el) === named));
      if (named && !name) return null;
      return { projectUrl: parsed.canonical.replace(/\/project$/, "") + "/project", ...(name && { projectName: text(name) }) };
    };
    if (named && !originVisit) throw new Error("PROJECT_IDENTITY_UNAVAILABLE");
    if (named && job.projectSubmitted && !job.projectUrl) throw new Error("CREATION_PENDING");
    if (named && actualProject() && !job.projectSubmitted) throw new Error("PROJECT_IDENTITY_UNVERIFIED");
    if (named && !actualProject()) {
      if (job.projectSubmitted) throw new Error("CREATION_PENDING");
      const create = unique(all(document, 'button, [role="button"]').filter(node => labels(node).some(label => /^(new project|neues projekt|neuen projektbereich erstellen)$/i.test(label))));
      if (!create || !enabled(create)) throw new Error("PROJECT_CREATE_UNAVAILABLE");
      if (!await guard() || root !== page() || !enabled(create) || all(document, 'dialog[open], [role="dialog"]').length) throw new Error("UI_CHANGED");
      create.click();
      const dialog = await wait(() => unique(all(document, 'dialog[open], [role="dialog"]')));
      if (!dialog || !labels(dialog).some(label => /new project|neues projekt|projekt erstellen/i.test(label))) throw new Error("PROJECT_CREATE_UNAVAILABLE");
      const nameField = () => unique(all(dialog, 'input[type="text"], input:not([type])'));
      const createButton = () => unique(all(dialog, 'button, [role="button"]').filter(node => labels(node).some(label => /^(create project|projekt erstellen|erstellen)$/i.test(label))));
      const input = nameField(), submit = createButton();
      const writable = () => input && enabled(input) && !input.readOnly && input.getAttribute("readonly") == null;
      const owned = () => unique(all(document, 'dialog[open], [role="dialog"]')) === dialog && nameField() === input && createButton() === submit && writable();
      if (!input || !submit || !writable()) throw new Error("PROJECT_CREATE_UNAVAILABLE");
      if (input.value && input.value !== named) throw new Error("USER_DRAFT");
      if (!await guard() || !owned() || input.value && input.value !== named) throw new Error("UI_CHANGED");
      if (!input.value) P.setComposerValue(input, named);
      if (!await wait(() => {
        if (!owned() || input.value !== named) throw new Error("UI_CHANGED");
        return enabled(submit);
      })) throw new Error("PROJECT_CREATE_UNAVAILABLE");
      if (!await guard() || !owned() || input.value !== named || !enabled(submit)) throw new Error("UI_CHANGED");
      await creationProgress(job, { projectSubmitted: true });
      if (!await guard() || !owned() || input.value !== named || !enabled(submit)) throw new Error("UI_CHANGED");
      submittedDialog = dialog;
      submit.click();
      if (!await wait(() => {
        const project = actualProject();
        if (!project || dialog.isConnected && shown(dialog)) return null;
        targetUrl = canonical(location.href);
        submittedDialog = null;
        return project;
      })) throw new Error("PROJECT_IDENTITY_UNAVAILABLE");
    }
    const project = actualProject();
    if (named && !project) throw new Error("PROJECT_IDENTITY_UNAVAILABLE");
    if (job.projectUrl && Binding.parse(job.projectUrl)?.project !== Binding.parse(location.href)?.project) throw new Error("PROJECT_MISMATCH");
    if (project && job.creationId) {
      if (!await guard()) throw new Error("UI_CHANGED");
      await creationProgress(job, { projectUrl: project.projectUrl });
      if (!await guard()) throw new Error("UI_CHANGED");
    }
    if (!composer() && project) {
      if (job.chatOpened) throw new Error("CREATION_PENDING");
      const link = unique(all(page() || document, 'a[href], button, [role="button"]').filter(node => labels(node).some(label => /^(new chat|neuer chat|neue unterhaltung)$/i.test(label)) &&
        (!node.href || Binding.parse(node.href)?.project === Binding.parse(project.projectUrl)?.project && !Binding.durable(node.href))));
      if (!link || !enabled(link)) throw new Error("PROJECT_CHAT_UNAVAILABLE");
      await creationProgress(job, { chatOpened: true });
      if (!await guard() || !enabled(link)) throw new Error("UI_CHANGED");
      link.click();
      return { status: "TRANSITION", ...project };
    }
    return { ...project, unchanged: currentTarget };
  }

  async function prepare(job) {
    const { expected, deadline } = job;
    if (!matches(job)) return { status: "UI_CHANGED" };
    if (job.kind === "OBSERVE") return { status: page() ? "READY" : "LOADING", ...identity(job), observedAt: Date.now() };
    let targetInfo = {}, creationTarget;
    if (job.kind === "CREATE") {
      try {
        const { unchanged, ...info } = await prepareNewTarget(job);
        targetInfo = info; creationTarget = unchanged;
        if (creationTarget && !creationTarget()) throw new Error("UI_CHANGED");
      }
      catch (error) { return { status: error.message, reasonCode: error.message }; }
      if (targetInfo.status) return targetInfo;
      if (job.modeSubmitted && (job.modeSubmitted !== expected.chatType ||
        globalThis.YOLOOrchestratorPicker.read({ conversationUrl: location.href }).chatType !== job.modeSubmitted)) {
        return { status: "CHAT_MODE_PENDING", reasonCode: "CHAT_MODE_PENDING" };
      }
    }
    if (job.kind === "HANDOFF" && users(page() || document).length) return { status: "UI_CHANGED" };
    const current = status();
    if (current === "LOADING" && job.kind === "HANDOFF" && page() && !records.get(job.ticket)?.opened) {
      const link = all(page(), "a[href]").find(node => {
        const target = Binding?.parse(node.href);
        return target && !target.chat && Binding.accepts(job, node.href) && /^(new chat|neuer chat|neue unterhaltung)(?:\s|$)/i.test(text(node));
      });
      if (link && await authorized(job, "PREPARE") && matches(job) && Date.now() < deadline && shown(link) &&
        status() === "LOADING" && !users(page() || document).length) {
        records.set(job.ticket, { opened: true }); link.click();
      }
    }
    if (current !== "IDLE") return { status: current === "DRAFT" ? "USER_DRAFT" : current };
    const preparedUrl = canonical(location.href), preparedPage = page(), preparedField = composer(), preparedVisit = identity(job).visitId;
    const turns = users(page() || document), last = turns.at(-1), lastText = text(last);
    let manualInput = false;
    const sameTarget = () => matches(job) && canonical(location.href) === preparedUrl;
    const sameDocument = () => page() === preparedPage && composer() === preparedField && identity(job).visitId === preparedVisit;
    const unchanged = () => {
      const current = users(page() || document);
      if (sameTarget() && (current.length > turns.length || current.length === turns.length && text(current.at(-1)) !== lastText)) manualInput = true;
      return !manualInput && sameDocument() && current.length === turns.length && current.at(-1) === last && text(last) === lastText;
    };
    const rejected = reason => { unchanged(); return { status: manualInput ? "MANUAL_INPUT" : reason }; };
    const targetReady = () => (!creationTarget || creationTarget()) && sameTarget() && Date.now() < deadline && unchanged();
    const guard = async () => targetReady() && await authorized(job, "PREPARE") && targetReady();
    const verified = async observed => {
      if (observed.status === "TRANSITION" && job.kind === "CREATE") return { status: "TRANSITION", ...targetInfo };
      if (!await guard() || job.kind === "HANDOFF" && users(page() || document).length) return rejected("UI_CHANGED");
      if (observed.status === "READY") {
        records.set(operationId(job), { ...records.get(operationId(job)), preparedUrl, unchanged });
      }
      return { ...observed, ...identity(job), ...targetInfo, observedAt: Date.now(),
        ...(job.kind === "CREATE" && { empty: !users(page() || document).length && !Binding.durable(location.href) }) };
    };
    const beforeModeChange = job.kind === "CREATE" ? () => creationProgress(job, { modeSubmitted: expected.chatType }) : undefined;
    try {
      const observed = await globalThis.YOLOOrchestratorPicker.configure({ conversationUrl: location.href, ...expected, allowNew: job.kind === "CREATE", beforeModeChange, guard });
      return verified(observed);
    } catch (error) {
      const failure = rejected(error.message);
      if (failure.status === "MANUAL_INPUT" || error.message !== "PREFERRED_UNAVAILABLE" || !expected?.fallback) return failure;
      try {
        const observed = await globalThis.YOLOOrchestratorPicker.configure({ conversationUrl: location.href, ...expected, ...expected.fallback, allowNew: job.kind === "CREATE", beforeModeChange, guard });
        return verified({ ...observed, preferredUnavailable: true });
      } catch (fallback) { return rejected(fallback.message); }
    }
  }

  function turnNodes(root, role) {
    const nodes = all(root, adapter[role === "user" ? "userSelectors" : "assistantSelectors"].join(",")).map(node =>
      node.matches?.('h4[data-conversation-role="user"]') ? node.closest('article, [data-testid^="conversation-turn"]') || node : node);
    return [...new Set(nodes)].filter(node => !nodes.some(other => other !== node && other.contains(node)));
  }

  const users = root => turnNodes(root, "user");
  function turnSnapshot(root, role) {
    return turnNodes(root, role).map(node => {
      const turn = node.closest('article, [data-testid^="conversation-turn"]') || node;
      const testId = turn.getAttribute("data-testid");
      const index = turn.getAttribute("data-turn-index") ?? testId?.match(/^conversation-turn-(\d+)$/)?.[1];
      const id = node.getAttribute("data-message-id") || turn.getAttribute("data-message-id") || turn.getAttribute("data-turn-id") || testId;
      return { node, id, sequence: /^\d+$/.test(index) ? Number(index) + 1 : undefined, text: text(node),
        complete: turn.getAttribute("data-talvt-turn-state") === "complete" || Boolean(all(turn,
          '[data-testid="copy-turn-action-button"], button[aria-label="Copy response"], button[aria-label="Antwort kopieren"]').length) };
    });
  }

  function receipt(job) {
    const root = page();
    const matches = root && users(root).filter(node => text(node).includes(marker(job.ticket)));
    const unique = matches?.filter(node => !matches.some(other => other !== node && other.contains(node))) ?? [];
    return unique.length === 1 ? unique[0] : null;
  }

  async function authorized(job, operation = "SEND") {
    try { return (await chrome.runtime.sendMessage({ type: "studio/authorize", ticket: job.ticket, creationId: job.creationId, url: job.url,
      operation, controlKey: job.controlKey }))?.allowed === true; }
    catch { return false; }
  }

  async function send(job) {
    const existing = records.get(operationId(job));
    if (existing?.attempted) return { outcome: receipt(job) ? "SENT" : "UNKNOWN", proof: "Bereits begonnene Zustellung wird nicht wiederholt." };
    let attempted = false, wrote = false;
    const targetReady = () => matches(job) && (!existing?.unchanged || existing.unchanged()) && (job.kind !== "HANDOFF" ||
      existing?.preparedUrl === canonical(location.href) && users(page() || document).length === 0);
    const interrupted = proof => ({ outcome: matches(job) && receipt(job) ? "SENT" : "UNKNOWN", proof });
    try {
      if (!targetReady() || status() !== "IDLE" || !await authorized(job)) return { outcome: "NOT_SENT", proof: "Vor dem Eingriff blockiert." };
      if (matches(job) && receipt(job)) return { outcome: "SENT", proof: "Exakte Ticket-Nachricht bereits sichtbar." };
      const observed = globalThis.YOLOOrchestratorPicker.read({ conversationUrl: location.href });
      if (observed.status !== "READY" || observed.model !== job.selected.model || observed.effort !== job.selected.effort ||
        job.selected.chatType && observed.chatType !== job.selected.chatType || job.selected.temporaryPersonalization && observed.temporaryPersonalization !== job.selected.temporaryPersonalization) {
        return { outcome: "NOT_SENT", proof: "Modell oder Thinking wurde nach der Prüfung verändert." };
      }
      const field = composer();
      if (!targetReady() || status() !== "IDLE" || !field || P.composerText(field).trim()) return { outcome: "NOT_SENT", proof: "Vorhandener Entwurf bleibt erhalten." };
      // Reuse YOLO's editor support; never use its blind Enter fallback.
      wrote = true;
      P.setComposerValue(field, job.text);
      await sleep(120);
      const normalize = value => String(value).replace(/\s+/g, " ").trim();
      if (!targetReady() || field !== composer() || normalize(P.composerText(field)) !== normalize(job.text) || !await authorized(job)) {
        return interrupted("Nach der Texteingabe unterbrochen; mögliche manuelle Zustellung wird abgeglichen.");
      }
      if (!targetReady() || field !== composer() || normalize(P.composerText(field)) !== normalize(job.text) ||
          P.isGenerating(adapter, page()) || all(document, 'dialog[open], [role="dialog"]').length) {
        return interrupted("Chat oder Entwurf während der Freigabe verändert; Zustellung wird abgeglichen.");
      }
      const selected = globalThis.YOLOOrchestratorPicker.read({ conversationUrl: location.href });
      const button = P.findSendButton(adapter, field, page());
      if (selected.model !== job.selected.model || selected.effort !== job.selected.effort ||
          job.selected.chatType && selected.chatType !== job.selected.chatType || job.selected.temporaryPersonalization && selected.temporaryPersonalization !== job.selected.temporaryPersonalization || !button || !shown(button)) {
        return interrupted("Senden oder Einstellungen nicht mehr verifiziert; Entwurf erhalten.");
      }
      attempted = true;
      records.set(job.ticket, { attempted: true, lastChange: Date.now() });
      button.click();
      const deadline = Date.now() + 7000;
      while (Date.now() < deadline && matches(job)) {
        if (receipt(job)) { watch(job); return { outcome: "SENT", proof: `Ticket-Nachricht im Zielchat: ${canonical(location.href)}`, ...identity(job) }; }
        await sleep(120);
      }
      return { outcome: "UNKNOWN", proof: "Nach dem Klick fehlt die eindeutige sichtbare Zustellquittung." };
    } catch (error) { return { outcome: attempted || wrote ? "UNKNOWN" : "NOT_SENT", proof: String(error.message).slice(0, 512) }; }
  }

  async function reload(job) {
    const ready = () => matches(job) && ["IDLE", "INTERRUPTED"].includes(status()) && document.readyState === "complete";
    if (!ready() || !await authorized(job, "RELOAD") || !ready()) return false;
    location.reload();
    return true;
  }

  function observe(job) {
    const observedAt = Date.now();
    if (!matches(job)) return { status: "UNSUPPORTED", observedAt, delivered: false };
    const current = status();
    if (job.kind === "OBSERVE") {
      const base = { status: current, observedAt, ...identity(job), proof: canonical(location.href) };
      if (["LOGIN", "LIMIT", "DISCONNECTED", "LOADING", "UNSUPPORTED", "THINKING", "GENERATING"].includes(current)) return base;
      const answer = turnSnapshot(page(), "assistant").at(-1);
      if (!answer || users(page()).some(user => answer.node.compareDocumentPosition(user) & Node.DOCUMENT_POSITION_FOLLOWING)) return { ...base, status: "IDLE" };
      if (!answer.complete) return { ...base, status: "IDLE" };
      if (!answer.id || !Number.isSafeInteger(answer.sequence) || answer.sequence < 1) return { ...base, status: "UNSUPPORTED", reasonCode: "TURN_IDENTITY_UNAVAILABLE" };
      return { ...base, status: "ANSWERED", text: answer.text, replyId: answer.id, replySequence: answer.sequence,
        turnRef: { id: answer.id, sequence: answer.sequence, role: "assistant" } };
    }
    const user = receipt(job);
    const baseObservation = { status: current, observedAt, delivered: Boolean(user), proof: canonical(location.href), ...identity(job) };
    if (!user || ["LOGIN", "LIMIT", "CONTEXT", "DISCONNECTED", "DRAFT", "LOADING", "UNSUPPORTED"].includes(current)) return baseObservation;
    const root = page();
    if (users(root).some(node => node !== user && (user.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING))) {
      return { ...baseObservation, status: "INTERRUPTED", reasonCode: "MANUAL_INPUT" };
    }
    const candidates = turnSnapshot(root, "assistant").filter(turn => !user.contains(turn.node) && (user.compareDocumentPosition(turn.node) & Node.DOCUMENT_POSITION_FOLLOWING));
    const answer = candidates.at(-1);
    const answerText = answer?.text || "";
    const entry = records.get(job.ticket) ?? { attempted: true, lastChange: observedAt };
    if (entry.text !== answerText) { entry.text = answerText; entry.lastChange = observedAt; }
    records.set(job.ticket, entry);
    if (current === "INTERRUPTED") return { ...baseObservation, quietSince: entry.lastChange,
      hydrated: document.readyState === "complete", composerEmpty: true, generating: false };
    if (["THINKING", "GENERATING"].includes(current)) return baseObservation;
    const complete = answer?.complete || answerText.includes("[/STUDIO_RESULT]") || job.kind === "HANDOFF" && answerText.trim() === "BINDUNG_BEREIT";
    if (complete && answerText && observedAt - entry.lastChange >= 1600) {
      return { ...baseObservation, status: "ANSWERED", text: answerText, ...(answer?.id && { turnRef: { id: answer.id, sequence: answer.sequence, role: "assistant" } }) };
    }
    if (observedAt - entry.lastChange >= 60000 && current === "IDLE") {
      return { ...baseObservation, status: "HUNG", quietSince: entry.lastChange,
        hydrated: document.readyState === "complete", composerEmpty: true, generating: false };
    }
    return baseObservation;
  }

  function notify() {
    clearTimeout(scheduled);
    scheduled = setTimeout(() => {
      if (!observedJob) return;
      lastNotification = Date.now();
      const ticket = observedJob.ticket ?? observedJob.observationTicket;
      chrome.runtime.sendMessage({ type: "studio/changed", ticket, observationTicket: observedJob.observationTicket }).then(result => {
        if (result?.stop && (observedJob?.ticket ?? observedJob?.observationTicket) === ticket) {
          observer?.disconnect(); clearInterval(heartbeat); clearTimeout(scheduled);
          observedJob = null; records.clear();
        }
      }).catch(() => {});
    }, Math.max(100, 800 - (Date.now() - lastNotification)));
  }

  function watch(job) {
    const root = page();
    if (operationId(observedJob ?? {}) === operationId(job) && observer && root === observedRoot) return;
    observer?.disconnect(); clearInterval(heartbeat); clearTimeout(scheduled);
    observer = null; observedRoot = null;
    if (!root) { observedJob = null; return; }
    observedJob = { ticket: job.ticket, observationTicket: job.observationTicket, url: job.url };
    for (const ticket of records.keys()) if (ticket !== operationId(job)) records.delete(ticket);
    observedRoot = root;
    observer = new MutationObserver(notify);
    observer.observe(root, { subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ["data-talvt-turn-state", "data-is-streaming", "disabled", "aria-busy"] });
    heartbeat = setInterval(notify, 10000);
    notify();
  }

  globalThis.YOLOStudioPage = Object.freeze({ prepare, send, reload, observe: job => { if (operationId(job)) watch(job); return observe(job); } });
})();
