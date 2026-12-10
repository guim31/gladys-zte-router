// -----------------------------------------------------------------------------
// The errors of the ZTE goform interface, sorted into a few kinds the rest of
// the code (and the user) can act on. A message never carries the password,
// its hash, the login nonce (LD), the write nonce (RD) nor the AD digest: the
// client builds it from an HTTP status, a login result code or a socket code.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers at this address and port (refused, timeout, no route).
  UNREACHABLE: 'unreachable',
  // Something answers, but not the goform interface of a ZTE router.
  NOT_ZTE: 'not_zte',
  // The router refused the password (login result 1 or 3).
  AUTH: 'auth',
  // Too many failed logins: the router refuses any login for a while.
  LOCKED: 'locked',
  // Another administrator is logged in to the web interface (result 2).
  SESSIONS: 'sessions',
  // The router refused a command (SMS sending), or its digest (AD).
  REFUSED: 'refused',
  // Any other unexpected answer.
  PROTOCOL: 'protocol',
});

export class ZteError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message safe to log: never a password, a hash nor a nonce
   * @param {string|null} [code] the socket code (ECONNRESET…), when the network failed
   */
  constructor(kind, message, code = null) {
    super(message);
    this.name = 'ZteError';
    this.kind = kind;
    this.code = code;
  }
}

// Node error codes of a peer that does not answer (or no longer does).
const UNREACHABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EHOSTDOWN',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ECONNABORTED',
]);

/**
 * Turn a socket error into a ZteError.
 * @param {Error & { code?: string }} err
 * @param {string} where e.g. "GET goform_get_cmd_process"
 */
export function networkError(err, where) {
  if (err instanceof ZteError) {
    return err;
  }
  const code = err?.code ?? '';
  if (UNREACHABLE_CODES.has(code)) {
    return new ZteError(ERROR_KINDS.UNREACHABLE, `${where}: no answer (${code})`, code);
  }
  if (/^HPE_/.test(code) || /^ERR_SSL|^EPROTO$/.test(code)) {
    // Not HTTP at all on this port, or HTTP spoken to an HTTPS port.
    return new ZteError(ERROR_KINDS.NOT_ZTE, `${where}: not an HTTP answer (${code})`, code);
  }
  return new ZteError(
    ERROR_KINDS.UNREACHABLE,
    `${where}: ${code || err?.message || 'connection failed'}`,
    code || null,
  );
}
