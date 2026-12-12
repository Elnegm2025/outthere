import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../.next/static/", import.meta.url));
const configuredKey = process.env.ORIANE_API_KEY?.trim();
const keyShape = /(?<![A-Za-z0-9_-])[a-z0-9]{4}_[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/;

function detect(text) {
  if (configuredKey && text.includes(configuredKey)) return "configured Oriane credential";
  if (text.includes("ORIANE_API_KEY")) return "server-only environment variable name";
  if (keyShape.test(text)) return "Oriane-shaped credential";
}

let scanned = 0;
let findings = 0;
try {
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(root, path);
    const filenameFinding = detect(name);
    if (filenameFinding) {
      console.error(`Client bundle filename contains a ${filenameFinding} (name redacted).`);
      findings++;
    }
    if (!entry.isFile()) continue;

    scanned++;
    const contentFinding = detect(await readFile(path, "utf8"));
    if (contentFinding) {
      console.error(`Client bundle contains a ${contentFinding}: ${filenameFinding ? "(name redacted)" : name}`);
      findings++;
    }
  }
} catch (error) {
  console.error(`Could not scan .next/static (${error.code ?? "unknown error"}). Run npm run build first.`);
  process.exitCode = 1;
}

if (!process.exitCode) {
  if (findings || !scanned) {
    console.error(`Client bundle scan failed: ${findings} finding(s) in ${scanned} file(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Client bundle scan passed: ${scanned} .next/static files, no Oriane credential markers.`);
  }
}
