#!/usr/bin/env node
// Unit tests for the Loxone Sauna control: catalogue, settings, directives,
// ReportState and ChangeReports. Everything that could start the heater by
// accident is pinned down here.
'use strict';

const { DirectiveRouter }      = require('../src/directive-router');
const { StateReporter }        = require('../src/state-reporter');
const { MiniserverStateCache } = require('../src/state-cache');
const { StructureCache }       = require('../src/structure');
const { DevicesConfig }        = require('../src/devices-config');

let pass = 0, fail = 0;
function check(cond, label, d) {
  console.log(`  ${cond ? '✓' : '✗'} ${label}${!cond && d ? ': ' + d : ''}`);
  if (cond) pass++; else fail++;
}
function eq(a, b, label) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  check(x === y, label, `expected ${y}, got ${x}`);
}
async function test(name, fn) {
  console.log(`# ${name}`);
  try { await fn(); } catch (e) { check(false, 'threw', e.stack); }
}
const log = { debug() {}, info() {}, warn() {}, error() {}, child() { return this; } };

const STATES = ['active', 'drying', 'fan', 'tempActual', 'tempTarget', 'doorClosed',
  'mode', 'humidityActual', 'humidityTarget'];
// ThermostatController on purpose: rows saved by an early build still list it.
const ALL_CAPS = ['PowerController', 'ThermostatController', 'TemperatureSensor',
  'ContactSensor', 'ModeController', 'RangeController', 'HumiditySensor'];

function env({ door = true, vapor = false, state = {}, opts = {} } = {}) {
  const control = {
    uuid: 'sauna-uuid', type: 'Sauna',
    details: { hasDoorSensor: door, hasVaporizer: vapor },
    states: Object.fromEntries(STATES.map((s) => [s, `s-${s}`])),
  };
  const values = new Map();
  const set = (o) => Object.entries(o).forEach(([k, v]) => values.set(`s-${k}`, { value: v }));
  set({ active: 0, drying: 0, doorClosed: 1, tempTarget: 85, tempActual: 21, ...state });
  const sent = [];
  const router = new DirectiveRouter({
    endpoints: [{
      endpointId: 'sauna', uuid: 'sauna-uuid', msNo: 1, friendlyName: 'Sauna',
      displayCategories: ['OTHER'], capabilities: ALL_CAPS,
      saunaAllowTurnOn: true, saunaConfirmTurnOn: false, saunaMinTemp: 40, saunaMaxTemp: 100,
      ...opts,
    }],
    loxoneCommand: { async sendByUuid(r) { sent.push(r.command); return { ok: true, category: 'success' }; } },
    structureCache: { getControl: (u) => (u === 'sauna-uuid' ? control : null) },
    stateCache: { getValue: (u) => values.get(u), getText: () => undefined },
    log,
  });
  const send = (ns, name, payload = {}, instance) => router.handle({
    header: { namespace: ns, name, payloadVersion: '3', messageId: 'm', correlationToken: 'c', instance },
    endpoint: { endpointId: 'sauna' }, payload,
  });
  const caps = async () => {
    const r = await router.handle({ header: { namespace: 'Alexa.Discovery', name: 'Discover' }, payload: {} });
    return Object.fromEntries(r.event.payload.endpoints[0].capabilities.map((c) => [c.instance || c.interface, c]));
  };
  const props = async () => {
    const r = await send('Alexa', 'ReportState');
    return Object.fromEntries(r.context.properties.map((p) => [p.name === 'rangeValue' ? p.instance : p.name, p.value]));
  };
  return { sent, set, values, send, caps, props,
    on:  () => send('Alexa.PowerController', 'TurnOn'),
    off: () => send('Alexa.PowerController', 'TurnOff'),
    temp: (v) => send('Alexa.RangeController', 'SetRangeValue', { rangeValue: v }, 'Aloxberry.Sauna.Temperature'),
    adjust: (v, dflt = false) => send('Alexa.RangeController', 'AdjustRangeValue',
      { rangeValueDelta: v, rangeValueDeltaDefault: dflt }, 'Aloxberry.Sauna.Temperature'),
    mode: (m) => send('Alexa.ModeController', 'SetMode', { mode: m }, 'Aloxberry.Sauna.Mode'),
    humidity: (v) => send('Alexa.RangeController', 'SetRangeValue', { rangeValue: v }, 'Aloxberry.Sauna.Humidity'),
  };
}
const err = (r) => (r.event.header.name === 'ErrorResponse' ? r.event.payload.type : null);

