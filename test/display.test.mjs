import test from "node:test";
import assert from "node:assert/strict";
import { agyCommand, agyHeader, agyNotice, autoCommand, fableNotice, fallbackNotice, label, labelDetail, labelStyle, logSummary, modelStyle, requestNotice, statusNotice, withFableCommand } from "../lib/display.mjs";

test("/agy: toggles like /auto, warns about agy's own tools; the label, header and log name the Gemini model", () => {
  assert.equal(agyCommand("", false).enabled, true);
  assert.equal(agyCommand("off", true).enabled, false);
  assert.equal(agyCommand("maybe", true).enabled, true);
  assert.match(agyCommand("maybe", true).message, /Usage: \/agy/);
  assert.match(agyCommand("on", false).message, /permission prompts/);
  assert.match(agyNotice(true), /agy on/);
  const d = { decision: { model: "sonnet", effort: "medium", level: "moderate", score: 30, reason: "score" }, agy: { model: "gemini-4-neon", effort: "medium" } };
  assert.equal(label(d), "🔷 Gemini Neon · medium");
  assert.equal(labelDetail(d), "🔷 Gemini Neon · medium · moderate 30 · agy");
  assert.equal(labelDetail({ agy: { model: "gemini-4-neon", effort: "medium" } }), "🔷 Gemini Neon · medium · agy");
  assert.equal(labelStyle(d).color, "suggestion");
  assert.equal(agyHeader("gemini-4-carbon", "high"), "🔷 Gemini Carbon · high (agy)\n\n");
  const log = logSummary([{ t: "2026-12-03T10:00:00.000Z", step: 0, model: "gemini-4-neon", effort: "medium", level: "moderate", score: 30, reason: "agy", agy: "gemini-4-neon-medium", seconds: 12 }]);
  assert.match(log, /Gemini Neon medium {2}moderate \(30\) · agy · agy gemini-4-neon-medium 12s/);
  assert.match(log, /agy turns: 1/);
});

test("a forced model: label without a score, the draft's request line, the log without (null)", () => {
  const decision = { model: "claude-fable-5-2", effort: "medium", level: "forced", score: null, reason: "keyword", forced: true };
  assert.equal(label({ decision }), "🦊 Fable 5.2 · medium");
  assert.equal(labelDetail({ decision }), "🦊 Fable 5.2 · medium · forced");
  assert.equal(labelDetail({ decision: { ...decision, reason: "short-followup" } }), "🦊 Fable 5.2 · medium · forced · short-followup");
  assert.equal(requestNotice("claude-fable-5-2"), "Fable 5.2 requested for this turn");
  assert.equal(modelStyle("fable").color, "merged");
  assert.deepEqual(modelStyle("unknown"), {});
  const log = logSummary([{ t: "2026-11-12T10:00:00.000Z", step: 0, ...decision, responseModel: "claude-fable-5-2" }]);
  assert.match(log, /Fable 5\.2 medium {2}forced · keyword/);
  assert.doesNotMatch(log, /null/);
});

