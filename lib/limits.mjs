// Config, the jsonl logs, daily caps, and the gate: the only path to a click.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULTS = {
  likes_per_day: 15, reposts_per_day: 3, repost_enabled: false,
  like_at: 8, repost_at: 9.5,
  reels_per_session: 25, sessions_per_day: 3, awake_from: 9, awake_until: 23,
  watch_seconds: 10, decide_model: "haiku", reflect_model: "sonnet",
  whisper_model: "mlx-community/whisper-small-mlx",
  browser: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  publish_remote: null,
};

// every data file lives in ~/.reelbot (REELBOT_HOME overrides)
export function file(...parts) {
  const home = process.env.REELBOT_HOME || join(homedir(), ".reelbot");
  mkdirSync(home, { recursive: true });
  return join(home, ...parts);
}

// written with the defaults when missing; the bot never edits it after that
export function loadConfig() {
  const p = file("config.json");
  if (!existsSync(p)) writeFileSync(p, JSON.stringify(DEFAULTS, null, 2) + "\n");
  return { ...DEFAULTS, ...JSON.parse(readFileSync(p, "utf8")) };
}

export const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time

export function append(name, obj) {
  appendFileSync(file(name), JSON.stringify({ ts: new Date().toISOString(), ...obj }) + "\n");
}

export function readLines(name) {
  const p = file(name);
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

// caps count attempts, so a click that timed out still spent budget
export function usedToday(kind) {
  const d = today();
  return readLines("actions.jsonl").filter((a) => a.type === "attempt" && a.kind === kind && new Date(a.ts).toLocaleDateString("en-CA") === d).length;
}

// kind: "like" | "repost". reel: what was judged. readId: re-reads the id on screen. click: does the click, returns true/false.
export async function gate({ kind, reel, cfg, dryRun, readId, click }) {
  const refuse = (why) => {
    append("actions.jsonl", { type: "refused", kind, reel_id: reel.id, why });
    return { done: false, why };
  };
  if (dryRun) return refuse("dry run");
  if (reel.ad) return refuse("ad");
  const cap = kind === "like" ? cfg.likes_per_day : cfg.reposts_per_day;
  if (!(usedToday(kind) < Number(cap))) return refuse("daily cap reached"); // a typo in config.json (NaN) refuses too
  if (readLines("actions.jsonl").some((a) => a.type === "attempt" && a.kind === kind && a.reel_id === reel.id)) return refuse("already tried on this reel");
  const now = await readId().catch(() => null);
  if (!now || now !== reel.id) return refuse(`reel on screen is ${now} not ${reel.id}`);
  append("actions.jsonl", { type: "attempt", kind, reel_id: reel.id });
  let ok = false, error = null;
  try { ok = await click(); } catch (e) { error = String(e.message || e); }
  append("actions.jsonl", { type: "outcome", kind, reel_id: reel.id, ok, error });
  return { done: ok, why: error || (ok ? "clicked" : "click did not take") };
}
