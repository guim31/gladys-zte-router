// -----------------------------------------------------------------------------
// The goform client against the fake router: the three login methods settled
// before the password goes out, the refusals (wrong password, someone logged
// in, lock), the AD of the writes, the session cookie, the logout, and what
// a device that is not a ZTE router or a dead address gives.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOGIN_METHODS,
  isGsm7,
  ZteClient,
  actionDigest,
  loginMethodOf,
  loginPassword,
  md5,
  sha256,
} from '../src/zte/client.js';
import { ERROR_KINDS } from '../src/zte/errors.js';
import { FakeZte, createNetwork } from './helpers/fakeZte.js';

const HOST = '192.0.2.1';

function setup(options = {}, clientOptions = {}) {
  const router = new FakeZte({ password: 'pw', ...options });
  const network = createNetwork({ [HOST]: router });
  const client = new ZteClient({
    host: HOST,
    password: 'pw',
    request: network.request,
    sleep: async () => {},
    now: () => 0,
    ...clientOptions,
  });
  return { router, client };
}

test('the login password of each method, as the router pages compute it', () => {
  const ld = 'A'.repeat(64);
  assert.equal(loginPassword(LOGIN_METHODS.SHA256_LD, 'pw', ld), sha256(`${sha256('pw')}${ld}`));
  assert.match(loginPassword(LOGIN_METHODS.SHA256_LD, 'pw', ld), /^[0-9A-F]{64}$/);
  assert.equal(loginPassword(LOGIN_METHODS.SHA256, 'pw'), sha256('pw'));
  assert.equal(loginPassword(LOGIN_METHODS.BASE64, 'pässword'), 'cMOkc3N3b3Jk');
});

test('the AD digest: SHA-256 uppercase on the LD firmwares, MD5 lowercase otherwise', () => {
  const versions = { wa_inner_version: 'BD_MC801AV1.0.0B12', cr_version: 'CR' };
  assert.equal(
    actionDigest(LOGIN_METHODS.SHA256_LD, versions, 'rd'),
    sha256(`${sha256('BD_MC801AV1.0.0B12CR')}rd`),
  );
  assert.equal(
    actionDigest(LOGIN_METHODS.BASE64, versions, 'rd'),
    md5(`${md5('BD_MC801AV1.0.0B12CR')}rd`),
  );
});

test('the login method comes from the nonce, then from config.js', () => {
  assert.equal(loginMethodOf('0123456789abcdef'.repeat(4), null), LOGIN_METHODS.SHA256_LD);
  assert.equal(loginMethodOf('', 'x = { WEB_ATTR_IF_SUPPORT_SHA256: 1 }'), LOGIN_METHODS.SHA256);
  assert.equal(loginMethodOf('', '"WEB_ATTR_IF_SUPPORT_SHA256":"1"'), LOGIN_METHODS.SHA256);
  assert.equal(loginMethodOf('', 'WEB_ATTR_IF_SUPPORT_SHA256: 0'), LOGIN_METHODS.BASE64);
  assert.equal(loginMethodOf('', 'PASSWORD_ENCODE: true'), LOGIN_METHODS.BASE64);
  assert.equal(loginMethodOf(null, null), LOGIN_METHODS.BASE64);
});

for (const [fixture, method] of [
  ['mc801a-endc', LOGIN_METHODS.SHA256_LD],
  ['mf823-legacy', LOGIN_METHODS.BASE64],
  ['mf823-legacy', LOGIN_METHODS.SHA256],
]) {
  test(`a session logs in, reads and logs out (${fixture}, ${method})`, async () => {
    const { router, client } = setup({ fixture, method });
    const values = await client.session(async () => client.read());
    assert.equal(client.method, method);
    assert.equal(values.loginfo, 'ok');
    assert.ok(values.lte_rsrp);
    assert.deepEqual(router.logins, { ok: 1, failed: 0 });
    assert.equal(router.logouts, 1, 'the logout carries a valid AD');
    assert.equal(router.session, null);
    // Without a session, the protected values are empty.
    const after = await client.get(['lte_rsrp']);
    assert.equal(after.lte_rsrp, '');
  });
}

test('the session cookie (stok) is sent back on the LD firmwares', async () => {
  const { client } = setup();
  await client.login();
  assert.ok(client.cookies.get('stok'));
  assert.equal(await client.readImei(), '868000000000001');
  const messages = await client.readMessages(5);
  assert.equal(messages.length, 3);
  await client.logout();
  assert.equal(client.cookies.size, 0);
});

test('a wrong password is AUTH, one failed login only', async () => {
  const { router, client } = setup({}, { password: 'wrong-pw' });
  await assert.rejects(client.login(), (err) => err.kind === ERROR_KINDS.AUTH);
  assert.deepEqual(router.logins, { ok: 0, failed: 1 });
});

