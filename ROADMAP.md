# Custom BSM frontend roadmap

This repository is the React UI and typed API client for the
[x-lr8/bedrock-server-manager](https://github.com/x-lr8/bedrock-server-manager)
fork. The [backend roadmap](https://github.com/x-lr8/bedrock-server-manager/blob/dev/ROADMAP.md)
is authoritative for release sequencing, core safeguards and plugin decisions.
Keep both roadmaps synchronized.

| Target | Frontend work | Architecture |
| --- | --- | --- |
| custom.5 (production baseline) | Preserve Show All Fields, friends, file manager, display names, network and ports, configurable pools, world settings and experiments, import, recovery and World Trash including permanent deletion. | Native React source migrated from the eleven previously tested patches on upstream 1.4.0. |
| custom.6 (development) | World Health & Player Diagnostics; richer server/process diagnostics and startup evidence. | Read-only core HTTP APIs; optional scheduled health/advisory plugins remain backend extensions. |
| custom.7 | Guided server cloning and advanced player management. | Existing backup/copy and identity APIs; explicit confirmed recovery in core; optional activity plugin. |
| custom.8 | Storage & maintenance center, file editor validation and history. | Dry-run/selective actions through authorized core APIs; optional audit reporting plugin. |
| custom.9 | Disaster recovery and application backup improvements. | Preserve offline recovery requirements; reuse verified backup engine. |
| custom.10 | Plugin management, profiles and notifications. | Per-plugin controls and dependency/diagnostic display; optional profiles and integrations. |

## Development process

- Develop on `dev`, promote the tested frontend to `main` only with the
  corresponding backend release. Preserve upstream history and review upstream
  changes before integrating.
- The backend Docker build pins an exact frontend source commit. Updating this
  repository alone does not deploy or publish a BSM image. The existing stable
  backend release still uses its original source and build.
- Export the matching backend OpenAPI schema with
  `python scripts/export_openapi.py --output <frontend>/packages/api-client/src/generated/openapi.json`
  from the backend checkout; in this repository run `npm run api:generate`,
  `npm run api:check`, tests, and build. Pin the tested frontend commit in the
  backend and check the schema against that backend revision. Never depend on a
  floating frontend branch in a production image.
- Backend owns permissions, identity, storage, operation locks, backups,
  mutations and integrity checks. UI never directly edits world databases.
- No independent PyPI/npm package publication or upstream contract writeback
  from this fork; publish the combined Docker image via the backend.
- All fixtures and public docs must use synthetic examples, never private
  deployment data, connection details, credentials or player records.

## Migration status

The stable branch is paired with backend custom.5
(`1a2ecaeda368fb8bbd5a51eaab9b34b5c1c3902f`). DEV contains that same
frontend plus World Health & Player Diagnostics from backend
`7106da9b35b7688881cc77716d1663a64925c1f3`. The backend source schema is
generated from the matching revision. Contract-compatible backend commits may
reuse the same frontend pin. Production promotion requires a DEV test and
matching pinned source, not a floating branch.
