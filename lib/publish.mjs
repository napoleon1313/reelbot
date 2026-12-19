// Builds ~/.reelbot/public/: the page (site/index.html) and data.json. Pushing is done in bot.mjs.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkChain, codeVersion, file, readLines } from "./limits.mjs";
import { checkSoul, readSoul, tagStats } from "./soul.mjs";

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
    diary: days.map((f) => ({ day: f.replace(".md", ""), text: read(`${diaryDir}/${f}`) })),
    thoughts: readLines("reels.jsonl").slice(-50).reverse().map((r) => ({
      ts: r.ts, score: r.score, tags: r.tags, did: r.did, thought: r.thought, link: `https://www.instagram.com/reel/${r.reel_id}/`,
    })),
    tags: tagStats().slice(0, 20),
    wishlist: read(file("wishlist.md")).split("\n").filter(Boolean),
    // the raw, hash-chained logs are published next to this file; heads are the last line of each
    proof: { code: codeVersion(), logs: LOGS, heads: Object.fromEntries(LOGS.map((l) => [l, checkChain(l)])) },
  };
  for (const l of LOGS) if (existsSync(file(l))) copyFileSync(file(l), `${dir}/${l}`);
  writeFileSync(`${dir}/data.json`, JSON.stringify(data, null, 2));
  copyFileSync(fileURLToPath(new URL("../site/index.html", import.meta.url)), `${dir}/index.html`);
  return dir;
}
