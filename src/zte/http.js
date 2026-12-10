// -----------------------------------------------------------------------------
// The one function the ZTE client uses to reach the network: a GET or a POST
// of a form body, on node:http or node:https. The web interface of these
// routers is plain HTTP on the local network; some recent firmwares only
// answer in HTTPS with a self-signed certificate, which a local router cannot
// avoid: the certificate is not checked (the password itself never travels
// on the SHA-256 firmwares, only a hash salted with a one-time nonce).
//
// The client takes this function as a parameter: the tests replace it with an
// in-memory router (test/helpers/fakeZte.js).
// -----------------------------------------------------------------------------

import http from 'node:http';
import https from 'node:https';

// An SMS listing of 20 messages stays well below this.
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * @param {string} url absolute http:// or https:// URL
 * @param {object} [options]
 * @param {'GET'|'POST'} [options.method]
 * @param {string} [options.body] form-encoded body (POST)
 * @param {Record<string, string>} [options.headers]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, headers: Record<string, string|string[]>, body: string }>}
 */
export function httpRequest(
  url,
  { method = 'GET', body = '', headers = {}, timeoutMs = 15_000 } = {},
) {
  const target = new URL(url);
  const payload = Buffer.from(body);
  const secure = target.protocol === 'https:';
  const transport = secure ? https : http;

  return new Promise((resolve, reject) => {
    const request = transport.request(
      target,
      {
        method,
        headers: {
          accept: 'application/json, text/javascript, */*; q=0.01',
          ...headers,
          ...(method === 'POST'
            ? {
                'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'content-length': payload.length,
              }
            : {}),
        },
        timeout: timeoutMs,
        // Never reuse a socket across routers or sessions.
        agent: false,
        ...(secure ? { rejectUnauthorized: false } : {}),
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            request.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            // Some firmwares send bytes that are not UTF-8: replaced, not fatal.
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      },
    );
    request.on('timeout', () => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = 'ETIMEDOUT';
      request.destroy(error);
    });
    request.on('error', reject);
    request.end(method === 'POST' ? payload : undefined);
  });
}
