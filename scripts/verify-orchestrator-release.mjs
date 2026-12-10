import { execFileSync, spawnSync } from "node:child_process";
import { createHash, createPublicKey, verify as verifySignature } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const levels = {
  UNIT: "test", INTEGRATION: "test", "BROWSER FIXTURE": "fixture", "INSTALLED PACKAGE": "package",
  "NATIVE CHATGPT / SPACE": "native", "LIVE END-TO-END": "live", "SOURCE AUDIT": "source"
};
const outcomes = ["PASS", "FAIL", "PARTIAL", "BLOCKED", "NOT TESTED"];
const policy = json("scripts/orchestrator-acceptance-policy.json");
const browserProofPath = "dist/orchestrator-browser-proof.json";
const liveProofPath = "dist/orchestrator-live-proof.json";
const abruptExitCheck = "tests/browser-recovery-after-restart.fixture.cjs#installed browser preserves workflow state after abrupt exit and restart";
const validText = value => typeof value === "string" && value.trim().length > 0;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

function need(condition, message) {
  if (!condition) throw new Error(message);
}

function nativeTarget(url, method) {
  try {
    const target = new URL(url);
    if (target.origin !== "https://chatgpt.com" || target.username || target.password) return false;
    if (method === "space-page") return /^\/space\/[\w-]+\/?$/.test(target.pathname);
    return ["chatgpt-thread", "operator-chat"].includes(method) &&
      /^\/(?:g\/[\w-]+\/)?c\/(?!local-chatgpt\/?$)[\w-]+\/?$/.test(target.pathname);
  } catch {
    return false;
  }
}

export function verifyLiveReceipts(bytes, signature, publicKey, { version, sha256, now = Date.now() }) {
  const key = createPublicKey(publicKey);
  need(key.asymmetricKeyType === "ed25519" && verifySignature(null, bytes, key, signature),
    "Die Live-Nachweise sind nicht vom vertrauenswürdigen Prüfer signiert.");
  const receipt = JSON.parse(bytes.toString("utf8"));
  need(receipt?.format === 1 && receipt.version === version && receipt.sha256 === sha256 && Array.isArray(receipt.rows),
    "Die Live-Nachweise gehören nicht zu diesem Archiv.");
  const verified = new Set();
  for (const row of receipt.rows) {
    const { id, level, observedAt, observation, readBack, extension } = row ?? {};
    const reference = `${id}:${level}`;
    const timestamp = Date.parse(observedAt);
    const returnedAt = Date.parse(readBack?.at);
    need(Object.hasOwn(policy, id) && ["NATIVE CHATGPT / SPACE", "LIVE END-TO-END"].includes(level) &&
      !verified.has(reference) && Number.isFinite(timestamp) && returnedAt >= timestamp && returnedAt <= now &&
      validText(observation) && validText(readBack?.finding) && nativeTarget(readBack?.url, readBack?.method),
    `${id} hat keinen vollständigen zurückgelesenen Live-Nachweis.`);
    if (level === "LIVE END-TO-END") {
      need(/^[a-p]{32}$/.test(extension?.id) && validText(extension?.receipt),
        `${id} hat keinen Nachweis aus der installierten Erweiterung.`);
    }
    verified.add(reference);
  }
  return verified;
}

