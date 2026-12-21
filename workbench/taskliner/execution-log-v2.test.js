import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeExecutionLogV2, encodeExecutionLogV2, mergeExecutionLogV2 } from './execution-log-v2.js';

const fixture = () => JSON.parse(JSON.stringify({
  schemaVersion: 2,
  operationalDate: '2026-12-17',
  events: [{
    eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
    assignmentStatus: 'confirmed',
    taskID: '63da67af-7920-430d-94ed-405822a30731',
    executionID: 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d',
    kind: 'started',
    occurredAt: '2026-12-17T21:55:00+09:00',
    taskTitleSnapshot: '作業を続ける',
    sectionIDSnapshot: 'cc60b332-6f32-4562-8681-402a7d3b7af6',
    extensions: { keep: true },
  }],
}));
const event = (eventID, operationID, title) => ({
  eventID, operationID, assignmentStatus: 'confirmed',
  taskID: '63da67af-7920-430d-94ed-405822a30731',
  executionID: 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d',
  kind: 'completed', occurredAt: '2026-12-17T22:00:00+09:00',
  taskTitleSnapshot: title, sectionIDSnapshot: 'cc60b332-6f32-4562-8681-402a7d3b7af6',
});
const id2 = 'c0880805-4b5a-4211-9324-44c87a2a2c88';
const op2 = '80a39dd0-e47f-42ed-9987-8622b2064114';

test('execution log codec round-trips fixture and unknown payload fields', () => {
  const input = fixture();
  input.futureEnvelope = { nested: [1, null, { keep: 'yes' }] };
  const decoded = decodeExecutionLogV2(JSON.stringify(input), '2026-12-17');
  assert.deepEqual(JSON.parse(encodeExecutionLogV2(decoded)), input);
});

test('execution log codec rejects wrong date and duplicate event or operation IDs', () => {
  const input = fixture();
  assert.throws(() => decodeExecutionLogV2(JSON.stringify(input), '2026-12-18'), /date mismatch/i);
  const duplicateEvent = fixture(); duplicateEvent.events.push({ ...duplicateEvent.events[0] });
  assert.throws(() => decodeExecutionLogV2(JSON.stringify(duplicateEvent)), /duplicate.*eventID/i);
  const duplicateOperation = fixture(); duplicateOperation.events.push(event(id2, duplicateOperation.events[0].operationID, 'other'));
  assert.throws(() => decodeExecutionLogV2(JSON.stringify(duplicateOperation)), /duplicate.*operationID/i);
});

test('event log merge unions independent event IDs and deduplicates identical retries', () => {
  const base = fixture();
  const local = structuredClone(base), remote = structuredClone(base);
  const localEvent = event(id2, op2, 'local event');
  const remoteEvent = event('d414ac33-10b2-41d5-873f-880950bfa50a', 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470', 'remote event');
  local.events.push(localEvent); remote.events.push(remoteEvent, structuredClone(localEvent));
  const result = mergeExecutionLogV2({ base, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.document.events.map(item => item.eventID), [base.events[0].eventID, id2, remoteEvent.eventID]);
});

test('event ID collision with different content stops and keeps remote event', () => {
  const base = fixture();
  const local = structuredClone(base), remote = structuredClone(base);
  const collisionID = 'd414ac33-10b2-41d5-873f-880950bfa50a';
  local.events.push(event(collisionID, 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470', 'local payload'));
  remote.events.push(event(collisionID, 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470', 'remote payload'));
  const result = mergeExecutionLogV2({ base, local, remote });
  assert.ok(result.conflicts.some(conflict => conflict.type === 'event-id' && conflict.eventID === collisionID));
  assert.equal(result.document.events.find(item => item.eventID === collisionID).taskTitleSnapshot, 'remote payload');
});

test('operation ID reuse across different events stops and leaves the event unassigned intact', () => {
  const base = fixture();
  const local = structuredClone(base), remote = structuredClone(base);
  const reused = base.events[0].operationID;
  const unassigned = {
    eventID: 'd414ac33-10b2-41d5-873f-880950bfa50a', operationID: 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470',
    assignmentStatus: 'unassigned', legacyTaskKey: 'legacy-key-opaque',
    legacyPayload: { source: 'v1', opaqueValue: 'keep' }, kind: 'completed',
    occurredAt: '2026-12-17T23:00:00+09:00', taskTitleSnapshot: '未確認',
  };
  local.events.push(event(id2, reused, 'local'));
  remote.events.push(unassigned);
  const result = mergeExecutionLogV2({ base, local, remote });
  assert.ok(result.conflicts.some(conflict => conflict.type === 'operation-id' && conflict.operationID === reused));
  assert.equal(result.conflicts.find(conflict => conflict.type === 'operation-id').events.length, 2);
  assert.deepEqual(result.document.events.find(item => item.eventID === unassigned.eventID), unassigned);
  assert.equal(result.document.events.find(item => item.operationID === reused).eventID, base.events[0].eventID);
});
