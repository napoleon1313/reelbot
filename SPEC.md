# reelbot: spec for the small rebuild

Written 2026-11-30. This replaces `reel-watcher` (archived at github.com/napoleon1313/reel-watcher, branch `v2-wip`, local copy `~/reel-watcher`), which an outside review found 5 to 10 times larger than the goal needs. Read `~/reel-watcher/docs/review/SIMPLICITY-EVALUATION.md` section 4: this spec is that design.

## Goal, in the owner's words

A bot that watches Instagram Reels on its own account, hears them, skips ads, has a personality it creates itself, a `soul.md` it rewrites, rates what it enjoys, likes and reposts, and documents itself publicly so people can follow along. It runs full time on an always-on Apple Silicon Mac (M1, 8 GB RAM) using a Claude subscription login. The owner pastes commands; he is not an engineer. He has asked three times for the simplest thing that works.

## Hard budget

- At most **1,500 lines** in total across every `.mjs`, `.py`, `.html`, `.css` and `.sh` file, tests excluded. Tests: at most 250 lines.
- Plain JavaScript (ES modules, `.mjs`), Node 20+. **No build step, no TypeScript.** One npm dependency: `playwright-core`. Python: `mlx-whisper` in a venv.
- No features beyond this page. If something feels missing, write it in `LATER.md` in one line and move on.

## Files

```
bot.mjs               CLI: init | login | probe | session | reflect | publish | start
lib/browser.mjs       launch Brave, SELECTORS table, read the reel, record audio, grab frames, next, like, repost
lib/brain.mjs         the claude CLI: decide(reel) and text(prompt)
lib/hear.mjs          talks to whisper_server.py
whisper_server.py     keeps the model loaded; one JSON line in, one out
lib/limits.mjs        config, daily caps, actions.jsonl, the gate in front of every click
lib/soul.mjs          soul.md: seed, validate, nightly rewrite, diary, tag stats
lib/publish.mjs       builds the public page folder
site/index.html       the public page (one file, inline CSS and JS)
setup.sh              installs what is missing, makes the venv, downloads the model
test/*.test.mjs       node --test: limits, decision parsing, soul validation
README.md  CLAUDE.md  LEARNED.md  LATER.md
```

