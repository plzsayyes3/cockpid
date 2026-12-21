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
test('status strip stays truthful before verification and prioritizes unsent changes',async()=>{
 const {syncStatusView}=await load();
 assert.deepEqual(syncStatusView(),{tone:'idle',label:'未確認 · Pull待ち'});
 assert.deepEqual(syncStatusView({state:'saved',verified:false}),{tone:'idle',label:'未確認 · Pull待ち'});
 assert.deepEqual(syncStatusView({verified:true}),{tone:'current',label:'同期済み · 最新確認済み'});
 assert.deepEqual(syncStatusView({verified:true,dirty:true,count:18}),{tone:'pending',label:'未同期の変更 18件'});
 assert.deepEqual(syncStatusView({dirty:true,count:0}),{tone:'pending',label:'未同期の変更 1件'});
});
test('status strip shows active transfer even during a previous conflict, then displays unresolved conflict or error',async()=>{
 const {syncStatusView}=await load();
 assert.deepEqual(syncStatusView({state:'conflict',dirty:true,count:4,working:'読込中…'}),{tone:'busy',label:'読込中… · 未同期の変更 4件'});
 assert.deepEqual(syncStatusView({dirty:true,count:2,working:'同期中…'}),{tone:'busy',label:'同期中… · 未同期の変更 2件'});
 assert.deepEqual(syncStatusView({state:'conflict',dirty:true,count:4}),{tone:'alert',label:'競合あり · 未同期の変更 4件'});
 assert.deepEqual(syncStatusView({verified:true,error:true}),{tone:'alert',label:'同期エラー'});
});
test('status row is always present outside the scrolling task list and has detail access',async()=>{
 const {default:markup}=await import('./view-markup.mjs');
 assert.match(markup,/<div class="tl-scroll"><div id="tlAppContent"><\/div><\/div>\s*<button id="tlStatusBar"[^>]*data-tone="idle"/);
 assert.doesNotMatch(markup,/<button id="tlStatusBar"[^>]*\bhidden\b/);
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'controller.mjs'),'utf8');
 assert.match(source,/pullBusy=true;refreshStatus\(\);try/);
 assert.match(source,/finally\{pullBusy=false;refreshStatus\(\)/);
 assert.match(source,/tlStatusBar'\)\.onclick=\(\)=>\{\$\('tlStatusDialog'\)\.showModal\(\)\}/);
});
