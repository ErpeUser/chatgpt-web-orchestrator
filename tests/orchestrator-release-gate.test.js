"use strict";

const assert = require("node:assert/strict");
const { generateKeyPairSync, sign } = require("node:crypto");
const test = require("node:test");
const policy = require("../scripts/orchestrator-acceptance-policy.json");
let validateAcceptance, verifyLiveReceipts;
test.before(async () => ({ validateAcceptance, verifyLiveReceipts } = await import("../scripts/verify-orchestrator-release.mjs")));

const sha256 = "a".repeat(64);
const version = "0.2.1";
const record = () => ({
  release: { version, sha256 },
  rows: Object.entries(policy).map(([id, { levels }]) => ({
    id, requirement: "Anforderung", expected: "Erwartung", observed: "Noch nicht geprüft", requiredLevels: [...levels],
    result: "NOT TESTED", evidence: [], level: null, version: null
  }))
});
const reference = policy.T058.references.UNIT[0];
const proof = { version, sha256, tests: new Set([reference]), fixtures: [], exists: () => true };

test("release gate accounts for all five outcomes without treating a partial release as complete", () => {
  const registry = record();
  registry.rows[57] = {
    ...registry.rows[57], result: "PASS", level: "UNIT", version,
    observed: "Baseline passed", evidence: [{ level: "UNIT", kind: "test", reference }]
  };
  registry.rows[1] = { ...registry.rows[1], version, level: "UNIT", result: "FAIL", observed: "Failed", cause: "Reproduced" };
  registry.rows[2] = { ...registry.rows[2], version, level: "UNIT", result: "PARTIAL", observed: "Local part passed" };
  registry.rows[3] = { ...registry.rows[3], version, level: "UNIT", result: "BLOCKED", observed: "Unavailable", blocker: "No integration" };
  const summary = validateAcceptance(registry, proof);
  assert.deepEqual(summary.tally, { PASS: 1, FAIL: 1, PARTIAL: 1, BLOCKED: 1, "NOT TESTED": 168 });
  assert.equal(summary.complete, false);
});

test("release gate rejects duplicate and missing test IDs and absent test evidence", () => {
  const registry = record();
  registry.rows[1].id = "T001";
  assert.throws(() => validateAcceptance(registry, proof), /T002/);
  registry.rows[1].id = "T002";
  registry.rows[57] = {
    ...registry.rows[57], result: "PASS", level: "UNIT", version, observed: "Pass",
    evidence: [{ level: "UNIT", kind: "test", reference }]
  };
  assert.throws(() => validateAcceptance(registry, { ...proof, tests: new Set() }), /T058.*Nachweis/);
});

test("release gate rejects a local substitute for live thinking and a stale package hash", () => {
  const registry = record();
  registry.rows[161] = {
    ...registry.rows[161], result: "PASS", level: "UNIT", version, observed: "Fixture passed",
    evidence: [{ level: "UNIT", kind: "test", reference }]
  };
  assert.throws(() => validateAcceptance(registry, proof), /T162.*LIVE END-TO-END/);
  registry.rows[161].level = "LIVE END-TO-END";
  registry.rows[161].evidence = [{ level: "LIVE END-TO-END", kind: "live", reference: "mock fixture" },
    { level: "INSTALLED PACKAGE", kind: "package", reference: "dist/orchestrator-browser-proof.json", sha256 }];
  assert.throws(() => validateAcceptance(registry, { ...proof, installed: true }), /T162.*Live-Nachweis/);
  registry.release.sha256 = "b".repeat(64);
  assert.throws(() => validateAcceptance(registry, proof), /Prüfsumme/);
});

test("release gate rejects an unrelated passing test and enforces the full case policy", () => {
  const registry = record();
  const mark = (index, testReference = reference) => Object.assign(registry.rows[index - 1], {
    result: "PASS", level: "UNIT", version, observed: "A test passed",
    evidence: [{ level: "UNIT", kind: "test", reference: testReference }]
  });
  mark(58);
  assert.equal(validateAcceptance(registry, proof).tally.PASS, 1);
  const unrelated = policy.T019.references.UNIT[0];
  mark(58, unrelated);
  assert.throws(() => validateAcceptance(registry, { ...proof, tests: new Set([reference, unrelated]) }), /T058.*ungeeigneten/);
  const wrongFile = reference.replace("pipeline-recovery", "pipeline");
  mark(58, wrongFile);
  assert.throws(() => validateAcceptance(registry, { ...proof, tests: new Set([wrongFile]) }), /T058.*ungeeigneten/);
  mark(58);
  const migration = policy.T155.references.UNIT[0];
  mark(155, migration).requiredLevels = ["UNIT"];
  assert.throws(() => validateAcceptance(registry, { ...proof, tests: new Set([reference, migration]) }), /T155.*INSTALLED PACKAGE/);
});

test("release gate does not promote a markdown file to a native receipt", () => {
  const registry = record();
  Object.assign(registry.rows[2], {
    result: "PASS", level: "NATIVE CHATGPT / SPACE", requiredLevels: ["NATIVE CHATGPT / SPACE"], version,
    evidence: [{ level: "NATIVE CHATGPT / SPACE", kind: "native", origin: "chatgpt",
      reference: "docs/orchestrator/delivery-audit.md#unabhängige-prüfung-am-9-dezember-2026", observation: "A receipt was observed" }]
  });
  assert.throws(() => validateAcceptance(registry, proof), /T003.*Live-Nachweis/);
});

