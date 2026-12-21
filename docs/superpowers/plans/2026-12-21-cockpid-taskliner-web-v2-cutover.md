# cockpid作業台TaskLiner Web V2移行 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cockpid作業台のWeb TaskLinerをV2へ移し、スマートフォンとパソコンで日常利用できる状態にしてから、本番の読み書き先をV2へ切り替える。

**Architecture:** 既存の`09_taskchute/v2/` codec/repository/operation modulesを完成させ、Webの通常画面をV2 sessionへ接続する。V1は移行元として読み取り、既存ファイルを保持する。移行監査と照合後に本番WebをV2へ切り替え、ネイティブは後続工程に残す。

**Tech Stack:** cockpid作業台のJavaScript、Node.js組込test runner、GitHub Git Data API、GitHub Pages配信。

**Spec:** `docs/superpowers/specs/2026-12-21-cockpid-taskliner-web-v2-cutover-design.md`

## Global Constraints

- ネイティブアプリはWeb切替中V1のまま使う。
- V1のMarkdown、JSON、実行ログ、Master/Repeat定義は削除・上書きしない。
- 既存V2ファイルは監査なしに上書きしない。
- 実行ログIDの曖昧な対応付けや再発行を行わない。
- 同じ操作で複数ファイルを変更する場合は一つの非強制Git commitで保存する。
- スマートフォンとパソコンの表示・操作を本番切替前に確認する。

## Review Focus

- V1/V2日付境界（04:00）とタイムゾーン: 既存日付判定テストと運用日境界テストで確認する。
- 既存V2日次ファイルとV1移行元の衝突: 監査・dry-runで双方のSHAと差分を報告する。
- 古い・不正な実行ログID: 移行監査で原文保持し、未割当として出力する。
- GitHub保存途中の競合・不確定応答: Repository testsで下書き保持と冪等再送を確認する。
- 小さい画面幅の主要操作: 画面確認で入力、一覧、開始/終了、Pull/Syncを実機サイズで確認する。

---

### Task 1: 現在のV2作業を棚卸しし、Web通常経路を特定する

**Files:**
- Inspect: `workbench/taskliner/controller.mjs`
- Inspect: `workbench/taskliner/daily-repository-v2.js`
- Inspect: `workbench/taskliner/*-v2.js` and paired tests
- Modify: `workbench/taskliner/controller-v2-wiring.test.js`

**Interfaces:**
- Existing V2 entry points: `createDailyRepositoryV2`, `createDailySessionV2`, `TaskLinerTemplateStoreV2`, `TaskLinerTaskOperationCoordinatorV2`.
- Preserve all existing V1 component behavior until the V2 default path is accepted.

- [ ] Identify which V1 features lack V2 equivalents and list them against add/edit/delete/reorder, task execution, repeat/master, sync/pull, sorting, and responsive layout.
- [ ] Add controller wiring assertions that normal mount selects the V2 session and does not initialize V1 write handlers after cutover configuration.
- [ ] Keep a deliberate V1 fallback selector only for rollback/testing; normal production default is V2 after data copy.

### Task 2: Finish V2 day, settings, template, and operation flows

