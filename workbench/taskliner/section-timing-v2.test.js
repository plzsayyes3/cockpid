import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignTaskSectionV2,
  applyTimeSectionsToDailyV2,
  defaultSectionsV2,
  migrateTimeSectionsSettingsV2,
  sectionForTimeV2,
} from './section-timing-v2.js';

const sectionIDs = [
  '04000000-0000-4000-8000-000000000004',
  '09000000-0000-4000-8000-000000000009',
  '19000000-0000-4000-8000-000000000019',
  '23000000-0000-4000-8000-000000000023',
];

test('default sections cover the four approved windows in display order', () => {
  const sections = defaultSectionsV2();
  assert.deepEqual(sections.map(({ name, startHour, endHour }) => [name, startHour, endHour]), [
    ['4-9', 4, 9], ['9-19', 9, 19], ['19-23', 19, 23], ['23-4', 23, 4],
  ]);
  assert.deepEqual(sections.map(section => section.sectionID), sectionIDs);
  assert.ok(sections.every(section => section.enabled));
});

test('section lookup honors inclusive starts, exclusive ends, and midnight wrap in Tokyo', () => {
  const sections = defaultSectionsV2();
  for (const [time, expected] of [
    ['03:59', 3], ['04:00', 0], ['08:59', 0], ['09:00', 1],
    ['18:59', 1], ['19:00', 2], ['22:59', 2], ['23:00', 3],
    ['00:00', 3], ['03:59', 3],
  ]) assert.equal(sectionForTimeV2(sections, time)?.sectionID, sections[expected].sectionID, time);
  assert.equal(sectionForTimeV2(sections, new Date('2026-12-22T19:00:00.000Z'))?.sectionID, sections[0].sectionID);
  assert.equal(sectionForTimeV2(sections, '24:00'), null);
  assert.equal(sectionForTimeV2(sections, 'not a time'), null);
});

test('task section assignment prefers planned time and initializes unplanned task once', () => {
  const sections = defaultSectionsV2();
  const task = { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: '予定あり', sectionID: sectionIDs[0], plannedTime: '19:30' };
  assert.equal(assignTaskSectionV2(task, sections, '08:00').sectionID, sectionIDs[2]);
  const unplanned = { ...task, title: '予定なし', plannedTime: undefined, sectionID: sectionIDs[0] };
  assert.equal(assignTaskSectionV2(unplanned, sections, '20:00', { initialMigration: true }).sectionID, sectionIDs[2]);
  assert.equal(assignTaskSectionV2(unplanned, sections, '20:00').sectionID, sectionIDs[0]);
  assert.equal(assignTaskSectionV2({ ...unplanned, sectionID: 'old-id' }, sections, '03:00').sectionID, sectionIDs[3]);
});

test('legacy settings migration replaces old sections once while preserving other settings', () => {
  const legacy = {
    schemaVersion: 2, timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240,
    sections: [{ sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', name: '7-9', displayOrder: 0, startHour: 7, endHour: 9, enabled: true }],
    extensions: { keep: true },
  };
  const migrated = migrateTimeSectionsSettingsV2(legacy);
  assert.equal(migrated.changed, true);
  assert.deepEqual(migrated.settings.sections.map(section => section.sectionID), sectionIDs);
  assert.equal(migrated.settings.timeSectionsVersion, 1);
  assert.equal(migrated.settings.movePastTasksToCurrentSection, false);
  assert.deepEqual(migrated.settings.extensions, legacy.extensions);
  assert.equal(legacy.sections.length, 1);
  assert.equal(migrateTimeSectionsSettingsV2(migrated.settings).changed, false);
});

test('daily migration only moves eligible tasks and overdue policy is optional and idempotent', () => {
  const sections = defaultSectionsV2();
  const daily = { schemaVersion: 2, operationalDate: '2026-12-23', tasks: [
    { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: '予定', status: 'todo', sectionID: sectionIDs[2], plannedTime: '08:30', orderKey: 'a', estimateMinutes: 5 },
    { taskID: 'c395b966-0735-4b57-b6b5-7399c2af7b11', title: '未指定', status: 'todo', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', orderKey: 'b', estimateMinutes: 5 },
    { taskID: '0bf182b8-0955-48c7-89dc-2e813c77287b', title: '実行中', status: 'running', sectionID: sectionIDs[0], orderKey: 'c', estimateMinutes: 5, activeExecutionID: '629fa5e7-0c4f-49dc-a7e7-3e8236201d72' },
  ] };
  const initial = applyTimeSectionsToDailyV2(daily, { sections, now: '20:00', initialMigration: true });
  assert.equal(initial.daily.tasks[0].sectionID, sectionIDs[0]);
  assert.equal(initial.daily.tasks[1].sectionID, sectionIDs[2]);
  assert.equal(initial.daily.tasks[2].sectionID, sectionIDs[0]);
  assert.equal(initial.changed, true);
  assert.equal(applyTimeSectionsToDailyV2(initial.daily, { sections, now: '20:00' }).changed, false);

  const overdue = applyTimeSectionsToDailyV2(daily, { sections, now: '20:00', movePastTasks: true, isCurrentOperationalDay: true });
  assert.equal(overdue.daily.tasks[0].sectionID, sectionIDs[2]);
  assert.equal(applyTimeSectionsToDailyV2(daily, { sections, now: '20:00', movePastTasks: false, isCurrentOperationalDay: true }).daily.tasks[0].sectionID, sectionIDs[0]);
  const laterDay = applyTimeSectionsToDailyV2(daily, { sections, now: '20:00', movePastTasks: true, isCurrentOperationalDay: false });
  assert.equal(laterDay.daily.tasks[0].sectionID, sectionIDs[0]);
  const beforeMidnight = structuredClone(daily);
  beforeMidnight.tasks[0].plannedTime = '19:30';
  beforeMidnight.tasks[0].sectionID = sectionIDs[2];
  const afterMidnight = applyTimeSectionsToDailyV2(beforeMidnight, { sections, now: '00:15', movePastTasks: true, isCurrentOperationalDay: true });
  assert.equal(afterMidnight.daily.tasks[0].sectionID, sectionIDs[3]);
  const lateNight = applyTimeSectionsToDailyV2(beforeMidnight, { sections, now: '00:15', movePastTasks: false, isCurrentOperationalDay: true });
  assert.equal(lateNight.daily.tasks[0].sectionID, sectionIDs[2]);
});


test('Web preserves valid manually chosen section during refresh, unless explicit overdue policy moves it',()=>{
 const sections=defaultSectionsV2();const daily={tasks:[{taskID:'manual',status:'todo',plannedTime:'08:00',sectionID:sectionIDs[1]}]};
 assert.equal(applyTimeSectionsToDailyV2(daily,{sections,now:'10:00',preserveAssignedSections:true}).daily.tasks[0].sectionID,sectionIDs[1]);
 assert.equal(applyTimeSectionsToDailyV2(daily,{sections,now:'20:00',preserveAssignedSections:true,movePastTasks:true,isCurrentOperationalDay:true}).daily.tasks[0].sectionID,sectionIDs[2]);
 assert.equal(applyTimeSectionsToDailyV2(daily,{sections,now:'10:00',preserveAssignedSections:true,initialMigration:true}).daily.tasks[0].sectionID,sectionIDs[0]);
});
