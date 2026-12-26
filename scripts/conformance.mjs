#!/usr/bin/env node
// Runs the Open Agentic Web Challenge's own conformance check (conformance/check_site.mjs
// from cognizant-ai-labs/agentic-web) on the four sites served by serve-local.mjs, saves
// each report, and writes trust.json, which Huddle's page shows next to each seller.
//
//   node scripts/conformance.mjs --checker ../agentic-web --chrome "$(which google-chrome)" --out conformance
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const checker = path.resolve(option("--checker", "../agentic-web"));
const out = path.resolve(option("--out", "conformance"));
const chrome = option("--chrome", process.env.CHROME || "");
const targets = JSON.parse(await readFile(path.join(ROOT, "deploy", "targets.json"), "utf8"));
const KINDS = { ferry: "ferry", driftwood: "stay", seasprite: "wheels", huddle: "huddle" };
await mkdir(out, { recursive: true });
const commit = execFileSync("git", ["-C", checker, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
const trust = { checker: `cognizant-ai-labs/agentic-web@${commit}`, sites: {} };
let failed = false;
for (const [site, info] of Object.entries(targets.local)) {
  const command = [path.join(checker, "conformance", "check_site.mjs"), info.url, "--local-site"];
  if (chrome) {
    command.push("--chrome", chrome);
  }
  let text;
  let code = 0;
  try {
    text = execFileSync(process.execPath, command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600000 });
  } catch (error) {
    text = `${error.stdout || ""}${error.stderr || ""}`;
    code = error.status ?? 1;
  }
  await writeFile(path.join(out, `${site}.txt`), text);
  const result = /Result: (PASS|FAIL)/.exec(text)?.[1] || "FAIL";
  const resultLine = text.split("\n").find((line) => line.startsWith("Result:")) || `exit ${code}`;
  console.log(`${site}: ${resultLine}`);
  for (const line of text.split("\n").filter((each) => /^(FAIL|REVIEW|WARN)\s/.test(each))) {
    console.log(`  ${line}`);
  }
  if (result !== "PASS") {
    failed = true;
  }
  trust.sites[KINDS[site]] = { result: result, checked: new Date().toISOString().slice(0, 10), note: "Run on this build's files, served locally, with the challenge's own check_site.mjs." };
}
await writeFile(path.join(out, "trust.json"), JSON.stringify(trust, null, 2));
process.exitCode = failed ? 1 : 0;
