// -----------------------------------------------------------------------------
// The Gladys device of the integration: the router, with the category/type
// couples of the core table (see test/gladys-rules.test.js):
//
//   - signal: bars (0-5), RSRP, RSRQ and SINR of the 4G cell, and of the 5G
//     cell when the router exposes them (signal/integer: the front knows no
//     dBm unit, so the unit is in the name);
//   - network: type (5G, 5G NSA, 4G+, 4G, 3G, 2G, no service) and operator
//     (text/text);
//   - mobile data connection (input/binary, 1 connected);
//   - data of the month, received + sent, as the router counts it (data/size,
//     GB);
//   - unread SMS (counter-sensor/integer).
//
// A feature appears once the router has given its value at least once:
// a 4G router never shows empty 5G features. Nothing is controllable as a
// device feature: the SMS sending is a scene action, off by default.
//
// Identity (external id, permanent): the IMEI of the router, else the address
// typed in the configuration (firmwares that hide the IMEI).
//
// The device is published with should_poll: false: the integration reads the
// router on its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'router';

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  BARS: 'signal_bars',
  RSRP: 'lte_rsrp',
  RSRQ: 'lte_rsrq',
  SINR: 'lte_sinr',
  NR_RSRP: 'nr_rsrp',
  NR_RSRQ: 'nr_rsrq',
  NR_SINR: 'nr_sinr',
  NETWORK: 'network_type',
  OPERATOR: 'operator',
  CONNECTED: 'connected',
  DATA: 'monthly_data',
  SMS: 'unread_sms',
});

// Feature names and the "no service" network type, in the language chosen in
// the configuration (Gladys does not tell a device integration the user's
// language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.BARS]: 'Signal bars',
    [FEATURE_KEYS.RSRP]: '4G RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: '4G RSRQ (dB)',
    [FEATURE_KEYS.SINR]: '4G SINR (dB)',
    [FEATURE_KEYS.NR_RSRP]: '5G RSRP (dBm)',
    [FEATURE_KEYS.NR_RSRQ]: '5G RSRQ (dB)',
    [FEATURE_KEYS.NR_SINR]: '5G SINR (dB)',
    [FEATURE_KEYS.NETWORK]: 'Network type',
    [FEATURE_KEYS.OPERATOR]: 'Operator',
    [FEATURE_KEYS.CONNECTED]: 'Mobile data connected',
    [FEATURE_KEYS.DATA]: 'Data this month',
    [FEATURE_KEYS.SMS]: 'Unread SMS',
    noService: 'No service',
  },
  fr: {
    [FEATURE_KEYS.BARS]: 'Barres de signal',
    [FEATURE_KEYS.RSRP]: 'RSRP 4G (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ 4G (dB)',
    [FEATURE_KEYS.SINR]: 'SINR 4G (dB)',
    [FEATURE_KEYS.NR_RSRP]: 'RSRP 5G (dBm)',
    [FEATURE_KEYS.NR_RSRQ]: 'RSRQ 5G (dB)',
    [FEATURE_KEYS.NR_SINR]: 'SINR 5G (dB)',
    [FEATURE_KEYS.NETWORK]: 'Type de réseau',
    [FEATURE_KEYS.OPERATOR]: 'Opérateur',
    [FEATURE_KEYS.CONNECTED]: 'Données mobiles connectées',
    [FEATURE_KEYS.DATA]: 'Données du mois',
    [FEATURE_KEYS.SMS]: 'SMS non lus',
    noService: 'Pas de service',
  },
  de: {
    [FEATURE_KEYS.BARS]: 'Signalbalken',
    [FEATURE_KEYS.RSRP]: '4G-RSRP (dBm)',
    [FEATURE_KEYS.RSRQ]: '4G-RSRQ (dB)',
    [FEATURE_KEYS.SINR]: '4G-SINR (dB)',
    [FEATURE_KEYS.NR_RSRP]: '5G-RSRP (dBm)',
    [FEATURE_KEYS.NR_RSRQ]: '5G-RSRQ (dB)',
    [FEATURE_KEYS.NR_SINR]: '5G-SINR (dB)',
    [FEATURE_KEYS.NETWORK]: 'Netztyp',
    [FEATURE_KEYS.OPERATOR]: 'Netzbetreiber',
    [FEATURE_KEYS.CONNECTED]: 'Mobile Daten verbunden',
    [FEATURE_KEYS.DATA]: 'Daten diesen Monat',
    [FEATURE_KEYS.SMS]: 'Ungelesene SMS',
    noService: 'Kein Netz',
  },
  es: {
    [FEATURE_KEYS.BARS]: 'Barras de señal',
    [FEATURE_KEYS.RSRP]: 'RSRP 4G (dBm)',
    [FEATURE_KEYS.RSRQ]: 'RSRQ 4G (dB)',
    [FEATURE_KEYS.SINR]: 'SINR 4G (dB)',
    [FEATURE_KEYS.NR_RSRP]: 'RSRP 5G (dBm)',
    [FEATURE_KEYS.NR_RSRQ]: 'RSRQ 5G (dB)',
    [FEATURE_KEYS.NR_SINR]: 'SINR 5G (dB)',
    [FEATURE_KEYS.NETWORK]: 'Tipo de red',
    [FEATURE_KEYS.OPERATOR]: 'Operador',
    [FEATURE_KEYS.CONNECTED]: 'Datos móviles conectados',
    [FEATURE_KEYS.DATA]: 'Datos de este mes',
    [FEATURE_KEYS.SMS]: 'SMS no leídos',
    noService: 'Sin servicio',
  },
};

