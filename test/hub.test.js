// -----------------------------------------------------------------------------
// The hub against the fake router and the SDK's fake Gladys: states,
// republication on device creation, triggers (SMS, mobile data), the SMS
// sending and its guards, the waits after a refusal, the connection status.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SMS_LENGTH, TRIGGERS } from '../src/hub.js';
import {
  FakeZte,
  PASSWORD,
  baseConfig,
  createAll,
  createWorld,
  ids,
  later,
} from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);

test('the states of the router, published once added, then only the changes', async (t) => {
  const w = await world(t);
  const id = ids(w.gladys);
  assert.equal(w.fake.lastState(id.feature('lte_rsrp')), undefined, 'nothing before the add');
  await createAll(w);
  assert.equal(w.fake.lastState(id.feature('lte_rsrp')), -95);
  assert.equal(w.fake.lastState(id.feature('nr_sinr')), 15);
  assert.equal(w.fake.lastState(id.feature('network_type')), '5G NSA');
  assert.equal(w.fake.lastState(id.feature('operator')), 'Orange F');
  assert.equal(w.fake.lastState(id.feature('connected')), 1);
  assert.equal(w.fake.lastState(id.feature('monthly_data')), 55.8);
  assert.equal(w.fake.lastState(id.feature('unread_sms')), 1);
  const count = w.fake.states.length;
  await later(w, 1);
  assert.equal(w.fake.states.length, count, 'nothing changed, nothing published');
  w.router.set('lte_rsrp', '-101');
  await later(w, 1);
  assert.equal(w.fake.states.length, count + 1);
  assert.equal(w.fake.lastState(id.feature('lte_rsrp')), -101);
  // The heartbeat publishes everything again after 6 hours.
  await later(w, 6 * 60);
  assert.ok(w.fake.states.length > count + 5);
});

test('no service: the network type says so, in the language of the names', async (t) => {
  const w = await world(t, { config: baseConfig({ language: 'fr' }) });
  await createAll(w);
  w.router.set('network_type', 'NO_SERVICE');
  await later(w, 1);
  assert.equal(w.fake.lastState(ids(w.gladys).feature('network_type')), 'Pas de service');
});

test('a 5G feature appears once the router gives its value', async (t) => {
  const w = await world(t, { deviceOptions: { fixture: 'mf289f-lte' } });
  const keys = () =>
    w.fake.discoveredDevices[0].features.map((f) => f.external_id.split(':').pop());
  assert.ok(!keys().includes('nr_rsrp'));
  w.router.set('Z5g_rsrp', '-90');
  await later(w, 1);
  assert.ok(keys().includes('nr_rsrp'));
  w.router.set('Z5g_rsrp', '');
  await later(w, 1);
  assert.ok(keys().includes('nr_rsrp'), 'a feature never disappears again');
});

test('the device id is the IMEI, else the address', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.discoveredDevices[0].external_id, ids(w.gladys).device);
  assert.equal(w.fake.discoveredDevices[0].name, 'ZTE MC801A');
  assert.equal(w.fake.discoveredDevices[0].should_poll, false);
  const legacy = await world(t, { deviceOptions: { fixture: 'mf823-legacy' } });
  assert.equal(
    legacy.fake.discoveredDevices[0].external_id,
    legacy.gladys.externalIds('router', 'host-192-0-2-1').device,
  );
});

test('SMS received: one event per new message, never for the old ones', async (t) => {
  const w = await world(t);
  assert.deepEqual(events(w, TRIGGERS.SMS), [], 'the messages present at start are no news');
  w.router.receive('+33600000009', 'Alarme : porte du garage');
  await later(w, 1);
  w.router.receive('+33600000008', 'Deuxième');
  w.router.receive('+33600000007', 'Troisième');
  await later(w, 1);
  assert.deepEqual(
    events(w, TRIGGERS.SMS).map((event) => event.data),
    [
      { sender: '+33600000009', text: 'Alarme : porte du garage', date: '2026-12-01 10:30:00' },
      { sender: '+33600000008', text: 'Deuxième', date: '2026-12-01 10:30:00' },
      { sender: '+33600000007', text: 'Troisième', date: '2026-12-01 10:30:00' },
    ],
  );
  // The list is read only when the unread count grows.
  const listings = () => w.router.calls.filter((c) => c.cmd === 'sms_data_total').length;
  const before = listings();
  await later(w, 1);
  assert.equal(listings(), before);
});

test('an SMS whose body is encrypted still fires, with an empty text', async (t) => {
  const w = await world(t);
  const id = w.router.receive('+33600000009', 'x');
  w.router.messages.find((m) => m.id === String(id)).content = 'U2FsdGVkX1+abc=';
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS)[0].data.text, '');
});

