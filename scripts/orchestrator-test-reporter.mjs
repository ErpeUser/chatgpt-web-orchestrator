import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export default async function* report(source) {
  for await (const { type, data } of source) {
    if (type !== "test:pass" && type !== "test:fail") continue;
    const file = data.file && relative(root, data.file).replaceAll("\\", "/");
    if (type === "test:fail") {
      yield JSON.stringify({ failure: `${file}#${data.name}`, error: data.details?.error?.message }) + "\n";
    } else if (file && !data.skip && !data.todo && data.details?.type !== "suite") {
      yield JSON.stringify({ passed: `${file}#${data.name}` }) + "\n";
    }
  }
}
