(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TaskLinerExecutionLog=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const SCHEMA_VERSION=1;
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const KINDS=new Set(['started','ended','interrupted','cancelled']);
  function error(code,message){const result=new Error(message);result.code=code;return result}
  function validDateKey(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return false;const date=new Date(`${value}T00:00:00.000Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value}
  function uuid(){
    if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID().toLowerCase();
    if(!globalThis.crypto?.getRandomValues)throw error('TASKLINER_UUID_UNAVAILABLE','安全なUUIDを生成できません。');
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    return[...bytes].map((byte,index)=>`${[4,6,8,10].includes(index)?'-':''}${byte.toString(16).padStart(2,'0')}`).join('');
  }
  function iso8601(value=new Date()){
    const date=value instanceof Date?value:new Date(value);if(!Number.isFinite(date.getTime()))throw error('TASKLINER_INVALID_LOG','実行ログの日時が正しくありません。');
    return date.toISOString().replace(/\.\d{3}Z$/,'Z');
  }
  function validate(log,dateKey){
    if(!log||typeof log!=='object'||Array.isArray(log)||log.schemaVersion!==SCHEMA_VERSION||log.dateKey!==dateKey||!validDateKey(dateKey)||!Array.isArray(log.events))throw error('TASKLINER_INVALID_LOG','実行ログの形式または日付が正しくありません。元データは保持しています。');
    const eventIDs=new Set();
    for(const event of log.events){
      if(!event||typeof event!=='object'||!UUID.test(event.eventID||'')||!UUID.test(event.operationID||'')||event.dateKey!==dateKey||typeof event.taskKey!=='string'||typeof event.taskTitleSnapshot!=='string'||!KINDS.has(event.kind)||!Number.isFinite(Date.parse(event.occurredAt))||eventIDs.has(event.eventID.toLowerCase()))throw error('TASKLINER_INVALID_LOG','実行ログの項目を安全に読み取れません。');
      eventIDs.add(event.eventID.toLowerCase());
      if(event.kind==='cancelled'){
        if(!UUID.test(event.revertsOperationID||'')||event.stateAfter!==undefined&&event.stateAfter!==null)throw error('TASKLINER_INVALID_LOG','取消イベントの形式が正しくありません。');
      }else{
        const state=event.stateAfter;
        if(event.revertsOperationID!==undefined&&event.revertsOperationID!==null||!state||typeof state!=='object'||typeof state.isChecked!=='boolean'||typeof state.isDeferred!=='boolean'||typeof state.startTime!=='string'||typeof state.endTime!=='string'||!Number.isInteger(state.actualMinutes))throw error('TASKLINER_INVALID_LOG','実行状態の形式が正しくありません。');
      }
    }
    return log;
  }
  function decode(text,dateKey){let log;try{log=JSON.parse(String(text||''))}catch{throw error('TASKLINER_INVALID_LOG','実行ログJSONを解析できません。既存ログは保持しています。')}return validate(log,dateKey)}
  function sorted(value){if(Array.isArray(value))return value.map(sorted);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])]));return value}
  function encode(log){validate(log,log?.dateKey);return JSON.stringify(sorted(log),null,2)+'\n'}
  function taskID(task){return String(task?.taskID||'').toLowerCase()}
  function taskKey(task,dateKey){const id=taskID(task);if(!UUID.test(id)||!validDateKey(dateKey))throw error('TASKLINER_INVALID_IDENTITY','実行ログを結び付けるタスクIDがありません。');return btoa(String.fromCharCode(...new TextEncoder().encode(`${dateKey}|task_id:${id}|0`))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
  function stateOf(task){return{isChecked:!!task.isChecked,isDeferred:task.status==='deferred'||!!task.deferred,startTime:String(task.startTime??task.start??''),endTime:String(task.endTime??task.end??''),actualMinutes:Number(task.actualMinutes??task.actualMin)||0}}
  function sameState(left,right){return Boolean(left&&right)&&left.isChecked===right.isChecked&&left.isDeferred===right.isDeferred&&left.startTime===right.startTime&&left.endTime===right.endTime&&left.actualMinutes===right.actualMinutes}
  function appendTransitions(log,transitions,dateKey,occurredAt=new Date()){
    validate(log,dateKey);if(!Array.isArray(transitions)||!transitions.length)return{...log,events:[...log.events]};
    const timestamp=iso8601(occurredAt),operationID=uuid(),events=[...log.events];
    for(const transition of transitions){
      const {before,after}=transition||{};if(!after||sameState(stateOf(before||{}),stateOf(after)))continue;
      const state=stateOf(after),previous=stateOf(before||{});
      const kind=transition.kind||(state.startTime&&!state.endTime&&!state.isChecked?'started':state.isChecked||state.endTime||previous.isChecked!==state.isChecked?'ended':null);
      if(!kind)continue;
      if(!['started','ended','interrupted'].includes(kind))throw error('TASKLINER_INVALID_LOG','実行イベントの種類が正しくありません。');
      events.push({eventID:uuid(),operationID,dateKey,taskKey:taskKey(after,dateKey),taskTitleSnapshot:String(after.title||''),kind,occurredAt:timestamp,stateAfter:state});
    }
    const next={...log,events};return validate(next,dateKey);
  }
  function cancelOperations(log,operationIDs,dateKey,occurredAt=new Date()){
    validate(log,dateKey);const cancelled=new Set(log.events.filter(event=>event.kind==='cancelled').map(event=>event.revertsOperationID));
    const existing=new Set(log.events.map(event=>event.operationID)),targets=[...new Set(operationIDs||[])].filter(id=>UUID.test(id)&&existing.has(id)&&!cancelled.has(id));
    if(!targets.length)return{...log,events:[...log.events]};
    const timestamp=iso8601(occurredAt),events=[...log.events],operationID=uuid();
    for(const revertsOperationID of targets)events.push({eventID:uuid(),operationID,dateKey,taskKey:'',taskTitleSnapshot:'',kind:'cancelled',occurredAt:timestamp,revertsOperationID});
    return validate({...log,events},dateKey);
  }
  function rekey(log,mapping){
    validate(log,log?.dateKey);const events=log.events.map(event=>event.kind==='cancelled'?event:{...event,taskKey:mapping[event.taskKey]||event.taskKey});
    return validate({...log,events},log.dateKey);
  }
  function rekeyAgainstTasks(log,tasks,dateKey){
    validate(log,dateKey);
    const byTitle=new Map();
    for(const task of tasks||[]){
      if(!task||!UUID.test(task.taskID||''))continue;
      const title=String(task.title||'').normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
      if(!title)continue;
      const key=taskKey(task,dateKey);
      byTitle.set(title,byTitle.has(title)?null:key);
    }
    const events=log.events.map(event=>{
      if(event.kind==='cancelled')return event;
      const title=String(event.taskTitleSnapshot||'').normalize('NFC').split(/\s+/u).filter(Boolean).join(' ');
      const canonical=byTitle.get(title);
      return canonical?{...event,taskKey:canonical}:event;
    });
    return validate({...log,events},dateKey);
  }
  function merge(remote,local,dateKey){
    validate(remote,dateKey);validate(local,dateKey);
    const events=new Map();
    for(const event of [...remote.events,...local.events]){
      const key=event.eventID.toLowerCase(),existing=events.get(key);
      if(existing&&!sameJSON(existing,event))throw error('TASKLINER_LOG_CONFLICT','同じイベントIDに異なる実行ログがありました。両方の内容を保持するため、統合を停止しました。');
      if(!existing)events.set(key,event);
    }
    const reserved=new Set(['schemaVersion','dateKey','events']),opaque={};
    for(const key of new Set([...Object.keys(remote),...Object.keys(local)])){
      if(reserved.has(key))continue;
      const inRemote=Object.prototype.hasOwnProperty.call(remote,key),inLocal=Object.prototype.hasOwnProperty.call(local,key);
      if(inRemote&&inLocal&&!sameJSON(remote[key],local[key]))throw error('TASKLINER_LOG_CONFLICT',`実行ログの追加属性「${key}」が両側で異なります。元データを保ったまま統合を停止しました。`);
      opaque[key]=inLocal?local[key]:remote[key];
    }
    return validate({...opaque,schemaVersion:SCHEMA_VERSION,dateKey,events:[...events.values()]},dateKey);
  }
  function sameJSON(left,right){return JSON.stringify(sorted(left))===JSON.stringify(sorted(right))}
  function empty(dateKey){if(!validDateKey(dateKey))throw error('TASKLINER_INVALID_DATE','日付が正しくありません。');return{schemaVersion:SCHEMA_VERSION,dateKey,events:[]}}
  return{SCHEMA_VERSION,decode,encode,validate,empty,appendTransitions,cancelOperations,rekey,rekeyAgainstTasks,merge,taskKey,stateOf,iso8601};
});
