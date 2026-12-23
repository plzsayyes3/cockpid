import assert from 'node:assert/strict';
import test from 'node:test';
import { createOperationJournalV2 } from './operation-journal-v2.js';

const op = (overrides = {}) => ({ dateKey: '2026-12-19', taskID: '63da67af-7920-430d-94ed-405822a30731',
  kind: 'started', occurredAt: '2026-12-19T09:00:00+09:00', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
  eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID: 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d', ...overrides });

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), values };
}

test('journal persists an operation and treats an identical enqueue as an idempotent retry', () => {
  const storage = memoryStorage();
  const journal = createOperationJournalV2({ storage });
  assert.equal(journal.enqueue(op()), true);
  assert.equal(journal.enqueue(op()), false);
  assert.deepEqual(journal.list(), [op()]);
  const reopened = createOperationJournalV2({ storage });
  assert.deepEqual(reopened.list(), [op()]);
});

test('journal rejects operation ID reuse with different content and malformed operations', () => {
  const journal = createOperationJournalV2({ storage: memoryStorage() });
  journal.enqueue(op());
  assert.throws(() => journal.enqueue(op({ kind: 'completed' })), /already used/i);
  assert.throws(() => journal.enqueue(op({ operationID: 'bad' })), /UUID/i);
});

test('journal validates that each event belongs to the supplied 04:00 JST operational date', () => {
  const journal = createOperationJournalV2({ storage: memoryStorage() });
  assert.throws(() => journal.enqueue(op({ occurredAt: '2026-12-18T18:59:00Z' })), /operational date/i);
  assert.equal(journal.list().length, 0);
});

test('replay stops at the first failure and leaves failed and later operations queued', async () => {
  const journal = createOperationJournalV2({ storage: memoryStorage() });
  const first = op();
  const second = op({ operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', kind: 'paused', occurredAt: '2026-12-19T09:05:00+09:00' }); delete second.executionID;
  journal.enqueue(first); journal.enqueue(second);
  const seen = [];
  await assert.rejects(journal.replay(async operation => {
    seen.push(operation.operationID);
    if (operation.kind === 'paused') throw new Error('network unavailable');
  }), /network unavailable/);
  assert.deepEqual(seen, [first.operationID, second.operationID]);
  assert.deepEqual(journal.list(), [second]);
});

test('successful replay acknowledges only the committed operation and keeps new arrivals', async () => {
  const journal = createOperationJournalV2({ storage: memoryStorage() });
  const first = op(); journal.enqueue(first);
  const result = await journal.replay(async operation => {
    const arriving = op({ operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', kind: 'paused', occurredAt: '2026-12-19T09:05:00+09:00' }); delete arriving.executionID; journal.enqueue(arriving);
    return { alreadyApplied: false, operationID: operation.operationID };
  });
  assert.equal(result.applied, 1);
  assert.equal(journal.list().length, 1);
  assert.notEqual(journal.list()[0].operationID, first.operationID);
});

test('interruption after midnight remains on the original operational day until 04:00 JST', () => {
 const storage=memoryStorage(),journal=createOperationJournalV2({storage});
 const finish=op({kind:'completed',occurredAt:'2026-12-20T03:59:00+09:00',duplicateTaskID:'0bf182b8-0955-48c7-89dc-2e813c77287b'});delete finish.executionID;
 assert.equal(journal.enqueue(finish),true);
 assert.deepEqual(createOperationJournalV2({storage}).list(),[finish]);
 assert.equal(journal.enqueue({...finish,operationID:'80a39dd0-e47f-42ed-9987-8622b2064114',occurredAt:'2026-12-20T04:00:00+09:00'}),true);
 assert.throws(()=>journal.enqueue(op({occurredAt:'2026-12-20T04:00:00+09:00'})),/operational date/i);
});
