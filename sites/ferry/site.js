// Mounts the ferry desk assistant in the page, with this site's confirmation dialog.
import { AssistantMount } from "./js/shared/assistant-mount.js";
import { App } from "./js/page.js";

AssistantMount.GREETING = "Hello! I'm the Lantern Ferry desk. I can tell you sailings, seats and fares, give you an offer code, and book tickets once you confirm.";
AssistantMount.DIALOGS = {
  book_offer: {
    title: "Book these ferry tickets?",
    sentence: "Lantern Ferry will book the tickets below under the name and email shown.",
    confirm: "Book the tickets",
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
  return { "Tickets": check.lines.join("\n"), "Name": args.name.trim(), "Email": args.email.trim() };
};

if (typeof window !== "undefined") {
  await AssistantMount.start(new URL("./", import.meta.url).href);
}

export { AssistantMount };
