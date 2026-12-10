// -----------------------------------------------------------------------------
// The `router` widget: content in the core vocabulary and budget, every
// optional block hidden by its setting, the unreachable and unconfigured
// states, in every language.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { baseConfig, createWorld, later } from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, settings = {}, language = 'en') {
  const ack = await w.fake.widgetGet('router', { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  const widget = ack.data.content;
  validateWidgetContent(widget);
  assert.ok(widget.components.length <= 8);
  assert.ok(widget.components.filter((c) => c.type === 'text').length <= 2);
  return widget;
}

test('the full widget: signal, data, SMS, then the status list', async (t) => {
  const w = await world(t);
  const widget = await content(w);
  const values = widget.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    values.map((v) => [v.label, v.value]),
    [
      ['Signal', 4],
      ['This month', '55.8'],
      ['Unread SMS', 1],
    ],
  );
  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Mobile data', 'Connected'],
      ['Network', '5G NSA · Orange F'],
      ['RSRP · SINR', '-88 dBm · 15 dB'],
    ],
  );
  assert.equal(widget.ttl_seconds, 30);
});

test('every optional block has a setting that hides it', async (t) => {
  const w = await world(t);
  const widget = await content(w, {
    show_signal: false,
    show_data: false,
    show_sms: false,
    show_network: false,
  });
  assert.deepEqual(
    widget.components.map((c) => c.type),
    ['status'],
  );
  assert.deepEqual(
    widget.components[0].items.map((item) => item.label),
    ['Mobile data'],
  );
});

test('the widget in French, German and Spanish', async (t) => {
  const w = await world(t);
  for (const [language, label] of [
    ['fr', 'Données mobiles'],
    ['de', 'Mobile Daten'],
    ['es', 'Datos móviles'],
  ]) {
    const widget = await content(w, {}, language);
    assert.equal(widget.components.find((c) => c.type === 'status').items[0].label, label);
  }
});

test('an unreachable router, a missing configuration', async (t) => {
  const w = await world(t);
  w.router.goOffline();
  await later(w, 1);
  const widget = await content(w, {}, 'fr');
  assert.equal(widget.components[0].text, 'le routeur ne répond pas à cette adresse');
  assert.equal(widget.components[1].items[0].value, 'Injoignable');

  const empty = await world(t, { config: { host: '', password: '' } });
  const missing = await content(empty, {}, 'en');
  assert.match(missing.components[0].text, /address of your ZTE router/);
});

test('a router without some values shows only what it has', async (t) => {
  const w = await world(t, {
    deviceOptions: { fixture: 'mf823-legacy' },
    config: baseConfig({ language: 'en' }),
  });
  const widget = await content(w);
  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => item.value),
    ['Disconnected', '4G · Free', '-106 dBm'],
  );
});
