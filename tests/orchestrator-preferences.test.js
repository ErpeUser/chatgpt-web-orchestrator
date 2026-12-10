const test = require("node:test");
const assert = require("node:assert/strict");
const Preferences = require("../orchestrator/preferences.js");

const standard = { model: "model-a", effort: "medium" };
const defaults = { execution: "AUTO", chatType: "REGULAR", approval: { mode: "MANUAL" },
  autoHandoff: false, resumeOnRestart: false, helperChatType: "REGULAR", helperDisposition: "KEEP" };
const extra = { model: "model-b", effort: "max" };
const bindingKey = "fixture/agent-a/g1/step-a/r2/reservation-3";
const now = 20000;

function check(expected = standard, overrides = {}) {
  return Preferences.checkDelivery({
    expected, bindingKey, armedAt: 18000, now,
    observation: { status: "READY", bindingKey, observedAt: 19000, ...standard, ...overrides }
  });
}

test("preference specificity is per setting and locked user values override task suggestions", () => {
  assert.deepEqual(Preferences.resolve({
    global: standard, project: { effort: "high" }, agent: { effort: "max" }, task: { model: "model-c" }
  }), { ...defaults, model: "model-c", effort: "max" });
  assert.deepEqual(Preferences.resolve({
    global: standard, project: { model: "model-p" }, agent: extra,
    task: { model: "model-c", effort: "high" }, locked: standard
  }), { ...defaults, ...standard });
});

test("fallback must come from a user layer, respect locks, and require observed unavailability", () => {
  assert.deepEqual(Preferences.resolve({ agent: standard, task: { fallback: extra } }), { ...defaults, ...standard });
  assert.deepEqual(Preferences.resolve({ agent: { ...standard, fallback: extra }, locked: { model: "model-a" } }), { ...defaults, ...standard });
  const expected = Preferences.resolve({ project: { ...standard, fallback: extra } });
  assert.equal(check(expected, { ...extra, chatType: "REGULAR" }).reason, "MODEL_MISMATCH");
  const accepted = check(expected, { ...extra, chatType: "REGULAR", preferredUnavailable: true });
  assert.deepEqual(accepted, { ok: true, reason: null, selected: { ...extra, chatType: "REGULAR" }, fallback: true });
  assert.equal(check(expected, { ...extra, preferredUnavailable: true, effort: "medium" }).reason, "EFFORT_MISMATCH");
});

test("settings are verified anew for each reservation, including unchanged preferences", () => {
  assert.deepEqual(check(), { ok: true, reason: null, selected: standard, fallback: false });
  assert.equal(check(standard, { bindingKey: bindingKey.replace("reservation-3", "reservation-2") }).reason, "WRONG_BINDING");
  assert.equal(check(standard, { observedAt: 17999 }).reason, "STALE_CHECK");
  assert.equal(check(standard, { observedAt: now + 1 }).reason, "STALE_CHECK");
  const stale = Preferences.checkDelivery({ bindingKey, armedAt: 1, now, expected: standard,
    observation: { status: "READY", bindingKey, observedAt: 4000, ...standard } });
  assert.equal(stale.reason, "STALE_CHECK");
});

test("different chat settings, changed selection and unrecognized controls fail closed", () => {
  assert.equal(check(extra, { ...extra, effort: "extra-high" }).ok, true);
  assert.equal(check(extra, { ...extra, effort: "high" }).reason, "EFFORT_MISMATCH");
  assert.equal(check(extra, { ...extra, model: "model-c" }).reason, "MODEL_MISMATCH");
  assert.equal(check(extra, { ...extra, model: undefined }).reason, "SELECTOR_UNKNOWN");
  assert.equal(check(extra, { status: "UI_CHANGED" }).reason, "UI_CHANGED");
  assert.equal(check({}, { model: null }).reason, "SELECTOR_UNKNOWN");
});

test("limits and other technical blockers win even with matching settings and approved fallback", () => {
  const expected = Preferences.resolve({ agent: { ...standard, fallback: extra } });
  for (const status of ["PLATFORM_LIMIT", "AUTH_REQUIRED", "OFFLINE", "BUSY", "USER_DRAFT"]) {
    assert.equal(check(expected, { ...extra, status, preferredUnavailable: true }).reason, status);
  }
  assert.equal(check(expected, { status: "UNAUTHENTICATED_UNSPECIFIED" }).reason, "CHECK_REQUIRED");
  assert.equal(check(standard, { preferredUnavailable: true }).reason, "PREFERRED_UNAVAILABLE");
});

test("malformed configured preferences and empty fallback cannot authorize a different pair", () => {
  assert.throws(() => Preferences.resolve({ task: { effort: "el\u0000evated" } }), /effort/);
  assert.equal(Preferences.resolve({ agent: { model: "m".repeat(128) } }).model.length, 128);
  assert.equal(check({ ...standard, fallback: {} }, { ...extra, preferredUnavailable: true }).reason, "PREFERRED_UNAVAILABLE");
});


