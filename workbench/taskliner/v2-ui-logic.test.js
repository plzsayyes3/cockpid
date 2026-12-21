import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTaskAfterV2, estimatedCompletionAtV2 } from './v2-ui-logic.js';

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
