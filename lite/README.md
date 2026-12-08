# TripOh Lite — isolated V24/V25 development candidate

This directory contains the V24 member administration and single-trip read-only sharing modules, and V25 local migration preflight. Not a production app. The original main README and legacy application/data remain untouched. No actual member information, travel data, private keys, or live Firebase configuration is included.

- Google-only sign-in and master-managed email allowlist. Initial master UID must be configured by a trusted administrator in the separately verified development project.
- Groups, member UID binding, suspension/reinstatement; private travel paths remain denied pending integration.
- Public share snapshot: selected trip only, opaque 192-bit token, exact document read only. Snapshot, not live sync; no map/photos yet. Review free text before any sharing. Revocation cannot retract copies already downloaded.
- Preflight reports counts and issue codes only, makes no writes, and never infers ownership. It is not migration authorization.
- Existing travel app integration, group representative scope, actual Auth, photo storage, and real-device tests are pending.
- Firebase Spark only; no billing upgrade, production deployment or legacy migration. Do not connect the old V1.5 project.
- Run `npm test` with Node 22. For the isolated Rules emulator run `npm install --no-audit --no-fund` and `npm run test:rules` with Java 21. Demo project only, no credentials.
- The PR workflow runs only standard Linux CI, with a time limit, no production secrets or deployment.
