((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YOLOOrchestratorPreferences = factory();
})(globalThis, () => {
  "use strict";

  const keys = ["model", "effort"];
  const own = (value, key) => value != null && Object.hasOwn(value, key) ? value[key] : undefined;
  const choice = (...values) => value => values.includes(value) ? value : undefined;
  const boolean = value => typeof value === "boolean" ? value : undefined;
  const nonnegative = value => Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  const nativeFields = { model: value => option(value, "model"), effort: value => option(value, "effort") };
  const fields = {
    ...nativeFields, execution: choice("AUTO", "MANUAL"), chatType: choice("REGULAR", "TEMPORARY"),
    approval: { mode: choice("MANUAL", "ALLOW", "DENY", "DELEGATE"),
      agentId: value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(value) ? value : undefined,
      includeVisibleThinking: boolean },
    autoHandoff: boolean, resumeOnRestart: boolean, helperChatType: choice("REGULAR", "TEMPORARY"),
    helperDisposition: choice("KEEP", "CLOSE", "REUSE"),
    temporaryPersonalization: choice("PERSONALIZED", "UNPERSONALIZED"),
    helperTemporaryPersonalization: choice("PERSONALIZED", "UNPERSONALIZED"),
    delayMs: nonnegative, recovery: { reload: boolean, maxReloads: nonnegative }, fallback: nativeFields
  };
  const defaults = { execution: "AUTO", chatType: "REGULAR", approval: { mode: "MANUAL" },
    autoHandoff: false, resumeOnRestart: false, helperChatType: "REGULAR", helperDisposition: "KEEP" };
  const blockers = new Set(["PLATFORM_LIMIT", "AUTH_REQUIRED", "OFFLINE", "BUSY", "USER_DRAFT", "UI_CHANGED",
    "PREFERRED_UNAVAILABLE", "MODEL_MISMATCH", "EFFORT_MISMATCH", "CHAT_TYPE_UNAVAILABLE", "CHAT_TYPE_MISMATCH",
    "PERSONALIZATION_UNAVAILABLE", "PERSONALIZATION_MISMATCH", "CONTROL_REVOKED", "MANUAL_INPUT"]);
  const maxCheckAge = 15000;

  function option(value, field) {
    if (typeof value !== "string") return null;
    const clean = value.normalize("NFKC").trim();
    if (!clean || clean.length > 128 || /[\u0000-\u001f\u007f]/.test(clean)) return null;
    return field === "effort" && clean === "extra-high" ? "max" : clean;
  }

  function settings(value) {
    return Object.fromEntries(keys.flatMap(key => {
      const current = option(own(value, key), key);
      return current ? [[key, current]] : [];
    }));
  }

  function layer(raw, schema = fields, path = "") {
    if (raw == null) return {};
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw Object.assign(new Error(`Ungültige Einstellungen (${path || "preferences"}).`), { code: "INVALID_SETTING", path });
    }
    const result = {};
    for (const [key, parse] of Object.entries(schema)) {
      const input = own(raw, key);
      if (input == null) continue;
      const location = path ? path + "." + key : key;
      const parsed = typeof parse === "function" ? parse(input) : layer(input, parse, location);
      if (parsed == null) {
        const hint = key === "execution" ? " AUTO oder MANUAL erforderlich." : "";
        throw Object.assign(new Error(`Ungültige Einstellung (${location}).${hint}`), { code: "INVALID_SETTING", path: location });
      }
      result[key] = parsed;
    }
    return result;
  }

  function normalize(...layers) {
    const result = {};
    for (const raw of layers) {
      for (const [key, current] of Object.entries(layer(raw))) {
        result[key] = ["approval", "recovery"].includes(key) ? { ...result[key], ...current } : current;
      }
    }
    return result;
  }

  function constrain(primary, locked) {
    const result = normalize(primary, locked);
    // Permission locks are ceilings: granting an allowance never forces its use.
    const keepDisabled = (next, before, cap, key) => {
      if (cap?.[key] !== true) return;
      if (before?.[key] == null) delete next[key];
      else next[key] = before[key];
    };
    for (const key of ["autoHandoff", "resumeOnRestart"]) keepDisabled(result, primary, locked, key);
    if (locked.execution === "AUTO") result.execution = primary.execution;
    if (locked.approval) {
      if (locked.approval.mode != null && primary.approval.mode !== locked.approval.mode) result.approval.mode = "MANUAL";
      if (locked.approval.agentId != null && primary.approval.agentId != null &&
          locked.approval.agentId !== primary.approval.agentId) result.approval.mode = "MANUAL";
      keepDisabled(result.approval, primary.approval, locked.approval, "includeVisibleThinking");
    }
    if (locked.recovery) {
      keepDisabled(result.recovery, primary.recovery, locked.recovery, "reload");
      if (locked.recovery.maxReloads != null) result.recovery.maxReloads = Math.min(primary.recovery?.maxReloads ?? Infinity, locked.recovery.maxReloads);
    }
    return result;
  }

  function resolve({ global, project, groups = [], agent, task, locked } = {}) {
    const constraints = (Array.isArray(locked) ? locked : [locked]).map(raw => normalize(raw));
    const layers = [global, project, ...groups, agent, task].map(raw => normalize(raw));
    const withoutFallback = ({ fallback, ...settings }) => settings;
    let primary = normalize(defaults, ...layers.map(withoutFallback));
    for (const constraint of constraints) primary = constrain(primary, withoutFallback(constraint));
    const fallback = layers.slice(0, -1).findLast(layer => layer.fallback)?.fallback;
    if (!fallback) return primary;
    const alternative = { ...settings(primary), ...fallback };
    const nativeLocks = normalize(...constraints);
    if (keys.some(key => nativeLocks[key] && nativeLocks[key] !== alternative[key])) return primary;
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
    if (expected?.chatType != null || observation.chatType != null) {
      if (!["REGULAR", "TEMPORARY"].includes(observation.chatType)) return blocked("CHAT_TYPE_UNAVAILABLE");
      if (expected?.chatType && expected.chatType !== observation.chatType) return blocked("CHAT_TYPE_MISMATCH");
      selected.chatType = observation.chatType;
    }
    if (expected?.temporaryPersonalization != null || observation.temporaryPersonalization != null) {
      if (!["PERSONALIZED", "UNPERSONALIZED"].includes(observation.temporaryPersonalization)) return blocked("PERSONALIZATION_UNAVAILABLE");
      if (selected.chatType !== "TEMPORARY" || expected?.temporaryPersonalization &&
        expected.temporaryPersonalization !== observation.temporaryPersonalization) return blocked("PERSONALIZATION_MISMATCH");
      selected.temporaryPersonalization = observation.temporaryPersonalization;
    }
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

  return Object.freeze({ normalize, resolve, verify, checkDelivery });
});