test("workflow settings inherit each nested field in group order and preserve false, zero and null inheritance", () => {
  const resolved = Preferences.resolve({
    global: { model: "A", execution: "AUTO", autoHandoff: true, resumeOnRestart: true, delayMs: 120,
      approval: { mode: "DELEGATE", agentId: "reviewer", includeVisibleThinking: true },
      recovery: { reload: true, maxReloads: 4 }, chatType: "TEMPORARY", helperDisposition: "CLOSE" },
    project: { approval: { agentId: "project-reviewer" }, recovery: { maxReloads: 3 } },
    groups: [{ model: "B", execution: "MANUAL", recovery: { reload: false } }, { execution: "AUTO", delayMs: 80 }],
    agent: { model: "C", autoHandoff: false, recovery: { maxReloads: 0 }, approval: { includeVisibleThinking: false } },
    task: { effort: "high", execution: null, delayMs: 0, resumeOnRestart: false, approval: { mode: null } }
  });
  assert.equal(resolved.model, "C");
  assert.equal(resolved.effort, "high");
  assert.equal(resolved.execution, "AUTO");
  assert.equal(resolved.chatType, "TEMPORARY");
  assert.equal(resolved.autoHandoff, false);
  assert.equal(resolved.resumeOnRestart, false);
  assert.equal(resolved.delayMs, 0);
  assert.equal(resolved.helperDisposition, "CLOSE");
  assert.deepEqual(resolved.recovery, { reload: false, maxReloads: 0 });
  assert.deepEqual(resolved.approval, { mode: "DELEGATE", agentId: "project-reviewer", includeVisibleThinking: false });
});

test("locked nested settings cannot be expanded and native verification checks mode without conflating workflow controls", () => {
  const resolved = Preferences.resolve({
    global: { ...standard, recovery: { reload: true, maxReloads: 4 }, approval: { mode: "ALLOW", includeVisibleThinking: true } },
    task: { autoHandoff: true, resumeOnRestart: true, recovery: { maxReloads: 8 } },
    locked: { autoHandoff: false, resumeOnRestart: false, recovery: { maxReloads: 0 }, approval: { mode: "MANUAL", includeVisibleThinking: false } }
  });
  assert.equal(resolved.autoHandoff, false);
  assert.equal(resolved.resumeOnRestart, false);
  assert.deepEqual(resolved.recovery, { reload: true, maxReloads: 0 });
  assert.deepEqual(resolved.approval, { mode: "MANUAL", includeVisibleThinking: false });
  assert.deepEqual(check(resolved, { chatType: "REGULAR" }), { ok: true, reason: null, selected: { ...standard, chatType: "REGULAR" }, fallback: false });
});

test("unconfigured automation stays opt-in and inherited prototype settings cannot grant it", () => {
  const resolved = Preferences.resolve({ global: Object.create({ autoHandoff: true, approval: { mode: "ALLOW" } }) });
  assert.equal(resolved.chatType, "REGULAR");
  assert.equal(resolved.approval.mode, "MANUAL");
  assert.equal(resolved.autoHandoff, false);
  assert.equal(resolved.resumeOnRestart, false);
  assert.throws(() => Preferences.resolve({ task: { recovery: { maxReloads: -1 } } }), /maxReloads/);
  assert.throws(() => Preferences.resolve({ task: { approval: { includeVisibleThinking: "false" } } }), /includeVisibleThinking/);
});


test("permission locks cap allowances without forcing automation or expanding a smaller reload limit", () => {
  const resolved = Preferences.resolve({
    agent: { execution: "MANUAL", recovery: { reload: false, maxReloads: 0 }, approval: { mode: "MANUAL", includeVisibleThinking: false } },
    locked: { execution: "AUTO", autoHandoff: true, resumeOnRestart: true, recovery: { reload: true, maxReloads: 5 },
      approval: { mode: "ALLOW", includeVisibleThinking: true } }
  });
  assert.equal(resolved.execution, "MANUAL");
  assert.equal(resolved.autoHandoff, false);
  assert.equal(resolved.resumeOnRestart, false);
  assert.deepEqual(resolved.recovery, { reload: false, maxReloads: 0 });
  assert.deepEqual(resolved.approval, { mode: "MANUAL", includeVisibleThinking: false });
  assert.equal(Preferences.resolve({ agent: { approval: { mode: "DENY" } }, locked: { approval: { mode: "DELEGATE", agentId: "reviewer" } } }).approval.mode, "MANUAL");
  assert.equal(Preferences.resolve({ agent: { approval: { mode: "DELEGATE", agentId: "other" } }, locked: { approval: { mode: "DELEGATE", agentId: "reviewer" } } }).approval.mode, "MANUAL");
});


test("native chat mode and explicitly requested personalization require observed readback", () => {
  assert.equal(check({ ...standard, chatType: "REGULAR" }).reason, "CHAT_TYPE_UNAVAILABLE");
  assert.equal(check({ ...standard, chatType: "TEMPORARY" }, { chatType: "REGULAR" }).reason, "CHAT_TYPE_MISMATCH");
  const expected = { ...standard, chatType: "TEMPORARY", temporaryPersonalization: "UNPERSONALIZED" };
  assert.equal(check(expected, { chatType: "TEMPORARY" }).reason, "PERSONALIZATION_UNAVAILABLE");
  assert.equal(check(expected, { chatType: "TEMPORARY", temporaryPersonalization: "PERSONALIZED" }).reason, "PERSONALIZATION_MISMATCH");
  assert.deepEqual(check(expected, { chatType: "TEMPORARY", temporaryPersonalization: "UNPERSONALIZED" }).selected, expected);
  assert.equal(check({ ...standard, chatType: "REGULAR", fallback: extra },
    { ...extra, chatType: "TEMPORARY", preferredUnavailable: true }).reason, "CHAT_TYPE_MISMATCH");
});
