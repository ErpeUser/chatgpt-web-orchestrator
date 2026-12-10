const test = require("node:test");
const assert = require("node:assert/strict");
const Preferences = require("../orchestrator/preferences.js");

const standard = { model: "model-a", effort: "medium" };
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
  }), { model: "model-c", effort: "max" });
  assert.deepEqual(Preferences.resolve({
    global: standard, project: { model: "model-p" }, agent: extra,
    task: { model: "model-c", effort: "high" }, locked: standard
  }), standard);
});

test("fallback must come from a user layer, respect locks, and require observed unavailability", () => {
  assert.deepEqual(Preferences.resolve({ agent: standard, task: { fallback: extra } }), standard);
  assert.deepEqual(Preferences.resolve({ agent: { ...standard, fallback: extra }, locked: { model: "model-a" } }), standard);
  const expected = Preferences.resolve({ project: { ...standard, fallback: extra } });
  assert.equal(check(expected, extra).reason, "MODEL_MISMATCH");
  const accepted = check(expected, { ...extra, preferredUnavailable: true });
  assert.deepEqual(accepted, { ok: true, reason: null, selected: extra, fallback: true });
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