export const names = (language) => NAMES[language] ?? NAMES.en;

// Display bounds (the core never applies them on write), wider than the
// 3GPP ranges of src/zte/model.js so a value read never falls outside.
export const BOUNDS = Object.freeze({
  [FEATURE_KEYS.BARS]: [0, 5],
  [FEATURE_KEYS.RSRP]: [-160, -30],
  [FEATURE_KEYS.RSRQ]: [-45, 20],
  [FEATURE_KEYS.SINR]: [-25, 40],
  [FEATURE_KEYS.NR_RSRP]: [-160, -30],
  [FEATURE_KEYS.NR_RSRQ]: [-45, 20],
  [FEATURE_KEYS.NR_SINR]: [-25, 40],
  [FEATURE_KEYS.DATA]: [0, 1_000_000],
  [FEATURE_KEYS.SMS]: [0, 100_000],
});

// The capability flag of the router (src/hub.js) each feature waits for.
const FEATURES = [
  [FEATURE_KEYS.BARS, 'hasBars', 'signal'],
  [FEATURE_KEYS.RSRP, 'hasLteRsrp', 'signal'],
  [FEATURE_KEYS.RSRQ, 'hasLteRsrq', 'signal'],
  [FEATURE_KEYS.SINR, 'hasLteSinr', 'signal'],
  [FEATURE_KEYS.NR_RSRP, 'hasNrRsrp', 'signal'],
  [FEATURE_KEYS.NR_RSRQ, 'hasNrRsrq', 'signal'],
  [FEATURE_KEYS.NR_SINR, 'hasNrSinr', 'signal'],
  [FEATURE_KEYS.NETWORK, null, 'text'],
  [FEATURE_KEYS.OPERATOR, 'hasOperator', 'text'],
  [FEATURE_KEYS.CONNECTED, 'hasConnection', 'binary'],
  [FEATURE_KEYS.DATA, 'hasData', 'data'],
  [FEATURE_KEYS.SMS, 'hasSms', 'counter'],
];

const sensor = (definition) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...definition,
});

const definitions = {
  signal: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.SIGNAL,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  text: () =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.TEXT,
      type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
      min: 0,
      max: 0,
    }),
  binary: () =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.INPUT,
      type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
      min: 0,
      max: 1,
    }),
  data: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.DATA,
      type: DEVICE_FEATURE_TYPES.DATA.SIZE,
      unit: DEVICE_FEATURE_UNITS.GIGABYTE,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
  counter: (key) =>
    sensor({
      category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      min: BOUNDS[key][0],
      max: BOUNDS[key][1],
    }),
};

/** A text usable in an external id: lowercase letters, digits and dashes. */
export function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const routerIds = (gladys, routerId) => gladys.externalIds(DEVICE_TYPE, routerId);

/** The platform id of an external id of the integration, or null. */
export function parseRouterId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  return externalId.startsWith(prefix) && externalId.length > prefix.length
    ? externalId.slice(prefix.length)
    : null;
}

/** "ZTE MC801A", from the model the router gives. */
export function routerName(router) {
  const model = router?.model;
  if (!model) {
    return 'ZTE router';
  }
  return (/^zte\b/i.test(model) ? model : `ZTE ${model}`).slice(0, 60);
}

/** The features of the router device. */
export function routerFeatures(gladys, router, language) {
  const ids = routerIds(gladys, router.id);
  const n = names(language);
  return FEATURES.filter(([, flag]) => flag === null || router[flag]).map(([key, , kind]) => ({
    ...definitions[kind](key),
    name: n[key],
    external_id: ids.feature(key),
  }));
}

/** The discovery payload of the router. */
export function buildRouterDevice(gladys, router, language) {
  return {
    name: routerName(router),
    external_id: routerIds(gladys, router.id).device,
    model: router.model ?? undefined,
    should_poll: false,
    params: [
      { name: 'ROUTER_ADDRESS', value: router.host },
      ...(router.firmware ? [{ name: 'FIRMWARE', value: router.firmware }] : []),
    ],
    features: routerFeatures(gladys, router, language),
  };
}
