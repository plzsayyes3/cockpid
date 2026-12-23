import assert from 'node:assert/strict';
import test from 'node:test';
import { addTaskV2, addTasksV2, updateTaskV2, removeTaskV2, reorderTasksV2 } from './daily-mutations-v2.js';

const date = '2026-12-19';
const section = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const taskID = 'c395b966-0735-4b57-b6b5-7399c2af7b11';
const base = { schemaVersion: 2, operationalDate: date, tasks: [{ taskID, title: 'old', status: 'todo', sectionID: section, orderKey: 'a0', estimateMinutes: 10, extensions: { keep: true } }] };

test('addTaskV2 appends a stable-ID task without changing existing data', () => {
  const added = addTaskV2(base, { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: 'new', sectionID: section, estimateMinutes: 5 });
  assert.equal(added.tasks.length, 2);
  assert.equal(added.tasks[1].title, 'new');
  assert.notEqual(added.tasks[0].orderKey, added.tasks[1].orderKey);
  assert.deepEqual(added.tasks[0].extensions, { keep: true });
  assert.equal(base.tasks.length, 1);
});

test('addTasksV2 appends a repeat batch in one result and preserves template references', () => {
  const added = addTasksV2(base, [
    { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: 'repeat', sectionID: section, estimateMinutes: 5, masterID: 'ba3c487a-a56d-4544-b4bc-81199061a26d', repeatID: 'a4a2db20-14c2-42be-82f6-c890e39e06f3' },
  ]);
  assert.equal(added.tasks.length, 2);
  assert.equal(added.tasks[1].repeatID, 'a4a2db20-14c2-42be-82f6-c890e39e06f3');
  assert.equal(added.tasks[1].masterID, 'ba3c487a-a56d-4544-b4bc-81199061a26d');
  assert.throws(() => addTasksV2(base, [{ title: 'bad', sectionID: section }]), /UUID/i);
});

test('updateTaskV2 changes only requested editable fields and refuses active identity changes', () => {
  const updated = updateTaskV2(base, taskID, { title: 'renamed', estimateMinutes: 20 });
  assert.equal(updated.tasks[0].title, 'renamed');
  assert.equal(updated.tasks[0].estimateMinutes, 20);
  assert.deepEqual(updated.tasks[0].extensions, { keep: true });
  assert.throws(() => updateTaskV2(base, taskID, { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62' }), /editable/i);
});

test('updateTaskV2 can change or clear planned time and deep link without losing extensions', () => {
  const initial = { ...base, tasks: [{ ...base.tasks[0], plannedTime: '09:30', link: { url: 'https://old.example', label: 'old' } }] };
  const updated = updateTaskV2(initial, taskID, { plannedTime: '10:15', link: { url: 'taskliner://open/today', label: '今日' } });
  assert.equal(updated.tasks[0].plannedTime, '10:15');
  assert.deepEqual(updated.tasks[0].link, { url: 'taskliner://open/today', label: '今日' });
  assert.deepEqual(updated.tasks[0].extensions, { keep: true });
  const cleared = updateTaskV2(updated, taskID, { plannedTime: '', link: undefined });
  assert.equal('plannedTime' in cleared.tasks[0], false);
  assert.equal('link' in cleared.tasks[0], false);
});

test('updateTaskV2 can atomically reassign a planned task section', () => {
  const target = '04000000-0000-4000-8000-000000000004';
  const updated = updateTaskV2(base, taskID, { plannedTime: '08:30', sectionID: target });
  assert.equal(updated.tasks[0].plannedTime, '08:30');
  assert.equal(updated.tasks[0].sectionID, target);
  assert.equal(base.tasks[0].sectionID, section);
  assert.throws(() => updateTaskV2(base, taskID, { sectionID: 'not-a-uuid' }), /UUID/i);
});

test('removeTaskV2 removes only the selected non-running task', () => {
  const removed = removeTaskV2(base, taskID);
  assert.deepEqual(removed.tasks, []);
  assert.equal(base.tasks.length, 1);
  assert.throws(() => removeTaskV2({ ...base, tasks: [{ ...base.tasks[0], status: 'running', activeExecutionID: 'cd4be701-2863-42fb-8a8a-9e848726cc47' }] }, taskID), /running/i);
});

test('reorderTasksV2 persists the requested order while preserving task fields', () => {
  const secondID = 'e978c3ce-efca-4d66-96cf-a4bf974f8a62';
  const document = { ...base, tasks: [base.tasks[0], { ...base.tasks[0], taskID: secondID, title: 'second', orderKey: 'a1', link: { url: 'https://example.com' } }] };
  const reordered = reorderTasksV2(document, [secondID, taskID]);
  assert.deepEqual(reordered.tasks.map(task => task.taskID), [secondID, taskID]);
  assert.ok(reordered.tasks[0].orderKey < reordered.tasks[1].orderKey);
  assert.deepEqual(reordered.tasks[0].link, { url: 'https://example.com' });
  assert.deepEqual(reordered.tasks[1].extensions, { keep: true });
  assert.deepEqual(document.tasks.map(task => task.taskID), [taskID, secondID]);
});

test('reorderTasksV2 rejects duplicate, missing, or unknown task IDs', () => {
  const secondID = 'e978c3ce-efca-4d66-96cf-a4bf974f8a62';
  const document = { ...base, tasks: [base.tasks[0], { ...base.tasks[0], taskID: secondID, orderKey: 'a1' }] };
  assert.throws(() => reorderTasksV2(document, [taskID, taskID]), /every task exactly once/i);
  assert.throws(() => reorderTasksV2(document, [taskID]), /every task exactly once/i);
  assert.throws(() => reorderTasksV2(document, [taskID, '8f76c1df-4a0d-4ce0-84c4-b11c88883aba']), /every task exactly once/i);
});
