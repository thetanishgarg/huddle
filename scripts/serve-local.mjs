#!/usr/bin/env node
// Serves the four sites built for the "local" target, each on its own port (so each is
// its own origin), with the agentify-website skill's server, which sends the CORS
// header on the public agent files.
//
//   node scripts/build.mjs --target local && node scripts/serve-local.mjs
//   Then open http://127.0.0.1:8080/ (Huddle).
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(ROOT, "vendor", "agentify-website", "scripts", "serve_site.mjs");
const targets = JSON.parse(await readFile(path.join(ROOT, "deploy", "targets.json"), "utf8"));
const children = [];
for (const [site, info] of Object.entries(targets.local)) {
  const url = new URL(info.url);
  const args = [SERVER, path.join(ROOT, "dist", "local", info.dir), "--port", url.port];
  if (process.argv.includes("--log")) {
    args.push("--log", path.join(ROOT, "dist", `${site}-requests.log`));
  }
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "inherit"] });
  child.stdout.on("data", (chunk) => process.stdout.write(`[${site}] ${chunk}`));
  children.push(child);
}
console.log("Huddle: http://127.0.0.1:8080/  (Ctrl+C stops all four sites)");
const stop = () => {
  for (const child of children) {
    child.kill();
  }
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
