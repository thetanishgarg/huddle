// The built networks, manifests and actions, checked with the real browser runtime in
// Node, and Huddle's front agent driven through a round with a scripted model.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { DIST, OfferCode, TODAY, ledgers, load, quoteAll } from "./helpers.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const { ActionRegistry } = await load("huddle", "runtime/actions.js");
const { AgentNetwork, validateNetwork } = await load("huddle", "runtime/kernel.js");
const { buildToolTable, dispatchToolCall, runAgent } = await load("huddle", "runtime/runner.js");
const { TraceBus } = await load("huddle", "runtime/trace.js");

const SITES = {
  huddle: { network: "huddle", base: "http://127.0.0.1:8080" },
  ferry: { network: "lantern_ferry", base: "http://127.0.0.1:8081" },
  driftwood: { network: "driftwood_stays", base: "http://127.0.0.1:8082" },
  seasprite: { network: "sea_sprite", base: "http://127.0.0.1:8083" },
};
const CALL_BUDGET = 16000;

/**
 * Read a built site's files and register its page and bridge actions.
 *
 * :param site: The site key.
 * :return: {config, manifest, network, registry, bridge}.
 */
async function site(site) {
  const info = SITES[site];
  const folder = path.join(DIST, site);
  const config = JSON.parse(await readFile(path.join(folder, `${info.network}.network.json`), "utf8"));
  const manifest = JSON.parse(await readFile(path.join(folder, "agent-manifest.json"), "utf8"));
  const registry = new ActionRegistry();
  const scope = { base: info.base, network: info.network };
  await (await load(site, "site-actions.js")).registerActions({ register: registry.register.bind(registry, scope) });
  const bridge = new ActionRegistry();
  await (await load(site, "bridge/bridge-actions.js")).registerActions({ register: bridge.register.bind(bridge, scope) });
  return { config, manifest, network: new AgentNetwork(config, info.network), registry, bridge };
}

/**
 * The runner context the engine would build for the visitor's page.
 *
 * :param loaded: The result of site().
 * :param model: The scripted model.
 * :param confirm: The confirmation callback.
 * :param base: The page's origin.
 * :return: The context.
 */
function context(loaded, model, confirm, base) {
  return {
    network: loaded.network,
    manifest: loaded.manifest,
    actions: loaded.registry,
    baseOrigin: base,
    displayOrigin: new URL(base).host,
    trace: new TraceBus(),
    isTop: true,
    frontMan: loaded.network.findFrontMan(),
    history: [],
    llm: model,
    confirmWebsiteActions: confirm,
  };
}

for (const key of Object.keys(SITES)) {
  test(`${key}: the network passes the runtime's validation and matches its manifest`, async () => {
    const loaded = await site(key);
    assert.deepEqual(validateNetwork(loaded.network).errors, []);
    const entry = loaded.manifest.networks[0];
    assert.equal(entry.name, SITES[key].network);
    assert.equal(loaded.network.findFrontMan(), entry.front_man);
    assert.deepEqual(entry.sample_queries, loaded.config.metadata.sample_queries);
    const names = new Set([...loaded.registry.entries.values(), ...loaded.bridge.entries.values()].map((action) => action.name));
    assert.deepEqual([...names].sort(), [...loaded.manifest.actions.agentTools].sort(), "every agentTools name is registered on the page or the bridge");
    for (const action of loaded.registry.entries.values()) {
      assert.equal(action.availability, "local-only");
    }
    for (const action of loaded.bridge.entries.values()) {
      assert.equal(action.availability, "bridge");
      if (action.effect !== "read") {
        assert.ok(!action.callerOrigins.includes("*"), `${action.name}: a shared write never allows every site`);
      }
    }
    const spec = loaded.network.getAgentSpec(entry.front_man);
    for (const tool of spec.tools.filter((name) => name.startsWith("website_"))) {
      assert.ok(loaded.manifest.actions.agentTools.includes(tool.slice(8)), tool);
    }
  });

  test(`${key}: one model call fits the ${CALL_BUDGET}-character budget`, async () => {
    const loaded = await site(key);
    const model = new ScriptedModel([{ text: "Hello." }]);
    await runAgent(context(loaded, model, async () => true, SITES[key].base), loaded.network.findFrontMan(), "Hello", null, []);
    const sent = model.calls[0];
    const size = sent.messages[0].content.length + JSON.stringify(sent.tools).length;
    assert.ok(size <= CALL_BUDGET, `${size} characters`);
  });
}

test("huddle: the front agent never passes private context to anyone", async () => {
  const loaded = await site("huddle");
  const spec = loaded.network.getAgentSpec("huddle_planner");
  assert.equal(spec.allow.to_downstream.sly_data, false);
  assert.equal(spec.allow.to_upstream.sly_data, false);
  assert.equal(spec.allow.from_downstream.sly_data, false);
});

test("huddle: the front agent is offered the three seller sites as partner tools", async () => {
  const loaded = await site("huddle");
  const ctx = context(loaded, new ScriptedModel([]), async () => true, SITES.huddle.base);
  const table = await buildToolTable(ctx, loaded.network.getAgentSpec("huddle_planner"), [], null);
  for (const name of ["lantern_ferry", "driftwood_stays", "sea_sprite", "website_plan_round", "website_settle_trip", "website_lock_trip", "website_get_huddle_state"]) {
    assert.ok(table.toolByName.has(name), name);
  }
  assert.equal(table.toolByName.get("lantern_ferry").kind, "remote");
});

