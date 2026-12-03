import test from "node:test";
import assert from "node:assert/strict";
import { AGY_DEFAULT, GEMINI, agyArgv, agyEvent, agyInput, agyModel, agyPrompt, historyText, splitLines } from "../lib/agy.mjs";

test("agyModel: level picks the Gemini model, a +model keyword its rank, nothing the default", () => {
  assert.deepEqual(agyModel({ level: "trivial", model: "haiku" }), { model: GEMINI.hydrogen, effort: "medium", id: "gemini-4-hydrogen-medium" });
  assert.equal(agyModel({ level: "moderate", model: "sonnet" }).id, "gemini-4-neon-medium");
  assert.equal(agyModel({ level: "complex", model: "opus" }).id, "gemini-4-neon-high");
  assert.equal(agyModel({ level: "expert", model: "opus" }).id, "gemini-4-carbon-high");
  // Hysteresis may have kept Claude on Opus; agy reads only the level.
  assert.equal(agyModel({ level: "simple", model: "opus", reason: "cache-hysteresis" }).id, "gemini-4-hydrogen-high");
  assert.equal(agyModel({ forced: true, level: "forced", model: "opus" }).id, "gemini-4-carbon-medium");
  assert.equal(agyModel({ forced: true, level: "forced", model: "haiku" }).id, "gemini-4-hydrogen-medium");
  assert.equal(agyModel(null).id, `${AGY_DEFAULT[0]}-${AGY_DEFAULT[1]}`);
});

test("agyArgv / agyInput: stream-json both ways, the conversation only when known, the prompt over stdin", () => {
  assert.deepEqual(agyArgv("gemini-4-neon-medium"), ["agy", "--model", "gemini-4-neon-medium", "--input-format", "stream-json", "--output-format", "stream-json"]);
  assert.deepEqual(agyArgv("x", "c1").slice(-2), ["--conversation", "c1"]);
  const line = agyInput('şeftali "tırnak"\nikinci satır');
  assert.ok(line.endsWith("\n"));
  assert.equal(line.trim().split("\n").length, 1);
  assert.deepEqual(JSON.parse(line), { event: "user", message: { content: 'şeftali "tırnak"\nikinci satır' } });
});

test("splitLines: a piece cut mid-line keeps the rest for the next piece", () => {
  assert.deepEqual(splitLines('{"a":1}\n{"b":'), { lines: ['{"a":1}'], rest: '{"b":' });
  assert.deepEqual(splitLines('{"b":2}\r\n\n'), { lines: ['{"b":2}'], rest: "" });
});

test("agyEvent: init, text, tool start, result; anything else is null", () => {
  assert.deepEqual(agyEvent('{"event":"init","conversation_id":"c1","init":{}}'), { conversation: "c1" });
  assert.deepEqual(agyEvent('{"event":"step_update","step_update":{"step_type":"agent_response","state":"ACTIVE","text_delta":"merhaba"}}'), { text: "merhaba" });
  assert.deepEqual(
    agyEvent('{"event":"step_update","step_update":{"step_type":"tool","state":"ACTIVE","tool_name":"run_command","tool_info":{"parameters":{"CommandLine":"Get-ChildItem   lib"}}}}'),
    { tool: "run_command: Get-ChildItem lib" },
  );
  assert.equal(agyEvent('{"event":"step_update","step_update":{"step_type":"tool","state":"DONE","tool_name":"run_command"}}'), null);
  assert.deepEqual(agyEvent('{"event":"result","result":{"status":"SUCCESS","conversation_id":"c1"}}'), { result: { ok: true, error: undefined, conversation: "c1" } });
  assert.equal(agyEvent('{"event":"result","result":{"status":"ERROR","error":"quota"}}').result.ok, false);
  assert.equal(agyEvent("not json"), null);
});

test("historyText / agyPrompt: what agy missed goes before the prompt, newest kept when long", () => {
  const msgs = [
    { role: "user", text: "dosyayı düzelt", toolUses: [] },
    { role: "assistant", text: "Düzelttim.", toolUses: [{ name: "Edit" }] },
    { role: "user", text: "", toolUses: [] },
  ];
  assert.equal(historyText(msgs), "User: dosyayı düzelt\n\nAssistant: Düzelttim. [tool Edit]");
  assert.equal(historyText([]), "");
  assert.ok(historyText([{ role: "user", text: "a".repeat(50) }], 20).startsWith("…"));
  assert.equal(historyText([{ role: "user", text: "a".repeat(50) }], 20).length, 21);
  assert.equal(agyPrompt("soru", ""), "soru");
  assert.match(agyPrompt("soru", "User: x"), /<history>\nUser: x\n<\/history>[\s\S]*soru$/);
});
