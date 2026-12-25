export default `
<div class="tl-tools">
  <span class="tl-label">TASKLINER</span>
  <button id="tlPull" type="button">pull</button><button id="tlSave" type="button">sync</button>
  
  <button id="tlMenuToggle" type="button" aria-expanded="false" aria-controls="tlMenu" aria-label="タスクライナー設定">☰</button>
</div>
<section id="tlMenu" class="tl-menu" hidden>
<div class="tl-settings-tabs" role="tablist" aria-label="設定カテゴリ"><button type="button" role="tab" id="tlSettingsTab-appearance" data-settings-tab="appearance" aria-controls="tlSettings-appearance" aria-selected="true" tabindex="0">表示</button><button type="button" role="tab" id="tlSettingsTab-behavior" data-settings-tab="behavior" aria-controls="tlSettings-behavior" aria-selected="false" tabindex="-1">動作</button><button type="button" role="tab" id="tlSettingsTab-repeat" data-settings-tab="repeat" aria-controls="tlSettings-repeat" aria-selected="false" tabindex="-1">定型</button><button type="button" role="tab" id="tlSettingsTab-sync" data-settings-tab="sync" aria-controls="tlSettings-sync" aria-selected="false" tabindex="-1">同期</button></div>
<div id="tlSettings-appearance" class="tl-settings-panel" role="tabpanel" aria-labelledby="tlSettingsTab-appearance">
  <label>タスクの文字サイズ <output id="tlFontValue">100%</output><input id="tlFont" type="range" min="50" max="140" step="5" value="100"></label>
  <label>システムの文字サイズ <output id="tlSystemFontValue">100%</output><input id="tlSystemFont" type="range" min="70" max="140" step="5" value="100"><small>見出し・設定・操作ボタン・同期表示。タスクの文字サイズとは独立。</small></label>
  <label>操作ボタン <output id="tlButtonValue">100%</output><input id="tlButton" type="range" min="50" max="150" step="5" value="100"></label>
  <label>メニュー・ヘッダー <output id="tlHeaderValue">100%</output><input id="tlHeader" type="range" min="50" max="150" step="5" value="100"></label>
  <label>行間 <output id="tlLineValue">100%</output><input id="tlLine" type="range" min="30" max="180" step="5" value="100"></label>
  <label>表示テーマ<select id="tlTheme"><option value="soft">Dusty Blue</option><option value="terminal">Terminal</option></select></label>
  <label>表示順<select id="tlOrder"><option value="custom">任意順</option><option value="markdown">Markdown順</option><option value="execution">実行ログ順</option></select></label>
  <div class="tl-menu-actions"><button id="tlMoveUp" type="button">選択タスク ↑</button><button id="tlMoveDown" type="button">選択タスク ↓</button><button id="tlCompact" type="button" aria-pressed="false">1行表示</button><button id="tlForceSave" type="button" hidden>下書きを照合</button></div>
</div>
<div id="tlSettings-behavior" class="tl-settings-panel" role="tabpanel" aria-labelledby="tlSettingsTab-behavior" hidden>
  <details id="tlV2SectionSettings"><summary>時間帯の動き</summary><label><input id="tlV2MovePast" type="checkbox"> 予定時刻を過ぎた未完了タスクを現在の時間帯へ移動</label></details>
<details><summary>運用日設定</summary><label>運用日の境目<select id="tlDayBoundaryHour"></select></label><button id="tlDayBoundaryReload" type="button">共有設定を再読込</button><button id="tlDayBoundarySave" type="button">運用日設定をGitHubへ保存</button><span id="tlDayBoundaryStatus" role="status"></span></details>
<details><summary>その他のタスク操作</summary>  <div id="tlTaskOperations"></div>
</details>
</div>
<div id="tlSettings-repeat" class="tl-settings-panel" role="tabpanel" aria-labelledby="tlSettingsTab-repeat" hidden>
  <nav><a href="https://plzsayyes3.github.io/taskliner_taskchute-line/master.html" target="_blank" rel="noopener">Master ↗</a><a href="https://plzsayyes3.github.io/taskliner_taskchute-line/repeat.html" target="_blank" rel="noopener">Repeat ↗</a></nav>
  <div class="tl-menu-actions"><button id="tlMasterPull" type="button">Master Pull</button><button id="tlGenerate" type="button">Repeatから生成</button><button id="tlRepeatNew" type="button">新規Repeat</button><button id="tlTecho" type="button">手帳からインポート</button></div>
  <form id="tlRepeatForm" class="tl-repeat-form" hidden>
    <div class="tl-repeat-heading"><strong>新規リピートタスク</strong><button id="tlRepeatCancel" type="button">閉じる</button></div>
    <label>タスク名 / Master<input id="tlRepeatTitle" type="text" autocomplete="off" required placeholder="タスク名を入力"></label>
    <div id="tlRepeatSuggestions" class="tl-repeat-suggestions"></div>
    <label>繰り返し<select id="tlRepeatRule">
      <option value="daily">毎日</option><option value="weekdays">曜日指定</option><option value="weekly">毎週</option>
      <option value="biweekly">隔週</option><option value="nth_weekday">第●曜日</option><option value="month_end">月末</option>
    </select></label>
    <label id="tlRepeatWeekdaysWrap" hidden>曜日指定（日0・月1・…・土6、カンマ区切り）<input id="tlRepeatWeekdays" value="1,2,3,4,5"></label>
    <label id="tlRepeatWeekdayWrap" hidden>曜日（日=0、土=6）<input id="tlRepeatWeekday" type="number" min="0" max="6" value="1"></label>
    <label id="tlRepeatNthWrap" hidden>第何週<input id="tlRepeatNth" type="number" min="1" max="5" value="1"></label>
    <label id="tlRepeatAnchorWrap" hidden>隔週の基準日<input id="tlRepeatAnchor" type="date"></label>
    <div class="tl-repeat-grid"><label>Section<input id="tlRepeatSection" placeholder="例: 7-9"></label><label>予定時刻<input id="tlRepeatTime" type="time"></label></div>
    <label>見積もり（分・空欄ならMasterの標準値）<input id="tlRepeatEstimate" type="number" min="0" step="5"></label>
    <button id="tlRepeatSave" type="submit">Repeatを保存</button>
    <p id="tlRepeatFeedback" role="status" aria-live="polite"></p>
  </form>
</div>
<div id="tlSettings-sync" class="tl-settings-panel" role="tabpanel" aria-labelledby="tlSettingsTab-sync" hidden>
  <label>TaskLinerデータ<select id="tlDataMode"><option value="v1">V1（Markdown）</option><option value="v2">V2（JSON）</option></select></label>
  <details><summary>GitHub同期設定</summary><label>Repository<input id="tlRepo" autocomplete="off"></label><label>Branch<input id="tlBranch" autocomplete="off"></label><label>Folder<input id="tlFolder" autocomplete="off"></label><label>Token<input id="tlToken" type="password" autocomplete="off"></label><button id="tlConfigSave" type="button">設定を保存</button></details>
  <div class="tl-menu-actions tl-recovery-actions"><button id="tlRecover" type="button">強制Pull（当日ローカル変更を破棄）</button><button id="tlRestoreBackup" type="button">復旧前に戻す</button></div>
  <p class="tl-recovery-help">V2は当日のGitHub版を正本として読み込み、端末の未同期変更と未送信操作を破棄します。GitHubに当日JSONがない場合は破棄せず中止します。他の日付は変更しません。</p>
</div>
</section>

<section id="tlReconcile" class="tl-reconcile" hidden aria-labelledby="tlReconcileTitle">
  <h2 id="tlReconcileTitle">同期内容の確認</h2><p id="tlReconcileReason"></p>
  <div class="tl-reconcile-preview"><article><h3 id="tlReconcileLeftTitle">Markdown</h3><pre id="tlReconcileLeft"></pre></article><article><h3 id="tlReconcileRightTitle">JSON</h3><pre id="tlReconcileRight"></pre></article></div>
  <div class="tl-reconcile-actions"><button id="tlChooseJSON" type="button">JSONからMarkdownを作り直す</button><button id="tlChooseMarkdown" type="button">MarkdownをJSONへ取り込む</button><button id="tlChooseReload" type="button">GitHub版を残す（強制Pull）</button><button id="tlChooseKeep" type="button">保留（上書きしない）</button></div>
</section>
<div class="tl-scroll"><div id="tlAppContent"></div></div>
<button id="tlStatusBar" class="tl-status-bar" type="button" data-tone="idle" aria-label="同期状態の詳細"><span id="tlSaveState" role="status" aria-live="polite">未確認 · Pull待ち</span><span id="tlStatusTime" hidden></span><span id="tlStatus"></span><span class="tl-status-chevron" aria-hidden="true">›</span></button>
<dialog id="tlStatusDialog"><h3>同期状態</h3><p id="tlStatusDetail"></p><button id="tlStatusClose" type="button">閉じる</button></dialog>
<div id="tlNote" class="tl-note" hidden><header><strong id="tlNoteTitle"></strong><button id="tlNoteClose" type="button">閉じる</button></header><article id="tlNoteBody"></article></div>
`;


