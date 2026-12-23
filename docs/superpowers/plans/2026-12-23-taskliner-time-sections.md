# TaskLiner時間帯セクション 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cockpid TaskLiner Web V2を、固定4時間帯への自動振り分け、期限超過タスクの設定可能な移動、セクションフィルターに対応させる。

**Architecture:** `settings.sections`を時間帯設定の唯一の共有情報源とし、V2タスクの`sectionID`へ振り分ける純粋な時間帯ロジックを追加する。V2 controllerが読込・追加・Repeat生成・境界越えを調整し、フィルター選択だけを端末内に保持する。

**Tech Stack:** JavaScript ES modules, DOM, localStorage, Node.js 22 built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-23-taskliner-time-sections-design.md`

## Global Constraints

- 設定タイムゾーンは`Asia/Tokyo`。
- 初期時間帯は`04:00–09:00`、`09:00–19:00`、`19:00–23:00`、`23:00–翌04:00`。
- 区間は開始時刻を含み、終了時刻を含まない。
- 日次JSONの`schemaVersion: 2`、taskID、orderKey、リンク、ログ形式を維持する。
- 期限超過の自動移動は既定で無効。今日のtodo/deferredのみを対象にする。
- 実行中と完了済みのタスク、過去日の記録は自動移動しない。
- V1画面、ネイティブ版、Markdown/実行ログのデータ形式は今回変更しない。

## Review Focus

- 23:00–04:00の跨日判定 — 時刻分類テストで境界4点と区間内を固定する。
- 既定無効時の期限超過 — overdue移動テストでsectionIDが変化しないことを確認する。
- 再読込による多重移動 — 初回移行テストで冪等性を確認する。
- 完了/実行中の保護 — 状態別テストでsectionIDとログが維持されることを確認する。
- フィルターで実行中カードを隠さない — V2描画テストで固定表示を確認する。

---

### Task 1: 時間帯設定と純粋な振り分けロジック

**Files:**
- Create: `workbench/taskliner/section-timing-v2.js`
- Create: `workbench/taskliner/section-timing-v2.test.js`
- Modify: `workbench/taskliner/settings-v2.js`
- Modify: `workbench/taskliner/settings-v2.test.js`
- Modify: `workbench/taskliner/fixtures/v2/settings-sections.json`

**Interfaces:**
- Produce `defaultSectionsV2()` returning stable UUID section records for the four exact initial ranges.
- Produce `sectionForTimeV2(sections, time)` returning the enabled section record or `null`; accept `HH:mm` and Date input.
- Produce `assignTaskSectionV2(task, sections, now, {initialMigration = false})` returning a copied task with the appropriate sectionID.
- Produce `migrateTimeSectionsSettingsV2(settings)` returning `{ settings, changed }`; once per unmarked settings document it replaces old manual sections with defaults and writes the marker.
- Add optional settings boolean `movePastTasksToCurrentSection`; decode legacy settings without the field as `false`.
- Add settings migration marker `timeSectionsVersion: 1`; migrate unmarked legacy section records to the four defaults and preserve all other settings fields.

- [x] Write failing tests for four exact boundaries, midnight wrap, invalid time, planned-time assignment, unplanned current-time assignment, and legacy settings migration.
- [x] Run `node --test workbench/taskliner/section-timing-v2.test.js workbench/taskliner/settings-v2.test.js`; confirm expected failures.
- [x] Implement default sections, assignment functions, and marker-based settings migration; validate the versioned four ranges cover 24h contiguously without overlap or gaps.
- [x] Run the focused tests and confirm pass; verify settings codec round-trips the new policy while preserving unknown properties.

### Task 2: Daily document migration and overdue policy

**Files:**
- Modify: `workbench/taskliner/section-timing-v2.js`
- Modify: `workbench/taskliner/section-timing-v2.test.js`
- Modify: `workbench/taskliner/daily-session-v2.js`
- Modify: `workbench/taskliner/daily-mutations-v2.js`

**Interfaces:**
- Produce `applyTimeSectionsToDailyV2(daily, { sections, now, movePastTasks, isCurrentOperationalDay })` returning `{ daily, changed }`.
- Planned tasks always map from `plannedTime`; unplanned tasks map only during first migration; later they keep sectionID.
- Overdue movement applies only when enabled, for current operational day and todo/deferred tasks whose planned time is earlier than now. Completed/running tasks are untouched.

- [x] Add tests for planned-time change, one-time no-plan migration, repeat application idempotency, disabled overdue policy, enabled overdue policy, status protection, and historical-day protection.
- [x] Run focused section timing tests and confirm they fail for the missing logic.
- [x] Implement migration and overdue policy without changing execution log or task order.
- [x] Run focused tests plus `node --test workbench/taskliner/daily-session-v2.test.js workbench/taskliner/daily-mutations-v2.test.js`.

### Task 3: Repeat and task creation integration

**Files:**
- Modify: `workbench/taskliner/repeat-v2.js`
- Modify: `workbench/taskliner/repeat-v2.test.js`
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/controller-v2-wiring.test.js`

