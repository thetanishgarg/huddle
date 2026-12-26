// Huddle offer codes, version 1 (HUD1).
//
// A seller site's quote returns one short code that carries every term of its offer:
// who sells, what, on which dates, for how many, at what total, and whether it is the
// list price, an accepted bid, a counter-offer or a refusal. The Huddle arbiter reads
// the terms from the code itself, never from what an AI model wrote around it, so a
// model can only pass a code along, not change a price.
//
// The last part is a check over the rest, so a mistyped or invented code is caught.
// It is an integrity check, not a signature: anyone can compute it. A seller that needs
// proof of its own offers keeps them on its server and checks the code when it books.
//
// Format: HUD1-<SELLER>-<T1>-<T2>-<T3>-<STATUS><TOTAL>-<CHECK>
//   DRIFT (Driftwood Stays):     <checkin YYYYMMDD>-<nights>N-<rooms, such as SV1GT1>
//   FERRY (Lantern Ferry):       <out YYYYMMDD>T<HHMM>-<back YYYYMMDD>T<HHMM>-<passengers>P
//   SPRITE (Sea Sprite Scooters): <start YYYYMMDD>-<days>D-<vehicles, such as S2E1>
//   STATUS: Q list-price quote, A accepted bid, C counter-offer, X cannot supply.
//   TOTAL: whole rupees.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * Writes and reads HUD1 offer codes.
 */
export class OfferCode {
  /** The format version, the code's first part. */
  static VERSION = "HUD1";

  /** The sellers that issue codes, and what each sells. */
  static SELLERS = {
    DRIFT: { kind: "stay", name: "Driftwood Stays" },
    FERRY: { kind: "ferry", name: "Lantern Ferry Co." },
    SPRITE: { kind: "wheels", name: "Sea Sprite Scooters" },
  };

  /** What each status letter means. */
  static STATUSES = {
    Q: "quote",
    A: "accepted",
    C: "counter",
    X: "unavailable",
  };

  /** Crockford base32, which leaves out letters that look like digits. */
  static ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

  /** Room codes for stays, in the order a code lists them. */
  static ROOM_CODES = ["SV", "GT", "BK"];

  /** Vehicle codes for rentals, in the order a code lists them. */
  static VEHICLE_CODES = ["S", "E"];