export function validateAcceptance(registry, evidence) {
  need(registry?.release?.version === evidence.version, "Die Abnahme gehört zu einer anderen Paketversion.");
  need(/^[a-f0-9]{64}$/.test(evidence.sha256) && registry.release.sha256 === evidence.sha256, "Die Prüfsumme in der Abnahme stimmt nicht mit dem ZIP überein.");
  need(Array.isArray(registry.rows) && registry.rows.length === 172, "Die Einzelabnahme muss genau 172 Zeilen enthalten.");
  const tally = Object.fromEntries(outcomes.map(result => [result, 0]));
  const open = [];
  registry.rows.forEach((row, index) => {
    const id = "T" + String(index + 1).padStart(3, "0");
    need(row?.id === id, id + " fehlt, ist doppelt oder steht an falscher Stelle.");
    need(["requirement", "expected", "observed"].every(key => validText(row[key])), id + " hat unvollständige Angaben.");
    need(Array.isArray(row.requiredLevels) && row.requiredLevels.length > 0 &&
      new Set(row.requiredLevels).size === row.requiredLevels.length && row.requiredLevels.every(level => Object.hasOwn(levels, level)),
    id + " hat ungültige notwendige Prüfebenen.");
    need(outcomes.includes(row.result) && Array.isArray(row.evidence), id + " hat ein ungültiges Ergebnis.");
    const rule = policy[id];
    for (const level of rule.levels) {
      need(row.requiredLevels.includes(level), id + " darf die notwendige Prüfebene " + level + " nicht herabsetzen.");
    }
    if (row.result === "PASS") {
      for (const level of new Set([...rule.levels, ...row.requiredLevels])) {
        need(row.evidence.some(item => item?.level === level), id + " braucht einen Nachweis auf Ebene " + level + ".");
      }
    }
    const verify = item => {
      need(item && Object.hasOwn(levels, item.level) && levels[item.level] === item.kind && validText(item.reference),
        id + " hat einen ungültigen Nachweis.");
      const [path] = item.reference.split("#", 1);
      if (!["native", "live"].includes(item.kind)) {
        need(rule.references[item.level]?.includes(item.reference),
          id + " hat einen für diese Prüfebene ungeeigneten Nachweis: " + item.reference);
      }
      if (item.kind === "test") {
        need(evidence.tests.has(item.reference), id + " hat keinen bestandenen Test-Nachweis: " + item.reference);
      } else if (item.kind === "fixture") {
        const fixture = evidence.fixtures.find(entry => entry.file === path);
        const asserted = item.reference.slice(path.length + 1);
        need(fixture?.checks.includes(asserted), id + " hat keinen passenden Browser-Nachweis: " + item.reference);
      } else if (item.kind === "package") {
        need(item.reference === browserProofPath && evidence.installed === true && item.sha256 === evidence.sha256,
          id + " hat keinen installierten Paketnachweis.");
        if (row.id === "T155") need(evidence.migrated === true, id + " hat keinen installierten Upgrade-Nachweis.");
        if (row.id === "T130" && row.result === "PASS") {
          need(evidence.abruptExit === true && row.evidence.some(entry => entry?.reference === abruptExitCheck),
            id + " hat keinen Nachweis eines erzwungenen Browserabbruchs.");
        }
      } else if (item.kind === "source") {
        need(evidence.exists(item.reference), id + " hat keinen auffindbaren Quellnachweis.");
      } else {
        need(item.reference === `${liveProofPath}#${id}` && evidence.live?.has(`${id}:${item.level}`),
          id + " hat keinen bestätigten nativen oder Live-Nachweis.");
      }
    };
    row.evidence.forEach(verify);
    if (row.result === "PASS") {
      need(row.version === evidence.version && Object.hasOwn(levels, row.level) && row.evidence.some(item => item.level === row.level),
        id + " fehlt ein konkreter Nachweis, Stand oder Prüfebene.");
    } else {
      open.push(id);
      if (row.result !== "NOT TESTED") {
        need(validText(row.version) && Object.hasOwn(levels, row.level), id + " fehlt der geprüfte Stand.");
      }
      if (row.result === "FAIL") need(validText(row.cause), id + " fehlt die Fehlerursache.");
      if (row.result === "BLOCKED") need(validText(row.blocker), id + " fehlt der konkrete Blocker.");
    }
    tally[row.result] += 1;
  });
  return { tally, open, complete: tally.PASS === 172 };
}

function read(relative) {
  return readFileSync(join(root, relative));
}

function json(relative) {
  return JSON.parse(read(relative).toString("utf8").replace(/^\uFEFF/, ""));
}

