// Config, the jsonl logs, daily caps, and the gate: the only path to a click.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULTS = {
  likes_per_day: 15, reposts_per_day: 3, repost_enabled: false,
  like_at: 8, repost_at: 9.5,
  reels_per_session: 25, sessions_per_day: 3, awake_from: 9, awake_until: 23,
  watch_seconds: 10, watch_max_seconds: 180, decide_model: "haiku", reflect_model: "sonnet",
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

export const night = () => new Date(Date.now() - 12 * 3600000).toLocaleDateString("en-CA"); // the day a night belongs to: 1 AM still counts as last night

export const sha = (s) => createHash("sha256").update(s).digest("hex");

// the git commit this code runs from; "-dirty" means it differs from every commit
export function codeVersion() {
  try { return execFileSync("git", ["describe", "--always", "--dirty"], { cwd: dirname(dirname(fileURLToPath(import.meta.url))), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return "unknown"; }
}

// Every log line is chained: "prev" is the id of the line before, "id" the SHA-256 of the line without its id.
// Editing, deleting or reordering a line breaks the chain from there on.
export function append(name, obj) {
  if (["ts", "prev", "id"].some((k) => k in obj)) throw new Error(`append: "ts", "prev" and "id" belong to the chain`);
  const p = file(name);
  let prev = null;
  try { prev = JSON.parse(readFileSync(p, "utf8").trimEnd().split("\n").at(-1)).id ?? null; } catch {}
  const e = { ts: new Date().toISOString(), ...obj, prev };
  appendFileSync(p, JSON.stringify({ ...e, id: sha(JSON.stringify(e)) }) + "\n");
}

export function checkChain(name) {
  const lines = readLines(name);
  lines.forEach(({ id, ...e }, i) => {
    if (id !== sha(JSON.stringify(e)) || e.prev !== (lines[i - 1]?.id || null)) throw new Error(`${name} was changed by hand at line ${i + 1}, so my record cannot be trusted and I will not run. Do not edit it further; tell whoever maintains the code.`);
  });
  return lines.at(-1)?.id || null;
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

// kind: "like" | "repost" | "save". reel: what was judged. reason: why it wants to keep it (saves only). readId: re-reads the id on screen. click: does the click, returns true/false.
export async function gate({ kind, reel, reason, cfg, dryRun, readId, click }) {
  const refuse = (why) => {
    append("actions.jsonl", { type: "refused", kind, reel_id: reel.id, why });
    return { done: false, why };
  };
  if (dryRun) return refuse("dry run");
  if (reel.ad) return refuse("ad");
  if (kind === "save") { // no daily cap since 2026-12-23 (Konrad's call); its own written reason opens the gate instead
    if (!reason) return refuse("no reason given");
  } else if (!(usedToday(kind) < Number(cfg[`${kind}s_per_day`]))) return refuse("daily cap reached"); // a typo in config.json (NaN) refuses too
  if (readLines("actions.jsonl").some((a) => a.type === "attempt" && a.kind === kind && a.reel_id === reel.id)) return refuse("already tried on this reel");
  const now = await readId().catch(() => null);
  if (!now || now !== reel.id) return refuse(`reel on screen is ${now} not ${reel.id}`);
  append("actions.jsonl", { type: "attempt", kind, reel_id: reel.id, ...(reason ? { reason } : {}) });
  let ok = false, error = null;
  try { ok = await click(); } catch (e) { error = String(e.message || e); }
  append("actions.jsonl", { type: "outcome", kind, reel_id: reel.id, ok, error });
  return { done: ok, why: error || (ok ? "clicked" : "click did not take") };
}
