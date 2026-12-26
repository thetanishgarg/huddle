// A seller's record of the bookings made in this browser. These are demo sites with no
// server, so bookings are kept in this browser's localStorage under the seller's own key
// (or in memory where there is no localStorage, as in Node tests). Nothing is sent
// anywhere. A real seller would keep this on its own server.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * The bookings one seller holds.
 */
export class Ledger {
  /** Crockford base32, for references. */
  static ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

  /**
   * Make a ledger for one seller.
   *
   * :param sellerId: The seller's code, such as "FERRY".
   * :param storage: A Storage-like object, or null to keep bookings in memory only.
   */
  constructor(sellerId, storage = Ledger.defaultStorage()) {
    this.key = `huddle-demo-ledger:${sellerId}`;
    this.storage = storage;
    this.memory = [];
  }

  /**
   * The browser's localStorage when it can be used, else null.
   *
   * :return: localStorage or null.
   */
  static defaultStorage() {
    try {
      if (typeof localStorage !== "undefined") {
        const probe = "huddle-demo-probe";
        localStorage.setItem(probe, "1");
        localStorage.removeItem(probe);
        return localStorage;
      }
    } catch {
      // Storage can be blocked, for example in some private windows.
    }
    return null;
  }

  /**
   * Every booking, oldest first, as copies.
   *
   * :return: The bookings.
   */
  all() {
    if (!this.storage) {
      return structuredClone(this.memory);
    }
    try {
      const saved = JSON.parse(this.storage.getItem(this.key) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  /**
   * Save every booking.
   *
   * :param bookings: The bookings.
   */
  save(bookings) {
    if (!this.storage) {
      this.memory = structuredClone(bookings);
      return;
    }
    this.storage.setItem(this.key, JSON.stringify(bookings));
  }

  /**
   * Find the booking of an offer code.
   *
   * :param code: The offer code, upper-cased.
   * :return: The booking, or undefined.
   */
  findByCode(code) {
    return this.all().find((booking) => booking.code === code);
  }

  /**
   * Find a booking by its reference.
   *
   * :param reference: The reference, such as "LF-7KQ2".
   * :return: The booking, or undefined.
   */
  findByReference(reference) {
    const wanted = String(reference || "").trim().toUpperCase();
    return this.all().find((booking) => booking.reference === wanted);
  }

  /**
   * Record a new booking.
   *
   * :param prefix: The reference prefix, such as "LF".
   * :param offer: The decoded offer.
   * :param details: The visitor's details.
   * :return: The new booking.
   */
  add(prefix, offer, details) {
    const bookings = this.all();
    let reference = Ledger.reference(prefix);
    while (bookings.some((booking) => booking.reference === reference)) {
      reference = Ledger.reference(prefix);
    }
    const booking = {
      reference: reference,
      code: offer.code,
      terms: offer.terms,
      total: offer.total,
      name: String(details.name || "").trim(),
      email: String(details.email || "").trim(),
      bookedAt: new Date().toISOString(),
    };
    bookings.push(booking);
    this.save(bookings);
    return structuredClone(booking);
  }

  /**
   * Remove every booking, for the page's "clear demo bookings" button.
   */
  clear() {
    this.save([]);
  }

  /**
   * Make a reference such as "LF-7KQ2".
   *
   * :param prefix: The prefix.
   * :return: The reference.
   */
  static reference(prefix) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    let text = "";
    for (const byte of bytes) {
      text += Ledger.ALPHABET[byte % 32];
    }
    return `${prefix}-${text}`;
  }
}
