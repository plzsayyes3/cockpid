import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRepositoryV2 } from './local-repository-v2.js';
import { createDailySessionV2 } from './daily-session-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';
import { encodeSettingsV2, decodeSettingsV2 } from './settings-v2.js';
import { defaultSectionsV2, migrateTimeSectionsSettingsV2 } from './section-timing-v2.js';

const date = '2026-12-21', paths = dailyV2Paths(date);
const sectionID = '2a83dd00-40d6-45e5-99d3-0ded2e221673';
const first = '2a83dd00-40d6-45e5-99d3-0ded2e221674', second = '2a83dd00-40d6-45e5-99d3-0ded2e221675';
const task = (taskID, title, orderKey) => ({ taskID, title, orderKey, sectionID, estimateMinutes: 5, status: 'todo' });
const bundle = { [paths.daily]: { text: JSON.stringify({schemaVersion:2,operationalDate:date,tasks:[task(first,'first','a'),task(second,'second','b')]}) }, [paths.log]: {text:JSON.stringify({schemaVersion:2,operationalDate:date,events:[]})} };
const localStore = () => {
  const map = new Map();
  return { get: async key => structuredClone(map.get(key)), list: async prefix => structuredClone([...map].filter(([key]) => key.startsWith(prefix))), compareAndSet: async (key, rev, next) => { if ((map.get(key)?.revision ?? null) !== rev) return false; map.set(key,structuredClone(next)); return true; } };
};
function fixture({missing=false}={}){
  let calls=0, head='remote-1', remoteFiles=missing?{}:structuredClone(bundle), offline=false, beforeCommit;
  const map=new Map(), storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
  const remote={readFiles:async()=>{calls++;if(offline)throw Error('offline');return{headSHA:head,files:structuredClone(remoteFiles)}},commitV2Changes:async({expectedHead,files})=>{calls++;if(offline)throw Error('offline');assert.equal(expectedHead,head);if(beforeCommit)await beforeCommit();for(const [path,text] of Object.entries(files))remoteFiles[path]={text};head=crypto.randomUUID();return{commitSHA:head}}};
  const store=localStore(), open=()=>createLocalRepositoryV2({remote,store,namespace:'repo/main'}), session=repository=>createDailySessionV2({repository,storage,now:()=>new Date('2026-12-21T01:00:00Z')});
  return {open,session,calls:()=>calls,offline:value=>offline=value,remoteDaily:()=>JSON.parse(remoteFiles[paths.daily].text),remoteLog:()=>JSON.parse(remoteFiles[paths.log].text),editRemote:fn=>{const daily=JSON.parse(remoteFiles[paths.daily].text);fn(daily);remoteFiles[paths.daily]={text:JSON.stringify(daily)};head=crypto.randomUUID()},beforeCommit:fn=>beforeCommit=fn};
}

test('offline edits and execution survive a new session, with zero remote calls until sync',async()=>{
  const f=fixture(), repo=f.open(), session=f.session(repo);await session.load(date);const baseline=f.calls();f.offline(true);
  await session.update(date,first,{title:'local'});assert.equal((await session.perform(date,first,'started')).status,'saved');assert.equal((await session.perform(date,first,'completed')).status,'saved');
  const reopened=f.open(), s=f.session(reopened);await s.load(date);assert.equal(s.current().daily.tasks[0].status,'completed');assert.equal(s.current().executionLog.events.length,2);assert.equal(f.calls(),baseline);assert.equal((await reopened.status(date)).count,1);
  await assert.rejects(reopened.sync(date),/offline/);assert.equal((await reopened.status(date)).count,1);f.offline(false);await reopened.sync(date);assert.equal(f.remoteDaily().tasks[0].title,'local');assert.equal(f.remoteLog().events.length,2);assert.equal((await reopened.status(date)).count,0);
});

test('different tasks merge; conflicting edits keep both remote and local values',async()=>{
  const f=fixture(), repo=f.open(), s=f.session(repo);await s.load(date);await s.update(date,first,{title:'local'});f.editRemote(d=>d.tasks[1].title='remote');await repo.sync(date);assert.deepEqual(f.remoteDaily().tasks.map(t=>t.title),['local','remote']);
  await s.load(date);await s.update(date,first,{title:'local again'});f.editRemote(d=>d.tasks[0].title='remote again');await assert.rejects(repo.sync(date),/競合/);assert.equal(f.remoteDaily().tasks[0].title,'remote again');await s.load(date);assert.equal(s.current().daily.tasks[0].title,'local again');assert.equal((await repo.status(date)).count,1);
});

test('edits during upload survive and are sent on the following sync',async()=>{
  const f=fixture(), repo=f.open(), s=f.session(repo);await s.load(date);await s.update(date,first,{title:'first edit'});f.beforeCommit(async()=>{f.beforeCommit(undefined);await s.update(date,first,{title:'second edit'})});await repo.sync(date);assert.equal(f.remoteDaily().tasks[0].title,'first edit');await s.load(date);assert.equal(s.current().daily.tasks[0].title,'second edit');assert.equal((await repo.status(date)).count,1);await repo.sync(date);assert.equal(f.remoteDaily().tasks[0].title,'second edit');assert.equal((await repo.status(date)).count,0);
});

