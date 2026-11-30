"""Keeps one Whisper model loaded. One JSON line in, one out, on stdin/stdout.

  {"path": "/abs/clip.webm"}  ->  {"ok": true, "text": "...", "ms": 1234}
  anything that fails         ->  {"ok": false, "error": "..."}

mlx_whisper decodes the file itself with ffmpeg. Temperature 0 only: with the fallback, music comes back
as sampled nonsense ("Here we go.") at 3-4x the time. Segments are dropped when Whisper itself thinks the
decode failed, when the text repeats, when it is a known stock phrase, or when it is too sparse to be speech.
"""
import json
import re
import signal
import sys
import time

import mlx_whisper

MODEL = sys.argv[1] if len(sys.argv) > 1 else "mlx-community/whisper-small-mlx"
STOCK = {"thankyou", "thanksforwatching", "thankyouforwatching", "pleasesubscribe", "likeandsubscribe", "bye", "byebye",
         "you", "oh", "hmm", "mm", "uh", "um", "music", "applause", "theend", "subtitlesbytheamaraorgcommunity",
         "seeyounexttime", "ご視聴ありがとうございました"}


def keep(seg):
    text = seg["text"].strip()
    words = len(text.split())
    span = seg["end"] - seg["start"]
    if not re.search(r"\w", text):
        return False
    if seg.get("avg_logprob", 0) < -1.0 or seg.get("compression_ratio", 0) > 2.4:
        return False
    if re.sub(r"[\W_]", "", text.lower()) in STOCK:
        return False
    return not (span >= 4 and words / span < 0.4)


def transcribe(path):
    t0 = time.time()
    r = mlx_whisper.transcribe(path, path_or_hf_repo=MODEL, temperature=0.0, condition_on_previous_text=False,
                               verbose=None)
    text = " ".join(s["text"].strip() for s in r["segments"] if keep(s))
    return {"ok": True, "text": text, "ms": int((time.time() - t0) * 1000)}


signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl-C stops the bot; the bot then closes us
for line in sys.stdin:
    try:
        out = transcribe(json.loads(line)["path"])
    except Exception as e:  # a bad request never kills the server
        out = {"ok": False, "error": str(e)[:300]}
    print(json.dumps(out), flush=True)
