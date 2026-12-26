// Money for display: whole rupees, grouped the Indian way, such as ₹23,930.
// Offer codes and seller requests keep plain digits; only text people read uses this.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * Write an amount of rupees for people to read.
 *
 * :param amount: Whole rupees.
 * :return: The text, such as "₹23,930".
 */
export function rupees(amount) {
  return `₹${Math.round(Number(amount)).toLocaleString("en-IN")}`;
}
