// -----------------------------------------------------------------------------
// The meaning of the goform values: numbers, generations, connection,
// operator, data of the month, SMS bodies and dates.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  connectedOf,
  decodeUcs2Hex,
  encodeUcs2Hex,
  generationOf,
  modelOf,
  monthlyBytesOf,
  operatorOf,
  parseMessages,
  parseReading,
  smsDate,
  toNumber,
} from '../src/zte/model.js';
import { fixture } from './helpers/fakeZte.js';

test('numbers: empty and garbage are null, never 0', () => {
  assert.equal(toNumber('-95'), -95);
  assert.equal(toNumber('9.5'), 9.5);
  assert.equal(toNumber('12,5'), 12.5);
  assert.equal(toNumber(''), null);
  assert.equal(toNumber('--'), null);
  assert.equal(toNumber('-95,-97'), null);
  assert.equal(toNumber(undefined), null);
});

test('the generation of the network', () => {
  assert.equal(generationOf('ENDC'), '5G NSA');
  assert.equal(generationOf('SA'), '5G');
  assert.equal(generationOf('LTE', 'ca_activated'), '4G+');
  assert.equal(generationOf('LTE', 'ca_deactivated'), '4G');
  assert.equal(generationOf('LTE-CA'), '4G+');
  assert.equal(generationOf('HSPA+'), '3G');
  assert.equal(generationOf('EDGE'), '2G');
  assert.equal(generationOf('NO_SERVICE'), null);
  assert.equal(generationOf('Limited Service'), null);
  assert.equal(generationOf(''), null);
  assert.equal(generationOf('WEIRD'), 'WEIRD');
});

test('the data connection', () => {
  assert.equal(connectedOf({ ppp_status: 'ppp_connected' }), true);
  assert.equal(connectedOf({ ppp_status: 'ipv4_ipv6_connected' }), true);
  assert.equal(connectedOf({ ppp_status: 'ppp_disconnected' }), false);
  assert.equal(connectedOf({ ppp_status: 'ppp_connecting' }), null, 'transitional');
  assert.equal(connectedOf({ ppp_status: 'ppp_disconnecting' }), null);
  assert.equal(connectedOf({ ppp_status: '', wan_connect_status: 'pdp_connected' }), true);
  assert.equal(connectedOf({}), null);
});

test('the operator, the model, the data of the month', () => {
  assert.equal(operatorOf({ network_provider_fullname: '', network_provider: 'SFR' }), 'SFR');
  assert.equal(operatorOf({ spn_name_data: '0046007200650065' }), 'Free');
  assert.equal(operatorOf({}), null);
  assert.equal(modelOf({ wa_inner_version: 'BD_MC801AV1.0.0B12' }), 'MC801A');
  assert.equal(modelOf({ wa_inner_version: 'MF823_BD_FR_V1.0.0B05' }), 'MF823');
  assert.equal(modelOf({ model_name: 'MF289F' }), 'MF289F');
  assert.equal(modelOf({ wa_inner_version: 'BD_VDFDEMF289FV1.0.0B09' }), 'MF289F');
  assert.equal(modelOf({}), null);
  assert.equal(monthlyBytesOf({ monthly_rx_bytes: '10', monthly_tx_bytes: '5' }), 15);
  assert.equal(monthlyBytesOf({ flux_monthly_rx_bytes: '1', flux_monthly_tx_bytes: '2' }), 3);
  assert.equal(monthlyBytesOf({ monthly_rx_bytes: '10' }), null);
});

test('a reading of the MC801A fixture', () => {
  const r = parseReading(fixture('mc801a-endc').values);
  assert.equal(r.generation, '5G NSA');
  assert.equal(r.operator, 'Orange F');
  assert.equal(r.connected, true);
  assert.equal(r.bars, 4);
  assert.deepEqual(r.lte, { rsrp: -95, rsrq: -11, sinr: 9 });
  assert.deepEqual(r.nr, { rsrp: -88, rsrq: -11, sinr: 15 });
  assert.equal(r.unreadSms, 1);
});

test('implausible signal values are dropped', () => {
  const r = parseReading({ lte_rsrp: '0', lte_rsrq: '-200', signalbar: '9', lte_snr: '-99' });
  assert.deepEqual(r.lte, { rsrp: null, rsrq: null, sinr: null });
  assert.equal(r.bars, null);
});

test('UTF-16 hexadecimal both ways, emoji included', () => {
  const text = 'Été 👋 ok';
  assert.equal(decodeUcs2Hex(encodeUcs2Hex(text)), text);
  assert.equal(decodeUcs2Hex('00480069'), 'Hi');
  assert.equal(decodeUcs2Hex('U2FsdGVk'), null, 'an encrypted body is not text');
  assert.equal(decodeUcs2Hex(''), null);
});

test('SMS dates and the received messages of a listing', () => {
  assert.equal(smsDate('26,12,01,08,15,02,+4'), '2026-12-01 08:15:02');
  assert.equal(smsDate('26;12;01;08;15;02;+4'), '2026-12-01 08:15:02');
  assert.equal(smsDate('garbage'), '');
  const messages = parseMessages(fixture('mc801a-endc').messages);
  assert.deepEqual(
    messages.map((m) => [m.id, m.unread]),
    [
      [12, true],
      [11, false],
    ],
    'the sent message (tag 2) is not a received one',
  );
  assert.equal(messages[0].text, 'Votre code : 482913');
  assert.equal(messages[1].text, 'Bonjour 👋 été');
  assert.deepEqual(parseMessages(null), []);
  assert.deepEqual(parseMessages([{ id: 'x' }, null, { id: '3', tag: '4' }]), []);
});
