// Brave via playwright-core: launch, read the reel on screen, record audio and frames, next, like, repost.
// Everything that runs inside the page is in pageCode() below; SELECTORS is the one table to correct
// from probe output when Instagram changes.
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import { file } from "./limits.mjs";

export const SELECTORS = {
  like: ["Like"], unlike: ["Unlike", "Liked"], repost: ["Repost"], share: ["Share", "Share Post"],
  save: ["Save"], unsave: ["Remove", "Saved", "Unsave"], // "Save" measured 2026-12-18; the saved label is a guess
  adLabels: ["Ad", "Sponsored", "Paid promotion", "Advertisement"],
  adPrefixes: ["Paid partnership"],
  adButtons: ["Shop now", "Learn more", "Sign up", "Install now", "Book now", "Order now", "Download", "Apply now", "Buy now", "Get offer"],
  loginPaths: ["/accounts/login", "/accounts/emailsignup", "/accounts/signup"],
  challengePaths: ["/challenge", "/checkpoint", "/accounts/suspended", "/accounts/disabled", "/auth_platform"],
  loginInputs: 'input[name="username"], input[name="pass"], input[name="password"]',
  challengeTexts: ["try again later", "action blocked", "suspect automated", "suspicious activity", "we restrict certain activity", "confirm it's you"],
};

