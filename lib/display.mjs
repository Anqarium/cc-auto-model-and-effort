// Everything the mod shows: the label next to the prompt, the status notice, /auto and /auto-log text.
// Pure module: the mod runs in an environment without Node.
// "claude-opus-5-5" -> "Opus 5.5" (a trailing date is ignored); a bare family alias -> "Opus"; anything else as is.
const displayName = (model) => {
  const m = /^claude-(haiku|sonnet|opus|fable)(?:-(\d+)(?:-(\d{1,2})(?!\d))?)?/.exec(model ?? "") ?? /^(haiku|sonnet|opus|fable)$/.exec(model ?? "");
  if (!m) return model ?? "?";
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  return m[2] ? `${family} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : family;
};

// "high" -> "High", "xhigh" -> "Xhigh". Shown only: requests and the log keep the API's lowercase ids.
const effortName = (effort) => (effort ? effort[0].toUpperCase() + effort.slice(1) : effort);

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
    const key = `${displayName(r.model)} / ${effortName(r.effort)}`;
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
  lines.push("", `Fallbacks: ${fallbacks} · Skipped: ${skipped} · Session effort kept: ${kept}`, "", `Last ${Math.min(lastCount, prompts.length)} decisions:`);
  for (const r of prompts.slice(-lastCount)) {
    const time = localTime(r.t);
    lines.push(`  ${time}  ${displayName(r.model)} ${effortName(r.effort)}  ${r.level}${r.score == null ? "" : ` (${r.score})`}${r.reason !== "score" ? ` · ${r.reason}` : ""}${r.triageNote ? ` (${r.triageNote})` : ""}${r.images ? ` · ${r.images} image${r.images > 1 ? "s" : ""}` : ""}${r.chosenEffort ? ` · session effort (mod: ${effortName(r.chosenEffort)})` : ""}`);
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
};
// A family's style ({icon, color, bold}), e.g. to paint a model name typed in the prompt; {} for an unknown one.
export const modelStyle = (family) => STYLES[family] ?? {};

export function labelStyle(d) {
  const k = d?.decision ?? {};
  if (!d || k.passive) return {};
  const family = /haiku|sonnet|opus|fable/i.exec(String(d.responseModel ?? k.model ?? ""))?.[0].toLowerCase();
  return STYLES[family] ?? {};
}

// The lasting label: only the model and the effort actually sent. The rating details come from labelDetail().
export function label(d) {
  if (!d) return undefined;
  const k = d.decision ?? {};
  if (k.passive) return `auto ↩ ${displayName(d.responseModel)}`;
  return [`${labelStyle(d).icon ?? "⚡"} ${displayName(d.responseModel ?? k.model)}`, effortName(d.sentEffort ?? k.effort)].filter(Boolean).join(" · ");
}

// The full line (level, score, exceptional reason): shown for a few seconds after a decision, then back to label()
// (user's request 2026-11-25: the lasting label was crowded).
export function labelDetail(d) {
  if (!d) return undefined;
  const k = d.decision ?? {};
  if (k.passive) return label(d);
  const parts = [label(d), k.forced ? "forced" : `${k.level} ${k.score ?? "-"}`];
  if (k.reason && k.reason !== "score" && k.reason !== "keyword") parts.push(k.reason);
  return parts.filter(Boolean).join(" · ");
}
