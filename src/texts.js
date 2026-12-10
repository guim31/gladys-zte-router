// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the report of the configuration action, the
// errors and results of the SMS sending. Four languages, the four of the
// Gladys interface; German says "du", Spanish "usted". test/i18n.test.js
// checks every table. Brand and protocol names (ZTE, goform) stay as is.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './zte/errors.js';

/**
 * An action failure: Gladys shows the thrown message in red, the returned one
 * in green. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  noHost: {
    en: 'Enter the address of your ZTE router in the configuration.',
    fr: "Saisissez l'adresse de votre routeur ZTE dans la configuration.",
    de: 'Gib die Adresse deines ZTE-Routers in der Konfiguration ein.',
    es: 'Introduzca la dirección de su router ZTE en la configuración.',
  },
  invalidHost: {
    en: 'Address not understood (local address of the router), e.g. 192.168.0.1',
    fr: 'Adresse incomprise (adresse locale du routeur), ex. 192.168.0.1',
    de: 'Adresse nicht verstanden (lokale Adresse des Routers), z. B. 192.168.0.1',
    es: 'Dirección no válida (dirección local del router), p. ej. 192.168.0.1',
  },
  noPassword: {
    en: 'Enter the password of the web interface of the router in the configuration.',
    fr: "Saisissez le mot de passe de l'interface web du routeur dans la configuration.",
    de: 'Gib das Passwort der Weboberfläche des Routers in der Konfiguration ein.',
    es: 'Introduzca la contraseña de la interfaz web del router en la configuración.',
  },
  connecting: {
    en: 'Connecting to the router…',
    fr: 'Connexion au routeur…',
    de: 'Verbindung zum Router…',
    es: 'Conectando con el router…',
  },
};

// One short explanation per error kind (src/zte/errors.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'the router does not answer at this address',
    fr: 'le routeur ne répond pas à cette adresse',
    de: 'der Router antwortet unter dieser Adresse nicht',
    es: 'el router no responde en esta dirección',
  },
  [ERROR_KINDS.NOT_ZTE]: {
    en: 'no ZTE goform web interface at this address',
    fr: "pas d'interface web goform ZTE à cette adresse",
    de: 'keine ZTE-goform-Weboberfläche unter dieser Adresse',
    es: 'no hay interfaz web goform de ZTE en esta dirección',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'password refused by the router',
    fr: 'mot de passe refusé par le routeur',
    de: 'Passwort vom Router abgelehnt',
    es: 'contraseña rechazada por el router',
  },
  [ERROR_KINDS.LOCKED]: {
    en: 'too many failed logins: the router refuses logins for a while',
    fr: 'trop de connexions échouées : le routeur refuse les connexions un moment',
    de: 'zu viele fehlgeschlagene Anmeldungen: Der Router sperrt sie eine Weile',
    es: 'demasiados inicios de sesión fallidos: el router los bloquea un tiempo',
  },
  [ERROR_KINDS.SESSIONS]: {
    en: 'someone is logged in to the web interface: reading resumes after logout',
    fr: "quelqu'un est connecté à l'interface web : la lecture reprend après sa déconnexion",
    de: 'jemand ist an der Weboberfläche angemeldet: Das Lesen geht nach der Abmeldung weiter',
    es: 'alguien ha iniciado sesión en la interfaz web: la lectura se reanuda al cerrarla',
  },
  [ERROR_KINDS.REFUSED]: {
    en: 'the router refused the command',
    fr: 'le routeur a refusé la commande',
    de: 'der Router hat den Befehl abgelehnt',
    es: 'el router ha rechazado la orden',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'unexpected answer from the router, see the logs',
    fr: 'réponse inattendue du routeur, voir les logs',
    de: 'unerwartete Antwort des Routers, sieh in den Protokollen nach',
    es: 'respuesta inesperada del router, consulte los registros',
  },
};

// The "Test the connection" report.
export const REPORT_TEXT = {
  en: {
    connected: (name, firmware) => `Connected to ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Network: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, sinr) => `Signal: ${bars}/5 bars, RSRP ${rsrp} dBm, SINR ${sinr} dB.`,
    dataOn: 'Mobile data: connected.',
    dataOff: 'Mobile data: not connected.',
    sms: (count) => `Unread SMS: ${count}.`,
    smsOn: 'SMS sending allowed.',
    smsOff: 'SMS sending not allowed.',
  },
  fr: {
    connected: (name, firmware) => `Connecté à ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Réseau : ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, sinr) => `Signal : ${bars}/5 barres, RSRP ${rsrp} dBm, SINR ${sinr} dB.`,
    dataOn: 'Données mobiles : connectées.',
    dataOff: 'Données mobiles : non connectées.',
    sms: (count) => `SMS non lus : ${count}.`,
    smsOn: 'Envoi de SMS autorisé.',
    smsOff: 'Envoi de SMS non autorisé.',
  },
  de: {
    connected: (name, firmware) => `Verbunden mit ${name} (Firmware ${firmware}).`,
    network: (type, operator) => `Netz: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, sinr) => `Signal: ${bars}/5 Balken, RSRP ${rsrp} dBm, SINR ${sinr} dB.`,
    dataOn: 'Mobile Daten: verbunden.',
    dataOff: 'Mobile Daten: nicht verbunden.',
    sms: (count) => `Ungelesene SMS: ${count}.`,
    smsOn: 'SMS-Versand erlaubt.',
    smsOff: 'SMS-Versand nicht erlaubt.',
  },
  es: {
    connected: (name, firmware) => `Conectado a ${name} (firmware ${firmware}).`,
    network: (type, operator) => `Red: ${type}${operator ? `, ${operator}` : ''}.`,
    signal: (bars, rsrp, sinr) => `Señal: ${bars}/5 barras, RSRP ${rsrp} dBm, SINR ${sinr} dB.`,
    dataOn: 'Datos móviles: conectados.',
    dataOff: 'Datos móviles: no conectados.',
    sms: (count) => `SMS no leídos: ${count}.`,
    smsOn: 'Envío de SMS permitido.',
    smsOff: 'Envío de SMS no permitido.',
  },
};

// The SMS scene action.
export const SMS_TEXT = {
  disabled: {
    en: 'SMS sending is not allowed: tick "Allow SMS sending" in the configuration.',
    fr: "L'envoi de SMS est interdit : cochez « Autoriser l'envoi de SMS » dans la configuration.",
    de: 'SMS-Versand ist nicht erlaubt: Aktiviere „SMS-Versand erlauben“ in der Konfiguration.',
    es: 'El envío de SMS no está permitido: marque «Permitir el envío de SMS» en la configuración.',
  },
  badNumber: {
    en: 'Invalid phone number: digits only, with an optional + in front.',
    fr: 'Numéro invalide : des chiffres seulement, avec un + devant au besoin.',
    de: 'Ungültige Nummer: nur Ziffern, bei Bedarf mit einem + davor.',
    es: 'Número no válido: solo cifras, con un + delante si hace falta.',
  },
  noMessage: {
    en: 'The message is empty.',
    fr: 'Le message est vide.',
    de: 'Die Nachricht ist leer.',
    es: 'El mensaje está vacío.',
  },
  tooLong: {
    en: 'The message is too long (335 characters at most).',
    fr: 'Le message est trop long (335 caractères au plus).',
    de: 'Die Nachricht ist zu lang (höchstens 335 Zeichen).',
    es: 'El mensaje es demasiado largo (335 caracteres como máximo).',
  },
  encrypted: {
    en: 'This firmware encrypts its SMS: sending is not supported on it.',
    fr: "Ce firmware chiffre ses SMS : l'envoi n'y est pas pris en charge.",
    de: 'Diese Firmware verschlüsselt ihre SMS: Der Versand wird darauf nicht unterstützt.',
    es: 'Este firmware cifra sus SMS: el envío no es compatible con él.',
  },
};

export const LANGUAGE_FALLBACK = 'en';

/** The error text of a kind, as a sentence. */
export const errorMessage = (kind) => {
  const table = ERROR_TEXT[kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL];
  return Object.fromEntries(
    Object.entries(table).map(([language, text]) => [
      language,
      `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
    ]),
  );
};

export const pick = (table, language) => table?.[language] ?? table?.[LANGUAGE_FALLBACK] ?? '';
