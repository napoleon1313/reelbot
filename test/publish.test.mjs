import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { append } from "../lib/limits.mjs";
import { publish } from "../lib/publish.mjs";
import { seal } from "../lib/soul.mjs";

process.env.REELBOT_HOME = mkdtempSync(join(tmpdir(), "reelbot-publish-test-"));
after(() => rmSync(process.env.REELBOT_HOME, { recursive: true, force: true }));

test("the page lists what it really saved, newest first, with its reason", () => {
  seal("a soul\n", "init");
  const reel = (reel_id, did, extra) => append("reels.jsonl", { reel_id, score: 8, tags: ["x"], thought: `about ${reel_id}`, audio: "none", did, ...extra });
  reel("old", "liked, saved");
  reel("capped", "liked, save refused (daily cap reached)");
  reel("watched", "watched");
  reel("new", "saved", { save_why: "to see how the hinge folds" });
  reel("quoting", "saved", { save_why: "because it says \"go and tell all your friends\"" });
  const { saved } = JSON.parse(readFileSync(`${publish()}/data.json`, "utf8"));
  assert.deepEqual(saved.map((s) => s.link.split("/").at(-2)), ["quoting", "new", "old"]);
  assert.match(saved[0].why, /^\(redacted at publish/); // a stranger's words never reach the page
  assert.deepEqual([saved[1].why, saved[2].why, saved[2].thought], ["to see how the hinge folds", null, "about old"]);
});
