#!/usr/bin/env node
// Builds the four Huddle sites for one deploy target.
//
//   node scripts/build.mjs --target local     # dist/local/<site>/, one port per site
//   node scripts/build.mjs --target pages     # dist/pages/, GitHub Pages layout
//   node scripts/build.mjs --target local --check   # also fail on any build warning
//   node scripts/build.mjs --target web --targets deploy/targets.web.json
//                                             # a target from another file (CI writes the
//                                             # Vercel addresses into one)
//
// For each site it copies the source, the shared modules into js/shared/, the agentify
// runtime into runtime/ (unchanged), writes styles.css, fills in every @@TOKEN@@ with
// the target's addresses, and runs the agentify-website skill's build_network.mjs,
// which writes the network file, the discovery files and the action bridge, and checks
// the network against the runtime.
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = path.join(ROOT, "vendor", "agentify-website");
const { parseExternalAgent } = await import(pathToFileURL(path.join(SKILL, "runtime", "kernel.js")).href);
const { safeName } = await import(pathToFileURL(path.join(SKILL, "runtime", "runner.js")).href);

/** Each site: its source folder, network name and token prefix. */
const SITES = {
  huddle: { network: "huddle", token: "HUDDLE" },
  ferry: { network: "lantern_ferry", token: "FERRY" },
  driftwood: { network: "driftwood_stays", token: "DRIFT" },
  seasprite: { network: "sea_sprite", token: "SPRITE" },
};

/** Files whose text gets the target's addresses. */
const TEXT_FILES = /\.(html|js|mjs|json|hocon|css|md|txt)$/;

/**
 * Read the command line.
 *
 * :return: {target, check}.
 */
function readArgs() {
  const args = process.argv.slice(2);
  const index = args.indexOf("--target");
  return { target: index >= 0 ? args[index + 1] : "local", check: args.includes("--check") };
}

/**
 * Work out every token's value for a target.
 *
 * :param target: The target's site addresses.
 * :return: Token values by name.
 */
function tokens(target) {
  const values = {};
  const huddle = new URL(target.huddle.url);
  for (const [site, info] of Object.entries(SITES)) {
    const base = target[site].url;
    const networkUrl = new URL(info.network, base).href;
    values[`${info.token}_BASE`] = base;
    values[`${info.token}_ORIGIN`] = new URL(base).origin;
    values[`${info.token}_NETWORK_URL`] = networkUrl;
    values[`${info.token}_TOOL`] = safeName(parseExternalAgent(networkUrl, huddle.origin).agentName);
  }
  values.HUDDLE_ORIGIN_LIST = JSON.stringify([huddle.origin]);
  const peers = [...new Set(["ferry", "driftwood", "seasprite"].map((site) => new URL(target[site].url).origin))];
  values.ALLOWED_PEERS = JSON.stringify(peers);
  values.BUILT_AT = new Date().toISOString().slice(0, 10);
  return values;
}

/**
 * Replace every @@TOKEN@@ in the text files under a folder.
 *
 * :param folder: The folder.
 * :param values: Token values.
 */
async function fillTokens(folder, values) {
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
    const file = path.join(entry.parentPath ?? entry.path, entry.name);
    if (!entry.isFile() || !TEXT_FILES.test(entry.name) || file.includes(`${path.sep}runtime${path.sep}`)) {
      continue;
    }
    const text = await readFile(file, "utf8");
    if (!text.includes("@@")) {
      continue;
    }
    const filled = text.replace(/@@([A-Z_]+)@@/g, (match, name) => {
      if (!(name in values)) {
        throw new Error(`${file}: unknown token ${match}`);
      }
      return values[name];
    });
    await writeFile(file, filled);
  }
}

/**
 * Build one site into its output folder.
 *
 * :param site: The site's key.
 * :param out: The output folder.
 * :param values: Token values.
 * :param check: Whether to fail on warnings.
 */
async function buildSite(site, out, values, check) {
  const source = path.join(ROOT, "sites", site);
  await mkdir(out, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (["theme.css", "tests"].includes(entry.name)) {
      continue;
    }
    await cp(path.join(source, entry.name), path.join(out, entry.name), {
      recursive: true,
      filter: (from) => !from.endsWith(`${path.sep}js${path.sep}shared`),
    });
  }
  await rm(path.join(out, "js", "shared"), { recursive: true, force: true });
  await cp(path.join(ROOT, "sites", "_shared"), path.join(out, "js", "shared"), {
    recursive: true,
    filter: (from) => !from.endsWith(".css"),
  });
  await cp(path.join(SKILL, "runtime"), path.join(out, "runtime"), { recursive: true });
  const css = await Promise.all([
    readFile(path.join(source, "theme.css"), "utf8"),
    readFile(path.join(ROOT, "sites", "_shared", "base.css"), "utf8"),
    readFile(path.join(ROOT, "sites", "_shared", "assistant.css"), "utf8"),
  ]);
  await writeFile(path.join(out, "styles.css"), css.join("\n"));
  await fillTokens(out, values);
  const network = SITES[site].network;
  const output = execFileSync(process.execPath, [
    path.join(SKILL, "scripts", "build_network.mjs"),
    path.join(out, `${network}.hocon`),
    "--manifest", path.join(out, "agent-manifest.json"),
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  // Huddle turns the runtime's widget layer (CRUSE) off on purpose: its own page shows
  // every step, and the widget prompt and tool nearly doubled each model request, more
  // than a free AI key allows in a minute. So that one warning is expected.
  const warnings = output.split("\n").filter((line) => line.startsWith("WARNING") && !line.startsWith('WARNING: No "cruse" block.'));
  console.log(`--- ${site} (${network}) → ${path.relative(ROOT, out) || "."}`);
  console.log(output.trim().split("\n").filter((line) => /^(WARNING|ERROR|OK|Wrote)/.test(line)).join("\n"));
  if (check && warnings.length) {
    throw new Error(`${site}: ${warnings.length} build warning(s).`);
  }
}

const { target: name, check } = readArgs();
const targetsFile = process.argv.includes("--targets") ? path.resolve(process.argv[process.argv.indexOf("--targets") + 1]) : path.join(ROOT, "deploy", "targets.json");
const targets = JSON.parse(await readFile(targetsFile, "utf8"));
const target = targets[name];
if (!target) {
  throw new Error(`No target "${name}" in ${path.relative(ROOT, targetsFile)}.`);
}
const values = tokens(target);
const dist = path.join(ROOT, "dist", name);
await rm(dist, { recursive: true, force: true });
// The site at the root (dir "") is built first, so the others nest inside it.
const order = Object.keys(SITES).sort((a, b) => target[a].dir.length - target[b].dir.length);
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
for (const site of order) {
  if (only && !only.includes(site)) {
    continue;
  }
  await buildSite(site, path.join(dist, target[site].dir), values, check);
}
const info = JSON.stringify({ target: name, built: values.BUILT_AT, commit: process.env.GITHUB_SHA || "", sites: Object.fromEntries(Object.keys(SITES).map((site) => [site, target[site].url])) }, null, 2);
await writeFile(path.join(dist, "build-info.json"), info);
// Huddle serves it too, so a test of the live site can find every site's address.
await writeFile(path.join(dist, target.huddle.dir, "build-info.json"), info);
console.log(`Built ${name} into ${path.relative(ROOT, dist)}`);
try {
  await stat(path.join(dist, ".nojekyll"));
} catch {
  await writeFile(path.join(dist, ".nojekyll"), "");
}