// installed in the page as window.__rb before any page script runs
function pageCode(S) {
  const text = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  const outside = (el) => !el.closest('li, [role="dialog"]');
  // the active reel: the visible video nearest the centre, and the ancestor that holds its Like control
  function active() {
    let video = null, best = Infinity;
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const d = Math.hypot(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2);
      if (d < best) [best, video] = [d, v];
    }
    if (!video) return null;
    const likeSel = S.like.concat(S.unlike).map((l) => `svg[aria-label="${l}"]`).join(",");
    for (let el = video.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.querySelector(likeSel)) return { video, box: el };
    }
    return { video, box: video.closest("article, section, main") || document.body };
  }
  // the biggest svg with one of the labels, outside comments and dialogs; repost skips the small badges
  function control(box, labels, repost) {
    let found = null, area = -1;
    for (const l of labels) for (const svg of box.querySelectorAll(`svg[aria-label="${l}"]`)) {
      if (!outside(svg) || (repost && (svg.querySelector("circle") || svg.getAttribute("height") !== "24"))) continue;
      const r = svg.getBoundingClientRect();
      if (r.width * r.height > area) [area, found] = [r.width * r.height, svg];
    }
    return found;
  }
  const button = (svg) => svg.closest('[role="button"], button') || svg;
  function reelId(box) {
    const m = /^\/reels?\/([A-Za-z0-9_-]+)/.exec(location.pathname);
    return m && m[1] !== "audio" ? m[1] : linkId(box);
  }
  // the id from the box's own /reel links, not the URL; null when the box has none
  function linkId(box) {
    for (const a of box?.querySelectorAll('a[href*="/reel"]') || []) {
      const mm = /\/reels?\/([A-Za-z0-9_-]+)/.exec(a.getAttribute("href"));
      if (mm && mm[1] !== "audio") return mm[1];
    }
    return null;
  }
  function isAd(box) {
    for (const el of box.querySelectorAll("span, div, a, button, [role=button]")) {
      if (!outside(el)) continue;
      const t = text(el);
      if (t.length > 60) continue;
      if (S.adLabels.includes(t) || S.adPrefixes.some((p) => t.startsWith(p))) return t.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
      if (el.matches("a, button, [role=button]") && S.adButtons.includes(t)) return t;
    }
    const aria = box.querySelector('[aria-label="Sponsored"], [aria-label="Ad"]');
    return aria ? aria.getAttribute("aria-label") : null;
  }
  function author(box) {
    for (const a of box.querySelectorAll("a[href]")) {
      const m = /^\/([A-Za-z0-9._]{1,30})\/?$/.exec(new URL(a.href, location.origin).pathname);
      if (m && outside(a) && !["reels", "explore", "accounts", "direct"].includes(m[1]) && text(a)) return text(a).replace(/^@/, "");
    }
    return null;
  }
  function caption(box) {
    let best = "";
    for (const el of box.querySelectorAll('span[dir="auto"], h1')) if (outside(el) && text(el).length > best.length) best = text(el);
    return best.slice(0, 1000);
  }
  return {
    reelId: () => reelId(active()?.box),
    blocked() {
      const p = location.pathname;
      if (S.loginPaths.some((x) => p.startsWith(x)) || document.querySelector(S.loginInputs)) return "a login page";
      if (S.challengePaths.some((x) => p.startsWith(x))) return "a challenge page";
      // only dialogs, or the whole page when no video is mounted: a stranger's caption must not stop the bot
      const body = ([...document.querySelectorAll('[role="dialog"]')].map(text).join(" ") + (document.querySelector("video") ? "" : " " + (document.body?.innerText || ""))).toLowerCase();
      const hit = S.challengeTexts.find((t) => body.includes(t));
      return hit ? `a page that says "${hit}"` : null;
    },
    readReel() {
      const a = active();
      if (!a) return null;
      const like = control(a.box, S.unlike.concat(S.like));
      const ad = isAd(a.box);
      return { id: reelId(a.box), author: author(a.box), caption: caption(a.box), ad: !!ad, ad_label: ad, liked: like ? S.unlike.includes(like.getAttribute("aria-label")) : null };
    },
    // the centre of a rail control of the judged reel, only if nothing covers it; null when anything is off
    target(kind, expectId) {
      const a = active();
      const svg = a && control(a.box, kind === "like" ? S.like : S[kind], kind === "repost");
      if (!svg || reelId(a.box) !== expectId || (linkId(a.box) && linkId(a.box) !== expectId)) return null;
      const el = button(svg), v = a.video.getBoundingClientRect();
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (y < v.top || y > v.bottom) return null; // a control outside the centred video belongs to a neighbour
      const hit = document.elementFromPoint(x, y);
      return hit && (el === hit || el.contains(hit)) && !document.querySelector('[role="dialog"]') ? { x, y } : null;
    },
    saveState() {
      const a = active();
      const el = a && control(a.box, S.save.concat(S.unsave));
      return el ? el.getAttribute("aria-label") : null;
    },
    repostState() {
      const a = active();
      const el = a && control(a.box, S.repost, true);
      return el ? (el.querySelector("path")?.getAttribute("d") || "") : null;
    },
    // record audio from the muted video (the tap sits before the mute) and grab frames on the way. With maxMs, it
    // rewinds to the start and listens to the whole reel, up to maxMs; ms is the fallback when the length is unknown.
    async record(ms, nFrames, maxMs) {
      const a = active();
      if (!a) throw new Error("no video on the page");
      const v = a.video, frames = [];
      if (maxMs && Number.isFinite(v.duration) && v.duration > 0) {
        if (v.currentTime > 0.5) { v.currentTime = 0; await new Promise((r) => setTimeout(r, 300)); }
        ms = Math.min(Math.max(v.duration * 1000, 3000), maxMs);
      }
      nFrames = Math.min(nFrames, 3 + Math.floor(ms / 45000)); // 3 snapshots for a short reel, one more per 45 s
      const grab = () => {
        try {
          const k = 384 / Math.max(v.videoWidth, v.videoHeight), c = document.createElement("canvas");
          c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
          c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
          frames.push(c.toDataURL("image/jpeg", 0.7));
        } catch {} // a tainted canvas or an undecoded video: no frame
      };
      const stream = v.captureStream();
      const tracks = stream.getAudioTracks();
      let rec = null, chunks = [];
      if (tracks.length) {
        rec = new MediaRecorder(new MediaStream(tracks), { mimeType: "audio/webm;codecs=opus" });
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.start(1000);
      }
      for (let i = 0; i < nFrames; i++) {
        await new Promise((r) => setTimeout(r, ms / nFrames / (i ? 1 : 2)));
        grab();
      }
      await new Promise((r) => setTimeout(r, ms / nFrames / 2));
      if (rec) {
        const stopped = new Promise((r) => (rec.onstop = r));
        rec.stop();
        await Promise.race([stopped, new Promise((r) => setTimeout(r, 3000))]);
      }
      stream.getTracks().forEach((t) => t.stop());
      const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      return { audio: bytes.length ? btoa(bin) : null, frames, ms };
    },
    // for probe: everything a person could point at on the current reel
    probe() {
      const a = active();
      const box = a?.box || document.body;
      const labels = [...box.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"));
      const found = {};
      for (const k of ["like", "unlike", "repost", "share"]) found[k] = !!control(box, S[k], k === "repost");
      let audioTracks = null;
      try { const s = a.video.captureStream(); audioTracks = s.getAudioTracks().length; s.getTracks().forEach((t) => t.stop()); } catch {}
      return { url: location.href, videos: document.querySelectorAll("video").length, aria_labels: labels,
        buttons: [...box.querySelectorAll("button, [role=button]")].map(text).filter(Boolean),
        links: [...box.querySelectorAll("a[href]")].map((l) => l.getAttribute("href")),
        selectors_matched: found, ad_label: a ? isAd(box) : null, audio_tracks: audioTracks, reel_id: reelId(a?.box) };
    },
    dialog() {
      const d = document.querySelector('[role="dialog"]');
      return d && { aria_labels: [...d.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")),
        buttons: [...d.querySelectorAll("button, [role=button]")].map(text).filter(Boolean), text: text(d).slice(0, 2000) };
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch(cfg) {
  const headless = process.env.REELBOT_HEADLESS === "1";
  const context = await chromium.launchPersistentContext(file("profile"), {
    executablePath: cfg.browser, headless, viewport: null, handleSIGINT: false, // Ctrl-C lets the current reel finish
    args: ["--autoplay-policy=no-user-gesture-required", "--window-size=520,940"],
  });
  await context.addInitScript(`window.__rb = (${pageCode})(${JSON.stringify(SELECTORS)});`);
  const page = context.pages()[0] || (await context.newPage());
  const run = (fn, ...args) => page.evaluate(([f, a]) => window.__rb[f](...a), [fn, args]);
  return { context, page, run };
}

// Brave sometimes hangs on close: give it 5 s, then kill the processes using our profile
export async function close(b) {
  await Promise.race([b.context.close().catch(() => {}), sleep(5000)]);
  spawnSync("pkill", ["-f", `--user-data-dir=${file("profile")}`]);
}

// wheel down once and wait for the reel id to change; true when it did
export async function next(b, fromId) {
  const vp = await b.page.evaluate(() => [innerWidth / 2, innerHeight / 2]);
  await b.page.mouse.move(vp[0], vp[1]);
  await b.page.mouse.wheel(0, 800);
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    const id = await b.run("reelId").catch(() => null);
    if (id && id !== fromId) return true;
  }
  return false;
}

// a real mouse click on the control, then confirm the state changed
export async function clickControl(b, kind, id) {
  const state = async () => (kind === "like" ? (await b.run("readReel"))?.liked : await b.run(kind === "save" ? "saveState" : "repostState"));
  const before = await state();
  if (kind === "like" && before !== false) return false; // already liked or no control: never unlike
  if (kind === "save" && before !== "Save") return false; // already saved or no control: never unsave
  const t = await b.run("target", kind, id);
  if (!t) return false;
  await b.page.mouse.click(t.x, t.y);
  await sleep(1500);
  const after = await state();
  return kind === "like" ? after === true : after != null && after !== before;
}
