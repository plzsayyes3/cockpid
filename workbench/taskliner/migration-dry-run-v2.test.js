import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareExecutionLogMigrationV2 } from './migration-dry-run-v2.js';

const date = '2026-12-18';
const taskID = '63da67af-7920-430d-94ed-405822a30731';
const sectionID = 'cc60b332-6f32-4562-8681-402a7d3b7af6';
const executionID = 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d';
const sharedOperationID = '16ce4ad4-da14-4c17-91dc-4eb990de8af1';
const sourcePath = `09_taskchute/execution-logs/${date}.json`;

function input() {
  const started = { dateKey: date, eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', operationID: sharedOperationID,
    taskID, taskKey: 'legacy-key', kind: 'started', occurredAt: '2026-12-18T09:00:00+09:00', taskTitleSnapshot: '作業' };
  const ended = { dateKey: date, eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', operationID: sharedOperationID,
    taskID, taskKey: 'legacy-key', kind: 'ended', occurredAt: '2026-12-18T09:30:00+09:00', taskTitleSnapshot: '作業', stateAfter: { actualMinutes: 30 } };
  return { sourcePath, sourceText: JSON.stringify({ dateKey: date, events: [started, ended] }),
    dailyTasks: [{ taskID, title: '作業', sectionID }], mappings: {} };
}

test('dry run retains source events and makes every generated operation ID unique and deterministic', () => {
  const source = input();
  const before = source.sourceText;
  const first = prepareExecutionLogMigrationV2(source);
  const second = prepareExecutionLogMigrationV2(source);
  assert.equal(first.status, 'ready');
  assert.deepEqual(first.document, second.document);
  assert.notEqual(first.document.events[0].operationID, first.document.events[1].operationID);
  assert.equal(first.document.events[0].extensions.legacyOperationID, sharedOperationID);
  assert.deepEqual(first.document.events[1].legacyPayload.stateAfter, { actualMinutes: 30 });
  assert.equal(first.document.events[0].assignmentStatus, 'unassigned');
  assert.equal(source.sourceText, before);
});

test('only an explicit stable-ID mapping can assign a legacy event', () => {
  const source = input();
  const startedID = JSON.parse(source.sourceText).events[0].eventID;
  source.mappings[startedID] = { taskID, executionID, sectionIDSnapshot: sectionID };
  const result = prepareExecutionLogMigrationV2(source);
  assert.equal(result.document.events[0].assignmentStatus, 'confirmed');
  assert.equal(result.document.events[0].taskID, taskID);
  assert.equal(result.document.events[0].executionID, executionID);
  assert.equal(result.document.events[1].assignmentStatus, 'unassigned');
});

test('mapping to an absent task is blocked and invalid source dates are rejected', () => {
  const source = input();
  const eventID = JSON.parse(source.sourceText).events[0].eventID;
  source.mappings[eventID] = { taskID: '80a39dd0-e47f-42ed-9987-8622b2064114', executionID, sectionIDSnapshot: sectionID };
  assert.throws(() => prepareExecutionLogMigrationV2(source), /not present/i);
  source.mappings = {};
  source.sourceText = source.sourceText.replace(date, '2026-12-17');
  assert.throws(() => prepareExecutionLogMigrationV2(source), /date/i);
});

test('events are routed by the v2 04:00 JST boundary while preserving their original date key', () => {
  const source = input();
  const doc = JSON.parse(source.sourceText);
  doc.events[0].occurredAt = '2026-12-17T18:59:00Z'; // 2026-12-18 03:59 JST
  source.sourceText = JSON.stringify(doc);
  const result = prepareExecutionLogMigrationV2(source);
  const previousDay = result.documents.find(item => item.operationalDate === '2026-12-17');
  assert.ok(previousDay);
  assert.equal(previousDay.document.events[0].legacyPayload.dateKey, date);
  assert.equal(previousDay.document.events[0].assignmentStatus, 'unassigned');
});

test('a duplicated legacy event ID cannot cause one manual mapping to assign multiple events', () => {
  const source = input();
  const doc = JSON.parse(source.sourceText);
  doc.events[1].eventID = doc.events[0].eventID;
  source.sourceText = JSON.stringify(doc);
  source.mappings[doc.events[0].eventID] = { taskID, executionID, sectionIDSnapshot: sectionID };
  const result = prepareExecutionLogMigrationV2(source);
  const statuses = result.document.events.map(event => event.assignmentStatus);
  assert.deepEqual(statuses, ['confirmed', 'unassigned']);
  assert.notEqual(result.document.events[0].eventID, result.document.events[1].eventID);
});
