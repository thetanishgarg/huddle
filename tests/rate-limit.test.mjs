// Unit tests for the provider retry wrapper's request tuning and its daily-limit check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RateLimit } from "../sites/_shared/rate-limit.js";

test("Groq's gpt-oss models get low reasoning effort", () => {
  const body = RateLimit.tune("api.groq.com", JSON.stringify({ model: "openai/gpt-oss-120b", messages: [] }));
  assert.equal(JSON.parse(body).reasoning_effort, "low");
});

test("other providers, other models and a chosen effort are left alone", () => {
  const openai = JSON.stringify({ model: "gpt-5-mini", messages: [] });
  assert.equal(RateLimit.tune("api.openai.com", openai), openai);
  const llama = JSON.stringify({ model: "llama-3.3-70b-versatile" });
  assert.equal(RateLimit.tune("api.groq.com", llama), llama);
  const chosen = JSON.stringify({ model: "openai/gpt-oss-20b", reasoning_effort: "high" });
  assert.equal(RateLimit.tune("api.groq.com", chosen), chosen);
  assert.equal(RateLimit.tune("api.groq.com", "not json"), "not json");
});

test("a daily limit is told apart from a per-minute one", () => {
  assert.ok(RateLimit.isDaily("Rate limit reached for model on tokens per day (TPD): Limit 200000"));
  assert.ok(!RateLimit.isDaily("Rate limit reached on tokens per minute (TPM): Limit 8000. Please try again in 7.6s."));
});