test("release gate requires a trusted package-bound receipt for the specific native or live case", () => {
  const keys = generateKeyPairSync("ed25519");
  const publicKey = keys.publicKey.export({ type: "spki", format: "pem" });
  const level = "NATIVE CHATGPT / SPACE";
  const row = { id: "T003", level, observedAt: "2026-12-09T08:00:00Z", observation: "A chat read a private Space instruction",
    readBack: { at: "2026-12-09T08:01:00Z", method: "space-page", url: "https://chatgpt.com/space/page_example", finding: "Verified the returned result" } };
  const payload = (rows = [row]) => Buffer.from(JSON.stringify({ format: 1, version, sha256, rows }));
  const bytes = payload();
  const signature = sign(null, bytes, keys.privateKey);
  const expected = { version, sha256, now: Date.parse("2026-12-09T08:02:00Z") };
  const live = verifyLiveReceipts(bytes, signature, publicKey, expected);
  const registry = record();
  const nativePass = index => Object.assign(registry.rows[index - 1], {
    result: "PASS", level, version,
    evidence: [{ level, kind: "native", reference: `dist/orchestrator-live-proof.json#T00${index}` }]
  });
  nativePass(3);
  assert.equal(validateAcceptance(registry, { ...proof, live }).tally.PASS, 1);
  nativePass(5);
  assert.throws(() => validateAcceptance(registry, { ...proof, live }), /T005.*Live-Nachweis/);
  assert.throws(() => verifyLiveReceipts(bytes, signature, publicKey, { ...expected, sha256: "b".repeat(64) }), /Archiv/);
  assert.throws(() => verifyLiveReceipts(payload([{ ...row, id: "T005" }]), signature, publicKey, expected), /signiert/);
  const liveRow = { ...row, id: "T107", level: "LIVE END-TO-END" };
  const signedRows = rows => {
    const bytes = payload(rows);
    return verifyLiveReceipts(bytes, sign(null, bytes, keys.privateKey), publicKey, expected);
  };
  assert.throws(() => signedRows([liveRow]), /installierten Erweiterung/);
  liveRow.extension = { id: "a".repeat(32), receipt: "Installed extension confirmed the newer model selection" };
  assert.equal(signedRows([liveRow]).has("T107:LIVE END-TO-END"), true);
  assert.throws(() => signedRows([{ ...row, readBack: { ...row.readBack, method: "operator-chat", url: "https://chatgpt.com/c/local-chatgpt" } }]), /Live-Nachweis/);
});

test("release gate requires the observed abrupt-exit assertion as well as an installed archive", () => {
  const registry = record();
  const file = "tests/browser-recovery-after-restart.fixture.cjs";
  const restart = "T166 restart retains the unknown send and refuses replay or replacement";
  const abrupt = "installed browser preserves workflow state after abrupt exit and restart";
  Object.assign(registry.rows[129], {
    result: "PASS", level: "BROWSER FIXTURE", version, observed: "Recovered after an abrupt browser exit",
    evidence: [
      { level: "INSTALLED PACKAGE", kind: "package", reference: "dist/orchestrator-browser-proof.json", sha256 },
      { level: "BROWSER FIXTURE", kind: "fixture", reference: `${file}#${restart}` }
    ]
  });
  const fixtures = [{ file, checks: [restart] }];
  const installed = { ...proof, installed: true, abruptExit: false, fixtures };
  assert.throws(() => validateAcceptance(registry, installed), /T130.*erzwungenen Browserabbruchs/);
  installed.abruptExit = true;
  assert.throws(() => validateAcceptance(registry, installed), /T130.*erzwungenen Browserabbruchs/);
  registry.rows[129].evidence.push({ level: "BROWSER FIXTURE", kind: "fixture", reference: `${file}#${abrupt}` });
  assert.throws(() => validateAcceptance(registry, installed), /T130.*Nachweis/);
  fixtures[0].checks.push(abrupt);
  assert.equal(validateAcceptance(registry, installed).tally.PASS, 1);
});

test("release gate keeps the live requirement visible even when the case is not yet passing", () => {
  for (const result of ["NOT TESTED", "PARTIAL", "BLOCKED", "FAIL"]) {
    const registry = record();
    Object.assign(registry.rows[161], {
      result, requiredLevels: ["BROWSER FIXTURE"], level: "BROWSER FIXTURE", version,
      observed: "Only the isolated browser fixture has run", cause: "Reproduced locally", blocker: "Live session unavailable"
    });
    assert.throws(() => validateAcceptance(registry, proof), /T162.*LIVE END-TO-END/, result);
  }
});

test("release gate never promotes installed synthetic browser checks to live end-to-end evidence", () => {
  const registry = record();
  const fixtureReference = policy.T162.references["BROWSER FIXTURE"][0];
  const [file, check] = fixtureReference.split("#");
  const packageProof = { level: "INSTALLED PACKAGE", kind: "package", reference: "dist/orchestrator-browser-proof.json", sha256 };
  Object.assign(registry.rows[161], {
    result: "PASS", level: "BROWSER FIXTURE", version, observed: "The installed archive passed its isolated picker fixture",
    evidence: [packageProof, { level: "BROWSER FIXTURE", kind: "fixture", reference: fixtureReference }]
  });
  const synthetic = { ...proof, installed: true, fixtures: [{ file, checks: [check] }], live: new Set() };
  assert.throws(() => validateAcceptance(registry, synthetic), /T162.*LIVE END-TO-END/);
  registry.rows[161].level = "LIVE END-TO-END";
  registry.rows[161].evidence.push({
    level: "LIVE END-TO-END", kind: "live", reference: "dist/orchestrator-browser-proof.json#T162"
  });
  assert.throws(() => validateAcceptance(registry, synthetic), /T162.*Live-Nachweis/);
  registry.rows[161].evidence.at(-1).reference = "dist/orchestrator-live-proof.json#T162";
  assert.throws(() => validateAcceptance(registry, synthetic), /T162.*Live-Nachweis/);
});
