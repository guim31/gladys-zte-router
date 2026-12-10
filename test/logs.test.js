// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal reading writes nothing, a failure that repeats is logged
// once, and its end once. Never the password, its hash, the nonces, the AD, a
// phone number nor an SMS text, even at debug.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '../src/zte/client.js';
import { PASSWORD, baseConfig, createAll, createWorld, later } from './helpers/world.js';

/** Capture the lines of the SDK logger at the given LOG_LEVEL. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record =
    (stream) =>
    (...args) =>
      lines.push({
        stream,
        text: args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '),
      });
  t.mock.method(console, 'log', record('out'));
  t.mock.method(console, 'error', record('err'));
  return { lines, clear: () => lines.splice(0), texts: () => lines.map((line) => line.text) };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('a normal reading cycle writes nothing at info, an SMS received neither', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  assert.ok(
    logs.texts().some((text) => text.includes('connected (firmware BD_MC801AV1.0.0B12)')),
    'the start is logged',
  );
  await createAll(w);
  logs.clear();
  for (let i = 0; i < 5; i += 1) {
    w.router.set('lte_rsrp', String(-90 - i));
    if (i === 2) {
      w.router.receive('+33600000009', 'Code 1234');
    }
    await later(w, 1);
  }
  assert.deepEqual(logs.texts(), []);
});

test('a router that stays down is logged once, and once when it is back', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.router.goOffline();
  for (let i = 0; i < 6; i += 1) {
    await later(w, 1);
  }
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.equal(logs.lines[0].stream, 'err');
  logs.clear();
  w.router.goOnline();
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.lines[0].text, /connection restored/);
});

test('a refused password is logged once and never written', async (t) => {
  const logs = captureLogs(t);
  await world(t, { config: baseConfig({ password: 'wrong-password-123' }) });
  const warnings = logs.lines.filter((line) => line.stream === 'err');
  assert.equal(warnings.length, 1, logs.texts().join('\n'));
  assert.ok(!logs.texts().join('\n').includes('wrong-password-123'));
});

test('one line per transition of the mobile data, one per SMS sent', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  logs.clear();
  w.router.set('ppp_status', 'ppp_disconnected');
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.texts()[0], /mobile data disconnected/);
  logs.clear();
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'Secret message' });
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.texts()[0], /SMS sent/);
});

test('LOG_LEVEL=debug: no password, hash, nonce, AD, phone number nor SMS text, ever', async (t) => {
  const logs = captureLogs(t, 'debug');
  const forms = [];
  const w = await world(t, { config: baseConfig({ allow_sms: true }) });
  const handle = w.router.handle.bind(w.router);
  w.router.handle = (url, options) => {
    if (options.body) {
      forms.push(new URLSearchParams(options.body));
    }
    return handle(url, options);
  };
  await createAll(w);
  w.router.receive('+33600000009', 'Texte privé 4242');
  await later(w, 1);
  w.router.goOffline();
  await later(w, 1);
  w.router.goOnline();
  await later(w, 1);
  await w.fake.action('test_connection', {});
  await w.fake.sceneAction('send_sms', { number: '+33600000001', message: 'Autre secret' });
  const text = logs.texts().join('\n');
  assert.match(text, /\[DEBUG\]/);
  for (const secret of [
    PASSWORD,
    sha256(PASSWORD),
    '+33600000009',
    '+33600000001',
    'Texte privé',
    'Autre secret',
  ]) {
    assert.ok(!text.includes(secret), `never "${secret}"`);
  }
  assert.ok(forms.length > 3);
  for (const form of forms) {
    for (const key of ['password', 'AD']) {
      if (form.get(key)) {
        assert.ok(!text.includes(form.get(key)), `never the ${key} field`);
      }
    }
  }
});
