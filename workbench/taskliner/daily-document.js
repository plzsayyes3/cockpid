(function(root,factory){
  const api=factory(root&&root.TaskLinerMarkdown,typeof module==='object'&&module.exports?require('./task-markdown.js'):null);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TaskLinerDailyDocument=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(browserMarkdown,nodeMarkdown){
  'use strict';
  const CURRENT_SCHEMA_VERSION=1;
  const STATUS=new Set(['deferred','completed','running','todo']);
  // Foundation UUID(uuidString:) accepts any syntactically valid UUID groups.
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const markdown=browserMarkdown||nodeMarkdown;

  function error(code,message){const result=new Error(message);result.code=code;return result}
  function validDateKey(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return false;const date=new Date(`${value}T00:00:00.000Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value}
  function uuid(){
    if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID().toLowerCase();
    if(!globalThis.crypto?.getRandomValues)throw error('TASKLINER_UUID_UNAVAILABLE','安全なUUIDを生成できません。ネットワーク接続後に再読み込みしてください。');
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
    return [...bytes].map((b,i)=>`${[4,6,8,10].includes(i)?'-':''}${b.toString(16).padStart(2,'0')}`).join('');
  }
  function base64URL(value){
    const bytes=new TextEncoder().encode(value);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function decodedTaskKey(value){try{let encoded=String(value||'').replace(/-/g,'+').replace(/_/g,'/');encoded+='='.repeat((4-encoded.length%4)%4);return new TextDecoder().decode(Uint8Array.from(atob(encoded),character=>character.charCodeAt(0)))}catch{return''}}
  function stableTaskKey(taskID,dateKey){return base64URL(`${dateKey}|task_id:${String(taskID).toLowerCase()}|0`)}
  function legacyIdentity(task){
    const master=String(task.masterId||''),repeat=String(task.repeatId||'');
    if(master||repeat)return`master:${master}|repeat:${repeat}`;
    const section=String(task.section||'').normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
    const title=String(markdown.displayTitle(markdown.nativeMarkdownTitle(task.title||''))).normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
    if(!title)return'';
    const length=value=>new TextEncoder().encode(value).length;
    return`daily:${length(section)}:${section}|${length(title)}:${title}`;
  }
  function jsonValue(value){
    if(Array.isArray(value))return value.map(jsonValue);
    if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,jsonValue(value[key])]));
    return value;
  }
  function encode(document){validate(document,document?.dateKey);return JSON.stringify(jsonValue(document),null,2)+'\n'}
  function validateTask(task,lineIndex,rawLine,section){
    if(!task||typeof task!=='object'||Array.isArray(task))throw error('TASKLINER_INVALID_DOCUMENT','日次JSONのタスク形式を読み取れません。');
    const stringFields=['id','sourceLine','title','titleMarkdown','section','startTime','endTime','status','masterId','repeatId','plannedAt','skipDate','carriedFrom'];
    if(stringFields.some(key=>typeof task[key]!=='string')||!Number.isInteger(task.sourceLineIndex)||typeof task.isChecked!=='boolean'||typeof task.hasCheckbox!=='boolean'||!Number.isInteger(task.estimateMinutes)||!Number.isInteger(task.actualMinutes)||!Array.isArray(task.childLines)||task.childLines.some(line=>typeof line!=='string')||!STATUS.has(task.status))throw error('TASKLINER_INVALID_DOCUMENT','日次JSONのタスク形式を読み取れません。');
    for(const key of ['taskID','legacyTaskKey','repeatNotificationEnabled','repeatNotificationAt'])if(task[key]!==undefined&&task[key]!==null&&!(key==='repeatNotificationEnabled'?typeof task[key]==='boolean':typeof task[key]==='string'))throw error('TASKLINER_INVALID_DOCUMENT','日次JSONのタスク属性を読み取れません。');
    if(task.sourceLineIndex!==lineIndex||task.sourceLine!==rawLine||task.section!==section||!UUID.test(task.taskID||'')||task.id!==`task-id-${task.taskID}`)throw error('TASKLINER_INVALID_IDENTITY','タスクIDまたはMarkdown行との対応が一致しません。');
    const parsed=markdown.parseTaskLine(rawLine,section);
    if(!parsed)throw error('TASKLINER_INVALID_DOCUMENT','タスク行を解析できません。元データを保持しています。');
    const status=parsed.deferred?'deferred':parsed.isChecked||Boolean(parsed.start&&parsed.end)?'completed':parsed.start?'running':'todo';
    const titleMarkdown=markdown.nativeMarkdownTitle(parsed.title);
    if(titleMarkdown!==task.titleMarkdown||markdown.displayTitle(titleMarkdown)!==task.title||parsed.isChecked!==task.isChecked||parsed.hadCheckbox!==task.hasCheckbox||parsed.estimate!==task.estimateMinutes||parsed.start!==task.startTime||parsed.end!==task.endTime||parsed.actualMin!==task.actualMinutes||status!==task.status||parsed.taskID!==task.taskID||String(parsed.legacyTaskKey||'')!==String(task.legacyTaskKey||'')||String(parsed.masterId||'')!==task.masterId||String(parsed.repeatId||'')!==task.repeatId||String(parsed.plannedAt||'')!==task.plannedAt||String(parsed.skipDate||'')!==task.skipDate||String(parsed.carriedFrom||'')!==task.carriedFrom||(parsed.repeatNotificationEnabled??null)!==(task.repeatNotificationEnabled??null)||String(parsed.repeatNotificationAt||'')!==String(task.repeatNotificationAt||''))throw error('TASKLINER_INVALID_DOCUMENT','日次JSONのタスクとMarkdown行が一致しません。元データを保持しています。');
  }
  function validate(document,dateKey){
    if(!document||typeof document!=='object'||Array.isArray(document)||document.schemaVersion!==CURRENT_SCHEMA_VERSION||!validDateKey(dateKey)||document.dateKey!==dateKey||!['\n','\r\n'].includes(document.lineEnding)||!Array.isArray(document.nodes))throw error('TASKLINER_INVALID_DOCUMENT','TaskLinerの日次JSONの形式または日付が正しくありません。');
    const ids=new Set(),lines=[];let section='',lineIndex=0;
    const protectedLines=codeOrFrontmatter(document.nodes.map(node=>String(node?.rawLine??'')));
    for(const node of document.nodes){
      if(!node||typeof node!=='object'||!['raw','task'].includes(node.kind)||typeof node.rawLine!=='string')throw error('TASKLINER_INVALID_DOCUMENT','日次JSONの文書行を読み取れません。');
      if(node.kind==='raw'){
        if(node.task!==undefined&&node.task!==null)throw error('TASKLINER_INVALID_DOCUMENT','raw行にタスクデータが含まれています。');
        lines.push(node.rawLine);const heading=!protectedLines[lineIndex]&&node.rawLine.match(/^\s*##\s+(.+?)\s*$/);if(heading)section=heading[1].trim();lineIndex++;continue;
      }
      if(!node.task)throw error('TASKLINER_INVALID_DOCUMENT','タスク行が欠けています。');
      validateTask(node.task,lineIndex,node.rawLine,section);
      const id=node.task.taskID.toLowerCase();if(ids.has(id))throw error('TASKLINER_INVALID_IDENTITY','同じタスクIDが複数あります。');ids.add(id);
      lines.push(node.rawLine);lineIndex++;
    }
    const parsed=markdown.parseMarkdown(lines.join(document.lineEnding)).tasks;
    const documentTasks=document.nodes.filter(node=>node.kind==='task').map(node=>node.task);
    if(parsed.length!==documentTasks.length||parsed.some((task,index)=>JSON.stringify(task.childLines.map(line=>line.trim()))!==JSON.stringify(documentTasks[index].childLines)))throw error('TASKLINER_INVALID_DOCUMENT','日次JSONのメモ行とMarkdownが一致しません。');
    return document;
  }
  function decode(text,dateKey){let document;try{document=JSON.parse(String(text||''))}catch{throw error('TASKLINER_INVALID_DOCUMENT','日次JSONを解析できません。Markdownとローカル下書きは保持しています。')}return validate(document,dateKey)}
  function codeOrFrontmatter(lines){let frontMatter=lines[0]?.trim()==='---',fence=false;return lines.map((line,index)=>{
    const trimmed=line.trim();if(index===0&&frontMatter)return true;
    if(frontMatter){if(trimmed==='---')frontMatter=false;return true}
    if(trimmed.startsWith('```')||trimmed.startsWith('~~~')){fence=!fence;return true}
    return fence;
  })}
  function taskObject(parsed,line,lineIndex,childLines){
    const id=String(parsed.taskID||'');const status=parsed.deferred?'deferred':parsed.isChecked||Boolean(parsed.start&&parsed.end)?'completed':parsed.start?'running':'todo';
    const titleMarkdown=markdown.nativeMarkdownTitle(parsed.title);
    return{id:`task-id-${id}`,sourceLineIndex:lineIndex,sourceLine:line,isChecked:!!parsed.isChecked,hasCheckbox:!!parsed.hadCheckbox,title:markdown.displayTitle(titleMarkdown),titleMarkdown,section:String(parsed.section||''),estimateMinutes:Number(parsed.estimate)||0,startTime:String(parsed.start||''),endTime:String(parsed.end||''),actualMinutes:Number(parsed.actualMin)||0,childLines:childLines.map(value=>String(value).trim()),status,masterId:String(parsed.masterId||''),repeatId:String(parsed.repeatId||''),taskID:id,legacyTaskKey:parsed.legacyTaskKey||null,plannedAt:String(parsed.plannedAt||''),skipDate:String(parsed.skipDate||''),carriedFrom:String(parsed.carriedFrom||''),repeatNotificationEnabled:typeof parsed.repeatNotificationEnabled==='boolean'?parsed.repeatNotificationEnabled:null,repeatNotificationAt:String(parsed.repeatNotificationAt||'')};
  }
  function fromMarkdown(text,dateKey,executionLog){
    if(!validDateKey(dateKey))throw error('TASKLINER_INVALID_DATE','日付が正しくありません。');
    const source=String(text||''),lineEnding=source.includes('\r\n')?'\r\n':'\n';
    const remainingNewlines=lineEnding==='\r\n'?source.replace(/\r\n/g,''):source;
    if(remainingNewlines.includes('\r')||(lineEnding==='\r\n'&&remainingNewlines.includes('\n')))throw error('TASKLINER_AMBIGUOUS_MARKDOWN','改行形式が混在しています。Markdownは変更していません。');
    const lines=source.split(lineEnding),protectedLines=codeOrFrontmatter(lines),nodes=[],occurrences=new Map(),ids=new Set(),legacyKeyToStableKey={},tasks=[];
    let section='',lastTask=null;
    for(let index=0;index<lines.length;index++){
      const original=lines[index],heading=original.match(/^\s*##\s+(.+?)\s*$/);
      if(heading&&!protectedLines[index]){section=heading[1].trim();nodes.push({kind:'raw',rawLine:original});lastTask=null;continue}
      if(protectedLines[index]){nodes.push({kind:'raw',rawLine:original});lastTask=null;continue}
      if(/^[\t ]+\S/.test(original)&&lastTask){lastTask.childLines.push(original.trim());nodes.push({kind:'raw',rawLine:original});continue}
      const parsed=markdown.parseTaskLine(original,section);
      if(parsed){
        if(!parsed.taskID&&(executionLog?.events||[]).some(event=>event.kind!=='cancelled'&&decodedTaskKey(event.taskKey).startsWith(`${dateKey}|task_id:`)))throw error('TASKLINER_AMBIGUOUS_IDENTITY','MarkdownからタスクIDが失われています。既存ログと安全に結び直せないため、JSONを復元するか内容を確認してください。');
        const base=legacyIdentity(parsed);if(!base)throw error('TASKLINER_AMBIGUOUS_IDENTITY','名前のないタスクに安定IDを割り当てられません。');
        const occurrence=occurrences.get(base)||0;occurrences.set(base,occurrence+1);
        const legacyKey=base64URL(`${dateKey}|${base}|${occurrence}`);
        let taskID=String(parsed.taskID||'').toLowerCase();if(taskID&&!UUID.test(taskID))throw error('TASKLINER_INVALID_IDENTITY','既存タスクIDの形式が正しくありません。');
        if(!taskID)taskID=uuid();if(ids.has(taskID))throw error('TASKLINER_INVALID_IDENTITY','同じタスクIDが複数あります。');ids.add(taskID);
        const stableKey=stableTaskKey(taskID,dateKey),aliases=[String(parsed.legacyTaskKey||''),legacyKey].filter(Boolean);
        for(const alias of aliases){if(legacyKeyToStableKey[alias]&&legacyKeyToStableKey[alias]!==stableKey)throw error('TASKLINER_AMBIGUOUS_IDENTITY','既存実行ログのタスク対応が曖昧です。');legacyKeyToStableKey[alias]=stableKey}
        const task={...taskObject(parsed,original,index,[]),id:`task-id-${taskID}`,taskID,legacyTaskKey:parsed.legacyTaskKey||legacyKey};
        const sourceLine=markdown.updateTaskMetadata(original,task);task.sourceLine=sourceLine;task.sourceLineIndex=index;
        tasks.push(task);nodes.push({kind:'task',rawLine:sourceLine,task});lastTask=task;continue;
      }
      nodes.push({kind:'raw',rawLine:original});if(original.trim())lastTask=null;
    }
    const migrated={schemaVersion:CURRENT_SCHEMA_VERSION,dateKey,lineEnding,nodes};
    // Only rekey old events in the returned candidate; callers must include it in
    // the same atomic commit as the new daily document.
    const migratedLog=executionLog&&globalThis.TaskLinerExecutionLog
      ?globalThis.TaskLinerExecutionLog.rekey(executionLog,legacyKeyToStableKey)
      :executionLog||null;
    validate(migrated,dateKey);
    return{document:migrated,markdown:project(migrated),legacyKeyToStableKey,executionLog:migratedLog};
  }
  function project(document){
    validate(document,document?.dateKey);
    return document.nodes.map(node=>node.kind==='raw'?node.rawLine:markdown.renderTaskLine(node.task,node.rawLine)).join(document.lineEnding);
  }
  function appendTask(document,dateKey,sourceTask,executionLog){
    validate(document,dateKey);
    const taskID=String(sourceTask?.taskID||'').toLowerCase();
    if(!UUID.test(taskID)||document.nodes.some(node=>node.kind==='task'&&node.task.taskID===taskID))throw error('TASKLINER_INVALID_IDENTITY','移動するタスクのIDが不正か、移動先に同じIDがあります。');
    const model={...sourceTask,taskID,legacyTaskKey:null,titleMarkdown:String(sourceTask.titleMarkdown??sourceTask.title??''),section:String(sourceTask.section||''),estimateMinutes:Number(sourceTask.estimate)||0,startTime:'',endTime:'',actualMinutes:0,isChecked:false,hasCheckbox:sourceTask.hadCheckbox!==false,status:'todo',completed:false,deferred:false,skipDate:'',repeatId:'',plannedAt:'',carriedFrom:String(sourceTask.carriedFrom||'')};
    const line=markdown.renderTaskLine(model);
    const source=project(document),lastSection=[...document.nodes].reverse().find(node=>node.kind==='raw'&&/^\s*##\s+/.test(node.rawLine))?.rawLine.match(/^\s*##\s+(.+?)\s*$/)?.[1]?.trim()||'',heading=model.section&&model.section!==lastSection?`## ${model.section}${document.lineEnding}`:'';
    const combined=source+(source?document.lineEnding:'')+heading+line+(sourceTask.childLines?.length?document.lineEnding+sourceTask.childLines.map(value=>`  ${String(value).trim()}`).join(document.lineEnding):'');
    const parsed=fromMarkdown(combined,dateKey,executionLog),oldTasks=new Map(document.nodes.filter(node=>node.kind==='task').map(node=>[node.task.taskID,node]));
    const oldRaw=new Map();for(const node of document.nodes)if(node.kind==='raw'){const queue=oldRaw.get(node.rawLine)||[];queue.push(node);oldRaw.set(node.rawLine,queue)}
    const nodes=parsed.document.nodes.map(node=>{
      if(node.kind==='raw'){const old=oldRaw.get(node.rawLine)?.shift();return old?{...old,...node}:node}
      const old=oldTasks.get(node.task.taskID);return old?{...old,...node,task:{...old.task,...node.task}}:node;
    });
    const priorOrder=document.customOrder&&typeof document.customOrder==='object'?document.customOrder:{};
    const liveTaskNodes=nodes.filter(node=>node.kind==='task'&&node.task?.taskID);
    const liveIDs=new Set(liveTaskNodes.map(node=>String(node.task.taskID)));
    const taskIDs=(Array.isArray(priorOrder.taskIDs)?priorOrder.taskIDs.map(String).filter(id=>liveIDs.has(id)):[]);
    for(const node of liveTaskNodes){const id=String(node.task.taskID);if(!taskIDs.includes(id))taskIDs.push(id)}
    const sectionByTaskID=Object.fromEntries(liveTaskNodes.map(node=>[String(node.task.taskID),String(node.task.section||'タスク')]));
    const customOrder={...priorOrder,taskIDs,sectionByTaskID};
    const next={...document,...parsed.document,nodes,customOrder};validate(next,dateKey);
    return{document:next,markdown:project(next),executionLog:parsed.executionLog||executionLog||null};
  }
  return{CURRENT_SCHEMA_VERSION,decode,encode,validate,fromMarkdown,project,appendTask,stableTaskKey,legacyIdentity,validDateKey};
});
