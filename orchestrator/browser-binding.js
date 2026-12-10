/* SPDX-License-Identifier: MIT */
((root, factory) => {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YOLOStudioBinding = factory();
})(globalThis, () => {
  "use strict";
  function parse(value) {
    try {
      const url = new URL(value);
      if (url.origin !== "https://chatgpt.com" || url.username || url.password) return null;
      const path = url.pathname.replace(/\/$/, "");
      const match = path.match(/^\/(?:g\/(g-p-[A-Za-z0-9_-]+)\/)?c\/([A-Za-z0-9_-]+)$/);
      const project = match?.[1] || path.match(/^\/g\/(g-p-[A-Za-z0-9_-]+)(?:\/project)?$/)?.[1];
      return { canonical: url.origin + path, chat: match?.[2],
        project: project?.match(/^(g-p-[a-f0-9]{32})(?:-|$)/)?.[1] || project || null };
    } catch { return null; }
  }
  const durable = value => Boolean(parse(value)?.chat);
  function accepts(job, url) {
    const actual = parse(url), target = parse(job.url);
    if (!actual || !target) return false;
    if (job.kind !== "HANDOFF") return actual.canonical === target.canonical;
    const source = parse(job.sourceUrl);
    if (actual.chat && actual.chat === source?.chat) return false;
    if (job.projectUrl) {
      const project = parse(job.projectUrl);
      return Boolean(project?.project && actual.project === project.project);
    }
    return !actual.project && (Boolean(actual.chat) || actual.canonical === "https://chatgpt.com");
  }
  return Object.freeze({ parse, durable, accepts });
});
