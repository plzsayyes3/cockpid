import assert from 'node:assert/strict';
import test from 'node:test';
import { createDailySessionV2 } from './daily-session-v2.js';
import { encodeDailyV2 } from './daily-document-v2.js';
import { encodeExecutionLogV2 } from './execution-log-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';

const dateKey = '2026-12-19';
const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const taskID = 'c395b966-0735-4b57-b6b5-7399c2af7b11';

function setup({ missing = false } = {}) {
  const paths = dailyV2Paths(dateKey);
  let head = 'head-0';
  const files = missing ? {} : {
    [paths.daily]: encodeDailyV2({ schemaVersion: 2, operationalDate: dateKey, tasks: [
      { taskID, title: '既存', status: 'todo', sectionID, orderKey: 'a0', estimateMinutes: 10 },
    ] }),
    [paths.log]: encodeExecutionLogV2({ schemaVersion: 2, operationalDate: dateKey, events: [] }),
  };
  const commits = [];
  const repository = {
    async readFiles(requested) { return { headSHA: head, files: Object.fromEntries(requested.filter(path => files[path]).map(path => [path, { text: files[path], sha: `sha-${head}` }])) }; },
    async commitV2Changes({ expectedHead, files: changes }) {
      assert.equal(expectedHead, head, 'commits use the reviewed GitHub head');
      Object.assign(files, changes);
      head = `head-${commits.length + 1}`;
      commits.push(structuredClone(changes));
      return { commitSHA: head, verified: true };
    },
  };
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  let ids = 0;
  const session = createDailySessionV2({ repository, storage, now: () => new Date('2026-12-19T09:00:00+09:00'), createID: () => `e978c3ce-efca-4d66-96cf-a4bf974f8a6${ids++}` });
  return { session, commits, files, paths };
}

test('missing v2 day is reported and never initialized implicitly', async () => {
  const { session, commits } = setup({ missing: true });
  const result = await session.load(dateKey);
  assert.equal(result.status, 'missing');
  assert.equal(result.daily, null);
  assert.equal(commits.length, 0);
  await assert.rejects(session.add(dateKey, { title: '誤追加', sectionID, estimateMinutes: 1 }), /読み込んでください/);
});

test('daily edits preserve JSON extensions and commit the daily/log pair atomically', async () => {
  const { session, commits, files, paths } = setup();
  await session.load(dateKey);
  await session.update(dateKey, taskID, { title: '変更後', estimateMinutes: 20 });
  const daily = JSON.parse(files[paths.daily]);
  assert.equal(daily.tasks[0].title, '変更後');
  assert.equal(commits.length, 1);
  assert.deepEqual(Object.keys(commits[0]).sort(), [paths.daily, paths.log].sort());
});

test('reorder commits a stable JSON order and preserves each task identity', async () => {
  const secondID = 'e978c3ce-efca-4d66-96cf-a4bf974f8a62';
  const { session, commits, files, paths } = setup();
  await session.load(dateKey);
  await session.add(dateKey, { taskID: secondID, title: '後のタスク', sectionID, estimateMinutes: 5 });
  const before = JSON.parse(files[paths.daily]).tasks.map(task => task.taskID);
  await session.reorder(dateKey, [before[1], before[0]]);
  const daily = JSON.parse(files[paths.daily]);
  assert.deepEqual(daily.tasks.map(task => task.taskID), [before[1], before[0]]);
  assert.equal(commits.length, 2);
  assert.deepEqual(Object.keys(commits[1]).sort(), [paths.daily, paths.log].sort());
});

test('addMany writes a repeat batch with its stable references in one commit', async () => {
  const { session, commits, files, paths } = setup();
  await session.load(dateKey);
  await session.addMany(dateKey, [{ taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: 'Repeat', sectionID, estimateMinutes: 5, masterID: 'ba3c487a-a56d-4544-b4bc-81199061a26d', repeatID: 'a4a2db20-14c2-42be-82f6-c890e39e06f3' }]);
  const daily = JSON.parse(files[paths.daily]);
  assert.equal(daily.tasks[1].masterID, 'ba3c487a-a56d-4544-b4bc-81199061a26d');
  assert.equal(daily.tasks[1].repeatID, 'a4a2db20-14c2-42be-82f6-c890e39e06f3');
  assert.equal(commits.length, 1);
});

test('time section assignment is persisted once without changing execution log', async () => {
  const { session, files, paths, commits } = setup();
  const settings = [
    { sectionID: '04000000-0000-4000-8000-000000000004', name: '4-9', displayOrder: 0, startHour: 4, endHour: 9, enabled: true },
    { sectionID: '09000000-0000-4000-8000-000000000009', name: '9-19', displayOrder: 1, startHour: 9, endHour: 19, enabled: true },
    { sectionID: '19000000-0000-4000-8000-000000000019', name: '19-23', displayOrder: 2, startHour: 19, endHour: 23, enabled: true },
    { sectionID: '23000000-0000-4000-8000-000000000023', name: '23-4', displayOrder: 3, startHour: 23, endHour: 4, enabled: true },
  ];
  await session.load(dateKey);
  const originalLog = files[paths.log];
  await session.applyTimeSections(dateKey, { sections: settings, now: '09:00', isCurrentOperationalDay: true });
  const first = JSON.parse(files[paths.daily]);
  assert.equal(first.tasks[0].sectionID, settings[1].sectionID);
  assert.equal(first.extensions.timeSectionsAssignedV1, true);
  assert.equal(files[paths.log], originalLog);
  assert.deepEqual(Object.keys(commits[0]), [paths.daily]);
  await session.applyTimeSections(dateKey, { sections: settings, now: '20:00', isCurrentOperationalDay: true });
  assert.equal(JSON.parse(files[paths.daily]).tasks[0].sectionID, settings[1].sectionID);
  assert.equal(commits.length, 1);
});

test('execution can start and complete with unique event identities in one event log', async () => {
  const { session, files, paths } = setup();
  await session.load(dateKey);
  assert.equal((await session.perform(dateKey, taskID, 'started')).status, 'saved');
  assert.equal((await session.perform(dateKey, taskID, 'completed', '2026-12-19T09:12:00+09:00')).status, 'saved');
  const daily = JSON.parse(files[paths.daily]);
  const log = JSON.parse(files[paths.log]);
  assert.equal(daily.tasks[0].status, 'completed');
  assert.deepEqual(log.events.map(event => event.kind), ['started', 'completed']);
  assert.equal(new Set(log.events.map(event => event.eventID)).size, 2);
});

test('historical day section assignment never writes', async () => {
  const { session, commits, files, paths } = setup();
  await session.load(dateKey);
  const before = structuredClone(files);
  await session.applyTimeSections(dateKey, { sections: [], now: '09:00', isCurrentOperationalDay: false, movePastTasks: true });
  assert.deepEqual(files, before);
  assert.equal(commits.length, 0);
});
