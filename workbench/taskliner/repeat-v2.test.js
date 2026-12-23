import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDueRepeatsV2 } from './repeat-v2.js';
import { defaultSectionsV2 } from './section-timing-v2.js';

test('daily and weekly repeats generate stable template-linked task snapshots once', () => {
  const master = { id: 'ba3c487a-a56d-4544-b4bc-81199061a26d', title: '連絡', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', estimateMinutes: 5, enabled: true, link: { url: 'shortcuts://run-shortcut?name=連絡' } };
  const repeats = [
    { id: 'a4a2db20-14c2-42be-82f6-c890e39e06f3', title: '連絡', masterID: master.id, sectionID: master.sectionID, estimateMinutes: 7, enabled: true, schedule: { frequency: 'daily' } },
    { id: 'dd9e5cf0-f1f6-45a2-a71a-da0492087d2d', title: '週次', sectionID: master.sectionID, estimateMinutes: 15, enabled: true, schedule: { frequency: 'weekly', weekdays: [1] } },
  ];
  let serial = 0;
  const options = { dateKey: '2026-12-21', masters: [master], repeats, existingTasks: [], createID: () => serial++ ? 'e978c3ce-efca-4d66-96cf-a4bf974f8a62' : 'c395b966-0735-4b57-b6b5-7399c2af7b11' };
  const tasks = generateDueRepeatsV2(options);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].repeatID, repeats[0].id);
  assert.equal(tasks[0].masterID, master.id);
  assert.equal(tasks[0].estimateMinutes, 7);
  assert.deepEqual(tasks[0].link, master.link);
  assert.equal(generateDueRepeatsV2({ ...options, existingTasks: tasks }).length, 0);
});

test('disabled and non-due repeats do not generate daily tasks', () => {
  const repeats = [{ id: 'a4a2db20-14c2-42be-82f6-c890e39e06f3', title: '週次', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', estimateMinutes: 5, enabled: true, schedule: { frequency: 'weekly', weekdays: [2] } }];
  assert.deepEqual(generateDueRepeatsV2({ dateKey: '2026-12-21', repeats, masters: [], existingTasks: [], createID: () => 'c395b966-0735-4b57-b6b5-7399c2af7b11' }), []);
});

test('legacy weekday, biweekly, nth-weekday and month-end rules keep their schedules', () => {
  const id='ba3c487a-a56d-4544-b4bc-81199061a26d',sectionID='1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';let serial=0;
  const repeats=[
    {id,title:'平日',sectionID,estimateMinutes:5,enabled:true,schedule:{frequency:'weekdays',weekdays:[1,2,3,4,5]}},
    {id:'a4a2db20-14c2-42be-82f6-c890e39e06f3',title:'隔週',sectionID,estimateMinutes:5,enabled:true,schedule:{frequency:'biweekly',weekday:1,anchorDate:'2026-12-07'}},
    {id:'dd9e5cf0-f1f6-45a2-a71a-da0492087d2d',title:'第3月曜',sectionID,estimateMinutes:5,enabled:true,schedule:{frequency:'nthWeekday',weekday:1,nth:3}},
    {id:'1ae817f0-5ea9-46dd-8a12-6a5b970f68f9',title:'月末',sectionID,estimateMinutes:5,enabled:true,schedule:{frequency:'monthEnd'}},
  ];
  const count=dateKey=>generateDueRepeatsV2({dateKey,repeats,createID:()=>`c395b966-0735-4b57-b6b5-${String(++serial).padStart(12,'0')}`}).length;
  assert.equal(count('2026-12-07'),2); // weekday + anchored biweekly
  assert.equal(count('2026-12-14'),1); // weekday only: alternate week
  assert.equal(count('2026-12-21'),3); // weekday + alternate week + third Monday
  assert.equal(count('2026-12-31'),2); // weekday + month end
});

test('Repeat section follows planned clock instead of stale template section', () => {
  const sections = defaultSectionsV2();
  const times = ['06:30', '12:00', '20:00', '23:30'];
  for (const [index, plannedTime] of times.entries()) {
    const task = generateDueRepeatsV2({
    dateKey: '2026-12-21', sections, now: '05:00',
    repeats: [{ id: 'a4a2db20-14c2-42be-82f6-c890e39e06f3', title: '夜', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', estimateMinutes: 5, enabled: true, plannedTime, schedule: { frequency: 'daily' } }],
    createID: () => 'c395b966-0735-4b57-b6b5-7399c2af7b11',
  })[0];
    assert.equal(task.sectionID, sections[index].sectionID);
  }
  const unplanned = generateDueRepeatsV2({
    dateKey: '2026-12-21', sections, now: '20:00',
    repeats: [{ id: 'dd9e5cf0-f1f6-45a2-a71a-da0492087d2d', title: '今', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', estimateMinutes: 5, enabled: true, schedule: { frequency: 'daily' } }],
    createID: () => 'e978c3ce-efca-4d66-96cf-a4bf974f8a62',
  })[0];
  assert.equal(unplanned.sectionID, sections[2].sectionID);
});
