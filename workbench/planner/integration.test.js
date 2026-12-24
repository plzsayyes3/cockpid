const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
test('header opens the internal planner and its book control returns home',()=>{
 assert.match(read('../index.html'),/id="plannerOpen"[^>]*data-app="planner"/);
 assert.match(read('../app-routing.js'),/planner:\s*\{[^\n]*type: 'planner'/);
 assert.match(read('../app-routing.js'),/planner\/controller.mjs/);
 assert.match(read('../index.html'),/id="plannerClose"/);
});
test('planner has a single native TaskLiner and lazy external frames per stable slot',()=>{
 const source=read('controller.mjs');assert.match(source,/import.*mount.*taskliner\/controller.mjs/);assert.doesNotMatch(source,/<iframe|srcdoc|document\.write/);assert.match(source,/if\(!taskliner\)\{taskliner=mountTaskliner/);assert.match(source,/pane.frames.has\(page.id\)/);assert.match(source,/ResizeObserver/);assert.match(source,/\.inert\s*=/);
});
test('keyboard-height changes cannot change the two-page layout',()=>{
 const source=read('controller.mjs');assert.match(source,/spQuery.matches/);assert.doesNotMatch(read('layout.js'),/innerHeight|visualViewport|height/i);
});
test('Daily does not use the TaskLiner storage namespace or save destination',()=>{
 const source=read('daily-store.js');assert.doesNotMatch(source,/09_taskchute|taskliner_github_dirty/);assert.match(source,/01_Daily/);
});

test('SP retains two page choices, shared stores, lazy frames and labeled index controls',()=>{
 const source=read('controller.mjs'),notebook=read('notebook.mjs'),daily=read('daily-view.mjs'),css=read('planner.css');
 assert.match(source,/layout.visiblePanes\(state,mobile\)/);assert.match(source,/layout.selectPane\(state,side,select.value\)/);
 assert.match(source,/pane.notebook.setVisible\(selected&&isNotebook\)/);assert.match(source,/shell.inert=true/);
 assert.match(source,/pendingAction=action/);assert.match(notebook,/store.edit\(editor.value\)/);assert.match(notebook,/inboxSessions=new WeakMap/);assert.match(daily,/dailySessions=new WeakMap/);
 assert.match(css,/grid-template-rows:clamp\(44px,24%,155px\) minmax\(0,1fr\) auto/);assert.match(css,/\.index-pages\{grid-row:2;[^\n]*overflow-y:auto/);assert.match(css,/min-height:44px/);
});
