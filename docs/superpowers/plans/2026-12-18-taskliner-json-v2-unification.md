# TaskLiner JSON v2 統合 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web版、Workbench 2、mynotebookで、Markdown構造から独立したJSONをTaskLinerの正本として共有する。

**Architecture:** v1ファイルを保護したまま同じmynotebook内の`09_taskchute/v2/`を追加し、各クライアントが同じversioned schemaを実装する。タスク状態と実行ログの複数ファイル更新はSHA比較付きGit Data APIの一コミットにまとめる。Markdownは日次同期から外し、月次出力に限定する。

**Tech Stack:** Webは既存JavaScript/Node test runner、Workbench 2はSwift/Foundation/XCTest、共有保存はGitHub Git Data API。

**Spec:** `docs/superpowers/specs/2026-12-18-taskliner-json-v2-design.md`

**Repository layout:** This plan spans three separate repositories. Paths in each task are relative to the repository named in the adjacent label: `mynotebook/`, `cockpid/`, or `my-storage-note/`. The implementation worktrees are kept separate; production files in `mynotebook/main` remain untouched until the gated cutover.

## Global Constraints

- 日次JSONはタスク・状態・順序の正本で、Markdown行番号や見出しに依存しない。
- Asia/Tokyo、運用日境界04:00を初期設定にする。
- v1の日次Markdown、JSON、実行ログ、テンプレートを削除・上書きしない。
- 2026-12-18の不一致ログIDはタイトルから自動対応付けしない。
- 境界時刻の処理はアプリ表示、復帰、同期時に追いつかせる。バックグラウンド実行サーバーは追加しない。
- Web、Workbench 2の両方がv2 fixture適合するまで本番データの移行・書込みを行わない。
- 通信断・競合・不正データでは端末下書きを保持し、GitHubをforce更新しない。
- 既存依存の外部ライブラリを追加しない。

## Review Focus

- 旧ログTask IDの欠落・重複・曖昧対応は移行reportと未解決履歴テストで検証する。
- 複数端末が同じ日付変更を行う場合は冪等移動・一意Task IDのテストで検証する。
- 4時をまたぐ実行、数日停止後、月末・年末を境界状態テストで検証する。
- 未知JSON項目と新schemaVersionを各codec・保存往復テストで検証する。
- セクション変更・履歴順序を設定mergeと月次出力テストで検証する。

---

### Task 1: v2 schemaとクライアント共通フィクスチャ

**Files:**
- Create: `mynotebook/09_taskchute/v2/schema/taskliner-v2.schema.json`
- Create: `mynotebook/09_taskchute/v2/schema/fixtures/daily-basic.json`
- Create: `mynotebook/09_taskchute/v2/schema/fixtures/daily-running-crossday.json`
- Create: `mynotebook/09_taskchute/v2/schema/fixtures/settings-sections.json`
- Create: `mynotebook/09_taskchute/v2/schema/fixtures/execution-log.json`
- Create: `mynotebook/09_taskchute/v2/schema/fixtures/template-catalog.json`
- Create: `mynotebook/09_taskchute/v2/schema/check-fixture-parity.mjs`
- Create: `cockpid/workbench/taskliner/fixtures/v2/` mirrors of the schema and shared fixtures
- Create: `cockpid/workbench/taskliner/v2-schema.test.js`
- Create: `my-storage-note/apps/workbench-native/ios/Tests/Fixtures/TaskLinerV2/` mirrors of the schema and shared fixtures
- Create: `my-storage-note/apps/workbench-native/ios/Tests/TaskLinerV2SchemaTests.swift` (Foundation-based pre-codec contract runner)

**Interfaces:**
- Daily document: `schemaVersion`, `operationalDate`, ordered `tasks`.
- Task: `taskID`, `title`, `status`, `sectionID`, `orderKey`, `estimateMinutes`, optional Master/Repeat and link fields, optional `activeExecutionID`, unknown `extensions`.
- Settings: `schemaVersion`, `timezone`, `operationalDayBoundaryMinute`, stable `sections`.
- Event: `eventID`, `operationID`, `taskID`, `executionID`, `kind`, `occurredAt`, title/section snapshots.

