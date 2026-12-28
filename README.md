# Huddle

**Four friends, three websites, one booking, and nobody revealed their budget.**

Huddle is an open agentic website for group decisions. Each friend seals a private brief
(dates, budget, must-haves). Huddle's agent asks three independent agentic websites, a
ferry, a guesthouse and a scooter rental, for offers. A deterministic arbiter, plain
JavaScript and not an AI model, checks every offer against every brief, bids when
someone is over budget, and settles a deal that fits everyone. Each friend approves their
own share, and each seller books on its own site.

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/)
on the [agentic web MVP spec](https://github.com/cognizant-ai-labs/agentic-web).

| | |
| --- | --- |
| Live demo | Huddle: https://thetanishgarg.github.io/huddle/ |
| Seller sites | `/ferry/`, `/driftwood/`, `/seasprite/` under the same address |
| Conformance | All four sites **PASS** the challenge's `check_site.mjs` (files and page), in CI |
| Tests | 46 Node tests with the real runtime, plus a browser test of the whole flow, the invites and the privacy ledger |
| License | Apache 2.0 |

## Try it in 3 steps

1. **Connect a model with your own key.** In the chat, open *AI model settings* and
   paste a key, then press *Save and start*. Keys from Groq (`gsk_…`), OpenAI, Google AI
   Studio, Anthropic, OpenRouter and Otari are recognised and fill in their provider and
   a tool-calling model by themselves; *Connect with OpenRouter* gets a key without
   pasting; any other OpenAI-compatible provider works with its URL and model under
   *Advanced*. The key stays in your browser and goes only to that provider.
2. **Press "Plan our weekend".** Allow each seller on its consent card.
3. **Watch the board**, then press the next prompt: *Try the suggested dates*, *Send the
   bids*, *Lock the deal*, *Book everything*.

What happens, every time:

1. **Friday fails honestly.** Lantern Ferry's Friday sailings have 3 seats left, so its
   offer code comes back with an *X* (can't supply). The arbiter finds that every friend's
   dates also allow Saturday to Monday.
2. **Saturday is over one friend's budget.** The arbiter doesn't say whose or by how much.
   It works out bids for the two sellers that negotiate.
3. **The sellers answer by their own rules.** Driftwood accepts its bid. Sea Sprite's
   private floor is higher, so it counters. The arbiter checks that the counter still fits
   everyone, and the deal is ready: ₹23,930 for four, about ₹5,983 each.
4. **Everyone approves.** The lock dialog lists each friend's share with a tick box each.
5. **Each seller books in its own window.** You type your name and email there, not in the
   chat. The chat gets back only booking references.

## What's new in Huddle

- **One screen per step.** Key, crew, plan, deal, book, photo. The page asks for the
  visitor's own AI key first, then walks them through the trip one big screen at a time,
  with the agent's latest words and the one button that moves things on under each screen.
- **The group photo postcard.** Back from the trip, drop in the group photo and Huddle
  frames it with the trip's dates, the crew and "0 budgets leaked", saved as a PNG. The
  photo stays in the browser.
- **Rate limits handled.** When a provider answers HTTP 429, the page waits as long as it
  asks and sends the request again, and tells the visitor (`js/shared/rate-limit.js`).

- **Real groups, really sealed.** *Start your own Huddle* makes a key pair for the group
  in your browser. Each friend opens the invite on their own phone, fills in their brief,
  and it is encrypted there (ECDH P-256, HKDF-SHA-256, AES-256-GCM, all Web Crypto) before
  they send back a sealed link. Invites and sealed briefs travel in the URL fragment, which
  browsers never send to a server. The organizer's page opens each brief only for the
  arbiter and shows names and locks, never a budget (`js/sealed-brief.js`, `brief.html`).
- **A privacy ledger you can watch.** Every message the page sends to an AI model, from
  Huddle's planner or a seller's desk, is listed with its destination and what the agent
  was asked, and checked against every sealed budget written any way (6000, 6,000,
  6.000). The ledger shows the count as you go: 0 held a budget (`js/privacy-ledger.js`).
- **A live wire.** One picture shows what crosses between the sites in the current round:
  the exact request Huddle sent each seller and the offer code that came back, colored by
  answer (quote, bid accepted, counter-offer, can't supply).
- **A deal receipt.** The deal shows each seller's line, what negotiation saved against
  the list price, and each friend's share with a ✓ for "within budget" and no amount.

## How it works

```mermaid
flowchart LR
  subgraph Huddle["Huddle (huddle.network.json)"]
    V[(Sealed briefs<br/>in the page)] --> A[Arbiter<br/>js/arbiter.js]
    P[huddle_planner agent] -- website_plan_round<br/>website_settle_trip<br/>website_lock_trip --> A
  end
  P -- "consent card, then<br/>'Quote 4 passengers…'" --> F[Lantern Ferry Co.<br/>lantern_ferry]
  P -- "'Quote 1 sea_view_twin…'<br/>'Bid ₹14760 for HUD1-…'" --> D[Driftwood Stays<br/>driftwood_stays]
  P -- "'Quote 2 twin_scooter…'" --> S[Sea Sprite Scooters<br/>sea_sprite]
  F & D & S -- "HUD1 offer codes" --> P
  F & D & S -. "book_for_group:<br/>own window" .-> U((You))
```

- **The model carries, the rules decide.** Huddle's agent only moves text between tools.
  `website_plan_round` returns the exact request for each seller. The sellers' agents call
  their own `website_quote` or `website_answer_bid` and reply with an **offer code**.
  `website_settle_trip` reads terms and totals from the codes themselves, checks them
  against the sealed briefs, and returns the verdict and the next requests.
- **HUD1 offer codes** (`js/shared/offer-code.js`) carry every term of an offer:
  `HUD1-DRIFT-20270116-2N-SV1GT1-A14760-Q00B` is Driftwood, check-in 16 Jan 2027, 2 nights,
  1 sea-view twin and 1 garden twin, bid accepted at ₹14,760, then a check over the rest.
  A model can pass a code on, but changing any character fails the check. Each seller
  checks the code again with its own rules when it books.
- **Negotiation beyond price.** Sellers answer bids by plain rules
  (`js/shared/negotiation.js`): accept at or above a private floor, else counter between
  the bid and the list price. The floor depends on the deal (more rooms, more nights,
  bigger discount) and never appears in a reply. The arbiter negotiates dates too: when a
  seller can't supply, it finds other start dates that every friend's window allows,
  without saying whose window is tight.
- **Private by construction.** Budgets never reach a model. The page vault holds the
  briefs, the arbiter reads them, and every result says only whether each friend fits.
  The browser test checks every model request for the budgets. Huddle's front agent sets
  `allow.to_downstream.sly_data: false` (and upstream and from-downstream), so no private
  context ever goes to a seller.

## Judging criteria

### Technological implementation

- **A real web of four independent agentic sites**, each with its own
  `agent-manifest.json`, `*.network.json`, runtime, action bridge and discovery files,
  built with the challenge's `agentify-website` skill and runtime.
- **Peers per the spec.** Huddle lists the three seller networks in its agent's `tools`, in
  `link_labels` and in `allowed_peers`, with `peer_policy` closed. Each call shows a consent
  card first. Each seller shares reads with `callerOrigins: ["*"]` (public facts only) and
  a booking write only with Huddle's origin, run in the seller's own window
  (`confirmsInWindow`).
- **Action effects used as the spec intends.** Quotes and bids are `read`. Planning and
  settling are `write` (they only change the board). Locking a deal and booking are
  `irreversible`, so the runtime asks first: Huddle's lock dialog needs a tick from every
  friend, and each booking is confirmed in the seller's window.
- **Private context (sly_data).** Huddle is callable: another site can hand Huddle a
  group's briefs as `sly_data` field `group_briefs`. Huddle's bridge actions declare
  `slyData.reads: ["group_briefs"]`, so the arbiter runs in a frame on Huddle's origin and
  no model on either side sees the budgets (`sites/huddle/bridge/bridge-actions.js`).
- **Conformance in CI.** Every push and every day, CI clones the challenge repository and
  runs `conformance/check_site.mjs` on all four sites with Chrome: files and page check,
  all PASS. A browser test plays the whole demo with a scripted stand-in model, locally and on
  the live site after each deploy.

### Design

- Black, one lime accent, big condensed type (Anton, self-hosted). The first screen says
  what Huddle is in two lines; the planner below takes one step at a time; the agent console
  under it shows the chat, the privacy ledger, the live wire and every round.
- Two groups, one tap apart: the example group for a quick try, and *Your own group* with
  invite links that work on any phone.
- The board shows each round as it happens: each seller's status (list price, bid accepted,
  counter-offer, can't supply), its offer code, the verdict, and who fits, with ✓ and ✕
  and no amounts.
- Prompt buttons for each step, so a judge never faces a blank chat box. The settings
  panel offers *Connect with OpenRouter* and *Connect with Otari*, so no key has to be
  copied.
- The seller sites are real little businesses with their own look, timetable or rooms,
  an offer form, bids, bookings and their own assistant.

### Potential impact

Every group trip, team offsite, shared gift or flat-share move has the same problem: people
won't say their budget in the group chat, so plans stall or someone quietly overpays.
Huddle works for a real group today: share one link in the group chat, and each friend
seals their brief from their own phone in under a minute.
Huddle shows the pattern the agentic web makes possible: personal limits stay private,
businesses keep their own prices and rules on their own sites, and a transparent rule
settles the deal. The seller kit (`sites/_shared/`) makes any small business's site
"Huddle-ready" in a few hundred lines, and any agentic site can call Huddle itself.

### Quality of the idea

- **Multi-party**: four buyers and three sellers, not one buyer and one seller.
- **Beyond price**: dates, room types and vehicles are part of the deal, and the arbiter
  negotiates dates as well as money.
- **Deterministic arbiter**: as the Cognizant AI Lab's negotiation post recommends, a
  model never decides binding terms.
- **Protected transaction information**: budgets and floors stay with their owners, and
  in a real group each budget is encrypted on its owner's phone.
- **Verifiable privacy**: the privacy ledger checks every message to an AI for the sealed
  budgets while you watch, so "the AI never saw it" is something a judge can check.

## Run it locally

Needs Node.js 22 or newer. No npm packages.

```shell
npm test                        # builds dist/local and runs the 46 Node tests
node scripts/serve-local.mjs    # Huddle on :8080, ferry :8081, Driftwood :8082, Sea Sprite :8083
```

Open http://127.0.0.1:8080/. Each site is on its own port, so each is its own origin and
the consent cards show, as on separate domains.

Other checks:

```shell
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
node scripts/conformance.mjs --checker ../agentic-web --chrome "$(which google-chrome)"
npm install --no-save playwright-core && node tests/e2e/run.mjs   # the browser test
node tests/e2e/run.mjs --base https://thetanishgarg.github.io/huddle/   # the same, live
```

## Deploy

`deploy/targets.json` lists where each site lives for each target. The build fills every
address into the networks, manifests and pages:

```shell
node scripts/build.mjs --target pages --check   # dist/pages: Huddle at /, sellers below it
```

`.github/workflows/pages.yml` builds that target, runs the conformance check, writes
`trust.json` (shown next to each seller), and deploys to GitHub Pages.

On GitHub Pages all four sites share one origin, so the runtime skips the consent card
between them (it only asks before contacting another origin). To show the full consent
flow live, add a target with one host per site, such as four Cloudflare Pages or Vercel
projects from this repository, and build it.

## Repository

| Path | What it is |
| --- | --- |
| `sites/huddle/` | Huddle: page, view, arbiter, actions, bridge, network |
| `sites/ferry/`, `sites/driftwood/`, `sites/seasprite/` | The three seller sites |
| `sites/_shared/` | The seller kit and shared modules: dates, offer codes, negotiation, ledger, booking window, assistant mount, styles |
| `scripts/build.mjs` | Builds every site for a target and runs the skill's `build_network.mjs` |
| `scripts/serve-local.mjs`, `scripts/conformance.mjs` | Local server; the official check |
| `tests/` | Node tests; `tests/e2e/` the browser test and its scripted stand-in model |
| `vendor/agentify-website/` | The challenge's skill and runtime, unchanged (Apache 2.0) |

## Limits, honestly

- These are demo businesses on static hosting. Bookings stay in your browser, and nothing
  is charged. A real seller would keep its floor price and its bookings on its server and
  check offer codes there: here the floor is in the seller's own JavaScript, which is
  public.
- The offer code's check catches a mistyped or altered code. It is not a signature.
- Planning and settling are `write` actions, which the reference runtime runs without a
  dialog. They only change Huddle's own board. Everything that commits anyone asks first.
- A real model needs one that makes tool calls. The default is hosted Otari with
  `alibaba/qwen3.8-flash`, as in the challenge's examples.

## Credits

The browser runtime and the agentify-website skill are from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
(Apache 2.0), itself based on nsdeploy. Lantern Isle and every business in it are made up.