test("the log shows the local clock for a UTC record time, whatever the machine's zone", () => {
  const t = "2026-11-12T13:43:00.000Z";
  const d = new Date(t);
  const pad = (n) => String(n).padStart(2, "0");
  const local = `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const log = logSummary([{ t, step: 0, model: "claude-haiku-5-5", effort: "medium", level: "trivial", score: 0, reason: "score", responseModel: "claude-haiku-5-5" }]);
  assert.ok(log.includes(`  ${local}  Haiku 5.5 medium`), log);
});

test("label: only model and effort, no prefix; the details come from labelDetail; nothing without a decision", () => {
  assert.equal(label(null), undefined);
  assert.equal(labelDetail(null), undefined);
  const decision = { model: "claude-opus-5-5", effort: "medium", level: "complex", score: 49, reason: "score" };
  assert.equal(label({ decision }), "🎼 Opus 5.5 · medium");
  assert.equal(labelDetail({ decision }), "🎼 Opus 5.5 · medium · complex 49");
  assert.equal(label({ decision, responseModel: "claude-haiku-5-5" }), "🍃 Haiku 5.5 · medium");
  assert.equal(label({ decision, responseModel: "claude-sonnet-5-5" }), "🪶 Sonnet 5.5 · medium");
  assert.equal(label({ decision, responseModel: "some-other-model" }), "⚡ some-other-model · medium");
  assert.equal(label({ decision, responseModel: "claude-opus-5-5", sentEffort: "xhigh" }), "🎼 Opus 5.5 · xhigh");
  assert.equal(label({ decision: { ...decision, reason: "short-followup" } }), "🎼 Opus 5.5 · medium");
  assert.equal(labelDetail({ decision: { ...decision, reason: "short-followup" } }), "🎼 Opus 5.5 · medium · complex 49 · short-followup");
  // The style follows the model that answered: Opus decided, Haiku answered → Haiku's.
  assert.deepEqual(labelStyle({ decision }), { icon: "🎼", color: "warning", bold: true });
  assert.deepEqual(labelStyle({ decision, responseModel: "claude-haiku-5-5" }), { icon: "🍃", color: "success" });
  assert.deepEqual(labelStyle({ decision, responseModel: "some-other-model" }), {});
  assert.deepEqual(labelStyle({ decision: { passive: true }, responseModel: "claude-opus-5-5" }), {});
  assert.equal(labelStyle({ decision: { model: "fable" } }).color, "merged");
  assert.equal(label({ decision: { passive: true, reason: "rejected" }, responseModel: "claude-sonnet-5-5" }), "auto ↩ Sonnet 5.5");
  assert.equal(labelDetail({ decision: { passive: true, reason: "rejected" }, responseModel: "claude-sonnet-5-5" }), "auto ↩ Sonnet 5.5");
});

test("statusNotice: on/off and how to change it", () => {
  assert.equal(statusNotice(true), "⚡ auto on · /auto to turn off");
  assert.equal(statusNotice(false), "auto off · /auto to turn on");
});

test("autoCommand: no argument toggles, on/off set, unknown keeps the state", () => {
  assert.equal(autoCommand("", true).enabled, false);
  assert.equal(autoCommand("  ", false).enabled, true);
  for (const a of ["on", "ON"]) assert.equal(autoCommand(a, false).enabled, true, a);
  for (const a of ["off", "OFF"]) assert.equal(autoCommand(a, true).enabled, false, a);
  const unknown = autoCommand("maybe", true);
  assert.equal(unknown.enabled, true);
  assert.match(unknown.message, /Usage: \/auto \[on\|off\]/);
  assert.doesNotMatch(autoCommand("off", true).message, /auto-model-effort/); // Claude Code adds the plugin name itself
});

test("withFableCommand: toggles like /auto, unknown keeps the state; Fable ids are named", () => {
  assert.equal(withFableCommand("", false).enabled, true);
  assert.equal(withFableCommand("OFF", true).enabled, false);
  assert.equal(withFableCommand("on", false).enabled, true);
  const unknown = withFableCommand("maybe", true);
  assert.equal(unknown.enabled, true);
  assert.match(unknown.message, /Usage: \/with-fable \[on\|off\]/);
  assert.doesNotMatch(withFableCommand("on", false).message, /auto-model-effort/);
  assert.equal(fableNotice(true), "🦊 Fable on · /with-fable to turn off");
  assert.equal(fableNotice(false), "Fable off · /with-fable to turn on");
  assert.equal(fallbackNotice("claude-opus-5-5"), "🦊 Fable unavailable · Opus 5.5 answers instead · Esc to cancel · /with-fable off");
  const decision = { model: "claude-fable-5-2", effort: "medium", level: "expert", score: 80, reason: "score" };
  assert.equal(labelDetail({ decision }), "🦊 Fable 5.2 · medium · expert 80");
});

test("logSummary: distribution, actual model/cache totals, fallbacks and skipped", () => {
  assert.equal(logSummary([]), "No records yet.");
  assert.equal(logSummary(undefined), "No records yet.");
  const summary = logSummary([
    { t: "2026-10-11T14:00:00.000Z", step: 0, model: "claude-haiku-5-5", effort: "medium", level: "trivial", score: 0, reason: "score", responseModel: "claude-haiku-5-5", cacheWrite: 100, cacheRead: 0 },
    { t: "2026-10-11T14:00:05.000Z", step: 1, model: "claude-haiku-5-5", effort: "medium", level: "trivial", score: 0, reason: "score", responseModel: "claude-haiku-5-5", cacheWrite: 0, cacheRead: 300 },
    { t: "2026-10-11T14:02:00.000Z", step: 0, model: "claude-opus-5-5", effort: "high", level: "expert", score: 80, reason: "score", responseModel: "claude-sonnet-5-5", fallback: true },
    { t: "2026-10-11T14:03:00.000Z", step: 0, skipped: "off" },
    { t: "2026-10-11T14:04:00.000Z", step: 0, model: "claude-sonnet-5-5", effort: "xhigh", chosenEffort: "medium", level: "simple", score: 12, reason: "score", responseModel: "claude-sonnet-5-5" },
  ]);
  assert.match(summary, /5 model requests, 3 prompt decisions/);
  assert.match(summary, /Haiku 5\.5: 2 requests, write 100, read 300 \(75% read\)/);
  assert.match(summary, /Fallbacks: 1 · Skipped: 1 · Session effort kept: 1/);
  assert.match(summary, /Sonnet 5\.5 xhigh  simple \(12\) · session effort \(mod: medium\)/);
  assert.doesNotMatch(summary, /Opus 5\.5 high .*session effort/);
});