**Files:**
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/daily-session-v2.js`
- Modify: `workbench/taskliner/daily-mutations-v2.js`
- Modify: `workbench/taskliner/task-operation-coordinator-v2.js`
- Modify: `workbench/taskliner/template-store-v2.js`
- Modify paired `*.test.js`

**Interfaces:**
- V2 repository owns reads and writes under `09_taskchute/v2/` only.
- Session performs add/update/delete/reorder/status changes and execution events with optimistic SHA checks.
- Templates use stable Master/Repeat IDs and generate repeat instances with fresh daily Task IDs.

- [ ] Connect all existing TaskLiner actions to V2 session operations, including repeat generation and link fields.
- [ ] Ensure running-task controls preserve the active execution and do not start the next task after a failed save.
- [ ] Confirm Pull/Sync reports progress and outcome, retains queued operations offline, and never writes to V1 paths.
- [ ] Add/adjust focused tests for each missing V1 capability and conflict path.

### Task 3: V1-to-V2 dry-run and migration bundle

**Files:**
- Modify: `workbench/taskliner/migration-audit-v2.js`
- Modify: `workbench/taskliner/migration-dry-run-v2.js`
- Modify: `workbench/taskliner/daily-migration-dry-run-v2.js`
- Modify paired `*.test.js`
- Create: `workbench/taskliner/migration-report-v2.mjs`

**Interfaces:**
- `auditLegacyData(snapshot) -> MigrationReport` is read-only.
- `prepareV2(snapshot, confirmedMappings) -> V2Bundle` is deterministic and does not write.
- Report records source commit/file SHAs, counts, schema failures, ID matches, conflicts, and unresolved events.

- [ ] Read V1 Markdown/JSON/log and Master/Repeat sources without mutation and produce date-scoped migration candidates.
- [ ] Reconcile the existing V2 directory before preparing each date; classify identical, mergeable, and conflicting files.
- [ ] Preserve unknown fields and legacy event payloads; do not infer task identity from titles.
- [ ] Add tests for empty/missing files, invalid dates, duplicate task IDs, malformed logs, existing V2 collisions, and no-write guarantees.

### Task 4: Copy and verify V1 data into V2

**Files:**
- Modify/create: `workbench/taskliner/migration-apply-v2.js`
- Modify: `workbench/taskliner/daily-repository-v2.js`
- Create: `workbench/taskliner/migration-apply-v2.test.js`
- Create: `09_taskchute/v2/migration/` report and backup manifest in mynotebook

**Interfaces:**
- `applyMigration({report, confirmedMappings, expectedHead}) -> commitResult` writes only validated V2 allowlisted paths.
- V1 source files remain unchanged; migration manifest pins source commit and per-file SHA.

- [ ] Build the exact migration bundle from the current V1 source and current V2 destination snapshots.
- [ ] Verify task counts, status, estimate, section, IDs, repeat references, and event totals before writing.
- [ ] Apply non-conflicting copies in one ordinary commit; leave unresolved collisions out and report them.
- [ ] Re-read committed V2 files and compare to the planned bundle before marking the copy complete.

### Task 5: Responsive Web experience and production default

**Files:**
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/app.css`
- Modify: `workbench/taskliner/view.css`
- Modify: TaskLiner mount and surrounding Workbench page styles as required
- Modify: `workbench/taskliner/README.md`

**Interfaces:**
- Normal mount selects V2 after a verified migration marker is present.
- V2 mode works at phone and desktop widths and keeps V1 rollback configuration available.

- [ ] Replace the temporary V2-only panel with the normal TaskLiner view connected to V2 data.
- [ ] Preserve essential V1 controls and keyboard/accessibility behaviors in responsive layouts.
- [ ] Prevent startup from silently falling back to stale V1 data when V2 is missing or invalid; show a recoverable message.
- [ ] Ensure Home embedding and standalone workbench mount use the same V2 repository/session.

### Task 6: Acceptance and deployment cutover

**Files:**
- Modify: `workbench/taskliner/integration.test.js`
- Modify: `workbench/taskliner/README.md`
- Modify: deployment configuration only if required by actual GitHub Pages pipeline

- [ ] Run the TaskLiner test suite and existing Workbench tests; resolve failures before publishing.
- [ ] Check phone and desktop layouts, Pull, Sync, task CRUD, running task start/end, Repeat creation, and conflict recovery against disposable or already-copied V2 data.
- [ ] Confirm the migration manifest and V1 source file SHAs remain unchanged.
- [ ] Publish the Web V2 default only after migration verification; confirm the deployed asset revision serves the V2 controller.
- [ ] Record the rollback procedure and leave native V1 unchanged for the next phase.

### Task 7: Native migration handoff

**Files:**
- Modify: `docs/superpowers/specs/2026-12-18-taskliner-json-v2-design.md`
- Modify: `docs/superpowers/plans/2026-12-18-taskliner-json-v2-unification.md`
- Modify: `workbench/taskliner/README.md`

- [ ] Mark Web V2 cutover status and unresolved migration items.
- [ ] Document the stable V2 paths and acceptance results for native follow-up.
- [ ] Do not change or deploy native V2 as part of the Web cutover.
