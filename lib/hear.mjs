// Talks to whisper_server.py: one JSON line per clip, answers in order.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let proc = null, buf = "", waiting = [], errTail = "", model = null;

export function startHearing(m) {
  model = m;
  const p = (proc = spawn(`${ROOT}.venv/bin/python`, [`${ROOT}whisper_server.py`, model], { stdio: ["pipe", "pipe", "pipe"] }));
  buf = "";
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (d) => {
    buf += d;
    for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) waiting.shift()?.(JSON.parse(buf.slice(0, i)));
  });
  proc.stderr.on("data", (d) => (errTail = (errTail + d).slice(-1000)));
  proc.on("exit", (code) => {
    for (const w of waiting.splice(0)) w({ ok: false, error: `whisper_server exited (${code}): ${errTail.slice(-300)}` });
    if (proc === p) proc = null;
  });
}

// path of an audio file -> transcript text ("" when there is no speech); throws when the server fails
export function hear(path, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    if (!proc) startHearing(model); // restart after a crash or a timeout
    const timer = setTimeout(() => (proc?.kill(), reject(new Error("whisper_server gave no answer in time"))), timeoutMs);
    waiting.push((r) => {
      clearTimeout(timer);
      r.ok ? resolve(r.text) : reject(new Error(r.error));
    });
    proc.stdin.write(JSON.stringify({ path }) + "\n");
  });
}

export function stopHearing() {
  proc?.stdin.end();
  proc?.kill();
}
