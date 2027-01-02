#!/usr/bin/env node
// Browser test of the whole Huddle flow across the four sites, with a scripted stand-in
// for the AI model (scripted-model.mjs), set in the assistant's settings as a visitor
// would set their own provider.
//
//   node scripts/build.mjs --target local
//   node scripts/serve-local.mjs &           # the four sites on 8080-8083
//   npm install --no-save playwright-core
//   node tests/e2e/run.mjs [--chrome /path/to/chrome] [--headed] [--base URL]
//
// With --base it tests a deployed Huddle instead, and today is not pinned. Sellers on
// Huddle's own origin get no consent card; sellers on their own origins get one each.
//
// It opens Huddle in Chrome, connects the scripted model, then plays the demo:
// plan Friday (the ferry can't seat four), take the suggested Saturday (one friend is
// over budget), send the bids (Driftwood accepts, Sea Sprite counters), lock the deal
// with every friend's approval, and book with all three sellers in their own windows.
// It checks the consent card before every seller contact, the board after each round,
// and that no request to the model ever held a budget.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { startFakeLlm } from "./fake-llm.mjs";
import { ScriptedModel } from "./scripted-model.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BUDGETS = ["7500", "6000", "6800", "9000"];
const args = process.argv.slice(2);
const SHOTS = path.join(ROOT, "test-results", args.includes("--provider") ? `provider-${args[args.indexOf("--provider") + 1]}` : "");
const chromePath = args.includes("--chrome") ? args[args.indexOf("--chrome") + 1] : process.env.CHROME;
const LIVE = args.includes("--base");
const HUDDLE = LIVE ? new URL(args[args.indexOf("--base") + 1]).href : "http://127.0.0.1:8080/";
// Each seller site's folder.
// A live run reads where each seller lives from the deployed build-info.json: below
// Huddle on GitHub Pages, or on its own origin.
const SELLERS = LIVE
  ? await fetch(new URL("build-info.json", HUDDLE)).then((response) => response.json()).then((info) => [info.sites.ferry, info.sites.driftwood, info.sites.seasprite])
  : ["http://127.0.0.1:8081/", "http://127.0.0.1:8082/", "http://127.0.0.1:8083/"];
