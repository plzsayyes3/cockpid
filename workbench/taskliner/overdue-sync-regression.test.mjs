import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRepositoryV2 } from './local-repository-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';
import { defaultSectionsV2, applyTimeSectionsToDailyV2 } from './section-timing-v2.js';
const date='2026-12-23', paths=dailyV2Paths(date), sections=defaultSectionsV2();
const settings={schemaVersion:2,timezone:'Asia/Tokyo',operationalDayBoundaryMinute:240,timeSectionsVersion:1,sections,movePastTasksToCurrentSection:false};
const task={taskID:'11111111-1111-4111-8111-111111111111',title:'test',status:'todo',sectionID:sections[0].sectionID,orderKey:'a',estimateMinutes:5,plannedTime:'08:00'};
const daily={schemaVersion:2,operationalDate:date,tasks:[task]};
function fixture(){
 const data=new Map(), records=new Map(); let head=0, seq=0;
 for(const [p,v] of [[paths.settings,settings],[paths.daily,daily],[paths.log,{schemaVersion:2,operationalDate:date,events:[]}]])data.set(p,JSON.stringify(v));
 const remote={async readSettings(){return {path:paths.settings,text:data.get(paths.settings),headSHA:String(head)}},async readFiles(ps){return {headSHA:String(head),files:Object.fromEntries(ps.filter(p=>data.has(p)).map(p=>[p,{text:data.get(p)}]))}},async commitV2Changes({expectedHead,files}){assert.equal(expectedHead,String(head));for(const [p,t] of Object.entries(files))data.set(p,t);return {commitSHA:String(++head)}}};
 const store={async get(k){return structuredClone(records.get(k))},async list(prefix){return structuredClone([...records].filter(([k])=>k.startsWith(prefix)))},async compareAndSet(k,e,v){if((records.get(k)?.revision??null)!==e)return false;records.set(k,structuredClone(v));return true}};
 return {data,repo:createLocalRepositoryV2({remote,store,namespace:'test',id:()=>String(++seq)})};
}
async function enable(repo){const s=await repo.readSettings();await repo.commitV2Changes({expectedHead:s.headSHA,files:{[paths.settings]:JSON.stringify({...settings,movePastTasksToCurrentSection:true})}})}
async function move(repo){const d=await repo.readFiles([paths.daily,paths.log]);const result=applyTimeSectionsToDailyV2(JSON.parse(d.files[paths.daily].text),{sections,now:new Date('2026-12-23T10:00:00+09:00'),movePastTasks:true,isCurrentOperationalDay:true});assert.equal(result.changed,true);await repo.commitV2Changes({expectedHead:d.headSHA,files:{[paths.daily]:JSON.stringify(result.daily)}})}
test('settings only sync',async()=>{const {repo,data}=fixture();await enable(repo);await repo.sync(date);assert.equal(JSON.parse(data.get(paths.settings)).movePastTasksToCurrentSection,true);assert.deepEqual(JSON.parse(data.get(paths.daily)),daily);assert.equal((await repo.status(date)).count,0)});
test('settings and overdue move sync',async()=>{const {repo,data}=fixture();const log=data.get(paths.log);await enable(repo);await move(repo);await repo.sync(date);assert.equal(JSON.parse(data.get(paths.settings)).movePastTasksToCurrentSection,true);assert.equal(JSON.parse(data.get(paths.daily)).tasks[0].sectionID,sections[1].sectionID);assert.deepEqual(JSON.parse(data.get(paths.log)),JSON.parse(log));assert.equal((await repo.status(date)).count,0)});
test('conflicting remote section retains both versions',async()=>{const {repo,data}=fixture();await enable(repo);await move(repo);data.set(paths.daily,JSON.stringify({...daily,tasks:[{...task,sectionID:sections[2].sectionID}]}));await assert.rejects(repo.sync(date),{code:'TASKLINER_V2_CONFLICT'});assert.equal(JSON.parse(data.get(paths.daily)).tasks[0].sectionID,sections[2].sectionID);const local=await repo.readFiles([paths.daily]);assert.equal(JSON.parse(local.files[paths.daily].text).tasks[0].sectionID,sections[1].sectionID);assert.ok((await repo.status(date)).count>0)});
