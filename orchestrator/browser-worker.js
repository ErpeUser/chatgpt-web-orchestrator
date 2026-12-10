/* SPDX-License-Identifier: MIT */
(() => {
  "use strict";
  const runtimeKey = "orchestrator.browserRuntime";
  const alarmName = "orchestrator.resume";
  const dueAlarmName = "orchestrator.due";
  const Binding = globalThis.YOLOStudioBinding;
  const scriptFiles = ["platforms.js", "picker.js", "browser-binding.js", "browser-page.js"];
  const canonical = url => { try { const u = new URL(url); return u.origin + u.pathname.replace(/\/$/, ""); } catch { return ""; } };
  const durable = url => /^https:\/\/chatgpt\.com\/(?:g\/g-p-[A-Za-z0-9_-]+\/)?c\/[A-Za-z0-9_-]+$/.test(canonical(url));

  const operations = new Map();
  const allowed = (job, operation) => runner.authorize(job.ticket, job.url, operation, job.controlKey);
  async function open(job, url, create) {
    return create && await allowed(job, "OPEN") ? chrome.tabs.create({ url, active: false }) : null;
  }

  async function tabFor(job, create = true) {
    if (!durable(job.url) && !(job.kind === "HANDOFF" && Binding.accepts(job, job.url))) throw new Error("Ungültiger Zielchat.");
    if (Number.isInteger(job.tabId)) {
      let tab;
      try { tab = await chrome.tabs.get(job.tabId); }
      catch { /* A closed tab can be reopened without sending its prompt again. */ }
      if (tab && Binding.accepts(job, tab.url)) return tab;
      if (tab && job.kind === "HANDOFF") throw new Error("Ersatzchat wurde in einen anderen Kontext navigiert.");
    }
    if (job.kind === "HANDOFF") {
      if (job.observedUrl && durable(job.observedUrl) && Binding.accepts(job, job.observedUrl)) {
        const existing = (await chrome.tabs.query({ url: "https://chatgpt.com/*" })).find(tab => canonical(tab.url) === canonical(job.observedUrl));
        return existing || open(job, job.observedUrl, create);
      }
      if (job.phase !== "RESERVED" || !create) return null;
      return open(job, job.url, create);
    }
    const tabs = (await chrome.tabs.query({ url: "https://chatgpt.com/*" })).filter(tab => canonical(tab.url) === canonical(job.url));
    if (tabs.length) return tabs.find(tab => !tab.discarded) || tabs[0];
    return open(job, job.url, create);
  }

  async function install(job, create = true) {
    const tab = await tabFor(job, create);
    if (!tab) return { status: "DISCONNECTED" };
    if (tab.status === "loading" || tab.discarded) return { status: "LOADING", tabId: tab.id };
    const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: scriptFiles });
    if (!frame?.documentId) throw new Error("Chat-Dokument konnte nicht gebunden werden.");
    return { status: "READY", tabId: tab.id, documentId: frame.documentId };
  }

  async function invoke(job, method, args) {
    let timer;
    try {
      return await Promise.race([
        chrome.scripting.executeScript({ target: { tabId: job.tabId, documentIds: [job.documentId] },
          args: [method, args], func: (method, args) => globalThis.YOLOStudioPage[method](args)
        }).then(results => results[0]?.result),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Zeitlimit der Chat-Anbindung; Zustellung wird abgeglichen.")), 10000); })
      ]);
    } finally { clearTimeout(timer); }
  }

  const driver = {
    async prepare(job) {
      const target = await install(job);
      if (target.status !== "READY") return target;
      if (!await allowed(job, "PREPARE")) return { status: "CONTROL_REVOKED" };
      operations.set(job.ticket, { ...job, ...target, operation: "PREPARE" });
      try {
        const checked = await invoke(target, "prepare", { ...job, ...target, deadline: Date.now() + 8000 });
        return { ...checked, tabId: target.tabId, documentId: target.documentId };
      } finally { operations.delete(job.ticket); }
    },
    send: job => invoke(job, "send", job),
    async observe(job) {
      const target = await install(job, await allowed(job, "OPEN"));
      if (target.status !== "READY") return { ...target, observedAt: Date.now() };
      // Rebind after reload, discard, browser restart or a worker restart.
      job.tabId = target.tabId;
      job.documentId = target.documentId;
      return invoke(target, "observe", job);
    },
    async reload(job) {
      const target = await install(job, false);
      if (target.status !== "READY" || !await allowed(job, "RELOAD")) return;
      operations.set(job.ticket, { ...job, ...target, operation: "RELOAD" });
      try { await invoke(target, "reload", { ...job, ...target }); }
      finally { operations.delete(job.ticket); }
    }
  };
  const runner = globalThis.YOLOStudioRunner.create({
    store: globalThis.YOLOOrchestratorStore, driver,
    storage: {
      get: async () => (await chrome.storage.local.get(runtimeKey))[runtimeKey] || {},
      set: value => chrome.storage.local.set({ [runtimeKey]: value })
    }
  });

  let scheduled, dueTimer, ticking = false, pending = false;
  async function scheduleWake(nextWakeAt) {
    clearTimeout(dueTimer);
    dueTimer = null;
    if (nextWakeAt == null) { await chrome.alarms.clear(dueAlarmName); return; }
    await chrome.alarms.create(dueAlarmName, { when: nextWakeAt });
    const delay = Math.max(0, nextWakeAt - Date.now());
    // The alarm survives worker suspension; this timer only improves short waits while alive.
    if (delay <= 30000) dueTimer = setTimeout(wake, delay);
  }
  function wake() {
    pending = true;
    if (ticking || scheduled) return;
    scheduled = setTimeout(async () => {
      scheduled = null; ticking = true; pending = false;
      try { await scheduleWake((await runner.tick()).nextWakeAt); }
      catch (error) { console.error("Studio-Ausführung:", error.message); }
      finally { ticking = false; if (pending) wake(); }
    }, 200);
  }

  function fromStudio(sender) {
    return sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("index.html");
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!message?.type?.startsWith("studio/") || message.type === "studio/pickerAuthorize") return;
    const request = async () => {
      if (message.type === "studio/authorize" || message.type === "studio/changed") {
        if (sender.id !== chrome.runtime.id || !sender.tab || !Binding.parse(sender.url)) return { allowed: false };
        const runtime = await runner.status();
        const operation = message.operation ?? "SEND";
        const job = message.type === "studio/authorize" && ["PREPARE", "RELOAD"].includes(operation) ?
          operations.get(message.ticket) : runtime.jobs[message.ticket];
        if (!job) return { allowed: false, stop: true };
        if (message.type === "studio/authorize" && (typeof message.controlKey !== "string" ||
          !["SEND", "PREPARE", "RELOAD"].includes(operation) || job.operation && job.operation !== operation)) return { allowed: false };
        if (job.tabId !== sender.tab.id || (job.documentId && sender.documentId !== job.documentId) || !Binding.accepts(job, sender.url)) return { allowed: false };
        if (message.type === "studio/authorize") return { allowed: await runner.authorize(message.ticket, message.url, operation, message.controlKey) };
        wake(); return { ok: true };
      }
      if (!fromStudio(sender)) throw new Error("Dieser Aufruf kommt nicht aus dem Studio.");
      if (message.type === "studio/start") await runner.start(message.pipelineId, message.options);
      else if (message.type === "studio/pause") await runner.pause(message.pipelineId);
      else if (message.type === "studio/stopAll") await runner.stopAll();
      else if (message.type === "studio/status") return { ok: true, runtime: await runner.status() };
      else if (message.type === "studio/chats") {
        const tabs = await chrome.tabs.query({ url: "https://chatgpt.com/*" });
        return { ok: true, chats: tabs.filter(tab => durable(tab.url)).map(tab => ({ title: tab.title || "ChatGPT", url: canonical(tab.url) })) };
      } else if (message.type !== "studio/wake") throw new Error("Unbekannte Studio-Aktion.");
      wake(); return { ok: true };
    };
    request().then(respond, error => respond({ ok: false, error: error.message }));
    return true;
  });
  chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === alarmName || alarm.name === dueAlarmName) wake(); });
  chrome.tabs.onUpdated.addListener((_id, change) => { if (change.status === "complete" || change.url) wake(); });
  async function resume() {
    if (!await chrome.alarms.get(alarmName)) await chrome.alarms.create(alarmName, { periodInMinutes: 0.5 });
    wake();
  }
  chrome.runtime.onStartup.addListener(resume);
  chrome.runtime.onInstalled.addListener(resume);
  void resume();
})();
