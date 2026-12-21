import assert from 'node:assert/strict';
import test from 'node:test';
import { operationalDateV2, planTransitionsV2, applyTransitionV2 } from './day-transition-v2.js';

const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const taskID = '63da67af-7920-430d-94ed-405822a30731';
const executionID = 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d';
const settings = { timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240 };
const day = (operationalDate, tasks = []) => ({ schemaVersion: 2, operationalDate, tasks });

test('operational date changes exactly at the configured local boundary', () => {
  assert.equal(operationalDateV2('2026-12-18T03:59:59+09:00', settings), '2026-12-17');
  assert.equal(operationalDateV2('2026-12-18T04:00:00+09:00', settings), '2026-12-18');
  assert.equal(operationalDateV2('2026-12-18T04:00:01+09:00', settings), '2026-12-18');
  assert.equal(operationalDateV2('2027-01-01T03:59:00+09:00', settings), '2026-12-31');
});

test('catch-up moves unfinished tasks directly to today while completed tasks remain', () => {
  const source = day('2026-02-28', [
    { taskID, title: '継続', status: 'running', sectionID, orderKey: 'a0', estimateMinutes: 10, activeExecutionID: executionID, startedAt: '2026-02-27T23:55:00+09:00' },
    { taskID: 'cd4be701-2863-42fb-8a8a-9e848726cc47', title: '後回し', status: 'deferred', sectionID, orderKey: 'a1', estimateMinutes: 5 },
    { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: '完了', status: 'completed', sectionID, orderKey: 'a2', estimateMinutes: 5 },
  ]);
  const transitions = planTransitionsV2({ dailyDocuments: [source], now: '2026-03-01T04:00:00+09:00', settings });
  assert.equal(transitions.length, 2);
  assert.ok(transitions.every(item => item.targetDate === '2026-03-01'));
  const first = applyTransitionV2(transitions[0], source, day('2026-03-01'));
  assert.equal(first.sourceDay.tasks.length, 2);
  assert.equal(first.targetDay.tasks[0].taskID, taskID);
  assert.equal(first.targetDay.tasks[0].activeExecutionID, executionID);
  assert.equal(first.targetDay.tasks[0].startedAt, '2026-02-27T23:55:00+09:00');
});

test('transition identity and apply are idempotent across retries and missed days', () => {
  const source = day('2026-12-30', [{ taskID, title: '連続', status: 'running', sectionID, orderKey: 'c0', estimateMinutes: 60, activeExecutionID: executionID, startedAt: '2026-12-29T21:55:00+09:00' }]);
  const now = '2027-01-02T08:00:00+09:00';
  const planned = planTransitionsV2({ dailyDocuments: [source], now, settings });
  const repeated = planTransitionsV2({ dailyDocuments: [source], now, settings });
  assert.equal(planned[0].transitionID, repeated[0].transitionID);
  const moved = applyTransitionV2(planned[0], source, day('2027-01-02'));
  const retry = applyTransitionV2(planned[0], moved.sourceDay, moved.targetDay);
  assert.equal(retry.targetDay.tasks.length, 1);
  assert.deepEqual(retry.sourceDay, moved.sourceDay);
  assert.equal(retry.applied, false);
});

test('a target with a different copy of the same stable ID reports conflict and preserves source', () => {
  const source = day('2026-12-17', [{ taskID, title: '元の名前', status: 'todo', sectionID, orderKey: 'a0', estimateMinutes: 5 }]);
  const target = day('2026-12-18', [{ taskID, title: '別の名前', status: 'todo', sectionID, orderKey: 'b0', estimateMinutes: 5 }]);
  const transition = planTransitionsV2({ dailyDocuments: [source], now: '2026-12-18T10:00:00+09:00', settings })[0];
  const result = applyTransitionV2(transition, source, target);
  assert.equal(result.conflict, true);
  assert.equal(result.sourceDay.tasks.length, 1);
  assert.equal(result.targetDay.tasks[0].title, '別の名前');
});

test('transition ordering and generated order keys stay deterministic at leap and year boundaries', () => {
  const tasks = [
    { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: 'B', status: 'todo', sectionID, orderKey: 'a1', estimateMinutes: 1 },
    { taskID, title: 'A', status: 'todo', sectionID, orderKey: 'a0', estimateMinutes: 1 },
  ];
  const source = day('2024-02-28', tasks);
  const transitions = planTransitionsV2({ dailyDocuments: [source], now: '2024-02-29T04:00:00+09:00', settings });
  assert.deepEqual(transitions.map(item => item.taskID), [taskID, 'e978c3ce-efca-4d66-96cf-a4bf974f8a62']);
  let result = { sourceDay: source, targetDay: day('2024-02-29', [{ taskID: 'cd4be701-2863-42fb-8a8a-9e848726cc47', title: '既存', status: 'todo', sectionID, orderKey: 'c0', estimateMinutes: 1 }]) };
  for (const transition of transitions) result = applyTransitionV2(transition, result.sourceDay, result.targetDay);
  assert.equal(result.targetDay.tasks.length, 3);
  assert.equal(new Set(result.targetDay.tasks.map(task => task.orderKey)).size, 3);
});
