# TaskLiner JSON v2 正本化とWeb・Workbench 2統合

日付: 2026-12-18  
状態: 実装計画レビュー待ち

## 目的

作業台Web版とWorkbench 2のTaskLinerを、mynotebookの共有リポジトリを介してMarkdown行の構造に依存しない共通JSONデータで運用する。JSONはアプリが読み書きする唯一の正本とし、Markdownは人が読み返す月次出力とする。

## 調査で確認した現状

- Web版の現行同期は`workbench/taskliner/sync.js`から`09_taskchute/YYYY-MM-DD.md`を読み書きするMarkdown単独方式であり、日次JSON v2や実行ログのリポジトリはまだない。
- Workbench 2のv1日次JSONとイベント型実行ログは存在する。ただし日次JSONの`nodes`は`rawLine`、`sourceLineIndex`などMarkdown行を保持し、再投影・検証にもMarkdown parserを使うため、タスク本体がMarkdownから独立していない。
- Web版はMarkdownファイル単体のContents API同期を行う。Workbench 2は日次JSON・Markdown・実行ログをGit Data APIで一括保存できる。
- Web版の日次競合処理はMarkdown本文・SHA単位、Workbench 2にはTask ID・フィールド単位の統合処理があり、競合規則が一致していない。
- 共有データのv1には`09_taskchute/templates/master-index.json`とMarkdown形式のMaster/Repeat定義があり、Workbench 2はそれらを読み込む。Web版にはTaskLiner向けJSON v2の定義リポジトリはまだない。
- ネイティブコードが読む`09_taskchute/operational-day-settings.json`は、2026-12-18時点のmynotebook mainには存在しない。セクションの共通設定もない。
- 2026-12-18の日次JSONは31タスクを含み、Markdownへの現行投影は一致する。実行ログには30イベントがあり、15種類のTask IDのうち日次JSONのTask IDと直接一致するものは3種類。残る12種類は自動で対応付けず、確認対象として保持する。

## 採用する構成

v1を読めない古いアプリから新データを分離するため、同じmynotebookリポジトリ内にv2の保存先を作る。

```text
09_taskchute/v2/settings.json
09_taskchute/v2/daily/YYYY-MM-DD.json
09_taskchute/v2/execution-logs/YYYY-MM-DD.json
09_taskchute/v2/templates/masters/{id}.json
09_taskchute/v2/templates/repeats/{id}.json
09_taskchute/v2/templates/master-index.json
09_taskchute/monthly/YYYY-MM.md
```

既存v1のMarkdown・JSON・テンプレート・ログは削除も上書きもしない。JSON Schemaと合成フィクスチャを`09_taskchute/v2/schema/`に置く。WebとSwiftの実装は同じフィクスチャを使って適合性を検証する。

## 日次タスク形式

日次JSONは`schemaVersion: 2`、`operationalDate`、順序付き`tasks`を持つ。タスクは永続UUID、タイトル、状態、`sectionID`、`orderKey`、見積もり、Master/Repeat参照、予定時刻、リンク、実行中なら`activeExecutionID`を持つ。日次JSONにはMarkdownの生行番号・原文を必須項目として持たせない。未知属性は保存時に保持する。

リピートから生成される各発生日のタスクには新しいTask IDを発行する。日付変更で移動する未完了タスクは同じTask IDを維持する。

## 設定・セクション

`settings.json`は`schemaVersion`、`timezone: "Asia/Tokyo"`、運用日境界（初期値04:00）、セクション一覧を持つ。セクションには固定ID、名前、表示順、時間帯、有効状態を持たせる。

タスクと実行イベントはセクションIDを参照する。名前変更後もIDを維持する。無効化したセクションは物理削除せず、履歴のID参照を残す。過去ログは記録されたセクションID・実行時刻・実行順を維持し、表示名には現行設定を使う。時間帯変更によって過去のタスク所属や時刻を遡及変更しない。

## 実行ログ

イベントは一意な`eventID`、再送識別用`operationID`、`taskID`、連続実行単位の`executionID`、イベント種別、ISO 8601日時、記録時点のタスク名・セクションIDを持つ。日次タスク状態とイベントログを同一コミットで更新する。実行時間と月次集計はイベントから計算する。

同じ`eventID`の内容一致は重複として無視し、異なる内容での再利用は競合にする。日付入りbase64文字列の`taskKey`を新形式の同一性判定に使わない。
旧ログにeventIDがない場合は、source path・source content digest・record indexから決定的なeventID/operationIDを作り、dry-run再実行で同じIDにする。

## 日付変更と実行中タスク

運用日はAsia/Tokyo、標準境界は午前4時。完了済みは過去日に残し、未開始・未完了タスクと実行中タスクは今日へ移す。実行中タスクの開始日時と`executionID`を保ち、日付変更で分割・終了しない。

iOSアプリが停止中に境界時刻の処理を保証するサーバーは追加しない。画面表示、復帰、同期時に未処理の移動を追いつかせる。複数日分の追いつき処理は、Task ID・source/target dateで冪等にする。

## 月次Markdown

MarkdownはJSON・ログから手動生成する月次読み返し用出力とする。開始した運用日でまとめ、開始・終了・実績時間を出力する。月をまたぐ実行も開始月に含める。同じ月の再生成は決定的で、既存の日次Markdownは変更しない。MarkdownからJSONへの逆同期は行わない。

## 競合・保護

- 同じ基準SHAに対して三者比較を行う。
- 異なるタスクまたは異なるフィールドの変更は自動統合する。
- 同じフィールドの競合、削除対編集、曖昧なID対応は保存を止め、下書きを保持する。
- 実行ログはeventIDで和集合統合する。同一IDの異なる本文は解決が必要な競合にする。
- 複数の日次JSON・ログ・設定を変更する操作はGit Data APIの一コミットにまとめ、branch headを比較してからrefを進める。force更新はしない。
- 旧アプリはv1領域へ書き続ける可能性がある。v2領域は物理的に分け、切替案内をアプリに表示する。GitHubへの直接API書込みだけで旧ビルドをサーバー側から確実に識別・停止することはできない。

## ID不一致の移行方針

日次JSONに一致しない既存ログはタイトルから推測しない。移行dry-runで不一致一覧を作り、利用者が対応付けを確認する。確定できないイベントは`assignmentStatus: "unassigned"`にして`taskID`を付けず、旧task keyと元イベントpayloadを保持する。削除・自動再割当はしない。移行データのGitHub書込みはdry-run・検証・バックアップ後の明示承認まで行わない。

## 段階

1. v2 schemaと合成フィクスチャを定義する。
2. Web・ネイティブ双方にcodec、validator、保存・競合ルールを実装する。
3. 共通設定、セクション、JSON Master/Repeatを共有する。
4. 運用日境界での移動と連続実行を実装する。
5. 月次Markdown出力を実装する。
6. ID不一致を手動確認し、dry-run・バックアップ・ロールバックを用意する。
7. 両クライアントのフィクスチャ往復を検証後、ユーザー承認のもとで本番データを移行する。

## 未決事項

- 12種類の不一致Task IDについて、利用者が対応を確認できないものは未解決履歴として残し、タスクへ結び付けない。
- 本計画では4時境界をアプリ表示・復帰・同期時に処理する。停止中の厳密な時刻実行が必要になった場合は別途サーバー処理を検討する。
