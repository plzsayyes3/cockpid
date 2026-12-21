const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const file=path.join(__dirname,'layout.js');
test('layout model exists',()=>assert.ok(fs.existsSync(file)));
test('wide layout uses equal columns and never collapses either page',()=>{
 const {layout}=require(file);assert.deepEqual(layout(700,'memo'),{mode:'spread',focus:'memo',columns:'minmax(0,1fr) minmax(0,1fr)',collapsed:null});
});
test('narrow layout keeps tasks left and memo right with 40px visual switch bands',()=>{
 const {layout}=require(file);const tasks=layout(390,'tasks'),memo=layout(390,'memo');
 assert.equal(tasks.mode,'compact');assert.equal(tasks.collapsed,'memo');assert.equal(tasks.columns,'minmax(0,1fr) 40px');
 assert.equal(memo.collapsed,'tasks');assert.equal(memo.columns,'40px minmax(0,1fr)');assert.equal(layout(699,'tasks').mode,'compact');
});
test('invalid initial widths use compact mode without changing the remembered focus',()=>{
 const {layout}=require(file);assert.equal(layout(0,'memo').focus,'memo');assert.equal(layout(NaN).mode,'compact');
});

test('SP book uses the Workbench 720px boundary, independent of keyboard height or panel calibration',()=>{
 const {indexedLayout}=require(file);for(const width of [320,390,466,678,720])assert.equal(indexedLayout(width),true);
 for(const width of [0,721,1024,1440])assert.equal(indexedLayout(width),false);
});
test('SP index order preserves native memo and TaskLiner pages, with only existing app URLs embedded',()=>{
 const {pages,page}=require(file);assert.deepEqual(pages.map(p=>p.id),['write','inbox','daily','calendar','tasks','ai','inboxDaily','cards','display']);
 assert.deepEqual(pages.filter(p=>p.src).map(p=>p.id),['calendar','ai','inboxDaily','cards']);
 assert.equal(page('tasks').side,'tasks');assert.equal(page('tasks').src,undefined);
 assert.equal(page('write').side,'memo');assert.equal(page('invalid').id,'write');
});
