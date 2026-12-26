// The scripted demo model: its routing, its stream, and the turns of the demo story.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptedModel } from "../sites/_shared/scripted-model.js";

test("answers only this origin's demo model path", () => {
  const origin = "https://example.github.io";
  assert.equal(ScriptedModel.route(`${origin}/huddle/demo-model/v1/chat/completions`, origin), "chat");
  assert.equal(ScriptedModel.route(`${origin}/huddle/demo-model/v1/models`, origin), "models");
  assert.equal(ScriptedModel.route("https://openrouter.ai/api/v1/chat/completions", origin), "");
  assert.equal(ScriptedModel.route("https://other.example/huddle/demo-model/v1/chat/completions", origin), "");
  assert.equal(ScriptedModel.router("https://example.github.io/huddle/"), "https://example.github.io/huddle/demo-model/v1");
});

test("streams text and tool calls as the chat completions API does", () => {
  const text = ScriptedModel.stream({ content: "Hi" });
  assert.match(text, /"content":"Hi"/);
  assert.match(text, /"finish_reason":"stop"/);
  assert.ok(text.endsWith("data: [DONE]\n\n"));
  const calls = ScriptedModel.stream({ toolCalls: [{ name: "website_plan_round", arguments: { nights: 2 } }] });
  assert.match(calls, /"name":"website_plan_round"/);
  assert.match(calls, /"finish_reason":"tool_calls"/);
});

test("the planner plans on the first button and explains itself otherwise", () => {
  const model = new ScriptedModel();
  const system = { role: "system", content: "You are the planner on the Huddle website." };
  const plan = model.reply({ messages: [system, { role: "user", content: "Plan our Lantern Isle weekend, this Friday to Sunday." }] });
  assert.equal(plan.toolCalls[0].name, "website_plan_round");
  const other = model.reply({ messages: [system, { role: "user", content: "What's the weather?" }] });
  assert.match(other.content, /not an AI/);
});

test("the default key starts the runtime and is not the placeholder", () => {
  assert.ok(ScriptedModel.KEY && ScriptedModel.KEY !== "demo");
});
