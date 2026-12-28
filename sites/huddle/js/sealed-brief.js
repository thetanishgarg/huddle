// Sealed briefs for a real group: each friend fills in their brief on their own phone,
// and it is encrypted there to the group's key before it leaves the phone.
//
// The organizer's browser makes the group's key pair (ECDH P-256) when they start a
// Huddle. The invite link carries the public key in its #fragment, which browsers never
// send to a server. A friend's page encrypts their brief to that key (an ephemeral ECDH
// key, HKDF-SHA-256, AES-256-GCM) and gives back a sealed link to send to the
// organizer in any chat. Only the browser holding the group's private key can open it,
// and there only the arbiter reads it: the page shows names and locks, never a budget.
//
// GitHub Pages serves these files as they are: no server ever sees a brief.

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

/**
 * Encrypts and opens briefs, and makes and reads the links that carry them.
 */
export class SealedBrief {
  /** The version tag at the start of every sealed brief. */
  static VERSION = "HB1";

  /** The longest name a friend may give. */
  static MAX_NAME = 30;

  /**
   * Bytes as base64url, without padding.
   *
   * :param bytes: A Uint8Array or ArrayBuffer.
   * :return: The text.
   */
  static toB64(bytes) {
    let binary = "";
    for (const byte of new Uint8Array(bytes)) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  /**
   * Base64url text as bytes.
   *
   * :param text: The text.
   * :return: A Uint8Array.
   * :raises Error: When the text is not base64url.
   */
  static fromB64(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) {
      throw new Error("not base64url");
    }
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  }

  /**
   * Make a new group: an id and an ECDH key pair.
   *
   * :param tripName: The trip's name, shown to friends on the invite.
   * :return: {id, tripName, publicKey (base64url raw), privateJwk}.
   */
  static async createGroup(tripName) {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
    const id = SealedBrief.toB64(crypto.getRandomValues(new Uint8Array(6)));
    return { id: id, tripName: String(tripName || "Lantern Isle weekend").slice(0, 60), publicKey: SealedBrief.toB64(raw), privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) };
  }

  /**
   * The AES key two ECDH keys agree on, bound to the group id.
   *
   * :param privateKey: One side's private CryptoKey.
   * :param publicRaw: The other side's raw public key bytes.
   * :param groupId: The group id, as salt.
   * :return: An AES-GCM CryptoKey.
   */
  static async sharedKey(privateKey, publicRaw, groupId) {
    const publicKey = await crypto.subtle.importKey("raw", publicRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
    const hkdf = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: ENCODER.encode(groupId), info: ENCODER.encode("huddle-brief-v1") },
      hkdf,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  /**
   * Seal one brief to a group, on the friend's own device.
   *
   * :param invite: {id, publicKey} from the invite link.
   * :param brief: {name, earliest, latest, budget, needs}.
   * :return: The sealed brief text, HB1.<group>.<ephemeral key>.<iv>.<ciphertext>.
   */
  static async seal(invite, brief) {
    const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const key = await SealedBrief.sharedKey(ephemeral.privateKey, SealedBrief.fromB64(invite.publicKey), invite.id);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = ENCODER.encode(JSON.stringify({ name: brief.name, earliest: brief.earliest, latest: brief.latest, budget: brief.budget, needs: brief.needs, sealedAt: new Date().toISOString() }));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: ENCODER.encode(invite.id) }, key, plain);
    const ephemeralRaw = await crypto.subtle.exportKey("raw", ephemeral.publicKey);
    return [SealedBrief.VERSION, invite.id, SealedBrief.toB64(ephemeralRaw), SealedBrief.toB64(iv), SealedBrief.toB64(cipher)].join(".");
  }

  /**
   * The group id a sealed brief is for, without opening it.
   *
   * :param sealed: The sealed brief text.
   * :return: The group id, or "" when the text is not a sealed brief.
   */
  static groupOf(sealed) {
    const parts = String(sealed || "").trim().split(".");
    return parts.length === 5 && parts[0] === SealedBrief.VERSION ? parts[1] : "";
  }

  /**
   * Open a sealed brief with the group's private key.
   *
   * :param group: The group, with id and privateJwk.
   * :param sealed: The sealed brief text.
   * :return: The brief {id, name, earliest, latest, budget, needs, sealedAt}.
   * :raises Error: When the brief is for another group, damaged or changed.
   */
  static async open(group, sealed) {
    const parts = String(sealed).trim().split(".");
    if (parts.length !== 5 || parts[0] !== SealedBrief.VERSION) {
      throw new Error("That is not a sealed Huddle brief.");
    }
    if (parts[1] !== group.id) {
      throw new Error("That brief was sealed for a different Huddle.");
    }
    const privateKey = await crypto.subtle.importKey("jwk", group.privateJwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    let plain;
    try {
      const key = await SealedBrief.sharedKey(privateKey, SealedBrief.fromB64(parts[2]), group.id);
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: SealedBrief.fromB64(parts[3]), additionalData: ENCODER.encode(group.id) }, key, SealedBrief.fromB64(parts[4]));
    } catch {
      throw new Error("That sealed brief is damaged or was changed after it was sealed.");
    }
    const brief = JSON.parse(DECODER.decode(plain));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", ENCODER.encode(parts[2])));
    return {
      id: `f-${SealedBrief.toB64(digest.slice(0, 6))}`,
      name: String(brief.name || "").trim().slice(0, SealedBrief.MAX_NAME),
      earliest: brief.earliest,
      latest: brief.latest,
      budget: brief.budget,
      needs: Array.isArray(brief.needs) ? brief.needs : [],
      sealedAt: brief.sealedAt || "",
    };
  }

  /**
   * The invite link a friend opens to fill in their brief.
   *
   * :param base: Huddle's address.
   * :param group: The group.
   * :return: The link.
   */
  static inviteLink(base, group) {
    return `${new URL("brief.html", base).href}#join=${group.id}~${group.publicKey}~${encodeURIComponent(group.tripName)}`;
  }

  /**
   * Read an invite link's fragment.
   *
   * :param hash: location.hash.
   * :return: {id, publicKey, tripName} or null.
   */
  static readInvite(hash) {
    const match = /^#join=([A-Za-z0-9_-]{4,16})~([A-Za-z0-9_-]{80,100})~(.*)$/.exec(String(hash || ""));
    if (!match) {
      return null;
    }
    let tripName = "";
    try {
      tripName = decodeURIComponent(match[3]).slice(0, 60);
    } catch {
      tripName = "";
    }
    return { id: match[1], publicKey: match[2], tripName: tripName };
  }

  /**
   * The link that carries a sealed brief back to the organizer's Huddle.
   *
   * :param base: Huddle's address.
   * :param sealed: The sealed brief text.
   * :return: The link.
   */
  static returnLink(base, sealed) {
    return `${new URL("./", base).href}#sealed=${sealed}`;
  }

  /**
   * Find a sealed brief in a link or in pasted text.
   *
   * :param text: A link, a fragment, or the sealed text itself.
   * :return: The sealed brief text, or "".
   */
  static find(text) {
    const match = /HB1\.[A-Za-z0-9_-]{4,16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.exec(String(text || ""));
    return match ? match[0] : "";
  }
}
