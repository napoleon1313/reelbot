import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileSync, readFileSync } from "node:fs";
import { append, checkChain, file, gate, loadConfig, readLines, usedToday } from "../lib/limits.mjs";

process.env.REELBOT_HOME = mkdtempSync(join(tmpdir(), "reelbot-test-"));
after(() => rmSync(process.env.REELBOT_HOME, { recursive: true, force: true }));
const cfg = { ...loadConfig(), likes_per_day: 1 };
const reel = { id: "abc", ad: false };
let clicks = 0;
const click = async () => (clicks++, true);
const same = async () => "abc";

test("config is written with defaults", () => {
  assert.equal(loadConfig().likes_per_day, 15);
  assert.equal(loadConfig().repost_enabled, false);
});

test("the gate refuses in order and clicks once", async () => {
  assert.equal((await gate({ kind: "like", reel, cfg, dryRun: true, readId: same, click })).why, "dry run");
  assert.equal((await gate({ kind: "like", reel: { id: "abc", ad: true }, cfg, readId: same, click })).why, "ad");
  assert.match((await gate({ kind: "like", reel, cfg, readId: async () => "other", click })).why, /not abc/);
  assert.match((await gate({ kind: "like", reel, cfg, readId: async () => null, click })).why, /null/);
  assert.equal(clicks, 0);
  assert.equal((await gate({ kind: "like", reel, cfg, readId: same, click })).done, true);
  assert.equal(clicks, 1);
  assert.equal((await gate({ kind: "like", reel, cfg, readId: same, click })).why, "daily cap reached");
  assert.equal(clicks, 1);
});

test("attempt is logged before the click and a failed click still spends budget", async () => {
  const types = readLines("actions.jsonl").filter((a) => a.type !== "refused").map((a) => a.type);
  assert.deepEqual(types, ["attempt", "outcome"]);
  const r = await gate({ kind: "repost", reel, cfg, readId: same, click: async () => { throw new Error("timeout"); } });
  assert.equal(r.done, false);
  assert.equal(usedToday("repost"), 1);
  const big = { ...cfg, reposts_per_day: 9 };
  assert.equal((await gate({ kind: "repost", reel, cfg: big, readId: same, click })).why, "already tried on this reel");
});

test("a typo in a cap refuses instead of allowing everything", async () => {
  const r = await gate({ kind: "like", reel: { id: "new", ad: false }, cfg: { ...cfg, likes_per_day: "15/day" }, readId: async () => "new", click });
  assert.equal(r.why, "daily cap reached");
});

test("every log line is chained, and an edit anywhere is caught", () => {
  append("t.jsonl", { a: 1 }); append("t.jsonl", { a: 2 }); append("t.jsonl", { a: 3 });
  const l = readLines("t.jsonl");
  assert.equal(l[0].prev, null); assert.equal(l[2].prev, l[1].id);
  assert.equal(checkChain("t.jsonl"), l[2].id);
  const text = readFileSync(file("t.jsonl"), "utf8");
  writeFileSync(file("t.jsonl"), text.replace('"a":2', '"a":20'));
  assert.throws(() => checkChain("t.jsonl"), /changed by hand at line 2/);
  writeFileSync(file("t.jsonl"), text.split("\n").filter((x, i) => i !== 1).join("\n"));
  assert.throws(() => checkChain("t.jsonl"), /line 2/); // a deleted line
  assert.equal(checkChain("actions.jsonl") !== undefined, true); // the gate's own log is chained too
});

test("saves have no daily cap, but none goes through without a reason", async () => {
  const save = (id, reason) => gate({ kind: "save", reel: { id, ad: false }, reason, cfg, readId: async () => id, click });
  for (let i = 0; i < 40; i++) assert.equal((await save(`s${i}`, "I want to see how it moves")).done, true);
  for (const nothing of [undefined, null, ""]) assert.equal((await save("s99", nothing)).why, "no reason given");
  assert.equal((await save("s1", "again")).why, "already tried on this reel");
  const tries = readLines("actions.jsonl").filter((a) => a.type === "attempt" && a.kind === "save");
  assert.equal(tries.length, 40);
  assert.ok(tries.every((a) => a.reason === "I want to see how it moves"), "the reason is logged before the click");
});
