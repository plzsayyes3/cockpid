const {test}=require('node:test');
const assert=require('node:assert/strict');
const Log=require('./execution-log.js');
const DATE='2026-12-10';
const task={taskID:'12345678-1234-4234-8234-123456789abc',title:'作業',isChecked:false,status:'todo',startTime:'',endTime:'',actualMinutes:0};

test('task keys match the native date plus stable UUID identity format',()=>{
  const key=Log.taskKey(task,DATE),decoded=Buffer.from(key.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString();
  assert.equal(decoded,`${DATE}|task_id:${task.taskID}|0`);
});

test('state transitions, cancellation and opaque fields survive log round-trip',()=>{
  const started={...task,status:'running',startTime:'10:00'},ended={...started,isChecked:true,status:'completed',endTime:'10:25',actualMinutes:25};
  let log=Log.appendTransitions(Log.empty(DATE),[{before:task,after:started}],DATE,new Date('2026-12-10T01:00:00Z'));
  log=Log.appendTransitions(log,[{before:started,after:ended}],DATE,new Date('2026-12-10T01:25:00Z'));
  log.extraNativeField={preserved:true};
  const first=log.events[0],cancelled=Log.cancelOperations(log,[first.operationID],DATE,new Date('2026-12-10T01:30:00Z'));
  const roundTrip=Log.decode(Log.encode(cancelled),DATE);
  assert.equal(roundTrip.events.length,3);
  assert.equal(roundTrip.events[0].taskKey,Log.taskKey(task,DATE));
  assert.equal(roundTrip.events[2].revertsOperationID,first.operationID);
  assert.deepEqual(roundTrip.extraNativeField,{preserved:true});
});

test('rekey changes only the matching task key and preserves event IDs and snapshots',()=>{
  const log=Log.appendTransitions(Log.empty(DATE),[{before:task,after:{...task,status:'running',startTime:'10:00'}}],DATE,new Date('2026-12-10T01:00:00Z'));
  const event=log.events[0],nextKey='legacy-to-stable',rewritten=Log.rekey(log,{[event.taskKey]:nextKey});
  assert.equal(rewritten.events[0].taskKey,nextKey);
  for(const field of ['eventID','operationID','occurredAt','taskTitleSnapshot','kind','stateAfter'])assert.deepEqual(rewritten.events[0][field],event[field]);
});

test('invalid duplicate event IDs and wrong-day logs are rejected without mutation',()=>{
  const log=Log.appendTransitions(Log.empty(DATE),[{before:task,after:{...task,status:'running',startTime:'10:00'}}],DATE);
  const duplicate={...log,events:[...log.events,structuredClone(log.events[0])]};
  assert.throws(()=>Log.validate(duplicate,DATE),{code:'TASKLINER_INVALID_LOG'});
  assert.throws(()=>Log.validate(log,'2026-12-11'),{code:'TASKLINER_INVALID_LOG'});
  assert.equal(log.events.length,1);
});

test('log merge preserves flattened Swift Codable fields and unions distinct events',()=>{
  const other={...task,taskID:'22345678-1234-4234-8234-123456789abc',title:'別作業'};
  const remoteBase=Log.appendTransitions(Log.empty(DATE),[{before:task,after:{...task,status:'running',startTime:'10:00'}}],DATE,new Date('2026-12-10T01:00:00Z'));
  const localBase=Log.appendTransitions(Log.empty(DATE),[{before:other,after:{...other,status:'running',startTime:'10:05'}}],DATE,new Date('2026-12-10T01:05:00Z'));
  const merged=Log.merge({...remoteBase,remoteOpaque:{a:1}},{...localBase,localOpaque:{b:2}},DATE);
  assert.equal(merged.events.length,2);
  assert.deepEqual(merged.remoteOpaque,{a:1});
  assert.deepEqual(merged.localOpaque,{b:2});
  assert.equal('additionalJSONFields' in merged,false);
  assert.deepEqual(Log.decode(Log.encode(merged),DATE),merged);
});

test('log merge rejects conflicting opaque values and changed content under the same event ID',()=>{
  const log=Log.empty(DATE),remote={...log,opaque:'remote'},local={...log,opaque:'local'};
  assert.throws(()=>Log.merge(remote,local,DATE),{code:'TASKLINER_LOG_CONFLICT'});
  const withEvent=Log.appendTransitions(log,[{before:task,after:{...task,status:'running',startTime:'10:00'}}],DATE);
  const altered=structuredClone(withEvent);altered.events[0].taskTitleSnapshot='別名';
  assert.throws(()=>Log.merge(withEvent,altered,DATE),{code:'TASKLINER_LOG_CONFLICT'});
});

test('stale task keys are reattached by a unique immutable title snapshot',()=>{
  const stale={...Log.empty(DATE),events:[{eventID:'00000000-0000-4000-8000-000000000011',operationID:'00000000-0000-4000-8000-000000000012',dateKey:DATE,taskKey:'stale-key',taskTitleSnapshot:'  Sample   task ',kind:'started',occurredAt:'2026-12-10T01:00:00Z',stateAfter:{isChecked:false,isDeferred:false,startTime:'10:00',endTime:'',actualMinutes:0}}]};
  const task={taskID:'00000000-0000-4000-8000-000000000013',title:'Sample task'};
  const result=Log.rekeyAgainstTasks(stale,[task],DATE);
  assert.equal(result.events[0].taskKey,Log.taskKey(task,DATE));
});

test('duplicate task titles remain unmapped instead of guessing a task identity',()=>{
  const stale={...Log.empty(DATE),events:[{eventID:'00000000-0000-4000-8000-000000000021',operationID:'00000000-0000-4000-8000-000000000022',dateKey:DATE,taskKey:'stale-key',taskTitleSnapshot:'Same title',kind:'started',occurredAt:'2026-12-10T01:00:00Z',stateAfter:{isChecked:false,isDeferred:false,startTime:'10:00',endTime:'',actualMinutes:0}}]};
  const tasks=[{taskID:'00000000-0000-4000-8000-000000000023',title:'Same title'},{taskID:'00000000-0000-4000-8000-000000000024',title:'Same title'}];
  const result=Log.rekeyAgainstTasks(stale,tasks,DATE);
  assert.equal(result.events[0].taskKey,'stale-key');
});
