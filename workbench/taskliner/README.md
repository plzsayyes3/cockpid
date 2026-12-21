# Internal TaskLiner

Stage 1 of the DUO planner integration. `controller.mjs` exports `mount(container)` and reuses one instance.
Its result provides `element`, `root`, `getDate()`, `navigate(date)`, `exportMarkdown()`, `setVisible(bool)`, `save()`, `pull()`.
Reparent `element` when adding the planner; do not create another TaskLiner or copy its task data.

The view and task behavior were migrated from `plzsayyes3/taskliner_taskchute-line` commit
`55d44871aa8918dac614b4384f5b1322262b1bb7`. The previous loaders and runtime text replacements
were expanded during migration. `app.mjs`/`app.css`/`app-markup.mjs` are now static editable source;
there is no runtime fetch/eval/document.write or HTML patching. Helper modules and their behavioral tests
were retained. `template-store.mjs` removes the old iframe injection and uses the scoped client instead.

`sync.js` is DOM-independent and retains legacy config, dirty-day and known-SHA keys.
`github-client.js` scopes request pacing and rate-limit cooldown to TaskLiner, without replacing global fetch.
Normal Tasks use the same component planned for the future left-hand planner page.

## Workbench 2 daily data sharing

The interoperability path uses the native Workbench 2 contract on `plzsayyes3/mynotebook` `main`:

- `09_taskchute/daily/YYYY-MM-DD.json` is the structured daily document.
- `09_taskchute/YYYY-MM-DD.md` is the readable Markdown projection.
- `09_taskchute/execution-logs/YYYY-MM-DD.json` stores execution events.

`daily-document.js` and `execution-log.js` validate and project the shared formats. Unknown JSON
properties at the document, node, task, log, event and event-state levels are retained by both
clients. When a conflict occurs, the Web client compares its last-read daily JSON, its local draft,
and the latest JSON: it accepts a side only when the other side did not change, and stops when both
sides changed. Execution logs merge by event ID and reject conflicting reuse of an ID or opaque
field. `daily-repository.js` reads all files from one
Git commit and writes changed files as one Git Data commit. It can update multiple dates in the same
commit, so moving a task to tomorrow removes it from the source day and adds it to the destination
day atomically. It checks the branch head and each file before writing, advances `main` without
force, and verifies the committed content. A conflict keeps the local draft and blocks a one-sided
save until the pending move is retried.

When a day has only Markdown, the user is asked before the first stable-ID migration. If JSON and
Markdown disagree, the user can regenerate Markdown from JSON or import Markdown into JSON. A
Markdown import is refused when stable task IDs are missing while the execution log already refers
to stable IDs, because those events cannot be attached safely. Do not edit the canonical daily JSON
or event log directly in Obsidian; edit the Markdown projection there, then choose the import action
in TaskLiner. Workbench 2 remains able to read the same JSON, Markdown and event log.

The codec, conflict handling, and Git Data repository writer are covered by the TaskLiner test suite.
The production JSON/Markdown/log files were audited separately; the Web client itself has not yet
been deployed or used for a live write. A Web-to-Workbench 2 round trip on the deployed client is
still required before treating this as fully released.

Run `node --test workbench/taskliner/*.test.js` from the repository root.
Run the existing Workbench suite separately with `node --test workbench/*.test.js`.

Migration safety fix: moving a task to tomorrow also marks the target date dirty, so it can be
synchronized when that day is opened. This corrects the inherited missing notification.

## GitHub version recovery (2026-11-15)

The in-Workbench TaskLiner menu offers **GitHub版で復旧** and **復旧前に戻す** alongside the existing Pull, Sync and conflict-driven local overwrite. It operates on **only the selected date** in the configured TaskLiner repo/branch/folder, using GitHub API requests with `cache: no-store`. GitHub recovery reads the canonical JSON, Markdown projection, and execution log as one snapshot. Missing or invalid shared data leaves the local content intact. A normal Pull with local edits opens reconciliation instead of silently replacing them.

Before applying a successful recovery, a full Markdown copy is stored under app-local `localStorage` recovery keys. Recovery records are keyed by repo/branch/folder/date and never include GitHub credentials. This is device-local backup, **not an upload to GitHub**; Safari/PWA and native WKWebView have separate storage. Backups accumulate without automatic deletion to avoid silently discarding recovery data, so storage quota failure aborts the replacement. The Restore control brings back the most recent backup locally and deliberately blocks background sync until the user explicitly presses Sync; GitHub SHA conflict protection remains active.

GitHub recovery saves a device-local Markdown backup before applying the canonical shared snapshot. Restoring a backup imports it as a local draft and blocks background sync until the user explicitly presses Sync after review. Server-side concurrent edits still stop a save through head and file SHA checks; recovery does not disable optimistic concurrency. Test with `node --test workbench/taskliner/*.test.js`. The native shell only needs to reload the updated GitHub Pages site; no Swift recompilation is required.

## Repeat作成（2026-11-22）

Workbench内のTaskLinerで ☰ → **新規Repeat** を開き、タスク名（既存Masterまたは新規名）、繰り返しルール、必要ならセクション・時刻・見積もりを指定して保存します。保存先は従来の `09_taskchute/templates/repeats/*.md` で、独立したRepeat管理画面からも編集可能です。新規Masterも同時作成できます。ルールの検証と重複active Repeatの防止を行い、保存失敗時は原因をフォーム内に表示します。日次タスクは従来どおり「Repeatから生成」で追加します。新規Masterのインデックス更新がGitHub Actionsで反映される前は、端末内Masterキャッシュを当日の生成時に補います。

Test: `node --test workbench/taskliner/*.test.js`（repeat-creator.test.jsを含む）。


## Cross-client behavior

The Web controller reads and writes the same versioned daily JSON and execution log as Workbench 2. Markdown remains the readable projection. Recovery and restore controls retain a device-local Markdown backup; restoring a backup blocks background saving until the user explicitly chooses Sync after reviewing the imported data.
