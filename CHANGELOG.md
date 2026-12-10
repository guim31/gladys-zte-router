# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-10

### Added

- First version of the ZTE 4G/5G router integration, on the local goform web
  interface of the router (MC801A, MC888, MC889, MF286, MF289F, MF823, MF920…),
  with the three login methods of these firmwares detected before the password
  is sent (SHA-256 with nonce, SHA-256, Base64).
- The router as a device: signal bars, 4G RSRP, RSRQ and SINR, 5G RSRP, RSRQ
  and SINR when connected in 5G, network type, operator, mobile data
  connected, data this month, unread SMS.
- Scene triggers: SMS received (sender, text, date; the text is never
  logged), mobile data lost and restored.
- Scene action: send an SMS, off until "Allow SMS sending" is ticked.
- Widget: the router at a glance.
- "Test the connection" action, documentation in English, French, German and
  Spanish.

[Unreleased]: https://github.com/guim31/gladys-zte-router/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-zte-router/releases/tag/v1.0.0
