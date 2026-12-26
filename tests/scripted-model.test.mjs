// The browser test's scripted stand-in model: its stream and the first turns of the demo.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptedModel } from "./e2e/scripted-model.mjs";

test("streams text and tool calls as the chat completions API does", () => {
  const text = ScriptedModel.stream({ content: "Hi" });
  assert.match(text, /"content":"Hi"/);
  assert.match(text, /"finish_reason":"stop"/);
  assert.ok(text.endsWith("data: [DONE]\n\n"));
  const calls = ScriptedModel.stream({ toolCalls: [{ name: "website_plan_round", arguments: { nights: 2 } }] });
  assert.match(calls, /"name":"website_plan_round"/);
  assert.match(calls, /"finish_reason":"tool_calls"/);
});

test("the planner plans on the first prompt", () => {
  const model = new ScriptedModel();
  const system = { role: "system", content: "You are the planner on the Huddle website." };
  const plan = model.reply({ messages: [system, { role: "user", content: "Plan our Lantern Isle weekend, this Friday to Sunday." }] });
  assert.equal(plan.toolCalls[0].name, "website_plan_round");
});
