// -----------------------------------------------------------------------------
// The ZTE hub: the router read on a timer of the container (the interval
// chosen in the configuration), one short session per reading (log in, read,
// log out: the router keeps one administrator session, and the web interface
// must stay usable), its states published to Gladys when they change, its
// scene events fired on transitions, and the SMS sending of the scene action.
//
// Gladys never polls this device (should_poll: false): Gladys 5.2 does not
// reliably poll external devices (GladysAssistant/Gladys#3198), and the scene
// events must fire even when the device was not added.
// (Adapted from guim31/gladys-sagemcom.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import {
  FEATURE_KEYS,
  buildRouterDevice,
  names,
  parseRouterId,
  routerIds,
  routerName,
  slugify,
} from './devices.js';
import { ZteClient } from './zte/client.js';
import { ERROR_KINDS, ZteError } from './zte/errors.js';
import { modelOf, parseMessages, parseReading } from './zte/model.js';
import { ActionFailure, CONNECTION_TEXT, REPORT_TEXT, SMS_TEXT, errorMessage } from './texts.js';

const logger = createLogger({ name: 'zte-hub' });

export const WIDGET_KEYS = Object.freeze({
  ROUTER: 'router',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  SMS: 'sms_received',
  LOST: 'connection_lost',
  RESTORED: 'connection_restored',
});

export const HUB_TIMINGS = {
  // A refused password is tried again this late, not at every reading: each
  // try is a failed login in the router, and a few lock it. A new
  // configuration or "Test the connection" tries at once.
  authRetryMs: 60 * 60_000,
  // A locked login: tried again this late.
  lockedRetryMs: 10 * 60_000,
  // Someone is logged in to the web interface: tried again this late.
  sessionsRetryMs: 2 * 60_000,
  // The SMS list is read at least this often: a firmware without unread
  // count, or a message read in the web interface while another arrived.
  smsListMs: 5 * 60_000,
  // An unchanged value is published again this often, so Gladys never shows
  // it as "no recent value".
  heartbeatMs: 6 * 60 * 60_000,
};

// Messages listed per check, and scene events fired per reading at most.
const SMS_PAGE = 20;
const MAX_SMS_EVENTS = 10;
// Five parts of UCS-2 text, the cap of several ZTE pages.
export const MAX_SMS_LENGTH = 335;
// The core refuses a scene-event string longer than this.
const MAX_EVENT_TEXT = 1000;

const sessionSignature = (config) =>
  JSON.stringify([config.host, config.port, config.secure, config.password]);

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// Capability flags of the router, set once a value has been read.
const FLAGS = ['hasBars', 'hasLteRsrp', 'hasLteRsrq', 'hasLteSinr'];
const NR_FLAGS = ['hasNrRsrp', 'hasNrRsrq', 'hasNrSinr'];

