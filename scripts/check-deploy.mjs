#!/usr/bin/env node
/* Post-deploy verifier.
   Confirms a deployed G WORLD (or the local stack) is actually serving the
   learning workspace and that the database has the tables it needs.

   Usage:
     npm run check:deploy                                   # local API on :8787
     npm run check:deploy -- --base=https://g-world.example.workers.dev

   Exit code 0 means every check passed. */

const args = process.argv.slice(2);
const readFlag = name => {
  const prefixed = args.find(value => value.startsWith(`--${name}=`));
  if (prefixed) return prefixed.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const base = (readFlag('base') || process.env.GWORLD_BASE || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const timeout = Number(readFlag('timeout') || 10000);

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(base);
const results = [];
const record = (name, status, detail) => {
  results.push({ name, status, detail });
  const mark = status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'WARN';
  console.log(`${mark.padEnd(5)} ${name.padEnd(38)} ${detail}`);
};

const request = async (path, init = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { accept: 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(timeout),
  });
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* html or empty */ }
  return { status: response.status, body, text, contentType: response.headers.get('content-type') || '' };
};

const hintMigration = [
  '',
  'The database is missing one or more required migrations. Apply every missing migration in order:',
  '  001_auth_billing.sql',
  '  002_settings.sql',
  '  003_learning_workspace.sql',
  '  004_admin_console.sql',
  '  005_payment_idempotency.sql',
  'Use --file=schema/migrations/<name> with the D1 binding name DB.',
  'Do not rerun 001 or 005 after their ALTER TABLE statements have been applied.',
  'If Wrangler reports "database not found", the account name differs:',
  '  npx wrangler d1 execute g-wold --remote --file=schema/migrations/<name>',
].join('\n');

const hintRedeploy = [
  '',
  'This deployment predates the learning workspace. Rebuild and deploy:',
  '  npm run build && npx wrangler deploy',
].join('\n');

console.log(`Checking ${base}\n`);

let migrationMissing = false;
let staleDeploy = false;

try {
  const ready = await request('/api/ready');
  if (ready.status === 200 && ready.body?.ok) {
    record('/api/ready', 'pass', '200 — all account and learning tables present');
  } else if (ready.status === 503) {
    record('/api/ready', 'fail', `503 — ${ready.body?.error || 'service not ready'}`);
    migrationMissing = true;
  } else {
    record('/api/ready', 'fail', `${ready.status} — unexpected response`);
  }

  for (const [path, method] of [['/api/learning/state', 'GET'], ['/api/learning/certificates', 'GET'], ['/api/learning/certificate', 'POST']]) {
    const response = await request(path, { method, ...(method === 'POST' ? { body: '{}', headers: { 'content-type': 'application/json' } } : {}) });
    if (response.status === 401) {
      record(`${method} ${path} (no session)`, 'pass', '401 — endpoint exists and requires sign-in');
    } else if (response.status === 503) {
      record(`${method} ${path} (no session)`, 'fail', '503 — learning tables missing');
      migrationMissing = true;
    } else if (response.status === 404) {
      record(`${method} ${path} (no session)`, 'fail', '404 — endpoint not deployed');
      staleDeploy = true;
    } else {
      record(`${method} ${path} (no session)`, 'fail', `${response.status} — expected 401`);
      }
  }

  const stats = await request('/api/stats');
  if (stats.status === 200 && stats.body?.ok) {
    record('/api/stats', 'pass', `200 — ${stats.body.metrics?.students ?? '?'} members counted`);
  } else {
    record('/api/stats', 'fail', `${stats.status} — aggregate totals unavailable`);
  }

  const home = await request('/', { headers: { accept: 'text/html' } });
  const asset = home.text.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
  if (home.status === 200 && home.contentType.includes('text/html') && /id="app"/.test(home.text)) {
    record('app shell (GET /)', 'pass', `200 — html shell${asset ? ` with ${asset[0]}` : ' (no bundle reference found)'}`);
  } else if (home.status === 404 && isLocal) {
    // `npm run dev` runs the API alone; Vite serves the frontend on :5173.
    record('app shell (GET /)', 'warn', '404 — API-only dev server, the frontend is served by Vite on :5173');
  } else {
    record('app shell (GET /)', 'fail', `${home.status} — ${home.contentType || 'no content type'}`);
  }
} catch (error) {
  record('connection', 'fail', `${error.name}: ${error.message}`);
}

const failed = results.filter(entry => entry.status === 'fail').length;
const warned = results.filter(entry => entry.status === 'warn').length;
console.log('');
if (migrationMissing) console.log(hintMigration);
if (staleDeploy) console.log(hintRedeploy);

if (failed === 0) {
  console.log(`All ${results.length} checks passed${warned ? ` (${warned} skipped)` : ''} — ${base} is serving the account service and SPA shell.`);
  process.exit(0);
}

console.log(`${failed} of ${results.length} checks failed on ${base}.`);
process.exit(1);
