#!/usr/bin/env node
// Puts the three seller sites on Vercel, one project each, so each seller has its own
// origin and Huddle's visitors see a consent card before Huddle contacts it. Huddle
// itself stays on GitHub Pages. Runs in CI with the VERCEL_TOKEN repository secret.
//
//   node scripts/vercel.mjs targets deploy/targets.web.json
//       Make the projects if needed, find each one's production address, and write a
//       "web" target with those addresses.
//   node scripts/vercel.mjs deploy dist/web
//       Deploy each seller's built folder to its project's production address.
//
// The token is read from the environment and only ever sent to api.vercel.com.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const API = "https://api.vercel.com";
const TOKEN = process.env.VERCEL_TOKEN || "";
/** Each seller site: its Vercel project name and its folder in the build. */
const SELLERS = {
  ferry: { project: "huddle-lantern-ferry", dir: "ferry" },
  driftwood: { project: "huddle-driftwood-stays", dir: "driftwood" },
  seasprite: { project: "huddle-sea-sprite", dir: "seasprite" },
};
const HUDDLE = { url: "https://thetanishgarg.github.io/huddle/", dir: "huddle" };
/** Every file is public and static, so other sites and the runtime may read any of them. */
const VERCEL_JSON = {
  cleanUrls: false,
  trailingSlash: false,
  headers: [
    { source: "/(.*)", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
    { source: "/runtime/sandbox-worker.js", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'" }] },
  ],
};

/**
 * Call the Vercel API.
 *
 * :param method: The HTTP method.
 * :param route: The path, such as /v9/projects/name.
 * :param team: The team id to act in, or "".
 * :param body: A JSON body, or undefined.
 * :return: {status, json}.
 */
async function api(method, route, team, body) {
  const url = new URL(route, API);
  if (team) {
    url.searchParams.set("teamId", team);
  }
  const response = await fetch(url, { method: method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json: json };
}

/**
 * The account to act in: the user's default team on newer accounts, else the user.
 *
 * :return: {owner, team}: the id the CLI calls the org, and the team id for the API.
 */
async function account() {
  const me = await api("GET", "/v2/user", "");
  if (me.status !== 200) {
    throw new Error(`Vercel refused the token (HTTP ${me.status}). Check the VERCEL_TOKEN secret.`);
  }
  const team = me.json.user.defaultTeamId || "";
  return { owner: team || me.json.user.id, team: team };
}

/**
 * Find a project, or make it.
 *
 * :param name: The project name.
 * :param team: The team id, or "".
 * :return: The project.
 */
async function project(name, team) {
  const found = await api("GET", `/v9/projects/${name}`, team);
  if (found.status === 200) {
    return found.json;
  }
  const made = await api("POST", "/v11/projects", team, { name: name, framework: null });
  if (made.status !== 200 && made.status !== 201) {
    throw new Error(`Could not make the Vercel project ${name}: ${JSON.stringify(made.json.error || made.json)}`);
  }
  return made.json;
}

/**
 * Deploy a folder to a project's production address with the Vercel CLI.
 *
 * :param folder: The folder.
 * :param owner: The account id.
 * :param projectId: The project id.
 */
function deployFolder(folder, owner, projectId) {
  execFileSync("npx", ["--yes", "vercel@latest", "deploy", folder, "--prod", "--yes", "--token", TOKEN], {
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, VERCEL_ORG_ID: owner, VERCEL_PROJECT_ID: projectId, VERCEL_TELEMETRY_DISABLED: "1" },
  });
}

/**
 * The project's production address on vercel.app. A new project gets it with its first
 * production deployment, so this deploys a placeholder page when there is none yet.
 *
 * :param info: The project.
 * :param owner: The account id.
 * :param team: The team id, or "".
 * :return: The address, ending in a slash.
 */
async function address(info, owner, team) {
  const find = async () => {
    const domains = await api("GET", `/v9/projects/${info.id}/domains`, team);
    const own = (domains.json.domains || []).map((domain) => domain.name).filter((name) => name.endsWith(".vercel.app")).sort((a, b) => a.length - b.length);
    return own[0] || "";
  };
  let domain = await find();
  if (!domain) {
    const folder = path.join("dist", "vercel-placeholder", info.name);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "index.html"), "<!doctype html><title>Coming soon</title><p>This Huddle seller site is being deployed.</p>");
    deployFolder(folder, owner, info.id);
    domain = await find();
  }
  if (!domain) {
    throw new Error(`Vercel gave ${info.name} no vercel.app address.`);
  }
  return `https://${domain}/`;
}

const [command, where] = process.argv.slice(2);
if (!TOKEN) {
  throw new Error("Set VERCEL_TOKEN.");
}
const { owner, team } = await account();
if (command === "targets") {
  const target = { huddle: HUDDLE };
  for (const [site, seller] of Object.entries(SELLERS)) {
    const info = await project(seller.project, team);
    target[site] = { url: await address(info, owner, team), dir: seller.dir };
    console.log(`${site}: ${target[site].url}`);
  }
  await writeFile(where, JSON.stringify({ web: target }, null, 2));
} else if (command === "deploy") {
  for (const [site, seller] of Object.entries(SELLERS)) {
    const info = await project(seller.project, team);
    const folder = path.join(where, seller.dir);
    await writeFile(path.join(folder, "vercel.json"), JSON.stringify(VERCEL_JSON, null, 2));
    console.log(`Deploying ${site} from ${folder}`);
    deployFolder(folder, owner, info.id);
  }
} else {
  throw new Error("Use: node scripts/vercel.mjs targets <file> | deploy <dist folder>");
}
