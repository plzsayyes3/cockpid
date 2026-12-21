import {draftStorage,syncStatusView} from './view-logic.mjs?v=20261221-status-strip';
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
import {createTemplateStore} from './template-store.mjs?v=20261124-repeat-cache1';
import {setupRepeatCreator} from './repeat-creator.mjs?v=20261124-repeat-cache1';
import appMarkup from './app-markup.mjs?v=20261220-parity';
import viewMarkup from './view-markup.mjs?v=20261221-status-strip';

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
  const styles=['app.css','view.css'].map(file=>`<link rel="stylesheet" href="${new URL(file+'?v='+ (file==='view.css'?'20261221-status-strip':'20261220-parity'),import.meta.url)}">`).join('');
  root.innerHTML=styles+`<div class="tl-body">${viewMarkup}</div>`;
  const body=root.querySelector('.tl-body'),$=id=>root.getElementById(id);
  $('tlAppContent').innerHTML=appMarkup;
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
  const request=globalThis.TaskLinerGithubClient.createGithubFetch({storage,fetch:globalThis.fetch.bind(globalThis)});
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
  const status=text=>{if(!statusError)$('tlStatus').textContent=text;refreshStatus()};
  const fail=error=>{statusError=true;$('tlStatus').textContent=error?.message||String(error);if(reconciliation)$('tlReconcileReason').textContent=$('tlStatus').textContent;refreshStatus()};
  function refreshStatus(){
    const state=$('tlSaveState').dataset.state||'',date=app?.getDate(),dirty=!!(date&&sync.isDirty(date));
    const working=pullBusy?'読込中…':saveInFlight||state==='saving'?'同期中…':recoveryBusy?'復旧処理中…':'';
    const view=syncStatusView({state,dirty,count:dirty?readDraft(date)?.count:0,working,verified:!!(date&&verifiedDay===date),error:statusError});
    const bar=$('tlStatusBar'),label=$('tlSaveState'),time=$('tlStatusTime');
    $('tlForceSave').hidden=state!=='conflict';
    if(label.textContent!==view.label)label.textContent=view.label;
    bar.dataset.tone=view.tone;
    bar.dataset.alert=String(view.tone==='alert');
    time.textContent=view.tone==='current'&&verifiedAt?new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo',hourCycle:'h23'}).format(verifiedAt):'';
    time.hidden=!time.textContent;
    $('tlStatusDetail').textContent=[view.label,time.textContent?'最終確認: '+time.textContent+' (JST)':'',$('tlStatus').textContent,dirty?'端末に保持した変更はSyncで再送できます。':''].filter(Boolean).join('\n');
  }
  $('tlStatusDialog').insertBefore($('tlReconcile'),$('tlStatusClose'));
  $('tlStatusBar').onclick=()=>{$('tlStatusDialog').showModal()};
  $('tlStatusClose').onclick=()=>{$('tlStatusDialog').close()};
  new MutationObserver(refreshStatus).observe($('tlSaveState'),{attributes:true,attributeFilter:['data-state']});

  const labels={saved:'保存済み',dirty:'未保存',saving:'保存中…',loading:'読込中…',conflict:'保存競合',error:'保存失敗'};
  const sync=globalThis.TaskLinerSync.createSync({storage,fetch:request,onState(date,state,error){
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

  function scheduleSave(){clearTimeout(timer);if(recoveryBusy||pullBusy||reconciliation||(app&&isManualSyncHold(app.getDate()))||!app||!sync.config().token)return;timer=setTimeout(()=>{if(sync.isDirty(app.getDate()))save().catch(()=>{})},60000)}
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
    finally{recoveryBusy=false;body.inert=false;refreshStatus();if(sync.isDirty(app.getDate()))scheduleSave()}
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
    if(message.type==='tasks-updated'){if(!suppressDirty){if(message.kind==='interrupted'&&message.taskID)pendingExecutionKind={taskID:message.taskID,kind:message.kind};const date=String(message.date||app.getDate());sync.markDirty(date);if(date===app.getDate()&&lastCanonicalDocument){const current=app.exportDailyDocument();activeExecutionLog=projectTransitions(lastCanonicalDocument,current.document,date,message.updatedAt?new Date(message.updatedAt):new Date(),pendingExecutionKind);lastCanonicalDocument=clone(current.document);app.setExecutionLog(activeExecutionLog);pendingExecutionKind=null}if(date===app.getDate()){try{persistDraft(date,(readDraft(date)?.count||0)+1)}catch(error){fail(error)}refreshStatus()}}return}
    if(message.type==='date-changed'){const date=app.getDate();verifiedDay=null;verifiedAt=null;dayBase=null;activeExecutionLog=null;lastCanonicalDocument=null;restoreDraft(date);$('tlSaveState').dataset.state=sync.isDirty(date)?'dirty':'saved';statusError=false;refreshStatus();if(storage.getItem('taskliner_handoff_refresh_date_v1')===date){storage.removeItem('taskliner_handoff_refresh_date_v1');pull().catch(error=>fail(error));return}status('日付を切り替えました。共有JSONを読み込みます。');pull().catch(error=>fail(error));scheduleSave();return}
    if(message.type!=='navigation-request')return;
    const reply=type=>window.postMessage({source:'taskliner-host',type,targetDate:message.targetDate});
    if(navigating||recoveryBusy){reply('navigation-cancel');if(recoveryBusy)status('復旧中は日付を移動できません。');return}
    navigating=true;
    (async()=>{try{if(sync.isDirty(message.fromDate)){await save();if(sync.isDirty(message.fromDate))throw new Error('保存中に編集されたため、日付は変更しませんでした。')}reply('navigation-continue')}catch(error){status(error.message);reply('navigation-cancel')}finally{navigating=false}})();
  }
  async function pull({reloadLocal=false,allowRecovery=false,discardLocal=false}={}){if(saveInFlight||pullBusy||(recoveryBusy&&!allowRecovery))throw new Error('読込または復旧の処理中です。');pullBusy=true;refreshStatus();try{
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
    }finally{pullBusy=false;refreshStatus();if(sync.isDirty(app.getDate()))scheduleSave()}
  }
  $('tlChooseJSON').onclick=perform(async()=>{if(!reconciliation)return;const state=reconciliation;if(state.kind==='local-dirty'){await forceLocalDraftAgainstLatest();return}app.importDailyDocument(state.document,state.log);activeExecutionLog=state.log;lastCanonicalDocument=clone(state.document);dayBase=state.bundle;hideReconciliation();sync.markDirty(state.date);await save()});
  $('tlChooseMarkdown').onclick=perform(async()=>{if(!reconciliation||reconciliation.kind!=='projection')return;const state=reconciliation,imported=globalThis.TaskLinerDailyDocument.fromMarkdown(state.bundle.files.markdown.text||'',state.date,state.log);app.importDailyDocument(imported.document,imported.executionLog||state.log);activeExecutionLog=imported.executionLog||state.log;lastCanonicalDocument=clone(state.document);dayBase=state.bundle;hideReconciliation();sync.markDirty(state.date);await save()});
  $('tlChooseReload').onclick=perform(async()=>{if(!reconciliation)return;if(reconciliation.kind==='local-dirty'){if(reconciliation.date!==app.getDate())throw new Error('Pullから当日の内容を再確認してください。');await recoverFromGithub();return}hideReconciliation();await pull();if(reconciliation&&!$('tlStatusDialog').open)$('tlStatusDialog').showModal()});
  $('tlChooseKeep').onclick=()=>{if(saveInFlight||pullBusy||recoveryBusy)return;if($('tlStatusDialog').open)$('tlStatusDialog').close();statusError=false;status('上書きせず保留しました。Pullから再度選択できます。')};
  $('tlPull').onclick=perform(async()=>{await pull();if(reconciliation&&!$('tlStatusDialog').open)$('tlStatusDialog').showModal()});$('tlSave').onclick=perform(()=>save(false,{explicit:true}));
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
    recoveryBusy=true;clearTimeout(timer);body.inert=true;refreshStatus();
    try{await pull({reloadLocal:true,allowRecovery:true,discardLocal:true});status(`${date} のGitHub版を採用しました。復旧前のJSON・実行ログは端末に保存されています。`)}
    finally{recoveryBusy=false;body.inert=false;refreshStatus();if(sync.isDirty(app.getDate()))scheduleSave()}
  }
  async function restoreRecoveryBackup(){const date=app.getDate(),source=recoverySource(date),backup=recovery.latest(storage,source);if(!backup){status('この日付の復旧前バックアップはありません。');return}if(!window.confirm(`${date} のバックアップを端末に復元しますか？GitHubには自動保存しません。`))return;recoveryBusy=true;clearTimeout(timer);try{const current=app.exportDailyDocument();recovery.createBackup(storage,{...source,markdown:current.markdown,document:current.document,log:activeExecutionLog||current.executionLog,base:dayBase});const log=backup.document?(backup.log||globalThis.TaskLinerExecutionLog.empty(date)):(activeExecutionLog||globalThis.TaskLinerExecutionLog.empty(date)),imported=backup.document?{document:globalThis.TaskLinerDailyDocument.validate(backup.document,date),executionLog:log}:globalThis.TaskLinerDailyDocument.fromMarkdown(backup.markdown,date,log);app.importDailyDocument(imported.document,imported.executionLog||log);activeExecutionLog=imported.executionLog||log;lastCanonicalDocument=clone(imported.document);if(backup.document&&backup.base?.dateKey===date)dayBase=backup.base;setManualSyncHold(date);sync.markDirty(date);persistDraft(date,(readDraft(date)?.count||0)+1);status('バックアップを端末に復元しました。JSONとの照合後、内容を確認してからsyncしてください。');}catch(error){throw error}finally{recoveryBusy=false}}
  $('tlRecover').onclick=perform(recoverFromGithub);$('tlRestoreBackup').onclick=perform(restoreRecoveryBackup);
  const menu=$('tlMenu'),toggle=$('tlMenuToggle');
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
  $('tlConfigSave').onclick=()=>{verifiedDay=null;verifiedAt=null;sync.setConfig({repo:$('tlRepo').value.trim(),branch:$('tlBranch').value.trim()||'main',folder:$('tlFolder').value.trim(),token:$('tlToken').value.trim()});status('同期設定を保存しました。');scheduleSave();refreshOperationalDaySettings()};
  refreshOperationalDaySettings();
  for(const [name,key,css] of [['Font','taskliner_today_font_scale_v1','--tl-font'],['Button','taskliner_today_button_scale_v1','--tl-button'],['Header','taskliner_today_menu_scale_v1','--tl-header']]){
    const input=$('tl'+name),output=$('tl'+name+'Value'),stored=Number(storage.getItem(key));
    input.value=stored>=Number(input.min)&&stored<=Number(input.max)?stored:100;
    const apply=()=>{body.style.setProperty(css,Number(input.value)/100);output.textContent=input.value+'%';storage.setItem(key,input.value);app.refresh()};input.oninput=apply;apply();
  }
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
  ownerDocument.addEventListener('visibilitychange',()=>{if(ownerDocument.visibilityState==='hidden'&&sync.isDirty(app.getDate()))save().catch(()=>{});else if(visible)scheduleSave()});
  new ResizeObserver(()=>{if(visible)app.refresh()}).observe(element);
  scroll.addEventListener('scroll',()=>{if(visible)rememberedScrollTop=scroll.scrollTop},{passive:true});
  const api={element,root,setLayoutMode(mode){body.dataset.layout=mode;},getDate:app.getDate,navigate:app.navigate,exportMarkdown:app.exportMarkdown,setVisible(value){if(!value&&visible&&element.isConnected)rememberedScrollTop=scroll.scrollTop;visible=value;if(value){scroll.scrollTop=rememberedScrollTop;requestAnimationFrame(()=>{if(visible){scroll.scrollTop=rememberedScrollTop;app.refresh()}});scheduleSave()}},save,pull};
  if(sync.isDirty(app.getDate())){restoreDraft(app.getDate());$('tlSaveState').dataset.state='dirty';refreshStatus();scheduleSave()}
  refreshStatus();queueMicrotask(()=>pull().catch(error=>fail(error)));
  return api;
}