// Partners on Huddle's own origin get no consent card, as the runtime asks only for
// another origin.
const CROSS_ORIGIN = SELLERS.every((seller) => new URL(seller).origin !== new URL(HUDDLE).origin);
// Locally the scripted model is a provider on 127.0.0.1. A live https page can't reach
// that, so the live run answers the same requests inside the browser instead.
const ROUTER = LIVE ? "https://scripted-model.test/v1" : "http://127.0.0.1:9099/v1";
// --provider google or --provider groq runs the visitor's path with that provider's key:
// the key goes in Huddle's own key box, and the provider's address answers with the
// scripted model, so the run checks Huddle's model choice, its key check and a refused
// key's message for that provider. No real provider is contacted.
const PROVIDERS = {
  google: { host: "https://generativelanguage.googleapis.com/**", key: "AIzaHuddleScriptedTestKey0001", refused: "AIzaHuddleRefusedTestKey0002", models: ["models/gemini-3.8-flash", "models/gemini-3.5-flash-lite"], small: "models/gemini-3.5-flash-lite", name: "Google" },
  groq: { host: "https://api.groq.com/**", key: "gsk_HuddleScriptedTestKey0001", refused: "gsk_HuddleRefusedTestKey0002", models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"], small: "openai/gpt-oss-20b", name: "Groq" },
};
const PROVIDER = args.includes("--provider") ? PROVIDERS[args[args.indexOf("--provider") + 1]] : null;
const { server, model } = LIVE || PROVIDER ? { server: null, model: new ScriptedModel() } : startFakeLlm(9099);
const usedModels = new Set();
await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ headless: !args.includes("--headed"), ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }) });
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
if (LIVE) {
  await context.route("https://scripted-model.test/**", async (route) => {
    const request = route.request();
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (request.url().endsWith("/models")) {
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ data: [{ id: ScriptedModel.MODEL }] }) });
    } else {
      const raw = request.postData() || "{}";
      model.requests.push(raw);
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: ScriptedModel.stream(model.reply(JSON.parse(raw))) });
    }
  });
}
if (PROVIDER) {
  await context.route(PROVIDER.host, async (route) => {
    const request = route.request();
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
    const refused = (request.headers().authorization || "").includes(PROVIDER.refused);
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
    } else if (refused) {
      await route.fulfill({ status: 403, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: { code: 403, message: "Method doesn't allow unregistered callers. Please use an API key.", status: "PERMISSION_DENIED" } }) });
    } else if (request.url().endsWith("/models")) {
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ data: PROVIDER.models.map((id) => ({ id })) }) });
    } else if (request.url().endsWith("/chat/completions")) {
      const raw = request.postData() || "{}";
      const body = JSON.parse(raw);
      usedModels.add(body.model);
      if (JSON.stringify(body.messages).includes("Reply with the word OK.")) {
        await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "OK" } }] }) });
        return;
      }
      if (model.refuseOnce) {
        // A key that worked at the key step can still be refused mid-trip.
        model.refuseOnce = false;
        await route.fulfill({ status: 403, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ error: { code: 403, message: "The free tier is not available for this project.", status: "PERMISSION_DENIED" } }) });
        return;
      }
      model.requests.push(raw);
      await route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: ScriptedModel.stream(model.reply(body)) });
    } else {
      await route.fulfill({ status: 404, headers: cors, body: "" });
    }
  });
}
const page = await context.newPage();
const consoleErrors = [];
// Every request that failed, with its address, so a 404 can be traced to its file.
const failedRequests = [];
context.on("response", (response) => {
  if (response.status() >= 400) {
    failedRequests.push(`${response.status()} ${response.request().method()} ${response.url().split("?")[0]}`);
  }
});
page.on("console", (message) => {
  if (message.type() === "error") {
    consoleErrors.push(`${message.text()} at ${message.location()?.url || "?"}`);
  }
});
// Every request to a seller's origin, in order, with what had been allowed by then.
const sellerContacts = [];
let allowed = 0;
context.on("request", (request) => {
  if (SELLERS.some((seller) => request.url().startsWith(seller))) {
    sellerContacts.push({ url: request.url(), allowedSoFar: allowed });
  }
});

/**
 * Save a screenshot for the run's artifacts.
 *
 * :param name: The file name, without .png.
 */
/**
 * Check that the planner's current step fits the window, action bar included, once the
 * planner is scrolled into view.
 *
 * :param name: The step, for the message.
 */
