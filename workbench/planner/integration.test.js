const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
test('header opens the internal planner and its book control returns home',()=>{
 assert.match(read('../index.html'),/id="plannerOpen"[^>]*data-app="planner"/);
 assert.match(read('../app-routing.js'),/planner:\s*\{[^\n]*type: 'planner'/);
 assert.match(read('../app-routing.js'),/planner\/controller.mjs/);
 assert.match(read('../index.html'),/id="plannerClose"/);
});
test('planner reuses the native TaskLiner; only external index pages embed frames',()=>{
 const source=read('controller.mjs');assert.match(source,/import.*mount.*taskliner\/controller.mjs/);assert.doesNotMatch(source,/<iframe|srcdoc|document\.write/);assert.match(source,/if\(page.src&&visible\)/);assert.match(source,/if\(!panel.firstChild\)/);assert.match(source,/ResizeObserver/);assert.match(source,/\.inert\s*=/);
});
test('keyboard-height changes cannot change the two-page layout',()=>{
 const source=read('controller.mjs');assert.match(source,/layout\(width,focus\)/);assert.doesNotMatch(read('layout.js'),/innerHeight|visualViewport|height/i);
});
test('Daily does not use the TaskLiner storage namespace or save destination',()=>{
 const source=read('daily-store.js');assert.doesNotMatch(source,/09_taskchute|taskliner_github_dirty/);assert.match(source,/01_Daily/);
});

test('SP index switches only the visible panel, retains lazy frames and reuses notebook drafts',()=>{
 const source=read('controller.mjs'),notebook=read('notebook.mjs'),css=read('planner.css');
 assert.match(source,/if\(spQuery.matches\)/);
 assert.match(source,/daily.setIndexed\(true\)/);
 assert.match(source,/daily.getMode\(\)!==page.id\)daily.setMode\(page.id\)/);
 assert.match(source,/panel.hidden=id!==page.id/);
 assert.match(source,/taskliner\?\.setVisible\(visible&&page.side==='tasks'\)/);
 assert.match(source,/if\(indexed\)\{indexed=false;daily.setIndexed\(false\)/);
 assert.match(source,/rail.hidden=true/);
 assert.match(source,/if\(composing\|\|daily.isComposing\(\)\)\{pendingIndex=next/);
 assert.match(notebook,/store.edit\(editor.value\)/);
 assert.match(css,/grid-template-rows:clamp\(44px,24%,155px\) minmax\(0,1fr\) auto/);
 assert.match(css,/\.index-pages\{grid-row:2;[^\n]*overflow-y:auto/);
 assert.match(css,/min-height:44px/);
});
