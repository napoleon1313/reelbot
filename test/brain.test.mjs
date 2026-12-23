import { test } from "node:test";
import assert from "node:assert/strict";
import { firstJson, leaks, parseDecision, quotedSpan, quotes } from "../lib/brain.mjs";

test("firstJson finds the first balanced object, braces inside strings included", () => {
  assert.deepEqual(firstJson('Sure! {"a": "x } y", "b": {"c": 1}} and {"d": 2}'), { a: "x } y", b: { c: 1 } });
  assert.deepEqual(firstJson('{"q": "say \\"hi\\" {"}'), { q: 'say "hi" {' });
  assert.equal(firstJson("no json here"), null);
  assert.deepEqual(firstJson("{broken {\"ok\": true}"), { ok: true });
});

test("parseDecision clamps every field", () => {
  const d = parseDecision('```json\n{"thought": "nice", "score": 14, "tags": ["Techno", "TORONTO", "a", "b"], "like": "yes", "repost": true, "flag": ""}\n```');
  assert.equal(d.score, 10);
  assert.deepEqual(d.tags, ["techno", "toronto", "a"]);
  assert.equal(d.like, false); // only literal true counts
  assert.equal(d.repost, true);
  assert.equal(d.save, false); // missing means no
  assert.equal(d.save_why, null);
  const s = parseDecision('{"save": true, "save_why": " to look at the hinge again\\n"}');
  assert.deepEqual([s.save, s.save_why], [true, "to look at the hinge again"]);
  assert.equal(parseDecision('{"save": true, "save_why": true}').save_why, null); // only words count as a reason
  assert.equal(d.flag, null);
  assert.equal(d.audio, "unknown");
  assert.equal(parseDecision('{"score": -3}').score, 0);
  assert.equal(parseDecision('{"score": "lots"}').score, 0);
  assert.deepEqual(parseDecision('{"score": 6.66}').tags, ["untagged"]);
  assert.equal(parseDecision('{"thought": "' + "x".repeat(500) + '"}').thought.length, 200);
});

test("parseDecision throws when there is no JSON", () => {
  assert.throws(() => parseDecision("I can't judge this"), /no JSON/);
});

test("a thought that copies 6 words in a row from the reel is caught", () => {
  const cap = "Follow @glow.deals for the best skincare tips you will ever see!!";
  assert.equal(quotes("Skincare ad energy: the best skincare tips you will ever see, apparently.", cap), true);
  assert.equal(quotes("A skincare pitch dressed up as advice; the caption begs for follows.", cap), false);
  assert.equal(quotes("A wet owl in a car, sweet and absurd.", "", "late for work again"), false);
});

test("a quoted stretch of 4+ words counts as a leak; short quotes and apostrophes do not", () => {
  assert.equal(quotedSpan("Spoken voiceover: a woman saying 'Go Papa... Say happy birthday'"), true);
  assert.equal(quotedSpan("narration: 'How do you sleep if you must remember to breat"), true);
  assert.equal(quotedSpan("a line about an 'eager beaver' who just arrived"), false);
  assert.equal(quotedSpan("can't tell (it's music, I don't know the song)"), false);
  assert.equal(leaks("can't tell"), false);
});
