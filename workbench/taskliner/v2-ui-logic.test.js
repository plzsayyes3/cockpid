import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTaskAfterV2, estimatedCompletionAtV2, validateSpecifiedEndTimeV2 } from './v2-ui-logic.js';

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
