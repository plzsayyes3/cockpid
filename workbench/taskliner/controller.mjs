import {applySystemFont,bindSystemFont} from '../planner/system-font.mjs?v=20261225-system-font1';
import {draftStorage,syncStatusView} from './view-logic.mjs?v=20261221-taskliner-v2-phase1';
import './task-markdown.js?v=20261210-json';
import './task-ui-actions.js';
import './taskliner-date.js?v=20261218-jstfix1';
import './template-core.js';
import './daily-integration.js';
import './daily-document.js?v=20261210-json';
import './daily-merge.js?v=20261210-json';
import './execution-log.js?v=20261210-json';
import './daily-repository.js?v=20261221-sha-guard';
import './task-note-pull.js';
import './techo-import.js';
import './sync.js?v=20261210-json';
import './recovery.js?v=20261221-force-sync';
import './github-client.js';
import {createTaskApp} from './app.mjs?v=20261220-parity';
import {createTemplateStore} from './template-store.mjs?v=20261221-taskliner-v2-phase1';
import {setupRepeatCreator} from './repeat-creator.mjs?v=20261221-taskliner-v2-phase1';
import appMarkup from './app-markup.mjs?v=20261220-parity';
import viewMarkup from './view-markup.mjs?v=20261225-system-font1';
import {createDailyRepositoryV2,dailyV2Paths} from './daily-repository-v2.js?v=20261224-rail-sync1';
import {createDailySessionV2} from './daily-session-v2.js?v=20261224-task-guard2';
import {createIndexedTaskStore,createLocalRepositoryV2} from './local-repository-v2.js?v=20261224-rail-sync1';
import {createTemplateStoreV2} from './template-store-v2.js';
import {generateDueRepeatsV2} from './repeat-v2.js?v=20261223-time-sections';
import {tokyoMorningDate,morningPreparedV2,prepareMorningV2} from './morning-preparation-v2.js?v=20261223-time-sections';
import {decodeSettingsV2,encodeSettingsV2} from './settings-v2.js?v=20261223-time-sections';
import {assignTaskSectionV2,migrateTimeSectionsSettingsV2} from './section-timing-v2.js?v=20261224-task-guard2';
import {executionStartAtV2,estimatedCompletionAtV2,formatTokyoDateTimeLocalV2,validateSpecifiedEndTimeV2,sectionGroupsV2,visibleTasksForSectionsV2,operationalTimeOrderV2,reorderVisibleTaskIDsV2,previousExecutionEndV2,validateSpecifiedStartTimeV2} from './v2-ui-logic.js?v=20261224-task-guard2';

let instance;
export function mount(container,{mode='normal'}={}){
  if(!instance)instance=createInstance(container.ownerDocument);
  container.replaceChildren(instance.element);
  instance.setLayoutMode(mode);
  instance.setVisible(true);
  return instance;
}

