// -----------------------------------------------------------------------------
// What the goform values mean: the model of the router, its signal (RSRP,
// RSRQ, SINR, bars), its operator, the generation of its network, its data
// connection, the data of the month and the SMS. Every value arrives as a
// string, often empty (a key the firmware does not know, or a protected key
// read without a session): an empty or implausible value becomes null, never
// 0, so Gladys is never told a wrong figure.
// -----------------------------------------------------------------------------

/** "-95", "-95.0", "12,5" → a finite number, or null. */
export function toNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().replace(',', '.');
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) {
    return null;
  }
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** A number within plausible bounds, rounded: null otherwise. */
function within(value, min, max) {
  const number = toNumber(value);
  if (number === null || number < min || number > max) {
    return null;
  }
  return Math.round(number);
}

// Plausible ranges of the 3GPP measurements (TS 36.133 / 38.133), with margin.
export const RANGES = Object.freeze({
  rsrp: [-156, -31],
  rsrq: [-43, 20],
  sinr: [-23, 40],
  bars: [0, 5],
});

/**
 * UTF-16 hexadecimal (4 digits per code unit, the way ZTE stores SMS bodies
 * and the SPN): decoded text, or null when the value is not such text (an
 * encrypted body of a recent firmware, plain text).
 */
export function decodeUcs2Hex(value) {
  const raw = text(value);
  if (raw === '' || !/^(?:[0-9A-Fa-f]{4})+$/.test(raw)) {
    return null;
  }
  const bytes = Buffer.from(raw, 'hex');
  bytes.swap16();
  // NUL padding and control characters are dropped, as the router's page does.
  // eslint-disable-next-line no-control-regex
  return bytes.toString('utf16le').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}

/** The other way, for SEND_SMS: uppercase UTF-16 hexadecimal. */
export function encodeUcs2Hex(value) {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    out += value.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return out;
}

/**
 * The model name: `model_name` when the firmware gives it, else the model
 * found in the firmware version ("BD_MC801AV1.0.0B09" → "MC801A").
 */
export function modelOf(versions) {
  const named = text(versions.model_name);
  if (named) {
    return named.slice(0, 40);
  }
  for (const key of ['wa_inner_version', 'hardware_version', 'cr_version']) {
    const found = text(versions[key]).match(/(M[CFU]\d{2,4}[A-Z]?\d?)(?=V\d|[_\s-]|$)/i);
    if (found) {
      return found[1].toUpperCase();
    }
  }
  return null;
}

// network_type → generation. The firmwares spell them many ways.
const GENERATIONS = [
  { label: '5G NSA', match: /^(ENDC|EN-DC|LTE[-_ ]?NSA|NR[-_ ]?NSA|NSA)$/i },
  { label: '5G', match: /^(SA|NR|NR5G|NR[-_ ]?SA|5G|5G[-_ ]?SA)$/i },
  { label: '4G+', match: /^(LTE[-_ ]?CA|LTE[-_ ]?A|LTE\+|4G\+)$/i },
  { label: '4G', match: /^(LTE|4G|E-UTRAN)$/i },
  {
    label: '3G',
    match: /^(WCDMA|UMTS|HSDPA|HSUPA|HSPA|HSPA\+|DC-HSPA\+?|HSPAP|TD-SCDMA|TDSCDMA|CDMA|EVDO|3G)$/i,
  },
  { label: '2G', match: /^(GSM|GPRS|EDGE|2G)$/i },
];

const NO_SERVICE = /^(NO[_ ]?SERVICE|LIMITED[_ ]?SERVICE|NOSERVICE|NONE|NO SIGNAL)$/i;

/**
 * The generation of the network: "5G", "5G NSA", "4G+", "4G", "3G", "2G",
 * null when there is no service, or the raw value when unknown.
 */
export function generationOf(networkType, ca) {
  const raw = text(networkType);
  if (raw === '' || NO_SERVICE.test(raw)) {
    return null;
  }
  for (const { label, match } of GENERATIONS) {
    if (match.test(raw)) {
      // A plain "LTE" with carrier aggregation active is 4G+.
      if (label === '4G' && /^ca[_ ]?activated$/i.test(text(ca))) {
        return '4G+';
      }
      return label;
    }
  }
  return raw.slice(0, 20);
}

/** The data connection: true, false, or null when the firmware says nothing. */
export function connectedOf(values) {
  for (const key of ['ppp_status', 'wan_connect_status']) {
    const raw = text(values[key]).toLowerCase();
    if (!raw) {
      continue;
    }
    // A transitional state says nothing yet: the previous value stands.
    if (/connecting$/.test(raw)) {
      return null;
    }
    // ppp_connected, ipv6_connected, ipv4_ipv6_connected, pdp_connected…
    return /connected$/.test(raw) && !/disconnected$/.test(raw);
  }
  return null;
}

