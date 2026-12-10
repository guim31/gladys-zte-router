// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `router`, the state of
// the mobile connection at a glance: signal bars, data of the month, unread
// SMS, then a status list (mobile data, network and operator, RSRP and SINR).
// Every block but the mobile data line has a setting to hide it.
//
// Every figure is sent as a value, not bound to a device feature: the widget
// works before the device is added to Gladys. Budget of the core: 8
// components, 2 texts. (Adapted from guim31/gladys-sagemcom.)
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { names, routerName } from './devices.js';
import { WIDGET_KEYS } from './hub.js';
import { ERROR_KINDS } from './zte/errors.js';
import { ERROR_TEXT, pick } from './texts.js';

export const TEXT = {
  waiting: {
    en: 'Waiting for the first reading of the router…',
    fr: 'En attente de la première lecture du routeur…',
    de: 'Warte auf die erste Abfrage des Routers…',
    es: 'Esperando la primera lectura del router…',
  },
  signal: { en: 'Signal', fr: 'Signal', de: 'Signal', es: 'Señal' },
  data: { en: 'This month', fr: 'Ce mois-ci', de: 'Diesen Monat', es: 'Este mes' },
  sms: { en: 'Unread SMS', fr: 'SMS non lus', de: 'Ungelesene SMS', es: 'SMS no leídos' },
  mobileData: {
    en: 'Mobile data',
    fr: 'Données mobiles',
    de: 'Mobile Daten',
    es: 'Datos móviles',
  },
  network: { en: 'Network', fr: 'Réseau', de: 'Netz', es: 'Red' },
  quality: { en: 'RSRP · SINR', fr: 'RSRP · SINR', de: 'RSRP · SINR', es: 'RSRP · SINR' },
  connected: { en: 'Connected', fr: 'Connectées', de: 'Verbunden', es: 'Conectados' },
  disconnected: {
    en: 'Disconnected',
    fr: 'Déconnectées',
    de: 'Getrennt',
    es: 'Desconectados',
  },
  unreachable: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
  error: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
};

const t = (table, language) => pick(table, language);
export const fit = (value, max) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
const shown = (value) => value !== false && value !== 'false';

function message(table, language, ttl = 300) {
  return {
    ttl_seconds: ttl,
    components: [{ type: 'text', variant: 'body', text: t(table, language) }],
  };
}

const ttlOf = (hub) => Math.max(10, Math.min(3600, Math.round(hub.config.pollIntervalMs / 1000)));

/** The colour of the signal bars. */
function barsColor(bars) {
  if (bars >= 4) {
    return WIDGET_COLORS.SUCCESS;
  }
  if (bars >= 2) {
    return WIDGET_COLORS.WARNING;
  }
  return WIDGET_COLORS.DANGER;
}

async function getRouter(hub, { settings = {}, language = 'en' }) {
  const missing = hub.missingConfig();
  if (missing) {
    return message(missing, language);
  }
  if (!hub.router || hub.snapshot.reachable === null) {
    return message(TEXT.waiting, language, 30);
  }
  if (!hub.snapshot.reachable) {
    const kind = hub.snapshot.error?.kind ?? ERROR_KINDS.UNREACHABLE;
    return {
      ttl_seconds: ttlOf(hub),
      components: [
        { type: 'text', variant: 'body', text: fit(pick(ERROR_TEXT[kind], language), 300) },
        {
          type: 'status',
          items: [
            {
              label: fit(routerName(hub.router), 40),
              icon: 'alert-triangle',
              value: t(kind === ERROR_KINDS.UNREACHABLE ? TEXT.unreachable : TEXT.error, language),
              color: WIDGET_COLORS.DANGER,
            },
          ],
        },
      ],
    };
  }

  const r = hub.snapshot.reading;
  const components = [];
  const showSignal = shown(settings.show_signal);
  if (showSignal && r.bars !== null) {
    components.push({
      type: 'value',
      value: r.bars,
      unit: '/ 5',
      label: t(TEXT.signal, language),
      icon: 'bar-chart-2',
      color: barsColor(r.bars),
    });
  }
  if (shown(settings.show_data) && r.monthlyBytes !== null) {
    components.push({
      type: 'value',
      value: (r.monthlyBytes / 1e9).toFixed(r.monthlyBytes >= 1e11 ? 0 : 1),
      unit: 'GB',
      label: t(TEXT.data, language),
      icon: 'database',
      color: WIDGET_COLORS.PRIMARY,
    });
  }
  if (shown(settings.show_sms) && r.unreadSms !== null) {
    components.push({
      type: 'value',
      value: r.unreadSms,
      label: t(TEXT.sms, language),
      icon: 'message-square',
      color: r.unreadSms > 0 ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    });
  }

  const items = [];
  if (r.connected !== null) {
    items.push({
      label: t(TEXT.mobileData, language),
      icon: r.connected ? 'globe' : 'x-circle',
      value: t(r.connected ? TEXT.connected : TEXT.disconnected, language),
      color: r.connected ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
    });
  }
  if (shown(settings.show_network)) {
    const generation = r.generation ?? names(language).noService;
    items.push({
      label: t(TEXT.network, language),
      icon: 'radio',
      value: fit(r.operator ? `${generation} · ${r.operator}` : generation, 40),
      color: r.generation ? WIDGET_COLORS.NEUTRAL : WIDGET_COLORS.DANGER,
    });
  }
  const rsrp = r.nr.rsrp ?? r.lte.rsrp;
  const sinr = r.nr.sinr ?? r.lte.sinr;
  if (showSignal && rsrp !== null) {
    items.push({
      label: t(TEXT.quality, language),
      icon: 'activity',
      value: `${rsrp} dBm${sinr === null ? '' : ` · ${sinr} dB`}`,
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (items.length) {
    components.push({ type: 'status', items });
  }
  return { ttl_seconds: ttlOf(hub), components };
}

async function actRouter(_hub, { actionKey }) {
  throw new Error(`Unknown action ${actionKey}`);
}

export const WIDGETS = {
  [WIDGET_KEYS.ROUTER]: { get: getRouter, action: actRouter },
};
