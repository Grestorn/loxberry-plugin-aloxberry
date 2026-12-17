#!/usr/bin/env node
// Tests control.sh's daemon.env parser: the file must be read as data, never
// executed. Runs the real load_env function, cut out of control.sh, in bash.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
function eq(a, b, l) {
  if (a === b) { console.log(`  ✓ ${l}`); pass++; }
  else { console.log(`  ✗ ${l}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); fail++; }
}

const control = fs.readFileSync(path.join(__dirname, '..', 'control.sh'), 'utf8').replace(/\r\n/g, '\n');
const fn = /^load_env\(\) \{\n[\s\S]*?^\}$/m.exec(control)[0];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alox-env-'));

function load(content) {
  fs.writeFileSync(path.join(dir, 'daemon.env'), content);
  const r = spawnSync('bash', ['-c',
    `set -u\nDAEMON_ENV=daemon.env; DATA_DIR=/d; CONFIG_DIR=/c; IDENTITY_DIR=/c/identity\n${fn}\nload_env\nenv`],
  { cwd: dir, encoding: 'utf8' });
  const env = {};
  for (const line of r.stdout.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) env[line.slice(0, i)] = line.slice(i + 1);
  }
  return { env, stderr: r.stderr };
}

try {
  let r = load('# comment\n\nBRIDGE_URL=https://x/$(touch${IFS}pwned)`touch pwned`\nLOCAL_HTTP_PORT=7800;touch pwned\n');
  eq(fs.existsSync(path.join(dir, 'pwned')), false, 'command substitution is not executed');
  eq(r.env.BRIDGE_URL.startsWith('https://x/$(touch'), true, 'value stays literal');

  r = load('BRIDGE_URL=https://b.example:8443/a?x=1\r\nexport MS_CONNECTION_MODE="poll"\r\n'
    + "MS_POLL_INTERVAL_MINUTES='15'\nLOCAL_HTTP_PORT=7801   # taken\nLOG_RAW_EVENTS=1");
  eq(r.env.BRIDGE_URL, 'https://b.example:8443/a?x=1', 'plain value, "=" kept, CR stripped');
  eq(r.env.MS_CONNECTION_MODE, 'poll', 'export + double quotes');
  eq(r.env.MS_POLL_INTERVAL_MINUTES, '15', 'single quotes');
  eq(r.env.LOCAL_HTTP_PORT, '7801', 'trailing comment dropped');
  eq(r.env.LOG_RAW_EVENTS, '1', 'last line without newline');
  eq(r.env.IDENTITY_DIR, '/c/identity', 'IDENTITY_DIR still exported');

  r = load('NODE_OPTIONS=--require=/tmp/x.js\nIDENTITY_DIR=/elsewhere\n');
  eq(r.env.NODE_OPTIONS === '--require=/tmp/x.js', false, 'unknown setting not exported');
  eq(r.env.IDENTITY_DIR, '/c/identity', 'identity path cannot be redirected');
  eq(/ignoring unknown setting NODE_OPTIONS/.test(r.stderr), true, 'unknown setting is reported');

  // Every knob the daemon reads must be accepted by the parser.
  const own = new Set(['DATA_DIR', 'CONFIG_DIR', 'IDENTITY_DIR']);
  const src = path.join(__dirname, '..', 'src');
  const missing = new Set();
  for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/process\.env\.([A-Z_]+[A-Z])/g)) {
      if (!own.has(m[1]) && !new RegExp(`\\b${m[1]}\\b`).test(fn)) missing.add(m[1]);
    }
  }
  eq([...missing].join(','), '', 'parser knows every process.env setting in bin/src');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
