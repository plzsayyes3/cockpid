import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const load=async p=>import("data:text/javascript;base64,"+Buffer.from(await readFile(new URL(p,import.meta.url))).toString("base64"));
const {group,transferTextBatch}=await load("./transfer-core.js");
const {createStore}=await load("./github-store.js");
const a="20261202120000.md",b="20261202120100.md",daily="01_Daily/2026-12-02.md";
function mock(extra={},names=[a,b],fail=false){
 const files=new Map([["00_inbox/"+a,{sha:"a",text:"hello"}],["00_inbox/"+b,{sha:"b",text:"world"}],...Object.entries(extra)]);
 const commits=[];
 return {commits,store:{inbox:"00_inbox",daily:"01_Daily",snapshot:async()=>({sha:"base",tree:"tree"}),listAt:async()=>names,readAt:async(p,ref)=>{assert.equal(ref,"base");return files.get(p)||null;},commitBatch:async(base,entries)=>{assert.equal(base.sha,"base");if(fail)throw Error("conflict");commits.push(entries);}}};
}
test("two notes, one Daily creation and one atomic commit",async()=>{
 const {store,commits}=mock();const r=await transferTextBatch(store,group([a,b]));assert.equal(r.filter(x=>!x.skip).length,2);assert.equal(commits.length,1);assert.equal(commits[0].length,5);const d=commits[0].find(x=>x.path===daily);assert.match(d.content,/hello/);assert.match(d.content,/world/);assert.equal(commits[0].find(x=>x.path==="00_inbox/archive/"+a).sha,"a");assert.equal(commits[0].find(x=>x.path==="00_inbox/"+a).sha,null);
});
test("same-time different content retains source",async()=>{
 const {store,commits}=mock({[daily]:{sha:"d",text:"#### ショートメモ\n- 12:00:00 different\n"}});const r=await transferTextBatch(store,group([a,b]));assert.equal(r[0].skip,true);assert.ok(!commits[0].some(x=>x.path==="00_inbox/"+a));
});
test("new image after preview retains source",async()=>{
 const {store,commits}=mock({},[a,b,a.replace(".md",".png")]);const r=await transferTextBatch(store,group([a,b]));assert.equal(r[0].refresh,true);assert.ok(!commits[0].some(x=>x.path==="00_inbox/"+a));
});
test("archive collision retains source",async()=>{
 const {store,commits}=mock({["00_inbox/archive/"+a]:{sha:"different",text:"other"}});const r=await transferTextBatch(store,group([a,b]));assert.equal(r[0].skip,true);assert.ok(!commits[0].some(x=>x.path==="00_inbox/"+a));
});
test("commit conflict does not report success",async()=>{const {store,commits}=mock({},[a,b],true);await assert.rejects(transferTextBatch(store,group([a,b])),/conflict/);assert.equal(commits.length,0);});
test("API reserve blocks next request",async()=>{const original=globalThis.fetch;let n=0;globalThis.fetch=async()=>{n++;return new Response("[]",{headers:{"x-ratelimit-remaining":"50","x-ratelimit-reset":String(Math.ceil(Date.now()/1000)+120)}});};try{const s=createStore(()=>"fake",()=>null);await s.list();await assert.rejects(s.list(),/API制限保護/);assert.equal(n,1);}finally{globalThis.fetch=original;}});
test("429 blocks next request",async()=>{const original=globalThis.fetch;let n=0;globalThis.fetch=async()=>{n++;return new Response("{}",{status:429,headers:{"retry-after":"60"}});};try{const s=createStore(()=>"fake",()=>null);await assert.rejects(s.list(),/API制限保護/);await assert.rejects(s.list(),/API制限保護/);assert.equal(n,1);}finally{globalThis.fetch=original;}});
