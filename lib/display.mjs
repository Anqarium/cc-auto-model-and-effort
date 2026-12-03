// Everything the mod shows: the label next to the prompt, the status notice, /auto and /auto-log text.
// Pure module: the mod runs in an environment without Node.
// "claude-opus-5-5" -> "Opus 5.5" (a trailing date is ignored); a bare family alias -> "Opus"; anything else as is.
// "gemini-4-neon" (an /agy model, effort apart) -> "Gemini Neon".
const displayName = (model) => {
  const g = /^gemini-\d+-([a-z]+)$/.exec(model ?? "");
  if (g) return `Gemini ${g[1][0].toUpperCase()}${g[1].slice(1)}`;
  const m = /^claude-(haiku|sonnet|opus|fable)(?:-(\d+)(?:-(\d{1,2})(?!\d))?)?/.exec(model ?? "") ?? /^(haiku|sonnet|opus|fable)$/.exec(model ?? "");
  if (!m) return model ?? "?";
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  return m[2] ? `${family} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : family;
};

// Records keep UTC ISO timestamps; the log shows the local clock as MM-DD HH:mm. "" when t is missing or invalid.
const localTime = (t) => {
  const d = new Date(t ?? NaN);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// The /auto-log command: a summary of the records in $.store. Each record is one main-conversation model request:
// chosenEffort is set only when the session's xhigh/max (ultrathink) was sent instead of the mod's own effort.
// { t, step, model, effort, level, score, reason, triageNote?, images?, chosenEffort?, responseModel?, cacheWrite?, cacheRead?, fallback?, skipped? }
export function logSummary(records, lastCount = 15) {
  if (!records?.length) return "No records yet.";
  const models = {};
  for (const r of records) {
    if (!r.responseModel) continue;
    const m = (models[displayName(r.responseModel)] ??= { requests: 0, write: 0, read: 0 });
    m.requests++;
    m.write += r.cacheWrite ?? 0;
    m.read += r.cacheRead ?? 0;
  }
  const prompts = records.filter((r) => r.step === 0 && !r.skipped);
  const distribution = {};
  for (const r of prompts) {
    const key = `${displayName(r.model)} / ${r.effort}`;
    distribution[key] = (distribution[key] ?? 0) + 1;
  }

  const lines = [`${records.length} model requests, ${prompts.length} prompt decisions`, "", "Decisions:"];
  for (const [key, n] of Object.entries(distribution).sort((a, b) => b[1] - a[1])) lines.push(`  ${key}: ${n}`);
  lines.push("", "Actual model and cache (tokens):");
  for (const [name, v] of Object.entries(models)) {
    const ratio = v.write + v.read ? Math.round((v.read / (v.write + v.read)) * 100) : 0;
    lines.push(`  ${name}: ${v.requests} requests, write ${v.write}, read ${v.read} (${ratio}% read)`);
  }
  const fallbacks = records.filter((r) => r.fallback).length;
  const skipped = records.filter((r) => r.skipped).length;
  const kept = prompts.filter((r) => r.chosenEffort).length;
  const agy = prompts.filter((r) => r.agy).length;
  lines.push("", `Fallbacks: ${fallbacks} · Skipped: ${skipped} · Session effort kept: ${kept}${agy ? ` · agy turns: ${agy}` : ""}`, "", `Last ${Math.min(lastCount, prompts.length)} decisions:`);
  for (const r of prompts.slice(-lastCount)) {
    const time = localTime(r.t);
    lines.push(`  ${time}  ${displayName(r.model)} ${r.effort}  ${r.level}${r.score == null ? "" : ` (${r.score})`}${r.reason !== "score" ? ` · ${r.reason}` : ""}${r.triageNote ? ` (${r.triageNote})` : ""}${r.images ? ` · ${r.images} image${r.images > 1 ? "s" : ""}` : ""}${r.chosenEffort ? ` · session effort (mod: ${r.chosenEffort})` : ""}${r.agy ? ` · agy ${r.agy}${r.seconds != null ? ` ${r.seconds}s` : ""}` : ""}`);
  }
  return lines.join("\n");
}

// Shown for a few seconds at startup and after /auto.
export const statusNotice = (enabled) => (enabled ? "⚡ auto on · /auto to turn off" : "auto off · /auto to turn on");

// The /auto command: no argument toggles, "on" turns on, "off" turns off. Returns the new state and a message.
// The message does not start with the plugin name: Claude Code prefixes command output with it.
export function autoCommand(args, enabled) {
  const a = String(args ?? "").trim().toLowerCase();
  const next = a === "" ? !enabled : a === "on" ? true : a === "off" ? false : null;
  if (next === null) return { enabled, message: `Unknown argument: "${a}". Usage: /auto [on|off]` };
  return {
    enabled: next,
    message: next
      ? "On: model and effort are picked automatically for every prompt."
      : "Off for this session: the session's own model and effort are used. Turn back on with /auto on.",
  };
}

// Shown above the prompt while the draft names a model (lib/select.mjs forcedModel), like ultracode's line.
export const requestNotice = (model) => `${displayName(model)} requested for this turn`;

// Shown for a few seconds after /with-fable.
export const fableNotice = (enabled) => (enabled ? "🦊 Fable on · /with-fable to turn off" : "Fable off · /with-fable to turn on");

// Shown for a few seconds when a Fable request failed and Opus answers instead (the usage limit): Esc cancels the
// answer, /with-fable off stops routing to Fable.
export const fallbackNotice = (model) => `🦊 Fable unavailable · ${displayName(model)} answers instead · Esc to cancel · /with-fable off`;

// The /with-fable command: no argument toggles, "on" turns on, "off" turns off. Returns the new state and a message.
export function withFableCommand(args, enabled) {
  const a = String(args ?? "").trim().toLowerCase();
  const next = a === "" ? !enabled : a === "on" ? true : a === "off" ? false : null;
  if (next === null) return { enabled, message: `Unknown argument: "${a}". Usage: /with-fable [on|off]` };
  return {
    enabled: next,
    message: next
      ? "On for this session: prompts rated expert go to Fable (about twice Opus's price per token) and stay on it in a long conversation. If the plan cannot call the newest Fable, the request falls back to the session's own model."
      : "Off: Fable is no longer picked, expert prompts use Opus. Turn back on with /with-fable on.",
  };
}

// Shown for a few seconds after /agy.
export const agyNotice = (enabled) => (enabled ? "🔷 agy on · Gemini answers · /agy to turn off" : "agy off · Claude answers · /agy to turn on");

// The /agy command: no argument toggles, "on" turns on, "off" turns off. Returns the new state and a message.
export function agyCommand(args, enabled) {
  const a = String(args ?? "").trim().toLowerCase();
  const next = a === "" ? !enabled : a === "on" ? true : a === "off" ? false : null;
  if (next === null) return { enabled, message: `Unknown argument: "${a}". Usage: /agy [on|off]` };
  return {
    enabled: next,
    message: next
      ? "On for this session: every prompt is answered by Gemini through the Antigravity CLI (agy), picked by the prompt's rating, and no Claude request is made. agy edits files and runs commands with its own tools, outside Claude Code's permission prompts and /rewind. Screenshots are not passed on. Turn off with /agy off."
      : "Off: Claude answers again and sees agy's answers in the conversation. Turn back on with /agy on.",
  };
}

// The first line of an agy answer: the transcript keeps it, so Claude later knows the answer was Gemini's, not its own.
export const agyHeader = (model, effort) => `🔷 ${displayName(model)} · ${effort} (agy)\n\n`;

// The mode label right of the prompt (SessionMode). Unlike $.ui.status, Claude Code does not prefix it
// with the plugin name. undefined without a decision: no label is shown.
// d: { decision?, responseModel?, sentEffort? }. Once a response arrived, the model the API reported is shown,
// and the effort actually sent (an ultrathink turn's xhigh) wins over the decision's;
// only exceptional reasons are appended.
// Every model gets an icon tied to its name (user's request 2026-11-12): a haiku is a short nature poem (a leaf),
// a sonnet a poem written with a quill, an opus a musical work (a score), a fable an Aesop tale (the fox).
// Colors are theme keys, so they follow the light/dark theme: `success` green, `permission` blue-violet,
// `warning` amber, `merged` purple. The big two are bold. ⚡ is left for an unknown model.
const STYLES = {
  haiku: { icon: "🍃", color: "success" },
  sonnet: { icon: "🪶", color: "permission" },
  opus: { icon: "🎼", color: "warning", bold: true },
  fable: { icon: "🦊", color: "merged", bold: true },
  // /agy: Gemini through the Antigravity CLI.
  gemini: { icon: "🔷", color: "suggestion" },
};
// A family's style ({icon, color, bold}), e.g. to paint a model name typed in the prompt; {} for an unknown one.
export const modelStyle = (family) => STYLES[family] ?? {};

// d.agy: { model, effort } when the last answer came from agy.
export function labelStyle(d) {
  if (d?.agy) return STYLES.gemini;
  const k = d?.decision ?? {};
  if (!d || k.passive) return {};
  const family = /haiku|sonnet|opus|fable/i.exec(String(d.responseModel ?? k.model ?? ""))?.[0].toLowerCase();
  return STYLES[family] ?? {};
}

// The lasting label: only the model and the effort actually sent. The rating details come from labelDetail().
export function label(d) {
  if (!d) return undefined;
  if (d.agy) return `${STYLES.gemini.icon} ${displayName(d.agy.model)} · ${d.agy.effort}`;
  const k = d.decision ?? {};
  if (k.passive) return `auto ↩ ${displayName(d.responseModel)}`;
  return [`${labelStyle(d).icon ?? "⚡"} ${displayName(d.responseModel ?? k.model)}`, d.sentEffort ?? k.effort].filter(Boolean).join(" · ");
}

// The full line (level, score, exceptional reason): shown for a few seconds after a decision, then back to label()
// (user's request 2026-11-25: the lasting label was crowded).
export function labelDetail(d) {
  if (!d) return undefined;
  const k = d.decision ?? {};
  if (d.agy) return [label(d), k.forced ? "forced" : k.level ? `${k.level} ${k.score ?? "-"}` : undefined, "agy"].filter(Boolean).join(" · ");
  if (k.passive) return label(d);
  const parts = [label(d), k.forced ? "forced" : `${k.level} ${k.score ?? "-"}`];
  if (k.reason && k.reason !== "score" && k.reason !== "keyword") parts.push(k.reason);
  return parts.filter(Boolean).join(" · ");
}