function createInstance(ownerDocument){
  const element=ownerDocument.createElement('div');
  element.style.cssText='height:100%;min-height:0;display:block';
  element.dataset.taskliner='native';
  const root=element.attachShadow({mode:'open'});
  const styles=['app.css','view.css'].map(file=>`<link rel="stylesheet" href="${new URL(file+'?v=20261225-system-font1',import.meta.url)}">`).join('');
  root.innerHTML=styles+`<div class="tl-body">${viewMarkup}</div>`;
  const body=root.querySelector('.tl-body'),$=id=>root.getElementById(id);
  applySystemFont(element);bindSystemFont($('tlSystemFont'),$('tlSystemFontValue'));
  const v2Panel=ownerDocument.createElement('section');v2Panel.hidden=true;v2Panel.style.cssText='height:100%;min-height:0;overflow:auto;padding:16px;box-sizing:border-box;background:var(--panel);color:var(--text)';
  v2Panel.className='tl-v2-panel';
  v2Panel.innerHTML='<header class="tl-v2-heading"><div id="tlV2Date" class="tl-v2-date"></div><div class="tl-v2-header-actions"><button id="tlV2PullIcon" type="button" aria-label="GitHub最新版を読み込む" title="GitHub最新版を読み込む"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4M5 17v3h14v-3"/></svg></button><button id="tlV2SyncIcon" type="button" aria-label="変更を同期" title="変更を同期"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6m-5 4a8 8 0 0 0 14 5l3-3m0 6v-6h-6"/></svg></button><button id="tlV2MenuIcon" type="button" aria-label="設定" title="設定"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button></div><div id="tlV2Summary" class="tl-v2-summary"></div></header><div id="tlV2Current" class="tl-v2-current" hidden></div><div class="tl-v2-list-tools"><label class="tl-v2-completed"><input id="tlV2HideCompleted" type="checkbox" aria-label="完了を隠す" checked><span class="tl-v2-tool-text"> 完了を隠す</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0"/><path class="tl-v2-eye-slash" d="M3 3l18 18"/></svg></label><button id="tlV2FilterToggle" type="button" aria-expanded="false" aria-label="時間帯" title="時間帯"><span class="tl-v2-tool-text">時間帯</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg></button><button id="tlV2Undo" type="button" disabled aria-label="元に戻す" title="元に戻す"><span class="tl-v2-tool-text">↶ 元に戻す</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"/></svg></button><button id="tlV2ReorderMode" type="button" aria-label="並び替えモード" title="並び替えモード" aria-pressed="false"><span class="tl-v2-tool-text">並び替え</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h12M4 12h12M4 18h12M20 5v14m-3-3 3 3 3-3"/></svg></button><button id="tlV2SortMode" type="button" aria-label="開始時刻順" title="任意順／開始時刻順" aria-pressed="false"><span class="tl-v2-tool-text">↑↓</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20V4L4 8m4-4 4 4M16 4v16l-4-4m4 4 4-4"/></svg></button><button id="tlV2AddToggle" type="button" aria-expanded="false" disabled aria-label="タスク追加" title="タスク追加"><span class="tl-v2-tool-text">＋ 追加</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button></div><div id="tlV2FilterMenu" class="tl-v2-filter-menu" hidden></div><form id="tlV2Add" class="tl-v2-add" hidden><input name="title" required maxlength="200" placeholder="タスク名"><input name="estimate" type="number" min="0" max="1440" step="5" value="5" aria-label="見積もり分"><input name="plannedTime" type="time" aria-label="予定時刻"><select name="sectionID" aria-label="セクション" required></select><input name="link" type="url" placeholder="リンク（任意）"><button type="submit">追加</button></form><button id="tlV2GenerateRepeats" type="button">Repeatから今日分を作成</button><div id="tlV2Tasks" class="tl-v2-tasks"></div><p id="tlV2Message" role="status" aria-live="polite" hidden></p><dialog id="tlV2EndDialog" class="tl-v2-end-dialog"><form id="tlV2EndForm"><h3>終了メニュー</h3><fieldset id="tlV2EndChoices"><legend>終了時刻</legend><label><input type="radio" name="endTiming" value="now" checked>現在時刻</label><label><input type="radio" name="endTiming" value="estimate">見積もり時刻</label><label><input type="radio" name="endTiming" value="custom">時間指定</label></fieldset><label id="tlV2CustomEnd">終了日時<input id="tlV2EndAt" type="datetime-local" step="60" required></label><label id="tlV2InterruptOption"><input id="tlV2Interrupt" type="checkbox">中断（同じタスクを複製）</label><label id="tlV2NextOption"><input id="tlV2StartNext" type="checkbox">次のタスクを開始</label><p id="tlV2EndError" role="status" aria-live="polite"></p><div class="tl-v2-end-actions"><button id="tlV2EndCancel" type="button">キャンセル</button><button type="submit" value="end-only">終了</button><button id="tlV2LegacyNext" type="submit" value="next">指定時刻で終了して次へ</button></div></form></dialog>';
  body.insertBefore(v2Panel,root.querySelector('.tl-scroll'));
  $('tlAppContent').innerHTML=appMarkup;
  $('tlV2PullIcon').onclick=()=>$('tlPull').click();$('tlV2SyncIcon').onclick=()=>$('tlSave').click();
  // Running controls stay immediately above the list, not in a bottom overlay.
  const pinned=ownerDocument.createElement('div');pinned.className='tl-pinned';
  root.querySelector('.app').prepend(pinned);pinned.append(root.querySelector('.top'),$('mobileRunningDock'));
  const scroll=root.querySelector('.tl-scroll');
  let rememberedScrollTop=0;
  const document=new Proxy(ownerDocument,{get(target,key){
    if(key==='body'||key==='documentElement'||key==='head')return body;
    if(key==='activeElement')return root.activeElement;
    if(key==='getElementById')return id=>root.getElementById(id);
    if(key==='querySelector')return selector=>root.querySelector(selector);
    if(key==='querySelectorAll')return selector=>root.querySelectorAll(selector);
    if(key==='addEventListener')return root.addEventListener.bind(root);
    if(key==='removeEventListener')return root.removeEventListener.bind(root);
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
  }});
  // Same GitHub Pages origin: retain TaskLiner keys and use Workbench's token if needed.
  const storage={getItem(key){const value=localStorage.getItem(key);return key==='taskliner_github_sync_token_v1'&&!value?localStorage.getItem('zen-note-github-token'):value},setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)};
  let selectedDataMode=storage.getItem('taskliner_data_mode_v1')==='v2'?'v2':'v1';
  const request=globalThis.TaskLinerGithubClient.createGithubFetch({storage,fetch:(url,options={})=>{const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);return globalThis.fetch(url,{...options,signal:controller.signal}).finally(()=>clearTimeout(timer))}});
  const messages=new EventTarget();let visible=true,suppressDirty=false,app,timer=null,navigating=false,recoveryBusy=false,pullBusy=false,dayBase=null,activeExecutionLog=null,lastCanonicalDocument=null,reconciliation=null,pendingExecutionKind=null,pendingHandoff=null;
  try{pendingHandoff=JSON.parse(storage.getItem('taskliner_pending_handoff_v1')||'null')}catch{pendingHandoff=null}
  const callbacks={document,top:{location:globalThis.location},location:globalThis.location,
    TaskLinerMarkdown:globalThis.TaskLinerMarkdown,TaskLinerDailyDocument:globalThis.TaskLinerDailyDocument,TaskLinerExecutionLog:globalThis.TaskLinerExecutionLog,TaskLinerTaskUIActions:globalThis.TaskLinerTaskUIActions,TaskLinerDate:globalThis.TaskLinerDate,TaskLinerTemplates:globalThis.TaskLinerTemplates,
    TaskLinerHostBridge:{postToSyncShell(_window,message){if(message.type==='tasks-updated'&&app)handleMessage(message);else queueMicrotask(()=>handleMessage(message));return true}},
    addEventListener:(type,fn)=>messages.addEventListener(type,fn),removeEventListener:(type,fn)=>messages.removeEventListener(type,fn),
    postMessage(message){messages.dispatchEvent(new MessageEvent('message',{data:message}))},
    open:globalThis.open.bind(globalThis),confirm:globalThis.confirm.bind(globalThis),prompt:globalThis.prompt.bind(globalThis)
  };
  callbacks.self=callbacks;const window=callbacks;
  let statusError=false,saveInFlight=null,verifiedDay=null,verifiedAt=null;
  let v2VerifiedDate=null,v2VerifiedAt=null,v2PendingCount=0,v2Syncing=false,v2Timer=null;
  const status=text=>{if(!statusError)$('tlStatus').textContent=text;refreshStatus()};
  const fail=error=>{statusError=true;$('tlStatus').textContent=error?.message||String(error);if(reconciliation)$('tlReconcileReason').textContent=$('tlStatus').textContent;refreshStatus()};
  function refreshStatus(){
    if(selectedDataMode==='v2'){
      const date=app?.getDate(),pending=(v2Session?.pending()||[]).length+v2PendingCount,working=v2Loading?(v2LoadStage||'読込中…'):v2Busy?(v2LoadStage||'処理中…'):v2Syncing?'同期中…':'',verified=!!(date&&v2VerifiedDate===date);
      if(working&&!v2WorkingSince)v2WorkingSince=Date.now();if(!working)v2WorkingSince=0;const seconds=v2WorkingSince?Math.floor((Date.now()-v2WorkingSince)/1000):0;const view=syncStatusView({state:v2Error?'error':'',dirty:pending>0,count:pending,working:working?`${working} · ${seconds}秒`:working,verified,error:!!v2Error});
      const bar=$('tlStatusBar'),label=$('tlSaveState'),time=$('tlStatusTime');
      $('tlForceSave').hidden=true;
      if(label.textContent!==view.label)label.textContent=view.label;
      bar.dataset.tone=view.tone;bar.dataset.alert=String(view.tone==='alert');
      time.textContent=view.tone==='current'&&v2VerifiedAt?new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo',hourCycle:'h23'}).format(v2VerifiedAt):'';
      time.hidden=!time.textContent;
      $('tlStatusDetail').textContent=[view.label,time.textContent?'最終確認: '+time.textContent+' (JST)':'',v2Panel.querySelector('#tlV2Message')?.textContent,working&&seconds>=15?'通信やデータ取得に時間がかかっています。処理の完了またはエラー表示をお待ちください。':'',pending?'端末に保持した変更はSyncで再送できます。':''].filter(Boolean).join('\n');
      return;
    }
    const state=$('tlSaveState').dataset.state||'',date=app?.getDate(),dirty=!!(date&&sync.isDirty(date));
    const working=pullBusy?'読込中…':saveInFlight||state==='saving'?'同期中…':recoveryBusy?'復旧処理中…':'';
    const view=syncStatusView({state,dirty,count:dirty?readDraft(date)?.count:0,working,verified:!!(date&&verifiedDay===date),error:statusError});
    const bar=$('tlStatusBar'),label=$('tlSaveState'),time=$('tlStatusTime');
    $('tlForceSave').hidden=state!=='conflict';
    if(label.textContent!==view.label)label.textContent=view.label;
    bar.dataset.tone=view.tone;bar.dataset.alert=String(view.tone==='alert');
    time.textContent=view.tone==='current'&&verifiedAt?new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo',hourCycle:'h23'}).format(verifiedAt):'';
    time.hidden=!time.textContent;
    $('tlStatusDetail').textContent=[view.label,time.textContent?'最終確認: '+time.textContent+' (JST)':'',$('tlStatus').textContent,dirty?'端末に保持した変更はSyncで再送できます。':''].filter(Boolean).join('\n');
  }
  $('tlStatusDialog').insertBefore($('tlReconcile'),$('tlStatusClose'));
  const statusForcePull=ownerDocument.createElement('button');
  statusForcePull.type='button';statusForcePull.textContent='強制Pull（GitHubを正とする）';
  statusForcePull.id='tlStatusForcePull';statusForcePull.hidden=true;
  $('tlStatusDialog').insertBefore(statusForcePull,$('tlStatusClose'));
  statusForcePull.onclick=()=>{$('tlStatusDialog').close();$('tlRecover').click()};
  $('tlStatusBar').onclick=()=>{statusForcePull.hidden=selectedDataMode!=='v2';statusForcePull.disabled=v2Busy||v2Loading||v2Syncing;$('tlStatusDialog').showModal()};
  $('tlStatusClose').onclick=()=>{$('tlStatusDialog').close()};
  new MutationObserver(refreshStatus).observe($('tlSaveState'),{attributes:true,attributeFilter:['data-state']});

  let v2LoadStage='',v2WorkingSince=0;
  const loadStage=stage=>{v2LoadStage=stage;refreshStatus()};
  let v2Session=null,v2Settings=null,v2Busy=false,v2Loading=false,v2Error=null,v2AddOpen=false;
  let v2HiddenSections=[];try{const saved=JSON.parse(storage.getItem('taskliner_v2_hidden_sections_v1')||'[]');if(Array.isArray(saved))v2HiddenSections=[...new Set(saved.filter(id=>typeof id==='string'))]}catch{v2HiddenSections=[]}
  const v2Message=text=>{
    const message=v2Panel.querySelector('#tlV2Message');
    message.textContent=text;
    // Keep routine status in the existing status detail, and show actionable warnings inline.
    message.hidden=!text||!/(できません|ありません|未送信|保留中|保持しています|停止)/.test(text);
  };
  const v2Date=()=>app.getDate();
  const v2Store=createIndexedTaskStore();
  let v2LocalRepository, v2Namespace, v2AuthToken, v2Undo=null;
  let v2InitialPull = false,v2RefreshAfterAction=false,v2MorningRunning=false,v2MorningRetryAt=0;
  let lastOperationalDate=globalThis.TaskLinerDate.operationalDayKey(new Date(),4);
  function v2Repository(){
    const config=sync.config(), namespace=JSON.stringify([config.repo,config.branch,config.folder]);
    if(namespace!==v2Namespace||config.token!==v2AuthToken){
      v2InitialPull=false;v2Undo=null;v2MorningRetryAt=0;
      v2LocalRepository=createLocalRepositoryV2({remote:sync.v2Repository(request),store:v2Store,namespace});
      v2Namespace=namespace;v2AuthToken=config.token;
    }
    return v2LocalRepository;
  }
  async function updateV2Status(){
    const date=v2Date(), state=await v2Repository().status(date);
    v2PendingCount=state.count;
    v2VerifiedDate=state.verifiedAt?date:null;
    v2VerifiedAt=state.verifiedAt?new Date(state.verifiedAt):null;
    refreshStatus();
  }
  function scheduleV2Sync(){
    clearTimeout(v2Timer);
    if(selectedDataMode!=='v2'||!sync.config().token||v2Error?.code==='TASKLINER_V2_CONFLICT'||!(v2PendingCount||v2Session?.pending().length))return;
    v2Timer=setTimeout(()=>{
      if(v2Busy||v2Loading||v2Syncing){scheduleV2Sync();return}
      syncV2(true).catch(()=>{});
    },60000);
  }
  async function syncV2(upload,{dayOnly=false}={}){
    if(v2Busy||v2Loading||v2Syncing)return;
    const repository=v2Repository(), date=v2Date();
    v2Syncing=true;v2Error=null;refreshStatus();
    try{
      // Recover old-version operation journals into the local database first.
      if(upload&&v2Session?.pending().length){
        v2Busy=true;
        try{loadStage('未同期記録の再適用中…');await v2Session.replay(date)}finally{v2Busy=false;v2LoadStage='';refreshStatus()}
      }
      await repository.sync(date,upload,{dayOnly});
      if(selectedDataMode==='v2'&&date===v2Date()&&repository===v2Repository()){
        if(!v2Busy){
          // A background read of an unchanged snapshot must not replace an open editor.
          const snapshot=v2Session?.current();
          const paths=dailyV2Paths(date),local=dayOnly&&snapshot?.dateKey===date?await repository.readFiles([paths.daily,paths.log]):null;
          if(!local||local.headSHA!==snapshot.headSHA)await refreshV2();
        }else v2RefreshAfterAction=true;
      }
      await updateV2Status();
      if(!v2Busy&&date===v2Date())v2Message(v2PendingCount?'端末に未送信の変更があります。':upload?'GitHubと同期しました。':'GitHubの最新内容を取り込みました。');
    }catch(error){v2Error=error;v2Message('同期できませんでした。端末の記録を保持しています。'+error.message);throw error}
    finally{v2Syncing=false;refreshStatus();scheduleV2Sync()}
  }
  function autoPullV2(){
    if(!visible||!element.isConnected||ownerDocument.visibilityState!=='visible'||selectedDataMode!=='v2'||!v2InitialPull||!sync.config().token||v2Busy||v2Loading||v2Syncing||v2MorningRunning||v2Error?.code==='TASKLINER_V2_CONFLICT'||v2PendingCount||v2Session?.pending().length)return;
    // Reads only the selected daily JSON and execution log. Unsent changes
    // continue through the existing guarded upload queue instead.
    void syncV2(false,{dayOnly:true}).catch(()=>{});
  }
  function taskLinkIcon(anchor){const svg=ownerDocument.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','18');svg.setAttribute('height','18');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','2');svg.setAttribute('stroke-linecap','round');svg.setAttribute('aria-hidden','true');const path=ownerDocument.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2');svg.append(path);anchor.replaceChildren(svg);anchor.style.display='inline-flex';anchor.style.alignItems='center';}
  let v2ReorderMode=false,v2TimeOrder=storage.getItem('taskliner_v2_time_order_v1')==='1';
  function displayOrderV2(tasks){return v2TimeOrder?operationalTimeOrderV2(tasks):tasks}
  function firstVisibleNextV2(tasks,runningID){return sectionGroupsV2(displayOrderV2(visibleTasksForSectionsV2(tasks.filter(task=>task.taskID!==runningID&&['todo','deferred'].includes(task.status)),v2HiddenSections)),v2Settings?.sections||[]).flatMap(group=>group.tasks)[0]||null}
  const sectionNamesPath='09_taskchute/web-section-names.json';
  let webSectionNames={},webSectionNamesNamespace='',webSectionNamesSHA=null;
  function sectionNameURL(){const cfg=sync.config();return 'https://api.github.com/repos/'+cfg.repo+'/contents/'+sectionNamesPath}
  function sectionNameHeaders(){return {Authorization:'Bearer '+sync.config().token,Accept:'application/vnd.github+json','Content-Type':'application/json'}}
  function sectionLabel(section){const name=webSectionNames[section.sectionID];return section.name+(name?'　'+name:'')}
  async function loadWebSectionNames({force=false}={}){
    const cfg=sync.config(),ns=JSON.stringify([cfg.repo,cfg.branch]);if(ns===webSectionNamesNamespace&&!force)return;
    if(ns!==webSectionNamesNamespace){webSectionNames={};webSectionNamesSHA=null;webSectionNamesNamespace='';}
    if(!cfg.token)return;
    const response=await request(sectionNameURL()+'?ref='+encodeURIComponent(cfg.branch),{headers:sectionNameHeaders(),cache:'no-store'});
    let names={},sha=null;
    if(response.status!==404){if(!response.ok)throw Error('表示名を取得できません');const file=await response.json();const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),x=>x.charCodeAt(0))));names=Object.fromEntries(Object.entries(data.names||{}).filter(([id,name])=>typeof name==='string'));sha=file.sha}
    webSectionNames=names;webSectionNamesSHA=sha;webSectionNamesNamespace=ns;
  }
  const sectionEditor=ownerDocument.createElement('details');sectionEditor.id='tlWebSectionNames';sectionEditor.innerHTML='<summary>セクション表示名</summary><div data-section-names></div><button type="button" data-save>保存</button><button type="button" data-reload>再読込</button><p role="status"></p>';
  $('tlV2SectionSettings').after(sectionEditor);
  sectionEditor.querySelector('[data-reload]').onclick=async()=>{const status=sectionEditor.querySelector('p');if(sectionEditor.dataset.dirty==='true'&&!window.confirm('未保存の表示名を破棄してGitHubから読み直しますか？'))return;try{await loadWebSectionNames({force:true});sectionEditor.dataset.dirty='false';status.textContent='最新の表示名を読み込みました';const result=v2Session?.current();if(result?.daily)renderV2(result);else renderSectionEditor()}catch(error){status.textContent=error.message}};
  function renderSectionEditor(){
    sectionEditor.hidden=selectedDataMode!=='v2';const container=sectionEditor.querySelector('[data-section-names]');if(container.contains(ownerDocument.activeElement)||sectionEditor.dataset.dirty==='true')return;
    container.replaceChildren();for(const section of v2Settings?.sections||[]){const label=ownerDocument.createElement('label');label.textContent=section.name+' ';const input=ownerDocument.createElement('input');input.dataset.sectionId=section.sectionID;input.placeholder='任意の表示名';input.maxLength=80;input.value=webSectionNames[section.sectionID]||'';input.oninput=()=>sectionEditor.dataset.dirty='true';label.append(input);container.append(label)}
  }
  sectionEditor.querySelector('[data-save]').onclick=async()=>{const button=sectionEditor.querySelector('[data-save]'),status=sectionEditor.querySelector('p');button.disabled=true;try{const cfg=sync.config();if(!cfg.token)throw Error('GitHubトークンが必要です');await loadWebSectionNames();const names={...webSectionNames};for(const input of sectionEditor.querySelectorAll('input')){const name=input.value.trim();if(name)names[input.dataset.sectionId]=name;else delete names[input.dataset.sectionId]}const bytes=new TextEncoder().encode(JSON.stringify({names},null,2)+'\n');const response=await request(sectionNameURL(),{method:'PUT',headers:sectionNameHeaders(),body:JSON.stringify({message:'Update Web TaskLiner section display names',branch:cfg.branch,content:btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')),...(webSectionNamesSHA?{sha:webSectionNamesSHA}:{})})});if(!response.ok)throw Error('保存できませんでした。設定を再読み込みしてから再試行してください。');const saved=await response.json();webSectionNamesSHA=saved.content.sha;webSectionNames=names;sectionEditor.dataset.dirty='false';status.textContent='保存しました';const result=v2Session?.current();if(result?.daily)renderV2(result)}catch(error){status.textContent=error.message}finally{button.disabled=false}};
  // Keep the open row and unsaved field values across background sync, sort and filter redraws.
  const v2ExpandedRows=new Set(),v2RowDrafts=new Map();let v2RowComposing=false,pendingV2Render=null;
  root.addEventListener('compositionstart',event=>{if(event.target.closest?.('.tl-v2-edit-fields'))v2RowComposing=true});
  root.addEventListener('compositionend',()=>{if(!v2RowComposing)return;v2RowComposing=false;queueMicrotask(()=>{if(pendingV2Render){const result=pendingV2Render;pendingV2Render=null;renderV2(result)}})});
  function renderV2(result){if(v2RowComposing){pendingV2Render=result;return}renderSectionEditor();
    v2Panel.querySelector('#tlV2Undo').disabled=!v2Undo||result.headSHA!==v2Undo.after.headSHA||result.dateKey!==v2Undo.after.dateKey;
    const list=v2Panel.querySelector('#tlV2Tasks'),form=v2Panel.querySelector('#tlV2Add'),current=v2Panel.querySelector('#tlV2Current'),addToggle=v2Panel.querySelector('#tlV2AddToggle');
    const ready=result.status!=='missing'&&Array.isArray(result.daily?.tasks);
    list.replaceChildren();addToggle.hidden=false;addToggle.disabled=!ready;addToggle.title=addToggle.disabled?'日次データの読み込みが必要です':'新規タスクを追加';form.hidden=!ready||!v2AddOpen;
    if(result.status==='missing'){current.hidden=true;v2Message('この日のJSON V2データはありません。V1の元データと照合してから移行します。既存データは変更していません。');return}
    const tasks=[...result.daily.tasks].sort((a,b)=>a.orderKey.localeCompare(b.orderKey)),running=tasks.find(task=>task.status==='running');
    renderV2FilterMenu();
    const dateValue=new Date(result.dateKey+'T12:00:00+09:00');v2Panel.querySelector('#tlV2Date').textContent=new Intl.DateTimeFormat('ja-JP',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Tokyo'}).format(dateValue);const completedCount=tasks.filter(task=>task.status==='completed').length;v2Panel.querySelector('#tlV2Summary').textContent=completedCount+'/'+tasks.length+' 完了';
    current.hidden=!running;
    if(running){current.replaceChildren();const minimal=body.dataset.design==='minimal',hasNext=Boolean(firstVisibleNextV2(tasks,running.taskID)),title=ownerDocument.createElement('strong');title.className='tl-v2-current-title';title.textContent=running.title;if(running.link?.url){const link=ownerDocument.createElement('a');link.className='tl-v2-inline-link';link.href=running.link.url;taskLinkIcon(link);link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',running.link.label||'タスクのリンクを開く');title.append(ownerDocument.createTextNode(' '),link)}const startAt=executionStartAtV2(running,result.executionLog),estimatedEnd=estimatedCompletionAtV2(running,result.executionLog),details=ownerDocument.createElement('span');details.className='tl-v2-current-details';const startedLabel=startAt===null?'':'開始 '+new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(new Date(startAt));details.textContent=minimal?[startedLabel,'見積もり '+running.estimateMinutes+'分',estimatedEnd?'終了予定 '+estimatedEnd.toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}):''].filter(Boolean).join(' · '):'見積もり '+running.estimateMinutes+'分'+(estimatedEnd?' · 終了予定 '+estimatedEnd.toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}):'');const estimateButton=ownerDocument.createElement('button');estimateButton.type='button';estimateButton.className='tl-v2-edit-estimate';estimateButton.textContent='見積もり '+running.estimateMinutes+'分';estimateButton.title='見積もり時間を変更';estimateButton.setAttribute('aria-label','実行中タスクの見積もり時間を変更');estimateButton.style.cssText='font:inherit;color:inherit;background:transparent;border:0;border-bottom:1px dashed currentColor;padding:2px 0;cursor:pointer';const detailText=details.textContent,estimateText=estimateButton.textContent,estimateIndex=detailText.indexOf(estimateText);details.replaceChildren(ownerDocument.createTextNode(detailText.slice(0,estimateIndex)),estimateButton,ownerDocument.createTextNode(detailText.slice(estimateIndex+estimateText.length)));estimateButton.onclick=()=>{const value=window.prompt('見積もり時間（分）',String(running.estimateMinutes));if(value===null)return;v2Action(async()=>{const minutes=Number(value);if(!value.trim()||!Number.isInteger(minutes)||minutes<0||minutes>1440)throw new Error('見積もりは0〜1440分で入力してください。');if(minutes===running.estimateMinutes)return;await v2Session.update(result.dateKey,running.taskID,{estimateMinutes:minutes});await refreshV2()})};const finishNow=ownerDocument.createElement('button');finishNow.type='button';finishNow.className='tl-v2-finish-now';finishNow.textContent=minimal?(hasNext?'終了して次へ':'終了'):'今終了して次へ';finishNow.onclick=()=>finishAndStartNextV2(running,new Date());const finishEstimate=ownerDocument.createElement('button');finishEstimate.type='button';finishEstimate.className='tl-v2-finish-estimate';finishEstimate.textContent=minimal?(hasNext?'見積もり通り終了して次へ':'見積もり通りに終了'):'見積もり通り終了して次へ';finishEstimate.disabled=!estimatedEnd;finishEstimate.onclick=()=>finishAndStartNextV2(running,estimatedEnd);const more=ownerDocument.createElement('details');more.className='tl-v2-current-more';const moreSummary=ownerDocument.createElement('summary');moreSummary.textContent='…';moreSummary.title='実行中タスクの操作';moreSummary.setAttribute('aria-label','実行中タスクの操作');const moreActions=ownerDocument.createElement('div');moreActions.className='tl-v2-current-more-actions';const specifyEnd=ownerDocument.createElement('button');specifyEnd.type='button';specifyEnd.textContent='終了時刻を指定';specifyEnd.onclick=()=>{more.open=false;openV2SpecifiedEndTime(running)};const pauseNow=ownerDocument.createElement('button');pauseNow.type='button';pauseNow.textContent='現在時刻で中断';pauseNow.onclick=()=>{more.open=false;performV2(running,'paused',new Date())};moreActions.append(specifyEnd,pauseNow);more.append(moreSummary,moreActions);if(minimal){const elapsed=ownerDocument.createElement('strong');elapsed.className='tl-v2-elapsed';elapsed.dataset.startAt=startAt===null?'':String(startAt);const finishGroup=ownerDocument.createElement('div');finishGroup.className='tl-v2-finish-group';const finishOptions=ownerDocument.createElement('details');finishOptions.className='tl-v2-finish-options';const finishSummary=ownerDocument.createElement('summary');finishSummary.textContent='▾';finishSummary.setAttribute('aria-label','終了方法');finishSummary.title='終了方法';finishSummary.title='終了メニュー';finishSummary.setAttribute('aria-label','終了メニュー');finishSummary.onclick=event=>{event.preventDefault();openV2SpecifiedEndTime(running)};finishOptions.append(finishSummary);finishGroup.append(finishNow,finishEstimate,finishOptions);current.append(title,details,elapsed,finishGroup);updateV2Elapsed()}else{const elapsed=ownerDocument.createElement('strong');elapsed.className='tl-v2-elapsed';elapsed.dataset.startAt=startAt===null?'':String(startAt);details.append(ownerDocument.createTextNode(' · 経過 '),elapsed);current.append(title,details,finishNow,finishEstimate,more);updateV2Elapsed()}}
    v2Message(`${result.dateKey} · JSON V2`);
    const hideCompleted=v2Panel.querySelector('#tlV2HideCompleted').checked;
    const visibleTasks=visibleTasksForSectionsV2(tasks.filter(task=>task.status!=='running'&&(!hideCompleted||task.status!=='completed')),v2HiddenSections);
    const groups=sectionGroupsV2(displayOrderV2(visibleTasks),v2Settings?.sections||[]);
    for(const group of groups){
      const sectionHeader=ownerDocument.createElement('h3');sectionHeader.className='tl-v2-section-title';sectionHeader.dataset.sectionId=group.section.sectionID;sectionHeader.textContent=sectionLabel(group.section);list.append(sectionHeader);
      for(const task of group.tasks){
      const index=group.tasks.indexOf(task);
      const row=ownerDocument.createElement('article');row.className=`tl-v2-task is-${task.status}`;row.dataset.taskId=task.taskID;
      const main=ownerDocument.createElement('div');main.className='tl-v2-row-main';
      const name=ownerDocument.createElement('div');name.className='tl-v2-name';
      const title=ownerDocument.createElement('span');title.className='tl-v2-title';title.textContent=task.title;title.title=task.title;
      name.append(title);
      if(body.dataset.design==='minimal'&&task.plannedTime){const planned=ownerDocument.createElement('span');planned.className='tl-v2-planned-time';planned.textContent=task.plannedTime;name.append(planned)}
      if(task.link?.url){const inlineLink=ownerDocument.createElement('a');inlineLink.className='tl-v2-inline-link';inlineLink.href=task.link.url;taskLinkIcon(inlineLink);inlineLink.target='_blank';inlineLink.rel='noopener noreferrer';inlineLink.setAttribute('aria-label',task.link.label||'タスクのリンクを開く');name.append(inlineLink)}
      const estimateLabel=ownerDocument.createElement('span');estimateLabel.className='tl-v2-estimate';estimateLabel.textContent=`${task.estimateMinutes}分`;
      const statusMark=ownerDocument.createElement('span');statusMark.className='tl-v2-status-mark';statusMark.textContent='✓';statusMark.setAttribute('aria-label','完了済み');
      const rowKey=result.dateKey+'|'+task.taskID,expanded=v2ExpandedRows.has(rowKey);const actions=ownerDocument.createElement('div');actions.className='tl-v2-actions';actions.hidden=!expanded;row.classList.toggle('is-expanded',expanded);
      const handle=ownerDocument.createElement('button');handle.type='button';handle.className='tl-v2-handle';handle.textContent='…';handle.setAttribute('aria-label',`${task.title}の操作`);handle.setAttribute('aria-expanded',String(expanded));handle.onclick=()=>{const open=actions.hidden;actions.hidden=!open;handle.setAttribute('aria-expanded',String(open));row.classList.toggle('is-expanded',open);if(open)v2ExpandedRows.add(rowKey);else v2ExpandedRows.delete(rowKey)};
      const estimate=ownerDocument.createElement('input');estimate.type='number';estimate.min='0';estimate.max='1440';estimate.step='5';estimate.value=String(task.estimateMinutes);estimate.setAttribute('aria-label','見積もり分');
      const editor=ownerDocument.createElement('input');editor.value=task.title;editor.setAttribute('aria-label','タスク名');editor.className='tl-v2-title-editor';
      const plannedTime=ownerDocument.createElement('input');plannedTime.type='time';plannedTime.value=task.plannedTime||'';plannedTime.setAttribute('aria-label','予定時刻');plannedTime.className='tl-v2-planned-time';
      const linkInput=ownerDocument.createElement('input');linkInput.type='url';linkInput.value=task.link?.url||'';linkInput.placeholder='リンク（任意）';linkInput.setAttribute('aria-label','リンク');linkInput.className='tl-v2-link-input';
      const fields={title:editor,estimate,plannedTime,link:linkInput};
      const previousDraft=v2RowDrafts.get(rowKey)||{};
      for(const [name,input] of Object.entries(fields)){const baseline=input.value;if(Object.hasOwn(previousDraft,name))input.value=previousDraft[name];input.addEventListener('input',()=>{const draft={...(v2RowDrafts.get(rowKey)||{})};if(input.value===baseline)delete draft[name];else draft[name]=input.value;if(Object.keys(draft).length)v2RowDrafts.set(rowKey,draft);else v2RowDrafts.delete(rowKey)})}
      const save=ownerDocument.createElement('button');save.type='button';save.textContent='保存';save.onclick=()=>v2Action(async()=>{const titleValue=editor.value.trim(),linkURL=linkInput.value.trim();if(!titleValue)throw new Error('タスク名を入力してください。');if(!Number.isInteger(Number(estimate.value))||Number(estimate.value)<0||Number(estimate.value)>1440)throw new Error('見積もりは0〜1440分で入力してください。');let link;if(linkURL){let parsed;try{parsed=new URL(linkURL)}catch{throw new Error('リンクURLの形式を確認してください。')}if(!parsed.protocol||parsed.protocol==='javascript:')throw new Error('このリンク形式は保存できません。');link={url:linkURL,label:task.link?.label||parsed.hostname}}const planned=plannedTime.value||undefined,assignment=planned===(task.plannedTime||undefined)?task:assignTaskSectionV2({...task,plannedTime:planned},v2Settings.sections,new Date());await v2Session.update(result.dateKey,task.taskID,{title:titleValue,estimateMinutes:Number(estimate.value),plannedTime:planned,sectionID:assignment.sectionID,link});v2RowDrafts.delete(rowKey);await refreshV2()});
      const start=ownerDocument.createElement('button');start.type='button';start.className='tl-v2-start';start.textContent=task.status==='deferred'&&task.activeExecutionID?'再開':'▶';start.setAttribute('aria-label',task.status==='deferred'&&task.activeExecutionID?'タスクを再開':'タスクを開始');
      start.disabled=Boolean(running);start.onclick=()=>performV2(task,task.status==='deferred'&&task.activeExecutionID?'resumed':'started');
      const up=ownerDocument.createElement('button');up.type='button';up.textContent='↑';up.setAttribute('aria-label','上へ');up.disabled=index===0||task.status==='running';up.onclick=()=>reorderV2(tasks,group.tasks,task.taskID,-1,result.dateKey);
      const down=ownerDocument.createElement('button');down.type='button';down.textContent='↓';down.setAttribute('aria-label','下へ');down.disabled=index===group.tasks.length-1||task.status==='running';down.onclick=()=>reorderV2(tasks,group.tasks,task.taskID,1,result.dateKey);
      const remove=ownerDocument.createElement('button');remove.type='button';remove.textContent='削除';remove.disabled=task.status==='running';remove.onclick=()=>v2Action(async()=>{if(!window.confirm(`「${task.title}」を削除しますか？`))return;await v2Session.remove(result.dateKey,task.taskID);await refreshV2()});
      const repeat=ownerDocument.createElement('button');repeat.type='button';repeat.textContent='Repeat作成';repeat.onclick=()=>createRepeatFromTaskV2(task);
      const completeWithoutTime=ownerDocument.createElement('button');completeWithoutTime.type='button';completeWithoutTime.textContent='時間を記録せずに完了';completeWithoutTime.disabled=task.status==='deferred'&&Boolean(task.activeExecutionID);completeWithoutTime.onclick=()=>performV2(task,'completed_without_time');
      if(task.link?.url){const link=ownerDocument.createElement('a');link.href=task.link.url;link.textContent=task.link.label||'リンク';link.target='_blank';link.rel='noopener noreferrer';link.className='tl-v2-link';actions.append(link)}
      const orderControls=ownerDocument.createElement('div');orderControls.className='tl-v2-order-actions';orderControls.append(up,down);
      const editFields=ownerDocument.createElement('div');editFields.className='tl-v2-edit-fields';editFields.append(editor,estimate,plannedTime,linkInput,save);
      const taskActions=ownerDocument.createElement('div');taskActions.className='tl-v2-more-actions';
      const previousEnd=previousExecutionEndV2(result.executionLog),previousEndMs=Date.parse(previousEnd),runningStart=running?executionStartAtV2(running,result.executionLog):null,previousWouldPrecedeRunning=Boolean(running)&&(runningStart===null||!Number.isFinite(previousEndMs)||previousEndMs<=runningStart);
      const previousStart=ownerDocument.createElement('button');previousStart.type='button';previousStart.textContent='前のタスクの終了時刻から開始';previousStart.title=!previousEnd?'直近の終了時刻がありません':previousWouldPrecedeRunning?'前回時刻が実行中タスクの開始時刻より前です':running?'実行中タスクを前回時刻に終了して開始':'直近の終了時刻から開始';previousStart.disabled=Boolean(running)||!previousEnd||previousWouldPrecedeRunning||globalThis.TaskLinerDate.operationalDayKey(new Date(previousEnd),4)!==result.dateKey;previousStart.onclick=()=>startFromPreviousV2(task,previousEnd,running);
      const customStart=ownerDocument.createElement('button');customStart.type='button';customStart.textContent='開始時刻を指定';customStart.disabled=Boolean(running);customStart.onclick=()=>{const value=window.prompt('開始日時（日本時間 YYYY-MM-DDTHH:mm）',formatTokyoDateTimeLocalV2(new Date()));if(value===null)return;const validation=validateSpecifiedStartTimeV2(value,result.dateKey,result.executionLog);if(!validation.ok){v2Message(validation.message);return}void startFromPreviousV2(task,validation.at.toISOString(),null)};
      taskActions.append(...(task.status==='completed'?[]:[previousStart,customStart,completeWithoutTime]),remove,repeat);
      actions.append(editFields,taskActions);main.append(name,estimateLabel);main.append(task.status==='completed'?statusMark:start,handle);row.append(main,orderControls,actions);list.append(row);
      }
    }
  }
  function renderV2FilterMenu(){
    const menu=v2Panel.querySelector('#tlV2FilterMenu');menu.replaceChildren();
    const heading=ownerDocument.createElement('strong');heading.textContent='表示する時間帯';menu.append(heading);
    for(const section of [...(v2Settings?.sections||[])].filter(item=>item.enabled).sort((a,b)=>a.displayOrder-b.displayOrder)){
      const label=ownerDocument.createElement('label');label.className='tl-v2-section-filter';const input=ownerDocument.createElement('input');input.type='checkbox';input.checked=!v2HiddenSections.includes(section.sectionID);input.onchange=()=>{v2HiddenSections=input.checked?v2HiddenSections.filter(id=>id!==section.sectionID):[...new Set([...v2HiddenSections,section.sectionID])];storage.setItem('taskliner_v2_hidden_sections_v1',JSON.stringify(v2HiddenSections));const result=v2Session?.current();if(result)renderV2({status:'ready',...result,pendingOperations:v2Session.pending(v2Date()).length})};label.append(input,ownerDocument.createTextNode(sectionLabel(section)));menu.append(label);
    }
    const all=ownerDocument.createElement('button');all.type='button';all.textContent='すべて表示';all.onclick=()=>{v2HiddenSections=[];storage.setItem('taskliner_v2_hidden_sections_v1','[]');const result=v2Session?.current();if(result)renderV2({status:'ready',...result,pendingOperations:v2Session.pending(v2Date()).length})};menu.append(all);
  }
  function updateV2Elapsed(){const timer=v2Panel.querySelector('.tl-v2-elapsed');if(!timer)return;const start=Number(timer.dataset.startAt);if(!Number.isFinite(start)||start<=0){timer.textContent='--:--:--';return}const seconds=Math.max(0,Math.floor((Date.now()-start)/1000)),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),remainder=seconds%60;timer.textContent=[hours,minutes,remainder].map(value=>String(value).padStart(2,'0')).join(':')}
  async function startFromPreviousV2(task,at,running){const kind=task.status==='deferred'&&task.activeExecutionID?'resumed':'started';if(!running)return performV2(task,kind,at);const atLabel=new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(new Date(at));if(!window.confirm(`「${running.title}」を${atLabel}に終了し、「${task.title}」を同時刻から開始します。`))return;await v2Action(async()=>{const date=v2Date(),ended=await v2Session.perform(date,running.taskID,'completed',at);if(ended.status!=='saved')throw new Error('実行中タスクの終了を保存できませんでした。次の開始は行っていません。');await refreshV2();const started=await v2Session.perform(date,task.taskID,kind,at);await refreshV2();v2Message(started.status==='saved'?`「${running.title}」を${atLabel}に終了し、「${task.title}」を同時刻から開始しました。`:`「${running.title}」は終了しましたが、「${task.title}」の開始は端末に保留されています。Syncで再送できます。`)})}
  async function performV2(task,kind,occurredAt){await v2Action(async()=>{const result=await v2Session.perform(v2Date(),task.taskID,kind,occurredAt);await refreshV2();if(result.status==='queued')v2Message(`通信できないため操作を端末に保持しています。未送信 ${v2Session.pending(v2Date()).length}件。Syncで再送できます。`)})}
  function openV2SpecifiedEndTime(running){const dialog=$('tlV2EndDialog'),input=$('tlV2EndAt'),minimal=body.dataset.design==='minimal',form=$('tlV2EndForm');$('tlV2EndError').textContent='';input.value=formatTokyoDateTimeLocalV2(new Date());form.elements.endTiming.value=minimal?'now':'custom';form.querySelector('[value="estimate"]').disabled=!estimatedCompletionAtV2(running,v2Session?.current()?.executionLog);$('tlV2EndChoices').hidden=!minimal;$('tlV2InterruptOption').hidden=!minimal;$('tlV2NextOption').hidden=!minimal;$('tlV2LegacyNext').hidden=minimal;$('tlV2Interrupt').checked=false;$('tlV2StartNext').checked=false;const update=()=>{$('tlV2CustomEnd').hidden=form.elements.endTiming.value!=='custom';input.required=!$('tlV2CustomEnd').hidden};form.onchange=update;update();dialog.showModal();}
  async function finishAndStartNextV2(running,at,startNext=true,duplicate=false){await v2Action(async()=>{const date=v2Date(),tasks=[...(v2Session.current()?.daily.tasks||[])].sort((a,b)=>a.orderKey.localeCompare(b.orderKey));let next=startNext?firstVisibleNextV2(tasks,running.taskID):null;if(!(at instanceof Date)||!Number.isFinite(at.valueOf()))throw new Error('終了時刻を確認してください。');const ended=await v2Session.perform(date,running.taskID,'completed',at.toISOString(),duplicate);if(ended.status!=='saved')throw new Error('終了記録を保存できません。次のタスクは開始していません。');const targetDate=globalThis.TaskLinerDate.operationalDayKey(at,4);let nextDate=date;if(startNext&&targetDate>date){nextDate=targetDate;lastOperationalDate=targetDate;app.navigate(targetDate);await refreshV2();const snapshot=v2Session?.current();if(v2Error||snapshot?.dateKey!==targetDate){v2Message('前日の終了は保存しましたが、今日のデータを読み込めません。');return}next=firstVisibleNextV2([...(snapshot.daily?.tasks||[])].sort((a,b)=>a.orderKey.localeCompare(b.orderKey)),running.taskID)}else await refreshV2();if(!next){v2Message(startNext?'終了を保存しました。表示中の未完了タスクはありません。':'指定時刻で終了しました。');return}const started=await v2Session.perform(nextDate,next.taskID,next.status==='deferred'&&next.activeExecutionID?'resumed':'started',at.toISOString());await refreshV2();v2Message(started.status==='saved'?`「${running.title}」を終了し、「${next.title}」を開始しました。`:`「${running.title}」は終了しましたが、次の開始は保留中です。Syncで再送してください。`)})}
  async function createRepeatFromTaskV2(task){return v2Action(async()=>{
    const choices='daily / weekdays / weekly / biweekly / nthWeekday / monthEnd / monthly';
    const answer=window.prompt(`繰り返しを選択してください: ${choices}`,'daily');if(answer===null)return;
    const frequency=answer.trim();if(!['daily','weekdays','weekly','biweekly','nthWeekday','monthEnd','monthly'].includes(frequency))throw new Error(`${choices} のいずれかを入力してください。`);
    const weekday=isoWeekdayForTasklinerDate(v2Date());let schedule={frequency};
    if(frequency==='weekdays')schedule.weekdays=[1,2,3,4,5];
    if(frequency==='weekly')schedule.weekdays=[weekday];
    if(frequency==='biweekly')schedule={frequency,weekday,anchorDate:v2Date()};
    if(frequency==='nthWeekday')schedule={frequency,weekday,nth:Math.ceil(Number(v2Date().slice(8,10))/7)};
    if(frequency==='monthly')schedule.dayOfMonth=Number(v2Date().slice(8,10));
    const catalogStore=createTemplateStoreV2(v2Repository()),catalog=await catalogStore.load();
    const masterID=task.masterID||globalThis.crypto.randomUUID();let master=catalog.masters.find(item=>item.id===masterID);
    if(!master)master={id:masterID,title:task.title,sectionID:task.sectionID,estimateMinutes:task.estimateMinutes,enabled:true,...(task.link?{link:task.link}:{})};
    const repeat={id:globalThis.crypto.randomUUID(),title:task.title,masterID,sectionID:task.sectionID,estimateMinutes:task.estimateMinutes,enabled:true,schedule,...(task.plannedTime?{plannedTime:task.plannedTime}:{}),...(task.link?{link:task.link}:{})};
    if(catalog.repeats.some(item=>item.enabled&&item.masterID===masterID&&JSON.stringify(item.schedule)===JSON.stringify(schedule)))throw new Error('同じMaster・曜日のRepeatがすでにあります。');
    await catalogStore.saveMasterAndRepeat(master,repeat);v2Message(`「${task.title}」の${frequency} Repeatを保存しました。`)
  });}
  function reorderV2(tasks,group,taskID,direction,dateKey){const order=reorderVisibleTaskIDsV2(tasks,group,taskID,direction);if(!order)return;v2Action(async()=>{await v2Session.reorder(dateKey,order);await refreshV2()})}
  async function prepareV2Morning(){
    const date=tokyoMorningDate(), session=v2Session;
    if(!date||!sync.config().token||v2Error||selectedDataMode!=='v2'||v2Date()!==date||v2MorningRunning||v2Busy||v2Syncing||v2Loading||!session||morningPreparedV2(session.current()?.daily,date))return;
    if(Date.now()<v2MorningRetryAt)return;
    v2MorningRunning=true;v2MorningRetryAt=Date.now()+300000;
    try{
      await v2Action(async()=>{
        const repository=v2Repository();
        // Refresh the catalog on first opening so an older local copy cannot omit newly shared repeats.
        loadStage('準備 1/5：同期中…');await repository.sync(date,false);
        const fresh=await session.load(date);if(morningPreparedV2(fresh.daily,date)){await refreshV2();return;}
        loadStage('準備 2/5：リピート取得中…');const catalog=await createTemplateStoreV2(repository).load();
        loadStage('準備 3/5：手帳取得中…');const file=await templates.readFile(`02_techo/${date.slice(0,7)}.md`);
        if(!file)throw new Error('手帳を読み込めません。次回の起動時に再試行します。');
        loadStage('準備 4/5：時間帯設定取得中…');const settingsFile=await repository.readSettings();
        const settings=settingsFile.text?decodeSettingsV2(settingsFile.text):null;
        if(!settings)throw new Error('時間帯設定を読み込めません。');
        const appointments=globalThis.TaskLinerTechoImport.extractDateTasks(file.text,date);
        if(date!==v2Date()||date!==tokyoMorningDate()||selectedDataMode!=='v2'||repository!==v2Repository())return;
        loadStage('準備 5/5：タスク生成中…');const result=await session.prepareDay(date,daily=>prepareMorningV2({daily,dateKey:date,masters:catalog.masters,repeats:catalog.repeats,appointments,sections:settings.sections}));
        await refreshV2();
        if(!result.alreadyPrepared)v2Message(`今日の準備が完了しました（Repeat ${result.repeatCount}件、手帳 ${result.appointmentCount}件）。`);
      },{remember:false});
    }finally{v2MorningRunning=false;v2LoadStage='';refreshStatus();}
  }
  function checkV2MorningOnOpen(){
    if(selectedDataMode!=='v2'||!app||v2Busy||v2Loading||v2Syncing||v2MorningRunning)return;
    const current=globalThis.TaskLinerDate.operationalDayKey(new Date(),4);
    const old=lastOperationalDate;
    if(current!==old&&v2Date()===old){
      const snapshot=v2Session?.current();
      if(!snapshot||snapshot.dateKey!==old)return;
      if(snapshot.daily.tasks.some(task=>task.status==='running'))return;
      lastOperationalDate=current;v2MorningRetryAt=0;app.navigate(current);return;
    }
    lastOperationalDate=current;
    if(v2Session?.current()?.dateKey!==v2Date()&&!v2Session){void refreshV2().then(prepareV2Morning);return;}
    void prepareV2Morning();
  }
  async function refreshV2(){
    if(v2Loading)return;v2Loading=true;v2Error=null;v2Message('');loadStage('共有設定取得中…');
    try{const date=v2Date(),repository=v2Repository();v2Session=createDailySessionV2({repository,storage,now:()=>new Date()});let settingsFile=await repository.readSettings();if(!settingsFile.text)throw new Error('共有時間帯設定がありません。先にGitHubからPullしてください。');let decoded=decodeSettingsV2(settingsFile.text),migration=migrateTimeSectionsSettingsV2(decoded);
      if(migration.changed){try{await repository.commitV2Changes({expectedHead:settingsFile.headSHA,files:{[settingsFile.path]:encodeSettingsV2(migration.settings)}})}catch(error){settingsFile=await repository.readSettings();decoded=settingsFile.text?decodeSettingsV2(settingsFile.text):null;if(decoded?.timeSectionsVersion!==1)throw error}}
      settingsFile=await repository.readSettings();v2Settings=decodeSettingsV2(settingsFile.text);try{await loadWebSectionNames()}catch(error){sectionEditor.querySelector('p').textContent=error.message}
      loadStage('今日のデータ取得中…');let result=await v2Session.load(date);
      if(!v2InitialPull&&date===globalThis.TaskLinerDate.operationalDayKey(new Date(),4)&&!result.daily?.tasks.some(task=>task.status==='running')){
        const previous=new Date(date+'T00:00:00Z');previous.setUTCDate(previous.getUTCDate()-1);
        const previousDate=previous.toISOString().slice(0,10);
        loadStage('前日の実行確認中…');let prior=await v2Session.load(previousDate);
        if(date===v2Date()&&prior.daily?.tasks.some(task=>task.status==='running')){
          // A prior-day execution may have been left open on another device.
          // Verify both days before redirecting, and always prefer today's active execution.
          let redirect=false;
          try{
            loadStage('今日の実行確認中…');await repository.sync(date,false,{dayOnly:true});result=await v2Session.load(date);
            if(!result.daily?.tasks.some(task=>task.status==='running')){
              await repository.sync(previousDate,false,{dayOnly:true});prior=await v2Session.load(previousDate);
              redirect=Boolean(prior.daily?.tasks.some(task=>task.status==='running'));
            }
          }catch{/* Stay on today's cached data if verification is unavailable; the regular pull reports sync errors. */}
          if(redirect&&date===v2Date()){
            lastOperationalDate=previousDate;
            app.navigate(previousDate);
            result=prior;
            loadStage('同期状態確認中…');await updateV2Status();$('tlV2MovePast').checked=v2Settings.movePastTasksToCurrentSection;renderV2(result);
            return;
          }
        }
        loadStage('今日のデータ再取得中…');result=await v2Session.load(date);
      }
      if(date!==v2Date())throw new Error('日付が変わったため表示を更新しませんでした。');
      const now=new Date(),today=globalThis.TaskLinerDate.operationalDayKey(now,4);
      if(result.status==='ready'&&date===today){loadStage('時間帯調整中…');await v2Session.applyTimeSections(date,{sections:v2Settings.sections,now,movePastTasks:v2Settings.movePastTasksToCurrentSection,isCurrentOperationalDay:true,preserveAssignedSections:true});result=v2Session.current()}
      await updateV2Status();$('tlV2MovePast').checked=v2Settings.movePastTasksToCurrentSection;renderV2(result);
    }catch(error){v2Error=error;const existing=v2Session?.current();if(!existing||existing.dateKey!==v2Date()){v2Panel.querySelector('#tlV2Current').hidden=true;v2Panel.querySelector('#tlV2Tasks').replaceChildren();v2Panel.querySelector('#tlV2Add').hidden=true;v2Panel.querySelector('#tlV2AddToggle').hidden=false;v2Panel.querySelector('#tlV2AddToggle').disabled=true;v2Panel.querySelector('#tlV2AddToggle').title='日次データの読み込みに失敗しました'}v2Message(`読み込めませんでした。端末の記録は保持されています。${error.message}`)}finally{v2Loading=false;v2LoadStage='';refreshStatus();scheduleV2Sync()}
  }
  async function v2Action(action,{remember=true}={}){
    if(v2Busy||v2Loading)return;
    const before=v2Session?.current(), namespace=v2Namespace, syncWasRunning=v2Syncing;
    v2Busy=true;v2Error=null;refreshStatus();
    try{await action()}catch(error){v2Error=error;v2Message(`処理できませんでした。端末の記録は保持しています。${error.message}`)}
    finally{
      try{
      const refreshedBySync=v2RefreshAfterAction;
      if(refreshedBySync){v2RefreshAfterAction=false;await refreshV2()}
      const after=v2Session?.current();
      if(remember&&!syncWasRunning&&!refreshedBySync&&namespace===v2Namespace&&before&&after&&before.dateKey===after.dateKey&&before.headSHA!==after.headSHA&&!v2Session.pending().length){
        v2Undo={before,after};
      }
      v2Panel.querySelector('#tlV2Undo').disabled=!v2Undo||after?.headSHA!==v2Undo.after.headSHA||after?.dateKey!==v2Undo.after.dateKey;
      }finally{v2Busy=false;v2LoadStage='';refreshStatus();scheduleV2Sync();void updateV2Status().then(refreshStatus).catch(()=>{});}
    }
  }
  v2Panel.querySelector('#tlV2Undo').onclick=()=>v2Action(async()=>{
    const undo=v2Undo;
    if(!undo)return;
    await v2Session.undo(v2Date(),undo.before,undo.after);
    v2Undo=null;
    await refreshV2();
    v2Message('直前の操作を元に戻しました。');
  },{remember:false});
  async function applyDataMode(mode,{persist=true}={}){
    selectedDataMode=mode==='v2'?'v2':'v1';$('tlDataMode').value=selectedDataMode;$('tlV2SectionSettings').hidden=selectedDataMode!=='v2';sectionEditor.hidden=selectedDataMode!=='v2';
    if(persist)storage.setItem('taskliner_data_mode_v1',selectedDataMode);
    const isV2=selectedDataMode==='v2';body.dataset.dataMode=selectedDataMode;root.querySelector('.tl-scroll').hidden=isV2;v2Panel.hidden=!isV2;
    if(isV2){await refreshV2();if(v2Error||!sync.config().token)return;if(!v2InitialPull){v2InitialPull=true;const needsMorning=v2Date()===tokyoMorningDate()&&!morningPreparedV2(v2Session?.current()?.daily,v2Date());if(needsMorning){setTimeout(()=>{void prepareV2Morning()},1000)}else void syncV2(false).catch(()=>{})}}else{scroll.scrollTop=rememberedScrollTop;app.refresh()}
  }
  $('tlDataMode').onchange=event=>applyDataMode(event.currentTarget.value);
  v2Panel.querySelector('#tlV2GenerateRepeats').onclick=()=>v2Action(async()=>{if(!v2Session?.current())throw new Error('先にJSON V2を読み込んでください。');const date=v2Date(),catalog=await createTemplateStoreV2(v2Repository()).load();if(date!==v2Date())throw new Error('日付が変わったため生成を中止しました。');const generated=generateDueRepeatsV2({dateKey:date,masters:catalog.masters,repeats:catalog.repeats,existingTasks:v2Session.current().daily.tasks,sections:v2Settings.sections,now:new Date()});if(!generated.length){v2Message('今日生成できるRepeatはありません。');return}await v2Session.addMany(date,generated);await refreshV2();v2Message(`Repeatから${generated.length}件を追加しました。`)});
  function updateV2OrderControls(){body.dataset.v2Reorder=String(v2ReorderMode&&!v2TimeOrder);v2Panel.querySelector('#tlV2ReorderMode').setAttribute('aria-pressed',String(v2ReorderMode&&!v2TimeOrder));const sort=v2Panel.querySelector('#tlV2SortMode');sort.setAttribute('aria-pressed',String(v2TimeOrder));sort.title=v2TimeOrder?'開始時刻順（押すと任意順）':'任意順（押すと開始時刻順）'}
  v2Panel.querySelector('#tlV2ReorderMode').onclick=()=>{v2ReorderMode=!v2ReorderMode;if(v2ReorderMode){v2TimeOrder=false;storage.setItem('taskliner_v2_time_order_v1','0')}updateV2OrderControls();const result=v2Session?.current();if(result)renderV2(result)};
  v2Panel.querySelector('#tlV2SortMode').onclick=()=>{v2TimeOrder=!v2TimeOrder;v2ReorderMode=false;storage.setItem('taskliner_v2_time_order_v1',v2TimeOrder?'1':'0');updateV2OrderControls();const result=v2Session?.current();if(result)renderV2(result)};
  updateV2OrderControls();
  v2Panel.querySelector('#tlV2HideCompleted').onchange=()=>{const result=v2Session?.current();if(result)renderV2({status:'ready',...result,pendingOperations:v2Session.pending(v2Date()).length})};
  v2Panel.querySelector('#tlV2FilterToggle').onclick=event=>{const menu=v2Panel.querySelector('#tlV2FilterMenu'),open=menu.hidden;menu.hidden=!open;event.currentTarget.setAttribute('aria-expanded',String(open))};
  $('tlV2MovePast').onchange=event=>{const checkbox=event.currentTarget,checked=checkbox.checked;if(v2Busy||v2Loading||v2Syncing){checkbox.checked=Boolean(v2Settings?.movePastTasksToCurrentSection);v2Message('同期処理中です。完了後に設定を変更してください。');return}v2Action(async()=>{try{const repository=v2Repository();for(let attempt=0;attempt<3;attempt++){const file=await repository.readSettings(),settings=decodeSettingsV2(file.text),next={...settings,movePastTasksToCurrentSection:checked};try{if(settings.movePastTasksToCurrentSection!==checked)await repository.commitV2Changes({expectedHead:file.headSHA,files:{[file.path]:encodeSettingsV2(next)}});v2Settings=next;break}catch(error){if(error.code!=='TASKLINER_V2_CONFLICT'||attempt===2)throw error}}await refreshV2();v2Message(checked?'期限超過タスクを現在の時間帯へ移動します。':'期限超過タスクは元の時間帯に残します。')}finally{checkbox.checked=Boolean(v2Settings?.movePastTasksToCurrentSection)}},{remember:false})};
  function populateV2AddSections(){const select=v2Panel.querySelector('#tlV2Add').elements.sectionID;const sections=(v2Settings?.sections||[]).filter(s=>s.enabled).sort((a,b)=>a.displayOrder-b.displayOrder);select.replaceChildren();for(const section of sections){const option=ownerDocument.createElement('option');option.value=section.sectionID;option.textContent=sectionLabel(section);select.append(option)}const current=assignTaskSectionV2({},sections,new Date(),{initialMigration:true});if(current.sectionID)select.value=current.sectionID;select.dataset.manual='false'}
  const addFormV2=v2Panel.querySelector('#tlV2Add');addFormV2.elements.sectionID.onchange=()=>{addFormV2.elements.sectionID.dataset.manual='true'};
  addFormV2.elements.plannedTime.onchange=()=>{const select=addFormV2.elements.sectionID;if(select.dataset.manual==='true')return;const assignment=assignTaskSectionV2({plannedTime:addFormV2.elements.plannedTime.value||undefined},v2Settings.sections,new Date(),{initialMigration:true});if(assignment.sectionID)select.value=assignment.sectionID};
  v2Panel.querySelector('#tlV2AddToggle').onclick=event=>{if(v2Session?.current()?.dateKey!==v2Date()){v2Message('表示日とデータの日付を確認しています。');void refreshV2();return}v2AddOpen=!v2AddOpen;if(v2AddOpen)populateV2AddSections();event.currentTarget.setAttribute('aria-expanded',String(v2AddOpen));v2Panel.querySelector('#tlV2Add').hidden=!v2AddOpen};
  v2Panel.querySelector('#tlV2EndCancel').onclick=()=>v2Panel.querySelector('#tlV2EndDialog').close();
  $('tlV2EndForm').onsubmit=event=>{event.preventDefault();const running=v2Session?.current()?.daily.tasks.find(task=>task.status==='running'),log=v2Session?.current()?.executionLog,timing=event.currentTarget.elements.endTiming.value,minimal=body.dataset.design==='minimal';if(!running)return;const result=timing==='now'?{ok:true,at:new Date()}:timing==='estimate'?{ok:true,at:estimatedCompletionAtV2(running,log)}:validateSpecifiedEndTimeV2($('tlV2EndAt').value,running,new Date(),log);if(!result.ok||!result.at){$('tlV2EndError').textContent=result.message||'終了時刻を確認してください。';return}$('tlV2EndDialog').close();finishAndStartNextV2(running,result.at,minimal?$('tlV2StartNext').checked:event.submitter?.value==='next',minimal&&$('tlV2Interrupt').checked)};
  v2Panel.querySelector('#tlV2Add').onsubmit=event=>{event.preventDefault();const form=event.currentTarget;const fields=new FormData(form),plannedTime=String(fields.get('plannedTime')||'')||undefined;const url=String(fields.get('link')||'').trim();v2Action(async()=>{const sectionID=String(fields.get('sectionID')||'');if(!v2Settings.sections.some(s=>s.enabled&&s.sectionID===sectionID))throw new Error('セクションを選択してください。');await v2Session.add(v2Date(),{title:fields.get('title'),estimateMinutes:Number(fields.get('estimate')),sectionID,plannedTime,link:url?{url,label:new URL(url).hostname}:undefined});form.reset();form.elements.estimate.value='5';populateV2AddSections();await refreshV2()})};
  const labels={saved:'保存済み',dirty:'未保存',saving:'保存中…',loading:'読込中…',conflict:'保存競合',error:'保存失敗'};
  const sync=globalThis.TaskLinerSync.createSync({storage,fetch:request,createV2Repository:createDailyRepositoryV2,onState(date,state,error){
    if(app&&date!==app.getDate())return;
    $('tlSaveState').textContent=labels[state]||state;$('tlSaveState').dataset.state=state;
    $('tlForceSave').hidden=state!=='conflict';
    if(error)fail(error);else if(state==='saved'){statusError=false;if(dayBase?.dateKey===date){verifiedDay=date;verifiedAt=new Date()}}refreshStatus();
    if(state==='dirty')scheduleSave();
  }});
  const dailyRepository=globalThis.TaskLinerDailyRepository.createRepository({sync,fetch:request});
  // Match the former source bridge, preserving template-specific settings.
  try{const source=JSON.parse(storage.getItem('cockpid.sources.v1')||'{}').taskliner;
    if(source){const patch={};if(source.repo)patch.repo=source.repo.includes('/')?source.repo:`plzsayyes3/${source.repo}`;if(source.dir!==undefined)patch.folder=source.dir;sync.setConfig(patch)}
  }catch(error){status('保存先設定を読み込めませんでした。設定を確認してください。')}
  let boundaryCache=sync.cachedOperationalDaySettings();
  callbacks.tasklinerDayBoundaryHour=boundaryCache?.settings.dayBoundaryHour??4;
  const coreOptions={storage,dailyRepository,commitExecution:()=>save(false,{explicit:true}),setTimeout:globalThis.setTimeout.bind(globalThis),clearTimeout:globalThis.clearTimeout.bind(globalThis),setInterval(fn,delay){return globalThis.setInterval(()=>{if(visible&&element.isConnected)fn()},delay)},requestAnimationFrame:globalThis.requestAnimationFrame.bind(globalThis),MutationObserver:globalThis.MutationObserver,prompt:window.prompt,confirm:window.confirm};
  app=createTaskApp(document,window,coreOptions);
  const ops=$('tlTaskOperations');
  ops.append(root.querySelector('.add'),root.querySelector('.toolbar-wrap'));
  $('tlOrder').value=app.getOrder();
  function orderControls(){const custom=app.getOrder()==='custom';$('tlMoveUp').disabled=!custom;$('tlMoveDown').disabled=!custom}
  $('tlOrder').onchange=()=>{app.setOrder($('tlOrder').value);orderControls()};orderControls();
  $('tlMoveUp').onclick=()=>app.moveSelected(-1);$('tlMoveDown').onclick=()=>app.moveSelected(1);
  function setCompact(value){app.setCompact(value);$('tlCompact').setAttribute('aria-pressed',String(value))}
  $('tlCompact').onclick=()=>setCompact(!app.getCompact());setCompact(app.getCompact());
  // Persist the canonical draft and its original comparison base locally, not a new remote format.
  function drafts(){return draftStorage(storage,sync.config)}
  function readDraft(date){return drafts().read(date)}
  function persistDraft(date,count){
    const exported=app.exportDailyDocument();
    drafts().write(date,{date,document:exported.document,log:activeExecutionLog||exported.executionLog,base:dayBase?.dateKey===date?dayBase:null,count});
  }
  function restoreDraft(date){
    if(!sync.isDirty(date))return false;
    const draft=readDraft(date);if(!draft?.document)return false;
    app.importDailyDocument(draft.document,draft.log);activeExecutionLog=draft.log;lastCanonicalDocument=clone(draft.document);dayBase=draft.base;return true;
  }

  function scheduleSave(){clearTimeout(timer);if(selectedDataMode==='v2'||recoveryBusy||pullBusy||reconciliation||(app&&isManualSyncHold(app.getDate()))||!app||!sync.config().token)return;timer=setTimeout(()=>{if(selectedDataMode==='v1'&&sync.isDirty(app.getDate()))save().catch(()=>{})},60000)}
  const perform=fn=>async()=>{try{await fn()}catch(error){fail(error)}};
  function snapshot(){return{date:app.getDate(),text:app.exportMarkdown()}}
  function previewText(text){return String(text||'').split(/\r?\n/).slice(0,80).join('\n')}
  function showReconciliation(state){clearTimeout(timer);statusError=false;reconciliation=state;$('tlSaveState').dataset.state='conflict';status(state.reason);const panel=$('tlReconcile');panel.hidden=false;$('tlReconcileReason').textContent=state.reason;$('tlReconcileLeftTitle').textContent=state.leftTitle;$('tlReconcileRightTitle').textContent=state.rightTitle;$('tlReconcileLeft').textContent=previewText(state.left);$('tlReconcileRight').textContent=previewText(state.right);$('tlChooseJSON').hidden=false;$('tlChooseJSON').textContent=state.kind==='local-dirty'?'端末版を残す（強制Sync）':'JSONからMarkdownを作り直す';$('tlChooseMarkdown').hidden=state.kind==='local-dirty';$('tlChooseReload').hidden=false;$('tlChooseReload').textContent=state.kind==='local-dirty'?'GitHub版を残す（強制Pull）':'最新を読み直す';$('tlChooseKeep').textContent=state.kind==='local-dirty'?'保留（上書きしない）':'今回は何もしない';}
  function hideReconciliation(){reconciliation=null;$('tlReconcile').hidden=true;if($('tlStatusDialog').open)$('tlStatusDialog').close()}
  const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
  function dailyTaskStates(documentValue){return new Map((documentValue?.nodes||[]).filter(node=>node.kind==='task'&&node.task).map(node=>[node.task.taskID,node.task]))}
  function projectTransitions(beforeDocument,afterDocument,date,occurredAt=new Date(),kindHint=null){const before=dailyTaskStates(beforeDocument),after=dailyTaskStates(afterDocument),changes=[];for(const [id,next] of after){const previous=before.get(id),kind=kindHint?.taskID===id?kindHint.kind:undefined;if(!previous){if(next.startTime||next.isChecked||next.endTime)changes.push({before:null,after:next,kind});continue}changes.push({before:{...previous,title:previous.title,taskID:id},after:{...next,title:next.title,taskID:id},kind})}return globalThis.TaskLinerExecutionLog.appendTransitions(activeExecutionLog||globalThis.TaskLinerExecutionLog.empty(date),changes,date,occurredAt)}
  function savePendingHandoff(value){pendingHandoff=value;storage.setItem('taskliner_pending_handoff_v1',value?JSON.stringify(value):'')}
  async function processTaskHandoff(){
    const handoff=pendingHandoff;if(!handoff)return true;
    if(app.getDate()!==handoff.sourceDate)throw new Error(`翌日移動の同期が保留中です。${handoff.sourceDate} に戻って「保存」を押してください。`);
    if(!dayBase||dayBase.dateKey!==handoff.sourceDate)throw new Error('元の日付をGitHubから読み込んでから、翌日移動を再保存してください。端末の変更は保持されています。');
    $('tlSaveState').textContent='saving';$('tlSaveState').dataset.state='saving';
    try{
      const snapshot=await dailyRepository.readDays([handoff.sourceDate,handoff.targetDate]),sourceBundle=snapshot.days[handoff.sourceDate],targetBundle=snapshot.days[handoff.targetDate];
      for(const name of ['json','markdown','log'])if((sourceBundle.files[name]?.sha||null)!==(dayBase.files[name]?.sha||null))throw Object.assign(new Error('GitHubの元日データが先に変更されています。端末の下書きを保持しました。再読込して内容を照合してください。'),{code:'TASKLINER_SAVE_CONFLICT'});
      const codec=globalThis.TaskLinerDailyDocument,logCodec=globalThis.TaskLinerExecutionLog,source=app.exportDailyDocument(),sourceLog=source.executionLog||activeExecutionLog||logCodec.empty(handoff.sourceDate);
      let targetLog=targetBundle.files.log.text?logCodec.decode(targetBundle.files.log.text,handoff.targetDate):logCodec.empty(handoff.targetDate),targetDocument;
      if(targetBundle.files.json.text){targetDocument=codec.decode(targetBundle.files.json.text,handoff.targetDate);if(targetBundle.files.markdown.text!==null&&codec.project(targetDocument)!==targetBundle.files.markdown.text)throw Object.assign(new Error(`${handoff.targetDate} のJSONとMarkdownが一致しません。移動先を照合してから保存してください。`),{code:'TASKLINER_SAVE_CONFLICT'})}
      else{const targetMarkdown=targetBundle.files.markdown.text||'';if(targetMarkdown.trim()&&!window.confirm(`${handoff.targetDate} はMarkdownのみです。移動したタスクと一緒にJSONへ移行しますか？`))throw new Error('移動先のJSON移行が確認されていないため、同期を保留しました。');const migrated=codec.fromMarkdown(targetMarkdown,handoff.targetDate,targetLog);targetDocument=migrated.document;targetLog=migrated.executionLog||targetLog}
      const appended=codec.appendTask(targetDocument,handoff.targetDate,handoff.task,targetLog),sourceLogText=logCodec.encode(sourceLog),targetLogText=logCodec.encode(appended.executionLog||targetLog);
      const payload=dateKey=>({document:codec.encode(dateKey===handoff.sourceDate?source.document:appended.document),markdown:dateKey===handoff.sourceDate?source.markdown:appended.markdown,log:dateKey===handoff.sourceDate?sourceLogText:targetLogText,changedLog:(dateKey===handoff.sourceDate?sourceBundle:targetBundle).files.log.text===null?(dateKey===handoff.sourceDate?sourceLog:appended.executionLog||targetLog).events.length>0:(dateKey===handoff.sourceDate?sourceBundle:targetBundle).files.log.text!==(dateKey===handoff.sourceDate?sourceLogText:targetLogText),expectedSHAs:Object.fromEntries(Object.entries((dateKey===handoff.sourceDate?sourceBundle:targetBundle).files).map(([name,file])=>[name,file.sha]))});
      const committed=await dailyRepository.commitDays({days:{[handoff.sourceDate]:payload(handoff.sourceDate),[handoff.targetDate]:payload(handoff.targetDate)},expectedHead:snapshot.headSHA}),sourceSaved=committed.days[handoff.sourceDate];
      dayBase={...sourceBundle,headSHA:committed.headSHA,files:sourceSaved.files};activeExecutionLog=sourceLog;lastCanonicalDocument=clone(source.document);app.setExecutionLog(sourceLog);sync.markClean(handoff.sourceDate);sync.markClean(handoff.targetDate);storage.setItem('taskliner_handoff_refresh_date_v1',handoff.targetDate);savePendingHandoff(null);$('tlSaveState').textContent='saved';$('tlSaveState').dataset.state='saved';status(`${handoff.sourceDate} から ${handoff.targetDate} への移動をJSON・Markdownと一緒に保存しました`);return true;
    }catch(error){$('tlSaveState').textContent=error.code==='TASKLINER_SAVE_CONFLICT'?'保存競合':'保存失敗';$('tlSaveState').dataset.state=error.code==='TASKLINER_SAVE_CONFLICT'?'conflict':'error';status(`${error.message} 移動内容は端末に保持され、片方だけは保存されていません。再確認後に保存を再試行してください。`);throw error}
  }
  async function saveInternal(force=false,{explicit=false,allowBusy=false}={}){if((recoveryBusy||pullBusy)&&!allowBusy)throw new Error('読込または復旧中です。完了してから保存してください。');if(isManualSyncHold(app.getDate())&&!explicit)throw new Error('復元した下書きは自動保存を止めています。内容を確認してから「sync」を押してください。');if(pendingHandoff)return processTaskHandoff();if(reconciliation)throw new Error('同期状態の詳細から下書きと共有JSONを照合してください。');const current=snapshot();if(!sync.isDirty(current.date))return true;if(!dayBase||dayBase.dateKey!==current.date)throw new Error('GitHubから当日分を読み込んでから編集してください。ローカル下書きは保持されています。');const exported=app.exportDailyDocument();const nextLog=exported.executionLog||activeExecutionLog||globalThis.TaskLinerExecutionLog.empty(current.date),logText=globalThis.TaskLinerExecutionLog.encode(nextLog),oldLogText=dayBase.files.log.text;const changedLog=oldLogText===null?nextLog.events.length>0:oldLogText!==logText;const payload={dateKey:current.date,document:globalThis.TaskLinerDailyDocument.encode(exported.document),markdown:exported.markdown,log:logText,expectedHead:dayBase.headSHA,expectedSHAs:Object.fromEntries(Object.entries(dayBase.files).map(([name,file])=>[name,file.sha])),changedLog};try{$('tlSaveState').textContent='saving';$('tlSaveState').dataset.state='saving';const result=await dailyRepository.commitDay(payload);dayBase={...dayBase,headSHA:result.headSHA,files:result.files};activeExecutionLog=nextLog;lastCanonicalDocument=clone(exported.document);app.setExecutionLog(nextLog);sync.markClean(current.date);clearManualSyncHold(current.date);status(`${current.date} のJSON・Markdown${changedLog?'・実行ログ':''}を同時に保存しました`);return true}catch(error){$('tlSaveState').textContent=error.code==='TASKLINER_SAVE_CONFLICT'?'保存競合':'保存失敗';$('tlSaveState').dataset.state=error.code==='TASKLINER_SAVE_CONFLICT'?'conflict':'error';status(error.message);throw error}}
  async function save(force=false,options={}){
    if(saveInFlight)throw new Error('保存中です。完了をお待ちください。');
    const date=app.getDate();
    body.inert=true;
    try{
      saveInFlight=saveInternal(force,options);refreshStatus();
      const result=await saveInFlight;
      if(!sync.isDirty(date))drafts().clear(date);
      statusError=false;refreshStatus();return result;
    }catch(error){fail(error);throw error}
    finally{saveInFlight=null;body.inert=false;refreshStatus()}
  }
  async function saveLocalDraftAgainstLatest(){
    if(saveInFlight||pullBusy||recoveryBusy)throw new Error('保存または読込中です。');body.inert=true;
    try{saveInFlight=mergeLocalDraft();refreshStatus();return await saveInFlight}finally{saveInFlight=null;body.inert=false;refreshStatus()}
  }
  async function forceLocalDraftAgainstLatest(){
    if(saveInFlight||pullBusy||recoveryBusy||pendingHandoff)throw new Error('保存・読込または翌日移動の処理が保留中です。');
    const state=reconciliation,date=app.getDate();
    if(state?.kind!=='local-dirty'||state.date!==date||!sync.isDirty(date))throw new Error('Pullから当日の変更を再確認してください。');
    const source=recoverySource(date),codec=globalThis.TaskLinerDailyDocument,logCodec=globalThis.TaskLinerExecutionLog;
    const local=app.exportDailyDocument(),localLog=local.executionLog||activeExecutionLog||logCodec.empty(date);
    codec.validate(local.document,date);logCodec.validate(localLog,date);
    const payload={dateKey:date,document:codec.encode(local.document),markdown:codec.project(local.document),log:logCodec.encode(localLog)};
    const draftCount=readDraft(date)?.count||0;
    if(!window.confirm(`${date} のGitHub版をこの端末の内容で上書きしますか？\n日次JSON・Markdown・実行ログをすべて置き換えます。GitHubだけにある変更は消え、端末に残る古い記録が復活することがあります。上書き前のGitHub版は端末にバックアップします。`))return;
    recoveryBusy=true;body.inert=true;clearTimeout(timer);refreshStatus();
    try{
      const bundle=await dailyRepository.readDay(date);
      if(app.getDate()!==date||recovery.targetKey(recoverySource(date))!==recovery.targetKey(source)||reconciliation!==state)throw new Error('日付または保存先が変わりました。Pullから再確認してください。');
      const currentLocal=app.exportDailyDocument();
      if(codec.encode(currentLocal.document)!==payload.document||logCodec.encode(currentLocal.executionLog||activeExecutionLog||logCodec.empty(date))!==payload.log||(readDraft(date)?.count||0)!==draftCount)throw new Error('確認中に端末の内容が変わりました。再確認してください。');
      const remoteLog=bundle.files.log.text?logCodec.decode(bundle.files.log.text,date):logCodec.empty(date);
      const remoteDocument=bundle.files.json.text?codec.decode(bundle.files.json.text,date):codec.fromMarkdown(bundle.files.markdown.text??'',date,remoteLog).document;
      if(!recovery.sameDayRevision(state.bundle,bundle)){
        showReconciliation({...state,bundle,document:remoteDocument,log:remoteLog,left:local.markdown,right:bundle.files.markdown.text??codec.project(remoteDocument),reason:'確認後にGitHubの当日データが更新されました。最新の内容を確認し、残す方をもう一度選んでください。'});
        return;
      }
      statusError=false;$('tlSaveState').dataset.state='saving';status('端末版でGitHubを更新しています…');
      const result=await recovery.replaceRemoteDay({reviewed:state.bundle,current:bundle,payload,
        backup:()=>recovery.createBackup(storage,{...source,markdown:bundle.files.markdown.text??codec.project(remoteDocument),document:remoteDocument,log:remoteLog,base:bundle}),
        commit:day=>dailyRepository.commitDay(day)});
      dayBase={...bundle,headSHA:result.headSHA,files:result.files};
      // If a new local change arrived during the request, keep it unsent.
      if((readDraft(date)?.count||0)!==draftCount){
        persistDraft(date,readDraft(date)?.count||1);hideReconciliation();$('tlSaveState').dataset.state='dirty';status('上書き後の新しい端末変更は未送信のまま保持しました。');return;
      }
      activeExecutionLog=localLog;lastCanonicalDocument=clone(local.document);app.setExecutionLog(localLog);
      sync.markClean(date);drafts().clear(date);clearManualSyncHold(date);hideReconciliation();
      $('tlSaveState').dataset.state='saved';status(`${date} の端末版をGitHubへ保存しました。上書き前のGitHub版はバックアップに残っています。`);
    }catch(error){$('tlSaveState').dataset.state=error.code==='TASKLINER_SAVE_CONFLICT'?'conflict':'error';throw error}
    finally{recoveryBusy=false;body.inert=false;if(sync.isDirty(app.getDate()))scheduleSave()}
  }
  async function mergeLocalDraft(){
    if(pendingHandoff)throw new Error('日付をまたぐ移動の保存を先に完了してください。');
    const date=app.getDate(),before=app.exportMarkdown(),baseBundle=dayBase,bundle=await dailyRepository.readDay(date);
    if(app.getDate()!==date||app.exportMarkdown()!==before)throw new Error('読み込み中に日付か下書きが変わりました。内容を再確認してください。');
    if(!baseBundle||baseBundle.dateKey!==date||!baseBundle.files.json.text)throw Object.assign(new Error('競合前の日次JSONを端末で確認できません。上書きはせず、最新を読み直してください。端末の下書きは保持しています。'),{code:'TASKLINER_DAILY_CONFLICT'});
    const exported=app.exportDailyDocument(),codec=globalThis.TaskLinerDailyDocument,logCodec=globalThis.TaskLinerExecutionLog,baseDocument=codec.decode(baseBundle.files.json.text,date);
    let remoteDocument,remoteHasJSON=Boolean(bundle.files.json.text);
    if(bundle.files.json.text)remoteDocument=codec.decode(bundle.files.json.text,date);
    else{const remoteMarkdown=bundle.files.markdown.text??'';if(remoteMarkdown.trim()&&!window.confirm(`${date} の最新データはMarkdownのみです。確認後に安定IDを付けてJSONへ移行しますか？`))throw new Error('最新MarkdownのJSON移行を確認していないため、下書きを保持しました。');const migrated=codec.fromMarkdown(remoteMarkdown,date,bundle.files.log.text?logCodec.decode(bundle.files.log.text,date):logCodec.empty(date));remoteDocument=migrated.document}
    if(remoteHasJSON&&bundle.files.markdown.text!==null&&codec.project(remoteDocument)!==bundle.files.markdown.text)throw Object.assign(new Error('最新JSONとMarkdownの表示が一致しません。どちらを反映するか先に照合してください。端末の下書きは保持しています。'),{code:'TASKLINER_DAILY_CONFLICT'});
    const dailyChoice=globalThis.TaskLinerDailyMerge.reconcile({base:baseDocument,local:exported.document,remote:remoteDocument,dateKey:date,codec}),documentToSave=dailyChoice.document,markdownToSave=codec.project(documentToSave);
    const logCodecValue=globalThis.TaskLinerExecutionLog;
    const localLog=exported.executionLog||activeExecutionLog||logCodecValue.empty(date),remoteLog=bundle.files.log.text?logCodecValue.decode(bundle.files.log.text,date):logCodecValue.empty(date);
    const mergeTasks=(documentToSave.nodes||[]).filter(node=>node.kind==='task'&&node.task).map(node=>node.task),canonicalRemoteLog=logCodecValue.rekeyAgainstTasks(remoteLog,mergeTasks,date),canonicalLocalLog=logCodecValue.rekeyAgainstTasks(localLog,mergeTasks,date),mergedLog=logCodecValue.merge(canonicalRemoteLog,canonicalLocalLog,date),logText=logCodecValue.encode(mergedLog);
    const changedLog=bundle.files.log.text===null?mergedLog.events.length>0:bundle.files.log.text!==logText;
    $('tlSaveState').textContent='saving';$('tlSaveState').dataset.state='saving';
    try{
      const result=await dailyRepository.commitDay({dateKey:date,document:codec.encode(documentToSave),markdown:markdownToSave,log:logText,expectedHead:bundle.headSHA,expectedSHAs:Object.fromEntries(Object.entries(bundle.files).map(([name,file])=>[name,file.sha])),changedLog});
      dayBase={...bundle,headSHA:result.headSHA,files:result.files};activeExecutionLog=mergedLog;lastCanonicalDocument=clone(documentToSave);app.importDailyDocument(documentToSave,mergedLog);app.setExecutionLog(mergedLog);sync.markClean(date);drafts().clear(date);hideReconciliation();$('tlSaveState').textContent='saved';$('tlSaveState').dataset.state='saved';status(`${date} の日次JSONは${dailyChoice.source==='remote'?'最新GitHubの内容を保持':'端末の変更を反映'}し、実行ログを統合して保存しました。`);return true;
    }catch(error){$('tlSaveState').textContent=error.code==='TASKLINER_SAVE_CONFLICT'?'保存競合':'保存失敗';$('tlSaveState').dataset.state=error.code==='TASKLINER_SAVE_CONFLICT'?'conflict':'error';status(error.message);throw error}
  }
  function handleMessage(message){if((recoveryBusy||pullBusy)&&message.type!=='tasks-updated'){if(message.type==='navigation-request')window.postMessage({source:'taskliner-host',type:'navigation-cancel',targetDate:message.targetDate});return}
    if(message.type==='task-handoff'){if(pendingHandoff){status('前の日付をまたぐ移動の同期が保留中です。先に保存を再試行してください。');return}const value={sourceDate:String(message.sourceDate||''),targetDate:String(message.targetDate||''),task:message.task};if(!globalThis.TaskLinerDailyDocument.validDateKey(value.sourceDate)||!globalThis.TaskLinerDailyDocument.validDateKey(value.targetDate)||!value.task){status('翌日移動の同期データを確認できません。端末の変更は保持されています。');return}savePendingHandoff(value);processTaskHandoff().catch(()=>{});return}
    if(message.type==='tasks-updated'){if(selectedDataMode==='v2')return;if(!suppressDirty){if(message.kind==='interrupted'&&message.taskID)pendingExecutionKind={taskID:message.taskID,kind:message.kind};const date=String(message.date||app.getDate());sync.markDirty(date);if(date===app.getDate()&&lastCanonicalDocument){const current=app.exportDailyDocument();activeExecutionLog=projectTransitions(lastCanonicalDocument,current.document,date,message.updatedAt?new Date(message.updatedAt):new Date(),pendingExecutionKind);lastCanonicalDocument=clone(current.document);app.setExecutionLog(activeExecutionLog);pendingExecutionKind=null}if(date===app.getDate()){try{persistDraft(date,(readDraft(date)?.count||0)+1)}catch(error){fail(error)}refreshStatus()}}return}
    if(message.type==='date-changed'){if(selectedDataMode==='v2'){void refreshV2().then(prepareV2Morning);return}const date=app.getDate();dayBase=null;activeExecutionLog=null;lastCanonicalDocument=null;restoreDraft(date);$('tlSaveState').dataset.state=sync.isDirty(date)?'dirty':'saved';statusError=false;refreshStatus();if(storage.getItem('taskliner_handoff_refresh_date_v1')===date){storage.removeItem('taskliner_handoff_refresh_date_v1');pull().catch(error=>fail(error));return}status('日付を切り替えました。共有JSONを読み込みます。');pull().catch(error=>fail(error));scheduleSave();return}
    if(message.type!=='navigation-request')return;
    const reply=type=>window.postMessage({source:'taskliner-host',type,targetDate:message.targetDate});
    if(selectedDataMode==='v2'){reply(v2Busy||v2Loading?'navigation-cancel':'navigation-continue');return}
    if(navigating||recoveryBusy){reply('navigation-cancel');if(recoveryBusy)status('復旧中は日付を移動できません。');return}
    navigating=true;
    (async()=>{try{if(sync.isDirty(message.fromDate)){await save();if(sync.isDirty(message.fromDate))throw new Error('保存中に編集されたため、日付は変更しませんでした。')}reply('navigation-continue')}catch(error){status(error.message);reply('navigation-cancel')}finally{navigating=false}})();
  }
  async function pull({reloadLocal=false,allowRecovery=false,discardLocal=false}={}){if(saveInFlight||pullBusy||(recoveryBusy&&!allowRecovery))throw new Error('読込または復旧の処理中です。');pullBusy=true;try{
    if(pendingHandoff)throw new Error('日付をまたぐ移動の保存が保留中です。先に保存を再試行してください。');
    const date=app.getDate();
    const before=app.exportMarkdown(),bundle=await dailyRepository.readDay(date);
    if(app.getDate()!==date||app.exportMarkdown()!==before){if(discardLocal)throw new Error('日付または内容が変わったため、強制Pullを中止しました。');status('日付または内容が変わったため、読み込み結果を反映しませんでした。');return}
    const codec=globalThis.TaskLinerDailyDocument,logCodec=globalThis.TaskLinerExecutionLog;let log=bundle.files.log.text?logCodec.decode(bundle.files.log.text,date):logCodec.empty(date),documentValue,projectionMismatch=false,needsMigration=!bundle.files.json.text;
    if(bundle.files.json.text){documentValue=codec.decode(bundle.files.json.text,date);if(bundle.files.markdown.text!==null&&codec.project(documentValue)!==bundle.files.markdown.text){projectionMismatch=true;if(discardLocal)throw new Error('GitHubのJSONとMarkdownが一致しません。強制Pullを中止し、端末の下書きを保持しました。');status('共有JSONとMarkdownが一致しません。どちらを反映するか選んでください。');$('tlSaveState').textContent='照合が必要';$('tlSaveState').dataset.state='conflict';if(sync.isDirty(date)&&!reloadLocal){if(dayBase?.dateKey===date&&Object.keys(bundle.files).every(name=>bundle.files[name].sha===dayBase.files[name]?.sha)){dayBase=bundle;hideReconciliation();$('tlSaveState').dataset.state='dirty';statusError=false;status('端末の下書きは保持されています。Syncで再送できます。');return}showReconciliation({kind:'local-dirty',date,bundle,document:documentValue,log,reason:'端末の下書きとGitHubの内容に違いがあります。端末の下書きを保存するか、最新のJSONを読み直すか選んでください。',leftTitle:'この端末の下書き',rightTitle:'GitHubの最新Markdown',left:before,right:bundle.files.markdown.text});return}if(!reloadLocal){dayBase=bundle;showReconciliation({kind:'projection',date,bundle,document:documentValue,log,reason:'共有JSONを正本としてMarkdownへ反映するか、外部で編集されたMarkdownをJSONへ取り込むか選べます。',leftTitle:'GitHub上のMarkdown',rightTitle:'JSONから生成されるMarkdown',left:bundle.files.markdown.text,right:codec.project(documentValue)});return}}}
    else{if(discardLocal)throw new Error('GitHub側の日次JSONがありません。強制Pullは中止し、端末の変更を保持しました。');const markdownText=bundle.files.markdown.text??'';if(markdownText.trim()&&!window.confirm(`${date} はMarkdownのみです。Markdownから安定IDを付けてJSONへ移行しますか？既存の文章とログは保持されます。`))return;const migrated=codec.fromMarkdown(markdownText,date,log);documentValue=migrated.document;log=migrated.executionLog||log}
    if(sync.isDirty(date)&&!reloadLocal){if(dayBase?.dateKey===date&&Object.keys(bundle.files).every(name=>bundle.files[name].sha===dayBase.files[name]?.sha)){dayBase=bundle;hideReconciliation();$('tlSaveState').dataset.state='dirty';statusError=false;status('端末の下書きは保持されています。Syncで再送できます。');return}showReconciliation({kind:'local-dirty',date,bundle,document:documentValue,log,reason:'この端末に未保存の変更があります。ローカルを保存するか、GitHubの最新内容を読み直すか選んでください。',leftTitle:'この端末の下書き',rightTitle:'GitHubの最新内容',left:before,right:bundle.files.markdown.text??codec.project(documentValue)});return}
    // Forced Pull is a local replacement only. Remote data is decoded and
    // checked above; save the complete local draft before applying it.
    if(discardLocal){
      const exported=app.exportDailyDocument();
      recovery.createBackup(storage,{...recoverySource(date),markdown:before,document:exported.document,log:activeExecutionLog||exported.executionLog,base:dayBase?.dateKey===date?dayBase:null});
    }
    suppressDirty=true;try{app.importDailyDocument(documentValue,log);activeExecutionLog=log;lastCanonicalDocument=clone(documentValue);dayBase=bundle;sync.markClean(date);if(discardLocal){drafts().clear(date);clearManualSyncHold(date)}status(bundle.files.json.text?`${date} の共有JSONを読み込みました。`:`${date} のMarkdownを移行候補として読み込みました。`)}finally{suppressDirty=false}
    hideReconciliation();
    if(!discardLocal&&(needsMigration||projectionMismatch)){sync.markDirty(date);pullBusy=false;try{await save(false,{allowBusy:true,explicit:true})}finally{pullBusy=true}}
    }finally{pullBusy=false;if(sync.isDirty(app.getDate()))scheduleSave()}
  }
  $('tlChooseJSON').onclick=perform(async()=>{if(!reconciliation)return;const state=reconciliation;if(state.kind==='local-dirty'){await forceLocalDraftAgainstLatest();return}app.importDailyDocument(state.document,state.log);activeExecutionLog=state.log;lastCanonicalDocument=clone(state.document);dayBase=state.bundle;hideReconciliation();sync.markDirty(state.date);await save()});
  $('tlChooseMarkdown').onclick=perform(async()=>{if(!reconciliation||reconciliation.kind!=='projection')return;const state=reconciliation,imported=globalThis.TaskLinerDailyDocument.fromMarkdown(state.bundle.files.markdown.text||'',state.date,state.log);app.importDailyDocument(imported.document,imported.executionLog||state.log);activeExecutionLog=imported.executionLog||state.log;lastCanonicalDocument=clone(state.document);dayBase=state.bundle;hideReconciliation();sync.markDirty(state.date);await save()});
  $('tlChooseReload').onclick=perform(async()=>{if(!reconciliation)return;if(reconciliation.kind==='local-dirty'){if(reconciliation.date!==app.getDate())throw new Error('Pullから当日の内容を再確認してください。');await recoverFromGithub();return}hideReconciliation();await pull();if(reconciliation&&!$('tlStatusDialog').open)$('tlStatusDialog').showModal()});
  $('tlChooseKeep').onclick=()=>{if(saveInFlight||pullBusy||recoveryBusy)return;if($('tlStatusDialog').open)$('tlStatusDialog').close();statusError=false;status('上書きせず保留しました。Pullから再度選択できます。')};
  $('tlPull').onclick=perform(async()=>{if(selectedDataMode==='v2'){await syncV2(false);return}await pull();if(reconciliation&&!$('tlStatusDialog').open)$('tlStatusDialog').showModal()});$('tlSave').onclick=perform(async()=>{if(selectedDataMode!=='v2')return save(false,{explicit:true});await syncV2(true)});
  $('tlForceSave').onclick=perform(async()=>{
    if(window.confirm('GitHubの最新内容と端末の下書きを比較して保存しますか？両方で日次タスクが変更されている場合は上書きせず停止します。実行ログはイベントIDを照合して統合します。'))await saveLocalDraftAgainstLatest();
  });
  const recovery=globalThis.TaskLinerRecovery,MANUAL_SYNC_HOLD='taskliner_recovery_manual_sync_v1';
  function recoverySource(date){const {repo,branch,folder}=sync.config();return{repo,branch,folder,date}}
  function isManualSyncHold(date){return storage.getItem(MANUAL_SYNC_HOLD)===recovery.targetKey(recoverySource(date))}
  function setManualSyncHold(date){storage.setItem(MANUAL_SYNC_HOLD,recovery.targetKey(recoverySource(date)))}
  function clearManualSyncHold(date){if(isManualSyncHold(date))storage.removeItem(MANUAL_SYNC_HOLD)}
  async function recoverFromGithub(){
    if(saveInFlight||pullBusy||recoveryBusy)throw new Error('保存または読込中です。完了後にもう一度選択してください。');
    const date=app.getDate();
    if(!window.confirm(`${date} の未送信変更を破棄し、GitHubの最新JSON・Markdown・実行ログを採用しますか？端末の変更は復旧用バックアップに残します。GitHubには書き込みません。`))return;
    recoveryBusy=true;clearTimeout(timer);body.inert=true;
    try{await pull({reloadLocal:true,allowRecovery:true,discardLocal:true});status(`${date} のGitHub版を採用しました。復旧前のJSON・実行ログは端末に保存されています。`)}
    finally{recoveryBusy=false;body.inert=false;if(sync.isDirty(app.getDate()))scheduleSave()}
  }
  async function restoreRecoveryBackup(){const date=app.getDate(),source=recoverySource(date),backup=recovery.latest(storage,source);if(!backup){status('この日付の復旧前バックアップはありません。');return}if(!window.confirm(`${date} のバックアップを端末に復元しますか？GitHubには自動保存しません。`))return;recoveryBusy=true;clearTimeout(timer);try{const current=app.exportDailyDocument();recovery.createBackup(storage,{...source,markdown:current.markdown,document:current.document,log:activeExecutionLog||current.executionLog,base:dayBase});const log=backup.document?(backup.log||globalThis.TaskLinerExecutionLog.empty(date)):(activeExecutionLog||globalThis.TaskLinerExecutionLog.empty(date)),imported=backup.document?{document:globalThis.TaskLinerDailyDocument.validate(backup.document,date),executionLog:log}:globalThis.TaskLinerDailyDocument.fromMarkdown(backup.markdown,date,log);app.importDailyDocument(imported.document,imported.executionLog||log);activeExecutionLog=imported.executionLog||log;lastCanonicalDocument=clone(imported.document);if(backup.document&&backup.base?.dateKey===date)dayBase=backup.base;setManualSyncHold(date);sync.markDirty(date);persistDraft(date,(readDraft(date)?.count||0)+1);status('バックアップを端末に復元しました。JSONとの照合後、内容を確認してからsyncしてください。');}catch(error){throw error}finally{recoveryBusy=false}}
  $('tlRecover').onclick=perform(async()=>{
    if(selectedDataMode!=='v2')return recoverFromGithub();
    if(v2Busy||v2Loading||v2Syncing)throw new Error('同期または読込が終わってから強制Pullしてください。');
    const date=v2Date(),pendingOperations=v2Session?.pending(date).length||0;
    if(!window.confirm(`${date} のGitHub日次JSON・実行ログを正本として読み直します。端末にあるこの日付の未同期変更と未送信操作${pendingOperations}件は破棄され、復元できません。続けますか？`))return;
    v2Busy=true;v2Error=null;body.inert=true;refreshStatus();
    try{
      const result=await v2Session.forcePull(date);
      v2Undo=null;
      await refreshV2();
      await updateV2Status();
      v2Message(`${date} のGitHub版を採用しました。端末の当日分変更と未送信操作${result.discardedOperations}件を破棄しました。`);
    }catch(error){v2Error=error;v2Message(`強制Pullできませんでした。端末の記録は保持しています。${error.message}`);throw error}
    finally{v2Busy=false;body.inert=false;refreshStatus();scheduleV2Sync()}
  });$('tlRestoreBackup').onclick=perform(restoreRecoveryBackup);
  const menu=$('tlMenu'),toggle=$('tlMenuToggle');
  const menuClose=ownerDocument.createElement('button');menuClose.type='button';menuClose.className='tl-menu-close';menuClose.textContent='設定を閉じる';menuClose.onclick=()=>{menu.hidden=true;toggle.setAttribute('aria-expanded','false')};menu.prepend(menuClose);
  const settingsTabs=[...menu.querySelectorAll('[data-settings-tab]')],settingsTabKey='taskliner_settings_tab_v1';
  function selectSettingsTab(id,focus=false){if(!settingsTabs.some(tab=>tab.dataset.settingsTab===id))id='appearance';for(const tab of settingsTabs){const active=tab.dataset.settingsTab===id;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;$(tab.getAttribute('aria-controls')).hidden=!active;if(active&&focus)tab.focus()}try{storage.setItem(settingsTabKey,id)}catch{}}
  for(const [index,tab] of settingsTabs.entries()){tab.onclick=()=>selectSettingsTab(tab.dataset.settingsTab);tab.onkeydown=event=>{const next=event.key==='ArrowRight'?(index+1)%settingsTabs.length:event.key==='ArrowLeft'?(index+settingsTabs.length-1)%settingsTabs.length:event.key==='Home'?0:event.key==='End'?settingsTabs.length-1:-1;if(next>=0){event.preventDefault();selectSettingsTab(settingsTabs[next].dataset.settingsTab,true)}}}
  let savedSettingsTab;try{savedSettingsTab=storage.getItem(settingsTabKey)}catch{}selectSettingsTab(savedSettingsTab);

  const repeatShortcut=ownerDocument.createElement('button');repeatShortcut.type='button';repeatShortcut.id='tlV2RepeatShortcut';repeatShortcut.textContent='Repeatから今日分を作成';repeatShortcut.onclick=()=>{$('tlV2GenerateRepeats').click()};$('tlSettings-repeat').append(repeatShortcut);
  $('tlV2MenuIcon').onclick=event=>{event.stopPropagation();toggle.click()};
  toggle.onclick=()=>{menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden))};
  root.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){menu.hidden=true;toggle.setAttribute('aria-expanded','false');$('tlNote').hidden=true}});
  root.addEventListener('click',event=>{if(!menu.hidden&&!menu.contains(event.target)&&event.target!==toggle){menu.hidden=true;toggle.setAttribute('aria-expanded','false')}});
  function displayConfig(){const c=sync.config();$('tlRepo').value=c.repo;$('tlBranch').value=c.branch;$('tlFolder').value=c.folder;$('tlToken').value=c.token}
  displayConfig();
  const boundarySelect=$('tlDayBoundaryHour');for(let hour=0;hour<24;hour++){const option=ownerDocument.createElement('option');option.value=String(hour);option.textContent=hour===0?'午前0時':hour<12?`午前${hour}時`:hour===12?'正午':`午後${hour-12}時`;boundarySelect.append(option)}
  boundarySelect.value=String(callbacks.tasklinerDayBoundaryHour);
  function applyOperationalDayBoundary(hour){const oldToday=globalThis.TaskLinerDate.operationalDayKey(new Date(),callbacks.tasklinerDayBoundaryHour);callbacks.tasklinerDayBoundaryHour=hour;const newToday=globalThis.TaskLinerDate.operationalDayKey(new Date(),hour);if(app&&oldToday!==newToday&&app.getDate()===oldToday)app.navigate(newToday)}
  async function refreshOperationalDaySettings(){const statusNode=$('tlDayBoundaryStatus');statusNode.textContent='共有設定を読み込み中…';try{const result=await sync.readOperationalDaySettings();boundaryCache=result;applyOperationalDayBoundary(result.settings.dayBoundaryHour);boundarySelect.value=String(result.settings.dayBoundaryHour);statusNode.textContent=result.remoteFileExists?`GitHub共有済み · ${result.settings.dayBoundaryHour}時`:'共有ファイルなし · 午前4時を使用中';}catch(error){boundaryCache=sync.cachedOperationalDaySettings();if(boundaryCache){applyOperationalDayBoundary(boundaryCache.settings.dayBoundaryHour);statusNode.textContent=`キャッシュ値 ${boundaryCache.settings.dayBoundaryHour}時を使用中 · ${error.message}`;}else{applyOperationalDayBoundary(4);statusNode.textContent=`午前4時を使用中 · ${error.message}`;}boundarySelect.value=String(callbacks.tasklinerDayBoundaryHour)}}
  async function saveOperationalDaySettings(){const hour=Number(boundarySelect.value),expectedSHA=boundaryCache?.remoteFileExists?boundaryCache.sha:null;try{const saved=await sync.writeOperationalDaySettings(hour,expectedSHA);boundaryCache=saved;applyOperationalDayBoundary(hour);$('tlDayBoundaryStatus').textContent=`GitHubへ共有しました · ${hour}時`;}catch(error){boundaryCache=sync.cachedOperationalDaySettings();if(boundaryCache?.remoteFileExists)applyOperationalDayBoundary(boundaryCache.settings.dayBoundaryHour);$('tlDayBoundaryStatus').textContent=error.code==='TASKLINER_SAVE_CONFLICT'?`競合 · 最新共有値 ${boundaryCache?.settings.dayBoundaryHour??4}時。確認後に再保存してください。`:error.message}}
  $('tlDayBoundaryReload').onclick=perform(refreshOperationalDaySettings);$('tlDayBoundarySave').onclick=perform(saveOperationalDaySettings);
  $('tlConfigSave').onclick=()=>{sync.setConfig({repo:$('tlRepo').value.trim(),branch:$('tlBranch').value.trim()||'main',folder:$('tlFolder').value.trim(),token:$('tlToken').value.trim()});status('同期設定を保存しました。');scheduleSave();if(selectedDataMode==='v2'){v2Namespace=undefined;void applyDataMode('v2',{persist:false})}else refreshOperationalDaySettings()};
  if(selectedDataMode==='v1')refreshOperationalDaySettings();
  for(const [name,key,css] of [['Font','taskliner_today_font_scale_v1','--tl-font'],['Button','taskliner_today_button_scale_v1','--tl-button'],['Header','taskliner_today_menu_scale_v1','--tl-header'],['Line','taskliner_today_line_scale_v1','--tl-row-space']]){
    const input=$('tl'+name),output=$('tl'+name+'Value'),stored=Number(storage.getItem(key));
    input.value=stored>=Number(input.min)&&stored<=Number(input.max)?stored:100;
    const apply=()=>{const scale=Number(input.value)/100;body.style.setProperty(css,name==='Line'?String(10*scale)+'px':scale);output.textContent=input.value+'%';storage.setItem(key,input.value)};input.oninput=apply;apply();
  }
  const fontFamilies=['system-ui','Noto Sans JP','BIZ UDPGothic','Zen Kaku Gothic New','M PLUS 1','Noto Serif JP','Shippori Mincho','monospace','Zen Kurenaido'];
  const fontLabel=ownerDocument.createElement('label');fontLabel.textContent='フォント';
  const fontSelect=ownerDocument.createElement('select');fontSelect.id='tlFontFamily';
  for(const family of fontFamilies){const option=ownerDocument.createElement('option');option.value=family;option.textContent=family==='system-ui'?'システム標準':family==='monospace'?'等幅フォント':family;fontSelect.append(option)}
  fontLabel.append(fontSelect);$('tlFont').closest('label').after(fontLabel);const bookFontHint=ownerDocument.createElement('small');bookFontHint.textContent='ブックの共通フォントを選択した場合はそちらが優先されます。';fontLabel.append(bookFontHint);
  const lineLabel=ownerDocument.createElement('label');lineLabel.textContent='文字の行間 ';
  const lineOutput=ownerDocument.createElement('output'),lineInput=ownerDocument.createElement('input');lineInput.type='range';lineInput.min='1';lineInput.max='2.5';lineInput.step='0.1';lineInput.id='tlTextLineHeight';lineLabel.append(lineOutput,lineInput);$('tlLine').closest('label').after(lineLabel);
  const storedLine=Number(storage.getItem('taskliner_text_line_height_v1'));lineInput.value=storedLine>=1&&storedLine<=2.5?storedLine:1.5;
  const applyTextLine=()=>{body.style.setProperty('--tl-text-line-height',lineInput.value);lineOutput.textContent=lineInput.value+'倍';storage.setItem('taskliner_text_line_height_v1',lineInput.value)};lineInput.oninput=applyTextLine;applyTextLine();
  const fontLink=ownerDocument.createElement('link');fontLink.rel='stylesheet';root.append(fontLink);
  const fontKey='taskliner_font_family_v1',storedFont=storage.getItem(fontKey);fontSelect.value=fontFamilies.includes(storedFont)?storedFont:'system-ui';
  function applyFontFamily(){const family=fontSelect.value;const generic=family==='system-ui'||family==='monospace';if(generic)fontLink.removeAttribute('href');else fontLink.href='https://fonts.googleapis.com/css2?family='+encodeURIComponent(family).replace(/%20/g,'+')+'&display=swap';body.style.setProperty('--tl-font-family',generic?family:'"'+family+'", '+(/Serif|Mincho/.test(family)?'serif':'sans-serif'));storage.setItem(fontKey,family)}
  fontSelect.onchange=applyFontFamily;applyFontFamily();
  // Appearance only: keep the mounted task app and its data session intact.
  const designLabel=ownerDocument.createElement('label');
  designLabel.textContent='デザイン';
  const designSelect=ownerDocument.createElement('select');
  designSelect.id='tlDesign';
  for(const [value,title] of [['classic','Classic'],['minimal','Minimal']]){
    const option=ownerDocument.createElement('option');option.value=value;option.textContent=title;designSelect.append(option);
  }
  designLabel.append(designSelect);
  $('tlTheme').closest('label').before(designLabel);
  const designKey='taskliner_design_v1';
  try{designSelect.value=storage.getItem(designKey)==='minimal'?'minimal':'classic'}catch{designSelect.value='classic'}
  const applyDesign=()=>{body.dataset.design=designSelect.value;try{storage.setItem(designKey,designSelect.value)}catch{}ownerDocument.defaultView.dispatchEvent(new CustomEvent('cockpid-taskliner-design-changed',{detail:designSelect.value}));};
  designSelect.addEventListener('change',()=>{applyDesign();if(v2Session?.current())renderV2(v2Session.current());else app?.refresh()});
  const designStyle=ownerDocument.createElement('style');
  designStyle.textContent=`
    .tl-menu .tl-menu-close{display:block;margin:0 0 8px auto;border:0;background:transparent;color:inherit;cursor:pointer;padding:6px;font:inherit}.tl-menu .tl-settings-tabs{position:sticky;top:-16px;z-index:2;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;background:var(--panel);padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:12px}
    .tl-menu .tl-settings-tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;padding:8px 2px;min-width:0;white-space:nowrap}
    .tl-menu .tl-settings-tabs button[aria-selected="true"]{border-bottom-color:var(--accent);color:var(--accent);font-weight:700}
    .tl-menu .tl-settings-panel[hidden]{display:none!important}
    .tl-menu #tlV2MovePast{display:inline-block;width:auto;vertical-align:middle;margin-right:5px}
    .tl-v2-heading{display:none}
    .tl-body[data-design="minimal"]{--bg:var(--planner-paper,#fafaf9)!important;--panel:var(--planner-paper-surface,#fff)!important;--text:#202522!important;--muted:var(--planner-paper-muted,#68716c)!important;--line:var(--planner-paper-line,#e5e8e5)!important;--accent:var(--planner-accent,#386b59)!important;--shadow:none!important}
    [data-design="minimal"] .tl-tools{background:var(--bg);padding-block:10px}
    [data-design="minimal"] .tl-label{font-weight:700;letter-spacing:.16em}
    [data-design="minimal"] .task,[data-design="minimal"] .tl-v2-task{border:0!important;border-bottom:1px solid var(--line)!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;margin-bottom:0!important;padding-block:12px!important}
    [data-design="minimal"] .tl-v2-tasks{gap:0}
    [data-design="minimal"] .tl-v2-panel{background:var(--bg)!important}
    [data-design="minimal"] .task-title,[data-design="minimal"] .task-title-rich,[data-design="minimal"] .tl-v2-title{font-weight:550}
    [data-design="minimal"] .section-head{border:0!important;background:transparent!important;box-shadow:none!important}
    [data-design="minimal"] .mobile-running-card,[data-design="minimal"] .tl-v2-current{background:#edf4ef!important;border:1px solid #d4e5da!important;border-radius:12px!important;box-shadow:none!important;padding:8px}
    [data-design="minimal"] .tl-v2-current{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    [data-design="minimal"] .tl-v2-current strong{flex:1 1 100%}
    [data-design="minimal"] .tl-v2-current button{position:static;max-width:100%}
    [data-design="minimal"] .tl-v2-start,[data-design="minimal"] .status-btn{border-radius:50%!important}
    [data-design="minimal"] .tl-tools button,[data-design="minimal"] .tl-v2-handle{background:transparent;border-color:transparent}
    [data-design="minimal"] .tl-menu{border-radius:14px;box-shadow:0 8px 28px #0001}
    [data-design="minimal"] .tl-status-bar{background:var(--bg)}
    [data-design="minimal"] :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
    [data-design="minimal"] .tl-v2-heading{display:flex}[data-design="minimal"] .tl-v2-current-details{grid-area:meta!important}
    [data-design="minimal"] .tl-v2-header-actions{display:flex;align-items:center;gap:4px}
    [data-design="minimal"] .tl-v2-header-actions button{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:transparent;color:#68716c;cursor:pointer}
    [data-design="minimal"] .tl-v2-header-actions button:hover{background:#f0f2ef}
    [data-design="minimal"] .tl-v2-header-actions svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    [data-design="minimal"][data-data-mode="v2"] .tl-tools #tlPull,[data-design="minimal"][data-data-mode="v2"] .tl-tools #tlSave{display:none!important}
    .tl-body[data-data-mode="v2"] .tl-v2-row-main{min-height:calc(38px + var(--tl-row-space,10px) + var(--tl-row-space,10px))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-title{font-size:calc(15px * var(--tl-font,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-estimate,.tl-body[data-data-mode="v2"] .tl-v2-planned-time,.tl-body[data-data-mode="v2"] .tl-v2-current-details{font-size:calc(12px * var(--tl-font,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-current-title{font-size:calc(20px * var(--tl-font,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-date{font-size:calc(18px * var(--tl-header,1) * var(--cockpid-system-scale,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-summary{font-size:calc(12px * var(--tl-header,1) * var(--cockpid-system-scale,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-header-actions button{width:calc(32px * var(--tl-header,1));height:calc(32px * var(--tl-header,1))}
    .tl-body[data-data-mode="v2"] .tl-v2-header-actions svg{width:calc(17px * var(--tl-header,1));height:calc(17px * var(--tl-header,1))}
    .tl-body[data-data-mode="v2"] .tl-v2-list-tools{font-size:calc(12px * var(--tl-header,1) * var(--cockpid-system-scale,1))}
    .tl-body[data-data-mode="v2"] .tl-v2-row-main{min-height:calc(38px + var(--tl-row-space,10px) + var(--tl-row-space,10px))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-task button{font-size:calc(12px * var(--tl-button,1) * var(--cockpid-system-scale,1))!important}.tl-body[data-data-mode="v2"] .tl-v2-current button{font-size:calc(14px * var(--tl-button,1) * var(--cockpid-system-scale,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-current-more{position:relative;grid-area:more;justify-self:end;align-self:center}
    .tl-body[data-data-mode="v2"] .tl-v2-current-more>summary{list-style:none;cursor:pointer;display:grid;place-items:center;width:40px;height:40px;border:1px solid #d9dfdc;border-radius:10px;background:#fff;color:#4c665e}
    .tl-body[data-data-mode="v2"] .tl-v2-current-more>summary::-webkit-details-marker{display:none}
    .tl-body[data-data-mode="v2"] .tl-v2-current-more-actions{position:absolute;right:0;top:calc(100% + 6px);z-index:5;display:flex;flex-direction:column;min-width:168px;padding:6px;background:#fff;border:1px solid #d9dfdc;border-radius:10px;box-shadow:0 8px 24px #18251f1c}
    .tl-body[data-data-mode="v2"] .tl-v2-current-more-actions button{font-size:calc(13px * var(--cockpid-system-scale,1))!important;text-align:left;white-space:nowrap}[data-design="minimal"] .tl-v2-panel{background:#fff!important;padding:18px 20px 24px!important}
    [data-design="minimal"] .tl-v2-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 2px 18px}
    [data-design="minimal"] .tl-v2-date{font-size:calc(18px * var(--cockpid-system-scale,1));font-weight:650;letter-spacing:-.02em;color:#202522}
    [data-design="minimal"] .tl-v2-summary{font-size:calc(12px * var(--cockpid-system-scale,1));color:#68716c;font-variant-numeric:tabular-nums}
    [data-design="minimal"] .tl-v2-current{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title timer" "meta meta" "primary primary" "estimate more";align-items:center;gap:10px 14px;margin:0 0 20px;padding:18px 20px!important;border:0!important;border-radius:14px!important;background:#f4f5f3!important;color:#202522}
    [data-design="minimal"] .tl-v2-current-title{grid-area:title!important;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:20px!important;font-weight:650!important}
    [data-design="minimal"] .tl-v2-elapsed{grid-area:timer!important;font-size:34px!important;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.04em;color:#202522}
    [data-design="minimal"] .tl-v2-current-details{grid-area:meta!important;font-size:12px;color:#68716c}
    [data-design="minimal"] .tl-v2-current button{min-height:42px!important;max-width:none!important;border-radius:8px!important}
    [data-design="minimal"] .tl-v2-current .tl-v2-finish-now{grid-area:primary!important;border:0!important;background:#242424!important;color:white!important;font-size:calc(14px * var(--cockpid-system-scale,1))!important;font-weight:650!important}
    [data-design="minimal"] .tl-v2-current .tl-v2-finish-estimate{grid-area:estimate!important;justify-self:start;border:1px solid #deded9!important;background:transparent!important;color:#343734!important;font-size:calc(12px * var(--cockpid-system-scale,1))!important}
    .tl-body[data-data-mode="v2"] .tl-v2-current .tl-v2-edit-estimate{display:inline!important;min-height:0!important;min-width:0!important;width:auto!important;height:auto!important;padding:0!important;border:0!important;border-bottom:1px dashed currentColor!important;border-radius:0!important;background:transparent!important;color:inherit!important;font:inherit!important;font-size:inherit!important;font-weight:inherit!important;box-shadow:none!important;vertical-align:baseline;cursor:pointer}
    [data-design="minimal"] .tl-v2-list-tools{min-height:44px;margin-bottom:5px;justify-content:flex-end}
    [data-design="minimal"] .tl-v2-list-tools:before{content:"これから";margin-right:auto;color:#252825;font-size:calc(14px * var(--cockpid-system-scale,1));font-weight:650}
    [data-design="minimal"] .tl-v2-completed{font-size:calc(11px * var(--cockpid-system-scale,1));color:#737873}
    [data-design="minimal"] .tl-v2-list-tools #tlV2Undo{min-height:34px;border:0;border-radius:7px;background:transparent;color:#68716c;font-size:calc(12px * var(--cockpid-system-scale,1))}
    .tl-body[data-data-mode="v2"] .tl-v2-list-tools{display:flex;flex-wrap:wrap;gap:6px}
    .tl-body[data-data-mode="v2"] #tlV2AddToggle{display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 auto;min-width:76px;min-height:36px;padding:6px 10px;font-size:calc(13px * var(--cockpid-system-scale,1));white-space:nowrap;border:1px solid currentColor;border-radius:7px}
    .tl-body[data-data-mode="v2"] #tlV2AddToggle:disabled{opacity:.55;cursor:not-allowed}
    [data-design="minimal"] #tlV2GenerateRepeats{margin:0 0 12px;padding:6px 0;border:0;background:transparent;color:#68716c;font-size:calc(12px * var(--cockpid-system-scale,1))}
    [data-design="minimal"] .tl-v2-tasks{border-top:1px solid #ededeb}
    [data-design="minimal"] .tl-v2-row-main{min-height:58px;padding:0 2px;grid-template-columns:minmax(0,1fr) auto 34px 30px;gap:10px}
    [data-design="minimal"] .tl-v2-name{min-width:0;gap:10px}
    [data-design="minimal"] .tl-v2-title{font-size:14px;font-weight:500}
    [data-design="minimal"] .tl-v2-planned-time{order:-1;flex:none;color:#858b86;font-size:12px;font-variant-numeric:tabular-nums}
    [data-design="minimal"] .tl-v2-estimate{font-size:12px;color:#858b86}
    [data-design="minimal"] .tl-v2-start{color:#68716c!important}
    [data-design="minimal"] .tl-v2-handle{color:#68716c!important}
    [data-design="minimal"] .tl-v2-current{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title more" "meta timer" "actions actions";align-items:center;gap:4px 10px;margin:0 0 14px;padding:10px 12px!important;border:0!important;border-inline-start:3px solid var(--planner-accent,#386b59)!important;border-bottom:1px solid #e5e8e5!important;border-radius:0!important;background:color-mix(in srgb,var(--planner-accent,#386b59) 4.5%,transparent)!important}
    [data-design="minimal"] .tl-v2-current-title{grid-area:title!important;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:calc(17px * var(--tl-font,1))!important;font-weight:650!important}
    [data-design="minimal"] .tl-v2-current-more{grid-area:more!important;justify-self:end}
    [data-design="minimal"] .tl-v2-current-more>summary{width:32px!important;height:32px!important;border:0!important;border-radius:8px!important;background:transparent!important;color:#536c61!important}
    [data-design="minimal"] .tl-v2-current-details{grid-area:meta!important;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:calc(12px * var(--tl-font,1))!important}
    [data-design="minimal"] .tl-v2-elapsed{grid-area:timer!important;justify-self:end;font-size:calc(12px * var(--tl-font,1))!important;line-height:1.3;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;letter-spacing:0;color:var(--planner-accent,#386b59)}
    [data-design="minimal"] .tl-v2-finish-group{grid-area:actions!important;display:flex;align-items:stretch;gap:4px;min-width:0}
    [data-design="minimal"] .tl-v2-current .tl-v2-finish-now{flex:1;min-width:0;min-height:36px!important;padding:6px 10px;border:0!important;border-radius:8px!important;background:var(--planner-accent,#386b59)!important;color:#fff!important;text-align:left;font-size:calc(12px * var(--tl-button,1) * var(--cockpid-system-scale,1))!important;font-weight:650}
    [data-design="minimal"] .tl-v2-finish-options{position:relative;flex:none}
    [data-design="minimal"] .tl-v2-finish-options>summary{display:grid;place-items:center;width:32px;height:36px;list-style:none;border-radius:8px;background:var(--planner-accent,#386b59);color:#fff;cursor:pointer;font-size:calc(13px * var(--cockpid-system-scale,1))}
    [data-design="minimal"] .tl-v2-finish-options>summary::-webkit-details-marker{display:none}
    [data-design="minimal"] .tl-v2-finish-options>.tl-v2-finish-estimate{position:absolute;right:0;top:calc(100% + 6px);z-index:6;min-width:205px;min-height:38px!important;padding:8px 10px;border:1px solid #d9dfdc!important;border-radius:8px!important;background:#fff!important;color:#343734!important;text-align:left;font-size:calc(12px * var(--cockpid-system-scale,1))!important;box-shadow:0 8px 24px #18251f1c}
    [data-design="minimal"] .tl-v2-finish-options>.tl-v2-finish-estimate:disabled{display:none}
  `;
  designStyle.textContent+=`
    .tl-v2-list-tools svg{display:none}
    [data-design="minimal"][data-data-mode="v2"] .tl-tools #tlMenuToggle{display:none!important}
    [data-design="minimal"] .tl-v2-heading{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"date actions" "summary actions";gap:2px 8px;margin:0 0 10px}
    [data-design="minimal"] .tl-v2-date{grid-area:date}
    [data-design="minimal"] .tl-v2-summary{grid-area:summary}
    [data-design="minimal"] .tl-v2-header-actions{grid-area:actions;gap:4px}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-header-actions button{width:44px;height:44px}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-header-actions svg{width:24px;height:24px;stroke-width:2}
    [data-design="minimal"] .tl-v2-list-tools:before{content:none}
    [data-design="minimal"] .tl-v2-list-tools{justify-content:flex-start;gap:8px}
    [data-design="minimal"] .tl-v2-list-tools .tl-v2-tool-text{display:none}
    [data-design="minimal"] .tl-v2-list-tools svg{display:block;width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    [data-design="minimal"] .tl-v2-list-tools button,[data-design="minimal"] .tl-v2-completed{display:inline-flex;align-items:center;justify-content:center;width:44px;min-width:44px;height:44px;border:0;background:transparent;padding:0;color:#68716c}
    [data-design="minimal"] .tl-v2-completed{position:relative;cursor:pointer}
    [data-design="minimal"] .tl-v2-completed input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
    [data-design="minimal"] .tl-v2-completed:has(input:checked),[data-design="minimal"] #tlV2FilterToggle[aria-expanded="true"]{color:var(--planner-accent,#386b59)}
    [data-design="minimal"] .tl-v2-completed:has(input:focus-visible){outline:2px solid var(--accent)}
    [data-design="minimal"][data-data-mode="v2"] #tlV2AddToggle{margin-left:auto;min-width:44px;width:44px;border:0;padding:0;color:var(--planner-accent,#386b59)}
  `;
  designStyle.textContent+=`
    #tlV2RepeatShortcut{display:none}
    [data-design="minimal"][data-data-mode="v2"] #tlV2RepeatShortcut{display:block}
    [data-design="minimal"] #tlV2GenerateRepeats{display:none!important}
    [data-design="minimal"] .tl-v2-current{grid-template-areas:"title title" "meta timer" "actions actions"}
    [data-design="minimal"] .tl-v2-finish-group>.tl-v2-finish-estimate{flex:1;min-width:0;min-height:36px!important;padding:6px;font-size:calc(12px * var(--cockpid-system-scale,1))!important;white-space:normal}
    [data-design="minimal"] .tl-v2-finish-group>.tl-v2-finish-now{white-space:normal;text-align:center}
  `;
  designStyle.textContent+=`
    #tlV2EndForm [hidden]{display:none!important}
    #tlV2EndChoices{display:grid;gap:8px;border:0;padding:0;margin:0}
    #tlV2EndForm label{display:flex;align-items:center;gap:8px}
    #tlV2EndForm input[type="radio"],#tlV2EndForm input[type="checkbox"]{width:auto}
  `;
  designStyle.textContent+=`
    [data-design="minimal"] .tl-v2-finish-group{flex-wrap:wrap}
    [data-design="minimal"] .tl-v2-finish-group>button{flex:1 1 100px;min-width:0}
    [data-design="minimal"] .tl-v2-heading .tl-v2-date{min-width:0;overflow-wrap:anywhere}
    [data-design="minimal"] .tl-v2-list-tools{flex-wrap:wrap}
  `;
  designStyle.textContent+=`
    .tl-body:not([data-design="minimal"]) #tlV2MenuIcon{display:none}
    .tl-body:not([data-design="minimal"]) .tl-v2-list-tools svg{display:none}
    .tl-v2-eye-slash{display:none}
    [data-design="minimal"] #tlV2HideCompleted:checked~svg .tl-v2-eye-slash{display:block}
    [data-design="minimal"] .tl-v2-completed:focus-within{outline:2px solid currentColor;outline-offset:2px}
  `;
  designStyle.textContent+=`
    .tl-body[data-data-mode="v2"] .tl-v2-current-title,.tl-body[data-data-mode="v2"] .tl-v2-title{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere;min-width:0}
    .tl-body[data-data-mode="v2"] .tl-v2-current-details{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere}
    .tl-body[data-data-mode="v2"] .tl-v2-name{min-width:0;flex-wrap:wrap}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-current{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto!important;grid-template-areas:"title title title" "meta meta meta" "primary estimate more"!important;gap:8px}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-current-title{grid-area:title!important}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-current-details{grid-area:meta!important}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-finish-now{grid-area:primary!important}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-finish-estimate{grid-area:estimate!important}
    .tl-body[data-data-mode="v2"] .tl-v2-current .tl-v2-finish-now,.tl-body[data-data-mode="v2"] .tl-v2-current .tl-v2-finish-estimate{white-space:normal!important;min-width:0;word-break:keep-all;overflow-wrap:anywhere}
  `;
  designStyle.textContent+=`
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-current>.tl-v2-finish-now,.tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-current>.tl-v2-finish-estimate{align-self:stretch!important;height:auto!important;min-height:48px!important;border-radius:10px!important;margin:0!important}
    .tl-body[data-data-mode="v2"]:not([data-design="minimal"]) .tl-v2-elapsed{font:inherit;font-weight:650;font-variant-numeric:tabular-nums;color:inherit}
  `;
  designStyle.textContent+=`
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools{gap:4px!important;margin:0 0 4px!important;padding:0!important;min-height:44px!important;align-items:center}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-current{margin-bottom:4px!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-header-actions button,.tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools button,.tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools .tl-v2-completed{box-sizing:border-box!important;width:44px!important;min-width:44px!important;height:44px!important;min-height:44px!important;padding:0!important;border:0!important;box-shadow:none!important;border-radius:8px!important;background:transparent!important;color:#68716c!important;display:inline-flex!important;align-items:center!important;justify-content:center!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-header-actions svg,.tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools svg{width:24px!important;height:24px!important;stroke-width:2!important;flex:none}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools button[aria-expanded="true"],.tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools .tl-v2-completed:has(input:checked){color:var(--planner-accent,#386b59)!important;background:color-mix(in srgb,var(--planner-accent,#386b59) 8%,transparent)!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools button:disabled{opacity:.4}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools #tlV2AddToggle{margin-left:auto!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-list-tools button[hidden]{display:none!important}
  `;
  designStyle.textContent+=`
    .tl-body[data-design="minimal"][data-data-mode="v2"] :is(.tl-v2-header-actions,.tl-v2-list-tools) :is(button,label)::before,.tl-body[data-design="minimal"][data-data-mode="v2"] :is(.tl-v2-header-actions,.tl-v2-list-tools) :is(button,label)::after{content:none!important;display:none!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] :is(.tl-v2-header-actions,.tl-v2-list-tools) svg{fill:none!important;stroke:currentColor!important;stroke-linecap:round!important;stroke-linejoin:round!important}
    .tl-body[data-design="minimal"][data-data-mode="v2"] .tl-v2-completed:has(input:checked){background:transparent!important}
  `;
  designStyle.textContent+=`
    .tl-body .task-title,.tl-body .task-title-rich,.tl-body .tl-v2-title,.tl-body .tl-v2-current-title,.tl-body .tl-v2-section-title,.tl-body .tl-v2-current-details,.tl-body .tl-v2-estimate,.tl-body .tl-v2-planned-time{font-family:var(--planner-font-family,var(--tl-font-family,system-ui))!important;line-height:var(--tl-text-line-height,1.5)!important}
    .tl-body[data-design="minimal"] .tl-v2-task,.tl-body[data-design="minimal"] .task{padding-block:var(--tl-row-space,10px)!important}
  `;
  designStyle.textContent+=`
    .tl-body:not([data-v2-reorder="true"]) .tl-v2-order-actions{display:none!important}
    .tl-body[data-v2-reorder="true"] .tl-v2-order-actions{grid-column:1/-1;justify-content:flex-end;padding:2px 6px}.tl-v2-order-actions button:disabled{opacity:.45;cursor:not-allowed}
    .tl-v2-list-tools button[aria-pressed="true"]{color:var(--planner-accent,#386b59)!important;background:color-mix(in srgb,var(--planner-accent,#386b59) 12%,transparent)!important}
    .tl-v2-list-tools #tlV2ReorderMode svg,.tl-v2-list-tools #tlV2SortMode svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  `;
  root.append(designStyle);
  applyDesign();
  $('tlTheme').value=storage.getItem('taskliner_theme_v1')||'soft';
  const applyTheme=()=>{body.classList.toggle('terminal',$('tlTheme').value==='terminal');storage.setItem('taskliner_theme_v1',$('tlTheme').value)};applyTheme();$('tlTheme').onchange=applyTheme;
  const templates=createTemplateStore(window,storage,request);
  const TL=globalThis.TaskLinerTemplates,DI=globalThis.TaskLinerDailyIntegration;
  let masters=templates.readMasterCache(),selectedMaster='';
  setupRepeatCreator({root,$,templates,TL,app,getMasters:()=>masters,setMasters:next=>{masters=next}});
  const suggestions=ownerDocument.createElement('div');suggestions.className='tl-suggestions';$('newTitle').parentElement.append(suggestions);
  const prepareMaster=()=>{
    const title=$('newTitle').value.trim();if(!title)return;
    let master=masters.find(x=>x.id===selectedMaster);if(master&&TL.norm(master.title)!==TL.norm(title))master=null;
    master=master||TL.findExactMaster(title,masters);
    if(!master){master={id:TL.id('task'),title,aliases:[],status:'active',estimate:Math.max(0,Math.round(Number($('newEstimate').value)||0))};masters.push(master);const saved=master;
      templates.saveMaster(saved).then(()=>templates.createReviewFor(saved,masters)).catch(error=>fail(new Error(`Master保存失敗: ${error.message}`)));}
    templates.markRecent(master.id);window.__tasklinerPendingMasterId=master.id;selectedMaster='';suggestions.replaceChildren();
  };
  $('newTitle').addEventListener('input',()=>{selectedMaster='';suggestions.replaceChildren();const query=$('newTitle').value.trim();if(!query)return;for(const master of TL.suggestMasters(query,masters,3)){const button=ownerDocument.createElement('button');button.type='button';button.textContent=`${TL.displayTitle(master.title)} · ${master.estimate||0}m`;button.onclick=()=>{$('newTitle').value=master.title;$('newEstimate').value=master.estimate||0;selectedMaster=master.id;suggestions.replaceChildren()};suggestions.append(button)}});
  $('addTask').addEventListener('click',prepareMaster,true);
  for(const id of ['newTitle','newEstimate'])$(id).addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing)prepareMaster()},true);
  $('tlMasterPull').onclick=perform(async()=>{masters=await templates.pullMasters();status(`Master Pull完了 / ${masters.length}件`)});
  let generating=false;
  $('tlGenerate').onclick=perform(async()=>{if(generating)return;generating=true;const date=app.getDate();try{const locallySavedMasters=templates.readMasterCache();const [freshMasters,repeats]=await Promise.all([templates.pullMasters(),templates.loadRepeats()]);const indexedIds=new Set(freshMasters.map(master=>master.id));masters=[...freshMasters,...locallySavedMasters.filter(master=>!indexedIds.has(master.id))];if(date!==app.getDate())throw new Error('日付が変わったため生成を中止しました。');const text=app.exportMarkdown(),items=TL.generateDailyInstances(date,masters,repeats,DI.existingInstances(text,masters));if(items.length)app.importMarkdown(DI.mergeGeneratedIntoMarkdown(text,items));status(items.length?`${items.length}件を追加しました。`:'未生成のRepeatはありません。')}finally{generating=false}});
  $('tlTecho').onclick=perform(async()=>{const date=app.getDate(),file=await templates.readFile(`02_techo/${date.slice(0,7)}.md`);if(date!==app.getDate())throw new Error('日付が変わったため取込を中止しました。');if(!file?.text)throw new Error('手帳ファイルがありません。');const MD=globalThis.TaskLinerMarkdown,key=item=>[item.title,item.section,item.planned_at||item.plannedAt||''].join('|'),text=app.exportMarkdown(),existing=new Set(MD.parseMarkdown(text).tasks.map(key));const items=globalThis.TaskLinerTechoImport.extractDateTasks(file.text,date).filter(item=>!existing.has(key(item)));if(items.length)app.importMarkdown(DI.mergeGeneratedIntoMarkdown(text,items));status(items.length?`手帳から${items.length}件を追加しました。`:'追加できる新しいタスクはありません。')});
  async function openNote(raw){
    const NP=globalThis.TaskLinerNotePull;let path=NP.normalizeTarget(raw);
    if(!path.includes('/')){const c=sync.config(),response=await request(`https://api.github.com/repos/${c.repo}/git/trees/${encodeURIComponent(c.branch)}?recursive=1`,{cache:'no-store',headers:{Authorization:`Bearer ${c.token}`}});if(!response.ok)throw new Error(`GitHub API ${response.status}`);const tree=await response.json(),resolved=NP.resolvePath(path,(tree.tree||[]).filter(x=>x.type==='blob').map(x=>x.path));if(!resolved.path)throw new Error(resolved.candidates.length>1?'同名ノートが複数あります。':'ノートが見つかりません。');path=resolved.path;}
    // Read notes from the daily-task repository, not the optional template repository.
    const c=sync.config(),response=await request(`https://api.github.com/repos/${c.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(c.branch)}`,{cache:'no-store',headers:{Authorization:`Bearer ${c.token}`}});if(!response.ok)throw new Error(`GitHub API ${response.status}`);const data=await response.json(),content=await sync.readText(c,data);
    NP.cache(storage,{repo:c.repo,branch:c.branch,path,sha:data.sha,content});$('tlNoteTitle').textContent=path;$('tlNoteBody').innerHTML=NP.renderMarkdown(content);$('tlNote').hidden=false;$('tlNoteClose').focus();
  }
  const activateNote=event=>{const link=event.target.closest?.('.task-wikilink');if(!link||event.type==='keydown'&&!['Enter',' '].includes(event.key))return;event.preventDefault();event.stopPropagation();openNote(link.title.replace(/^\[\[/,'').replace(/\]\]$/,'')).catch(error=>fail(error))};root.addEventListener('click',activateNote,true);root.addEventListener('keydown',activateNote,true);$('tlNoteClose').onclick=()=>{$('tlNote').hidden=true};
  let startY=null;scroll.addEventListener('touchstart',event=>{startY=event.touches.length===1&&scroll.scrollTop<=0?event.touches[0].clientY:null},{passive:true});scroll.addEventListener('touchend',event=>{const end=event.changedTouches[0]?.clientY;if(startY!==null&&end-startY>=120)pull().catch(error=>fail(error));startY=null},{passive:true});
  globalThis.addEventListener('cockpid-github-token-changed',()=>{displayConfig();v2Namespace=undefined;v2MorningRetryAt=0;if(selectedDataMode==='v2')void applyDataMode('v2',{persist:false});else refreshStatus()});
  globalThis.addEventListener('online',()=>{if(selectedDataMode==='v2')scheduleV2Sync()});
  ownerDocument.addEventListener('visibilitychange',()=>{if(selectedDataMode==='v1'&&ownerDocument.visibilityState==='hidden'&&sync.isDirty(app.getDate()))save().catch(()=>{});else if(visible){scheduleSave();scheduleV2Sync();if(ownerDocument.visibilityState==='visible'){v2MorningRetryAt=0;checkV2MorningOnOpen();autoPullV2()}}});
  new ResizeObserver(()=>{if(visible)app.refresh()}).observe(element);
  scroll.addEventListener('scroll',()=>{if(visible)rememberedScrollTop=scroll.scrollTop},{passive:true});
  globalThis.setInterval(()=>{if(visible&&ownerDocument.visibilityState==='visible'){checkV2MorningOnOpen();if(selectedDataMode==='v2'&&v2Settings?.movePastTasksToCurrentSection&&!v2Busy&&!v2Loading&&!v2Syncing)void refreshV2().then(autoPullV2);else if(v2Date()===globalThis.TaskLinerDate.operationalDayKey(new Date(),4))autoPullV2()}},60000);
  globalThis.setInterval(()=>{if(visible&&ownerDocument.visibilityState==='visible'){updateV2Elapsed();if(selectedDataMode==='v2'&&(v2Busy||v2Loading||v2Syncing))refreshStatus()}},1000);
  void applyDataMode(selectedDataMode,{persist:false});
  const api={element,root,setLayoutMode(mode){body.dataset.layout=mode;},getDate:app.getDate,navigate:app.navigate,exportMarkdown:app.exportMarkdown,createV2Repository(){return sync.v2Repository(request)},setVisible(value){const becameVisible=value&&!visible;if(!value&&visible&&element.isConnected)rememberedScrollTop=scroll.scrollTop;visible=value;if(value){scroll.scrollTop=rememberedScrollTop;requestAnimationFrame(()=>{if(visible){scroll.scrollTop=rememberedScrollTop;app.refresh();v2MorningRetryAt=0;checkV2MorningOnOpen();if(becameVisible)autoPullV2()}});scheduleSave()}},save,pull};
  if(sync.isDirty(app.getDate())){restoreDraft(app.getDate());$('tlSaveState').dataset.state='dirty';refreshStatus();scheduleSave()}
  if(selectedDataMode==='v1')queueMicrotask(()=>pull().catch(error=>fail(error)));
  return api;
}



