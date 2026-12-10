((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YOLOOrchestratorPreferences = factory();
})(globalThis, () => {
  "use strict";

  const keys = ["model", "effort"];
  const blockers = new Set(["PLATFORM_LIMIT", "AUTH_REQUIRED", "OFFLINE", "BUSY", "USER_DRAFT", "UI_CHANGED",
    "PREFERRED_UNAVAILABLE", "MODEL_MISMATCH", "EFFORT_MISMATCH"]);
  const maxCheckAge = 15000;

  function option(value, field) {
    if (typeof value !== "string") return null;
    const clean = value.normalize("NFKC").trim();
    if (!clean || clean.length > 128 || /[\u0000-\u001f\u007f]/.test(clean)) return null;
    return field === "effort" && clean === "extra-high" ? "max" : clean;
  }

  function settings(value, strict = false) {
    return Object.fromEntries(keys.flatMap(key => {
      const current = option(value?.[key], key);
      if (strict && value?.[key] != null && !current) throw new Error(`Ungültige Modellvorgabe (${key}).`);
      return current ? [[key, current]] : [];
    }));
  }

  function resolve({ global, project, groups = [], agent, task, locked } = {}) {
    const constraints = settings(locked, true);
    const layers = [global, project, ...groups, agent, task];
    const primary = Object.assign({}, ...layers.map(layer => settings(layer, true)), constraints);
    const fallback = layers.slice(0, -1).findLast(layer => layer?.fallback)?.fallback;
    if (!fallback) return primary;
    const alternative = { ...primary, ...settings(fallback, true) };
    if (keys.some(key => constraints[key] && constraints[key] !== alternative[key])) return primary;
    return keys.some(key => primary[key] !== alternative[key]) ? { ...primary, fallback: alternative } : primary;
  }

  function blocked(reason) {
    return { ok: false, reason, selected: null, fallback: false };
  }

  function verify(expected, observation) {
    const status = observation?.status;
    if (blockers.has(status)) return blocked(status);
    if (status !== "READY") return blocked("CHECK_REQUIRED");
    const selected = settings(observation);
    if (!keys.every(key => selected[key])) return blocked("SELECTOR_UNKNOWN");

    const fallback = observation.preferredUnavailable === true;
    const primary = settings(expected);
    const alternative = settings(expected?.fallback);
    if (fallback && !keys.some(key => alternative[key] && alternative[key] !== primary[key])) return blocked("PREFERRED_UNAVAILABLE");
    const desired = fallback ? { ...primary, ...alternative } : primary;
    const mismatch = keys.find(key => desired[key] && desired[key] !== selected[key]);
    if (mismatch) return blocked(mismatch === "model" ? "MODEL_MISMATCH" : "EFFORT_MISMATCH");
    return { ok: true, reason: null, selected, fallback };
  }

  function checkDelivery({ expected, bindingKey, armedAt, observation, now }) {
    if (!observation || typeof bindingKey !== "string" || !bindingKey) return blocked("CHECK_REQUIRED");
    if (observation.bindingKey !== bindingKey) return blocked("WRONG_BINDING");
    const { observedAt } = observation;
    if (![armedAt, observedAt, now].every(Number.isSafeInteger) || observedAt < armedAt || observedAt > now || now - observedAt > maxCheckAge) {
      return blocked("STALE_CHECK");
    }
    return verify(expected, observation);
  }

  return Object.freeze({ resolve, verify, checkDelivery });
});
