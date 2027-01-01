#!/usr/bin/env node
// Unit tests for the BridgeClient connection handling around the master
// switch. Uses a real WebSocket server on localhost as the bridge.
'use strict';

const WebSocket = require('ws');
const { BridgeClient } = require('../src/bridge-client');

let pass = 0, fail = 0;
function ok(label)      { console.log(`  ✓ ${label}`); pass++; }
function nope(label, d) { console.log(`  ✗ ${label}${d ? ': ' + d : ''}`); fail++; }
function eq(a, b, label) { (a === b ? ok(label) : nope(label, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)); }

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

const fakeLog = { child() { return this; }, info() {}, warn() {}, debug() {}, error() {} };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(cond, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  while (!cond() && Date.now() < end) await sleep(5);
  return cond();
}
const SETTLE_MS = 300;            // well above the 10 ms reconnect delay below

// `hellos` collects the userId of every connection the bridge has seen.
async function setup(fn) {
  const server = new WebSocket.Server({ port: 0, host: '127.0.0.1' });
  await new Promise((resolve) => server.once('listening', resolve));
  const hellos = [];
  server.on('connection', (ws) => ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type !== 'hello') return;
    hellos.push(msg.userId);
    ws.send(JSON.stringify({ type: 'welcome', version: 1 }));
  }));
  const client = new BridgeClient({
    config: {
      bridgeUrl: `http://127.0.0.1:${server.address().port}`,
      reconnectInitialMs: 10, reconnectMaxMs: 50,
    },
    identity: { userId: 'user-1' },
    state: { async update() {} },
    log: fakeLog,
  });
  let welcomes = 0;
  client.on('connected', () => { welcomes++; });
  const online = (n) => until(() => welcomes >= n);
  try {
    await fn({ client, server, hellos, online });
  } finally {
    await client.stop();
    for (const ws of server.clients) ws.terminate();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('master switch off: a forced reconnect does not connect', () => setup(async ({ client, server, hellos, online }) => {
  client.start();
  await online(1);
  client.setEnabled(false);
  await until(() => client.ws === null);

  client.identity = { userId: 'user-2' };      // "kill all pairings"
  client.forceReconnect('identity rotated');
  await sleep(SETTLE_MS);
  eq(hellos.length, 1, 'no new connection');
  eq(server.clients.size, 0, 'bridge has no open socket');

  client.setEnabled(true);
  eq(await online(2), true, 'connects once the switch is on again');
  eq(hellos[1], 'user-2', 'with the new identity');
}));

test('master switch off from the start: a forced reconnect does not connect', () => setup(async ({ client, hellos }) => {
  client.setEnabled(false);
  client.start();
  client.forceReconnect('identity rotated');
  await sleep(SETTLE_MS);
  eq(hellos.length, 0, 'no connection');
}));

test('master switch off and on again before the socket has closed', () => setup(async ({ client, server, online }) => {
  client.start();
  await online(1);
  client.setEnabled(false);
  client.setEnabled(true);
  eq(await online(2), true, 'reconnects');
  await sleep(SETTLE_MS);
  eq(server.clients.size, 1, 'exactly one open socket');
}));

test('master switch off, on and off again stays off', () => setup(async ({ client, server, hellos, online }) => {
  client.start();
  await online(1);
  client.setEnabled(false);
  client.setEnabled(true);
  client.setEnabled(false);
  await sleep(SETTLE_MS);
  eq(hellos.length, 1, 'no new connection');
  eq(server.clients.size, 0, 'bridge has no open socket');
}));

test('master switch on: a forced reconnect still works', () => setup(async ({ client, hellos, online }) => {
  client.start();
  await online(1);
  client.identity = { userId: 'user-2' };
  client.forceReconnect('identity rotated');
  eq(await online(2), true, 'reconnects');
  eq(hellos[1], 'user-2', 'with the new identity');
}));

(async () => {
  for (const { name, fn } of tests) {
    console.log(`# ${name}`);
    try { await fn(); } catch (e) { nope('threw', e.stack || e.message); }
    console.log('');
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail > 0 ? 1 : 0);
})();
