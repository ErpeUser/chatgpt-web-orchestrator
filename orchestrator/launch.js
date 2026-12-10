"use strict";

importScripts("config.js", "shared.js", "lifecycle.js", "preferences.js", "pipeline.js", "core.js", "store.js");

const pickerKey = "orchestrator.pickerChecks";

async function checkPicker(tab, expected, deadline) {
  if (!tab.active || tab.discarded || tab.status === "loading") return { status: "UI_CHANGED" };
  const [installed] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["picker.js"] });
  if (!installed?.documentId || Date.now() >= deadline) return { status: "UI_CHANGED" };

  const [checked] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, documentIds: [installed.documentId] },
    args: [tab.url, expected, deadline],
    func: async (conversationUrl, preferences, notAfter) => {
      const { configure } = globalThis.YOLOOrchestratorPicker;
      const guard = () => document.visibilityState === "visible" && Date.now() < notAfter;
      try {
        const observed = await configure({ conversationUrl, ...preferences, guard });
        return { ...observed, observedAt: Date.now() };
      } catch (error) {
        if (error.message !== "PREFERRED_UNAVAILABLE" || !preferences.fallback) return { status: error.message };
        try {
          const observed = await configure({ conversationUrl, ...preferences.fallback, guard });
          return { ...observed, preferredUnavailable: true, observedAt: Date.now() };
        } catch (fallbackError) {
          return { status: fallbackError.message };
        }
      }
    }
  });
  const current = await chrome.tabs.get(tab.id);
  return current.active && current.url === tab.url && !current.discarded && current.status !== "loading"
    ? checked?.result ?? { status: "UI_CHANGED" }
    : { status: "UI_CHANGED" };
}

async function boundedPicker(tab, expected) {
  // The Evolution404 tab supervisor also bounds injections into an unresponsive tab.
  const timeoutMs = 8000;
  const deadline = Date.now() + timeoutMs;
  let timer;
  try {
    return await Promise.race([
      checkPicker(tab, expected, deadline),
      new Promise(resolve => { timer = setTimeout(() => resolve({ status: "UI_CHANGED" }), timeoutMs); })
    ]);
  } catch {
    return { status: "UI_CHANGED" };
  } finally {
    clearTimeout(timer);
  }
}

async function observePicker(tab) {
  if (!Number.isInteger(tab?.id) || !tab.url?.startsWith("https://chatgpt.com/")) return;
  await globalThis.YOLOOrchestratorStore.inspect(async state => {
    const { target } = globalThis.YOLOOrchestratorCore.apply(state, { type: "pipeline/pickerTarget", conversationUrl: tab.url });
    if (!target) return;
    const { ticket, expected } = target;
    const result = await boundedPicker(tab, expected);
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
  });
}

chrome.action.onClicked.addListener(async (tab) => {
  try { await observePicker(tab); }
  catch { console.warn("Orchestrator model picker could not verify the selected chat."); }
  try { await chrome.runtime.openOptionsPage(); }
  catch { console.error("Orchestrator options could not open."); }
});

importScripts("browser-binding.js", "browser-runner.js", "browser-worker.js");
