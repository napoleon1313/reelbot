// reelbot: node bot.mjs init | login | probe | session | reflect | publish | start
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { append, codeVersion, file, gate, loadConfig, readLines, today } from "./lib/limits.mjs";
import { calls, decide, leaks, text } from "./lib/brain.mjs";
import { hear, startHearing, stopHearing } from "./lib/hear.mjs";
import { clickControl, close, launch, next } from "./lib/browser.mjs";
import { init, reflect, soulBrief, writeDiary } from "./lib/soul.mjs";
import { publish } from "./lib/publish.mjs";

const URL = process.env.REELBOT_URL || "https://www.instagram.com/reels/";
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name) => rest.includes(name);
const num = (name, d) => (rest.includes(name) ? Number(rest[rest.indexOf(name) + 1]) : d);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let stopping = false;

async function session({ dryRun = false, reels, minutes } = {}) {
  const cfg = loadConfig();
  const cap = reels || (minutes ? 1000 : cfg.reels_per_session), until = minutes ? Date.now() + minutes * 60000 : Infinity;
  const seen = new Set(readLines("reels.jsonl").map((r) => r.reel_id));
  const soul = soulBrief(); // checks every log and the soul first
  append("actions.jsonl", { type: "session-start", code: codeVersion(), dry_run: dryRun, config: cfg, ...(minutes ? { minutes } : {}) }); // the exact code and limits it ran under
  startHearing(cfg.whisper_model);
  const b = await launch(cfg);
  let n = 0, errors = 0, stuck = 0, judged = 0, deaf = 0, why = "reel cap reached";
  try {
    await b.page.goto(URL, { waitUntil: "domcontentloaded" });
    await sleep(3000);
    while (n < cap) {
      if (stopping) { why = "Ctrl-C"; break; }
      if (existsSync(file("STOP"))) { why = "STOP file found"; break; }
      if (Date.now() > until) { why = `${minutes} minutes up`; break; }
      const blocked = await b.run("blocked");
      if (blocked) { why = `Instagram showed ${blocked}. Stopping. Open it by hand with npm run login and sort it out yourself.`; break; }
      const t0 = Date.now();
      let reel = null;
      try {
        reel = await b.run("readReel");
        if (!reel?.id) throw new Error("cannot find a reel on the page");
        n++;
        if (reel.ad) {
          console.log(`#${n} ${reel.id} ad (${reel.ad_label}), skipped`);
          await sleep(2000);
        } else if (seen.has(reel.id)) {
          console.log(`#${n} ${reel.id} seen before, skipped`);
          await sleep(3000);
        } else {
          const rec = await b.run("record", cfg.watch_seconds * 1000, 6, cfg.watch_max_seconds * 1000); // the whole reel, up to the max
          let transcript = "";
          if (rec.audio) {
            const path = join(tmpdir(), `reelbot-${process.pid}-${reel.id}.webm`);
            writeFileSync(path, Buffer.from(rec.audio, "base64"));
            transcript = await hear(path).finally(() => rmSync(path, { force: true }));
          }
          const tb = Date.now();
          const d = await decide({ reel, transcript, frames: rec.frames, soul, model: cfg.decide_model });
          // strangers' words never reach the logs: not in the thought, not in the audio note
          if (leaks(d.thought, reel.caption, reel.author, transcript)) d.thought = "(thought withheld: it quoted the reel's own words)";
          if (leaks(d.audio, reel.caption, reel.author, transcript)) d.audio = "(withheld: it quoted the reel's own words)";
          if (leaks(d.save_why, reel.caption, reel.author, transcript)) d.save_why = "(reason withheld: it quoted the reel's own words)";
          const brainS = ((Date.now() - tb) / 1000).toFixed(1);
          const did = [];
          const act = async (kind, reason) => {
            const r = await gate({ kind, reel, reason, cfg, dryRun, readId: () => b.run("reelId"), click: () => clickControl(b, kind, reel.id) });
            did.push(r.done ? (kind === "repost" ? "reposted" : `${kind}d`) : `${kind} refused (${r.why})`);
          };
          if (d.like && d.score >= cfg.like_at) await act("like");
          if (cfg.repost_enabled === true && d.repost && d.score >= cfg.repost_at) await act("repost");
          if (d.save) await act("save", d.save_why); // the bot asked for saves (asked log, 2026-12-18); no reason, no save
          append("reels.jsonl", { reel_id: reel.id, watched_s: Math.round(rec.ms / 1000), score: d.score, tags: d.tags, thought: d.thought, audio: d.audio, did: did.join(", ") || "watched", ...(d.save && d.save_why ? { save_why: d.save_why } : {}), flag: d.flag });
          seen.add(reel.id);
          judged++;
          if (!rec.audio) deaf++;
          console.log(`#${n} ${reel.id} ${d.score}/10 [${d.tags.join(", ")}] ${did.join(", ") || "watched"} | watched ${Math.round(rec.ms / 1000)} s, ${rec.audio ? `heard ${transcript.split(" ").filter(Boolean).length} words` : "NO SOUND CAPTURED"}, ${rec.frames.length} frames, brain ${brainS} s | ${d.thought}`);
          if (d.flag) console.log(`   flag for you: ${d.flag}`);
          await sleep(Math.max(0, 5000 - (Date.now() - t0)));
        }
        errors = 0;
      } catch (e) {
        if (e.auth) { why = e.message; break; }
        console.log(`#${n} error: ${e.message}`);
        if (++errors >= 3) { why = "3 errors in a row"; break; }
      }
      if (n >= cap || stopping) continue;
      if (await next(b, reel?.id)) stuck = 0;
      else if (++stuck >= 3) { why = "the feed did not advance 3 times running"; break; }
    }
  } finally {
    stopHearing();
    await close(b);
  }
  append("actions.jsonl", { type: "session-end", why, reels: n, judged });
  console.log(`Session over: ${why}. ${n} reels, ${judged} judged, ${calls} model calls.`);
  if (deaf && deaf === judged) console.log("No sound was captured on any reel, so it judged on pictures alone. An old browser does this: update Brave (Brave menu, About Brave), then try again.");
  return why;
}

