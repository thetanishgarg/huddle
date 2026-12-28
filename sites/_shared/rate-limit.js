// Waits and retries when an AI provider answers "too many requests" (HTTP 429).
//
// Free plans allow few requests a minute: Groq's free plan allows 10 requests and 8,000
// tokens a minute, and one Huddle round makes several model calls (Huddle's planner and
// each seller's desk). Without this, the runtime stops the turn at the first 429. With
// it, the page waits as long as the provider asks (its retry-after header, or the "try
// again in 7.5s" in its message), says so in the page, and sends the same request again.
// Copied into each site's js/shared/ folder by scripts/build.mjs.

/**
 * Retries model requests that a provider rate-limits.
 */
export class RateLimit {
  /** The most attempts for one request. */
  static ATTEMPTS = 8;

  /** The longest single wait, in seconds. */
  static MAX_WAIT = 65;

  /**
   * How long the provider asks us to wait.
   *
   * :param headers: The response headers.
   * :param text: The response body.
   * :return: Seconds to wait.
   */
  static waitSeconds(headers, text) {
    const header = Number.parseFloat(headers?.get?.("retry-after") || "");
    if (Number.isFinite(header) && header > 0) {
      return Math.min(RateLimit.MAX_WAIT, Math.ceil(header) + 1);
    }
    const match = /try again in\s+(?:(\d+)m)?\s*([\d.]+)\s*(ms|s)/i.exec(String(text || ""));
    if (match) {
      const minutes = Number(match[1] || 0);
      const amount = Number.parseFloat(match[2]);
      const seconds = minutes * 60 + (match[3].toLowerCase() === "ms" ? amount / 1000 : amount);
      return Math.min(RateLimit.MAX_WAIT, Math.max(2, Math.ceil(seconds) + 1));
    }
    return 20;
  }

  /**
   * Wait, unless the request is cancelled.
   *
   * :param seconds: How long.
   * :param signal: The request's AbortSignal, if any.
   * :return: A promise that resolves after the wait, or rejects when cancelled.
   */
  static sleep(seconds, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason || new DOMException("Aborted", "AbortError"));
        return;
      }
      const timer = setTimeout(resolve, seconds * 1000);
      signal?.addEventListener?.("abort", () => {
        clearTimeout(timer);
        reject(signal.reason || new DOMException("Aborted", "AbortError"));
      }, { once: true });
    });
  }

  /**
   * Make chat completions requests retry on HTTP 429. Safe to call more than once.
   *
   * :param scope: The page's global object.
   */
  static install(scope = globalThis) {
    if (scope.__huddleRateLimit) {
      return;
    }
    scope.__huddleRateLimit = true;
    const realFetch = scope.fetch.bind(scope);
    scope.fetch = async (input, init) => {
      let url;
      try {
        url = new URL(typeof input === "string" ? input : input?.url || String(input), scope.location.href);
      } catch {
        return realFetch(input, init);
      }
      if (!/\/chat\/completions$/.test(url.pathname) || typeof init?.body !== "string") {
        return realFetch(input, init);
      }
      for (let attempt = 1; ; attempt += 1) {
        const response = await realFetch(input, init);
        if (response.status !== 429 || attempt >= RateLimit.ATTEMPTS) {
          return response;
        }
        const text = await response.text().catch(() => "");
        const seconds = RateLimit.waitSeconds(response.headers, text);
        scope.dispatchEvent?.(new CustomEvent("huddle:ratelimit", { detail: { host: url.host, seconds: seconds, attempt: attempt } }));
        await RateLimit.sleep(seconds, init.signal);
        scope.dispatchEvent?.(new CustomEvent("huddle:ratelimit-done", { detail: { host: url.host } }));
      }
    };
  }
}
