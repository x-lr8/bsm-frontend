# Custom BSM frontend roadmap

This repository is the React UI and typed API client for the
[x-lr8/bedrock-server-manager](https://github.com/x-lr8/bedrock-server-manager)
fork. The [backend roadmap](https://github.com/x-lr8/bedrock-server-manager/blob/dev/ROADMAP.md)
is authoritative for release sequencing, core safeguards and plugin decisions.
Keep both roadmaps synchronized.

| Target | Frontend work | Architecture |
| --- | --- | --- |
| custom.5 (production baseline) | Preserve Show All Fields, friends, file manager, display names, network and ports, configurable pools, world settings and experiments, import, recovery and World Trash including permanent deletion. | Native React source migrated from the eleven previously tested patches on upstream 1.4.0. |
| custom.6 (DEV validated; unreleased) | World Health & Player Diagnostics; server operation health, fleet activity summaries, clearer conflict guidance and pack compatibility findings. | Read-only core HTTP APIs; optional scheduled health/advisory plugins remain backend extensions. |
| custom.7 (in development) | Guided server copying and advanced player management. | Existing backup/copy and identity APIs; explicit confirmed recovery in core; optional activity plugin. |
| custom.8 | Storage & fleet maintenance center, file editor validation and history. | Dry-run/selective actions through authorized core APIs; optional audit reporting plugin. |
| custom.9 | Disaster recovery and application backup improvements. | Preserve offline recovery requirements; reuse verified backup engine. |
| custom.10 | Plugin management, profiles, add-on compatibility advisor and notifications. | Per-plugin controls and dependency/diagnostic display; optional profiles and integrations. |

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

## Custom.6 server operation health

Reuse BSM's existing diagnostics activity endpoint and process monitor. The
overview displays observed per-server activity, and the monitor shows active
stages, recent results and the last observed pre-start backup duration/outcome.
The interface respects diagnostic permissions, treats unavailable or partial
observations as such, and never retries conflicting lifecycle actions by itself.
Process launch is not Minecraft client readiness. World Health already includes
read-only offline player, metadata and pack dependency/experiment findings.
No automatic repair, live world inspection or backup policy changes.
Validate production-baseline features and the paired API contract on DEV before
promotion. Custom.8's fleet maintenance center should coordinate existing
scheduling and lifecycle/backup operations. Optional add-on advisor and
in-game navigation integrations remain future backend plugin/add-on work.

## Custom.6 validation and deferred promotion

DEV validation completed for workspace navigation, existing custom features,
startup/backup diagnostics and offline world/player/pack reports on both small
and large worlds. Fixed duplicate React keys between the World Health and
Player Recovery panels and added a refresh/scan regression test. Both
frontend workflows and all three backend workflows passed (including a retry
of an intermittent Windows authentication throttle test). Validated pairing:
backend `b9402c94c10b579d3aa9fbd1112c4b4d0a6c64bd`, frontend
`ce3355e316037af60f05fa79482121fe05e5f369`. Keep main and production at
custom.5 for now; custom.6 remains unreleased and carries forward to custom.7.

## Custom.7 — guided copying and player management

Phase 1 extends the existing backup inspector's Restore as a new server
flow, as documented in the [BSM backup guide](https://bedrock-server-manager.readthedocs.io/en/latest/features/backups.html#restore-as-a-new-server).
Inspect the archive before preparing a copy; show why full-directory or
properties-less backups are ineligible, validate name/version/port inputs,
and offer a read-only unused-pair suggestion using the existing Network &
Ports deployment plan and registered server properties. Include the source
server's reservations; decline suggestions when fleet data cannot be read
or the declared pool is exhausted. The normal authorized prepare-copy API
installs a stopped destination with a pinned archive and hands off to
selective restore review, without automatic restoration or start. Suggestions
are not atomic reservations or host reachability checks. Review copied LAN,
custom transport mappings, names, access and script settings before starting.
No new backend API or plugin is required for this UI enhancement.

Follow-up core/UI work: strengthen backend allocation/concurrency and
copied network configuration validation; improve fleet player inspection,
identity resolution only when supported by verified evidence, slot-based
inventory/armor/ender chest display, formatted health, dimension names and
copyable coordinates. Plan comparison between worlds/backups and locally
exportable reports with optional identifier redaction. Any individual recovery
must be explicit, stopped-state, verified-backup-protected and non-overwriting;
never infer account ownership from inventory or UUID resemblance alone.
Optional Player Activity remains a separate opt-in plugin with configurable
local retention using existing lifecycle/player evidence, not a live LevelDB
editor or duplicate canonical player database. Scheduled health and external
notifications remain optional plugins. Test each phase in DEV before promotion.

## Custom.7 Phase 1 validation and Phase 2

Phase 1 passed isolated DEV testing: verified selected-component backup,
eligibility and input checks, pool-aware port suggestions, stopped destination
preparation, separate restore review, original player inventories/XP and world
preservation, independent concurrent gameplay, and clone removal with the port
slot available again. No production promotion.

Phase 2 addresses three issues found during that test: inherited duplicate
display/advertised names, old NetherNet UDP mappings, and independent network
editor selection. The destination server ID is now its initial display and
advertised name (either can be edited separately after preparation); only the
source display-label override is removed from the prepared settings export.
All other custom settings, source archive, player data and world data are
preserved. The prepared clone disables LAN visibility and autostart; simple
NetherNet mappings are derived from the declared host/container pool, while
unsupported mappings or ambiguous external translations are retained with a
review warning. No host or firewall configuration is changed.

The backend rejects duplicate requested ports, accounts for default IPv4/IPv6
and LAN discovery reservations, refuses unverifiable registered server network
configuration, validates saved pool ranges, and serializes clone preparations.
Newly installed stopped destinations persist the requested local ports before
restoration so subsequent clone preparations detect them. This is not an
atomic reservation against unrelated configuration edits, installs, host
sockets or external processes. Existing backup verification and explicit
selective restore remain authoritative; no restore or start occurs automatically.

Network & Ports now uses the shared workspace server ID in both directions
and the existing workspace draft guard. If that ID is absent from the fleet,
no different server is silently selected for editing. Add regression coverage
for selection changes, port reservation before restore, pool mapping, unknown
mapping preservation, unique initial naming, and source archive preservation.

Phase 2 is pending isolated DEV acceptance testing. Keep main and production
unchanged. Player management enhancements and optional activity plugin remain
future phases of custom.7.

## Custom.7 Phase 2 DEV acceptance

Validated the paired Phase 2 frontend and backend `c64e8f3f1820563fe16f69f93778b9479c43a9da`: workspace and network editor synchronize with unsaved-draft protection; the prepared clone keeps a distinct display/advertised name, receives its declared port pair and NetherNet mapping without manual edits, and remains stopped until explicit restore/start. Verified restored buildings, inventory and XP, simultaneous isolated gameplay, deletion, database deregistration, port release, and repeated preparation/deletion with the same name and ports. The orphan regression is resolved in DEV. No main/production promotion.

## Custom.7 Phase 3 — player directory and offline inspection

Reuse the existing authorized fleet snapshot and global player directory. Add case-insensitive Gamertag/XUID/pending directory search and read-only per-server current player presence, a filter and explicit refresh. Suppress offline/cached or unavailable player presence rather than asserting zero players. All add/delete/scan/access and per-server player actions remain unchanged. No session history or identity inference.

World Health and Player Recovery share a player inspector: recorded item slots (unknown when absent/unsupported), hotbar labels, separate inventory/armor/ender chest groups, named dimensions, rounded health, and copyable displayed coordinates. The matching backend contract adds only an optional nullable recorded slot. Existing protected explicit inactive-copy recovery remains unchanged. Historical Player Activity is a separate opt-in plugin (phase 1 implemented on DEV); broader comparison/export and recovery enhancements remain planned, not implemented. DEV feature acceptance completed; see the dated acceptance record below. Do not promote main or production.

## Production acceptance and post-release migration improvements (DEV)

Custom.7 Phase 2 is now deployed and accepted in production (backend
`c64e8f3f1820563fe16f69f93778b9479c43a9da`, frontend
`ae06d7a761447c6eadc43feb3c82f354f55a103a`). The existing selected-component
clone, imported inactive world, reviewed player recovery copy, world cleanup
and verified final backup were exercised in production. All three servers
were reported working independently. This supersedes earlier notes about
no Phase 2 promotion. Phase 3 and the following improvements remain DEV-only.

### Migration usability and safety

- Implemented: settings-only and settings-plus-active-world backup presets
  in the existing Backups workflow, retaining explicit backup creation,
  verification, preparation and restore review. Script configuration/secrets
  are excluded from the presets; included server and development packs are
  selected explicitly by the preset. A direct fleet clone wizard remains
  planned.
- Implemented: world import/recovery preview and copy requests no longer use
  the short client request timeout. Show progress text and, if a request
  times out ambiguously, refresh world state before retrying. Persistent
  background tasks with progress, resumable observation and explicit
  cancellation semantics remain planned; reuse the existing BSM task system.
- Implemented: import preview compares referenced pack IDs and versions
  against embedded manifests. Missing matches are a warning, not proof of
  missing installed dependencies or Marketplace origin. Marketplace content
  may not be portable; do not bypass content licensing or infer provenance.
- Implemented: stopped-server World Health can prepare a separately named
  inactive copy with only the reviewed missing pack references removed.
  Require unrestricted admin authorization, complete diagnostics, exact
  revision and reference revalidation, verified safety backup, and a
  non-overwriting, verified staged copy. Never edit the original database,
  delete pack files, select/start the copy automatically, or rewrite player
  records. Content/items depending on removed packs may disappear on startup;
  keep original world and backups. Incomplete inspection blocks cleanup.
- Implemented: clarify identity verification in Player Recovery; compare
  offline before/after records when only the intended player joins, confirm
  ownership from gameplay evidence, and preserve other players. No automatic
  ownership inference or in-place recovery.

Architecture: migration, pack-reference cleanup and player recovery remain
core/API + frontend operations, not plugins, because they depend on shared
authorization, backup, revision and stopped-state safeguards. Scheduled
read-only health checks, optional alerting and historical player activity
remain opt-in plugin candidates; do not duplicate upstream logging or
scheduler capabilities. Consult [BSM upstream documentation](https://bedrock-server-manager.readthedocs.io/en/latest/)
and its API/backup guidance before adding new operations.

Acceptance gate: run both repos' builds/tests, test import/recovery and
pack-cleanup copies on DEV only, verify full original-world/player data
preservation, test rejected stale/duplicate/running requests and confirm
backup verification and Phase 3 regression coverage. No main update,
release or production deployment until separately approved.


## Private-server installation templates (planned, DEV)

Add a first-class install wizard preset for friends and family, with a safe
first startup rather than a post-install manual hardening checklist. Reuse
BSM's existing properties, known-player directory, allowlist, permissions,
server installation, task and port planning APIs; see the
[upstream configuration guide](https://bedrock-server-manager.readthedocs.io/en/latest/features/configuration.html).
This belongs in core plus frontend, not an optional plugin.

- Default the fork's new-server GUI to Private — Friends & Family:
  authenticated accounts (`online-mode=true`), `allow-list=true`,
  `default-player-permission-level=member`, LAN discovery disabled,
  autostart disabled, and no implicit operators or player-limit bypass.
  Offer Peaceful Survival, Survival and Creative gameplay variations;
  preserve the same access policy. Explicit opt-out to existing manual setup.
- Show known Gamertags from the existing player directory as unchecked choices;
  allow explicit entry of new friends using the existing validation and
  pending identity workflow. Never automatically allow every known player.
  Unselected accounts and empty allowlists admit no ordinary players;
  ensure administrator-selected exceptions are explicit. Do not infer identity.
- Review settings, chosen allowlist, operator choices (none by default),
  and proposed unique ports before installation. Keep secrets and access
  lists out of portable generic templates; copying access from another
  server must be deliberate. Do not treat display names as account proof.
- Apply and validate the template on the backend before the new server is
  eligible to start, including the first start and autostart. Use guarded
  stopped-state provisioning with clear failure reporting. Never apply a
  template implicitly to an existing/overwritten installation, clone,
  imported world, restore, or CLI/API client that did not request one.
  Preserve existing data and back up any explicitly requested changes to
  existing servers. No first-start window with unrestricted access.
- Test selected and unselected friends, authenticated joins, empty allowlist,
  failure/partial setup, unauthorized changes, server restart, existing
  server preservation, and port conflicts on DEV. Private access reduces
  griefing risk but does not protect against misuse by allowed players;
  retain scheduled verified backups and deliberate permission management.

## World settings layout refresh (DEV)

Move World settings below the complete Properties form, collapsed by default with the active world visible in the summary. Independently collapse world management, trash, import, diagnostics, recovery, and experiments. Use consistent theme-aware controls, compact action rows, responsive wrapping and aligned experiment toggles. Preserve drafts when collapsing, existing status/permission/confirmation checks, and every API operation; no backend or data migration is needed. DEV layout acceptance completed; see the dated acceptance record below.


## Player Activity & Playtime (planned DEV feature)

Implement the optional Player Activity plugin as the next historical player
management enhancement. BSM already provides live presence, the global
Gamertag/XUID directory, known-player log scans and recent console logs; see
[server management](https://bedrock-server-manager.readthedocs.io/en/latest/features/server_management.html)
and [configuration](https://bedrock-server-manager.readthedocs.io/en/latest/features/configuration.html).
Reuse the built-in `after_server_player_connected`,
`after_server_player_disconnected`, `after_server_players_change` and
runtime/lifecycle evidence rather than installing an add-on in every world.

- Per-server and fleet activity view: currently connected players, observed
  session start and elapsed connected time, first/last seen, last join/leave,
  total confirmed connected time, session count, average/longest completed
  session and filtering by player/server/date. Show a chronological timeline
  of joins, leaves, server stops/restarts and incomplete observations.
- Player detail: session table with local-time display, date, start/end,
  duration, explicit server identity and completion status; daily/weekly/monthly
  totals and trend charts; optional CSV export restricted to authorized servers.
  Avoid disclosing XUIDs in the default view. Connected time is not proof of
  active gameplay; no AFK, chat, movement, inventory, death or achievement
  tracking by default.
- Persist only minimal activity metadata in plugin-owned local storage,
  independent of Bedrock world/LevelDB, canonical player directory,
  permissions, backups and existing logs. Deduplicate by server/process
  generation, XUID and transition sequence; distinguish server scope and
  unresolved identities. Use UTC internally; timezone conversion in UI.
  Handle crashes, process restart, BSM downtime, plugin disable/reload,
  missed/duplicate/out-of-order events, and unavailable presence without
  inventing disconnect times. Mark uncertain sessions and exclude unknown
  durations from confirmed totals; do not double-count overlaps across servers.
- Optional, explicitly requested read-only backfill from retained timestamped
  logs, bounded and idempotent with preview/coverage warnings. Missing or
  rotated logs are not reconstructable. Default history begins when enabled;
  no historical activity inferred from inventory or allowlist.
- Per-server opt-in, configurable retention, scoped role/permission enforcement,
  explicit export/deletion with review, and clear collection/coverage state.
  Activity logging must not impair player connections or server start/stop if
  storage is unavailable. Do not capture chat or network addresses.
- DEV acceptance: connect/disconnect and reconnect, concurrent players on
  distinct servers, clean restart, crash/stale session, plugin reload,
  missing/duplicate events, date-range totals and timezones, scoped access,
  retention/export, and existing gameplay/player/world/backup preservation.

Architecture: plugin owns session storage and aggregation via documented events;
frontend exposes an integrated Player Activity page only when the plugin is
enabled and the account has access. No new parallel canonical player database
or invasive gameplay telemetry. Core contracts change only if a required
supported event or authorization capability is genuinely missing. Keep main
and production unchanged until approved.


### Player Activity phase 1 (implemented on DEV; acceptance pending)

The optional backend `player_activity` plugin supplies a native JSON UI
page using the existing plugin discovery/permission, workspace server context,
Table, StatCard, Chart and refresh facilities. No core frontend schema change,
new JavaScript dependency or generated-client change is required; keep the
existing tested immutable frontend pin. The page shows retained first/last
observations, per-server and fleet summaries, confirmed connection durations,
average/longest completed sessions, observed ongoing sessions and a recent
session table, and completed-session hours grouped by UTC end date. Fleet
unique confirmed duration merges overlapping intervals for a single XUID;
the per-server rows and chart represent server connection-time totals.
Uncertain disconnects do not contribute to confirmed time. Only unrestricted
administrators can view the page; no raw XUID is displayed. The page polls
every 30 seconds. Retention defaults to 90 days and servers must be explicitly
selected in plugin settings. Collection begins with observed joins after
enablement; local timezone, interactive player/date filters, historical log
backfill, CSV export, delegated access, lifecycle-event timeline and explicit
history management remain future phases. Player Activity DEV manual acceptance remains open;
Custom.7 Phase 3 and World Settings/import feature acceptance is complete. No main
or production promotion.


## Custom.7 Phase 3 — DEV acceptance completed (2026-12-30)

Operator verified on backend `1e3cab5de38caea86287b788edfd0031332018a3`
(version `4.1.1+dev.1e3cab5de38c`) with the existing pinned frontend
`03e65a3156a140aeeb7748de977617f2d2b6be61`. All five corresponding
backend/frontend workflows completed successfully.

- Passed: collapsed World Settings layout and independent subpanels; global
  player directory filtering and correct observed fleet presence.
- Passed: read-only inventory/slot and player diagnostics on both DEV servers.
- Passed: settings-only and settings-plus-active-world backup creation and
  verification; world import completed and duplicate-name protection worked.
- Passed: archive preview and offline diagnostics detected both unavailable
  pack references. Cleanup created a separate inactive world and verified
  safety backup; the original retained both references, the cleaned copy had
  none, and existing player data remained unchanged before startup.
- Passed: controlled imported-player recovery into a new inactive copy;
  verified backup, diagnostic comparison and in-game inventory/XP restoration
  with other player data preserved.
- Passed: final operator regression and cleanup; both original DEV servers
  running, gameplay working and final backups verified. No production changes.

Phase 3 manual feature acceptance is complete. This is not a claim that an
actual timeout, stale concurrent request or crash was reproduced in the
manual session. Player Activity phase 1 manual acceptance is the next DEV
gate (enable/configure, observe joins/disconnects, multi-server isolation,
history persistence and permissions). Keep main and production unchanged;
private server installation templates and other future work remain planned.


### Player Activity phase 1 acceptance and global dashboard follow-up (DEV)

Operator verified enablement/settings, observed joins and disconnects,
reconnect totals, opt-in exclusion and per-server separation, server
stop/restart, and plugin disable/re-enable with accumulated history and
settings preserved. There is no non-admin account on DEV; automated tests
cover the administrator-only page with authenticated non-admin and anonymous
denials. Final in-game regression with the plugin enabled remains open.

The operator found internal server names and workspace-dependent detail
views confusing. Phase 2 implements an independent All Servers default,
server/Gamertag/local-calendar date filters, combined per-account history,
and locally formatted times via a browser IANA timezone hint. Server
labels come from existing read-only BSM display-name settings, with stable
IDs retained for request values, collection settings and stored history.
The generic plugin settings checklist uses existing label metadata; tabs
and headings render readable plugin names without changing plugin IDs.
Tables scroll rather than splitting identifiers, and the chart displays
completed-session minutes (end-date grouping). Keep the existing native
plugin renderer, API authorization, database and history preservation.
Pending: matching DEV build and operator acceptance; no main/production
promotion. Explicit export, backfill and delegated scopes remain planned.

## CI/CD Performance Optimization — DEV implementation (2026-12-30)

**Gate satisfied:** Player Activity phases 1 and 2 are accepted on DEV, as
recorded below. Automated authorization tests remain mandatory; the operator
waived the separate non-admin manual test. No main/production promotion.

- [x] Record baseline job durations, dependency installs, test stages and
  Docker build/publish times (runner logs; queue time not available). Reference
  the current Player Activity code runs: backend `2d8aeae5a2074731c9bf63fdb80de0916b240605`
  (Build and Test 52831753217, Lint and Types 52831753684, DEV image
  52831753236); frontend `6c5680aa3bd3149c97cad974efae8a5590e931d1`
  (Build and Test 52831626099, Lint and Types 52831626050).
- [x] Add missing pip caches to DEV image test and frontend browser-test
  jobs with dependency-file keys. Retain existing npm/pip caches and
  cancel-superseded-run concurrency; measure cache hit/restore performance.
- [x] Configure persistent BuildKit layer caching isolated by DEV image
  scope; add a narrowly scoped .dockerignore and improve Dockerfile
  layering/cache mounts. Preserve base-image refresh, security updates,
  pinned frontend revision, API contract verification, regression tests,
  image smoke tests and verified SHA/rolling tags.
- [x] Avoid expensive push builds for proven roadmap/documentation-only
  changes, without blocking required checks or suppressing relevant source,
  dependency, contract, configuration, workflow or release validation.
  Retain manual dispatch and safe release workflows.
- [ ] Investigate artifact reuse between frontend packaging, browser
  integration and backend Docker builds. Reuse only verified artifacts
  from the exact immutable revision, with provenance/contract checks;
  fail closed on mismatches. Keep tests and publication gates intact.
- [ ] Evaluate running independent frontend jobs in parallel, browser
  test sharding and pytest parallelism using measured bottlenecks; preserve
  full Python/OS/browser compatibility and avoid shared-state test races.
- [ ] Use shallow checkout only where version generation, tag validation
  and history-dependent checks do not require full history.
- [ ] Compare cold and warm runs and record before/after timings and
  runner usage. Prefer existing GitHub-hosted runners; consider paid or
  third-party runners only if measured improvements remain insufficient
  and the operator approves.
- [ ] Validate on DEV, including unchanged world/player data, activity
  database, backups, existing GUI/CLI/API features, and Docker version/tag
  verification. No permission expansion, credential exposure, schema
  changes, production deployment or release-tag changes in this phase.

### Player Activity — DEV acceptance completed

Operator verified backend `85842df8df710a0d8f759a91e757e7c2d62c9fa8`
(version `4.1.1+dev.85842df8df71`) and frontend
`6c5680aa3bd3149c97cad974efae8a5590e931d1`. All five CI workflows,
including Windows Python 3.11/3.14 and three-browser E2E coverage, passed
after the timestamp fix and DEV registry retry.

- Passed: friendly names, settings/90-day retention and history preserved;
  All Servers independent of sidebar selection, correct combined playtime.
- Passed: server, Gamertag and period filters individually and combined;
  local Pacific timestamps, new session accounting and chart updates.
- Passed: final gameplay regression, both original DEV servers running,
  existing world/player/backup functionality intact and backups verified.
- The operator has no non-admin account; automated admin-only access
  coverage passed. No production or main changes.

### Baseline and implementation scope

Baseline (successful code runs, elapsed job-log times, seconds; excludes
queue time): backend lint 85; Ubuntu 3.11 265, Ubuntu 3.14 256,
Windows 3.11 470, Windows 3.14 406; DEV targeted tests 48, successful
publish retry 91 (build through image load approximately 82, pushes 5).
Backend baseline runs: 52843213300, 52843212384, 52843212440.
Frontend lint 47, build/unit/pack 131, E2E 218 (browser installation
59, browser tests 109), Python 3.11 9 and 3.14 16. Frontend baseline
runs: 52831626050 and 52831626099. Total measured execution, not billed
minutes: backend ~27.0 runner-minutes; frontend ~7.0 runner-minutes.
The earlier failed publishing attempt is excluded.

Implemented for DEV:
- Existing npm/pip caches and cancellation retained; add pip caches for
  missing DEV image-test and frontend browser jobs. Narrow push-only
  ROADMAP.md exclusion; PR, manual and reusable checks remain full.
- Browser integration already performs its own build, so run it in
  parallel with unit/packaging. The release coordinator still gates on
  the entire validation workflow. The measured duplicate build was only
  ~6 seconds; defer cross-run artifact reuse and sharding until measured
  results justify complexity. Keep full Python/OS/browser coverage.
- Buildx GitHub Actions layer cache (DEV scope only, bounded export timeout,
  cache export failure non-fatal); allowlist Docker context inputs and
  move stable frontend wheel and setup layers before backend source.
  In-build npm/pip cache mounts do not imply persistent cross-run mounts;
  the external layer cache is the cross-run optimization. Base image
  pull remains enabled and UTC-day build arg refreshes package/security
  layers daily. Add Player Activity unit tests to DEV image checks.
- Preserve exact existing frontend pin (workflow-only frontend changes do
  not change application assets), API contract check, image smoke checks,
  version/revision verification and SHA plus rolling DEV tags; bounded
  retries for registry operations and verify matching published digests.
  Main/release workflows untouched. No runtime schema, world files, player
  data, backup files or plugin settings changes.
- Static workflow/YAML and shell validation before publication; actual
  Docker build, cache hit rates, full CI and DEV operator regression
  pending. Measure cold/warm runs before marking optimization accepted.
  Do not add third-party runners or reduce test coverage.