async function login() {
  const b = await launch(loadConfig());
  await b.page.goto(URL);
  console.log("A Brave window is open on Instagram with the bot's own profile.\nLog in there by hand. reelbot never reads or types your password.\nClose the window when you are done; the login is saved in the profile.");
  await new Promise((r) => { b.context.on("close", r); b.page.on("close", r); }); // Brave keeps running when the window closes
  await close(b);
  console.log("Window closed. Next: npm run probe -- --share");
}

async function probe() {
  const b = await launch(loadConfig());
  try {
    await b.page.goto(URL, { waitUntil: "domcontentloaded" });
    await sleep(5000);
    const out = { blocked: await b.run("blocked"), reel: await b.run("probe") };
    if (flag("--share") && !out.blocked) {
      const t = await b.run("target", "share", out.reel.reel_id);
      if (t) {
        await b.page.mouse.click(t.x, t.y); // the Share control on the rail; nothing inside the dialog is clicked
        await sleep(2000);
        out.share_dialog = await b.run("dialog");
        await b.page.keyboard.press("Escape");
        await sleep(1000);
        out.share_dialog_closed = !(await b.run("dialog"));
      } else out.share_dialog = "no Share control found";
    }
    const path = file(`probe-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync(path, JSON.stringify(out, null, 2));
    const m = out.reel.selectors_matched;
    console.log(out.blocked ? `Blocked: Instagram showed ${out.blocked}.` : [
      `Like control: ${m.like || m.unlike ? "found" : "NOT found"}`, `Repost control: ${m.repost ? "found" : "NOT found"}`,
      `Ad label: ${out.reel.ad_label ? `seen ("${out.reel.ad_label}")` : "not seen on this reel"}`,
      `Audio track: ${out.reel.audio_tracks ? "present" : "NOT present"}`, `Videos mounted: ${out.reel.videos}`,
      ...(flag("--share") ? [`Share dialog: ${out.share_dialog?.buttons ? `${out.share_dialog.buttons.length} buttons listed, closed again: ${out.share_dialog_closed}` : out.share_dialog}`] : []),
    ].join("\n"));
    console.log(`Full dump: ${path}`);
  } finally {
    await close(b);
  }
}

function runPublish(push = flag("--push")) {
  const cfg = loadConfig();
  const dir = publish();
  console.log(`Public page built in ${dir}`);
  if (!push) return;
  if (!cfg.publish_remote) throw new Error("publish_remote is null in config.json. Set it up first (see README).");
  // never the owner's git name or email, never a password prompt; any failing step stops the chain
  const git = (...a) => spawn("git", ["-c", "user.name=reelbot", "-c", "user.email=reelbot@users.noreply.github.com", ...a], { cwd: dir, stdio: "inherit", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  const steps = [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", `update ${today()}`], ["push", "-q", "-f", cfg.publish_remote, "HEAD:main"]];
  return steps.reduce((p, s) => p.then(() => new Promise((ok, no) => git(...s).on("exit", (c) => (c === 0 ? ok() : no(new Error(`git ${s[0]} failed`)))))), Promise.resolve());
}

// the always-on loop: sessions while awake, reflect and publish once a night
async function start() {
  const awake = spawn("caffeinate", ["-di"], { stdio: "ignore" });
  process.on("exit", () => awake.kill());
  const night = () => new Date(Date.now() - 12 * 3600000).toLocaleDateString("en-CA"); // 1 AM still counts as last night
  while (!stopping) {
    const cfg = loadConfig(), h = new Date().getHours();
    const ran = readLines("actions.jsonl").filter((a) => a.type === "session" && a.day === today()).length;
    if (h >= cfg.awake_from && h < cfg.awake_until && ran < cfg.sessions_per_day) {
      append("actions.jsonl", { type: "session", day: today() });
      try {
        const why = await session(), stopped = /not logged in|Instagram showed/.test(why);
        writeFileSync(file("status.json"), JSON.stringify({ state: stopped ? "stopped" : "running", why, since: new Date().toISOString() }) + "\n");
        if (stopped) { // tell the world now: the loop ends here, so no nightly publish would show it
          try { await runPublish(!!cfg.publish_remote); } catch (e) { console.log(`publish failed: ${e.message}`); }
          break;
        }
      } catch (e) { console.log(`session crashed: ${e.message}`); }
    } else if ((h >= cfg.awake_until || h < cfg.awake_from) && !readLines("actions.jsonl").some((a) => a.type === "reflect" && a.night === night())) {
      append("actions.jsonl", { type: "reflect", night: night() }); // once a night, even across restarts
      try { await reflect({ model: cfg.reflect_model }); } catch (e) { console.log(`reflect failed: ${e.message}`); writeDiary("(Tonight's reflection did not run.)"); } // the error text stays off the public page
      try { await runPublish(!!cfg.publish_remote); } catch (e) { console.log(`publish failed: ${e.message}`); }
    }
    if (flag("--once")) break;
    const wait = (2 + Math.random() * 2) * 3600000;
    console.log(`Sleeping ${Math.round(wait / 60000)} minutes.`);
    for (let t = 0; t < wait && !stopping; t += 1000) await sleep(1000);
  }
  awake.kill();
}

process.on("SIGINT", () => {
  if (stopping) process.exit(130);
  stopping = true;
  console.log("\nStopping after this reel (Ctrl-C again to quit now).");
});

const cfg = loadConfig();
const commands = {
  init: async () => {
    const p = await init({ force: flag("--force"), model: cfg.reflect_model });
    console.log(`I am ${p.name}.\nBio: ${p.bio}\nHandle ideas: ${p.handles.join(", ")}\nMy soul is in ${file("soul.md")}`);
  },
  login, probe, start,
  session: () => session({ dryRun: flag("--dry-run"), reels: num("--reels", 0), minutes: num("--minutes", 0) }),
  reflect: async () => {
    const r = await reflect({ model: cfg.reflect_model });
    console.log(r.saved ? "soul.md rewritten (old one in soul-history/)." : `Kept the old soul.md: ${r.problems.join("; ")}`);
    if (r.wishes.length) console.log(`Wishes added to wishlist.md: ${r.wishes.join(" | ")}`);
  },
  publish: runPublish,
  // The owner talks to the bot. Every question and answer goes into the chained, published log; nothing reaches the soul
  // (the nightly rewrite reads only reels). It sees its last 6 exchanges with the owner, so it can follow a conversation.
  ask: async () => {
    const one = async (q) => {
      const past = readLines("actions.jsonl").filter((a) => a.type === "asked").slice(-6).map((a) => `Owner: ${a.question}\nYou: ${String(a.answer).slice(0, 1500)}`).join("\n\n");
      const a = await text(`This is you, in your own words:\n\n${soulBrief()}\n\n${past ? `Your recent conversation with your owner, oldest first:\n\n${past}\n\n` : ""}Your owner says something to you. Answer as yourself, in plain words. You may say no to anything.\n\n<owner>\n${q}\n</owner>`, cfg.reflect_model);
      append("actions.jsonl", { type: "asked", by: "owner", question: q, answer: a.slice(0, 6000), model: cfg.reflect_model, code: codeVersion() });
      return a;
    };
    const q = (rest.join(" ") || (existsSync(file("question.txt")) ? readFileSync(file("question.txt"), "utf8") : "")).trim();
    rmSync(file("question.txt"), { force: true });
    if (q) return console.log(await one(q));
    if (!process.stdin.isTTY) throw new Error("usage: npm run talk  (in Terminal on the bot's Mac), or npm run ask -- \"your question\"");
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log(`You are talking to ${JSON.parse(readFileSync(file("persona.json"), "utf8")).name}. Everything you both say goes into its public log. Empty line to stop.\n`);
    for (let line; (line = (await rl.question("you> ")).trim()); ) console.log(`\n${(await one(line)).trim()}\n`);
    rl.close();
  },
};
if (!commands[cmd]) {
  console.log("usage: node bot.mjs init [--force] | login | probe [--share] | session [--dry-run] [--reels N] [--minutes N] | reflect | publish [--push] | start | ask <question>");
  process.exit(1);
}
try { await commands[cmd](); } catch (e) { console.error(`Error: ${e.message}`); process.exitCode = 1; }
process.exit();