test("huddle: a scripted round runs through the runtime, and no budget reaches the model", async () => {
  const loaded = await site("huddle");
  const { App } = await load("huddle", "js/huddle-page.js");
  const { Arbiter } = await load("huddle", "js/arbiter.js");
  App.page.resetRounds();
  const plan = Arbiter.planRound(App.page.vault, { start: "coming_saturday", nights: 2 }, TODAY);
  const codes = Object.values(quoteAll(plan, ledgers())).map((quote) => quote.offerCode);
  const model = new ScriptedModel([
    { tool: "website_get_huddle_state", arguments: {} },
    { tool: "website_plan_round", arguments: { start_date: "coming_saturday", nights: 2 } },
    { tool: "website_settle_trip", arguments: { offer_codes: codes } },
    { text: "Over one friend's budget, so Huddle will bid." },
  ]);
  const result = await runAgent(context(loaded, model, async () => true, SITES.huddle.base), "huddle_planner", "Plan this Saturday to Monday.", null, []);
  assert.match(result.text, /bid/);
  const planned = model.toolResults(2)[1];
  assert.equal(planned.status, "succeeded");
  assert.deepEqual(planned.result.requests.map((request) => request.tool), ["lantern_ferry", "driftwood_stays", "sea_sprite"]);
  const settled = model.toolResults(3)[2];
  assert.equal(settled.result.status, "over_budget");
  assert.equal(settled.result.requests.length, 2);
  const everything = JSON.stringify(model.calls);
  for (const brief of App.page.vault) {
    for (const form of [String(brief.budget), brief.budget.toLocaleString("en-IN")]) {
      assert.ok(!new RegExp(`[^0-9,]${form}[^0-9,]`).test(everything), `budget ${form} reached the model`);
    }
  }
});

test("huddle: locking needs a deal, asks first, and a decline changes nothing", async () => {
  const loaded = await site("huddle");
  const { App } = await load("huddle", "js/huddle-page.js");
  App.page.resetRounds();
  const ctx = context(loaded, new ScriptedModel([]), async () => false, SITES.huddle.base);
  const table = await buildToolTable(ctx, loaded.network.getAgentSpec("huddle_planner"), [], null);
  const lock = table.toolByName.get("website_lock_trip");
  const refused = await dispatchToolCall(ctx, lock, {}, null, []);
  assert.equal(refused.status, "cancelled", "the decline comes first; nothing ran");
  assert.equal(App.page.lockTrip().ok, false, "no deal is ready to lock");

  // Reach a deal: Saturday, bids, Driftwood accepts and Sea Sprite counters.
  const { StayRules } = await load("driftwood", "js/stay-rules.js");
  const { FleetRules } = await load("seasprite", "js/fleet-rules.js");
  App.page.planRound({ start_date: "coming_saturday", nights: 2 });
  const round = App.page.current();
  const books = ledgers();
  const quotes = quoteAll({ trip: round.trip, list: round.list }, books);
  const bids = App.page.settle({ offer_codes: Object.values(quotes).map((quote) => quote.offerCode) });
  const stay = StayRules.quote({ ...StayRules.requestOf(OfferCode.decode(quotes.stay.offerCode)), bidTotal: Number(/bid ₹([\d,]+)/.exec(bids.bids[0])[1].replaceAll(",", "")) }, books.stay);
  const wheels = FleetRules.quote({ ...FleetRules.requestOf(OfferCode.decode(quotes.wheels.offerCode)), bidTotal: Number(/bid ₹([\d,]+)/.exec(bids.bids[1])[1].replaceAll(",", "")) }, books.wheels);
  // A seller's reply text, not just its code, is accepted: the page finds the code in it.
  const deal = App.page.settle({ offer_codes: [`Accepted: ${stay.offerCode}`, wheels.offerCode] });
  assert.equal(deal.status, "deal_ready");

  const before = JSON.stringify(App.page.getState());
  const declined = await dispatchToolCall(ctx, lock, {}, null, []);
  assert.equal(declined.status, "cancelled");
  assert.equal(JSON.stringify(App.page.getState()), before);

  const approving = context(loaded, new ScriptedModel([]), async () => true, SITES.huddle.base);
  const locked = await dispatchToolCall(approving, lock, {}, null, []);
  assert.equal(locked.status, "succeeded");
  assert.equal(locked.result.ok, true);
  assert.match(locked.result.reference, /^HUD-[0-9A-Z]{4}$/);
  assert.equal(locked.result.requests.length, 3);
  assert.ok(locked.result.requests.every((request) => request.request.startsWith("Book offer HUD1-")));
});

test("huddle: the bridge settles a caller's group from private context only", async () => {
  const loaded = await site("huddle");
  const { HuddlePage } = await load("huddle", "js/huddle-page.js");
  const { Arbiter } = await load("huddle", "js/arbiter.js");
  const briefs = HuddlePage.sampleGroup(TODAY);
  const plan = Arbiter.planRound(briefs, { start: "coming_saturday", nights: 2 }, TODAY);
  const codes = Object.values(quoteAll(plan, ledgers())).map((quote) => quote.offerCode);
  const settle = [...loaded.bridge.entries.values()].find((action) => action.name === "settle_trip");
  assert.deepEqual(settle.slyData.reads, ["group_briefs"]);
  const without = await settle.execute({ offer_codes: codes }, { slyData: {} });
  assert.equal(without.ok, false);
  assert.match(without.reason, /group_briefs/);
  const withBriefs = await settle.execute({ offer_codes: codes }, { slyData: { group_briefs: briefs } });
  assert.equal(withBriefs.status, "over_budget");
});