- [ ] Add schema acceptance cases for required fields, enum values, UUIDs, duplicate task IDs, invalid dates, and retained extension fields.
- [ ] Add synthetic fixtures for todo/running/completed/deferred tasks, links, repeat references, section changes, start/end across the operational boundary, and cancelled events.
- [ ] Add a parity check that fails when either client mirror differs byte-for-byte from the canonical schema/fixture files.
- [ ] Validate fixtures with Web's `node --test workbench/taskliner/v2-schema.test.js`, the native `swift apps/workbench-native/ios/Tests/TaskLinerV2SchemaTests.swift` runner, and the parity script before implementing either codec.

### Task 2: Web v2 codec, merge, and repository

**Files:**
- Create: `workbench/taskliner/daily-document-v2.js`
- Create: `workbench/taskliner/daily-document-v2.test.js`
- Create: `workbench/taskliner/settings-v2.js`
- Create: `workbench/taskliner/settings-v2.test.js`
- Create: `workbench/taskliner/daily-merge-v2.js`
- Create: `workbench/taskliner/daily-merge-v2.test.js`
- Create: `workbench/taskliner/daily-repository-v2.js`
- Create: `workbench/taskliner/daily-repository-v2.test.js`
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/sync.js`

**Interfaces:**
- `decodeDailyV2(text, expectedDate) -> DailyDocumentV2`
- `encodeDailyV2(document) -> string`
- `mergeDailyV2({base, local, remote}) -> {document, conflicts}`
- `dailyV2Paths(dateKey) -> {daily, log, settings}` under `09_taskchute/v2/`
- `commitV2Changes({expectedHead, files}) -> verifiedCommit`

- [ ] Add failing tests for JSON-only task roundtrip, unknown-field preservation, unsupported schema, duplicate IDs, and date mismatch.
- [ ] Implement codec without Markdown parsing or raw-line fields; validate then encode canonical sorted JSON.
- [ ] Add failing merge tests for independent task edits, independent fields, same-field conflict, delete-versus-edit, and order conflict.
- [ ] Implement ID/field-aware merge; leave unresolved conflicts and local drafts intact.
- [ ] Add mocked repository tests for SHA mismatch, stale branch head, retry after uncertain commit, and multi-file atomic tree update.
- [ ] Implement the v2 Git Data writer for only the v2 path allowlist; verify branch update and final file contents.
- [ ] Route Workbench HOME embedding through the same TaskLiner controller without changing the legacy v1 writer.
- [ ] Run `node --test workbench/taskliner/*.test.js` from the cockpid repository root.

### Task 3: Native v2 model, merge, and repository

**Files:**
- Create: `apps/workbench-native/ios/Source/TaskLinerDailyDocumentV2.swift`
- Create: `apps/workbench-native/ios/Source/TaskLinerDailyCodecV2.swift`
- Create: `apps/workbench-native/ios/Source/TaskLinerDailyMergerV2.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerV2CodecTests.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerV2MergeTests.swift`
- Modify: `apps/workbench-native/ios/Source/GitHubTaskLinerRepository.swift`
- Modify: `apps/workbench-native/ios/Source/GitHubGitDataCommitter.swift`
- Modify: `apps/workbench-native/ios/Source/TaskLinerDailySyncService.swift`
- Modify: `apps/workbench-native/ios/WorkbenchNative.xcodeproj/project.pbxproj` to add a Workbench 2 XCTest target (the current project has no unit-test target)
- Create: `apps/workbench-native/ios/WorkbenchNative.xcodeproj/xcshareddata/xcschemes/WorkbenchNative2.xcscheme` test action if absent

**Interfaces:**
- `TaskLinerDailyDocumentV2.decode(_:expectedDate:) throws -> Self`
- `TaskLinerDailyDocumentV2.encode() throws -> Data`
- `TaskLinerDailyMergerV2.merge(base:local:remote:) -> MergeResult`
- `GitHubTaskLinerRepository.readV2Day(dateKey:) async throws -> V2DaySnapshot`
- `GitHubTaskLinerRepository.commitV2(files:expectedHead:) async throws -> V2CommitResult`

- [ ] Add XCTest failures for every shared daily/settings/log fixture, unknown properties, unsupported versions, and duplicate IDs.
- [ ] Implement value types that contain task fields directly and do not store `sourceLine`, line index, or Markdown parser data.
- [ ] Add merge tests matching Web's same-field, different-field, delete/edit, and ordering behavior.
- [ ] Implement paths and allowlist checks for `09_taskchute/v2/` only; leave legacy paths unchanged.
- [ ] Extend atomic commit tests so daily JSON, changed event logs, and settings changes share one Git Data commit when one user operation changes them together.
- [ ] Run the WorkbenchNative2 XCTest scheme on an available iOS Simulator.

### Task 4: Shared settings, stable sections, Master and Repeat JSON

**Files:**
- Create: `workbench/taskliner/template-store-v2.mjs`
- Create: `workbench/taskliner/template-store-v2.test.mjs`
- Create: `apps/workbench-native/ios/Source/TaskLinerDefinitionStoreV2.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerDefinitionStoreV2Tests.swift`
- Modify: `workbench/taskliner/repeat-creator.mjs`
- Modify: `apps/workbench-native/ios/Source/TaskLinerRepeatGenerationService.swift`
- Modify: `apps/workbench-native/ios/Source/TaskLinerDefinitionViewModel.swift`

**Interfaces:**
- `TaskLinerSettingsV2` fields: timezone, boundary minute, stable section IDs and section configuration.
- `TaskLinerMasterV2` and `TaskLinerRepeatV2` use stable IDs and JSON fields; index is a generated summary.
- Both clients validate schedule generation against `sectionID`, not a section title string.

- [ ] Add tests that rename, reorder, disable, and change a section boundary while keeping task/log IDs unchanged.
- [ ] Add definition codec tests for Master/Repeat records, unknown properties, references, and invalid duplicate active schedules.
- [ ] Implement per-definition JSON files and a reproducible master-index projection.
- [ ] Convert existing Markdown definitions only in dry-run fixtures; do not edit live v1 templates.
- [ ] Add settings three-way merge tests and preserve local candidate values after a remote SHA conflict.

### Task 5: Operational-day transitions and continuous execution

**Files:**
- Create: `workbench/taskliner/day-transition-v2.js`
- Create: `workbench/taskliner/day-transition-v2.test.js`
- Create: `apps/workbench-native/ios/Source/TaskLinerDayTransitionV2.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerDayTransitionV2Tests.swift`
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `apps/workbench-native/ios/Source/TaskMemoViewModel.swift`
- Modify: `apps/workbench-native/ios/Source/TaskOperationalDay.swift`
- Modify: `apps/workbench-native/ios/Source/TaskLinerExecutionLog.swift`

**Interfaces:**
- `planTransitions(snapshot, now, settings) -> transitions`
- `applyTransition(transition, sourceDay, targetDay) -> updatedDays`
- Transition identity is deterministic from `taskID`, source operational date, and target operational date.
- Running execution uses one `executionID` and full ISO 8601 `startedAt`; relocation never creates a second start event.

- [ ] Add tests for exactly before/at/after 04:00 in Asia/Tokyo, multiple missed days, leap/month/year boundaries, and completed task retention.
- [ ] Add tests proving a running task keeps the same Task ID, execution ID, and original start timestamp through repeated catch-up.
- [ ] Implement idempotent catch-up on initial display, foreground resume, and sync; prevent concurrent duplicate movement using one operation ID and head-SHA checks.
- [ ] Ensure source removal, destination insertion, and execution event edits are one commit.
- [ ] Add offline/retry tests: failed commit preserves local operation journal; retry after remote commit verification does not duplicate movement/events.

### Task 6: Monthly Markdown export

**Files:**
- Create: `workbench/taskliner/monthly-export-v2.js`
- Create: `workbench/taskliner/monthly-export-v2.test.js`
- Create: `apps/workbench-native/ios/Source/TaskLinerMonthlyMarkdownExporter.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerMonthlyMarkdownExporterTests.swift`
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `apps/workbench-native/ios/Source/TaskMemoViewModel.swift`

**Interfaces:**
- `renderMonthlyMarkdown(yearMonth, dailyDocuments, executionLogs, settings) -> string`
- Export destination: `09_taskchute/monthly/YYYY-MM.md`.

- [ ] Add matching Web/Swift expected-output fixtures for date grouping, event ordering, elapsed time, and section labels.
- [ ] Add tests that assign cross-midnight and cross-month executions to the start operational date/month.
- [ ] Implement deterministic export and explicit month selection; the export action writes only the chosen monthly file.
- [ ] Verify repeating the export produces byte-identical output and leaves all legacy daily Markdown unchanged.

### Task 7: Migration audit, backup, and gated cutover

**Files:**
- Create: `workbench/taskliner/migration-audit-v2.mjs`
- Create: `workbench/taskliner/migration-audit-v2.test.mjs`
- Create: `apps/workbench-native/ios/Source/TaskLinerMigrationReview.swift`
- Create: `apps/workbench-native/ios/Tests/TaskLinerMigrationReviewTests.swift`
- Create: `mynotebook/09_taskchute/v2/migration/README.md`

**Interfaces:**
- `auditLegacyData(snapshot) -> MigrationReport` reports counts, validation failures, ID matches, ambiguities, and required user decisions; it never writes.
- `prepareV2(snapshot, confirmedMappings) -> V2Bundle` is deterministic and does not write GitHub.
- `confirmedMappings` must explicitly map each reviewed legacy event ID or mark it unresolved; title similarity is display-only evidence.

- [ ] Add dry-run tests for the 2026-12-18 shape, unlinked event IDs, duplicate IDs, corrupt files, and no-write guarantees.
- [ ] Add user confirmation tests: a mapping is used only after explicit selection; unresolved events stay preserved and unassigned.
- [ ] Generate a pre-migration backup manifest with the source `main` commit SHA and SHA for every input file.
- [ ] Add rollback instructions that restore by a new forward commit or switch clients back to v1; never force-reset `main`.
- [ ] Require explicit user approval immediately before any live v2 migration commit; implementation and dry-run never mutate production data.
- [ ] Verify the old app writes only v1 paths and cannot modify v2 paths; show a visible unsupported-version warning when an old client opens v2 data.

### Task 8: Cross-client acceptance and rollout readiness

**Files:**
- Modify: `workbench/taskliner/integration.test.js`
- Modify: `apps/workbench-native/ios/Tests/TaskLinerDailySyncPreflightTests.swift`
- Modify: `apps/workbench-native/ios/MANUAL.md`
- Modify: `workbench/taskliner/README.md`

- [ ] Run `node --test workbench/taskliner/*.test.js` from cockpid root.
- [ ] Run the WorkbenchNative2 XCTest suite on Simulator.
- [ ] Round-trip every shared fixture through Web encode/decode and Swift encode/decode; compare normalized JSON and monthly Markdown bytes.
- [ ] Verify unrelated-task edits auto-merge, same-field conflicts preserve both drafts, and eventID collisions stop.
- [ ] Verify HOME embedding and standalone Web TaskLiner use the same v2 repository without extra fetches or duplicate instances.
- [ ] Verify fresh install, cached read-only display, offline draft/retry, stale v1 client warning, and v1 rollback using disposable repository fixtures only.
- [ ] Report any user mapping decisions still unresolved. Do not deploy Web changes or write production v2 data until explicitly approved.

## Execution Handoff

The JSON contract must be fixed first, after which Web and Swift codecs can be implemented in parallel against the same fixtures. The remaining work depends on both clients and live data migration carries high data-loss risk; use a reviewer between each repository implementation and before cutover.
