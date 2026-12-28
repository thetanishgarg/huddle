// The page a friend opens from an invite: they fill in their brief and seal it to the
// group's key on their own device, then send the sealed link back to the organizer.
import { Arbiter } from "./arbiter.js";
import { Dates } from "./shared/dates.js";
import { SealedBrief } from "./sealed-brief.js";

/**
 * The friend's brief page.
 */
class BriefPage {
  /**
   * Show the form for the invite in the address, or say the link is incomplete.
   */
  static start() {
    const invite = SealedBrief.readInvite(location.hash);
    if (!invite) {
      document.querySelector("#brief-invite").hidden = true;
      document.querySelector("#brief-missing").hidden = false;
      return;
    }
    document.querySelector("#brief-trip").textContent = `You're invited · ${invite.tripName || "Group trip"}`;
    const friday = Dates.comingFriday();
    document.querySelector("#b-earliest").value = friday;
    document.querySelector("#b-latest").value = Dates.addDays(friday, 3);
    const needs = document.querySelector("#b-needs");
    for (const [need, label] of Object.entries(Arbiter.NEEDS)) {
      const row = document.createElement("label");
      row.className = "check";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.name = "needs";
      box.value = need;
      row.append(box, document.createTextNode(` ${label}`));
      needs.append(row);
    }
    document.querySelector("#brief-form").addEventListener("submit", (event) => BriefPage.seal(event, invite));
    document.querySelector("#sealed-edit").addEventListener("click", () => {
      document.querySelector("#brief-sealed").hidden = true;
      document.querySelector("#brief-invite").hidden = false;
    });
  }

  /**
   * Check the form, seal the brief and show the link to send back.
   *
   * :param event: The submit event.
   * :param invite: The invite.
   */
  static async seal(event, invite) {
    event.preventDefault();
    const form = event.target;
    const brief = {
      id: "me",
      name: document.querySelector("#b-name").value.trim(),
      earliest: document.querySelector("#b-earliest").value,
      latest: document.querySelector("#b-latest").value,
      budget: Number.parseInt(document.querySelector("#b-budget").value, 10),
      needs: [...form.querySelectorAll('input[name="needs"]:checked')].map((box) => box.value),
    };
    const error = document.querySelector("#b-error");
    const problem = Arbiter.briefsProblem([brief, { ...brief, id: "other" }]);
    error.hidden = !problem;
    error.textContent = problem || "";
    if (problem) {
      return;
    }
    const sealed = await SealedBrief.seal(invite, brief);
    const link = SealedBrief.returnLink(location.href, sealed);
    document.querySelector("#sealed-link").textContent = link;
    document.querySelector("#brief-invite").hidden = true;
    document.querySelector("#brief-sealed").hidden = false;
    const status = document.querySelector("#sealed-status");
    const share = document.querySelector("#sealed-share");
    share.hidden = !navigator.share;
    share.onclick = () => navigator.share({ title: "My sealed Huddle brief", text: `${brief.name}'s sealed brief for ${invite.tripName}`, url: link }).catch(() => {});
    document.querySelector("#sealed-copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(link);
        status.textContent = "Copied. Paste it to the organizer.";
      } catch {
        status.textContent = "Select the link above and copy it.";
      }
    };
  }
}

BriefPage.start();
