const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('./view-logic.mjs');
const stateOf=t=>t.state;
test('next task scans after the running task then wraps, excluding completed and deferred',async()=>{
 const {nextTodo}=await load();
 const tasks=[{id:'first',state:'todo'},{id:'running',state:'running'},{id:'done',state:'done'},{id:'deferred',state:'deferred'},{id:'next',state:'todo'}];
 assert.equal(nextTodo(tasks,'running',stateOf).id,'next');
 assert.equal(nextTodo(tasks.slice(0,-1),'running',stateOf).id,'first');
 assert.equal(nextTodo(tasks.slice(1,-1),'running',stateOf),null);
});
test('display sorting does not mutate custom order or document nodes',async()=>{
 const {orderedTasks}=await load(),items=[{id:'a',clock:2},{id:'b',clock:1}],nodes=[{type:'task',id:'b'},{type:'task',id:'a'}];
 assert.deepEqual(orderedTasks(items,nodes,'markdown').map(t=>t.id),['b','a']);
 assert.deepEqual(orderedTasks(items,nodes,'execution',t=>t.clock).map(t=>t.id),['b','a']);
 assert.deepEqual(items.map(t=>t.id),['a','b']);
});
test('estimated end uses JST operational date and handles midnight',async()=>{
 const {estimatedEnd}=await load(),{shiftDate}=require('./taskliner-date.js');
 assert.equal(estimatedEnd('2026-12-20','23:50',20,4,shiftDate).toISOString(),'2026-12-20T15:10:00.000Z');
 assert.equal(estimatedEnd('2026-12-20','02:00',30,4,shiftDate).toISOString(),'2026-12-20T17:30:00.000Z');
 assert.equal(estimatedEnd('2026-12-20','02:00',0,4,shiftDate),null);
});
test('end commits before starting; failed end or changed target never starts',async()=>{
 const {finishThenStart}=await load(),calls=[];
 await assert.rejects(finishThenStart({finish:()=>calls.push('end'),commit:async()=>{calls.push('commit');throw Error('offline')},canStart:()=>true,start:()=>calls.push('start')}));
 assert.deepEqual(calls,['end','commit']);
 calls.length=0;
 assert.equal(await finishThenStart({finish:()=>calls.push('end'),commit:async()=>{calls.push('commit');return true},canStart:()=>false,start:()=>calls.push('start')}),false);
 assert.deepEqual(calls,['end','commit']);
 calls.length=0;
 assert.equal(await finishThenStart({finish:()=>calls.push('end'),commit:async()=>{calls.push('commit');return true},canStart:()=>true,start:()=>calls.push('start')}),true);
 assert.deepEqual(calls,['end','commit','start','commit']);
});
test('pending canonical draft and comparison base survive a new instance, scoped by date and target',async()=>{
 const {draftStorage}=await load(),data=new Map();
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 let config={repo:'owner/notebook',branch:'main',folder:'09_taskchute'};
 const date='2026-12-20',pending={date,document:{nodes:[{kind:'task'}]},log:{events:[{kind:'ended'}]},base:{headSHA:'original'},count:2};
 draftStorage(storage,()=>config).write(date,pending);
 assert.deepEqual(draftStorage(storage,()=>config).read(date),pending);
 assert.equal(draftStorage(storage,()=>config).read('2026-12-21'),null);
 config={...config,branch:'other'};
 assert.equal(draftStorage(storage,()=>config).read(date),null);
 config={...config,branch:'main'};
 draftStorage(storage,()=>config).clear(date);
 assert.equal(draftStorage(storage,()=>config).read(date),null);
});
test('sync status distinguishes pending, sending, confirmed, and unverified data',async()=>{
 const {syncStatusView}=await load();
 assert.deepEqual(syncStatusView({dirty:true,count:2}),{tone:'pending',label:'未同期の変更 2件'});
 assert.equal(syncStatusView({dirty:true,count:1,working:'GitHubへ送信中…'}).tone,'busy');
 assert.equal(syncStatusView({verified:true}).label,'同期済み · 最新確認済み');
 assert.equal(syncStatusView({}).label,'未確認 · Pull待ち');
});
