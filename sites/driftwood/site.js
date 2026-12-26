// Mounts the Driftwood front desk assistant in the page, with this site's confirmation dialog.
import { AssistantMount } from "./js/shared/assistant-mount.js";
import { App } from "./js/page.js";

AssistantMount.GREETING = "Hello! I'm the Driftwood Stays front desk. I can tell you about our rooms and prices, give you an offer code, answer a group's bid, and book once you confirm.";
AssistantMount.DIALOGS = {
  book_offer: {
    title: "Book this stay?",
    sentence: "Driftwood Stays will book the rooms below under the name and email shown.",
    confirm: "Book the stay",
    decline: "Don't book",
  },
};
AssistantMount.reviewDetails = (action, args) => {
  if (action !== "book_offer") {
    return {};
  }
  const check = App.page.rules.checkBooking(args.offer_code, App.page.ledger);
  if (!check.ok) {
    return { refusal: check.reason };
  }
  return { "Stay": check.lines.join("\n"), "Name": args.name.trim(), "Email": args.email.trim() };
};

if (typeof window !== "undefined") {
  await AssistantMount.start(new URL("./", import.meta.url).href);
}

export { AssistantMount };
