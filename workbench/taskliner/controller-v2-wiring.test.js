import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const controllerPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'controller.mjs');
const source = readFileSync(controllerPath, 'utf8');

test('controller injects the imported v2 repository factory into the shared sync service', () => {
  assert.match(source, /import\s*\{\s*createDailyRepositoryV2(?:\s*,\s*dailyV2Paths)?\s*\}\s*from\s*['"]\.\/daily-repository-v2\.js(?:\?[^'"]*)?['"]/);
  assert.match(source, /TaskLinerSync\.createSync\(\{[^}]*createV2Repository:\s*createDailyRepositoryV2/);
  assert.match(source, /createV2Repository\(\)\s*\{\s*return\s+sync\.v2Repository\(request\)/);
});

test('V2 task panel exposes task links, delete, reordering, and completion visibility', () => {
  assert.match(source, /name="link"[^>]*placeholder="リンク/);
  assert.match(source, /tlV2HideCompleted/);
  assert.match(source, /v2Session\.remove\(/);
  assert.match(source, /v2Session\.reorder\(/);
  assert.match(source, /className='tl-v2-link-input'/);
  assert.match(source, /className='tl-v2-planned-time'/);
});

test('V2 running card exposes estimate-aware finish and start-next actions', () => {
  assert.match(source, /今終了して次へ/);
  assert.match(source, /見積もり通り終了して次へ/);
  assert.match(source, /finishAndStartNextV2/);
});

test('V2 panel loads saved Repeat definitions into the selected day', () => {
  assert.match(source, /createTemplateStoreV2/);
  assert.match(source, /generateDueRepeatsV2/);
  assert.match(source, /tlV2GenerateRepeats/);
  assert.match(source, /v2Session\.addMany\(/);
});

test('V2 tasks can save a linked Repeat with a new Master in one template transaction', () => {
  assert.match(source, /Repeat作成/);
  assert.match(source, /saveMasterAndRepeat/);
  assert.match(source, /schedule\s*=\s*\{frequency/);
});

test('V1 and V2 can be selected from settings and the choice is restored on launch', () => {
  const markup=readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'view-markup.mjs'),'utf8');
  assert.match(markup,/id="tlDataMode"/);
  assert.match(markup,/value="v1"[^>]*>V1（Markdown）/);
  assert.match(markup,/value="v2"[^>]*>V2（JSON）/);
  assert.match(source,/taskliner_data_mode_v1/);
  assert.match(source,/applyDataMode/);
  assert.match(source,/refreshV2\(\)/);
});

test('V2 specified completion distinguishes finish only from finish and next, and exposes undo',()=>{
  assert.match(source, /id="tlV2Undo"[^>]*aria-label="元に戻す"/);
  assert.match(source, /value="end-only">終了<\/button>/);
  assert.match(source, /value="next">指定時刻で終了して次へ<\/button>/);
  assert.match(source, /finishAndStartNextV2\(running,result.at,minimal\?\$\('tlV2StartNext'\)\.checked:event.submitter\?\.value==='next',minimal&&\$\('tlV2Interrupt'\)\.checked\)/);
  assert.match(source, /next=startNext\?firstVisibleNextV2\(tasks,running.taskID\):null/);
  assert.match(source, /v2Session\.undo\(v2Date\(\),undo.before,undo.after\)/);
});

test('V2 omits redundant header and keeps routine feedback in status details',()=>{
  assert.doesNotMatch(source,/id="tlV2Close"/);
  assert.doesNotMatch(source,/<strong>TaskLiner V2<\/strong>/);
  assert.match(source,/id="tlV2Message"[^>]*hidden/);
  assert.match(source,/message\.hidden=!text\|\|!/);
});

test('V2 morning preparation runs on opening and on operational date rollover',()=>{
  assert.match(source,/function prepareV2Morning\(/);
  assert.match(source,/tokyoMorningDate\(\)/);
  assert.match(source,/session\.prepareDay\(date,/);
  assert.match(source,/extractDateTasks\(file\.text,date\)/);
  assert.match(source,/checkV2MorningOnOpen\(\)/);
});

test('V2 sections migrate settings by expected head, group tasks, and expose the overdue policy',()=>{
  assert.match(source,/migrateTimeSectionsSettingsV2/);
  assert.match(source,/expectedHead:settingsFile\.headSHA/);
  assert.match(source,/applyTimeSections\(/);
  assert.match(source,/tlV2FilterToggle/);
  assert.match(source,/tlV2MovePast/);
  assert.match(source,/applyTimeSections\(/);
  assert.match(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'section-timing-v2.js'),'utf8'),/sectionForTimeV2/);
  assert.match(source,/section-filter/);
});

test('V2 add, planned-time edits, Repeat generation, and morning preparation use time sections',()=>{
  assert.match(source,/assignTaskSectionV2/);
  assert.match(source,/sections:v2Settings\.sections/);
  assert.match(source,/plannedTime=String\(fields\.get\('plannedTime'\)\|\|''\)/);
  assert.doesNotMatch(source,/<select name="section"/);
});

test('V2 section filter ignores malformed locally saved values',()=>{
  assert.match(source,/if\(Array\.isArray\(saved\)\)v2HiddenSections=\[\.\.\.new Set\(saved\.filter\(id=>typeof id==='string'\)\)\]/);
});

test('V2 next task follows visible sections and cross-day completion uses target date',()=>{
  assert.match(source,/function firstVisibleNextV2\(tasks,runningID\)\{return sectionGroupsV2\(displayOrderV2\(visibleTasksForSectionsV2/);
  assert.match(source,/v2Session\.perform\(date,running\.taskID,'completed'/);
  assert.match(source,/app\.navigate\(targetDate\)/);
  assert.match(source,/v2Session\.perform\(nextDate,next\.taskID/);
});
