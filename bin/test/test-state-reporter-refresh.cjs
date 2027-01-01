#!/usr/bin/env node
// Unit tests for what StateReporter has to pick up while the daemon keeps
// running: the identity after "kill all pairings" and the state UUIDs of a
// structure freshly fetched from the Miniserver.
// No network. The rotation goes through the real LocalHttpServer handler;
// only the bridge transport is stubbed.
'use strict';

const crypto = require('node:crypto');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const identityModule            = require('../src/identity');
const { LocalHttpServer }       = require('../src/local-http');
const { StateReporter }         = require('../src/state-reporter');
const { MiniserverStateCache }  = require('../src/state-cache');

let pass = 0, fail = 0;
function ok(label)   { console.log(`  ✓ ${label}`); pass++; }
function nope(label, d) { console.log(`  ✗ ${label}${d ? ': ' + d : ''}`); fail++; }
function check(cond, label, d) { (cond ? ok : nope)(label, d); }
function eq(a, b, label) { check(a === b, label, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
async function test(name, fn) {
  console.log(`# ${name}`);
  try { await fn(); } catch (e) { nope('threw', e.stack || e.message); }
  console.log('');
}

const nullLog = {
  child() { return nullLog; },
  debug() {}, info() {}, warn() {}, error() {},
};

class FakeStructure extends EventEmitter {
  constructor(controls) { super(); this.controls = controls; }
  getControl(uuid) { return this.controls[uuid] || null; }
}

function harness(identityRef) {
  const sent = [];
  const stateCache = new MiniserverStateCache();
  const structure = new FakeStructure({ 'dev-switch': { type: 'Switch', states: { active: 'S-1' } } });
  const bridgeClient = {
    sendReport: (m) => { sent.push(m); return true; },
    requestClean: async () => ({ deleted: 1 }),
    forceReconnect() {},
  };
  const reporter = new StateReporter({
    structure,
    devicesConfig: {
      list: () => [{ uuid: 'dev-switch', enabled: true, capabilities: ['PowerController'] }],
      on() {}, off() {},
    },
    stateCache, bridgeClient, identityRef, log: nullLog,
  });
  reporter.start();
  const push = (uuid, value) => stateCache.ingest({ kind: 'value', events: [{ uuid, value }] });
  return { reporter, structure, bridgeClient, sent, push };
}

function signedBy(report, identity) {
  return report.signature === crypto.createHmac('sha256', identity.skillSecretBytes)
    .update(`${report.timestamp}\n${report.payload}`).digest('hex');
}

(async () => {

await test('reports use the new identity after "kill all pairings"', async () => {
  const identityDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aloxberry-identity-'));
  try {
    const before = identityModule.loadOrCreate({ identityDir });
    const identityRef = { identityDir, current: before };
    const h = harness(identityRef);
    h.push('S-1', 0);
    h.push('S-1', 1);
    eq(h.sent.length, 1, 'one report before the reset');
    eq(JSON.parse(h.sent[0].payload).bridgeUserId, before.userId, 'it carries the first userId');
    check(signedBy(h.sent[0], before), 'it is signed with the first secret');

    const localHttp = new LocalHttpServer({ bridgeClient: h.bridgeClient, identityRef, log: nullLog });
    await localHttp.postResetPairings({}, { writeHead() {}, end() {} });
    check(identityRef.current.userId !== before.userId, 'the identity was rotated');

    h.push('S-1', 0);
    eq(h.sent.length, 2, 'one more report after the reset');
    eq(JSON.parse(h.sent[1].payload).bridgeUserId, identityRef.current.userId, 'it carries the new userId');
    check(signedBy(h.sent[1], identityRef.current), 'it is signed with the new secret');

    await h.reporter.dispatchSnapshot();
    eq(JSON.parse(h.sent[2].payload).bridgeUserId, identityRef.current.userId, 'so does "resync state"');
    h.reporter.stop();
  } finally {
    fs.rmSync(identityDir, { recursive: true, force: true });
  }
});

await test('state UUIDs of a refreshed structure are watched', async () => {
  const h = harness({ current: { userId: 'test-user', skillSecretBytes: Buffer.alloc(32, 7) } });
  h.structure.controls['dev-switch'] = { type: 'Switch', states: { active: 'S-2' } };
  h.structure.emit('refreshed', { controls: 1 });
  h.push('S-2', 0);
  h.push('S-2', 1);
  eq(h.sent.length, 1, 'a change of the new UUID is reported');
  h.push('S-1', 0);
  h.push('S-1', 1);
  eq(h.sent.length, 1, 'the old UUID is no longer watched');
  h.reporter.stop();
  eq(h.structure.listenerCount('refreshed'), 0, 'stop() removes the listener');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

})();
