# Mod surface (compact map for the weekly release check)

Purpose: the weekly cloud routine "Claude Code ve Desktop sürüm takibi" reads THIS file instead of `lib/` and `hooks/register.ts` (about 12k tokens of code) to judge release notes. Keep it short and current: update it in the same commit whenever a hook, a `$.` call or a Claude Code internal the mod relies on is added or removed. This file only lists what could break or what a release could improve.

## What the mod does

`auto-model-effort` picks the model and effort for every main-conversation model request. On each typed prompt it rates difficulty (Haiku triage over raw `/v1/messages`, rule-based score as fallback), then maps score to model family (haiku/sonnet/opus, optional fable) and effort. Slash commands: `/auto`, `/auto-log`, `/with-fable`, `/agy`. With `/agy on` (opt-in, per session) a typed prompt's first step is answered by Google's Antigravity CLI (`agy`, Gemini) instead of Claude: no `next()`, the hook yields agy's streamed text plus a `stop` chunk itself. It runs in the CLI and in Claude Desktop's Code tab.

## Hooks (events the mod registers)

`turn.start`, `turn.step` (rewrites model/effort with `next({...e, model, effort})`, retries once on the session model if the rewritten request yields no content; with `/agy` on, answers without `next()` by yielding its own `text` and `stop` chunks), `session.start`, `command.run`, `prompt.edit`, `prompt.change`, `ui.render` (components `SessionMode`, `AbovePrompt`).

## `$` API calls used

- `$.http.fetch` + `$.session.authorize()`: raw Haiku triage call (needs Claude Code's identity line as first system block; no `anthropic-beta` header).
- `$.session.messages({ as: 'api' })`: context estimate and screenshots of the prompt; plain `$.session.messages()` also gives `/agy` the part of the conversation agy missed.
- `$.process.spawn` (`/agy` only): runs `agy` with `input` (stdin NDJSON) and reads its `stream-json` output; `next.signal` (Esc) kills the child (verified 2026-12-03 on CLI and Desktop, despite the types' "CLI only"). A `turn.step` generator's 10 s budget does not count waiting on the child (a 90 s agy task passed).
- `$.store.get/set` (decisions log, learned model ids), `$.state.get/set` (label shared with token-weather), `$.fs.read/list` (model catalog cache), `$.command.register`, `$.ui.invalidate/resolve/status/log`, `$.clock.now/after`, `$.env.get`, `$.model.complete` (fallback path only).

## Claude Code internals the mod depends on

- Model catalog cache `<config dir>/cache/model-catalog/*.json` (new models and the default/"Recommended" effort are read from it).
- Full model ids in `turn.step` (aliases were not resolved before 2.1.309).
- Incoming `e.effort` of `xhigh`/`max` (ultrathink) is passed through as is.
- Opaque `engine` stream chunks (do not count as a response); `usage`/`stopReason` null when no response arrived.
- Plugin marketplace `anqarium` (GitHub source, update detected by `version` in `plugin.json`).
- Desktop: `SessionMode` is not drawn there, so the label goes through `AbovePrompt` / token-weather. Remote Control (phone) attaches no mod surface.
- A `turn.step` hook may answer without `next()` (its yielded text is recorded in the transcript and a later Claude request accepts it; no usage, cost 0).
- External: `agy` CLI flags (`--model`, `--conversation`, `--input-format/--output-format stream-json`, stdin message `{"event":"user","message":{"content":…}}`, output events `init`, `step_update.text_delta`, tool `step_update`, `result`) and its model ids (`gemini-4-{hydrogen,neon,carbon}-{low..high}`), checked on agy 1.5.21. An agy release can break these without any Claude Code change.
- Tool search behind a custom `ANTHROPIC_BASE_URL` (only relevant to the old proxy path and the spike observer).

## Not used today (ideas a release could unlock)

An official prompt-only small-model call to replace the raw triage request; model alias resolution inside `turn.step`; any mod surface on mobile / Remote Control; a hook that can bind keys.

## Open report issues

#4 (ultrathink xhigh vs `turn.step`), #7 (2.1.318 headless `turn.step` fixes).