test('simultaneous starts on different devices are stopped before upload',async()=>{
  const f=fixture(), repo=f.open(), s=f.session(repo);await s.load(date);await s.perform(date,first,'started');f.editRemote(d=>Object.assign(d.tasks[1],{status:'running',activeExecutionID:crypto.randomUUID(),startedAt:'2026-12-21T01:00:00Z'}));await assert.rejects(repo.sync(date),/競合/);assert.equal((await repo.status(date)).count,1);
});

test('undo restores both task and execution log even after sync',async()=>{
  const f=fixture(), repo=f.open(), session=f.session(repo);await session.load(date);
  await session.perform(date,first,'started');const before=session.current();
  await session.perform(date,first,'completed');await session.perform(date,second,'started');const after=session.current();
  await repo.sync(date);await session.load(date);
  await session.undo(date,before,after);await repo.sync(date);
  assert.equal(f.remoteDaily().tasks[0].status,'running');
  assert.equal(f.remoteDaily().tasks[1].status,'todo');
  assert.equal(f.remoteLog().events.length,1);
  assert.equal(f.remoteLog().events[0].kind,'started');
});
test('undo refuses a stale snapshot after another task edit',async()=>{
  const f=fixture(), repo=f.open(), session=f.session(repo);await session.load(date);
  const before=session.current();await session.perform(date,first,'started');const after=session.current();
  await session.update(date,second,{title:'later change'});
  await assert.rejects(session.undo(date,before,after),/元に戻せません/);
  assert.equal(session.current().daily.tasks[1].title,'later change');
});

test('time section settings migration never overwrites a simultaneous remote settings change',async()=>{
  const settingsPath=paths.settings,settingsBase={schemaVersion:2,timezone:'Asia/Tokyo',operationalDayBoundaryMinute:240,sections:[{sectionID:'1af913a6-ff9e-41f4-a7a6-cbdbab934bb5',name:'7-9',displayOrder:0,startHour:7,endHour:9,enabled:true}],extensions:{keep:true}};
  let head='settings-1',remoteText=encodeSettingsV2(settingsBase);
  const remote={readSettings:async()=>({path:settingsPath,text:remoteText,headSHA:head}),readFiles:async()=>({headSHA:head,files:{}}),commitV2Changes:async({expectedHead,files})=>{if(expectedHead!==head)throw Object.assign(new Error('conflict'),{code:'TASKLINER_V2_CONFLICT'});if(files[settingsPath])remoteText=files[settingsPath];head='settings-'+Math.random();return{commitSHA:head}}};
  const store=localStore(),repository=createLocalRepositoryV2({remote,store,namespace:'settings-scope'});
  const loaded=await repository.readSettings(),legacy=decodeSettingsV2(loaded.text),migration=migrateTimeSectionsSettingsV2(legacy);
  assert.equal(migration.changed,true);
  await repository.commitV2Changes({expectedHead:loaded.headSHA,files:{[settingsPath]:encodeSettingsV2(migration.settings)}});
  remoteText=encodeSettingsV2({...settingsBase,extensions:{keep:true,remoteChanged:true}});head='settings-concurrent';
  await assert.rejects(repository.sync(date,true),/両側で変更/);
  const local=decodeSettingsV2((await repository.readSettings()).text);
  assert.deepEqual(local.sections,defaultSectionsV2());
  assert.deepEqual(local.extensions,{keep:true});
  assert.equal((await repository.status(date)).count,1);
});

test('morning prepares and syncs a missing day with no existing GitHub daily file',async()=>{
  const f=fixture({missing:true}),repo=f.open(),s=f.session(repo);
  assert.equal((await s.load(date)).status,'missing');
  await s.prepareDay(date,()=>({daily:{schemaVersion:2,operationalDate:date,tasks:[task(first,'morning','a')]},added:1}));
  assert.equal(s.current().daily.tasks[0].title,'morning');
  await repo.sync(date);
  assert.equal(f.remoteDaily().tasks[0].title,'morning');
  assert.equal(f.remoteLog().events.length,0);
});

test('template sync gives GitHub reads only the verified cache, never unsent local text',async()=>{
  const path='09_taskchute/v2/templates/master-index.json',base={text:'{"schemaVersion":2,"masters":[]}',sha:'old-sha'},updated={text:'{"schemaVersion":2,"masters":[],"local":true}'};
  const observed=[];
  const remote={readTemplateFiles:async options=>{observed.push(options?.cachedFiles);return {headSHA:'head',files:{[path]:base}}},readFiles:async()=>({headSHA:'head',files:bundle}),readSettings:async()=>({headSHA:'head',path:paths.settings,text:null})};
  const repo=createLocalRepositoryV2({remote,store:localStore(),namespace:'verified-template-cache'});
  const initial=await repo.readTemplateFiles();
  await repo.commitV2Changes({expectedHead:initial.headSHA,files:{[path]:updated.text}});
  await repo.sync(date,false);
  assert.deepEqual(observed[1],{[path]:base});
  assert.equal((await repo.readTemplateFiles()).files[path].text,updated.text);
  assert.equal((await repo.status(date)).count,1);
});
