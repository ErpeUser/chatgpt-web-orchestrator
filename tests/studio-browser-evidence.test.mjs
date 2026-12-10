import assert from "node:assert/strict";
import test from "node:test";
import { verifyBrowserEvidence } from "../scripts/verify-orchestrator-release.mjs";

const expected = { version: "0.3.1", sha256: "a".repeat(64), fixtures: { "test.cjs": "b".repeat(64) } };
const proof = () => ({ ...expected, installed: true, restarted: true, extensionId: "a".repeat(32),
  fixtures: [{ file: "test.cjs", sha256: "b".repeat(64), checks: ["observed assertion"] }] });

test("missing browser evidence produces an explicit blocker without installed or fixture credit", () => {
  const actual = verifyBrowserEvidence(null, expected);
  assert.equal(actual.installed, false);
  assert.deepEqual(actual.fixtures, []);
  assert.equal(actual.blockers.length, 1);
});

test("a stale archive or changed fixture cannot supply browser evidence", () => {
  assert.throws(() => verifyBrowserEvidence({ ...proof(), sha256: "c".repeat(64) }, expected), /Archiv/);
  const stale = proof();
  stale.fixtures[0].sha256 = "c".repeat(64);
  assert.throws(() => verifyBrowserEvidence(stale, expected), /aktuelle Fixture/);
  const valid = verifyBrowserEvidence(proof(), expected);
  assert.equal(valid.installed, true);
  assert.deepEqual(valid.blockers, []);
});
