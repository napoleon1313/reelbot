#!/bin/bash
# setup.sh: gets a fresh Apple Silicon Mac ready for reelbot. Safe to run again.
cd "$(dirname "$0")" || exit 1
say() { printf '\n== %s\n' "$1"; }
fail() { printf '\nSTOP: %s\n' "$1"; exit 1; }

say "Checking the Mac"
[ "$(uname -s)" = "Darwin" ] || fail "This is not macOS. reelbot needs an Apple Silicon Mac."
[ "$(uname -m)" = "arm64" ] || fail "This Mac is not Apple Silicon (M1 or newer). The Whisper model needs one."
[ "$(date +%Y)" -ge 2026 ] || fail "The Mac's clock says $(date +%Y). System Settings > General > Date & Time > Set time automatically, then run ./setup.sh again."
[ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] || fail "Update macOS first: Apple menu > System Settings > General > Software Update (several restarts), then run ./setup.sh again."
case "$PWD" in
  "$HOME/Desktop"*|"$HOME/Documents"*|*"Mobile Documents"*)
    echo "WARNING: this folder is under Desktop, Documents or iCloud. iCloud can evict files and the bot then hangs."
    echo "Move it first, for example:  mv \"$PWD\" ~/reelbot && cd ~/reelbot && ./setup.sh" ;;
esac

say "Homebrew"
if ! command -v brew >/dev/null && [ -x /opt/homebrew/bin/brew ]; then eval "$(/opt/homebrew/bin/brew shellenv)"; fi
if ! command -v brew >/dev/null; then
  echo "Homebrew is missing. Paste this line into Terminal, follow what it says, then run ./setup.sh again:"
  echo '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
  exit 1
fi
grep -q 'brew shellenv' ~/.zprofile 2>/dev/null || echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile

say "Tools"
missing=""
command -v node >/dev/null || missing="$missing node"
command -v python3 >/dev/null || missing="$missing python"
command -v ffmpeg >/dev/null || missing="$missing ffmpeg"
if [ -n "$missing" ]; then
  echo "Installing:$missing   (brew install$missing)"
  brew install $missing || fail "brew install failed."
fi
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || fail "Node is older than 20. Run: brew upgrade node"
BRAVE="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
if [ ! -x "$BRAVE" ]; then
  echo "Installing Brave   (brew install --cask brave-browser)"
  brew install --cask brave-browser || fail "Brave did not install."
fi
BV=$("$BRAVE" --version 2>/dev/null | grep -oE '[0-9]+' | head -1)
[ "${BV:-0}" -ge 157 ] || echo "WARNING: Brave is version ${BV:-unknown}. Versions 128 and 134 recorded no sound; 157 works. Update it: Brave menu, About Brave."
export PATH="$HOME/.local/bin:$PATH" # where the claude installer puts it
grep -q '.local/bin' ~/.zprofile 2>/dev/null || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zprofile
if ! command -v claude >/dev/null; then
  echo "The claude command is missing. Install it with:  curl -fsSL https://claude.ai/install.sh | bash"
  echo "Then run 'claude' once and log in with your Claude subscription, then run ./setup.sh again."
  exit 1
fi
echo "node $(node -v), $(python3 --version), ffmpeg, Brave and claude are here."
claude auth status 2>/dev/null | grep -q '"loggedIn": true' || echo "WARNING: claude is not logged in. Run 'claude' once and log in before npm run init."

say "Node and Python packages"
npm install --silent || fail "npm install failed."
[ -x .venv/bin/python ] || python3 -m venv .venv || fail "Could not make the Python venv."
.venv/bin/pip install -q --upgrade mlx-whisper || fail "pip install mlx-whisper failed."

say "The bot"
# Blank Reel named itself on the owner's MacBook (2026-12-06) and travels in handoff/. Copied once, never over an existing soul.
if [ -f handoff/blank-reel/soul.md ] && [ ! -f "$HOME/.reelbot/soul.md" ]; then
  mkdir -p "$HOME/.reelbot" && cp -R handoff/blank-reel/. "$HOME/.reelbot/" || fail "Could not copy the bot into ~/.reelbot."
fi
if [ -f "$HOME/.reelbot/soul.md" ]; then
  node -e 'import("./lib/soul.mjs").then((m) => { m.checkSoul(); console.log(`${JSON.parse(require("fs").readFileSync(process.env.HOME + "/.reelbot/persona.json")).name} is here and its soul matches its ledger.`); })' \
    || fail "The bot's soul does not match its ledger. Do not edit anything. Tell whoever maintains the code."
fi

say "Whisper model"
model=$(node -e 'import("./lib/limits.mjs").then((m) => console.log(m.loadConfig().whisper_model))')
echo "Downloading $model once (about 500 MB)..."
.venv/bin/python -c "import sys; from huggingface_hub import snapshot_download; snapshot_download(sys.argv[1])" "$model" >/dev/null \
  || fail "The model download failed. Check the internet connection and run ./setup.sh again."

say "Done. Open a NEW Terminal window first (so it finds npm), then cd ~/reelbot. Create the bot's Instagram account by hand on your phone (see README). Then:"
[ -f "$HOME/.reelbot/soul.md" ] || echo "  npm run init"
echo "  npm run login"
echo "  npm run probe -- --share"
