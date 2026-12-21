const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createBackup,latest,targetKey}=require('./recovery.js');
function fakeStorage(){
  const values=new Map();
  return {
    values,
    getItem:key=>values.get(key)??null,
    setItem:(key,val)=>values.set(key,String(val)),
    removeItem:key=>values.delete(key)
  };
}
const base={repo:'plzsayyes3/mynotebook',branch:'main',folder:'09_taskchute',date:'2026-11-15'};
test('recovery backups preserve the full Markdown and do not modify task or token keys',()=>{
  const storage=fakeStorage();
  storage.setItem('taskliner_github_sync_token_v1','secret');
  storage.setItem('taskliner_taskchute_line_v1:2026-11-15','local tasks');
  const saved=createBackup(storage,{...base,markdown:'## Notes\n\n- [ ] 日本語\n  child note'});
  assert.equal(latest(storage,base).markdown,saved.markdown);
  assert.equal(storage.getItem('taskliner_github_sync_token_v1'),'secret');
  assert.equal(storage.getItem('taskliner_taskchute_line_v1:2026-11-15'),'local tasks');
  assert.ok(targetKey(base).includes('09_taskchute/2026-11-15.md'));
});
test('backups are separate for each repo/branch/date and keep history',()=>{
  const storage=fakeStorage();
  const previous=createBackup(storage,{...base,markdown:'first'});
  const current=createBackup(storage,{...base,markdown:'second'});
  createBackup(storage,{...base,date:'2026-11-14',markdown:'other day'});
  createBackup(storage,{...base,branch:'testing',markdown:'other branch'});
  assert.notEqual(previous.id,current.id);
  assert.equal(latest(storage,base).markdown,'second');
  assert.equal(latest(storage,{...base,branch:'testing'}).markdown,'other branch');
  assert.equal(latest(storage,{...base,date:'2026-11-14'}).markdown,'other day');
  assert.equal(latest(storage,{...base,repo:'other/repo'}),null);
  assert.ok(storage.values.has('taskliner_recovery_backup_v1:'+previous.id),'historical backup retained');
});
test('failed backup write aborts cleanly and keeps index unchanged',()=>{
  const storage=fakeStorage();
  const normalSet=storage.setItem;
  storage.setItem=(key,value)=>{
    if(key==='taskliner_recovery_backups_v1')throw new Error('quota exceeded');
    normalSet(key,value);
  };
  assert.throws(()=>createBackup(storage,{...base,markdown:'keep me'}),/quota exceeded/);
  assert.equal(storage.getItem('taskliner_recovery_backups_v1'),null);
  assert.equal([...storage.values.keys()].filter(key=>key.startsWith('taskliner_recovery_backup_v1:')).length,0);
});

test('force Pull recovery stores a complete canonical draft, execution log and comparison base',()=>{
  const storage=fakeStorage(),document={schemaVersion:1,nodes:[{kind:'task',task:{taskID:'one'}}]},log={events:[{kind:'started',eventID:'one'}]},baseBundle={headSHA:'previous'};
  createBackup(storage,{...base,markdown:'- [/] A',document,log,base:baseBundle});
  const restored=latest(storage,base);
  assert.deepEqual(restored.document,document);
  assert.deepEqual(restored.log,log);
  assert.deepEqual(restored.base,baseBundle);
});
test('conflict choice opens after explicit Pull and force Pull does not write to GitHub',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'controller.mjs'),'utf8');
  assert.match(source,/tlChooseReload'\)\.hidden=false/);
  assert.match(source,/tlPull'\)\.onclick=perform\(async\(\)=>\{if\(selectedDataMode==='v2'\)\{await syncV2\(false\);return\}await pull\(\);if\(reconciliation/);
  assert.match(source,/discardLocal:true/);
  assert.match(source,/if\(!discardLocal&&\(needsMigration\|\|projectionMismatch\)\)/);
  assert.match(source,/if\(discardLocal\)\{\s*const exported=app.exportDailyDocument\(\);\s*recovery.createBackup/);
  assert.ok(source.indexOf('recovery.createBackup(storage,{...recoverySource(date),markdown:before') < source.indexOf('suppressDirty=true;try{app.importDailyDocument(documentValue,log)'));
  assert.match(source,/if\(discardLocal\)\{drafts\(\).clear\(date\);clearManualSyncHold\(date\)\}/);
});

const {sameDayRevision,replaceRemoteDay}=require('./recovery.js');
function bundle(headSHA='head',logSHA='log'){
  return {dateKey:base.date,headSHA,files:Object.fromEntries(['json','markdown','log'].map(name=>[name,{path:name,sha:name==='log'?logSHA:name,text:name}]))};
}
test('force Sync allows unrelated HEAD changes but requires every reviewed file SHA',()=>{
  assert.equal(sameDayRevision(bundle(),bundle('new-head')),true);
  assert.equal(sameDayRevision(bundle(),bundle('new-head','new-log')),false);
  assert.equal(sameDayRevision(bundle(),{...bundle(),dateKey:'2026-11-16'}),false);
});
test('force Sync backs up first and writes only the selected day with all three SHA guards',async()=>{
  const operations=[],payload={dateKey:base.date,document:'local-json',markdown:'local-md',log:'local-log'};
  const result=await replaceRemoteDay({reviewed:bundle(),current:bundle('latest'),payload,
    backup:()=>operations.push('backup'),
    commit:day=>{operations.push('commit');assert.deepEqual(day,{...payload,expectedHead:'latest',expectedSHAs:{json:'json',markdown:'markdown',log:'log'},changedLog:true});return 'saved'}});
  assert.equal(result,'saved');assert.deepEqual(operations,['backup','commit']);
});
test('force Sync refuses a newly changed remote log before backup or commit',async()=>{
  await assert.rejects(replaceRemoteDay({reviewed:bundle(),current:bundle('latest','new-log'),payload:{dateKey:base.date},backup:()=>assert.fail('backup'),commit:()=>assert.fail('commit')}),{code:'TASKLINER_SAVE_CONFLICT'});
});
test('force Sync never writes remotely if backup storage fails',async()=>{
  await assert.rejects(replaceRemoteDay({reviewed:bundle(),current:bundle(),payload:{dateKey:base.date},backup:()=>{throw Error('quota exceeded')},commit:()=>assert.fail('commit')}),/quota exceeded/);
});
test('force Sync propagates a commit race failure without reporting success',async()=>{
  let backedUp=false;
  await assert.rejects(replaceRemoteDay({reviewed:bundle(),current:bundle(),payload:{dateKey:base.date},backup:()=>{backedUp=true},commit:()=>{throw Object.assign(Error('race'),{code:'TASKLINER_SAVE_CONFLICT'})}}),{code:'TASKLINER_SAVE_CONFLICT'});
  assert.equal(backedUp,true);
});
test('the local conflict choice launches force Sync rather than the merge or hold action',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'controller.mjs'),'utf8');
  assert.match(source,/端末版を残す（強制Sync）/);
  assert.match(source,/tlChooseJSON'\)\.onclick=perform\(async\(\)=>\{[^\n]*await forceLocalDraftAgainstLatest\(\)/);
  assert.match(source,/if\(!window.confirm\([^\n]*上書きしますか/);
  assert.match(source,/await recovery.replaceRemoteDay/);
  assert.match(source,/tlForceSave'\)\.onclick=perform\(async\(\)=>\{\s*if\(window.confirm[^\n]*await saveLocalDraftAgainstLatest/);
});
