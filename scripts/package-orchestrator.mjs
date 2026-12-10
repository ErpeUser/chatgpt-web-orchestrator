import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "dist", "orchestrator");
const visualOutput = "dist/orchestrator-ui";
const visualFiles = ["visual-workflow.js", "visual-workflow.css", "VISUAL-LICENSES.txt"];
const extensionFiles = ["manifest.json", "launch.js", "index.html", "ui.js", "workflows-ui.js", "styles.css", "core.js", "store.js", "pipeline.js", "preferences.js", "picker.js", "browser-binding.js", "browser-runner.js", "browser-page.js", "browser-worker.js"];
const upstreamFiles = ["config.js", "shared.js", "lifecycle.js", "platforms.js", "LICENSE", "NOTICE.md"];
const guides = [["install.md", "README.md"], ["workflows.md", "workflows.md"], ["workflow.example.json", "workflow.example.json"], ["picker-provenance.md", "picker-provenance.md"], ["permissions.md", "permissions.md"], ["source-audit.md", "source-audit.md"]];
export const packageEntries = [
  ...extensionFiles.map(name => [`orchestrator/${name}`, name]),
  ...visualFiles.map(name => [`${visualOutput}/${name}`, name]),
  ...upstreamFiles.map(name => [name, name]),
  ...guides.map(([source, target]) => [`docs/orchestrator/${source}`, target])
];

export async function buildVisualAssets() {
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: { "visual-workflow": "orchestrator/visual-workflow.jsx" },
    outdir: visualOutput,
    target: "chrome120",
    bundle: true,
    jsx: "automatic",
    minify: true,
    legalComments: "eof",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    metafile: true
  });
  const packages = [...new Set(Object.keys(metafile.inputs).flatMap(path => {
    const match = path.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//);
    return match ? [match[1]] : [];
  }))].sort();
  const notices = await Promise.all(packages.map(async name => {
    const directory = join(root, "node_modules", name);
    const metadata = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
    const files = await readdir(directory);
    const license = files.find(file => /^licen[cs]e(?:\..+)?$/i.test(file));
    // The React Compiler shim is published from the React repository without a license file.
    const licensePath = license ? join(directory, license) : name === "react-compiler-runtime" && metadata.version === "1.0.0"
      ? join(root, "node_modules", "react", "LICENSE") : null;
    if (!licensePath) throw new Error(`Missing license for ${name}`);
    return `${name} ${metadata.version} — ${metadata.license}\n\n${(await readFile(licensePath, "utf8")).trim()}\n`;
  }));
  await writeFile(join(root, visualOutput, "VISUAL-LICENSES.txt"), notices.join("\n"));
}

export async function buildPackage() {
  const manifest = JSON.parse(await readFile(join(root, "orchestrator", "manifest.json"), "utf8"));
  for (const key of ["optional_host_permissions", "content_scripts", "optional_permissions", "externally_connectable"]) {
    if (Object.hasOwn(manifest, key)) throw new Error(`Unexpected manifest key: ${key}`);
  }
  if (JSON.stringify([...manifest.permissions].sort()) !== '["activeTab","alarms","scripting","storage"]' ||
      JSON.stringify(manifest.host_permissions) !== '["https://chatgpt.com/*"]') {
    throw new Error("Expected narrowly scoped ChatGPT execution permissions");
  }

  await buildVisualAssets();
  await mkdir(output, { recursive: true });
  const files = new Set(packageEntries.map(([, target]) => target));
  const unexpected = (await readdir(output)).filter(name => !files.has(name));
  if (unexpected.length) throw new Error(`Unexpected files in package directory: ${unexpected.join(", ")}`);
  await Promise.all(packageEntries.map(async ([source, target]) => {
    const destination = join(output, target);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(root, source), destination);
  }));
  return manifest.version;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Packaged Orchestrator ${await buildPackage()} (${packageEntries.length} files) at ${output}`);
}