async function fits(name) {
  const box = await page.evaluate(() => {
    document.querySelector("#app").scrollIntoView({ behavior: "instant", block: "start" });
    const app = document.querySelector("#app").getBoundingClientRect();
    const bar = document.querySelector("#next-card").getBoundingClientRect();
    const over = [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1 && el.getClientRects().length)
      .slice(0, 4).map((el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).split(" ").join(".")}`);
    return { appBottom: app.bottom, barBottom: bar.bottom, height: innerHeight, width: innerWidth, wide: document.documentElement.scrollWidth, over };
  });
  assert.ok(box.barBottom <= box.height + 1 && box.appBottom <= box.height + 1, `the ${name} step runs past the window (${JSON.stringify(box)})`);
  assert.ok(box.wide <= box.width + 1, `the page is wider than the window at the ${name} step (${JSON.stringify(box)})`);
}

async function shot(name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

/**
 * Send one message in the chat and answer every consent card and window prompt it
 * raises until the assistant's turn ends.
 *
 * :param text: The message.
 * :param windows: How many seller booking windows to expect and confirm.
 * :return: The assistant's last reply text.
 */
async function say(text, windows = 0) {
  const answers = "#ns-msgs .ns-msg.bot:not(.ns-turn-status):not(.ns-consent)";
  const before = await page.locator(answers).count();
  await page.fill("#ns-input", text);
  await page.click("#ns-send");
  // Wait for the runtime to start the turn, so an earlier message is never read as the answer.
  await page.waitForSelector("[data-turn-active='true'], #ns-msgs .ns-turn-status", { state: "attached", timeout: 15000 });
  const deadline = Date.now() + 120000;
  let opened = 0;
  for (;;) {
    assert.ok(Date.now() < deadline, `No answer to "${text}" within 120 s`);
    const consent = page.locator("#ns-msgs .ns-consent:not(.ns-action-window) .ns-consent-actions button[data-d='allow']").first();
    if (await consent.count()) {
      allowed += 1;
      await consent.click();
      continue;
    }
    const open = page.locator("#ns-msgs .ns-action-window .ns-consent-actions button[data-d='open']").first();
    if (await open.count()) {
      const popupPromise = context.waitForEvent("page");
      await open.click();
      const popup = await popupPromise;
      await popup.waitForSelector("#book-name", { timeout: 30000 });
      await popup.screenshot({ path: path.join(SHOTS, `booking-window-${opened + 1}.png`) });
      await popup.fill("#book-name", "Asha Rao");
      await popup.fill("#book-email", "asha@example.com");
      await popup.click("form button[type='submit']");
      opened += 1;
      continue;
    }
    const dialog = page.locator("dialog.assistant-review[open]");
    if (await dialog.count()) {
      await shot("lock-dialog");
      for (const box of await dialog.locator(".approvals input[type='checkbox']").all()) {
        await box.check();
      }
      await dialog.locator("button", { hasText: "Lock the deal" }).click();
      continue;
    }
    const running = await page.locator("[data-turn-active='true'], #ns-msgs .ns-turn-status").count();
    const replies = await page.locator(answers).count();
    if (!running && replies > before) {
      break;
    }
    await page.waitForTimeout(300);
  }
  assert.equal(opened, windows, `expected ${windows} booking windows for "${text}"`);
  return (await page.locator(answers).last().innerText()).trim();
}

try {
  // The local run pins today, so the demo's dates are fixed whatever day CI runs. The
  // story's prices only depend on weekdays, so a live run checks the same totals.
  if (!LIVE) {
    await page.addInitScript(() => {
      globalThis.HUDDLE_TODAY = "2027-01-11";
    });
    await context.addInitScript(() => {
      globalThis.HUDDLE_TODAY = "2027-01-11";
    });
  }
  await page.goto(HUDDLE);
  await page.waitForSelector("#friends .friend", { state: "attached" });
  assert.equal(await page.locator("#friends .friend").count(), 4);
  const pageText = await page.locator("main").innerText();
  for (const budget of ["7,500", "6,000", "6,800", "9,000", ...BUDGETS]) {
    assert.ok(!pageText.includes(budget), `the page shows a budget: ${budget}`);
  }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOTS, "00-first-screen.png") });
  await page.waitForTimeout(7000);
  await page.screenshot({ path: path.join(SHOTS, "00b-hero-demo.png") });
  await shot("01-start");
  await page.waitForFunction(() => document.querySelector("#next-title")?.textContent === "Connect an AI model", null, { timeout: 30000 });
  assert.ok(await page.locator(".screen-key").isVisible(), "the first step asks for a key");
  await fits("key");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "01a-key.png") });

  if (PROVIDER) {
    // A key the provider refuses stays on the key step, with the provider's reason.
    await page.fill("#quick-key", PROVIDER.refused);
    await page.click("#key-form button[type='submit']");
    await page.waitForFunction((name) => (document.querySelector("#key-error")?.textContent || "").startsWith(`${name} refused this key (403)`), PROVIDER.name, { timeout: 30000 });
    assert.ok(await page.locator(".screen-key").isVisible(), "a refused key stays on the key step");
    await page.locator("#app").screenshot({ path: path.join(SHOTS, "01b-key-refused.png") });
    // A working key connects with the provider's small model, and the page reloads.
    await page.fill("#quick-key", PROVIDER.key);
    await Promise.all([page.waitForNavigation({ timeout: 30000 }), page.click("#key-form button[type='submit']")]);
    await page.waitForSelector("#friends .friend", { state: "attached" });
  } else {
    // Point the assistant at the scripted model, as a visitor would set their provider.
    await page.locator("details.ns-settings").evaluate((details) => {
      details.open = true;
    });
    await page.locator("details.ns-settings-advanced").evaluate((details) => {
      details.open = true;
    });
    await page.fill("#ns-router", ROUTER);
    await page.fill("#ns-model", ScriptedModel.MODEL);
    await page.fill("#ns-key", "test-key-not-real");
    await page.click("#ns-apply");
  }
  await page.waitForFunction(() => !document.querySelector(".ns-llmbadge.error"), null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  assert.equal(sellerContacts.length, 0, "no seller site is contacted before the visitor allows it");

  await page.waitForFunction(() => document.querySelector("#next-title")?.textContent === "Plan the weekend", null, { timeout: 15000 });
  assert.ok(await page.locator(".screen-crew").isVisible(), "after the key, the crew comes next");
  await fits("crew");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "01c-crew.png") });
  if (PROVIDER) {
    // A key refused before any offer goes back to the key step, with the provider's reason.
    model.refuseOnce = true;
    await page.click("#next-action button >> nth=0");
    await page.waitForFunction((name) => (document.querySelector("#key-error")?.textContent || "").startsWith(`${name} refused this key (403)`), PROVIDER.name, { timeout: 30000 });
    assert.ok(await page.locator("#key-error").isVisible(), "the key step shows why the key was refused");
    assert.match(await page.locator("#key-error").innerText(), /free tier is not available/);
    await page.waitForFunction(() => document.querySelector(".screen-key")?.checkVisibility(), null, { timeout: 10000 });
    await page.locator("#app").screenshot({ path: path.join(SHOTS, "01d-refused-mid-trip.png") });
    await page.fill("#quick-key", PROVIDER.key);
    await Promise.all([page.waitForNavigation({ timeout: 30000 }), page.click("#key-form button[type='submit']")]);
    await page.waitForSelector("#friends .friend", { state: "attached" });
    await page.waitForFunction(() => document.querySelector("#next-title")?.textContent === "Plan the weekend", null, { timeout: 15000 });
  }
  const first = await say("Plan our Lantern Isle weekend, this Friday to Sunday.");
  assert.match(first, /Lantern Ferry/);
  assert.match(first, /Sat/);
  if (CROSS_ORIGIN) {
    assert.equal(allowed, 3, "one consent card per seller");
    assert.ok(sellerContacts.every((contact) => contact.allowedSoFar > 0), "every seller request came after a consent");
  }
  await page.waitForSelector(".round-unavailable");
  await shot("02-round1-unavailable");
  await fits("plan");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "02a-plan.png") });

  const second = await say("Yes, try the dates the arbiter suggested.");
  assert.match(second, /over one friend's budget/);
  await page.waitForSelector(".round-over_budget");
  await shot("03-round2-over-budget");

  const third = await say("Go ahead and send the bids.");
  assert.match(third, /Deal ready/);
  await page.waitForSelector(".deal");
  const board = await page.locator("#board").innerText();
  assert.match(board, /Bid accepted/);
  assert.match(board, /Counter-offer/);
  await shot("04-deal-ready");
  await page.waitForFunction(() => document.querySelector("#next-title")?.textContent === "Everyone approves the deal", null, { timeout: 15000 });
  await fits("deal");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "04a-deal.png") });

  const fourth = await say("Lock the deal.");
  assert.match(fourth, /HUD-[0-9A-Z]{4}/);
  await page.waitForSelector(".deal.locked");
  await shot("05-locked");

  const fifth = await say("Book everything for us.", 3);
  assert.match(fifth, /LF-[0-9A-Z]{4}/);
  assert.match(fifth, /DS-[0-9A-Z]{4}/);
  assert.match(fifth, /SS-[0-9A-Z]{4}/);
  await shot("06-booked");
  await page.waitForFunction(() => document.querySelector("#app")?.dataset.screen === "book", null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("#book-title")?.textContent.startsWith("BOOKED"), null, { timeout: 15000 });
  await fits("book");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "06a-book.png") });

  // The group photo becomes a postcard, kept on this device.
  await page.click("#stepper [data-step='photo'] button");
  await page.waitForSelector(".screen-photo:not([hidden])");
  const photo = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const draw = canvas.getContext("2d");
    const sky = draw.createLinearGradient(0, 0, 0, 600);
    sky.addColorStop(0, "#ffb36b");
    sky.addColorStop(1, "#2f7f86");
    draw.fillStyle = sky;
    draw.fillRect(0, 0, 800, 600);
    draw.fillStyle = "#111";
    for (const [x, h] of [[180, 230], [320, 260], [460, 240], [600, 220]]) {
      draw.beginPath();
      draw.arc(x, 600 - h, 46, 0, Math.PI * 2);
      draw.fill();
      draw.fillRect(x - 60, 640 - h, 120, h);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles("#photo-input", { name: "group.png", mimeType: "image/png", buffer: Buffer.from(photo, "base64") });
  await page.waitForSelector("#postcard-photo img");
  assert.match(await page.locator("#postcard-meta").innerText(), /FRIENDS/);
  const download = page.waitForEvent("download");
  await page.click("#photo-save");
  assert.equal((await download).suggestedFilename(), "huddle-postcard.png");
  await fits("photo");
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "06b-photo.png") });

  // The same steps on a phone and on a short laptop screen.
  for (const [label, size] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 720 }]]) {
    await page.setViewportSize(size);
    for (const step of ["crew", "plan", "deal", "book", "photo"]) {
      await page.click(`#stepper [data-step='${step}'] button`);
      await page.waitForTimeout(400);
      await fits(`${label} ${step}`);
      await page.screenshot({ path: path.join(SHOTS, `m-${label}-${step}.png`) });
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: path.join(SHOTS, `m-${label}-hero.png`) });
  }
  await page.setViewportSize({ width: 1400, height: 1000 });

  // Each seller's own page shows the booking, made in its own window.
  for (const [index, address] of SELLERS.entries()) {
    const seller = await context.newPage();
    await seller.goto(address);
    await seller.waitForSelector("#bookings-list li");
    assert.match(await seller.locator("#bookings-list").innerText(), /(LF|DS|SS)-[0-9A-Z]{4}/);
    await seller.screenshot({ path: path.join(SHOTS, `seller-${index + 1}.png`), fullPage: true });
    await seller.close();
  }

  // The privacy ledger listed every model request and found no budget in any.
  assert.equal((await page.locator("#ledger-leaks").innerText()).trim(), "0", "the privacy ledger found a budget");
  assert.ok(Number(await page.locator("#ledger-messages").innerText()) >= 10, "the privacy ledger listed the model requests");
  await page.locator("#ledger details").evaluate((details) => {
    details.open = true;
  });
  await page.locator("#ledger").screenshot({ path: path.join(SHOTS, "07-privacy-ledger.png") });
  await page.locator("#wire").screenshot({ path: path.join(SHOTS, "08-live-wire.png") });

  // The agent details window that the console opens is readable: its instructions have
  // enough contrast with their background.
  await page.locator("#agent-app .ns-anode").first().click();
  await page.waitForSelector("#ns-modal:not([hidden])");
  const contrast = await page.evaluate(() => {
    const rgb = (text) => text.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => {
      const [R, G, B] = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * R + 0.7152 * G + 0.0722 * B;
    };
    const ratio = (el) => {
      const style = getComputedStyle(el);
      const [a, b] = [lum(rgb(style.color)), lum(rgb(style.backgroundColor))].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    };
    const pre = document.querySelector("#ns-modal-card pre");
    return { card: ratio(document.querySelector("#ns-modal-card")), pre: pre ? ratio(pre) : 21 };
  });
  assert.ok(contrast.card >= 4.5 && contrast.pre >= 4.5, `the agent details window is hard to read: ${JSON.stringify(contrast)}`);
  await page.locator("#ns-modal-card").screenshot({ path: path.join(SHOTS, "08b-agent-details.png") });
  await page.click("#ns-modal-card .ns-modal-close");

  // A real group: the organizer starts one, a friend seals a brief on their own page
  // from the invite, and the sealed link brings it into the organizer's group.
  await page.click("#stepper [data-step='crew'] button");
  await page.click("[data-group-tab='own']");
  await page.waitForSelector("dialog.brief-dialog[open]");
  await page.fill("#brief-name", "Tanvi");
  await page.fill("#brief-budget", "8800");
  await page.click("dialog.brief-dialog button[type='submit']");
  await page.waitForSelector("#own-tools:not([hidden])");
  const invite = (await page.locator("#invite-link").innerText()).trim();
  assert.match(invite, /brief\.html#join=/);
  const friend = await context.newPage();
  await friend.goto(invite);
  await friend.fill("#b-name", "Priya");
  await friend.fill("#b-budget", "7100");
  await friend.click("#b-seal");
  await friend.waitForSelector("#brief-sealed:not([hidden])");
  const sealedLink = (await friend.locator("#sealed-link").innerText()).trim();
  assert.ok(!sealedLink.includes("7100") && !sealedLink.includes("Priya"), "the sealed link shows the budget or the name");
  await friend.screenshot({ path: path.join(SHOTS, "09-friend-sealed.png"), fullPage: true });
  await friend.close();
  await page.goto(sealedLink);
  await page.waitForFunction(() => document.querySelectorAll("#friends .friend:not(.waiting)").length === 2, null, { timeout: 15000 });
  const group = await page.locator("#friends").innerText();
  assert.match(group, /Priya/i);
  assert.ok(!(await page.locator("main").innerText()).includes("7,100") && !(await page.locator("main").innerText()).includes("7100"), "the page shows a sealed budget");
  const crewStep = page.locator("#stepper [data-step='crew'] button");
  if (!(await page.locator(".screen-crew").isVisible()) && (await crewStep.isEnabled())) {
    await crewStep.click();
  }
  await page.locator("#app").screenshot({ path: path.join(SHOTS, "10-own-group.png") });

  // No model request ever held a budget.
  for (const raw of model.requests) {
    for (const budget of [...BUDGETS, "7,500", "6,000", "6,800", "9,000"]) {
      assert.ok(!new RegExp(`[^0-9,]${budget}[^0-9,]`).test(raw), `a model request held budget ${budget}`);
    }
  }
  assert.ok(model.requests.length > 10, "the scripted model answered the turns");
  if (!LIVE && !PROVIDER) {
    assert.equal(model.limited, 1, "the scripted provider turned one request away with 429");
  }
  if (PROVIDER) {
    assert.deepEqual([...usedModels], [PROVIDER.small], `every request used ${PROVIDER.name}'s small model`);
  }
  const sellerRuns = model.requests.filter((raw) => !raw.includes("planner on the Huddle website")).length;
  console.log(`E2E PASS on ${HUDDLE}${PROVIDER ? ` with a ${PROVIDER.name} key` : ""}: ${model.requests.length} model requests (${sellerRuns} by seller desks), ${allowed} consents, 3 bookings.`);
  // How big each model request is, to keep a round within a free key's limits.
  const sizes = model.requests.map((raw) => {
    let body = {};
    try {
      body = JSON.parse(raw);
    } catch {
      return { agent: "?", chars: raw.length, unparsed: raw.slice(0, 200) };
    }
    const system = body.messages?.find((message) => message.role === "system")?.content || "";
    return {
      agent: /planner on the Huddle/.test(system) ? "huddle" : (system.match(/on the (.+?) website/) || [])[1] || "?",
      chars: raw.length,
      systemChars: String(system).length,
      toolsChars: JSON.stringify(body.tools || []).length,
      messages: body.messages?.length || 0,
      tools: (body.tools || []).map((tool) => tool.function?.name),
    };
  });
  await writeFile(path.join(SHOTS, "requests.json"), JSON.stringify(sizes, null, 2));
  await writeFile(path.join(SHOTS, "request-sample.json"), model.requests[0] || "");
  await writeFile(path.join(SHOTS, "request-sample-seller.json"), model.requests.find((raw) => !raw.includes("planner on the Huddle")) || "");
  await writeFile(path.join(SHOTS, "summary.json"), JSON.stringify({ result: "PASS", modelRequests: model.requests.length, consents: allowed, consoleErrors, failedRequests }, null, 2));
} catch (error) {
  await shot("failure").catch(() => {});
  await writeFile(path.join(SHOTS, "chat.txt"), await page.locator("#ns-msgs").innerText().catch(() => "")).catch(() => {});
  console.error("E2E FAIL:", error);
  console.error("Console errors:", consoleErrors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
  server?.close();
}
