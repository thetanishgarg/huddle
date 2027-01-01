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

## Devpost project page (draft)

**Project name:** Huddle

**Elevator pitch (under 200 characters):** Group trips without the money talk. Each friend
seals their budget, Huddle's agent haggles with three seller sites, and fixed rules pick a
deal that fits everyone.

**Built with:** javascript, html, css, web-crypto, agentify-website runtime, github-pages,
github-actions, playwright, groq, gemini

**Try it out:** https://thetanishgarg.github.io/huddle/ and
https://github.com/thetanishgarg/huddle

### About the project

## Inspiration
Every group trip stalls at the same message: "bhai, budget kitna hai?" Nobody wants to be
the one who can spend the least, so the plan drags on or someone quietly overspends. We
wanted agents to do the awkward part: negotiate with businesses for the whole group while
every friend's limit stays private.

## What it does
Huddle plans one trip for a group of friends without anyone saying their budget out loud.
- **Key:** you paste your own AI key. Huddle checks it and picks the provider's small model.
- **Crew:** each friend seals a brief (dates, budget, must-haves) on their own phone from an
  invite link. It is encrypted to the group's key before it leaves the phone.
- **Plan:** Huddle's agent asks three independent agentic websites, a ferry, a guesthouse
  and a scooter rental, for offers. Each seller's own agent answers by its own rules with a
  signed offer code.
- **Deal:** a deterministic arbiter, plain JavaScript and not an AI, checks every offer
  against every sealed brief, bids when someone is over budget, and splits the total.
- **Book:** each friend approves their own share, then each seller books in its own window.
- **Photo:** after the trip, drop in the group photo and Huddle makes a postcard.

A live privacy ledger lists every message the page sends to an AI and checks each one for
the sealed budgets as you watch. In every run so far, zero held a budget.

## How we built it
Four independent agentic websites built with the challenge's agentify-website skill and
runtime, each with its own agent network, manifest, site actions, action bridge and
discovery files. Huddle lists the three sellers as partner networks and `allowed_peers`.
Its planner agent only carries text between tools: `website_plan_round` writes each
seller's request, each seller's agent quotes or answers a bid and returns a HUD1 offer code
that holds every term and fails if one character changes, and `website_settle_trip` runs
the arbiter. Sealed briefs use ECDH P-256, HKDF and AES-GCM in the browser. GitHub Actions
runs the official conformance check on all four live sites and plays the whole trip in
Chrome, with a Google key path and a Groq key path, on a large screen, a laptop and a phone,
after every push.

## Challenges we ran into
Free AI keys. One round first sent about 30,000 tokens, while a free Groq key allows 8,000 a
minute and the runtime gives each message 90 seconds. We cut what each round sends by about
40%, queue requests to stay under the provider's per-minute limit, keep each seller's offer
the moment it arrives, and carry a stalled round on by itself, asking only the sellers
still missing.

## Accomplishments that we're proud of
Privacy by construction, not by promise: no AI model, on Huddle or on a seller, ever sees a
budget, and the ledger proves it live. Multi-party negotiation (four buyers, three sellers)
over dates, rooms, vehicles and price, settled by a rule anyone can read.

## What we learned
Agents are best at carrying requests between sites; decisions about money belong to plain,
auditable code. And an agentic site has to be designed for free-tier limits to be usable.

## What's next for Huddle
A seller kit so any real ferry, stay or rental site can become Huddle-ready, and more
group decisions beyond trips: team offsites, shared gifts and flat moves.

### Honest limits
The sellers are fictional demo businesses on static hosting: bookings stay in your browser
and nothing is charged. On GitHub Pages all four sites share one address, so the runtime
skips the consent card between them; run the sites locally on separate ports to see a
consent card before each seller.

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
