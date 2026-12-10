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
  const matches = job => Binding ? Binding.accepts(job, location.href) : same(job.url);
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

  async function prepare(job) {
    const { expected, deadline } = job;
    if (!matches(job)) return { status: "UI_CHANGED" };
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
    const preparedUrl = canonical(location.href);
    const turns = users(page() || document), last = turns.at(-1), lastText = text(last);
    let manualInput = false;
    const sameTarget = () => matches(job) && canonical(location.href) === preparedUrl;
    const unchanged = () => {
      const current = users(page() || document);
      if (sameTarget() && (current.length > turns.length || current.length === turns.length && text(current.at(-1)) !== lastText)) manualInput = true;
      return !manualInput && current.length === turns.length && current.at(-1) === last && text(last) === lastText;
    };
    const rejected = reason => { unchanged(); return { status: manualInput ? "MANUAL_INPUT" : reason }; };
    const targetReady = () => sameTarget() && Date.now() < deadline && unchanged();
    const guard = async () => targetReady() && await authorized(job, "PREPARE") && targetReady();
    const verified = async observed => {
      if (!await guard() || job.kind === "HANDOFF" && users(page() || document).length) return rejected("UI_CHANGED");
      if (observed.status === "READY") {
        records.set(job.ticket, { ...records.get(job.ticket), preparedUrl, unchanged });
      }
      return { ...observed, observedAt: Date.now() };
    };
    try {
      const observed = await globalThis.YOLOOrchestratorPicker.configure({ conversationUrl: location.href, ...expected, guard });
      return verified(observed);
    } catch (error) {
      const failure = rejected(error.message);
      if (failure.status === "MANUAL_INPUT" || error.message !== "PREFERRED_UNAVAILABLE" || !expected?.fallback) return failure;
      try {
        const observed = await globalThis.YOLOOrchestratorPicker.configure({ conversationUrl: location.href, ...expected.fallback, guard });
        return verified({ ...observed, preferredUnavailable: true });
      } catch (fallback) { return rejected(fallback.message); }
    }
  }

  function users(root) {
    const nodes = all(root, adapter.userSelectors.join(",")).map(node =>
      node.matches?.('h4[data-conversation-role="user"]') ? node.closest('article, [data-testid^="conversation-turn"]') || node : node);
    return [...new Set(nodes)].filter(node => !nodes.some(other => other !== node && other.contains(node)));
  }

  function receipt(job) {
    const root = page();
    const matches = root && users(root).filter(node => text(node).includes(marker(job.ticket)));
    const unique = matches?.filter(node => !matches.some(other => other !== node && other.contains(node))) ?? [];
    return unique.length === 1 ? unique[0] : null;
  }

  async function authorized(job, operation = "SEND") {
    try { return (await chrome.runtime.sendMessage({ type: "studio/authorize", ticket: job.ticket, url: job.url,
      operation, controlKey: job.controlKey }))?.allowed === true; }
    catch { return false; }
  }

  async function send(job) {
    const existing = records.get(job.ticket);
    if (existing?.attempted) return { outcome: receipt(job) ? "SENT" : "UNKNOWN", proof: "Bereits begonnene Zustellung wird nicht wiederholt." };
    let attempted = false, wrote = false;
    const targetReady = () => matches(job) && (!existing?.unchanged || existing.unchanged()) && (job.kind !== "HANDOFF" ||
      existing?.preparedUrl === canonical(location.href) && users(page() || document).length === 0);
    const interrupted = proof => ({ outcome: matches(job) && receipt(job) ? "SENT" : "UNKNOWN", proof });
    try {
      if (!targetReady() || status() !== "IDLE" || !await authorized(job)) return { outcome: "NOT_SENT", proof: "Vor dem Eingriff blockiert." };
      if (matches(job) && receipt(job)) return { outcome: "SENT", proof: "Exakte Ticket-Nachricht bereits sichtbar." };
      const observed = globalThis.YOLOOrchestratorPicker.read({ conversationUrl: location.href });
      if (observed.status !== "READY" || observed.model !== job.selected.model || observed.effort !== job.selected.effort) {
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
      if (selected.model !== job.selected.model || selected.effort !== job.selected.effort || !button || !shown(button)) {
        return interrupted("Senden oder Einstellungen nicht mehr verifiziert; Entwurf erhalten.");
      }
      attempted = true;
      records.set(job.ticket, { attempted: true, lastChange: Date.now() });
      button.click();
      const deadline = Date.now() + 7000;
      while (Date.now() < deadline && matches(job)) {
        if (receipt(job)) { watch(job); return { outcome: "SENT", proof: `Ticket-Nachricht im Zielchat: ${canonical(location.href)}`, url: canonical(location.href) }; }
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
    const user = receipt(job);
    const baseObservation = { status: current, observedAt, delivered: Boolean(user), proof: canonical(location.href), url: canonical(location.href) };
    if (!user || ["LOGIN", "LIMIT", "CONTEXT", "DISCONNECTED", "DRAFT", "LOADING", "UNSUPPORTED"].includes(current)) return baseObservation;
    const root = page();
    if (users(root).some(node => node !== user && (user.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING))) {
      return { ...baseObservation, status: "INTERRUPTED", reasonCode: "MANUAL_INPUT" };
    }
    const candidates = all(root, adapter.assistantSelectors.join(",")).filter(node => !user.contains(node) && (user.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
    const answer = candidates.at(-1);
    const answerText = text(answer);
    const entry = records.get(job.ticket) ?? { attempted: true, lastChange: observedAt };
    if (entry.text !== answerText) { entry.text = answerText; entry.lastChange = observedAt; }
    records.set(job.ticket, entry);
    if (current === "INTERRUPTED") return { ...baseObservation, quietSince: entry.lastChange,
      hydrated: document.readyState === "complete", composerEmpty: true, generating: false };
    if (["THINKING", "GENERATING"].includes(current)) return baseObservation;
    const turn = answer?.closest('article, [data-testid^="conversation-turn"]') || answer;
    const complete = turn && (turn.getAttribute("data-talvt-turn-state") === "complete" ||
      all(turn, '[data-testid="copy-turn-action-button"], button[aria-label="Copy response"], button[aria-label="Antwort kopieren"]').length ||
      answerText.includes("[/STUDIO_RESULT]") || job.kind === "HANDOFF" && answerText.trim() === "BINDUNG_BEREIT");
    if (complete && answerText && observedAt - entry.lastChange >= 1600) {
      return { ...baseObservation, status: "ANSWERED", text: answerText };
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
      const ticket = observedJob.ticket;
      chrome.runtime.sendMessage({ type: "studio/changed", ticket }).then(result => {
        if (result?.stop && observedJob?.ticket === ticket) {
          observer?.disconnect(); clearInterval(heartbeat); clearTimeout(scheduled);
          observedJob = null; records.clear();
        }
      }).catch(() => {});
    }, Math.max(100, 800 - (Date.now() - lastNotification)));
  }

  function watch(job) {
    const root = page();
    if (observedJob?.ticket === job.ticket && observer && root === observedRoot) return;
    observer?.disconnect(); clearInterval(heartbeat); clearTimeout(scheduled);
    observer = null; observedRoot = null;
    if (!root) { observedJob = null; return; }
    observedJob = { ticket: job.ticket, url: job.url };
    for (const ticket of records.keys()) if (ticket !== job.ticket) records.delete(ticket);
    observedRoot = root;
    observer = new MutationObserver(notify);
    observer.observe(root, { subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ["data-talvt-turn-state", "data-is-streaming", "disabled", "aria-busy"] });
    heartbeat = setInterval(notify, 10000);
    notify();
  }

  globalThis.YOLOStudioPage = Object.freeze({ prepare, send, reload, observe: job => { watch(job); return observe(job); } });
})();