test('mobile data lost and restored, with the length of the outage', async (t) => {
  const w = await world(t);
  w.router.set('ppp_status', 'ppp_disconnected');
  await later(w, 1);
  w.router.set('ppp_status', 'ppp_connected');
  await later(w, 7);
  assert.deepEqual(events(w, TRIGGERS.LOST)[0].data, { network_type: '5G NSA' });
  assert.deepEqual(events(w, TRIGGERS.RESTORED)[0].data, {
    network_type: '5G NSA',
    down_minutes: 7,
  });
  assert.equal(events(w, TRIGGERS.LOST).length, 1);
});

test('send_sms: refused while not allowed, sent when allowed', async (t) => {
  const off = await world(t);
  const refused = await off.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(refused.success, false);
  assert.match(refused.error.fr, /Autoriser l'envoi de SMS/);
  assert.equal(off.router.sent.length, 0);

  const on = await world(t, { config: baseConfig({ allow_sms: true }) });
  const ack = await on.fake.sceneAction('send_sms', {
    number: '+33 6 00 00 00 01',
    message: 'Fuite détectée',
  });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(ack.data.outputs, { status: 'sent' });
  assert.equal(on.router.sent[0].number, '+33600000001');
  assert.equal(on.router.sent[0].text, 'Fuite détectée');
  assert.equal(on.router.session, null, 'logged out after the sending');
});

test('send_sms: a bad number, an empty or too long message, a refusal of the router', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const cases = [
    [{ number: 'abc', message: 'x' }, /Numéro invalide/],
    [{ number: '+33600000001', message: '  ' }, /vide/],
    [{ number: '+33600000001', message: 'x'.repeat(MAX_SMS_LENGTH + 1) }, /trop long/],
  ];
  for (const [fields, expected] of cases) {
    const ack = await w.fake.sceneAction('send_sms', fields);
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, expected);
  }
  w.router.sendResult = 'failure';
  const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'Le routeur a refusé la commande.');
  assert.equal(w.router.sent.length, 0);
});

test('a wrong password: status in four languages, one try per hour', async (t) => {
  const w = await world(t, { config: baseConfig({ password: 'wrong-password' }) });
  const status = w.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.deepEqual(Object.keys(status.message).sort(), ['de', 'en', 'es', 'fr']);
  assert.equal(status.message.fr, 'Mot de passe refusé par le routeur.');
  for (let i = 0; i < 5; i += 1) {
    await later(w, 10);
  }
  assert.equal(w.router.logins.failed, 1, 'no new try within the hour');
  await later(w, 15);
  assert.equal(w.router.logins.failed, 2);
  // Saving the configuration tries at once.
  await w.fake.configUpdated(baseConfig({ password: PASSWORD }));
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('someone in the web interface: paused, then back', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.router.webSessionOpen = true;
  await later(w, 1);
  assert.match(w.fake.connectionStatus.message.en, /logged in to the web interface/);
  const transports = w.fake.transports.at(-1);
  assert.equal(transports.transport, 'unreachable');
  w.router.webSessionOpen = false;
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, false, 'waits 2 minutes');
  await later(w, 2);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('missing address or password: a clear status, no request', async (t) => {
  const w = await world(t, { config: { host: '', password: '' } });
  assert.match(w.fake.connectionStatus.message.en, /address of your ZTE router/);
  const bad = await world(t, { config: { host: 'ftp://x', password: 'x' } });
  assert.match(bad.fake.connectionStatus.message.en, /Address not understood/);
  const noPw = await world(t, { config: { host: '192.0.2.1', password: '' } });
  assert.match(noPw.fake.connectionStatus.message.en, /password/);
  assert.equal(w.router.calls.length + bad.router.calls.length + noPw.router.calls.length, 0);
});

test('test_connection: a report in four languages, red when it fails', async (t) => {
  const w = await world(t);
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.fr, /Connecté à ZTE MC801A/);
  assert.match(ack.data.message.en, /Network: 5G NSA, Orange F/);
  w.router.goOffline();
  const failed = await w.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.equal(failed.error.fr, 'Le routeur ne répond pas à cette adresse.');
});

test('onDeviceCreated publishes the states again and refreshes the widget', async (t) => {
  const w = await world(t);
  await createAll(w);
  const refreshes = w.fake.widgetRefreshes?.length ?? 0;
  const count = w.fake.states.length;
  await w.fake.deviceCreated(w.fake.discoveredDevices[0]);
  assert.ok(w.fake.states.length >= count + 10);
  if (w.fake.widgetRefreshes) {
    assert.ok(w.fake.widgetRefreshes.length > refreshes);
  }
});

test('another router at the same address, after an outage, is a new device', async (t) => {
  const w = await world(t);
  w.router.goOffline();
  await later(w, 1);
  w.network.routers['192.0.2.1'] = new FakeZte({ fixture: 'mf289f-lte', password: PASSWORD });
  await later(w, 1);
  assert.equal(w.hub.router.model, 'MF289F');
  assert.equal(
    w.fake.discoveredDevices[0].external_id,
    w.gladys.externalIds('router', '868000000000002').device,
  );
});

test('a failed IMEI request after an outage keeps the identity', async (t) => {
  const w = await world(t);
  const id = ids(w.gladys).device;
  w.router.goOffline();
  await later(w, 1);
  w.router.goOnline();
  const get = w.router.get.bind(w.router);
  w.router.get = (cmd, ...rest) => {
    if (cmd === 'imei') {
      throw Object.assign(new Error('reset'), { code: 'ECONNRESET' });
    }
    return get(cmd, ...rest);
  };
  await later(w, 1);
  assert.equal(w.hub.snapshot.reachable, true);
  assert.equal(w.hub.router.id, '868000000000001');
  assert.deepEqual(
    w.fake.discoveredDevices.map((d) => d.external_id),
    [id],
  );
  // An empty IMEI answer does not replace the IMEI id either.
  w.router.get = get;
  w.router.imei = '';
  w.router.goOffline();
  await later(w, 1);
  w.router.goOnline();
  await later(w, 1);
  assert.equal(w.hub.router.id, '868000000000001');
});

test('send_sms keeps the wait after a refused password (no lock)', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true, password: 'wrong' }) });
  for (let i = 0; i < 5; i += 1) {
    const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, 'Mot de passe refusé par le routeur.');
  }
  assert.equal(w.router.logins.failed, 1, 'only the first reading tried');
});