(async () => {

await test('switching on', async () => {
  let e = env();
  eq(err(await e.on()), null, 'closed door: accepted');
  eq(e.sent, ['on'], 'sends on');

  e = env({ opts: { saunaAllowTurnOn: false } });
  eq(err(await e.on()), 'CLOUD_CONTROL_DISABLED', 'refused unless enabled');
  eq(e.sent, [], 'nothing sent');

  e = env({ state: { doorClosed: 0 } });
  const r = await e.on();
  eq(err(r), 'OBSTACLE_DETECTED', 'open door: refused');
  eq(r.event.header.namespace, 'Alexa.Safety', 'as a safety error');
  eq(e.sent, [], 'nothing sent');

  e = env(); e.values.delete('s-doorClosed');
  eq(err(await e.on()), 'ENDPOINT_UNREACHABLE', 'unknown door state: refused');

  e = env({ door: false, state: { doorClosed: 0 } });
  eq(err(await e.on()), null, 'no door contact: doorClosed is ignored');
  eq(e.sent, ['on'], 'sends on');
});

await test('thermostat directives from a stale Alexa device never reach Loxone', async () => {
  const e = env();
  eq(err(await e.send('Alexa.ThermostatController', 'SetThermostatMode', { thermostatMode: { value: 'HEAT' } })),
    'INVALID_DIRECTIVE', 'mode rejected');
  eq(err(await e.send('Alexa.ThermostatController', 'SetTargetTemperature', { targetSetpoint: { value: 70, scale: 'CELSIUS' } })),
    'INVALID_DIRECTIVE', 'setpoint rejected');
  eq(e.sent, [], 'nothing sent');
});

await test('switching off always goes through drying, and never starts the heater', async () => {
  let e = env({ state: { active: 1, doorClosed: 0 }, opts: { saunaAllowTurnOn: false } });
  await e.off();
  eq(e.sent, ['pulse'], 'in use: pulse, regardless of door and opt-in');
  await e.off();
  eq(e.sent, ['pulse'], 'repeat before the state arrives: not pulsed again');

  e = env({ state: { active: 1, drying: 1 } });
  eq(err(await e.off()), null, 'already drying: success');
  eq(e.sent, [], 'and left alone');

  e = env();
  await e.off();
  eq(e.sent, ['off'], 'off: idempotent off, not pulse');

  e = env(); e.values.delete('s-active');
  await e.off();
  eq(e.sent, ['off'], 'unknown state: off, not pulse');

  e = env({ state: { active: 1, drying: 1 } });
  await e.on(); await e.off();
  eq(e.sent, ['on', 'off'], 'on then off with a lagging cache still stops it');
});

await test('temperature', async () => {
  const e = env();
  const r = await e.temp(90);
  eq(e.sent, ['temp/90'], 'sets the target without switching on');
  eq(r.context.properties[0].value, 90, 'echoes the target');
  const bad = await e.temp(22);
  eq(err(bad), 'TEMPERATURE_VALUE_OUT_OF_RANGE', '22 degrees rejected');
  eq(bad.event.payload.validRange.minimumValue, { value: 40, scale: 'CELSIUS' }, 'with the valid range');
  await e.adjust(5); await e.adjust(-5); await e.adjust(50); await e.adjust(1, true);
  eq(e.sent.slice(1), ['temp/90', 'temp/80', 'temp/100', 'temp/90'], 'relative steps, clamped; "warmer" is 5');
  eq(err(await e.temp(null)), 'INVALID_DIRECTIVE', 'missing value rejected');
});

await test('discovery', async () => {
  let c = await env().caps();
  check(!c['Alexa.ThermostatController'], 'never a thermostat, even if the row says so');
  eq(c['Aloxberry.Sauna.Temperature'].configuration, {
    supportedRange: { minimumValue: 40, maximumValue: 100, precision: 1 },
    unitOfMeasure: 'Alexa.Unit.Temperature.Celsius' }, 'temperature range');
  check(!!c['Alexa.ContactSensor'], 'door contact advertised');
  eq(c['Alexa.ContactSensor'].semantics.stateMappings.map((m) => [m.states[0], m.value]),
    [['Alexa.States.Closed', 'NOT_DETECTED'], ['Alexa.States.Open', 'DETECTED']], 'door wording matches the reported values');
  check(!c['Aloxberry.Sauna.Mode'] && !c['Aloxberry.Sauna.Humidity'] && !c['Alexa.HumiditySensor'],
    'no evaporator: no program/humidity');
  check(!c['Alexa.PowerController'].verificationsRequired, 'no confirmation by default');
  c = await env({ door: false }).caps();
  check(!c['Alexa.ContactSensor'], 'no contact: no contact sensor');
  c = await env({ opts: { saunaConfirmTurnOn: true } }).caps();
  eq(c['Alexa.PowerController'].verificationsRequired,
    [{ directive: 'TurnOn', methods: [{ '@type': 'Confirmation' }] }], 'confirmation on TurnOn');
  c = await env({ vapor: true }).caps();
  eq(c['Aloxberry.Sauna.Mode'].configuration.supportedModes.map((m) => m.value),
    ['1', '2', '3', '4', '5', '6'], 'six programs, no Off');
  check(!!c['Aloxberry.Sauna.Humidity'], 'humidity range');
  check(!!c['Alexa.HumiditySensor'], 'humidity sensor');
  const names = c['Aloxberry.Sauna.Mode'].configuration.supportedModes.flatMap(
    (m) => m.modeResources.friendlyNames.map((f) => `${f.value.locale}|${f.value.text}`));
  eq(new Set(names).size, names.length, 'program names unique per language');
});

await test('evaporator programs and humidity', async () => {
  let e = env({ vapor: true });
  eq(err(await e.mode('4')), null, 'program accepted');
  await e.humidity(45);
  eq(e.sent, ['mode/4', 'humidity/45'], 'commands');
  eq(err(await e.mode('0')), 'INVALID_VALUE', 'mode 0 rejected');
  eq(err(await e.mode('toString')), 'INVALID_VALUE', 'prototype key rejected');
  eq(err(await e.send('Alexa.ModeController', 'AdjustMode', { modeDelta: 1 }, 'Aloxberry.Sauna.Mode')),
    'INVALID_DIRECTIVE', 'no stepping');

  e = env({ vapor: true, state: { doorClosed: 0 } });
  eq(err(await e.mode('4')), 'OBSTACLE_DETECTED', 'program may start it: door checked');
  e = env({ vapor: true, opts: { saunaConfirmTurnOn: true } });
  eq(err(await e.mode('4')), 'NOT_IN_OPERATION', 'cannot bypass the confirmation');
  e.set({ active: 1 });
  eq(err(await e.mode('4')), null, 'allowed while in use');

  e = env({ vapor: true, state: { mode: 5 } });
  eq(err(await e.temp(90)), 'NOT_SUPPORTED_IN_CURRENT_MODE', 'automatic program: fixed temperature');
  eq(err(await e.humidity(30)), 'NOT_SUPPORTED_IN_CURRENT_MODE', 'and fixed humidity');
  eq(e.sent, [], 'nothing sent');
  e = env({ state: { mode: 5 } });
  eq(err(await e.temp(90)), null, 'mode is ignored without evaporator');
});

await test('ReportState', async () => {
  let p = await env({ state: { active: 1 } }).props();
  eq([p.powerState, p.temperature.value, p['Aloxberry.Sauna.Temperature'], p.targetSetpoint, p.detectionState],
    ['ON', 21, 85, undefined, 'NOT_DETECTED'], 'in use; door closed');
  eq([p.mode, p['Aloxberry.Sauna.Humidity'], p.relativeHumidity], [undefined, undefined, undefined], 'no evaporator values');
  p = await env({ state: { active: 1, drying: 1, doorClosed: 0 } }).props();
  eq([p.powerState, p.detectionState], ['OFF', 'DETECTED'], 'drying counts as off; door open');
  check(!('detectionState' in await env({ door: false }).props()), 'no contact: no door state');
  p = await env({ vapor: true, state: { mode: 2, humidityTarget: 45, humidityActual: 38.6 } }).props();
  eq([p.mode, p['Aloxberry.Sauna.Humidity'], p.relativeHumidity], ['2', 45, 39], 'evaporator values');
});

await test('ChangeReports', async () => {
  const sent = [];
  const stateCache = new MiniserverStateCache();
  const control = { type: 'Sauna', details: { hasDoorSensor: true, hasVaporizer: true },
    states: Object.fromEntries(STATES.map((s) => [s, `s-${s}`])) };
  const reporter = new StateReporter({
    structure: { getControl: (u) => (u === 'sauna-uuid' ? control : null), on() {}, off() {} },
    devicesConfig: { list: () => [{ uuid: 'sauna-uuid', enabled: true, displayCategory: 'OTHER', capabilities: ALL_CAPS }], on() {}, off() {} },
    stateCache,
    bridgeClient: { sendReport: (m) => { sent.push(JSON.parse(m.payload).changeReport.event.payload.change.properties[0]); return true; } },
    identityRef: { current: { userId: 'u', skillSecretBytes: Buffer.alloc(32, 7) } },
    log,
  });
  reporter.start();
  const push = (s, value) => stateCache.ingest({ kind: 'value', events: [{ uuid: `s-${s}`, value }] });
  for (const s of STATES) push(s, 0);
  push('tempTarget', 90);
  push('active', 1); push('drying', 1); push('doorClosed', 1); push('mode', 4); push('humidityTarget', 50);
  eq(sent.map((p) => [p.name, p.value]), [
    ['rangeValue', 90],
    ['powerState', 'ON'], ['powerState', 'OFF'], ['detectionState', 'NOT_DETECTED'],
    ['mode', '4'], ['rangeValue', 50],
  ], 'one correct report per change');
  reporter.stop();
});

await test('catalogue and settings', async () => {
  const cache = new StructureCache({ dataDir: '.', log });
  const optional = (details) => cache._parse({ rooms: {}, cats: {}, controls: {
    'sauna-uuid': { name: 'Sauna', type: 'Sauna', details, states: { doorClosed: 'x' } },
  } }).controls[0].defaults.optionalCapabilities;
  eq(optional(undefined), [], 'no details: nothing optional');
  eq(optional({ hasDoorSensor: true }), ['ContactSensor'], 'door contact offered');
  eq(optional({ hasVaporizer: true }), ['ModeController', 'HumiditySensor'], 'evaporator offered');

  const sanitize = (d) => {
    const c = new DevicesConfig({ configDir: '.', dataDir: '.', log });
    c.devices = c._sanitize
      ? c._sanitize({ devices: [{ uuid: 'sauna-uuid', friendlyName: 'Sauna', capabilities: [], ...d }] })
      : [{ uuid: 'sauna-uuid', enabled: true, friendlyName: 'Sauna', capabilities: [], ...d }];
    const e = c.toEndpoints()[0];
    return [e.saunaAllowTurnOn, e.saunaMinTemp, e.saunaMaxTemp];
  };
  eq(sanitize({}), [false, 40, 100], 'safe defaults');
  eq(sanitize({ saunaAllowTurnOn: true, saunaMinTemp: 50, saunaMaxTemp: 300 }), [true, 50, 110], 'limits clamped');
  eq(sanitize({ saunaMinTemp: 90, saunaMaxTemp: 60 }), [false, 40, 100], 'inverted pair falls back');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
})();
