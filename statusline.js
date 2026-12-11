#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const AUTH_CANDIDATES = [
  path.join(os.homedir(), '.config', 'cursor', 'auth.json'), // Linux
  path.join(os.homedir(), 'Library', 'Application Support', 'Cursor', 'auth.json'), // macOS
  path.join(os.homedir(), 'AppData', 'Roaming', 'Cursor', 'auth.json'), // Windows
];
const CACHE_PATH = path.join(os.homedir(), '.cursor', 'ai-tracking', 'period-usage-cache.json');
const CACHE_MS = 30_000;
const STALE_CACHE_MS = 24 * 60 * 60_000;
const BAR_WIDTH = 16;
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

function readStdin() {
  return new Promise((resolve) => {
    const chunks = [];
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolve(''));
  });
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readAuth() {
  for (const file of AUTH_CANDIDATES) {
    const data = readJson(file);
    if (data && typeof data.accessToken === 'string' && data.accessToken) {
      return data;
    }
  }
  return null;
}

function resetsIn(endMs) {
  const remaining = Number(endMs) - Date.now();
  if (!Number.isFinite(remaining) || remaining <= 0) return 'reset';
  const minutes = Math.floor(remaining / 60000);
  const days = Math.floor(minutes / (60 * 24));
  const hours = Math.floor((minutes % (60 * 24)) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function bar(percent) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const filled = Math.round((pct / 100) * BAR_WIDTH);
  const empty = BAR_WIDTH - filled;
  const color = pct >= 90 ? '\x1b[31m' : pct >= 70 ? '\x1b[33m' : '\x1b[32m';
  return `${color}${'█'.repeat(filled)}${RESET}${DIM}${'░'.repeat(empty)}${RESET}`;
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

// Cursor usage screen rounding: below 1% still shows as 1%.
function percentLabel(value) {
  const clamped = clampPercent(value);
  const shown = clamped > 0 && clamped < 1 ? 1 : Math.round(clamped);
  return `${shown}%`;
}

function meter(label, percent, resetText, note) {
  const name = `${label}:`.padEnd(10);
  const pct = percentLabel(percent).padEnd(3);
  const extra = note ? `  ·  ${note}` : '';
  return `${name} ${pct} ${bar(clampPercent(percent))}  ${DIM}resets in ${resetText}${extra}${RESET}`;
}

async function fetchUsage(token) {
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'Connect-Protocol-Version': '1',
  };
  const post = async (method, body) => {
    const response = await fetch(`https://api2.cursor.sh/aiserver.v1.DashboardService/${method}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) {
      throw new Error(`${method} ${response.status}`);
    }
    return response.json();
  };
  const [usage, hardLimit] = await Promise.all([
    post('GetCurrentPeriodUsage', {}),
    post('GetHardLimit', {}),
  ]);
  return { usage, hardLimit, fetchedAt: Date.now() };
}

async function loadUsage() {
  const cached = readJson(CACHE_PATH);
  if (cached && cached.usage && Date.now() - cached.fetchedAt < CACHE_MS) {
    return cached;
  }
  try {
    const auth = readAuth();
    if (!auth) {
      throw new Error('Cursor login not found');
    }
    const fresh = await fetchUsage(auth.accessToken);
    try {
      fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
      fs.writeFileSync(CACHE_PATH, JSON.stringify(fresh));
    } catch {
      // Cache write failure is non-fatal.
    }
    return fresh;
  } catch (error) {
    // On fetch failure, fall back to a recent cached reading.
    if (cached && cached.usage && Date.now() - cached.fetchedAt < STALE_CACHE_MS) {
      return cached;
    }
    throw error;
  }
}

function modelId(payload) {
  const id = payload?.model?.id;
  if (typeof id === 'string' && id.trim()) return id.trim();
  const name = payload?.model?.display_name;
  return typeof name === 'string' ? name.trim() : '';
}

function isCursorModel(id, bucket) {
  const needle = id.toLowerCase();
  if (needle === 'default' || needle.startsWith('auto')) {
    return true; // Cursor's automatic model selection draws from the Auto pool.
  }
  return bucket.some((entry) => String(entry).toLowerCase() === needle);
}

function onDemand(usage, hardLimit) {
  if (hardLimit?.noUsageBasedAllowed || hardLimit?.onDemandSpendDisabledByOrganization) {
    return { off: true, percent: 0 };
  }
  const usedCents = Number(usage?.spendLimitUsage?.individualUsed ?? usage?.spendLimitUsage?.pooledUsed ?? 0);
  const limitDollars = Number(hardLimit?.hardLimit ?? hardLimit?.perUserMonthlyLimitDollars ?? 0);
  if (!Number.isFinite(limitDollars) || limitDollars <= 0) {
    return { off: false, percent: 0, unlimited: true, usedCents };
  }
  return {
    off: false,
    percent: Math.max(0, Math.min(100, (usedCents / (limitDollars * 100)) * 100)),
    usedCents,
    limitDollars,
  };
}

async function main(raw) {
  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    payload = {};
  }

  const { usage, hardLimit } = await loadUsage();
  const plan = usage.planUsage || {};
  // Prefer the API percent; spend/limit is only a fallback.
  const included = plan.totalPercentUsed !== undefined && plan.totalPercentUsed !== null
    ? Number(plan.totalPercentUsed)
    : (Number(plan.limit) > 0 ? (Number(plan.includedSpend || 0) / Number(plan.limit)) * 100 : 0);
  const cursorPct = Number(plan.autoPercentUsed ?? 0);
  const apiPct = Number(plan.apiPercentUsed ?? 0);
  const resetText = resetsIn(usage.billingCycleEnd);
  const current = modelId(payload);
  const bucket = Array.isArray(usage.autoBucketModels) ? usage.autoBucketModels : [];
  const cursorModel = current ? isCursorModel(current, bucket) : false;
  const demand = onDemand(usage, hardLimit);

  if (current) {
    const kind = cursorModel ? 'Auto' : 'API';
    console.log(`${DIM}${current}  ·  ${kind}${RESET}`);
  }
  console.log(meter('Included', included, resetText));
  console.log(meter('Auto', cursorPct, resetText, cursorModel ? current : ''));
  console.log(meter('API', apiPct, resetText, current && !cursorModel ? current : ''));
  if (demand.off) {
    console.log(`${'On-Demand:'.padEnd(10)} Disabled  ${DIM}·  On-demand usage is off${RESET}`);
  } else if (demand.unlimited) {
    console.log(`${'On-Demand:'.padEnd(10)} on  ${DIM}·  no cap${RESET}`);
  } else {
    console.log(meter('On-Demand', demand.percent, resetText));
  }
}

readStdin()
  .then((raw) => main(raw))
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`Usage unavailable  ${DIM}${message}${RESET}`);
  });
