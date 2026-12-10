// -----------------------------------------------------------------------------
// An in-memory ZTE router for the tests: the goform web interface its own
// pages use, faithful to what the open-source tools that drive these routers
// publish (python-zte-mc801a, ZTE-MC-Home-assistant, cpe-dash, mf935-telemetry):
//
//   - GET /goform/goform_get_cmd_process: named values from the fixtures of
//     test/fixtures/zte/, "" for an unknown key and for a protected key read
//     without a session; LD and RD one-time nonces; the SMS listing
//     (sms_data_total) and the send slot (sms_cmd_status_info);
//   - POST /goform/goform_set_cmd_process: LOGIN checked with the method of the
//     firmware (double SHA-256 with LD, one SHA-256, or Base64), result 3 on a
//     wrong password, 2 when someone else is logged in, the lock after too
//     many failures (psw_fail_num_str, login_lock_time); LOGOUT and SEND_SMS
//     checked with their AD;
//   - GET /js/config/config.js: the page configuration of the firmwares
//     without LD;
//   - a request without Referer is refused (403), as these firmwares do.
//
// `createNetwork({ host: router })` gives the `request` seam of
// src/zte/http.js, with the socket errors a real network raises.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { LOGIN_METHODS, actionDigest, loginPassword } from '../../src/zte/client.js';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/zte/${name}.json`, import.meta.url), 'utf8'));