test('a refused password met by send_sms starts the same wait', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  w.router.password = 'changed';
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  await later(w, 5);
  assert.equal(w.router.logins.failed, 1);
  assert.equal(w.fake.connectionStatus.connected, false);
});

test('a long SMS fires with its text cut to what the core accepts', async (t) => {
  const w = await world(t);
  w.router.receive('+33600000009', 'a'.repeat(1200));
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS)[0].data.text.length, 1000);
});

test('the SMS list is read without unread count, every few minutes', async (t) => {
  const w = await world(t);
  for (const key of ['sms_unread_num', 'sms_dev_unread_num']) {
    w.router.set(key, '');
  }
  await later(w, 1);
  const id = w.router.receive('+33600000009', 'No count');
  w.router.set('sms_unread_num', '');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.SMS).length, 0, 'not yet');
  await later(w, 5);
  assert.equal(events(w, TRIGGERS.SMS).length, 1, `message ${id} seen by the periodic listing`);
});

test('a firmware that encrypts its SMS refuses the sending', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const id = w.router.receive('+33600000009', 'x');
  w.router.messages.find((m) => m.id === String(id)).content = 'U2FsdGVkX1+abc=';
  await later(w, 1);
  const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /encrypts its SMS/);
  assert.equal(w.router.sent.length, 0);
});

test('a transitional connection state fires nothing, a real drop does', async (t) => {
  const w = await world(t);
  w.router.set('ppp_status', 'ppp_connecting');
  await later(w, 1);
  w.router.set('ppp_status', 'ppp_connected');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.LOST).length, 0);
  w.router.set('ppp_status', 'ppp_disconnecting');
  await later(w, 1);
  w.router.set('ppp_status', 'ppp_disconnected');
  await later(w, 1);
  assert.equal(events(w, TRIGGERS.LOST).length, 1);
});

test('no identity while the IMEI request fails on the first reading', async (t) => {
  const router = new FakeZte({ password: PASSWORD });
  const get = router.get.bind(router);
  router.get = (cmd, ...rest) => {
    if (cmd === 'imei') {
      throw Object.assign(new Error('reset'), { code: 'ECONNRESET' });
    }
    return get(cmd, ...rest);
  };
  const w = await world(t, { device: router });
  assert.equal(w.hub.router, null);
  assert.deepEqual(w.fake.discoveredDevices, []);
  router.get = get;
  await later(w, 1);
  assert.deepEqual(
    w.fake.discoveredDevices.map((d) => d.external_id),
    [ids(w.gladys).device],
  );
});

test('an SMS with an empty body does not block the sending', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const id = w.router.receive('+33600000009', 'x');
  w.router.messages.find((m) => m.id === String(id)).content = '';
  await later(w, 1);
  const ack = await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'x' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
});