**Interfaces:**
- Repeat-generated task sectionID uses plannedTime when present; otherwise keeps an enabled Repeat sectionID, or falls back to the current section.
- V2 quick-add derives sectionID from plannedTime; remove manual section selection from V2 quick-add.
- Editing plannedTime recomputes sectionID in the same V2 daily operation.

- [x] Add tests covering Repeat with plannedTime in each range, unplanned Repeat fallback, and V2 add/update assignment.
- [x] Run affected repeat and wiring tests and confirm failures first.
- [x] Implement V2 task and Repeat integration; leave V1 repeat creator unchanged.
- [x] Run `node --test workbench/taskliner/repeat-v2.test.js workbench/taskliner/controller-v2-wiring.test.js workbench/taskliner/daily-mutations-v2.test.js`.

### Task 4: Section filtering and presentation

**Files:**
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/view-markup.mjs`
- Modify: `workbench/taskliner/app.css`
- Modify: `workbench/taskliner/view.css`
- Modify: `workbench/taskliner/v2-ui-logic.js`
- Modify: `workbench/taskliner/v2-ui-logic.test.js`

**Interfaces:**
- Add multi-select filter state keyed by sectionID; all sections visible by default.
- Filter applies to the V2 task list only; current running card remains visible.
- Provide per-section toggles and “すべて表示”; preserve filter in localStorage.
- Display section labels from current settings; never infer V2 membership from Markdown headings or legacy `customOrder.sectionByTaskID`.

- [x] Add tests for filter subsets, all-visible reset, unknown/removed IDs, and running card exemption.
- [x] Run focused filter tests and confirm failure.
- [x] Implement the filter menu and time-range section headers with accessible labels.
- [ ] Run focused tests and inspect layout at narrow/mobile and desktop widths.

### Task 5: Persistence, migration safety, and full verification

**Files:**
- Modify: `workbench/taskliner/controller.mjs`
- Modify: `workbench/taskliner/controller-v2-wiring.test.js`
- Modify existing focused tests only if required by changed behavior.

- [x] Add a wiring test proving settings migration uses the latest expected GitHub head and initial daily section migration is persisted once; confirm logs and completed/running/past-day documents are unchanged.
- [x] Implement compare-and-swap settings migration, settings load, daily migration, overdue checks at V2 open and section boundary changes, and regular draft/Sync integration.
- [x] Verify failed settings/daily writes retain the local draft and never apply a partially migrated screen state.
- [x] Run focused tests for settings, session, migration, repeat, filter and wiring.
- [x] Run the full CI command: `node --test workbench/taskliner/*.test.js workbench/planner/*.test.js workbench/year-ring*.test.js`.
- [x] Review diff for V1, native, schemaVersion, task identity, ordering, and execution-log changes; confirm none were unintentionally altered.