const json = (body, headers = {}) => ({
  status: 200,
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

const PUBLIC_KEYS = new Set([
  'model_name',
  'hardware_version',
  'wa_inner_version',
  'cr_version',
  'psw_fail_num_str',
  'login_lock_time',
  'loginfo',
]);

export const hex = (text) => Buffer.from(text, 'utf16le').swap16().toString('hex').toUpperCase();

export class FakeZte {
  /**
   * @param {object} [options]
   * @param {string} [options.fixture] a file of test/fixtures/zte/
   * @param {string} [options.password]
   * @param {string} [options.method] override the login method of the fixture
   * @param {number} [options.lockAfter] failed logins before the lock
   */
  constructor({ fixture: name = 'mc801a-endc', password = 'secret', method, lockAfter = 5 } = {}) {
    const data = structuredClone(fixture(name));
    this.method = method ?? data.login;
    this.versions = data.versions;
    this.imei = data.imei;
    this.values = data.values;
    this.messages = data.messages;
    this.password = password;
    this.lockAfter = lockAfter;
    this.offline = false;
    this.html = false;
    this.webSessionOpen = false;
    this.failedLogins = 0;
    this.session = null;
    this.ld = null;
    this.rd = null;
    this.logins = { ok: 0, failed: 0 };
    this.logouts = 0;
    this.sent = [];
    this.smsStatus = '';
    this.sendResult = 'success';
    this.sendOutcome = '3';
    /** Every request: { method, cmd, goformId, loggedIn }. */
    this.calls = [];
  }

  // --- Test controls ------------------------------------------------------------

  goOffline() {
    this.offline = true;
  }

  goOnline() {
    this.offline = false;
  }

  set(key, value) {
    this.values[key] = String(value);
  }

  /** A new received message, unread. */
  receive(number, text, date = '26,12,01,10,30,00,+4') {
    const id = Math.max(0, ...this.messages.map((m) => Number(m.id))) + 1;
    this.messages.unshift({ id: String(id), number, content: hex(text), tag: '1', date });
    this.set('sms_unread_num', Number(this.values.sms_unread_num || 0) + 1);
    return id;
  }

  get locked() {
    return this.failedLogins >= this.lockAfter;
  }

  // --- The goform interface ---------------------------------------------------------

  loggedIn(headers) {
    if (!this.session) {
      return false;
    }
    if (this.method !== LOGIN_METHODS.SHA256_LD) {
      return true; // the old firmwares keep the session per client address
    }
    return (headers.cookie ?? '').includes(`stok=${this.session}`);
  }

  handle(url, { method = 'GET', body = '', headers = {} } = {}) {
    if (this.offline) {
      const error = new Error('connect ECONNREFUSED');
      error.code = 'ECONNREFUSED';
      throw error;
    }
    const target = new URL(url);
    if (this.html) {
      return { status: 200, headers: { 'content-type': 'text/html' }, body: '<html></html>' };
    }
    if (!headers.referer) {
      return { status: 403, headers: {}, body: 'Forbidden' };
    }
    const loggedIn = this.loggedIn(headers);
    if (target.pathname === '/js/config/config.js') {
      const switchLine =
        this.method === LOGIN_METHODS.SHA256 ? 'WEB_ATTR_IF_SUPPORT_SHA256: 1,' : '';
      return {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
        body: `define(function () { var config = { ${switchLine} PASSWORD_ENCODE: true }; return config; });`,
      };
    }
    if (target.pathname === '/goform/goform_get_cmd_process' && method === 'GET') {
      const cmd = target.searchParams.get('cmd') ?? '';
      this.calls.push({ method, cmd, loggedIn });
      return json(this.get(cmd, target.searchParams, loggedIn));
    }
    if (target.pathname === '/goform/goform_set_cmd_process' && method === 'POST') {
      const form = new URLSearchParams(body);
      const goformId = form.get('goformId');
      this.calls.push({ method, goformId, loggedIn });
      return this.set_(goformId, form, loggedIn);
    }
    return { status: 404, headers: {}, body: 'Not Found' };
  }

  get(cmd, params, loggedIn) {
    if (cmd === 'LD') {
      if (this.method !== LOGIN_METHODS.SHA256_LD) {
        return { LD: '' };
      }
      this.ld = randomBytes(32).toString('hex').toUpperCase();
      return { LD: this.ld };
    }
    if (cmd === 'RD') {
      this.rd = randomBytes(16).toString('hex');
      return { RD: this.rd };
    }
    if (cmd === 'sms_data_total') {
      if (!loggedIn) {
        return { messages: [] };
      }
      const count = Number(params.get('data_per_page') ?? 500);
      const list = [...this.messages].sort((a, b) => Number(b.id) - Number(a.id));
      return { messages: list.slice(0, count) };
    }
    if (cmd === 'sms_cmd_status_info') {
      return {
        sms_cmd: params.get('sms_cmd'),
        sms_cmd_status_result: this.smsStatus,
      };
    }
    const all = {
      ...this.versions,
      imei: this.imei,
      loginfo: loggedIn ? 'ok' : '',
      psw_fail_num_str: String(Math.max(0, this.lockAfter - this.failedLogins)),
      login_lock_time: this.locked ? '300' : '0',
      ...this.values,
    };
    const answer = {};
    for (const key of cmd.split(',')) {
      const value = all[key] ?? '';
      answer[key] = loggedIn || PUBLIC_KEYS.has(key) ? value : '';
    }
    return answer;
  }

  checkAd(form) {
    const rd = this.rd;
    this.rd = null; // one use
    return rd !== null && form.get('AD') === actionDigest(this.method, this.versions, rd);
  }

  set_(goformId, form, loggedIn) {
    if (goformId === 'LOGIN') {
      if (this.locked) {
        this.logins.failed += 1;
        return json({ result: '3' });
      }
      if (this.webSessionOpen) {
        return json({ result: '2' });
      }
      const ld = this.ld;
      this.ld = null; // one use
      const expected =
        this.method === LOGIN_METHODS.SHA256_LD && ld === null
          ? null
          : loginPassword(this.method, this.password, ld);
      if (form.get('password') !== expected) {
        this.failedLogins += 1;
        this.logins.failed += 1;
        return json({ result: '3' });
      }
      this.failedLogins = 0;
      this.logins.ok += 1;
      this.session = randomBytes(8).toString('hex');
      return json(
        { result: '0' },
        this.method === LOGIN_METHODS.SHA256_LD
          ? { 'set-cookie': [`stok=${this.session}; path=/; HttpOnly`] }
          : {},
      );
    }
    if (!loggedIn) {
      return json({ result: 'failure' });
    }
    if (!this.checkAd(form)) {
      return json({ result: 'failure' });
    }
    if (goformId === 'LOGOUT') {
      this.session = null;
      this.logouts += 1;
      return json({ result: 'success' });
    }
    if (goformId === 'SEND_SMS') {
      if (this.sendResult !== 'success') {
        return json({ result: this.sendResult });
      }
      this.sent.push({
        number: form.get('Number'),
        text: Buffer.from(form.get('MessageBody'), 'hex').swap16().toString('utf16le'),
        encoding: form.get('encode_type'),
        time: form.get('sms_time'),
      });
      this.smsStatus = this.sendOutcome;
      return json({ result: 'success' });
    }
    return json({ result: 'failure' });
  }
}

export function createNetwork(routers) {
  return {
    routers,
    async request(url, options) {
      const target = new URL(url);
      const router = routers[target.hostname];
      if (!router) {
        const error = new Error('connect EHOSTUNREACH');
        error.code = 'EHOSTUNREACH';
        throw error;
      }
      return router.handle(url, options);
    },
  };
}