test('someone logged in to the web interface is SESSIONS', async () => {
  const { router, client } = setup();
  router.webSessionOpen = true;
  await assert.rejects(client.login(), (err) => err.kind === ERROR_KINDS.SESSIONS);
});

test('a locked login is LOCKED, even with the right password', async () => {
  const { router, client } = setup({ lockAfter: 2 });
  router.failedLogins = 2;
  await assert.rejects(client.login(), (err) => err.kind === ERROR_KINDS.LOCKED);
});

test('an HTML page or a 404 is NOT_ZTE, a dead address UNREACHABLE', async () => {
  const html = setup();
  html.router.html = true;
  await assert.rejects(html.client.login(), (err) => err.kind === ERROR_KINDS.NOT_ZTE);

  const empty = setup();
  empty.router.versions = {
    model_name: '',
    hardware_version: '',
    wa_inner_version: '',
    cr_version: '',
  };
  await assert.rejects(empty.client.login(), (err) => err.kind === ERROR_KINDS.NOT_ZTE);

  const offline = setup();
  offline.router.goOffline();
  await assert.rejects(
    offline.client.login(),
    (err) => err.kind === ERROR_KINDS.UNREACHABLE && err.code === 'ECONNREFUSED',
  );

  const nobody = setup({}, { host: '198.51.100.7' });
  await assert.rejects(nobody.client.login(), (err) => err.kind === ERROR_KINDS.UNREACHABLE);
});

test('a reading whose session was lost is a PROTOCOL error', async () => {
  const { router, client } = setup();
  await client.login();
  // A firmware saying anything but "ok" in loginfo has no session for us.
  const get = router.get.bind(router);
  router.get = (cmd, params, loggedIn) => ({ ...get(cmd, params, loggedIn), loginfo: 'no' });
  await assert.rejects(client.read(), (err) => err.kind === ERROR_KINDS.PROTOCOL);
});

test('SEND_SMS: UTF-16 body, AD, then the send slot', async () => {
  const { router, client } = setup();
  const status = await client.session(() =>
    client.sendSms('+33600000001', 'Porte ouverte 🚪', { now: new Date(2026, 11, 1, 9, 5, 7) }),
  );
  assert.equal(status, 'sent');
  assert.equal(router.sent.length, 1);
  assert.equal(router.sent[0].text, 'Porte ouverte 🚪');
  assert.equal(router.sent[0].number, '+33600000001');
  assert.equal(router.sent[0].encoding, 'UNICODE');
  assert.match(router.sent[0].time, /^26;12;01;09;05;07;[+-]\d+$/);
});

test('SEND_SMS refused, failed or not yet confirmed', async () => {
  const refused = setup();
  refused.router.sendResult = 'failure';
  await assert.rejects(
    refused.client.session(() => refused.client.sendSms('+33600000001', 'x')),
    (err) => err.kind === ERROR_KINDS.REFUSED,
  );
  const failed = setup();
  failed.router.sendOutcome = '2';
  await assert.rejects(
    failed.client.session(() => failed.client.sendSms('+33600000001', 'x')),
    (err) => err.kind === ERROR_KINDS.REFUSED,
  );
  const pending = setup();
  pending.router.sendOutcome = '1';
  assert.equal(
    await pending.client.session(() => pending.client.sendSms('+33600000001', 'x')),
    'pending',
  );
});

test('result 4 (a session already open from this address): stand aside, no logout', async () => {
  const { router, client } = setup();
  const set = router.set_.bind(router);
  router.set_ = (goformId, ...rest) =>
    goformId === 'LOGIN'
      ? { status: 200, headers: {}, body: '{"result":"4"}' }
      : set(goformId, ...rest);
  await assert.rejects(
    client.session(() => client.read()),
    (err) => err.kind === ERROR_KINDS.SESSIONS,
  );
  assert.equal(router.logouts, 0);
  assert.ok(!router.calls.some((c) => c.goformId === 'LOGOUT'));
});

test('GSM 7-bit text goes out as GSM7_default, the rest as UNICODE', async () => {
  assert.equal(isGsm7('Porte ouverte à 10h, 20 $ (ok)'), true);
  assert.equal(isGsm7('20€ [ok]'), false, 'the extension table goes as UNICODE');
  assert.equal(isGsm7('Porte ouverte 🚪'), false);
  assert.equal(isGsm7('Ça ê'), false);
  const { router, client } = setup();
  await client.session(() => client.sendSms('+33600000001', 'Fuite cave'));
  assert.equal(router.sent[0].encoding, 'GSM7_default');
  assert.equal(router.sent[0].text, 'Fuite cave');
});
