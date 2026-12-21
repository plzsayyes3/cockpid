# Task 1 implementation report

Defined the shared JSON v2 contract and checked in identical copies of its schema and five fixtures to the Web and Workbench 2 code repositories. The shared mynotebook branch holds the canonical schema and fixtures plus a byte-for-byte parity command. At the inspected base, Web sync is Markdown-only (daily .md through Contents API); Workbench 2 has v1 daily JSON nodes that retain raw Markdown lines and separate event logs. The v2 fixtures cover all task states, repeat/link fields, the Asia/Tokyo 04:00 boundary, stable sections, execution events, unknown extensions, and an unresolved legacy event that retains its original payload without a task ID.

## Verification

- `node --test workbench/taskliner/v2-schema.test.js` — 5 passing.
- `swift apps/workbench-native/ios/Tests/TaskLinerV2SchemaTests.swift` — passed.
- `node 09_taskchute/v2/schema/check-fixture-parity.mjs ../taskliner-json-v2 ../taskliner-json-v2-native` — schema and all 5 fixture files match byte-for-byte.
- The Web test was run once before schema/fixtures existed and failed with the expected missing-schema error.

## Commits

- cockpid `1a80902` — `test(taskliner): define shared JSON v2 contract`
- mynotebook `b75f0bb` — `docs(taskliner): add shared JSON v2 schema and fixtures`
- my-storage-note `d63e6f8` — `test(taskliner): validate JSON v2 shared fixtures`

## Scope limits

No runtime codec, application behavior, live mynotebook/main data, release, or deployment was changed in this task. The schema tests exercise the agreed constraints and fixtures without adding a JSON Schema dependency; the schema file itself is parsed and its key contract declarations are asserted.

## Review fix round 1

Applied the requested contract corrections on the existing feature branches only.

- The execution-log fixture now has operationalDate: 2026-12-17. All three events at 2026-12-17 21:55, 2026-12-18 02:00, and 2026-12-18 03:10 JST resolve to that operational date with the 04:00 boundary.
- Daily task array order is authoritative. orderKey values must be non-empty and unique within each operational day; the schema documents the semantic rule and both acceptance suites reject duplicates.
- Master and Repeat now use separate schema definitions. Repeat requires a schedule with a supported frequency (daily, weekly, or monthly); weekday and day-of-month limits are specified.
- Web and Swift acceptance checks now validate each fixture family (daily, settings, execution log, template catalog), including required fields, UUID/date/state/kind/frequency checks, ranges, 04:00 membership, unresolved-event preservation, and representative unknown-field JSON round trips.
- Corrected the design spec current-state description: Web at the inspected base writes daily Markdown only and has no daily JSON v2 repository; Workbench 2 has v1 JSON nodes that retain raw Markdown lines, plus separate execution logs. Existing v1 data is retained and not rewritten.
- Schema and all five fixtures remain byte-identical across mynotebook, Web, and Workbench 2.

### TDD and verification

Focused acceptance assertions were added before the contract/fixture changes. The red run exposed the expected failures: Web failed on missing distinct Master/Repeat schema declarations and the execution log operational-date mismatch; Swift failed on the absent distinct Master/Repeat definitions. After implementation:

- node --test workbench/taskliner/v2-schema.test.js — exit 0; 8 tests, 8 passed, 0 failed.
- swift -module-cache-path /tmp/taskliner-swift-module-cache apps/workbench-native/ios/Tests/TaskLinerV2SchemaTests.swift — exit 0; TaskLinerV2SchemaTests passed.
- node 09_taskchute/v2/schema/check-fixture-parity.mjs ../taskliner-json-v2 ../taskliner-json-v2-native — exit 0; schema and all 5 fixtures match both mirrors byte-for-byte.
- node --check 09_taskchute/v2/schema/check-fixture-parity.mjs — exit 0.

No external JSON Schema package was added. These are explicit, schema-targeted contract assertions in Web and Swift, not a general Draft 2020-12 validator. They check the constraints used by these four document types and the tested conditional assignment rules. They do not claim full evaluation of arbitrary schema documents or complete RFC-level uri format validation.

### Review-fix commits

- cockpid b973ea487deedae450d6a1b91509513ae80e381b — test(taskliner): enforce shared JSON v2 fixture contracts
- mynotebook 7d2cd9693332fc36c6caaa305e54d0d2c09b103a — test(taskliner): tighten JSON v2 contract fixtures
- my-storage-note 39e53f3d06c8c145c2dbafc90fcb392a8bfb50c5 — test(taskliner): enforce shared JSON v2 contracts

No production data, main branch, deployment, or release was changed.
