import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeDailyV2 } from './daily-merge-v2.js';

const ids = {
  a: '63da67af-7920-430d-94ed-405822a30731',
  b: 'a4a2db20-14c2-42be-82f6-c890e39e06f3',
  c: 'ba3c487a-a56d-4544-b4bc-81199061a26d',
  section: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5',
};
const task = (taskID, title, orderKey, extra = {}) => ({ taskID, title, status: 'todo', sectionID: ids.section, orderKey, estimateMinutes: 5, ...extra });
const day = tasks => ({ schemaVersion: 2, operationalDate: '2026-12-18', tasks });
const base = () => day([task(ids.a, 'A', 'a'), task(ids.b, 'B', 'b')]);

test('daily merge combines independent field edits to the same task', () => {
  const original = base();
  const local = structuredClone(original);
  const remote = structuredClone(original);
  local.tasks[0].title = 'A local';
  remote.tasks[0].estimateMinutes = 15;
  const result = mergeDailyV2({ base: original, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.document.tasks[0].title, 'A local');
  assert.equal(result.document.tasks[0].estimateMinutes, 15);
});

test('daily merge combines edits to different tasks', () => {
  const original = base();
  const local = structuredClone(original);
  const remote = structuredClone(original);
  local.tasks[0].title = 'A local';
  remote.tasks[1].estimateMinutes = 15;
  const result = mergeDailyV2({ base: original, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.document.tasks[0].title, 'A local');
  assert.equal(result.document.tasks[1].estimateMinutes, 15);
});

test('daily merge preserves an insertion between existing tasks', () => {
  const original = base();
  const inserted = task(ids.c, 'Inserted', 'a1');
  const local = day([original.tasks[0], inserted, original.tasks[1]]);
  const remote = structuredClone(original);
  const result = mergeDailyV2({ base: original, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.document.tasks.map(item => item.taskID), [ids.a, ids.c, ids.b]);
});

test('daily merge preserves independent unknown fields at document and task scope', () => {
  const original = base();
  original.extensions = { existing: true, nested: { retained: 1 } };
  original.tasks[0].extensions = { existing: true, nested: { retained: 1 } };
  const local = structuredClone(original);
  const remote = structuredClone(original);
  local.extensions.nested.local = 'keep';
  remote.extensions.nested.remote = 'keep';
  local.tasks[0].extensions.nested.local = 'keep';
  remote.tasks[0].extensions.nested.remote = 'keep';
  const result = mergeDailyV2({ base: original, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.document.extensions.nested, { retained: 1, local: 'keep', remote: 'keep' });
  assert.deepEqual(result.document.tasks[0].extensions.nested, { retained: 1, local: 'keep', remote: 'keep' });
});

test('daily merge reports a same-field conflict and retains the remote candidate', () => {
  const original = base();
  const local = structuredClone(original);
  const remote = structuredClone(original);
  local.tasks[0].title = 'A local';
  remote.tasks[0].title = 'A remote';
  const result = mergeDailyV2({ base: original, local, remote });
  assert.equal(result.document.tasks[0].title, 'A remote');
  assert.ok(result.conflicts.some(conflict => conflict.type === 'field' && conflict.taskID === ids.a && conflict.field === 'title'));
});

test('daily merge reports delete-versus-edit and retains the edited task', () => {
  const original = base();
  const local = day(original.tasks.slice(1));
  const remote = structuredClone(original);
  remote.tasks[0].title = 'A changed remotely';
  const result = mergeDailyV2({ base: original, local, remote });
  assert.ok(result.document.tasks.some(item => item.taskID === ids.a && item.title === 'A changed remotely'));
  assert.ok(result.conflicts.some(conflict => conflict.type === 'delete-edit' && conflict.taskID === ids.a));
});

test('daily merge reports concurrent order changes and retains remote order', () => {
  const original = day([task(ids.a, 'A', 'a'), task(ids.b, 'B', 'b'), task(ids.c, 'C', 'c')]);
  const local = day([original.tasks[1], original.tasks[0], original.tasks[2]]);
  const remote = day([original.tasks[0], original.tasks[2], original.tasks[1]]);
  const result = mergeDailyV2({ base: original, local, remote });
  assert.ok(result.conflicts.some(conflict => conflict.type === 'order'));
  assert.deepEqual(result.document.tasks.map(item => item.taskID), [ids.a, ids.c, ids.b]);
});

test('daily merge reports duplicate order keys created by independent edits', () => {
  const original = base();
  const local = structuredClone(original);
  const remote = structuredClone(original);
  local.tasks[0].orderKey = 'same';
  remote.tasks[1].orderKey = 'same';
  const result = mergeDailyV2({ base: original, local, remote });
  assert.ok(result.conflicts.some(conflict => conflict.type === 'order-key'));
});

