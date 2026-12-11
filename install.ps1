# Installs the Cursor Usage status line on Windows.
# Requires Node.js 18+ and PowerShell 5.1+.
$ErrorActionPreference = 'Stop'

$destDir = Join-Path $env:USERPROFILE '.cursor'
$dest = Join-Path $destDir 'cursor-live-usage-bar.js'
$config = Join-Path $destDir 'cli-config.json'

New-Item -ItemType Directory -Force -Path $destDir | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot 'statusline.js') $dest

node - $config @'
const fs = require('fs');
const file = process.argv[2];
let parsed = {};
let existing = false;
try {
  parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  existing = true;
} catch {
  parsed = {};
}
if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
  console.error(`error: ${file} is not a JSON object; not modifying it.`);
  process.exit(1);
}
if (existing) {
  fs.copyFileSync(file, `${file}.backup-${Date.now()}`);
}
parsed.statusLine = {
  type: 'command',
  command: `node "%USERPROFILE%\\.cursor\\cursor-live-usage-bar.js"`,
  padding: 2,
  updateIntervalMs: 30000,
  timeoutMs: 5000,
};
fs.writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`);
console.log(`statusLine ${existing ? 'updated in' : 'created in'} ${file}`);
'@

Write-Host 'Installed. Open a new Cursor agent session to see the usage meters.'
