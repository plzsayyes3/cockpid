import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskOperationCoordinatorV2 } from './task-operation-coordinator-v2.js';
import { createOperationJournalV2 } from './operation-journal-v2.js';
import { encodeDailyV2 } from './daily-document-v2.js';
import { encodeExecutionLogV2, decodeExecutionLogV2 } from './execution-log-v2.js';

const dateKey = '2026-12-19';
const taskID = '63da67af-7920-430d-94ed-405822a30731';
const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const ids = ['16ce4ad4-da14-4c17-91dc-4eb990de8af1', '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d',
  'b05512d0-f6da-4d50-a9be-3962e4d0b13d', '99d3134d-580d-4503-91f7-834c94ac4510'];

function setup({ failCommit = false } = {}) {
  const dailyPath = `09_taskchute/v2/daily/${dateKey}.json`;
  const logPath = `09_taskchute/v2/execution-logs/${dateKey}.json`;
  let head = 'head-0';
  let fail = failCommit;
  let commits = 0;
  const contents = {
    [dailyPath]: encodeDailyV2({ schemaVersion: 2, operationalDate: dateKey, tasks: [
      { taskID, title: '作業', status: 'todo', sectionID, orderKey: 'a0', estimateMinutes: 25 },
    ] }),
    [logPath]: encodeExecutionLogV2({ schemaVersion: 2, operationalDate: dateKey, events: [] }),
  };
  const repository = {
    get commits() { return commits; },
    async readFiles(paths) { return { headSHA: head, files: Object.fromEntries(paths.map(path => [path, { text: contents[path], sha: `sha-${head}` }]).filter(([, value]) => value.text)) }; },
    async commitV2Changes({ expectedHead, files }) {
      if (fail) throw new Error('offline');
      assert.equal(expectedHead, head);
      Object.assign(contents, files);
      commits++;
      head = `head-${commits}`;
      return { commitSHA: head, verified: true };
    },
    readCurrent() { return { daily: JSON.parse(contents[dailyPath]), log: decodeExecutionLogV2(contents[logPath], dateKey) }; },
  };
  const memory = new Map();
  const journal = createOperationJournalV2({ storage: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) } });
  let nextID = 0;
  const coordinator = createTaskOperationCoordinatorV2({ repository, journal,
    now: () => new Date('2026-12-19T09:00:00+09:00'), createID: () => ids[nextID++] });
  return { coordinator, journal, repository, setFail(value) { fail = value; } };
}

test('operation coordinator persists before network and replays a start plus completion in order', async () => {
  const { coordinator, journal, repository } = setup();
  const started = await coordinator.perform({ dateKey, taskID, kind: 'started' });
  assert.equal(started.status, 'saved');
  assert.equal(repository.readCurrent().daily.tasks[0].status, 'running');
  assert.equal(journal.list().length, 0);
  const finished = await coordinator.perform({ dateKey, taskID, kind: 'completed', occurredAt: '2026-12-19T09:12:00+09:00' });
  assert.equal(finished.status, 'saved');
  assert.equal(repository.readCurrent().daily.tasks[0].status, 'completed');
  assert.deepEqual(repository.readCurrent().log.events.map(event => event.kind), ['started', 'completed']);
  assert.equal(repository.commits, 2);
});

test('failed online action stays queued and a later retry commits once', async () => {
  const { coordinator, journal, repository, setFail } = setup({ failCommit: true });
  const result = await coordinator.perform({ dateKey, taskID, kind: 'started' });
  assert.equal(result.status, 'queued');
  assert.equal(repository.commits, 0);
  assert.equal(journal.list().length, 1);
  setFail(false);
  const replay = await coordinator.replay();
  assert.deepEqual(replay, { applied: 1, remaining: 0 });
  assert.equal(repository.readCurrent().daily.tasks[0].status, 'running');
  assert.equal(repository.commits, 1);
});
