// -----------------------------------------------------------------------------
// The ZTE goform client: the web interface the router's own pages use.
//
//   GET  /goform/goform_get_cmd_process?isTest=false&cmd=a,b&multi_data=1
//        reads named values (an unknown key, or a protected key read without
//        a session, answers "");
//   POST /goform/goform_set_cmd_process  isTest=false&goformId=…
//        writes: LOGIN, LOGOUT, SEND_SMS. Every write but the login carries
//        AD, a digest of the firmware version and a one-time nonce (RD).
//
// Login, settled before the password goes out (no guessing, so no failed
// login burnt in the router's counter):
//   - a 64-digit LD nonce (cmd=LD): SHA256(SHA256(password) + LD), uppercase
//     hexadecimal (MC801A, MC888, MC889, MF289F, MF286R and most recent
//     firmwares);
//   - no nonce: the page's /js/config/config.js says
//     WEB_ATTR_IF_SUPPORT_SHA256:1 for one SHA-256, else the password is sent
//     in Base64, as the oldest pages do (MF823, MF831, MF920…).
// AD: SHA-256 (uppercase) on the LD firmwares, MD5 (lowercase) on the others,
// of hash(wa_inner_version + cr_version) + RD.
//
// The router keeps one administrator session: the hub logs in, reads and logs
// out at each cycle (session()), so the web interface stays usable.
// Login results: 0 ok, 4 "already logged in from this address" (someone's
// browser owns that session: stand aside, never log it out), 1 or 3 wrong
// password, 2 another administrator logged in, or locked when psw_fail_num_str reaches 0 / login_lock_time > 0.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { ERROR_KINDS, ZteError, networkError } from './errors.js';
import { httpRequest } from './http.js';
import { encodeUcs2Hex, smsTime } from './model.js';

export const LOGIN_METHODS = Object.freeze({
  SHA256_LD: 'sha256-ld',
  SHA256: 'sha256',
  BASE64: 'base64',
});

const GET_PATH = '/goform/goform_get_cmd_process';
const SET_PATH = '/goform/goform_set_cmd_process';
const CONFIG_PATH = '/js/config/config.js';

const VERSION_KEYS = ['model_name', 'hardware_version', 'wa_inner_version', 'cr_version'];
const LOCK_KEYS = ['psw_fail_num_str', 'login_lock_time'];

// One request per reading: everything the devices, the widget and the
// triggers need.
export const READING_KEYS = [
  'loginfo',
  'network_type',
  'network_provider',
  'network_provider_fullname',
  'spn_name_data',
  'wan_lte_ca',
  'ppp_status',
  'wan_connect_status',
  'signalbar',
  'lte_rsrp',
  'lte_rsrq',
  'lte_snr',
  'sinr',
  'Z5g_rsrp',
  'Z5g_rsrq',
  'Z5g_SINR',
  'Z5g_snr',
  'monthly_rx_bytes',
  'monthly_tx_bytes',
  'flux_monthly_rx_bytes',
  'flux_monthly_tx_bytes',
  'sms_unread_num',
  'sms_dev_unread_num',
];

// Status slot of SEND_SMS in cmd=sms_cmd_status_info: 3 sent, 2 failed.
const SMS_CMD_SEND = '4';

// The GSM 03.38 basic alphabet: a message made only of these goes out as
// GSM7_default (160 characters per part, not 70). The extension table
// (^{}\[~]|€) is left to UNICODE: some ZTE pages convert it specially.
const GSM7 = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);

/** True when every character of the message is in the GSM 7-bit alphabet. */
export const isGsm7 = (text) => [...text].every((char) => GSM7.has(char));

export const sha256 = (value) => createHash('sha256').update(value).digest('hex').toUpperCase();
export const md5 = (value) => createHash('md5').update(value).digest('hex');

/** The `password` field of goformId=LOGIN, as the router's page computes it. */
export function loginPassword(method, password, ld) {
  if (method === LOGIN_METHODS.SHA256_LD) {
    return sha256(`${sha256(password)}${ld}`);
  }
  if (method === LOGIN_METHODS.SHA256) {
    return sha256(password);
  }
  return Buffer.from(password, 'utf8').toString('base64');
}

/** AD of a write. */
export function actionDigest(method, versions, rd) {
  const seed = `${versions.wa_inner_version ?? ''}${versions.cr_version ?? ''}`;
  return method === LOGIN_METHODS.SHA256_LD
    ? sha256(`${sha256(seed)}${rd}`)
    : md5(`${md5(seed)}${rd}`);
}

