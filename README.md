# cc-auto-model-and-effort

A Claude Code plugin (mod: `auto-model-effort`) that automatically picks the model and effort level for each prompt based on how hard it looks. Works with a Claude subscription (OAuth); no proxy or background process needed.

## Install

### Requirements

- Claude Code 2.1.296 or newer (the mod API is in early access and may change between versions).
- A Claude subscription (OAuth login). It was developed and tested on one; no proxy, background process or extra dependencies are needed.
- Node is only needed to run the tests, not to use the plugin.

### From GitHub

```
claude plugin marketplace add Anqarium/cc-auto-model-and-effort
claude plugin install auto-model-effort@anqarium
```

Then start `claude` as usual (or run `/reload-plugins` in a session that is already open). The mode label `⚡ auto on` appears for a few seconds at startup. The plugin is installed at user scope, so it applies to every project.

### Update and uninstall

```
claude plugin marketplace update anqarium
claude plugin update auto-model-effort@anqarium
claude plugin uninstall auto-model-effort@anqarium
```

Updates are detected by the `version` in `.claude-plugin/plugin.json`. Run `/reload-plugins` in open sessions afterwards.

### From a local clone

```
claude plugin marketplace add <path to this repo>
claude plugin install auto-model-effort@anqarium
```

Or load it for one session only, without installing: `claude --plugin-dir <path to this repo>`.

### Check that it works

Run `claude plugin list` (it should show `auto-model-effort@anqarium`), send a prompt, then run `/auto-log` to see the model and effort chosen for it.

## Usage

