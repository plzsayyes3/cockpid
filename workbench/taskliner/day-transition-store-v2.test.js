import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeDailyV2 } from './daily-document-v2.js';
import { applyTaskDayTransitionsV2 } from './day-transition-store-v2.js';

const taskID = '63da67af-7920-430d-94ed-405822a30731';
const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const dates = ['2026-12-17', '2026-12-18'];
const targetDate = '2026-12-19';
const dailyPath = date => `09_taskchute/v2/daily/${date}.json`;

function doc(date, tasks) { return encodeDailyV2({ schemaVersion: 2, operationalDate: date, tasks }); }
function task(id, title, orderKey, more = {}) {
  return { taskID: id, title, status: 'running', sectionID, orderKey, estimateMinutes: 20,
    activeExecutionID: 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d', startedAt: '2026-12-17T23:30:00+09:00', ...more };
}
function repo(contents) {
  let headSHA = 'head-0';
  const commits = [];
  return {
    commits,
    async readFiles(paths) {
      return { headSHA, files: Object.fromEntries(paths.filter(path => contents[path]).map(path => [path, { text: contents[path] }])) };
    },
    async commitV2Changes({ expectedHead, files, operationID }) {
      assert.equal(expectedHead, headSHA);
      commits.push({ files, operationID });
      Object.assign(contents, files);
      headSHA = `head-${commits.length}`;
      return { commitSHA: headSHA, verified: true };
    },
    contents,
  };
}

test('moves unfinished tasks from multiple days with running IDs in one atomic write', async () => {
  const movingID = 'c1445db2-33c5-4ee3-9df2-1e36170c15ae';
  const repository = repo({
    [dailyPath(dates[0])]: doc(dates[0], [task(taskID, '一日目', 'a0')]),
    [dailyPath(dates[1])]: doc(dates[1], [task(movingID, '二日目', 'a0')]),
  });
  const result = await applyTaskDayTransitionsV2({ repository, sourceDates: dates, targetDate,
    settings: { timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240 }, now: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1' });
  assert.equal(repository.commits.length, 1);
  assert.equal(Object.keys(repository.commits[0].files).length, 3);
  const target = JSON.parse(repository.contents[dailyPath(targetDate)]);
  assert.deepEqual(target.tasks.map(item => item.taskID), [taskID, movingID]);
  assert.equal(target.tasks[0].activeExecutionID, 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d');
  assert.equal(target.tasks[0].startedAt, '2026-12-17T23:30:00+09:00');
  assert.equal(result.movedCount, 2);
});

test('rerun after the atomic commit is a no-op and preserves one stable task ID', async () => {
  const repository = repo({ [dailyPath(dates[0])]: doc(dates[0], [task(taskID, '一日目', 'a0')]) });
  const args = { repository, sourceDates: [dates[0]], targetDate,
    settings: { timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240 }, now: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1' };
  await applyTaskDayTransitionsV2(args);
  const retry = await applyTaskDayTransitionsV2(args);
  assert.equal(retry.alreadyApplied, true);
  assert.equal(repository.commits.length, 1);
  assert.equal(JSON.parse(repository.contents[dailyPath(targetDate)]).tasks.filter(item => item.taskID === taskID).length, 1);
});

test('same stable ID with different task data stops before any write', async () => {
  const repository = repo({
    [dailyPath(dates[0])]: doc(dates[0], [task(taskID, '保存元', 'a0')]),
    [dailyPath(targetDate)]: doc(targetDate, [task(taskID, '別の編集', 'b0')]),
  });
  await assert.rejects(applyTaskDayTransitionsV2({ repository, sourceDates: [dates[0]], targetDate,
    settings: { timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240 }, now: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1' }), /conflict/i);
  assert.equal(repository.commits.length, 0);
});
