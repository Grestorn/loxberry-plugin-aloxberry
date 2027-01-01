#!/usr/bin/env node
// Unit tests for StructureCache.refresh / refreshUntilLoaded — no Perl, no
// Miniserver. A small Node script stands in for lox-getstructure.pl: it
// answers with one line of the plan per call and counts the calls.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { StructureCache } = require('../src/structure');

let pass = 0, fail = 0;
function check(cond, label) {
  console.log(`  ${cond ? '✓' : '✗'} ${label}`);
  if (cond) pass++; else fail++;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms = 15_000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(20);
  return cond();
}

const noopLog = { info() {}, warn() {}, error() {}, debug() {}, child() { return this; } };
const GOOD = JSON.stringify({ rooms: {}, cats: {}, controls: { a: { name: 'A', type: 'Switch' } } });
const OFFLINE = '!fail: cannot connect to ms:80 — Miniserver offline';

const HELPER = `
const fs = require('fs');
const dir = __dirname;
const n = fs.existsSync(dir + '/calls') ? Number(fs.readFileSync(dir + '/calls', 'utf8')) : 0;
fs.writeFileSync(dir + '/calls', String(n + 1));
const plan = JSON.parse(fs.readFileSync(dir + '/plan', 'utf8'));
const line = plan[Math.min(n, plan.length - 1)];
if (line[0] === '!') { process.stderr.write(line.slice(1)); process.exitCode = 1; }
else process.stdout.write(line);
`;

const dirs = [];
function setup(plan, { onDisk, backoff = [30] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alox-structure-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'helper.cjs'), HELPER);
  fs.writeFileSync(path.join(dir, 'plan'), JSON.stringify(plan));
  if (onDisk) fs.writeFileSync(path.join(dir, 'loxapp3.json'), onDisk);
  const cache = new StructureCache({
    dataDir: dir, log: noopLog,
    scriptPath: path.join(dir, 'helper.cjs'), executable: process.execPath,
    retryBackoffMs: backoff,
  });
  cache.refreshedCount = 0;
  cache.on('refreshed', () => { cache.refreshedCount += 1; });
  cache.calls = () => {
    try { return Number(fs.readFileSync(path.join(dir, 'calls'), 'utf8')); } catch { return 0; }
  };
  cache.disk = () => {
    try { return fs.readFileSync(path.join(dir, 'loxapp3.json'), 'utf8'); } catch { return null; }
  };
  return cache;
}

async function test(name, fn) {
  console.log(`# ${name}`);
  try { await fn(); } catch (e) { check(false, `threw: ${e.stack || e.message}`); }
}

(async () => {
  await test('Miniserver offline at first, nothing on disk', async () => {
    const c = setup([OFFLINE, OFFLINE, GOOD]);
    await c.refreshUntilLoaded();
    check(!c.hasStructure(), 'no structure after the first attempt');
    await waitFor(() => c.refreshedCount > 0);
    check(c.hasStructure() && !c.stale, 'structure loaded by a retry');
    await sleep(300);
    check(c.calls() === 3, 'no further attempts after the success');
    check(c.refreshedCount === 1, "'refreshed' emitted once");
  });

  await test('old structure on disk is replaced by a retry', async () => {
    const c = setup([OFFLINE, GOOD], { onDisk: GOOD.replace('"A"', '"old"') });
    await c.refreshUntilLoaded();
    check(c.getControl('a')?.name === 'old' && c.stale, 'disk copy in use meanwhile');
    await waitFor(() => !c.stale);
    check(c.getControl('a')?.name === 'A', 'new structure after the retry');
  });

  for (const code of ['401 Unauthorized', '403 Forbidden']) {
    for (const onDisk of [undefined, GOOD]) {
      await test(`HTTP ${code}, ${onDisk ? 'with' : 'without'} disk copy: no retry`, async () => {
        const c = setup([`!fail: HTTP ${code} for http://ms/data/LoxAPP3.json`, GOOD], { onDisk });
        await c.refreshUntilLoaded();
        check(c.retryTimer === null, 'no retry scheduled');
        await sleep(300);
        check(c.calls() === 1, 'login not repeated');
      });
    }
  }

  await test('manual refresh and stop() cancel the pending retry', async () => {
    const c = setup([OFFLINE, GOOD], { backoff: [60_000] });
    await c.refreshUntilLoaded();
    check(c.retryTimer !== null, 'retry pending');
    await c.refresh();
    check(c.retryTimer === null, 'cancelled by a successful refresh');

    const s = setup([OFFLINE], { backoff: [60_000] });
    await s.refreshUntilLoaded();
    s.stop();
    check(s.retryTimer === null, 'cancelled by stop()');
    const late = setup([OFFLINE], { backoff: [60_000] });
    const running = late.refreshUntilLoaded();
    late.stop();
    await running;
    check(late.retryTimer === null, 'no retry if stopped during the attempt');
  });

  await test('truncated answer keeps the copy on disk', async () => {
    const c = setup([GOOD.slice(0, 40)], { onDisk: GOOD });
    let threw = false;
    try { await c.refresh(); } catch { threw = true; }
    check(threw, 'refresh reports the error');
    check(c.disk() === GOOD, 'disk copy unchanged');
  });

  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
})();