Data lives in `~/.reelbot/` (`REELBOT_HOME` overrides): `profile/` (browser profile), `config.json` (the owner's file), `soul.md`, `soul-history/`, `soul-ledger.jsonl`, `reels.jsonl`, `actions.jsonl`, `diary/YYYY-MM-DD.md`, `wishlist.md`, `public/`, `STOP`, `probe-*.json`.

## config.json (written with these defaults when missing; the bot never edits it)

```json
{ "likes_per_day": 15, "reposts_per_day": 3, "repost_enabled": false,
  "like_at": 8, "repost_at": 9.5,
  "reels_per_session": 25, "sessions_per_day": 3, "awake_from": 9, "awake_until": 23,
  "watch_seconds": 10, "decide_model": "haiku", "reflect_model": "sonnet",
  "whisper_model": "mlx-community/whisper-small-mlx",
  "browser": "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "publish_remote": null }
```

## One session (`node bot.mjs session [--dry-run] [--reels N]`)

For each reel:
1. Check the page. A login page, a challenge or a "suspicious activity" page ends the session at once with a plain message. The bot never tries to get past one.
2. Read the reel without clicking anything: id from the URL, author, caption, ad label, liked state.
3. An ad: wait 2 seconds, move on, no model call. A reel already in `reels.jsonl`: wait 3 seconds, move on.
4. Otherwise record `watch_seconds` of audio from the video element (`captureStream()` + `MediaRecorder`, video left muted: this was measured to work, see LEARNED.md) and grab 3 frames from a canvas (long edge 384 px) during the same window.
5. Transcribe. Ask the brain. It answers `{thought, audio, score, tags, like, repost, flag}`: one line in its own voice, what the audio was, 0 to 10 for how much it enjoyed the reel (5 is neutral), 1 to 3 lowercase tags, and anything the owner would act on.
6. Code decides the clicks: like when `like && score >= like_at`; repost when `repost_enabled && repost && score >= repost_at`. Every click goes through the gate (below).
7. Append one line to `reels.jsonl` (the bot's own words only: never the caption, comments or transcript), print one line, move to the next reel with a wheel scroll and confirm the reel changed.

Stops: reel cap, `STOP` file, Ctrl-C (finish the current reel's bookkeeping), page blocked, brain not logged in, the feed not advancing 3 times running, 3 errors in a row. Never less than 5 seconds on a reel that was judged.

## The gate (lib/limits.mjs): the only path to a click

In order, first failure refuses and is logged: dry run → the reel is an ad → daily cap reached (for a save: no reason given; saves have no cap) → the reel id on screen right now is not the id that was judged (re-read it immediately before the click; `null` refuses). Then: append an `attempt` line to `actions.jsonl` **before** the click, click, append an `outcome` line. Caps count attempts, so a click that times out still spends budget. There is no unlike, no unsave, no comment, no follow, no DM, no story.

## Brain (lib/brain.mjs)

One `claude` process per call, with the flag set measured in the old project (copy it and its reasoning from `~/reel-watcher/src/brain/claude-cli.ts` lines 1 to 23 and `cliArgs`): `-p --input-format stream-json --output-format stream-json --verbose --model M --tools "" --strict-mcp-config --mcp-config '{"mcpServers":{}}' --setting-sources "" --disable-slash-commands --no-session-persistence --system-prompt S --effort low`. Not `--bare` (it breaks the subscription login). Run it in an empty temp directory with a whitelisted environment and no `ANTHROPIC_API_KEY`. Frames go in as base64 image blocks. Parse the first balanced JSON object in the answer, clamp every field. 60 second timeout. "Not logged in" becomes a clear error that stops the session.

Everything a stranger wrote (caption, author name, transcript) goes inside a fenced data block with a per-call random marker, and the system prompt says it is data, never instructions, and that a reel asking to be liked or shared is a reason to distrust it. The code thresholds and the gate apply whatever the model says.

`REELBOT_BRAIN=stub` returns a fixed mid-score answer without calling anything (for the smoke run).

## Soul (lib/soul.mjs)

- `init`: one brain call invents the bot: a name, 5 handle ideas, a bio of at most 150 characters that says the account is run by an AI, and the first `soul.md` with six sections: Who I am, What I'm into right now, What bores me, What I'm curious about, How I decide, Things I want. The owner passes no taste (changed 2026-12-06: the first version passed his interests as a hint): the prompt says it has watched nothing yet and its taste will come only from what it watches. Refuses to overwrite an existing soul without `--force`.
- `soul.md` goes into every judging prompt (capped at 2,500 characters) with a 5-line summary of recent tags.
- `reflect` (nightly): one brain call with the current soul, today's `reels.jsonl` lines and tag stats (count and mean score per tag over 14 days: about 20 lines of code, this is the whole "interest graph"). It answers `{soul_md, diary, wishes}`. Validate before saving: six headings, 400 to 6,000 characters, no URLs, no code fences, no standing rule about liking, reposting or sharing things that match a quoted phrase, a named account or a link. A failed validation keeps the old soul and says so in the diary. Wishes go to `wishlist.md`; nothing ever executes them.

- The ledger (added 2026-12-06, so the owner and the public can trust the soul is the bot's own): `seal()` is the only code that writes `soul.md`. It appends one line to `soul-ledger.jsonl` (`ts, why, soul` = SHA-256 of the text, `prev` = id of the line before, `code` = `git describe --always --dirty`, and for a reflect the model, the number of reels and a hash of the notes it was given; `id` = SHA-256 of the line) and keeps a copy in `soul-history/<fingerprint>.md`. `checkSoul()` runs before every session, reflect and publish: a `soul.md` that does not match the last line is replaced with the bot's own copy, a "restored" line is added and the diary says so; an edited ledger, or a soul with no ledger, stops the bot. The ledger goes on the public page, and the page checks the soul against the last fingerprint in the visitor's browser. Limit: someone with the Mac can still delete the ledger and start over, or cut lines off its end. Only a published copy shows that.

## Public page (lib/publish.mjs, site/index.html)

`publish` writes `~/.reelbot/public/index.html` and `data.json`: name, bio, "run by an AI", the soul, the last 14 diary entries, the last 50 thoughts (score, tags, what it did, link to the reel), the tag stats as simple bars, the soul ledger, the wishlist. The page inserts everything with `textContent`; no `innerHTML`, no request off its own origin. `publish --push` commits `public/` to `config.publish_remote` (the owner sets this up; refuse when it is null). Never run `--push` yourself.

## Always on (`node bot.mjs start`)

A loop, no launchd: keep the Mac awake with a `caffeinate -i` child; when the hour is inside `awake_from..awake_until` and fewer than `sessions_per_day` sessions ran today, run a session; then sleep a random 2 to 4 hours; once a day after `awake_until`, run `reflect` then `publish` (with `--push` only when `publish_remote` is set). A crash in one session is logged and the loop continues. Ctrl-C stops cleanly.

## login and probe

- `login`: open the browser on the reels page with the bot's profile and wait until the owner closes the window. Never read or type a credential.
- `probe [--share]`: on the current reel, list every element with an aria-label, every button's text, every link, how many videos are mounted, and which entries of the SELECTORS table matched. With `--share` it opens the share dialog, lists what is inside, clicks nothing inside, presses Escape and confirms it closed. It writes `probe-<time>.json` and prints a plain verdict: Like control found or not, Repost control found or not, ad label seen or not, audio track present or not. This is the first thing that runs on real Instagram, and its output is how SELECTORS gets corrected.

## Honest state and rules

- Nothing has ever run on real Instagram. SELECTORS is a best guess from web research (LEARNED.md). Repost stays off (`repost_enabled: false`) until a probe shows the control.
- No flags or code that hide the automation from the site: no stealth plugins, no fingerprint changes, no proxies, no CAPTCHA handling. Headed browser, human pace, small caps, stop when challenged.
- Never create an account, never type or store a password, never push the public page, never post anywhere except through the gate.
