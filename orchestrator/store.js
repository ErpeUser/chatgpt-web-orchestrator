(() => {
  "use strict";

  const key = "orchestrator.v1";
  const readOnly = new Set(["read", "pipeline/validate", "pipeline/preview", "pipeline/view", "pipeline/export", "pipeline/pickerTarget"]);
  const { storageGet, storageSet } = globalThis.YOLOShared;
  const { apply } = globalThis.YOLOOrchestratorCore;

  function locked(operation) {
    if (!navigator.locks) throw new Error("Der Browser unterstützt keine tabübergreifende Sperre.");
    return navigator.locks.request(key, async () => {
      const saved = await storageGet(key);
      return operation(saved[key]);
    });
  }

  globalThis.YOLOOrchestratorStore = Object.freeze({
    run(action) {
      return locked(async saved => {
        const result = apply(saved, action);
        if (!readOnly.has(action.type) && JSON.stringify(result.state) !== JSON.stringify(saved)) {
          await storageSet({ [key]: result.state });
        }
        return result;
      });
    },
    inspect(callback) {
      return locked(saved => callback(apply(saved, { type: "read" }).state));
    },
    onChange(callback) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && Object.hasOwn(changes, key)) callback();
      });
    }
  });
})();
