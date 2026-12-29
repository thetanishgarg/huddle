// Mounts Huddle's assistant in the page, with the lock dialog where each friend approves
// their own share, and a trust line on each partner consent card.
import { AssistantMount } from "./js/shared/assistant-mount.js";
import { App, SELLERS } from "./js/huddle-page.js";
import { view } from "./js/huddle-view.js";
import { PrivacyLedger } from "./js/privacy-ledger.js";
import { RateLimit } from "./js/shared/rate-limit.js";

// The privacy ledger watches every message this page sends to an AI model and checks it
// against the sealed budgets. It installs before the runtime starts, so it sees them all.
const ledger = new PrivacyLedger(() => App.page.vault.map((brief) => brief.budget));
if (typeof window !== "undefined") {
  // Retries first, so the ledger outside it records each message once.
  RateLimit.install(window);
  ledger.install(window);
  ledger.listeners.add(() => view.renderLedger(ledger));
  // A seller's offer code shows on the board as soon as it reaches any agent.
  ledger.listeners.add((entry, body) => {
    const results = (body?.messages || []).filter((message) => message.role === "tool").map((message) => String(message.content || ""));
    if (results.length) {
      App.page.noteOffers(results.join("\n"));
    }
  });
  view.renderLedger(ledger);
}

AssistantMount.GREETING = "Hi! I'm Huddle. Your group's briefs are sealed on this page, and I never see them. Press “Plan the weekend”, or tell me when you'd like to go to Lantern Isle, and I'll get offers from the ferry, the guesthouse and the scooter rental on their own sites. A fixed set of rules, not me, decides what fits everyone.";
AssistantMount.NEEDS_KEY_TEXT = "No key yet. Paste one above to start.";
AssistantMount.DIALOGS = {
  lock_trip: {
    title: "Lock this deal for the group?",
    sentence: "Each friend approves their own share. Locking books nothing: each seller books on its own site afterwards.",
    confirm: "Lock the deal",
    decline: "Not yet",
  },
};
AssistantMount.reviewDetails = (action) => {
  if (action !== "lock_trip") {
    return {};
  }
  const check = App.page.checkLock();
  if (!check.ok) {
    return { refusal: check.reason };
  }
  const trip = check.round.trip;
  return {
    "Trip": `${trip.startLabel} to ${trip.endLabel}, ${trip.nights} nights on Lantern Isle`,
    "Total": `₹${check.verdict.total.toLocaleString("en-IN")}`,
    "Offers": check.verdict.codes.join("\n"),
    approvals: check.verdict.shares.map((share) => `${share.name} agrees to pay ₹${share.share.toLocaleString("en-IN")}`),
  };
};
AssistantMount.trustLine = (info) => {
  const seller = Object.values(SELLERS).find((each) => info?.peerOrigin && each.site.includes(info.peerOrigin));
  const check = seller && view.trust?.sites?.[Object.keys(SELLERS).find((kind) => SELLERS[kind] === seller)];
  return check ? `Trust: ${seller.name} ${check.result === "PASS" ? "passes" : "fails"} the agentic-web conformance check (${check.checked}).` : "";
};

// The page's own "Lock the deal" button opens the same dialog, then locks.
document.addEventListener("huddle:lock", async () => {
  const content = AssistantMount.dialogContent({ action: "lock_trip", arguments: {}, origin: location.origin, effect: "irreversible" });
  if (content.refusal) {
    return;
  }
  if (await new Promise(AssistantMount.openDialog.bind(null, content))) {
    App.page.lockTrip();
  }
});

if (typeof window !== "undefined") {
  const engine = await AssistantMount.start(new URL("./", import.meta.url).href);
  // Tell the page's step guide whether the agent is ready and has a model.
  view.setAssistant({ ready: !!engine, needsKey: engine ? AssistantMount.needsKey(engine) : true, failed: !engine });
}

export { AssistantMount };