export class ZteHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} [options.seams] { request, timeoutMs, sleep } network seams (tests)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, seams = {}, timers = true, timings, now }) {
    this.gladys = gladys;
    this.seams = seams;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.signature = null;
    this.router = null;
    this.resetReading();
    /** Last value published per feature external id: { key, at }. */
    this.published = new Map();
    this.transports = new Map();
    this.connection = null;
    this.discoveryKey = null;
    this.pollTimer = null;
    this.polling = null;
    /** One conversation with the router at a time (readings, SMS sending). */
    this.lock = Promise.resolve();
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  /** Forget what was read from the router (a new router, a new password). */
  resetReading() {
    this.snapshot = { reachable: null, error: null, reading: null };
    this.downSince = null;
    /** Highest SMS id seen: null until the first listing (no event for old messages). */
    this.smsBaseline = null;
    this.lastUnread = null;
    this.smsListedAt = 0;
    /** A listing returned bodies that are not UTF-16 text (an encrypting firmware). */
    this.smsEncrypted = false;
    this.retryAfter = 0;
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (router connected, lost, back, mobile data
  // lost and back, an SMS sent by a scene). A problem that repeats every
  // reading is logged once, then at debug until it clears. Never the password,
  // its hash, the nonces, the AD, a phone number nor an SMS text.

  problem(key, message, level = 'warn') {
    if (this.warned.has(key)) {
      logger.debug(message);
      return;
    }
    this.warned.add(key);
    logger[level](message);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  start(config) {
    return this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transports.clear();
    this.connection = null;
    this.discoveryKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const signature = sessionSignature(config);
    if (signature !== this.signature) {
      this.signature = signature;
      await this.polling?.catch(() => {});
      this.client = null;
      if (previous?.host !== config.host) {
        this.router = null;
      }
      this.resetReading();
      this.warned.clear();
    }
    // Saving the configuration tries at once, even after a refused password.
    this.retryAfter = 0;
    // The names may have changed.
    this.discoveryKey = null;
    await this.pollAll();
    this.schedulePoll();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.polling?.catch(() => {});
    await this.lock.catch(() => {});
  }

  ready() {
    return Boolean(this.config?.host && this.config.password);
  }

  clientFor() {
    this.client ??= new ZteClient({
      host: this.config.host,
      port: this.config.port,
      secure: this.config.secure,
      password: this.config.password,
      request: this.seams.request,
      timeoutMs: this.seams.timeoutMs,
      sleep: this.seams.sleep,
      now: () => this.now(),
    });
    return this.client;
  }

  /** Run `fn` alone with the router. */
  exclusive(fn) {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => {});
    return run;
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.ready()) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', `Reading failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  // --- Reading the router ------------------------------------------------------

  /** One reading; concurrent calls share it. */
  pollAll() {
    this.polling ??= this.exclusive(() => this.poll()).finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** Gladys asks for a refresh (onPoll): only when the timer does not run. */
  async pollDevice() {
    if (!this.timersEnabled || !this.pollTimer) {
      await this.pollAll();
    }
  }

  async poll() {
    if (!this.ready()) {
      await this.publishConnectionStatus();
      return;
    }
    if (this.now() < this.retryAfter) {
      return;
    }
    let result;
    try {
      const client = this.clientFor();
      result = await client.session(async () => {
        const values = await client.read();
        const reading = parseReading(values);
        // The identity is read at the start and after each outage (another
        // router may stand at the same address).
        // A failed request leaves the identity as it is (undefined).
        const imei =
          this.router && this.snapshot.reachable
            ? undefined
            : await client.readImei().catch(() => undefined);
        const messages = this.needsListing(reading)
          ? await client.readMessages(SMS_PAGE).catch((err) => {
              this.problem('sms-list', `SMS list not readable: ${err.message}`);
              return null;
            })
          : null;
        return { reading, imei, messages, versions: client.versions };
      });
    } catch (err) {
      if (!(err instanceof ZteError)) {
        throw err;
      }
      await this.applyFailure(err);
      return;
    }
    await this.applyReading(result);
  }

  /**
   * The SMS list is read at the start, when the unread count changes, and at
   * least every few minutes (ids, not the count, decide what is new).
   */
  needsListing(reading) {
    return (
      this.smsBaseline === null ||
      reading.unreadSms !== this.lastUnread ||
      this.now() - this.smsListedAt >= this.timings.smsListMs
    );
  }

  label() {
    return this.router ? routerName(this.router) : 'Router';
  }

  async applyFailure(err) {
    const wasError = this.snapshot.error?.kind;
    const wasReachable = this.snapshot.reachable;
    this.snapshot.error = { kind: err.kind, message: err.message };
    this.snapshot.reachable = false;
    // One warning when the problem starts (or changes), not one per reading.
    if (wasError !== err.kind) {
      logger.warn(`${this.label()}: ${err.message}`);
    } else {
      logger.debug(`${this.label()}: ${err.message} (again)`);
    }
    const retry = {
      [ERROR_KINDS.AUTH]: this.timings.authRetryMs,
      [ERROR_KINDS.LOCKED]: this.timings.lockedRetryMs,
      [ERROR_KINDS.SESSIONS]: this.timings.sessionsRetryMs,
    }[err.kind];
    if (retry) {
      this.retryAfter = this.now() + retry;
    }
    // The versions (and the identity) are read again at the next login.
    if (this.client) {
      this.client.versions = null;
    }
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (wasReachable !== false) {
      this.refreshWidgets();
    }
  }

  identify({ imei, versions }) {
    if (this.router && imei === undefined) {
      return;
    }
    // An IMEI id is never replaced by an address id (a firmware hiding it
    // for one reading must not create a second device).
    const id =
      imei ??
      (this.router && !this.router.id.startsWith('host-')
        ? this.router.id
        : `host-${slugify(this.config.host)}`);
    const same = this.router?.id === id;
    if (this.router && !same) {
      // Another router at the same address: start over.
      this.resetReading();
    }
    const flags = Object.fromEntries(
      [...FLAGS, ...NR_FLAGS, 'hasOperator', 'hasConnection', 'hasData', 'hasSms'].map((flag) => [
        flag,
        same ? this.router[flag] : false,
      ]),
    );
    this.router = {
      ...flags,
      id,
      host: this.config.host,
      model: modelOf(versions ?? {}),
      firmware: versions?.wa_inner_version || versions?.cr_version || null,
    };
  }

  async applyReading(result) {
    if (!this.router && result.imei === undefined) {
      // The IMEI request failed on the first reading (a router still
      // booting): no identity yet, rather than an address id that would
      // become a second device once the IMEI answers. Tried again next time.
      this.problem('identity', `${this.label()}: identity not readable yet`);
      return;
    }
    this.resolved('identity');
    const { reading } = result;
    const now = this.now();
    this.identify(result);
    if (this.snapshot.error) {
      logger.info(`${this.label()}: connection restored`);
    } else if (this.snapshot.reachable !== true) {
      logger.info(`${this.label()}: connected (firmware ${this.router.firmware ?? '?'})`);
    }
    const before = this.snapshot.reading;
    // A transitional state (ppp_connecting…) keeps the last known connection.
    if (reading.connected === null && before) {
      reading.connected = before.connected;
    }
    this.snapshot = { reachable: true, error: null, reading };
    this.retryAfter = 0;

    const router = this.router;
    const seen = (flag, value) => {
      if (value !== null && value !== undefined) {
        router[flag] = true;
      }
    };
    seen('hasBars', reading.bars);
    seen('hasLteRsrp', reading.lte.rsrp);
    seen('hasLteRsrq', reading.lte.rsrq);
    seen('hasLteSinr', reading.lte.sinr);
    seen('hasNrRsrp', reading.nr.rsrp);
    seen('hasNrRsrq', reading.nr.rsrq);
    seen('hasNrSinr', reading.nr.sinr);
    seen('hasOperator', reading.operator);
    seen('hasConnection', reading.connected);
    seen('hasData', reading.monthlyBytes);
    seen('hasSms', reading.unreadSms);

    const widgetChanged =
      !before ||
      before.connected !== reading.connected ||
      before.unreadSms !== reading.unreadSms ||
      before.generation !== reading.generation;

    await this.applyConnection(before, reading, now);
    await this.applyMessages(result.messages);
    this.lastUnread = reading.unreadSms;

    await this.publishDevices();
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (widgetChanged) {
      this.gladys.requestWidgetRefresh(WIDGET_KEYS.ROUTER);
    }
  }

  /** Mobile data lost / restored: one event each, never on the first reading. */
  async applyConnection(before, reading, now) {
    if (reading.connected === null) {
      return;
    }
    if (!before || before.connected === null) {
      if (!reading.connected) {
        this.downSince = now;
      }
      return;
    }
    if (before.connected && !reading.connected) {
      this.downSince = now;
      logger.info(`${this.label()}: mobile data disconnected`);
      await this.fire(TRIGGERS.LOST, { network_type: before.generation ?? '' });
    } else if (!before.connected && reading.connected) {
      const minutes = Math.round((now - (this.downSince ?? now)) / 60_000);
      this.downSince = null;
      logger.info(`${this.label()}: mobile data back after ${minutes} min`);
      await this.fire(TRIGGERS.RESTORED, {
        network_type: reading.generation ?? '',
        down_minutes: minutes,
      });
    }
  }

  /** "SMS received" for the messages newer than the last one seen. */
  async applyMessages(list) {
    if (list === null || list === undefined) {
      return;
    }
    this.resolved('sms-list');
    this.smsListedAt = this.now();
    const messages = parseMessages(list);
    if (messages.some((message) => message.encrypted)) {
      this.smsEncrypted = true;
    }
    const highest = messages.reduce((max, message) => Math.max(max, message.id), 0);
    if (this.smsBaseline === null) {
      // The first listing: what is already there is no news.
      this.smsBaseline = highest;
      return;
    }
    const fresh = messages
      .filter((message) => message.id > this.smsBaseline)
      .sort((a, b) => a.id - b.id)
      .slice(-MAX_SMS_EVENTS);
    this.smsBaseline = Math.max(this.smsBaseline, highest);
    for (const message of fresh) {
      // Neither the number nor the text is logged.
      logger.debug(`SMS received (id ${message.id})`);
      await this.fire(TRIGGERS.SMS, {
        sender: message.sender,
        text: (message.text ?? '').slice(0, MAX_EVENT_TEXT),
        date: message.date,
      });
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Devices -------------------------------------------------------------------

  /** The router devices the user added to Gladys. */
  createdDevices() {
    return (this.gladys.devices ?? []).filter(
      (device) => parseRouterId(this.gladys, device.external_id) !== null,
    );
  }

  async publishDevices({ force = false } = {}) {
    if (!this.router) {
      return;
    }
    const devices = [buildRouterDevice(this.gladys, this.router, this.config.language)];
    const key = JSON.stringify(devices);
    if (!force && key === this.discoveryKey) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discoveryKey = key;
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the router, publish again. */
  async rediscover() {
    await this.pollAll();
    await this.publishDevices({ force: true });
  }

  /** The user added a device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    for (const feature of device.features ?? []) {
      this.published.delete(feature.external_id);
    }
    await this.publishStates();
    this.refreshWidgets();
  }

  // --- Publishing to Gladys ------------------------------------------------------------

  /** Every value to publish: { externalId, value }. */
  stateEntries() {
    const entries = [];
    if (!this.router || !this.snapshot.reachable || !this.snapshot.reading) {
      return entries;
    }
    const ids = routerIds(this.gladys, this.router.id);
    const add = (key, value) => {
      if (value !== null && value !== undefined) {
        entries.push({ externalId: ids.feature(key), value });
      }
    };
    const r = this.snapshot.reading;
    add(FEATURE_KEYS.BARS, r.bars);
    add(FEATURE_KEYS.RSRP, r.lte.rsrp);
    add(FEATURE_KEYS.RSRQ, r.lte.rsrq);
    add(FEATURE_KEYS.SINR, r.lte.sinr);
    add(FEATURE_KEYS.NR_RSRP, r.nr.rsrp);
    add(FEATURE_KEYS.NR_RSRQ, r.nr.rsrq);
    add(FEATURE_KEYS.NR_SINR, r.nr.sinr);
    add(FEATURE_KEYS.NETWORK, { text: r.generation ?? names(this.config.language).noService });
    add(FEATURE_KEYS.OPERATOR, r.operator ? { text: r.operator } : null);
    add(FEATURE_KEYS.CONNECTED, r.connected === null ? null : r.connected ? 1 : 0);
    add(FEATURE_KEYS.DATA, r.monthlyBytes === null ? null : round(r.monthlyBytes / 1e9, 2));
    add(FEATURE_KEYS.SMS, r.unreadSms);
    return entries;
  }

  /** Publish the values that changed (or whose heartbeat is due), for the added devices only. */
  async publishStates() {
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const now = this.now();
    const keyOf = (value) => (typeof value === 'object' ? `text:${value.text}` : value);
    const due = this.stateEntries().filter(({ externalId, value }) => {
      if (!created.has(externalId)) {
        return false; // Gladys would drop it, and count it in its quota
      }
      const last = this.published.get(externalId);
      return !last || last.key !== keyOf(value) || now - last.at >= this.timings.heartbeatMs;
    });
    if (due.length === 0) {
      return;
    }
    try {
      await this.gladys.publishStates(
        due.map(({ externalId, value }) =>
          typeof value === 'object'
            ? { device_feature_external_id: externalId, text: value.text }
            : { device_feature_external_id: externalId, state: value },
        ),
      );
      for (const { externalId, value } of due) {
        this.published.set(externalId, { key: keyOf(value), at: now });
      }
      this.resolved('states');
    } catch (err) {
      this.problem('states', `States refused by Gladys: ${err.message}`);
    }
  }

  async publishTransports() {
    if (this.snapshot.reachable === null || !this.router) {
      return;
    }
    const transport = this.snapshot.reachable
      ? DEVICE_TRANSPORTS.LOCAL
      : DEVICE_TRANSPORTS.UNREACHABLE;
    const id = routerIds(this.gladys, this.router.id).device;
    if (this.transports.get(id) === transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([{ external_id: id, transport }]);
      this.transports.set(id, transport);
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The text of a configuration that cannot work yet, or null. */
  missingConfig() {
    if (!this.config.host) {
      return this.config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost;
    }
    if (!this.config.password) {
      return CONNECTION_TEXT.noPassword;
    }
    return null;
  }

  /** The status under the integration name. */
  connectionStatus() {
    const missing = this.missingConfig();
    if (missing) {
      return { connected: false, message: missing };
    }
    if (this.snapshot.error) {
      return { connected: false, message: errorMessage(this.snapshot.error.kind) };
    }
    if (this.snapshot.reachable) {
      return { connected: true };
    }
    return { connected: false, message: CONNECTION_TEXT.connecting };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Commands --------------------------------------------------------------------------

  /**
   * Send an SMS (scene action). Throws an ActionFailure.
   * @returns {Promise<'sent'|'pending'>}
   */
  async sendSms(rawNumber, rawMessage) {
    if (!this.config?.allowSms) {
      throw new ActionFailure(SMS_TEXT.disabled);
    }
    const missing = this.missingConfig();
    if (missing) {
      throw new ActionFailure(missing);
    }
    const number = String(rawNumber ?? '').replace(/[\s.()-]/g, '');
    if (!/^\+?\d{3,20}$/.test(number)) {
      throw new ActionFailure(SMS_TEXT.badNumber);
    }
    const message = String(rawMessage ?? '').trim();
    if (!message) {
      throw new ActionFailure(SMS_TEXT.noMessage);
    }
    if (message.length > MAX_SMS_LENGTH) {
      throw new ActionFailure(SMS_TEXT.tooLong);
    }
    if (this.smsEncrypted) {
      throw new ActionFailure(SMS_TEXT.encrypted);
    }
    // The waits after a refused password or a lock hold for the sending too:
    // each login try counts in the router's lock.
    const waiting = this.snapshot.error?.kind;
    if (
      [ERROR_KINDS.AUTH, ERROR_KINDS.LOCKED, ERROR_KINDS.SESSIONS].includes(waiting) &&
      this.now() < this.retryAfter
    ) {
      throw new ActionFailure(errorMessage(waiting));
    }
    try {
      const client = this.clientFor();
      const status = await this.exclusive(async () => {
        try {
          return await client.session(() =>
            client.sendSms(number, message, { now: new Date(this.now()) }),
          );
        } catch (err) {
          // Inside the lock: no reading talks to the router meanwhile.
          if (
            err instanceof ZteError &&
            [ERROR_KINDS.AUTH, ERROR_KINDS.LOCKED, ERROR_KINDS.SESSIONS].includes(err.kind)
          ) {
            await this.applyFailure(err);
          }
          throw err;
        }
      });
      // One line per user action; neither the number nor the text.
      logger.info(`${this.label()}: SMS ${status === 'sent' ? 'sent' : 'handed to the router'}`);
      return status;
    } catch (err) {
      logger.warn(`SMS sending failed: ${err.message}`);
      throw new ActionFailure(
        errorMessage(err instanceof ZteError ? err.kind : ERROR_KINDS.PROTOCOL),
      );
    }
  }

  // --- Reports ---------------------------------------------------------------------------

  /** "Test the connection": read the router now, whatever the wait after an error. */
  async testConnection() {
    this.retryAfter = 0;
    await this.pollAll();
    if (!this.ready() || !this.snapshot.reachable) {
      throw new ActionFailure(
        this.connectionStatus().message ?? errorMessage(ERROR_KINDS.UNREACHABLE),
      );
    }
    const message = {};
    for (const language of Object.keys(REPORT_TEXT)) {
      message[language] = this.report(language);
    }
    return message;
  }

  report(language) {
    const text = REPORT_TEXT[language];
    const r = this.snapshot.reading;
    const dash = (value) => (value === null || value === undefined ? '–' : value);
    const rsrp = r.nr.rsrp ?? r.lte.rsrp;
    const sinr = r.nr.sinr ?? r.lte.sinr;
    const lines = [
      text.connected(routerName(this.router), this.router.firmware ?? '?'),
      text.network(r.generation ?? names(language).noService, r.operator),
      text.signal(dash(r.bars), dash(rsrp), dash(sinr)),
    ];
    if (r.connected !== null) {
      lines.push(r.connected ? text.dataOn : text.dataOff);
    }
    if (r.unreadSms !== null) {
      lines.push(text.sms(r.unreadSms));
    }
    lines.push(this.config.allowSms ? text.smsOn : text.smsOff);
    return lines.join('\n').slice(0, 2000);
  }
}
