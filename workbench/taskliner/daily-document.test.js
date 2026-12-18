const {test}=require('node:test');
const assert=require('node:assert/strict');
require('./execution-log.js');
const Daily=require('./daily-document.js');
const Log=require('./execution-log.js');

test('Markdown migration creates stable IDs and round-trips JSON and its Markdown projection',()=>{
  const date='2026-12-10',markdown='## 7-9\n- [ ] 🔔 通知 (15m) <!-- tl:repeat_notification=1 repeat_notification_at=08%3A30 -->\n  メモ本文\n\n自由記述\n';
  const migrated=Daily.fromMarkdown(markdown,date,Log.empty(date));
  const task=migrated.document.nodes.find(node=>node.kind==='task').task;
  assert.match(task.taskID,/^[0-9a-f-]{36}$/);
  assert.equal(task.repeatNotificationEnabled,true);
  assert.equal(task.repeatNotificationAt,'08:30');
  assert.equal(migrated.markdown,Daily.project(migrated.document));
  const decoded=Daily.decode(Daily.encode(migrated.document),date);
  assert.equal(Daily.project(decoded),markdown.replace('<!-- tl:repeat_notification=1 repeat_notification_at=08%3A30 -->','<!-- tl:repeat_notification=1 repeat_notification_at=08%3A30 task_id='+task.taskID+' legacy_task_key='+encodeURIComponent(task.legacyTaskKey).replace(/%/g,'%25')+' -->'));
});

test('JSON round-trip retains opaque fields and rejects wrong dates or duplicate task IDs',()=>{
  const date='2026-12-10',migrated=Daily.fromMarkdown('- [ ] A (5m)\n- [ ] B (5m)',date,Log.empty(date));
  migrated.document.additionalNativeField={keep:[1,2]};
  migrated.document.nodes[0].task.repeatNotificationCustom='keep-me';
  const roundTrip=Daily.decode(Daily.encode(migrated.document),date);
  assert.deepEqual(roundTrip.additionalNativeField,{keep:[1,2]});
  assert.equal(roundTrip.nodes[0].task.repeatNotificationCustom,'keep-me');
  assert.throws(()=>Daily.decode(Daily.encode(roundTrip),'2026-12-11'),{code:'TASKLINER_INVALID_DOCUMENT'});
  const duplicate=structuredClone(roundTrip);duplicate.nodes[1]={...duplicate.nodes[0],task:{...duplicate.nodes[0].task,sourceLineIndex:1}};
  assert.throws(()=>Daily.validate(duplicate,date),{code:'TASKLINER_INVALID_IDENTITY'});
});

test('Markdown and JSON preserve line endings and refuse missing IDs when logs exist',()=>{
  const date='2026-12-10',converted=Daily.fromMarkdown('## 9-19\r\n- [ ] A (5m)\r\n',date,Log.empty(date));
  assert.equal(converted.document.lineEnding,'\r\n');
  assert.equal(Daily.project(Daily.decode(Daily.encode(converted.document),date)),converted.markdown);
  const withLogs={...Log.empty(date),events:[{eventID:'00000000-0000-4000-8000-000000000001',operationID:'00000000-0000-4000-8000-000000000002',dateKey:date,taskKey:Buffer.from(`${date}|task_id:00000000-0000-4000-8000-000000000099|0`).toString('base64url'),taskTitleSnapshot:'A',kind:'started',occurredAt:'2026-12-10T01:00:00Z',stateAfter:{isChecked:false,isDeferred:false,startTime:'10:00',endTime:'',actualMinutes:0}}]};
  assert.throws(()=>Daily.fromMarkdown('- [ ] A (5m)',date,withLogs),{code:'TASKLINER_AMBIGUOUS_IDENTITY'});
});