function sourceExists(reference) {
  const [path, fragment] = reference.split("#");
  if (!existsSync(join(root, path))) return false;
  if (!fragment) return true;
  return read(path).toString("utf8").split(/\r?\n/).some(line => {
    const heading = line.match(/^#{1,6}\s+(.+)$/)?.[1];
    return heading?.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-") === fragment;
  });
}

export function verifyBrowserEvidence(browser, { version, sha256, fixtures }) {
  if (!browser) return { installed: false, fixtures: [], blockers: [
    "Kein Chromium-Nachweis für das aktuelle Archiv; Browser, Installation und Live-Verhalten bleiben ungeprüft."
  ] };
  need(browser.sha256 === sha256 && browser.version === version && browser.installed === true && browser.restarted === true &&
    /^[a-p]{32}$/.test(browser.extensionId),
    "Es fehlt der Chromium-Nachweis für genau dieses Archiv inklusive Neustart.");
  const wanted = Object.keys(fixtures);
  need(browser.fixtures?.length === wanted.length && new Set(browser.fixtures.map(item => item.file)).size === wanted.length,
    "Der Chromium-Nachweis enthält fehlende, doppelte oder unerwartete Fixtures.");
  for (const file of wanted) {
    const fixture = browser.fixtures.find(item => item.file === file);
    need(fixture?.sha256 === fixtures[file] && Array.isArray(fixture.checks) && fixture.checks.length > 0 &&
      fixture.checks.every(validText) && new Set(fixture.checks).size === fixture.checks.length,
      "Chromium-Nachweis fehlt für die aktuelle Fixture: " + file);
  }
  return { ...browser, blockers: [] };
}

async function main() {
  const { packageEntries, buildVisualAssets } = await import("./package-orchestrator.mjs");
  await buildVisualAssets();
  const { version } = json("orchestrator/manifest.json");
  const relativeZip = `dist/chatgpt-web-orchestrator-${version}.zip`;
  const zip = join(root, relativeZip);
  const hash = sha(read(relativeZip));
  need(read(relativeZip + ".sha256").toString("utf8").trim().split(/\s+/)[0] === hash, "Die ZIP-Prüfsumme ist falsch.");
  const entries = execFileSync("tar", ["-tf", zip], { encoding: "utf8" }).trim().split(/\r?\n/).sort();
  const expected = packageEntries.map(([, target]) => target).sort();
  need(JSON.stringify(entries) === JSON.stringify(expected), "Das Archiv enthält fehlende, doppelte oder unerwartete Dateien.");
  for (const [source, target] of packageEntries) {
    const actual = execFileSync("tar", ["-xOf", zip, target]);
    need(actual.equals(read(source)), "Die Archivdatei entspricht dem aktuellen Quellstand nicht: " + target);
  }
  const wantedFixtures = ["tests/browser-orchestrator.fixture.cjs", "tests/browser-pipeline-ui.fixture.cjs",
    "tests/browser-operator-review.fixture.cjs", "tests/browser-picker.fixture.html", "tests/browser-recovery-after-restart.fixture.cjs",
    "tests/browser-visual-workflow.fixture.cjs"];
  const browser = verifyBrowserEvidence(existsSync(join(root, browserProofPath)) ? json(browserProofPath) : null, {
    version, sha256: hash, fixtures: Object.fromEntries(wantedFixtures.map(file => [file, sha(read(file))]))
  });

  const node = spawnSync(process.execPath, ["--test", "--test-reporter=./scripts/orchestrator-test-reporter.mjs"],
    { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  need(node.status === 0, "Node-Prüfungen sind fehlgeschlagen.\n" + (node.stdout ?? "") + (node.stderr ?? ""));
  const counts = new Map();
  for (const line of node.stdout.trim().split(/\r?\n/).filter(Boolean)) {
    const { passed } = JSON.parse(line);
    if (passed) counts.set(passed, (counts.get(passed) ?? 0) + 1);
  }
  const tests = new Set([...counts].filter(([, count]) => count === 1).map(([reference]) => reference));
  need(tests.size > 0, "Keine bestandenen Node-Tests im Prüfprotokoll.");
  const previous = "dist/chatgpt-web-orchestrator-0.2.0.zip";
  const previousHash = existsSync(join(root, previous)) && sha(read(previous));
  const liveKey = process.env.ORCHESTRATOR_LIVE_PUBLIC_KEY;
  const live = liveKey && existsSync(join(root, liveProofPath)) ?
    verifyLiveReceipts(read(liveProofPath), read("dist/orchestrator-live-proof.sig"), readFileSync(liveKey), { version, sha256: hash }) : new Set();
  const result = validateAcceptance(json("docs/orchestrator/universal-acceptance.json"), {
    version, sha256: hash, installed: browser.installed, tests, fixtures: browser.fixtures, live,
    abruptExit: browser.abruptExit === true,
    migrated: browser.migration?.from === "0.2.0" && browser.migration.to === version && browser.migration.retained === true &&
      previousHash && browser.migration.fromSha256 === previousHash,
    exists: sourceExists
  });
  const status = result.complete ? "VOLLSTÄNDIG BESTANDEN" : "NICHT VOLLSTÄNDIG BESTANDEN";
  console.log(JSON.stringify({ version, sha256: hash, node: tests.size,
    browser: browser.fixtures.reduce((sum, item) => sum + item.checks.length, 0),
    blockers: browser.blockers, ...result, status }, null, 2));
  if (!result.complete && !process.argv.includes("--report")) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
