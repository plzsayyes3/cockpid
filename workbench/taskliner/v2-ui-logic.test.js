import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTaskAfterV2, estimatedCompletionAtV2, validateSpecifiedEndTimeV2, sectionGroupsV2, visibleTasksForSectionsV2 } from './v2-ui-logic.js';

test('next task is the first unfinished task after the running task in visible order', () => {
  const tasks = [
    { taskID: 'done-before', status: 'completed' },
    { taskID: 'running', status: 'running' },
    { taskID: 'also-done', status: 'completed' },
    { taskID: 'next', status: 'todo' },
    { taskID: 'later', status: 'todo' },
  ];
  assert.equal(nextTaskAfterV2(tasks, 'running').taskID, 'next');
  assert.equal(nextTaskAfterV2(tasks.slice(0, 3), 'running'), null);
});

test('section filter preserves the running task and groups remaining sections in configured order', () => {
  const tasks = [
    { taskID: 'run', status: 'running', sectionID: 'hidden' },
    { taskID: 'a', status: 'todo', sectionID: 'morning' },
    { taskID: 'b', status: 'todo', sectionID: 'night' },
    { taskID: 'unknown', status: 'todo', sectionID: 'missing' },
  ];
  const visible = visibleTasksForSectionsV2(tasks, ['hidden', 'night']);
  assert.deepEqual(visible.map(task => task.taskID), ['run', 'a', 'unknown']);
  assert.deepEqual(visibleTasksForSectionsV2(tasks, []).map(task => task.taskID), ['run', 'a', 'b', 'unknown']);
  const groups = sectionGroupsV2(visible.filter(task => task.status !== 'running'), [
    { sectionID: 'night', name: '夜', displayOrder: 1, enabled: true },
    { sectionID: 'morning', name: '朝', displayOrder: 0, enabled: true },
  ]);
  assert.deepEqual(groups.map(group => [group.section.name, group.tasks.map(task => task.taskID)]), [['朝', ['a']], ['時間帯未設定', ['unknown']]]);
});

test('estimated completion adds the task estimate to its original start timestamp', () => {
  assert.equal(estimatedCompletionAtV2({ startedAt: '2026-12-21T09:00:00+09:00', estimateMinutes: 25 }).toISOString(), '2026-12-21T00:25:00.000Z');
  assert.equal(estimatedCompletionAtV2({ startedAt: '', estimateMinutes: 25 }), null);
});

test('missing daily start time uses the confirmed start of the same execution', () => {
  const task = { taskID: 'task', activeExecutionID: 'execution', estimateMinutes: 25 };
  const log = { events: [
    { assignmentStatus: 'confirmed', kind: 'started', taskID: 'task', executionID: 'other', occurredAt: '2026-12-21T04:00:00Z' },
    { assignmentStatus: 'confirmed', kind: 'started', taskID: 'task', executionID: 'execution', occurredAt: '2026-12-21T07:06:51Z' },
  ] };
  const now = new Date('2026-12-21T12:00:00Z');
  assert.equal(estimatedCompletionAtV2(task, log).toISOString(), '2026-12-21T07:31:51.000Z');
  assert.equal(validateSpecifiedEndTimeV2('2026-12-21T18:30', task, now, log).at.toISOString(), '2026-12-21T09:30:00.000Z');
  assert.equal(validateSpecifiedEndTimeV2('2026-12-21T16:00', task, now, log).ok, false);
  assert.equal(validateSpecifiedEndTimeV2('2026-12-21T18:30', task, now, {events:[log.events[0]]}).ok, false);
  assert.equal(validateSpecifiedEndTimeV2('2026-12-21T18:30', task, now, {events:[...log.events, log.events[1]]}).ok, false);
});
