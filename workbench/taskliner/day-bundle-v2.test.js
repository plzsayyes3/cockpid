import assert from 'node:assert/strict';
import test from 'node:test';
import { commitDayBundleV2 } from './day-bundle-v2.js';
import { decodeDailyV2 } from './daily-document-v2.js';
import { decodeExecutionLogV2 } from './execution-log-v2.js';

const date = '2026-12-19';
const daily = { schemaVersion: 2, operationalDate: date, tasks: [], extensions: { source: 'test' } };
const executionLog = { schemaVersion: 2, operationalDate: date, events: [], extensions: { retained: true } };

test('daily and execution log are validated and sent in one v2 repository commit', async () => {
  const calls = [];
  const repository = { async commitV2Changes(value) { calls.push(value); return { verified: true }; } };
  const result = await commitDayBundleV2({ repository, expectedHead: 'head-sha', daily, executionLog, operationID: 'op-1' });
  assert.deepEqual(result, { verified: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].expectedHead, 'head-sha');
  assert.equal(calls[0].operationID, 'op-1');
  assert.deepEqual(Object.keys(calls[0].files).sort(), [
    '09_taskchute/v2/daily/2026-12-19.json', '09_taskchute/v2/execution-logs/2026-12-19.json',
  ]);
  assert.equal(decodeDailyV2(calls[0].files['09_taskchute/v2/daily/2026-12-19.json']).extensions.source, 'test');
  assert.equal(decodeExecutionLogV2(calls[0].files['09_taskchute/v2/execution-logs/2026-12-19.json']).extensions.retained, true);
});

test('date mismatch and invalid documents stop before any repository write', async () => {
  let writes = 0;
  const repository = { async commitV2Changes() { writes++; } };
  await assert.rejects(commitDayBundleV2({ repository, expectedHead: 'head', daily,
    executionLog: { ...executionLog, operationalDate: '2026-12-18' } }), /same operational date/i);
  await assert.rejects(commitDayBundleV2({ repository, expectedHead: 'head', daily: { ...daily, tasks: null }, executionLog }), /daily/i);
  assert.equal(writes, 0);
});

test('missing repository and stale snapshot identifiers fail closed', async () => {
  await assert.rejects(commitDayBundleV2({ expectedHead: 'head', daily, executionLog }), /repository/i);
  await assert.rejects(commitDayBundleV2({ repository: { commitV2Changes() {} }, expectedHead: '', daily, executionLog }), /expectedHead/i);
});
