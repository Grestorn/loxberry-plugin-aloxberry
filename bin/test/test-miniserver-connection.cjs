#!/usr/bin/env node
// Unit tests for MiniserverConnection (address + public key lookup before a
// reconnect) and how MiniserverSession uses it. No network, no Perl.
'use strict';

const crypto = require('node:crypto');
const { MiniserverConfig } = require('../src/miniserver-config');
const { MiniserverConnection } = require('../src/miniserver-connection');
const { MiniserverSession } = require('../src/miniserver-session');

let pass = 0, fail = 0;
function ok(label)      { console.log(`  ✓ ${label}`); pass++; }
function nope(label, d) { console.log(`  ✗ ${label}${d ? ': ' + d : ''}`); fail++; }
function eq(a, b, label) { (a === b ? ok(label) : nope(label, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)); }

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

const fakeLog = { child() { return this; }, info() {}, warn() {}, debug() {}, error() {} };
const newKey = () => crypto.generateKeyPairSync('rsa', { modulusLength: 1024 })
  .publicKey.export({ type: 'spki', format: 'pem' });
const pemOf = (publicKey) => publicKey.export({ type: 'spki', format: 'pem' });

// `ms.host` and `ms.key` are what LoxBerry and the Miniserver answer right now.
async function setup() {
  const ms = { host: '10.0.0.1', key: newKey(), configError: null, keyError: null, keyFetches: 0 };
  const connection = await MiniserverConnection.open({
    log: fakeLog,
    loadConfig: async () => {
      if (ms.configError) throw ms.configError;
      return [new MiniserverConfig({ msNo: 1, host: ms.host, portHttp: 80, portHttps: 443, scheme: 'http' })];
    },
    fetchKey: async () => {
      ms.keyFetches++;
      if (ms.keyError) throw ms.keyError;
      return ms.key;
    },
  });
  await connection.next();        // the first connection uses what open() read
  return { ms, connection };
}

test('same address: the public key is not fetched again', async () => {
  const { ms, connection } = await setup();
  await connection.next();
  const { msConfig } = await connection.next();
  eq(msConfig.host, '10.0.0.1', 'address unchanged');
  eq(ms.keyFetches, 1, 'one key request in total');
});

test('new address: the next attempt uses it, with the key from there', async () => {
  const { ms, connection } = await setup();
  ms.host = '10.0.0.2';
  ms.key = newKey();
  const { msConfig, publicKey } = await connection.next();
  eq(msConfig.host, '10.0.0.2', 'new address');
  eq(pemOf(publicKey), ms.key, 'new key');
  await connection.next();
  eq(ms.keyFetches, 2, 'key fetched once for the new address');
});

test('new address not reachable yet: tried again on the next attempt', async () => {
  const { ms, connection } = await setup();
  ms.host = '10.0.0.2';
  ms.keyError = new Error('ECONNREFUSED');
  let reason = null;
  try { await connection.next(); } catch (err) { reason = err.message; }
  eq(reason, 'ECONNREFUSED', 'the attempt fails with the real reason');
  ms.keyError = null;
  eq((await connection.next()).msConfig.host, '10.0.0.2', 'the next attempt gets the new address');
});

test('failed CloudDNS lookup (0.0.0.0) or unreadable config: the last address stays', async () => {
  const { ms, connection } = await setup();
  ms.host = '0.0.0.0';
  eq((await connection.next()).msConfig.host, '10.0.0.1', '0.0.0.0 is not used');
  ms.host = '';
  eq((await connection.next()).msConfig.host, '10.0.0.1', 'an empty address is not used');
  ms.configError = new Error('lox-getconfig.pl timed out');
  eq((await connection.next()).msConfig.host, '10.0.0.1', 'a failing helper changes nothing');
  eq(ms.keyFetches, 1, 'no key request');
});

test('after a failed key exchange the key is fetched again, once', async () => {
  const { ms, connection } = await setup();
  ms.key = newKey();
  connection.keyRejected();
  eq(pemOf((await connection.next()).publicKey), ms.key, 'new key at the same address');
  await connection.next();
  eq(ms.keyFetches, 2, 'one extra key request');
});

// ----- MiniserverSession -----------------------------------------------------

function makeSession(connection, wsStart) {
  const used = [];
  const session = new MiniserverSession({
    connection,
    daemonUuid: 'uuid-1',
    tokenStore: { async load() { return null; }, async save() {}, async clear() {} },
    getCredentials: async () => ({ username: 'alexa', password: 'pw' }),
    log: fakeLog,
    autoReconnect: false,
    wsClientFactory: () => {
      used.push({ host: session.msConfig.host, pem: pemOf(session.publicKey) });
      return { start: wsStart, async stop() {} };
    },
  });
  return { session, used };
}

test('session: every attempt asks for the address; only a failed key exchange renews the key', async () => {
  const { ms, connection } = await setup();
  let error = new Error('connect ETIMEDOUT');
  const { session, used } = makeSession(connection, async () => { throw error; });

  await session.start();
  ms.host = '10.0.0.2';
  await session.start();
  eq(used.map((u) => u.host).join(' '), '10.0.0.1 10.0.0.2', 'second attempt goes to the new address');
  await session.start();
  eq(ms.keyFetches, 2, 'a plain connect error does not cause a key request');

  error = Object.assign(new Error('keyexchange failed: Code=401'), { keyExchangeFailed: true });
  await session.start();
  ms.key = newKey();
  await session.start();
  eq(used[4].pem, ms.key, 'the attempt after a failed key exchange has the new key');
  await session.stop();
});

test('session: a failed lookup ends the attempt like any other connect error', async () => {
  const { ms, connection } = await setup();
  const { session, used } = makeSession(connection, async () => {});
  const reasons = [];
  session.on('disconnected', (info) => reasons.push(info.reason));
  ms.host = '10.0.0.2';
  ms.keyError = new Error('HTTP 503 for http://10.0.0.2:80/jdev/sys/getPublicKey: ');
  await session.start();
  eq(reasons.length, 1, "one 'disconnected' event");
  eq(used.length, 0, 'no socket opened');
  eq(session.currentBackoffMs, 30_000, 'a 503 from the key request raises the reconnect floor too');
  await session.stop();
});

test('session: stop() during the lookup opens no socket', async () => {
  const { connection } = await setup();
  const { session, used } = makeSession(connection, async () => {});
  const started = session.start();
  await session.stop();
  await started;
  eq(used.length, 0, 'no socket opened');
});

(async () => {
  for (const { name, fn } of tests) {
    console.log(`# ${name}`);
    try { await fn(); } catch (e) { nope('threw', e.stack || e.message); }
    console.log('');
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail > 0 ? 1 : 0);
})();
