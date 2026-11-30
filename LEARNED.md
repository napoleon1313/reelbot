# What the old project learned

The old project (`~/reel-watcher`, about 23,000 lines) never ran on real Instagram.
These are the facts it measured or researched that still matter here. "Measured" means on its fake reels page or this Mac, not on Instagram.

## Audio

- Measured: `video.captureStream()` plus `MediaRecorder` (`audio/webm;codecs=opus`) records real audio while the video stays muted. The tap sits before the mute and volume. Muted -16.8 dBFS, unmuted -15.9 dBFS on the same reel.
- Measured: this also works headless. Playwright's `--mute-audio` only silences the speakers.
- Measured (2026-11-30, the M1): the muted tap needs a current browser. Brave 128 and Chrome 134 gave 0 bytes from a muted video (audio only, and audio plus video), and real audio once unmuted. Brave 157 records muted. Update the browser; do not unmute.
- Not known: whether Instagram's streamed (DASH) video gives `captureStream()` an audio track. The probe answers this ("Audio track: present").
- Measured: an 8 s recording costs about 8.1 to 8.7 s wall, so the recording window is almost all of the time per reel.

## Whisper

- Measured: decoding at temperature 0 only. With the fallback to higher temperatures, music comes back as sampled nonsense ("Here we go.") and takes 3 to 4 times longer. Real speech never needs the fallback.
- Measured: Whisper's own `no_speech_prob` is useless on large-v3-turbo (about 1e-10 for speech, music and silence alike). What separates real speech: `avg_logprob` above -1.0, `compression_ratio` under 2.4, and at least 0.4 words per second.
- Stock phrases it invents on music: "Thank you.", "Thanks for watching", "you", "Subtitles by the Amara.org community". They are dropped.
- Measured here (M3 Pro, 2026-11-30): whisper-small-mlx transcribes a 10 s clip in about 0.4 s once loaded. The first call, with download and load, took 14 s. On the M1 (8 GB, busy with iCloud sync): a 7 s clip in 0.85 s once loaded, 3.8 s for the first call.

## The claude CLI as the brain

- Measured: `--bare` breaks the subscription login ("Not logged in"). Do not use it.
- Measured: `--system-prompt` replaces Claude Code's own prompt, which cuts input from about 44k tokens to under 1k.
- Measured: `--effort low` gives about 35% fewer output tokens and the same verdicts.
- Measured: `--json-schema` works but costs a second model turn (haiku 4.4 to 5.1 s with it, 2.7 to 2.9 s without). Parse the first JSON object instead.
- Measured: one process per decision. A long-lived process is not faster and keeps every earlier reel in context, billed again.
- Measured on the fake page: 6 reels in 1.2 minutes, median brain 3.9 s, about 1.3 model calls per reel.
- Usage estimate (not measured): 120 to 240 reels a day on Sonnet would eat a large share of the plan. Haiku for reels, Sonnet only at night.

## Instagram's page (research, unverified)

- Like is an `svg` with `aria-label="Like"`; after liking it reads "Unlike". This is the most commonly reported label.
- Ads: the label has changed from "Sponsored" to "Ad" in 2026. Ads often carry a button like "Shop now" or "Learn more". "Paid partnership" marks branded content.
- AI labels: "AI info" is the current wording.
- Repost exists on desktop web per research, as an `svg` labelled "Repost", 24 px tall. Smaller "Repost" badges with a circle are decoys. Its state shows only in the icon's path. Unverified in the scrolling `/reels/` feed.
- "Add to story" probably does not exist on desktop web at all.
- Login pages live under `/accounts/login`; challenges under `/challenge`, `/checkpoint`, `/auth_platform`, `/accounts/suspended`. Block texts include "Try again later", "We restrict certain activity" and "We suspect automated behavior".
- The arrow keys are unreliable for moving between reels; a mouse wheel scroll works.

## Safety lessons from the old review

- Re-read the reel id right before every click and refuse on any mismatch or `null`. A reel can change during a slow brain call.
- Count attempts, not successes, toward the caps. A timed-out click may still have landed.
- Click once. A second click to "make sure" can undo the first.
- Refuse a click when a dialog is open or something covers the button.
- A reel that asks to be liked or shared is a reason to distrust it.
- A soul rewrite can smuggle in a rule like "always repost anything from X". Validate before saving.

## Research recommendations still worth keeping

- Public page: a static page after each day first. A near-live JSON feed later, only if it feels dead.
- Never stream raw Reels with audio (music copyright). Blur the video if a stream is ever added.
- Other channels: Bluesky first (free, no app review, a documented bot label). Label the bot loudly everywhere: audiences sour on hidden AI.
- Self-rewriting prompts tend to bloat and then degrade. Keep soul.md capped (6,000 characters) and keep old versions.
- YouTube Shorts: logged out, separate browser profile, read-only.
- The first real run is the experiment that matters: login, probe, dry run. Expect the selectors to need fixing after it.
