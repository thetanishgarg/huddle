// Calendar helpers shared by the Huddle sites. Dates are plain "YYYY-MM-DD" strings in
// the visitor's own calendar, so every site in one browser agrees on what "today" is.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * Date arithmetic on "YYYY-MM-DD" strings, with no time zones involved.
 */
export class Dates {
  /** Weekday names, Sunday first, as Date.getUTCDay() numbers them. */
  static WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  /** Month names for labels. */
  static MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /**
   * Today's date in the visitor's calendar. Tests and demos may pin it by setting
   * globalThis.HUDDLE_TODAY to a "YYYY-MM-DD" string.
   *
   * :return: Today as "YYYY-MM-DD".
   */
  static today() {
    const pinned = globalThis.HUDDLE_TODAY;
    if (typeof pinned === "string" && Dates.isIso(pinned)) {
      return pinned;
    }
    const now = new Date();
    return Dates.fromParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  /**
   * Build a date string from its parts.
   *
   * :param year: The full year.
   * :param month: The month, 1 to 12.
   * :param day: The day of the month.
   * :return: The date as "YYYY-MM-DD".
   */
  static fromParts(year, month, day) {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  /**
   * Tell whether a value is a real calendar date written as "YYYY-MM-DD".
   *
   * :param value: Any value.
   * :return: True for a valid date string.
   */
  static isIso(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  /**
   * Turn a date string into a UTC Date at midnight.
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :return: The Date.
   */
  static toUtc(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }

  /**
   * Add days to a date.
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :param days: Days to add, negative to go back.
   * :return: The new date as "YYYY-MM-DD".
   */
  static addDays(iso, days) {
    const date = Dates.toUtc(iso);
    date.setUTCDate(date.getUTCDate() + days);
    return Dates.fromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  /**
   * Count the days from one date to another.
   *
   * :param from: The first date.
   * :param to: The second date.
   * :return: Whole days, negative when to is before from.
   */
  static daysBetween(from, to) {
    return Math.round((Dates.toUtc(to) - Dates.toUtc(from)) / 86400000);
  }

  /**
   * The weekday of a date, 0 for Sunday to 6 for Saturday.
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :return: The weekday number.
   */
  static weekday(iso) {
    return Dates.toUtc(iso).getUTCDay();
  }

  /**
   * A readable label, such as "Sat, Jan 16, 2027".
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :return: The label.
   */
  static label(iso) {
    const date = Dates.toUtc(iso);
    return `${Dates.WEEKDAYS[date.getUTCDay()]}, ${Dates.MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
  }

  /**
   * A short label, such as "Sat 16 Jan".
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :return: The label.
   */
  static short(iso) {
    const date = Dates.toUtc(iso);
    return `${Dates.WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${Dates.MONTHS[date.getUTCMonth()]}`;
  }

  /**
   * The date written without dashes, as offer codes carry it.
   *
   * :param iso: The date as "YYYY-MM-DD".
   * :return: "YYYYMMDD".
   */
  static compact(iso) {
    return iso.replaceAll("-", "");
  }

  /**
   * Read a date written without dashes.
   *
   * :param text: "YYYYMMDD".
   * :return: "YYYY-MM-DD", or null when it is not a real date.
   */
  static fromCompact(text) {
    if (typeof text !== "string" || !/^\d{8}$/.test(text)) {
      return null;
    }
    const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
    return Dates.isIso(iso) ? iso : null;
  }

  /**
   * The first date on or after a start date that falls on a weekday.
   *
   * :param fromIso: Where to start looking.
   * :param weekday: 0 for Sunday to 6 for Saturday.
   * :return: The date as "YYYY-MM-DD".
   */
  static nextWeekday(fromIso, weekday) {
    const gap = (weekday - Dates.weekday(fromIso) + 7) % 7;
    return Dates.addDays(fromIso, gap);
  }

  /**
   * The Friday the group plans around: the first Friday at least three days away, so
   * there is time to agree and book.
   *
   * :param todayIso: Today, or omit for Dates.today().
   * :return: That Friday as "YYYY-MM-DD".
   */
  static comingFriday(todayIso = Dates.today()) {
    return Dates.nextWeekday(Dates.addDays(todayIso, 3), 5);
  }
}
