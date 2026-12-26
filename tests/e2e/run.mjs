#!/usr/bin/env node
// Browser test of the whole Huddle flow across the four sites, with the fake LLM.
//
//   node scripts/build.mjs --target local
//   node scripts/serve-local.mjs &           # the four sites on 8080-8083
//   npm install --no-save playwright-core
//   node tests/e2e/run.mjs [--chrome /path/to/chrome] [--headed]
//
// It opens Huddle in Chrome, points the assistant at the fake LLM, then plays the demo:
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHOTS = path.join(ROOT, "test-results");
const HUDDLE = "http://127.0.0.1:8080/";
const SELLER_ORIGINS = ["http://127.0.0.1:8081", "http://127.0.0.1:8082", "http://127.0.0.1:8083"];
const BUDGETS = ["7500", "6000", "6800", "9000"];
const args = process.argv.slice(2);
const chromePath = args.includes("--chrome") ? args[args.indexOf("--chrome") + 1] : process.env.CHROME;

const { server, model } = startFakeLlm(9099);
await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ headless: !args.includes("--headed"), ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }) });
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") {
    consoleErrors.push(message.text());
  }
});
// Every request to a seller's origin, in order, with what had been allowed by then.
const sellerContacts = [];
let allowed = 0;
context.on("request", (request) => {
  const origin = new URL(request.url()).origin;
  if (SELLER_ORIGINS.includes(origin)) {
    sellerContacts.push({ url: request.url(), allowedSoFar: allowed });
  }
});

/**
 * Save a screenshot for the run's artifacts.
 *
 * :param name: The file name, without .png.
 */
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
  // The page pins today, so the demo's dates are fixed whatever day CI runs.
  await page.addInitScript(() => {
    globalThis.HUDDLE_TODAY = "2027-01-11";
  });
  await context.addInitScript(() => {
    globalThis.HUDDLE_TODAY = "2027-01-11";
  });
  await page.goto(HUDDLE);
  await page.waitForSelector("#friends .friend");
  assert.equal(await page.locator("#friends .friend").count(), 4);
  const pageText = await page.locator("main").innerText();
  for (const budget of ["7,500", "6,000", "6,800", "9,000", ...BUDGETS]) {
    assert.ok(!pageText.includes(budget), `the page shows a budget: ${budget}`);
  }
  await shot("01-start");

  // Point the assistant at the fake provider, as a visitor would in the settings.
  await page.locator("details.ns-settings").evaluate((details) => {
    details.open = true;
  });
  await page.locator("details.ns-settings-advanced").evaluate((details) => {
    details.open = true;
  });
  await page.fill("#ns-router", "http://127.0.0.1:9099/v1");
  await page.fill("#ns-model", "fake-model");
  await page.fill("#ns-key", "test-key-not-real");
  await page.click("#ns-apply");
  await page.waitForFunction(() => !document.querySelector(".ns-llmbadge.error"), null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  assert.equal(sellerContacts.length, 0, "no seller site is contacted before the visitor allows it");

  const first = await say("Plan our Lantern Isle weekend, this Friday to Sunday.");
  assert.match(first, /Lantern Ferry/);
  assert.match(first, /Sat/);
  assert.equal(allowed, 3, "one consent card per seller");
  assert.ok(sellerContacts.every((contact) => contact.allowedSoFar > 0), "every seller request came after a consent");
  await page.waitForSelector(".round-unavailable");
  await shot("02-round1-unavailable");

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

  const fourth = await say("Lock the deal.");
  assert.match(fourth, /HUD-[0-9A-Z]{4}/);
  await page.waitForSelector(".deal.locked");
  await shot("05-locked");

  const fifth = await say("Book everything for us.", 3);
  assert.match(fifth, /LF-[0-9A-Z]{4}/);
  assert.match(fifth, /DS-[0-9A-Z]{4}/);
  assert.match(fifth, /SS-[0-9A-Z]{4}/);
  await shot("06-booked");

  // Each seller's own page shows the booking, made in its own window.
  for (const origin of SELLER_ORIGINS) {
    const seller = await context.newPage();
    await seller.goto(`${origin}/`);
    await seller.waitForSelector("#bookings-list li");
    assert.match(await seller.locator("#bookings-list").innerText(), /(LF|DS|SS)-[0-9A-Z]{4}/);
    await seller.screenshot({ path: path.join(SHOTS, `seller-${new URL(origin).port}.png`), fullPage: true });
    await seller.close();
  }

  // No model request ever held a budget.
  for (const raw of model.requests) {
    for (const budget of [...BUDGETS, "7,500", "6,000", "6,800", "9,000"]) {
      assert.ok(!new RegExp(`[^0-9,]${budget}[^0-9,]`).test(raw), `a model request held budget ${budget}`);
    }
  }
  const sellerRuns = model.requests.filter((raw) => !raw.includes("planner on the Huddle website")).length;
  console.log(`E2E PASS: ${model.requests.length} model requests (${sellerRuns} by seller desks), ${allowed} consents, 3 bookings.`);
  await writeFile(path.join(SHOTS, "summary.json"), JSON.stringify({ result: "PASS", modelRequests: model.requests.length, consents: allowed, consoleErrors }, null, 2));
} catch (error) {
  await shot("failure").catch(() => {});
  await writeFile(path.join(SHOTS, "chat.txt"), await page.locator("#ns-msgs").innerText().catch(() => "")).catch(() => {});
  console.error("E2E FAIL:", error);
  console.error("Console errors:", consoleErrors.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