/** The operator: the full name, the short name, else the SPN of the SIM. */
export function operatorOf(values) {
  for (const key of ['network_provider_fullname', 'network_provider', 'Operator']) {
    const name = text(values[key]);
    if (name) {
      return name.slice(0, 40);
    }
  }
  const spn = decodeUcs2Hex(values.spn_name_data)?.trim();
  return spn ? spn.slice(0, 40) : null;
}

/** Bytes of the month (received + sent), from the plain or the flux_ counters. */
export function monthlyBytesOf(values) {
  for (const prefix of ['', 'flux_']) {
    const rx = toNumber(values[`${prefix}monthly_rx_bytes`]);
    const tx = toNumber(values[`${prefix}monthly_tx_bytes`]);
    if (rx !== null && tx !== null && rx >= 0 && tx >= 0) {
      return rx + tx;
    }
  }
  return null;
}

/** Everything a reading gives, parsed. */
export function parseReading(values) {
  const signal = (key, range) => within(values[key], ...RANGES[range]);
  return {
    loginfo: text(values.loginfo),
    generation: generationOf(values.network_type, values.wan_lte_ca),
    networkType: text(values.network_type),
    operator: operatorOf(values),
    connected: connectedOf(values),
    bars: signal('signalbar', 'bars'),
    lte: {
      rsrp: signal('lte_rsrp', 'rsrp'),
      rsrq: signal('lte_rsrq', 'rsrq'),
      sinr: signal('lte_snr', 'sinr') ?? signal('sinr', 'sinr'),
    },
    nr: {
      rsrp: signal('Z5g_rsrp', 'rsrp'),
      rsrq: signal('Z5g_rsrq', 'rsrq'),
      sinr: signal('Z5g_SINR', 'sinr') ?? signal('Z5g_snr', 'sinr'),
    },
    monthlyBytes: monthlyBytesOf(values),
    unreadSms:
      within(values.sms_unread_num, 0, 100_000) ?? within(values.sms_dev_unread_num, 0, 100_000),
  };
}

/** ZTE's SMS time, "yy,MM,dd,HH,mm,ss,+zone" → "2026-12-10 09:30:15", or "". */
export function smsDate(raw) {
  const parts = text(raw)
    .split(/[,;]/)
    .slice(0, 6)
    .map((part) => (/^\d{1,4}$/.test(part.trim()) ? Number(part.trim()) : NaN));
  if (parts.length < 6 || parts.some(Number.isNaN)) {
    return '';
  }
  const [year, month, day, hour, minute, second] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return '';
  }
  const two = (n) => String(n).padStart(2, '0');
  return `${year < 100 ? 2000 + year : year}-${two(month)}-${two(day)} ${two(hour)}:${two(minute)}:${two(second)}`;
}

/** The time a SEND_SMS carries: "yy;MM;dd;HH;mm;ss;+h", local time. */
export function smsTime(date) {
  const two = (n) => String(n).padStart(2, '0');
  const offset = Math.trunc(-date.getTimezoneOffset() / 60);
  return [
    two(date.getFullYear() % 100),
    two(date.getMonth() + 1),
    two(date.getDate()),
    two(date.getHours()),
    two(date.getMinutes()),
    two(date.getSeconds()),
    offset >= 0 ? `+${offset}` : String(offset),
  ].join(';');
}

// ZTE's tags: 0 read, 1 unread, 2 sent, 3 not sent, 4 draft.
const RECEIVED_TAGS = new Set(['0', '1']);

/**
 * The received messages of a listing: { id, sender, text, date, unread }.
 * The text is null when the body is not UTF-16 hexadecimal (a firmware that
 * encrypts it).
 */
export function parseMessages(list) {
  if (!Array.isArray(list)) {
    return [];
  }
  const messages = [];
  for (const row of list) {
    if (!row || typeof row !== 'object') {
      continue;
    }
    const id = toNumber(row.id);
    const tag = text(row.tag) || '0';
    if (id === null || !Number.isSafeInteger(id) || id <= 0 || !RECEIVED_TAGS.has(tag)) {
      continue;
    }
    messages.push({
      id,
      sender: text(row.number).slice(0, 40),
      text: decodeUcs2Hex(row.content),
      // A body that is there but not UTF-16 hexadecimal: an encrypting firmware.
      encrypted: text(row.content) !== '' && decodeUcs2Hex(row.content) === null,
      date: smsDate(row.date),
      unread: tag === '1',
    });
  }
  return messages;
}
