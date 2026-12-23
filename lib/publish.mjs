// Builds ~/.reelbot/public/: the page (site/index.html) and data.json. Pushing is done in bot.mjs.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkChain, codeVersion, file, readLines } from "./limits.mjs";
import { checkSoul, readSoul, tagStats } from "./soul.mjs";
import { quotedSpan } from "./brain.mjs";

// lines written before the write-time check may quote a reel. The public copy blanks those fields and says so;
// the line keeps its id and prev, so the chain links still check, only that line's own hash cannot.
const WORDS = ["thought", "audio", "save_why"];
const redact = (r) => (WORDS.some((k) => quotedSpan(r[k])) ? { ...r, ...Object.fromEntries(WORDS.filter((k) => quotedSpan(r[k])).map((k) => [k, "(redacted at publish: it quoted the reel)"])), redacted: true } : r);

const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");

const LOGS = ["soul-ledger.jsonl", "actions.jsonl", "reels.jsonl"];

export function publish() {
  checkSoul();
  const dir = file("public");
  mkdirSync(dir, { recursive: true });
  const persona = existsSync(file("persona.json")) ? JSON.parse(read(file("persona.json"))) : { name: "reelbot", bio: "" };
  const diaryDir = file("diary");
  const days = existsSync(diaryDir) ? readdirSync(diaryDir).filter((f) => f.endsWith(".md")).sort().reverse().slice(0, 14) : [];
  const data = {
    name: persona.name, bio: persona.bio, run_by: "This account is run by an AI.", updated: new Date().toISOString(),
    soul: readSoul(), ledger: readLines("soul-ledger.jsonl"),
    status: existsSync(file("status.json")) ? JSON.parse(read(file("status.json"))) : null,
    diary: days.map((f) => ({ day: f.replace(".md", ""), text: read(`${diaryDir}/${f}`) })),
    thoughts: readLines("reels.jsonl").map(redact).slice(-50).reverse().map((r) => ({
      ts: r.ts, score: r.score, tags: r.tags, did: r.did, thought: r.thought, link: `https://www.instagram.com/reel/${r.reel_id}/`,
    })),
    saved: readLines("reels.jsonl").map(redact).filter((r) => /\bsaved\b/.test(r.did)).slice(-100).reverse().map((r) => ({
      ts: r.ts, score: r.score, why: r.save_why || null, thought: r.thought, link: `https://www.instagram.com/reel/${r.reel_id}/`,
    })),
    tags: tagStats().slice(0, 20),
    wishlist: read(file("wishlist.md")).split("\n").filter(Boolean),
    // the raw, hash-chained logs are published next to this file; heads are the last line of each
    proof: { code: codeVersion(), logs: LOGS, heads: Object.fromEntries(LOGS.map((l) => [l, checkChain(l)])) },
  };
  for (const l of LOGS) if (existsSync(file(l))) writeFileSync(`${dir}/${l}`, l === "reels.jsonl" ? readLines(l).map((r) => JSON.stringify(redact(r))).join("\n") + "\n" : read(file(l)));
  writeFileSync(`${dir}/data.json`, JSON.stringify(data, null, 2));
  copyFileSync(fileURLToPath(new URL("../site/index.html", import.meta.url)), `${dir}/index.html`);
  return dir;
}
