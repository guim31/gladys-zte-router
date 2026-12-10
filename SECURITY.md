# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores nothing in `/data`. The address and the password of
the router are kept by Gladys in the integration configuration; the password
never appears in the logs, nor its hashes, the login and write nonces (`LD`,
`RD`) or the `AD` digest, nor the phone numbers and texts of the SMS. On the
SHA-256 firmwares the password travels as a hash salted with a one-time
nonce; on the oldest firmwares the router's own page sends it in Base64,
and so does the integration. The integration only talks to the router, on the
local network (HTTP, or HTTPS without certificate check, as the router's
certificate is self-signed). It writes nothing to the router but the SMS a
scene sends, and only when "Allow SMS sending" is ticked.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the firmware of the ZTE routers.
