"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const path = require("node:path").join(__dirname, "../orchestrator/browser-binding.js");
const Binding = existsSync(path) ? require(path) : {};

test("project handoff accepts only its exact project and a distinct replacement conversation", () => {
  assert.equal(typeof Binding.accepts, "function");
  const project = "g-p-0123456789abcdef0123456789abcdef";
  const job = { kind: "HANDOFF", url: `https://chatgpt.com/g/${project}/project`, projectUrl: `https://chatgpt.com/g/${project}/project`,
    sourceUrl: `https://chatgpt.com/g/${project}-example/c/old` };
  assert.equal(Binding.accepts(job, job.url), true);
  assert.equal(Binding.accepts(job, `https://chatgpt.com/g/${project}-example/c/new`), true);
  assert.equal(Binding.accepts(job, job.sourceUrl), false);
  assert.equal(Binding.accepts(job, "https://chatgpt.com/c/new"), false, "an unscoped chat is not proof of the same project");
  assert.equal(Binding.accepts(job, "https://chatgpt.com/"), false);
  assert.equal(Binding.accepts(job, "https://chatgpt.com/g/g-p-other/c/new"), false);
  assert.equal(Binding.accepts(job, "https://evil.example/c/new"), false);
});

test("ordinary dispatch never broadens a chat binding and standalone rollover rejects project chats", () => {
  assert.equal(typeof Binding.accepts, "function");
  const job = { url: "https://chatgpt.com/c/one" };
  assert.equal(Binding.accepts(job, "https://chatgpt.com/c/one?model=test"), true);
  assert.equal(Binding.accepts(job, "https://chatgpt.com/c/two"), false);
  const bootstrap = { kind: "HANDOFF", url: "https://chatgpt.com/", sourceUrl: job.url };
  assert.equal(Binding.accepts(bootstrap, "https://chatgpt.com/"), true);
  assert.equal(Binding.accepts(bootstrap, "https://chatgpt.com/c/two"), true);
  assert.equal(Binding.accepts(bootstrap, "https://chatgpt.com/g/g-p-other/c/two"), false);
});
