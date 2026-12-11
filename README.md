# Cursor Live Usage Bar

Usage meters for the **Cursor agent CLI**, rendered above the prompt, matching the
numbers on [cursor.com/dashboard?tab=usage](https://cursor.com/dashboard?tab=usage):

```
grok-4.7  ·  Auto
Included:  4%  █░░░░░░░░░░░░░░░  resets in 30d 22h
Auto:      5%  █░░░░░░░░░░░░░░░  resets in 30d 22h  ·  grok-4.7
API:       1%  ░░░░░░░░░░░░░░░░  resets in 30d 22h
On-Demand: Disabled  ·  On-demand usage is off
```

- **Included**: percent of your plan's included usage (`totalPercentUsed`)
- **Auto**: usage from Cursor's own models, e.g. composer, grok (`autoPercentUsed`)
- **API**: usage from API-billed models (`apiPercentUsed`)
- **On-Demand**: extra spend beyond the plan (`GetHardLimit`); `Disabled` when off
- The active model is tagged with `Auto` or `API` depending on which pool it draws from
- Reset time is your plan's billing cycle end (e.g. `30d 22h` for a monthly Team cycle)

These are the exact percentages the dashboard shows, with the same rounding
(anything under 1% that is nonzero still shows as 1%).

## Requirements

- The [Cursor CLI](https://cursor.com/cli) (`cursor`), signed in once. That is
  what stores your login at `~/.config/cursor/auth.json` (Linux),
  `~/Library/Application Support/Cursor/auth.json` (macOS), or
  `%APPDATA%\Cursor\auth.json` (Windows). The script only reads this file locally.
- Node.js **18+** on your `PATH` (uses built-in `fetch`; no npm install, no dependencies).

## Install

Pick whichever is easiest:

### One-liner (Linux / macOS)

```bash
git clone <this-repo> && cd cursor-live-usage-bar && ./install.sh
```

### Download ZIP (no git needed)

Download the repo as a ZIP, extract it, then:

```bash
cd cursor-live-usage-bar
./install.sh
```

Then start a new Cursor agent session (or just send a message in the current one).
To remove it later: `./uninstall.sh`

### Windows (PowerShell)

Download the ZIP (or clone), then:

```powershell
cd cursor-live-usage-bar
.\install.ps1
```

Remove later by deleting `%USERPROFILE%\.cursor\cursor-live-usage-bar.js` and the
`statusLine` key from `%USERPROFILE%\.cursor\cli-config.json`.

## What the installer does

1. Copies `statusline.js` to `~/.cursor/cursor-live-usage-bar.js`
2. Adds this block to `~/.cursor/cli-config.json`, leaving every other setting
   untouched (a timestamped backup is written next to it first):

```json
"statusLine": {
  "type": "command",
  "command": "~/.cursor/cursor-live-usage-bar.js",
  "padding": 2,
  "updateIntervalMs": 30000,
  "timeoutMs": 5000
}
```

(Windows sets `command` to `node "%USERPROFILE%\.cursor\cursor-live-usage-bar.js"`.)

## How it works

The Cursor CLI spawns the configured command on every conversation update and
pipes a JSON payload to stdin (model id, session id, context usage, …). The script:

1. Reads the payload to learn which model is active.
2. Calls the same dashboard endpoints the usage page uses, with your existing
   Cursor login: `aiserver.v1.DashboardService/GetCurrentPeriodUsage` and
   `GetHardLimit` on `api2.cursor.sh`.
3. Prints the meters. The CLI renders each stdout line as a status row.

Responses are cached at `~/.cursor/ai-tracking/period-usage-cache.json` for 30s
(the refresh interval), and a cached reading up to 24h old is reused if the API
is briefly unreachable.

**No model tokens are consumed.** These are dashboard metadata calls, not AI
requests. Nothing is added to your usage by displaying it.

## Privacy / security

- Your access token is read locally from `auth.json` and sent **only** to
  `api2.cursor.sh`, exactly like the dashboard itself. It is never printed,
  logged, or written to the cache.
- No telemetry, no third-party calls, no dependencies.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Usage unavailable · Cursor login not found` | Run `cursor` and sign in once; the installer's auth paths need that file. |
| `Usage unavailable · ... 401` | Your stored token expired; run any authenticated `cursor` command so the CLI refreshes `auth.json`, or sign in again. |
| Nothing appears above the prompt | Check `~/.cursor/cli-config.json` has the `statusLine` block and run `node ~/.cursor/cursor-live-usage-bar.js <<< '{}'` to see errors directly. |
| Numbers look stale | Cache is 30s; wait one more prompt round. Delete the cache file to force a refresh. |

## Uninstall

```bash
./uninstall.sh   # removes the script, cache, and statusLine config (backup kept)
```
