# Submitting Huddle

Deadline: **Monday, January 11, 2027, 8:00 AM Pacific Time (9:30 PM India time)**.
Devpost lets you edit until then, so submit a day early and keep improving.

## What Devpost asks for

| Item | Where it comes from |
| --- | --- |
| Public website URL | https://thetanishgarg.github.io/huddle/ |
| Text description | The draft below, ready to paste |
| Demo video, under 2 minutes, public on YouTube, your own voice | The script below. No third-party logos or copyrighted music |
| Screenshots | The `screenshots` branch: CI saves a fresh set from every push to main |
| Keep the site live | January 11 to at least January 18, 2027 |

## Devpost description (draft)

**Four friends, three websites, one booking, and nobody revealed their budget.**

Huddle is an open agentic website for group decisions. Each friend seals a private brief
with their dates, budget and must-haves. Huddle's agent asks three independent agentic
websites, a ferry, a guesthouse and a scooter rental, for offers. A deterministic
arbiter, plain JavaScript and not an AI model, checks every offer against every brief,
bids when someone is over budget, and settles a deal that fits everyone. Each friend
approves their own share, and each seller books on its own site.

**Try it in 3 steps**

1. Open https://thetanishgarg.github.io/huddle/, open *AI model settings* in the chat,
   paste your own key (Groq, OpenAI, Google AI Studio, Anthropic, OpenRouter or Otari are
   recognised) and press *Save and start*.
2. Press *Plan our weekend*, then *Try the suggested dates*, then *Send the bids*.
3. Press *Lock the deal* (every friend ticks their share), then *Book everything* and
   confirm each seller's booking in its own window.

**What makes it real.** Start your own Huddle and share one invite link in your group
chat: each friend fills in their brief on their own phone, where it is encrypted to the
group's key before it leaves. A live privacy ledger lists every message the page sends
to an AI and checks each one for the sealed budgets as you watch: 0 held one. A live wire
shows the exact request each seller got and the offer code it sent back.

**How it works** (diagram in the README): the planner agent only carries text between
tools. Huddle's `website_plan_round` writes the exact request for each seller; each
seller's own agent quotes or answers a bid by its own rules and replies with a HUD1 offer
code that carries every term and fails if a character changes; `website_settle_trip`
reads the codes, checks them against the sealed briefs and returns the verdict.

**Technological implementation.** Four independent agentic sites, each with its own
manifest, network, runtime, action bridge and discovery files, built with the challenge's
agentify-website skill and runtime. Huddle calls the sellers as peers listed in its
network and `allowed_peers`. Reads are shared publicly; the booking write is shared only
with Huddle and runs in the seller's own window. Locking and booking are irreversible
actions that ask first. Huddle is callable too: another site can pass a group's briefs as
private context (`sly_data`), and no model on either side sees the budgets. CI runs the
official conformance check on all four live sites (PASS) and plays the whole flow in
Chrome after every deploy.

**Design.** One page explains itself in ten seconds: headline, diagram, three steps, then
the group, the negotiation board and the chat side by side. Prompt buttons for every
step, so nobody faces a blank chat box. The board shows each seller's status, bid,
counter-offer and who fits, with ticks and crosses and no amounts.

**Potential impact.** Group trips, team offsites, shared gifts and flat moves stall
because people won't say their budget in the group chat. Huddle shows what the agentic
web makes possible: personal limits stay private, businesses keep their prices and rules
on their own sites, and a transparent rule settles the deal. A small seller kit makes any
business's site Huddle-ready.

**Quality of the idea.** Multi-party (four buyers, three sellers), negotiation beyond
price (dates, rooms and vehicles), and privacy by construction rather than by promise.

**Honest limits.** The sellers are fictional demo businesses on static hosting: bookings
stay in your browser and nothing is charged. On GitHub Pages all four sites share one
address, so the runtime skips the consent card between them; run the sites locally on
separate ports to see a consent card before each seller.

## Video script (under 2 minutes)

Before recording: connect your own key in *AI model settings*, then press *New chat* so
the recording starts clean.

1. **0:00 to 0:10.** On screen: Huddle's hero. Say: "Four friends, three websites, one
   booking, and nobody revealed their budget."
2. **0:10 to 1:15.** Live on https://thetanishgarg.github.io/huddle/:
   - Open one friend's sealed brief for a second, close it: "Only the arbiter reads this,
     not the AI and not the sellers."
   - Press *Plan our weekend*. The live wire lights up with each seller's request and
     offer code; the ferry can't seat four on Friday, and the arbiter suggests Saturday.
   - Press *Try the suggested dates*. One friend is over budget, so Huddle works out bids.
   - Press *Send the bids*. Driftwood accepts, Sea Sprite counters, the counter still fits:
     deal ready at ₹23,930.
   - Press *Lock the deal*. Tick each friend's share. Press *Book everything* and confirm
     one seller's window.
   - Point at the privacy ledger: "Every message that went to the AI, checked live: zero
     held a budget."
   - Optional, 10 seconds: *Start your own Huddle*, open the invite on your phone, seal a
     brief, and watch it arrive as a lock.
3. **1:15 to 1:45.** How it's built: `huddle.network.json` with the three seller network
   URLs and `allowed_peers`, the `sly_data: false` rule, `js/arbiter.js`, one offer code,
   and the conformance check passing on all four sites in GitHub Actions.
4. **1:45 to 1:58.** "Any agentic site can call Huddle and pass a group's briefs as private
   context. Budgets stay private, and a rule, not a model, decides."

## Before you submit

- [x] Make the repository public and turn on GitHub Pages.
- [ ] Open the live site with your own key and play the five prompts once.
- [ ] Have a friend who has never seen Huddle set it up with their own key while you watch.
- [ ] Record the video and upload it to YouTube as public.
- [ ] Paste the description above into Devpost, add the video and the site URL, submit.
- [ ] Optional, a public post: add the live site to the challenge's agentic websites list
      by pull request.
