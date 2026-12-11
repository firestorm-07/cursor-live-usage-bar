#!/usr/bin/env bash
# Removes the Cursor Usage status line.
set -euo pipefail

DEST="$HOME/.cursor/cursor-live-usage-bar.js"
CONFIG="$HOME/.cursor/cli-config.json"
CACHE="$HOME/.cursor/ai-tracking/period-usage-cache.json"

node - "$CONFIG" <<'NODE' || true
const fs = require('fs');
const file = process.argv[2];
try {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (config && typeof config === 'object' && config.statusLine) {
    delete config.statusLine;
    fs.copyFileSync(file, `${file}.backup-${Date.now()}`);
    fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`statusLine removed from ${file}`);
  } else {
    console.log('No statusLine entry to remove.');
  }
} catch (error) {
  console.log(`Skipped config: ${error.message}`);
}
NODE

rm -f "$DEST" "$CACHE"
echo "Removed $DEST and the usage cache."
