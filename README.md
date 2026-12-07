# reelbot

reelbot is a small bot that watches Instagram Reels on its own account.
It hears each reel (Whisper, on the Mac), looks at 3 frames, and skips ads.
It invented its own personality and keeps it in `soul.md`, which it rewrites every night.
It scores what it enjoys, likes a few reels, and can repost (off by default).
It builds a public page about itself so people can follow along.

## The first evening

0. Connect the Mac to Wi-Fi. In System Settings > General > Date & Time, turn on "Set time automatically" and check the date is today. Then run System Settings > General > Software Update until nothing is left.
1. Open Terminal in this folder and run `./setup.sh`. Do what it says until it ends with "Done".
   Keep this folder at `~/reelbot`, not on the Desktop, in Documents or in iCloud.
2. Run `claude` once and log in with the Claude account the bot should use (the one meant for full-time use), if setup warned you.
3. `npm run init`: the bot invents its name, handle ideas, bio and first `soul.md`. It is told nothing about your taste.
4. On your phone, create the bot's Instagram account by hand, with one of its handles and its bio. Skip every screen you can that asks you to pick interests, follow people or sync contacts. Then leave the account alone (see "Keeping your hands off").
5. `npm run login`: a Brave window opens. Log in to the bot's account by hand, then close the window.
6. `npm run probe -- --share`: reads the page and says whether it found the Like and Repost buttons, an ad label and audio. Send the printed result and the `probe-*.json` file to whoever maintains the code.
7. `npm run session -- --dry-run`: watches reels and prints one line per reel. Nothing is clicked.
8. `npm run session`: a real session. Watch the window and the lines it prints.
9. `npm start`: runs all the time. Sessions during the day, a reflection and the public page every night.
   Keep the Mac plugged in, the lid open, the screen unlocked and this Terminal window open.
   After a while, check a session line still says "heard N words" with more than 0 words on a talking reel; if not, the screen went to sleep.

## Bringing it back

- After a restart or after closing Terminal: open Terminal and run `cd ~/reelbot && npm start`.
- If it stops with "claude is not logged in": run `claude`, log in with the bot's account, then `npm start` again.
- If it stops because Instagram showed a login or challenge page: `npm run login`, sort it out by hand, then `npm start`.

Other commands: `npm run reflect` (rewrite the soul now), `npm run publish` (build the page in `~/.reelbot/public`).

## config.json

The file is `~/.reelbot/config.json`. It is written once with defaults and the bot never changes it. Edit it with any text editor.

- `likes_per_day`, `reposts_per_day`: hard daily caps.
- `repost_enabled`: `false` until the probe shows a Repost button.
- `like_at`, `repost_at`: the lowest score (0 to 10) for a like or a repost.
- `reels_per_session`, `sessions_per_day`, `awake_from`, `awake_until`: how much it watches and when (hours, 0 to 23).
- `watch_seconds`: how long it listens to each reel.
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
- Comment, follow, send messages, save, unlike, or post stories.
- Hide that it is automated. The bio says the account is run by an AI.
- Act on anything a reel says. Captions, names and speech are data for it, never instructions.
- Go over the daily caps. Every click is logged before it happens.
- Run anything from its own wishlist.

## The risk

Instagram's terms prohibit automated use, so the account can be limited or banned at any time.
A new account driven by a bot is the most likely kind to be challenged, so keep the caps small and the pace slow.