Once installed, plain `claude` is enough. Whatever model the session starts on (or you switch to with `/model`), every prompt gets a 0–100 difficulty score, rated by Haiku (see [How the rating works](#how-the-rating-works)):

| Prompt | Score | Model / effort |
|---|---|---|
| Clearly mechanical (rename, typo, list…) | 0–5 | Haiku / medium |
| No clear difficulty signal, or moderate | 0–30 | Sonnet / medium |
| Moderately hard (a heavy signal plus analysis: investigate and compare a race condition…) | 31–40 | Sonnet / high |
| Hard (architecture + design, root cause + security…) | 41–75 | Opus / medium |
| Very hard and many-sided | 76+ | Opus / high |

Medium is every model's default effort, so it covers the widest range; low is never used. The built-in fallback rules understand English and Turkish prompts. Subagents keep their own model. The chosen model and effort show as a label right of the prompt, with an icon and color tied to the model's name: green `🍃 Haiku 5.5` (a haiku is a short nature poem), blue-violet `🪶 Sonnet 5.5 · medium · simple 12` (a poem written with a quill), bold amber `🎼 Opus 5.5 · medium · complex 49` (an opus is a musical work) and bold purple `🦊 Fable 5.2 · high · expert 94` (the fox of Aesop's fables).

To force a specific model, type `/auto off`: routing stops for that session and your chosen model is used; `/auto on` turns it back on, `/auto` alone toggles. Every new session starts on. At startup and after `/auto`, a notice (`⚡ auto on · /auto to turn off` or `auto off · /auto to turn on`) shows for a few seconds. If a rewritten request is rejected, the same request is sent again on the session's own model.

**Fable (opt-in, 4 models instead of 3):** Fable costs about twice Opus per token, so it is never used by default. Type `/with-fable` (or `/with-fable on`) to let prompts rated expert (above 65) go to Fable instead of Opus; effort is Fable's default (medium), one step up above 85. Once on, it stays on Fable in a long conversation (the same no-downgrade rule as the other models, above 30K tokens) so the cache is kept. `/with-fable off` (or `/with-fable` alone to toggle) turns it off and a standing Fable decision goes back to Opus. It applies to the current session only; every new session starts with Fable off. Fable has its own usage limit: if a Fable request yields no answer (limit reached, or your plan cannot call the newest Fable), it is sent again on Opus and a notice `🦊 Fable unavailable · Opus 5.5 answers instead · Esc to cancel · /with-fable off` shows for a few seconds; the rest of that prompt stays on Opus.

**Naming a model:** write `+fable`, `+opus`, `+sonnet` or `+haiku` in the prompt and that prompt goes to that model, like `ultrathink` (the Haiku rating is skipped, effort is the model's default, `+fable` works even with `/with-fable` off). While you type, the name is painted in its model's color and a line above the prompt, on the right of the band, says `Fable 5.2 requested for this turn`. A plain name without `+` ("Haiku gave the wrong answer") is only a mention and forces nothing. A follow-up such as "go on" stays on the named model; the next real prompt is rated as usual. With several names the most capable wins; `a+fable` or `+fable.md` do not count.

A prompt with a screenshot never goes to Haiku (a trivial one stays on Sonnet).

**Gemini when Claude runs out (`/agy`, opt-in):** with Google's Antigravity CLI (`agy`) installed and signed in, `/agy on` sends every typed prompt of the session to Gemini through `agy` instead of Claude, so work goes on when your Claude limit is reached. No Claude request is made for the answer. The prompt's rating picks the Gemini model: trivial → Hydrogen medium, simple → Hydrogen high, moderate → Neon medium, complex → Neon high, expert → Carbon high (`+haiku`/`+sonnet`/`+opus`/`+fable` map to Hydrogen/Neon/Carbon/Carbon high). The rating still asks Haiku while Claude has quota and falls back to the local rules once it does not; with `/auto off` Neon medium is used. The answer starts with `🔷 Gemini Neon · medium (agy)` and shows a `› tool: …` line for each tool agy starts; the label shows the Gemini model. Each session keeps one agy conversation, so Gemini remembers its earlier turns, and is given the part of the conversation it missed (up to the last 30,000 characters). After `/agy off` Claude answers again and sees agy's answers in the conversation. Know the limits: agy edits files and runs commands with its own tools, outside Claude Code's permission prompts and `/rewind`; screenshots are not passed on; Claude Code's MCP servers, skills and hooks are not available to agy. If agy fails, the error is shown and Claude is not asked. Every new session starts with `/agy` off. Only the agy harness as a whole is called, the use Google announced as allowed on 2 December 2026 (calling the agy harness from other harnesses); connecting Gemini to Claude Code as a raw model is not done. Check Antigravity's current terms yourself before relying on it.

`/auto-log` summarizes the decisions, the model that actually answered, and cache usage.

**Where the label shows:** in the terminal, right of the prompt. In the Claude desktop app's Code tab the plugin routes the same way, but the label is drawn inside the band of the token-weather plugin (a separate plugin in the same `anqarium` marketplace) when it is installed (update both together); without it, the label sits on its own row above the prompt. A Remote Control session viewed in the Claude phone app shows no plugin drawing; run `/auto-log` there instead.

## How the rating works

For each prompt you type, the plugin sends one small extra request to Claude Haiku. Haiku sees only that prompt (not the conversation) plus any screenshots attached to it, and replies with a single number from 0 to 100. That number picks the model and effort in the table above.

What this means for you:

- **Quota and latency:** one extra Haiku request per typed prompt counts against your subscription quota and adds a few seconds before the answer starts. Screenshots are billed again for that request. Short follow-ups such as "go on" skip it.
- **Privacy:** the prompt text and screenshots go to `api.anthropic.com`, the same service Claude Code already talks to, using the session's own credential. Nothing is sent anywhere else, and the plugin has no server or telemetry.
- **Fallback:** if the Haiku call fails or returns something unusable, a local rule-based score (keywords, code and length signals) is used instead. `/auto-log` shows when that happened and why.
- **Local data:** decisions are kept in the plugin's own store (the last 2000 requests) for `/auto-log`. They hold scores and model names, not your prompt text.

## What the plugin runs and sends

The plugin is one hooks module (`hooks/register.ts` with the pure logic in `lib/`), loaded by Claude Code's mod API. It has no dependencies. It runs no shell commands, scripts or package installs; the one subprocess is `agy`, only while `/agy` is on (below).

- **Subprocess (`/agy` only):** `agy --model <gemini model> --input-format stream-json --output-format stream-json [--conversation <id>]` in the session's folder, with the prompt (and the part of the conversation agy has not seen, up to 30,000 characters) on its standard input. agy sends it to Google under your own Antigravity sign-in and acts in the folder with its own tools. Esc stops it. Off by default; nothing is run while `/agy` is off.
- **Network:** one host only, `https://api.anthropic.com/v1/messages`, for the Haiku rating described above. The request carries your prompt text and its screenshots, a fixed rating instruction, and Claude Code's own identity line. It is authorized with `$.session.authorize()`, an opaque handle to the session's existing subscription credential; the plugin never sees, stores or sends the credential itself.
- **Hooks:**
  - `turn.start`: rates the prompt you just typed and decides model and effort.
  - `turn.step`: with `/agy` on, answers a typed prompt's first step with agy's output and makes no Claude request. Otherwise, on every main-conversation model request, replaces the request's model and effort with that decision and passes it on (subagent requests are left alone). It reads the response only for the model name, token usage and whether an answer arrived; if none arrived, it resends the request once (Fable → Opus, otherwise the session's own model).
  - `session.start`: shows the startup notice.
  - `command.run`: answers `/auto`, `/auto-log`, `/with-fable` and `/agy`.
  - `prompt.edit` / `prompt.change`: paint a `+model` keyword in the draft.
  - `ui.render` on `SessionMode` and `AbovePrompt`: draw the label.
- **Files read:** Claude Code's model catalog cache, `<config dir>/cache/model-catalog/*.json` (the config dir is `CLAUDE_CONFIG_DIR`, else `~/.claude`, found through `HOME`/`USERPROFILE`), to learn current model ids and default efforts. Nothing is written to disk outside the plugin's own store.
- **Shared state:** the plugin publishes its label as the state value `auto-model-effort.label` and reads `token-weather.readings` from the token-weather plugin, only to decide where to draw the label on the desktop.

## License

MIT, see [LICENSE](LICENSE).

## Development

```
node --test test/*.test.mjs
claude plugin test .
claude plugin validate .
```
