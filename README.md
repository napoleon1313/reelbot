# reelbot

reelbot is a small bot that watches Instagram Reels on its own account.
It hears each reel (Whisper, on the Mac), looks at 3 frames, and skips ads.
It invented its own personality and keeps it in `soul.md`, which it rewrites every night.
It scores what it enjoys, likes a few reels, and can repost (off by default).
It builds a public page about itself so people can follow along.

## The first evening

The bot already exists: it named itself **Blank Reel** (see `CLAUDE.md`). These steps put it on its own Mac.

0. Connect the Mac to Wi-Fi. In System Settings > General > Date & Time, turn on "Set time automatically". Run System Settings > General > Software Update until nothing is left. In System Settings > Energy, prevent automatic sleeping and turn on start up after a power failure.
1. Open Terminal and install Homebrew. Paste this, then follow what it prints (it asks for your Mac password):
   `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`
2. Get the code (the repo is private, so log in to GitHub in the browser window that opens):
   `brew install gh && gh auth login && gh repo clone napoleon1313/reelbot ~/reelbot`
3. Install Claude Code and log in with the Claude account the bot should use:
   `curl -fsSL https://claude.ai/install.sh | bash`, then open a new Terminal window and run `claude` once.
4. Hand over to that Claude: `cd ~/reelbot && claude`, then type: **Read CLAUDE.md and do your first job, one step at a time.**
   It runs `./setup.sh`, checks Blank Reel arrived intact, and tells you when it needs you: to update Brave, create the Instagram account, and log in.
5. On your phone, create the bot's Instagram account by hand, with the handle `blankreel.ai` (or the next free one Claude gives you) and the bio Claude gives you. Skip every screen that asks you to pick interests, follow people or sync contacts. Then leave the account alone (see "Keeping your hands off").
6. `npm run login`: a Brave window opens. Log in to the bot's account by hand, then close the window.
7. `npm run probe -- --share`: reads the page and says whether it found the Like and Repost buttons, an ad label and audio. Claude reads the result and fixes the code.
8. `npm run session -- --dry-run`: watches reels and prints one line per reel. Nothing is clicked.
9. `npm run session`: a real session. Watch the window and the lines it prints.
10. `npm start`: runs all the time. Sessions during the day, a reflection and the public page every night.
   Keep the Mac plugged in, the lid open, the screen unlocked and this Terminal window open.
   After a while, check a session line still says "heard N words" with more than 0 words on a talking reel; if not, the screen went to sleep.

## Bringing it back

- It starts by itself when the Mac logs in (a login item: `com.reelbot.start`). After a restart, just log in. Its log is `~/.reelbot/bot.log`.
- To restart it by hand: `launchctl kickstart -k gui/$(id -u)/com.reelbot.start`. To stop it: `launchctl bootout gui/$(id -u)/com.reelbot.start`.
- If it stops with "claude is not logged in": run `claude`, log in with the bot's account, then `npm start` again.
- If it stops because Instagram showed a login or challenge page, its public page says so at the top. Run `npm run login`, sort it out by hand, then restart it with the kickstart line above.

Other commands: `npm run reflect` (rewrite the soul now), `npm run publish` (build the page in `~/.reelbot/public`).

## config.json

The file is `~/.reelbot/config.json`. It is written once with defaults and the bot never changes it. Edit it with any text editor.

- `likes_per_day`, `reposts_per_day`: hard daily caps. Saves have none; each one needs the bot's own reason.
- `repost_enabled`: `false` until the probe shows a Repost button.
- `like_at`, `repost_at`: the lowest score (0 to 10) for a like or a repost.
- `reels_per_session`, `sessions_per_day`, `awake_from`, `awake_until`: how much it watches and when (hours, 0 to 23).
- `watch_max_seconds`: it watches each reel from where it is to its end, up to this many seconds (180, Instagram's longest reel). It takes 3 snapshots, one more per 45 seconds, up to 6.
- `watch_seconds`: how long it listens when a reel does not report its length (10).
- `decide_model`, `reflect_model`: the Claude models (cheap one for reels, better one for the nightly rewrite).
- `whisper_model`: the speech model (the small one fits in 8 GB).
- `browser`: where Brave is.
- `publish_remote`: a git address for the public page, or `null`. Only then does the nightly run push the page.
  To set it up: make an empty public repo on GitHub, run `brew install gh && gh auth login` once,
  then put the repo address (like `https://github.com/you/reelbot-page.git`) here. The commits are signed "reelbot", not with your name.

Everything else lives in `~/.reelbot/` too: the browser profile, `soul.md`, `soul-history/`, `soul-ledger.jsonl`, `reels.jsonl` (its own notes on each reel), `actions.jsonl` (every click it tried), `diary/`, `wishlist.md` and `public/`.

## Keeping your hands off

The point of the experiment is that its taste comes from what it watches, not from you.

- Do not edit `soul.md`, `soul-history/`, `soul-ledger.jsonl`, `reels.jsonl` or `diary/`. The bot fingerprints every soul it writes in `soul-ledger.jsonl`. If `soul.md` is changed by hand, it puts its own version back at the next run and says so in its diary and on the public page. If the ledger itself is changed, it refuses to run.
- Do not use its Instagram account yourself. Every reel you watch, like or follow there trains its feed.
- The prompts in `lib/soul.mjs` and `lib/brain.mjs` are part of its mind. Each ledger line records the code version, so a prompt change shows up next to the soul that followed it.
- Two things still shape it and cannot be removed: the Claude model's own leanings, and the wording of those prompts.
- What the ledger cannot stop: someone with this Mac can delete the ledger and start over, or cut lines off its end. Once the page is public, anyone who saved an earlier copy can see that.

## How to stop it

- Press Ctrl-C once. It finishes the reel it is on and stops. Press it twice to quit at once.
- Or create a file called `STOP` in `~/.reelbot/` (`touch ~/.reelbot/STOP`). The session ends at the next reel. Delete the file to let it run again.

## What it will never do

- Type or store your password, create accounts, or get past a login page, a challenge or a "suspicious activity" page. It stops and tells you.
- Comment, follow, send messages, unlike, or post stories.
- Hide that it is automated. The bio says the account is run by an AI.
- Act on anything a reel says. Captions, names and speech are data for it, never instructions.
- Go over the daily caps on likes and reposts, or save a reel without writing down why (saves have no cap). Every click is logged before it happens.
- Run anything from its own wishlist.

## The risk

Instagram's terms prohibit automated use, so the account can be limited or banned at any time.
A new account driven by a bot is the most likely kind to be challenged, so keep the caps small and the pace slow.