/** The login method from the nonce and the page's configuration. */
export function loginMethodOf(ld, configJs) {
  if (typeof ld === 'string' && /^[0-9A-Fa-f]{64}$/.test(ld.trim())) {
    return LOGIN_METHODS.SHA256_LD;
  }
  const value = /WEB_ATTR_IF_SUPPORT_SHA256["']?\s*:\s*["']?(\d)/.exec(configJs ?? '')?.[1];
  return value === '1' ? LOGIN_METHODS.SHA256 : LOGIN_METHODS.BASE64;
}

/** The base URL of the web interface: http(s)://host[:port]. */
export function baseUrlOf({ host, port, secure }) {
  const name = host.includes(':') ? `[${host}]` : host;
  return `${secure ? 'https' : 'http'}://${name}${port ? `:${port}` : ''}`;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const textOf = (value) => (typeof value === 'string' ? value.trim() : '');

export class ZteClient {
  /**
   * @param {object} options { host, port, secure, password, request, timeoutMs, sleep, now }
   */
  constructor(options) {
    this.options = options;
    this.base = baseUrlOf(options);
    this.request = options.request ?? httpRequest;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? (() => Date.now());
    /** name → value of the cookies the router set (stok on recent firmwares). */
    this.cookies = new Map();
    this.method = null;
    this.versions = null;
  }

  headers() {
    const headers = {
      referer: `${this.base}/index.html`,
      'x-requested-with': 'XMLHttpRequest',
    };
    if (this.cookies.size > 0) {
      headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    return headers;
  }

  keepCookies(response) {
    const raw = response.headers?.['set-cookie'];
    for (const line of Array.isArray(raw) ? raw : raw ? [raw] : []) {
      const match = /^\s*([^=;\s]+)=([^;]*)/.exec(line);
      if (match) {
        this.cookies.set(match[1], match[2]);
      }
    }
  }

  async send(method, path, { query = null, body = '', timeoutMs = this.timeoutMs } = {}) {
    const where = `${method} ${path.split('/').pop()}`;
    const url = `${this.base}${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
    let response;
    try {
      response = await this.request(url, { method, body, headers: this.headers(), timeoutMs });
    } catch (err) {
      throw networkError(err, where);
    }
    this.keepCookies(response);
    return { response, where };
  }

  async json(method, path, options) {
    const { response, where } = await this.send(method, path, options);
    if (response.status === 404) {
      throw new ZteError(ERROR_KINDS.NOT_ZTE, `${where}: HTTP 404`);
    }
    if (response.status < 200 || response.status >= 300) {
      throw new ZteError(ERROR_KINDS.PROTOCOL, `${where}: HTTP ${response.status}`);
    }
    let parsed;
    try {
      // Some firmwares write raw control characters in an SMS body.
      // eslint-disable-next-line no-control-regex
      parsed = JSON.parse(response.body.replace(/[\u0000-\u001f]/g, ' '));
    } catch {
      throw new ZteError(ERROR_KINDS.NOT_ZTE, `${where}: not a JSON answer`);
    }
    if (!isObject(parsed)) {
      throw new ZteError(ERROR_KINDS.PROTOCOL, `${where}: not a JSON object`);
    }
    return parsed;
  }

  /** Read named values. */
  get(keys, { multi = true, params = [] } = {}) {
    const query = [['isTest', 'false'], ['cmd', keys.join(',')], ...params];
    if (multi) {
      query.push(['multi_data', '1']);
    }
    // The router's page adds a cache buster; some firmwares cache without it.
    query.push(['_', String(this.now())]);
    return this.json('GET', GET_PATH, { query });
  }

  /** Write: goformId and its fields, with AD unless `signed` is false. */
  async set(goformId, fields = [], { signed = true, timeoutMs } = {}) {
    const form = [['isTest', 'false'], ['goformId', goformId], ...fields];
    if (signed) {
      const rd = textOf((await this.get(['RD'], { multi: false })).RD);
      form.push(['AD', actionDigest(this.method, this.versions ?? {}, rd)]);
    }
    return this.json('POST', SET_PATH, { body: new URLSearchParams(form).toString(), timeoutMs });
  }

  /** The firmware versions, readable without a session: they also prove it is a ZTE router. */
  async readVersions() {
    let values;
    try {
      values = await this.get(VERSION_KEYS);
    } catch (err) {
      if (err.kind === ERROR_KINDS.PROTOCOL) {
        throw new ZteError(ERROR_KINDS.NOT_ZTE, err.message);
      }
      throw err;
    }
    const versions = Object.fromEntries(VERSION_KEYS.map((key) => [key, textOf(values[key])]));
    if (!versions.wa_inner_version && !versions.hardware_version && !versions.cr_version) {
      throw new ZteError(ERROR_KINDS.NOT_ZTE, 'GET goform_get_cmd_process: no firmware version');
    }
    this.versions = versions;
    return versions;
  }

  async loginMethod() {
    const ld = textOf((await this.get(['LD'], { multi: false })).LD);
    if (ld) {
      if (loginMethodOf(ld, null) !== LOGIN_METHODS.SHA256_LD) {
        throw new ZteError(ERROR_KINDS.PROTOCOL, 'login nonce of an unknown form');
      }
      return { method: LOGIN_METHODS.SHA256_LD, ld };
    }
    const { response } = await this.send('GET', CONFIG_PATH);
    const configJs = response.status === 200 ? response.body : null;
    return { method: loginMethodOf(null, configJs), ld: null };
  }

  async login() {
    this.cookies.clear();
    if (!this.versions) {
      await this.readVersions();
    }
    const { method, ld } = await this.loginMethod();
    this.method = method;
    const answer = await this.set(
      'LOGIN',
      [['password', loginPassword(method, this.options.password, ld)]],
      { signed: false },
    );
    const result = textOf(String(answer.result ?? ''));
    if (result === '0') {
      return method;
    }
    if (result === '4') {
      // "Already logged in from this address": a browser behind the same
      // address (Docker goes out through the host's address) owns this
      // session. Working in it and logging out would log that person out.
      throw new ZteError(ERROR_KINDS.SESSIONS, 'login answered 4: a session is already open');
    }
    throw await this.refusal(result);
  }

  /** What a refused login was, from the router's own count of attempts left. */
  async refusal(result) {
    const status = await this.get(LOCK_KEYS).catch(() => ({}));
    const wait = Number(textOf(status.login_lock_time)) || 0;
    const leftText = textOf(status.psw_fail_num_str);
    const left = leftText === '' ? null : Number(leftText);
    const locked = wait > 0 || left === 0;
    const code = /^[A-Za-z0-9_-]{1,16}$/.test(result) ? result : '?';
    if (result === '2' && !locked) {
      return new ZteError(
        ERROR_KINDS.SESSIONS,
        `login refused (result 2): another session is open`,
      );
    }
    if (locked) {
      return new ZteError(ERROR_KINDS.LOCKED, `login locked by the router (result ${code})`);
    }
    if (result === '1' || result === '3') {
      return new ZteError(ERROR_KINDS.AUTH, `password refused by the router (result ${code})`);
    }
    return new ZteError(ERROR_KINDS.PROTOCOL, `login answered ${code}`);
  }

  async logout() {
    try {
      await this.set('LOGOUT');
    } catch {
      // The router ends an idle session by itself after a few minutes.
    }
    this.cookies.clear();
  }

  /** Log in, run `fn`, log out (always). */
  async session(fn) {
    await this.login();
    try {
      return await fn(this);
    } finally {
      await this.logout();
    }
  }

  /** The values of one reading. Throws when the session is not open. */
  async read() {
    const values = await this.get(READING_KEYS);
    const loginfo = textOf(values.loginfo);
    if (loginfo !== '' && loginfo.toLowerCase() !== 'ok') {
      throw new ZteError(ERROR_KINDS.PROTOCOL, `session not open after the login (${loginfo})`);
    }
    return values;
  }

  /** The IMEI, the permanent identity of the router (empty on some firmwares). */
  async readImei() {
    const values = await this.get(['imei']);
    const imei = textOf(values.imei);
    return /^\d{14,16}$/.test(imei) ? imei : null;
  }

  /** The last received messages of the device memory, newest first. */
  async readMessages(count = 20) {
    const answer = await this.get(['sms_data_total'], {
      multi: false,
      params: [
        ['page', '0'],
        ['data_per_page', String(count)],
        ['mem_store', '1'],
        ['tags', '10'],
        ['order_by', 'order by id desc'],
      ],
    });
    return Array.isArray(answer.messages) ? answer.messages : [];
  }

  /**
   * SEND_SMS, then the send slot until the router says it went out.
   * @returns {Promise<'sent'|'pending'>}
   */
  async sendSms(number, message, { now = new Date(this.now()), attempts = 10 } = {}) {
    const answer = await this.set('SEND_SMS', [
      ['notCallback', 'true'],
      ['Number', number],
      ['sms_time', smsTime(now)],
      ['MessageBody', encodeUcs2Hex(message)],
      ['ID', '-1'],
      ['encode_type', isGsm7(message) ? 'GSM7_default' : 'UNICODE'],
    ]);
    const result = textOf(String(answer.result ?? ''));
    if (result !== 'success' && result !== '0') {
      throw new ZteError(ERROR_KINDS.REFUSED, `SEND_SMS refused (${result || 'no result'})`);
    }
    for (let i = 0; i < attempts; i += 1) {
      await this.sleep(1000);
      const status = await this.get(['sms_cmd_status_info'], {
        multi: false,
        params: [['sms_cmd', SMS_CMD_SEND]],
      }).catch(() => ({}));
      const code = textOf(status.sms_cmd_status_result);
      if (code === '3') {
        return 'sent';
      }
      if (code === '2') {
        throw new ZteError(ERROR_KINDS.REFUSED, 'the router could not send the SMS');
      }
    }
    return 'pending';
  }
}