  /**
   * Compute the check part over the rest of a code: 32-bit FNV-1a, as 4 base32
   * characters.
   *
   * :param body: The code without its check part.
   * :return: The check part.
   */
  static check(body) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < body.length; index += 1) {
      hash ^= body.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    let text = "";
    for (let part = 0; part < 4; part += 1) {
      text += OfferCode.ALPHABET[hash & 31];
      hash >>>= 5;
    }
    return text;
  }

  /**
   * Write the counts of a code's items, such as {SV: 1, GT: 1} as "SV1GT1".
   *
   * :param counts: Counts by item code.
   * :param order: The item codes in the order the code lists them.
   * :return: The items part. An empty selection is written as the first code with 0.
   */
  static writeItems(counts, order) {
    let text = "";
    for (const code of order) {
      const count = counts[code] || 0;
      if (count > 0) {
        text += `${code}${count}`;
      }
    }
    return text || `${order[0]}0`;
  }

  /**
   * Read an items part, such as "SV1GT1", into counts.
   *
   * :param text: The items part.
   * :param order: The item codes a seller uses.
   * :return: Counts by item code, or null when the text is not a valid items part.
   */
  static readItems(text, order) {
    const counts = {};
    for (const code of order) {
      counts[code] = 0;
    }
    const pattern = /([A-Z]+)(\d+)/g;
    let consumed = 0;
    let match = pattern.exec(text);
    while (match) {
      if (match.index !== consumed || !order.includes(match[1]) || match[2].length > 2) {
        return null;
      }
      counts[match[1]] += Number(match[2]);
      consumed = pattern.lastIndex;
      match = pattern.exec(text);
    }
    return consumed === text.length && text.length > 0 ? counts : null;
  }

  /**
   * Write a code from its terms.
   *
   * :param offer: {seller, terms: [t1, t2, t3], status, total}.
   * :return: The code.
   */
  static encode(offer) {
    const body = [OfferCode.VERSION, offer.seller, ...offer.terms, `${offer.status}${Math.round(offer.total)}`].join("-");
    return `${body}-${OfferCode.check(body)}`;
  }

  /**
   * Read a code. This checks its form and its check part, not whether the seller still
   * offers it: the seller checks that when it books.
   *
   * :param code: The code as text, with any spaces around it.
   * :return: {ok: true, code, seller, kind, sellerName, terms, status, statusName, total}
   *   or {ok: false, reason}.
   */
  static decode(code) {
    if (typeof code !== "string") {
      return { ok: false, reason: "An offer code must be text." };
    }
    const text = code.trim().toUpperCase();
    const parts = text.split("-");
    if (parts.length !== 7 || parts[0] !== OfferCode.VERSION) {
      return { ok: false, reason: `"${code}" is not a HUD1 offer code. Ask the seller for its offer code again and copy it exactly.` };
    }
    const seller = OfferCode.SELLERS[parts[1]];
    if (!seller) {
      return { ok: false, reason: `"${code}" names an unknown seller, ${parts[1]}.` };
    }
    const body = parts.slice(0, 6).join("-");
    if (OfferCode.check(body) !== parts[6]) {
      return { ok: false, reason: `"${code}" fails its check, so it was changed or mistyped. Ask ${seller.name} for its offer code again and copy it exactly.` };
    }
    const statusMatch = /^([QACX])(\d{1,7})$/.exec(parts[5]);
    if (!statusMatch) {
      return { ok: false, reason: `"${code}" has no valid status and total.` };
    }
    const terms = OfferCode.readTerms(parts[1], parts.slice(2, 5));
    if (!terms) {
      return { ok: false, reason: `"${code}" has terms that cannot be read.` };
    }
    return {
      ok: true,
      code: text,
      seller: parts[1],
      kind: seller.kind,
      sellerName: seller.name,
      terms: terms,
      status: statusMatch[1],
      statusName: OfferCode.STATUSES[statusMatch[1]],
      total: Number(statusMatch[2]),
    };
  }

  /**
   * Read the three terms parts of a seller's code.
   *
   * :param seller: The seller's code, such as "DRIFT".
   * :param parts: The three terms parts.
   * :return: The terms as an object, or null when they cannot be read.
   */
  static readTerms(seller, parts) {
    if (seller === "DRIFT") {
      const checkin = OfferCode.date(parts[0]);
      const nights = /^(\d{1,2})N$/.exec(parts[1]);
      const rooms = OfferCode.readItems(parts[2], OfferCode.ROOM_CODES);
      return checkin && nights && rooms ? { checkin: checkin, nights: Number(nights[1]), rooms: rooms } : null;
    }
    if (seller === "FERRY") {
      const out = /^(\d{8})T(\d{4})$/.exec(parts[0]);
      const back = /^(\d{8})T(\d{4})$/.exec(parts[1]);
      const passengers = /^(\d{1,2})P$/.exec(parts[2]);
      if (!out || !back || !passengers || !OfferCode.date(out[1]) || !OfferCode.date(back[1])) {
        return null;
      }
      return {
        outDate: OfferCode.date(out[1]),
        outTime: `${out[2].slice(0, 2)}:${out[2].slice(2)}`,
        backDate: OfferCode.date(back[1]),
        backTime: `${back[2].slice(0, 2)}:${back[2].slice(2)}`,
        passengers: Number(passengers[1]),
      };
    }
    if (seller === "SPRITE") {
      const start = OfferCode.date(parts[0]);
      const days = /^(\d{1,2})D$/.exec(parts[1]);
      const vehicles = OfferCode.readItems(parts[2], OfferCode.VEHICLE_CODES);
      return start && days && vehicles ? { start: start, days: Number(days[1]), vehicles: vehicles } : null;
    }
    return null;
  }

  /**
   * Read a "YYYYMMDD" date part.
   *
   * :param text: The date part.
   * :return: "YYYY-MM-DD", or null when it is not a real date.
   */
  static date(text) {
    if (!/^\d{8}$/.test(text)) {
      return null;
    }
    const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
    const [year, month, day] = iso.split("-").map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day ? iso : null;
  }

  /**
   * Find every HUD1 code in a piece of text, such as a seller's reply.
   *
   * :param text: Any text.
   * :return: The codes found, upper-cased, in order, without repeats.
   */
  static findAll(text) {
    const found = [];
    const pattern = /HUD1-[A-Z]+-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+-[QACX]\d{1,7}-[0-9A-Z]{4}/gi;
    for (const match of String(text || "").matchAll(pattern)) {
      const code = match[0].toUpperCase();
      if (!found.includes(code)) {
        found.push(code);
      }
    }
    return found;
  }
}
