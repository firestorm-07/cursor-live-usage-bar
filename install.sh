#!/usr/bin/env bash
# Installs the Cursor Usage status line for the Cursor CLI.
# - Copies statusline.js to ~/.cursor/
# - Adds the statusLine block to ~/.cursor/cli-config.json (existing settings preserved)
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="$HOME/.cursor/cursor-live-usage-bar.js"
CONFIG="$HOME/.cursor/cli-config.json"

if ! command -v node >/dev/null 2>&1; then
  echo "error: Node.js 18+ is required (for the script and installer)." >&2
  exit 1
fi

mkdir -p "$HOME/.cursor"
cp "$DIR/statusline.js" "$DEST"
chmod +x "$DEST"

node - "$CONFIG" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
let config = {};
let existing = false;
try {
  config = JSON.parse(fs.readFileSync(file, 'utf8'));
  existing = true;
} catch {
  config = {};
}
if (!config || typeof config !== 'object' || Array.isArray(config)) {
  console.error(`error: ${file} is not a JSON object; not modifying it.`);
  process.exit(1);
}
if (existing) {
  fs.copyFileSync(file, `${file}.backup-${Date.now()}`);
}
config.statusLine = {
  type: 'command',
  command: '~/.cursor/cursor-live-usage-bar.js',
  padding: 2,
  updateIntervalMs: 30000,
  timeoutMs: 5000,
};
fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
console.log(`statusLine ${existing ? 'updated in' : 'created in'} ${file}`);
NODE

echo "Installed."
echo "Open a new Cursor agent session (or send a message) and the usage meters appear above the prompt."
