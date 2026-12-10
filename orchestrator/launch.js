"use strict";

importScripts("config.js", "shared.js", "lifecycle.js", "preferences.js", "browser-binding.js", "pipeline.js", "core.js", "store.js");

const pickerKey = "orchestrator.pickerChecks";
const pickerOperations = new Map();
let pickerSequence = 0;
const pickerTarget = url => globalThis.YOLOOrchestratorStore.inspect(state =>
  globalThis.YOLOOrchestratorCore.apply(state, { type: "pipeline/pickerTarget", conversationUrl: url }).target);

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "studio/pickerAuthorize") return;
  const operation = pickerOperations.get(message.ticket);
  const matches = () => operation && pickerOperations.get(message.ticket) === operation && Date.now() < operation.deadline &&
    sender.id === chrome.runtime.id && sender.tab?.id === operation.tabId && sender.documentId === operation.documentId &&
    sender.url === operation.url && message.url === operation.url && message.requestId === operation.requestId &&
    message.controlKey === operation.controlKey;
  const authorize = async () => {
    if (!matches()) return false;
    const current = await pickerTarget(operation.url);
    return matches() && current?.ticket === message.ticket && current.controlKey === operation.controlKey;
  };
  authorize().then(allowed => respond({ allowed }), () => respond({ allowed: false }));
  return true;
});

async function checkPicker(tab, operation) {
  const { expected, deadline } = operation;
  if (!tab.active || tab.discarded || tab.status === "loading") return { status: "UI_CHANGED" };
  const [installed] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["picker.js"] });
  if (!installed?.documentId || Date.now() >= deadline) return { status: "UI_CHANGED" };

  Object.assign(operation, { tabId: tab.id, documentId: installed.documentId });
  pickerOperations.set(operation.ticket, operation);
  const [checked] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, documentIds: [installed.documentId] },
    args: [tab.url, expected, deadline, operation.ticket, operation.controlKey, operation.requestId],
    func: async (conversationUrl, preferences, notAfter, ticket, controlKey, requestId) => {
      const { configure } = globalThis.YOLOOrchestratorPicker;
      const local = () => document.visibilityState === "visible" && Date.now() < notAfter;
      const guard = async () => {
        if (!local()) return false;
        try {
          const response = await chrome.runtime.sendMessage({ type: "studio/pickerAuthorize", ticket,
            url: conversationUrl, controlKey, requestId });
          return response?.allowed === true && local();
        } catch { return false; }
      };
      try {
        const observed = await configure({ conversationUrl, ...preferences, guard });
        return { ...observed, observedAt: Date.now() };
      } catch (error) {
        if (error.message !== "PREFERRED_UNAVAILABLE" || !preferences.fallback) return { status: error.message };
        try {
          const observed = await configure({ conversationUrl, ...preferences, ...preferences.fallback, guard });
          return { ...observed, preferredUnavailable: true, observedAt: Date.now() };
        } catch (fallbackError) {
          return { status: fallbackError.message };
        }
      }
    }
  });
  const current = await chrome.tabs.get(tab.id);
  const authority = await pickerTarget(tab.url);
  return authority?.ticket === operation.ticket && authority.controlKey === operation.controlKey &&
    current.active && current.url === tab.url && !current.discarded && current.status !== "loading"
    ? checked?.result ?? { status: "UI_CHANGED" }
    : { status: "UI_CHANGED" };
}

async function boundedPicker(tab, target) {
  // The Evolution404 tab supervisor also bounds injections into an unresponsive tab.
  const timeoutMs = 8000;
  const deadline = Date.now() + timeoutMs;
  const operation = { ...target, url: tab.url, deadline, requestId: String(++pickerSequence) };
  let timer;
  try {
    return await Promise.race([
      checkPicker(tab, operation),
      new Promise(resolve => { timer = setTimeout(() => resolve({ status: "UI_CHANGED" }), timeoutMs); })
    ]);
  } catch {
    return { status: "UI_CHANGED" };
  } finally {
    clearTimeout(timer);
    if (pickerOperations.get(target.ticket) === operation) pickerOperations.delete(target.ticket);
  }
}

async function observePicker(tab) {
  if (!Number.isInteger(tab?.id) || !tab.url?.startsWith("https://chatgpt.com/")) return;
  // Hold the Store lock only while reading authority, never across native page I/O.
  const target = await pickerTarget(tab.url);
  if (!target) return;
  const { ticket, expected } = target;
  const result = await boundedPicker(tab, target);
  const verified = globalThis.YOLOOrchestratorPreferences.verify(expected, result);
  const status = verified.ok ? "READY" : verified.reason;
  const observedAt = result.observedAt ?? Date.now();
  const saved = await chrome.storage.session.get(pickerKey);
  const recent = Object.entries(saved[pickerKey] ?? {}).filter(([, value]) => observedAt - value.observedAt <= 15000);
  await chrome.storage.session.set({
    [pickerKey]: { ...Object.fromEntries(recent), [ticket]: {
      status, ...verified.selected, preferredUnavailable: verified.fallback,
      observedAt, bindingKey: ticket, conversationUrl: tab.url
    } }
  });
}

chrome.action.onClicked.addListener(async (tab) => {
  try { await observePicker(tab); }
  catch { console.warn("Orchestrator model picker could not verify the selected chat."); }
  try { await chrome.runtime.openOptionsPage(); }
  catch { console.error("Orchestrator options could not open."); }
});

importScripts("browser-runner.js", "browser-worker.js");
