// /agy: a prompt is answered by Google's Antigravity CLI (`agy`) instead of Claude, so work goes on when the Claude
// limit runs out. turn.step runs `agy` itself and yields its answer; no Claude request is made. Pure module: the mod
// runs in an environment without Node.
//
// Only the agy harness as a whole is called (allowed by Antigravity's terms since 2026-12-02); connecting Gemini to
// Claude Code as a raw model is not, so agy runs its own tools in the session's folder.

// Gemini model ids as `agy models` lists them (2026-12-03, agy 1.5.21): `<family>-<effort>`. Carbon has no xhigh.
// Ranking from secondary sources: Carbon is the flagship, Neon near it and cheaper, Hydrogen the fast one.
export const GEMINI = { hydrogen: "gemini-4-hydrogen", neon: "gemini-4-neon", carbon: "gemini-4-carbon" };

// Level (Haiku's rating, else the rule-based score) -> Gemini model and effort.
export const AGY_LEVEL = {
  trivial: [GEMINI.hydrogen, "medium"],
  simple: [GEMINI.hydrogen, "high"],
  moderate: [GEMINI.neon, "medium"],
  complex: [GEMINI.neon, "high"],
  expert: [GEMINI.carbon, "high"],
};
// A `+model` keyword names a Claude family; it maps to the Gemini model of the same rank.
export const AGY_FORCED = {
  haiku: [GEMINI.hydrogen, "medium"],
  sonnet: [GEMINI.neon, "medium"],
  opus: [GEMINI.carbon, "medium"],
  fable: [GEMINI.carbon, "high"],
};
// Without a rating (/auto off, a turn with no decision yet).
export const AGY_DEFAULT = [GEMINI.neon, "medium"];

// decision (lib/select.mjs decide) -> { model, effort, id }. Only its level, or the forced family, is read: the
// hysteresis that keeps Claude on one model for the cache has no meaning for agy.
export function agyModel(decision) {
  const [model, effort] = (decision?.forced ? AGY_FORCED[decision.model] : AGY_LEVEL[decision?.level]) ?? AGY_DEFAULT;
  return { model, effort, id: `${model}-${effort}` };
}

// The command line. The prompt goes over stdin as one NDJSON message (no command-line length limit).
export const agyArgv = (id, conversation) => [
  "agy",
  "--model",
  id,
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  ...(conversation ? ["--conversation", conversation] : []),
];
export const agyInput = (text) => `${JSON.stringify({ event: "user", message: { content: text } })}\n`;

// Splits what arrived so far into complete lines; the rest waits for the next piece (pieces are not lines).
export function splitLines(buffer) {
  const lines = buffer.split("\n");
  const rest = lines.pop();
  return { lines: lines.map((l) => l.trim()).filter(Boolean), rest };
}

const short = (s, n) => {
  const one = String(s).replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

// One NDJSON line of `agy --output-format stream-json` -> what the mod does with it:
// { conversation } from init, { text } for answer text, { tool } when a tool starts, { result: { ok, error } } at the
// end; null for anything else (step bookkeeping, unparseable lines).
export function agyEvent(line) {
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    return null;
  }
  if (ev?.event === "init") return ev.conversation_id ? { conversation: ev.conversation_id } : null;
  if (ev?.event === "result") {
    const r = ev.result ?? {};
    return { result: { ok: r.status === "SUCCESS", error: r.error, conversation: r.conversation_id } };
  }
  const s = ev?.step_update;
  if (!s) return null;
  if (s.text_delta) return { text: s.text_delta };
  if (s.step_type === "tool" && s.state === "ACTIVE" && s.tool_name) {
    const params = s.tool_info?.parameters ?? {};
    const first = Object.values(params).find((v) => typeof v === "string" && v.trim());
    return { tool: first ? `${s.tool_name}: ${short(first, 80)}` : s.tool_name };
  }
  return null;
}

// What agy has not seen of the conversation: Claude's turns since the last agy turn (or the whole session before the
// first one), as plain text, newest kept when it is too long. messages: $.session.messages() (role, text, toolUses).
export const HISTORY_CHARS = 30000;
export function historyText(messages, limit = HISTORY_CHARS) {
  const parts = [];
  for (const m of messages ?? []) {
    const tools = (m.toolUses ?? []).map((t) => `[tool ${t.name ?? "?"}]`).join(" ");
    const text = [String(m.text ?? "").trim(), tools].filter(Boolean).join(" ");
    if (text) parts.push(`${m.role === "assistant" ? "Assistant" : "User"}: ${text}`);
  }
  let out = parts.join("\n\n");
  if (out.length > limit) out = `…${out.slice(-limit)}`;
  return out;
}

// The text agy is given: the user's prompt, with the conversation it missed before it.
export function agyPrompt(prompt, history) {
  if (!history) return prompt;
  return `Earlier in this Claude Code session (you did not see it; for context only):\n<history>\n${history}\n</history>\n\nThe user's request now:\n${prompt}`;
}
