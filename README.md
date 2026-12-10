# ZTE 4G/5G router for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that follows a **ZTE 4G/5G router** on the local network: signal (bars, RSRP,
RSRQ, SINR, in 4G and 5G), operator and network type, mobile data connection,
data used this month, unread SMS, a scene trigger on every SMS received, and
an SMS sending scene action, off by default.

**Developed without the hardware: feedback welcome**, on
[the issues](https://github.com/guim31/gladys-zte-router/issues).

> This project is not affiliated with, endorsed by or sponsored by ZTE.
> "ZTE" is a trademark of its owner, used here only to name the hardware the
> integration talks to.

## Features

- **Signal**: signal bars, RSRP, RSRQ and SINR of the 4G cell, and of the 5G
  cell when the router is connected in 5G.
- **Network**: network type (5G, 5G NSA, 4G+, 4G, 3G, 2G, no service) and
  operator.
- **Mobile data**: connected or not, data used this month (as the router
  counts it).
- **SMS**: unread count; scene trigger "SMS received" (sender, text, date),
  whose text is never logged.
- **Scene triggers**: mobile data lost and restored (with the outage length).
- **Scene action**: send an SMS, off until "Allow SMS sending" is ticked.
- **Widget**: the router at a glance.
- English, French, German and Spanish.

## Requirements

- A ZTE router or MiFi whose web interface uses goform
  (`/goform/goform_get_cmd_process`): MC801A, MC888, MC889, MF286, MF286R,
  MF289F, MF279, MF823, MF831, MF920, MF971… and their operator versions
  (HyperBox 5G, GigaCube, Gigabox…). The three login methods of these
  firmwares are supported: SHA-256 with a one-time nonce, SHA-256, Base64.
- The password of the web interface of the router.
- Gladys Assistant 5.1 or later.

Not supported: the ZXIC firmwares (`/reqproc/proc_get`), the ZTE G5 Ultra,
the firmwares that ask for a user name, the SMS bodies some recent firmwares
encrypt, and the ZTE fibre (GPON) boxes.

## Installation

In Gladys: **Integrations → Install from GitHub**, with the address
`https://github.com/guim31/gladys-zte-router`. Then fill in the address of the
router and its password, and run **Test the connection**. The full
documentation is in [docs/en.md](docs/en.md) (also in [French](docs/fr.md),
[German](docs/de.md) and [Spanish](docs/es.md)).

## How it works

At the chosen interval (30 seconds by default), the container logs in to the
web interface of the router, reads every value in one goform request, reads
the last 20 SMS when the unread count changes and every 5 minutes, and logs out: these routers
keep a single administrator session, and logging out leaves their web
interface usable. The login method is read from the router before the
password is sent, so no failed login is wasted. The device is published with
`should_poll: false`: the container reads the router on its own timer, and
only the changes are sent to Gladys. Nothing leaves the local network.

## Limits

- Developed without the hardware, from the goform answers published by the
  open-source tools that drive these routers: some firmwares may name a value
  differently. The tests run against a faithful fake router, with a wrong
  password, a locked login, someone logged in to the web interface and a
  router that stops answering.
- An SMS read in the web interface before the next reading triggers nothing.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

See [CLAUDE.md](CLAUDE.md) for the architecture and the protocol notes.

## Credits

The knowledge of the goform protocol comes from the open-source projects that
drive these routers:
[python-zte-mc801a](https://github.com/nicjac/python-zte-mc801a) (nicjac),
[ZTE-MC-Home-assistant](https://github.com/Kajkac/ZTE-MC-Home-assistant-repo)
(Kajkac) and [cpe-dash](https://github.com/cky008/cpe-dash) (cky008). No code
was copied from them. The ZTE logo of the cover comes from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:ZTE-logo.svg).

## License

[Apache-2.0](LICENSE)
