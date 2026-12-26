# Submitting Huddle

Deadline: **Monday, January 11, 2027, 8:00 AM Pacific Time (9:30 PM India time)**.
Devpost lets you edit until then, so submit a day early and keep improving.

## What Devpost asks for

| Item | Where it comes from |
| --- | --- |
| Public website URL | `https://thetanishgarg.github.io/huddle/` once GitHub Pages is on (Settings > Pages > Source: GitHub Actions) |
| Text description | Open with the one line, then the four criteria headings from the README |
| Demo video, under 2 minutes, public on YouTube, your own voice | Script below. No third-party logos or copyrighted music |
| Screenshots | The `screenshots` branch: CI saves a fresh set from every push to main |
| Keep the site live | January 11 to at least January 18, 2027 |

## Video script (under 2 minutes)

1. **0:00 to 0:10.** On screen: Huddle's hero. Say: "Four friends, three websites, one
   booking, and nobody revealed their budget."
2. **0:10 to 1:15.** Live in the browser:
   - Open one friend's sealed brief for a second, close it: "Only the arbiter reads this."
   - Press *Plan our weekend*. Allow the three consent cards. The board shows the ferry
     can't seat four on Friday, and the arbiter suggests Saturday.
   - Press *Try the suggested dates*. Over one friend's budget, so Huddle bids.
   - Press *Send the bids*. Driftwood accepts, Sea Sprite counters, the counter still fits:
     deal ready.
   - Press *Lock the deal*. Tick each friend's share. Press *Book everything* and confirm
     one seller's window.
3. **1:15 to 1:45.** How it's built: `huddle.network.json` with the three seller network
   URLs, `allowed_peers`, the `allow.to_downstream.sly_data: false` rule, `js/arbiter.js`,
   an offer code, and the CI conformance check passing on all four sites.
4. **1:45 to 1:58.** "Any agentic site can call Huddle and pass a group's briefs as private
   context. Budgets stay private; a rule, not a model, decides."

## Before you submit

- [ ] Turn on GitHub Pages for the repository (and keep the repository private or make it
      public; Pages from a private repository needs GitHub Pro, which the Student
      Developer Pack includes).
- [ ] Open the live site with your own low-limit key and play the five prompts once.
- [ ] Have a friend who has never seen Huddle set it up with their own key while you watch.
- [ ] Run `node conformance/check_site.mjs https://thetanishgarg.github.io/huddle/` from a
      fresh clone of the challenge repository.
- [ ] Optional: add the live site to the challenge's agentic websites list by pull request.
