import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeDailyV2 } from './daily-document-v2.js';
import { encodeExecutionLogV2, decodeExecutionLogV2 } from './execution-log-v2.js';
import { executeTaskOperationV2 } from './task-operation-v2.js';

const date = '2026-12-19';
const taskID = '63da67af-7920-430d-94ed-405822a30731';
const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const executionID = 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d';

function memoryRepository(status = 'todo', { anotherRunning = false } = {}) {
  let head = 'head-0';
  let commits = 0;
  let contents = {
    [`09_taskchute/v2/daily/${date}.json`]: encodeDailyV2({ schemaVersion: 2, operationalDate: date, tasks: [
      { taskID, title: '作業', status, sectionID, orderKey: 'a0', estimateMinutes: 25, extensions: { keep: true } },
      ...(anotherRunning ? [{ taskID: '0bf182b8-0955-48c7-89dc-2e813c77287b', title: '別の実行中', status: 'running', sectionID, orderKey: 'a1', estimateMinutes: 5, activeExecutionID: '629fa5e7-0c4f-49dc-a7e7-3e8236201d72' }] : []),
    ] }),
    [`09_taskchute/v2/execution-logs/${date}.json`]: encodeExecutionLogV2({ schemaVersion: 2, operationalDate: date, events: [] }),
  };
  return {
    get commits() { return commits; },
    get contents() { return contents; },
    async readFiles(paths) {
      return { headSHA: head, files: Object.fromEntries(paths.filter(path => contents[path]).map(path => [path, { text: contents[path], sha: `sha-${head}` }])) };
    },
    async commitV2Changes({ expectedHead, files }) {
      if (expectedHead !== head) throw new Error('stale head');
      commits++;
      contents = { ...contents, ...files };
      head = `head-${commits}`;
      return { commitSHA: head, verified: true };
    },
  };
}

test('start and complete update JSON task state and event history in atomic commits', async () => {
  const repository = memoryRepository();
  const started = await executeTaskOperationV2({ repository, dateKey: date, taskID, kind: 'started',
    occurredAt: '2026-12-19T09:00:00+09:00', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
    eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID });
  assert.equal(started.committed, true);
  assert.equal(repository.commits, 1);
  const running = JSON.parse(repository.contents[`09_taskchute/v2/daily/${date}.json`]).tasks[0];
  assert.equal(running.status, 'running');
  assert.equal(running.activeExecutionID, executionID);
  assert.equal(running.startedAt, '2026-12-19T09:00:00+09:00');
  assert.equal(running.extensions.keep, true);
  let log = decodeExecutionLogV2(repository.contents[`09_taskchute/v2/execution-logs/${date}.json`], date);
  assert.equal(log.events[0].kind, 'started');

  await executeTaskOperationV2({ repository, dateKey: date, taskID, kind: 'completed',
    occurredAt: '2026-12-19T09:12:00+09:00', operationID: '80a39dd0-e47f-42ed-9987-8622b2064114',
    eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88' });
  assert.equal(repository.commits, 2);
  assert.equal(JSON.parse(repository.contents[`09_taskchute/v2/daily/${date}.json`]).tasks[0].status, 'completed');
  log = decodeExecutionLogV2(repository.contents[`09_taskchute/v2/execution-logs/${date}.json`], date);
  assert.deepEqual(log.events.map(event => event.kind), ['started', 'completed']);
  assert.equal(log.events[1].executionID, executionID);
});

test('invalid state transition and mismatched operation ID never write', async () => {
  const repository = memoryRepository('completed');
  await assert.rejects(executeTaskOperationV2({ repository, dateKey: date, taskID, kind: 'started',
    occurredAt: '2026-12-19T09:00:00+09:00', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
    eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID }), /cannot start/i);
  await assert.rejects(executeTaskOperationV2({ repository, dateKey: date, taskID, kind: 'completed',
    occurredAt: '2026-12-19T09:00:00+09:00', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
    eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed' }), /running/i);
  assert.equal(repository.commits, 0);
});

test('starting a task is refused when another task is already running', async () => {
  const repository = memoryRepository('todo', { anotherRunning: true });
  await assert.rejects(executeTaskOperationV2({ repository, dateKey: date, taskID, kind: 'started',
    occurredAt: '2026-12-19T09:00:00+09:00', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1',
    eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID }), /another task is already running/i);
  assert.equal(repository.commits, 0);
});

test('retry after an uncertain successful commit is idempotent by operation ID', async () => {
  const repository = memoryRepository();
  const args = { repository, dateKey: date, taskID, kind: 'started', occurredAt: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID };
  await executeTaskOperationV2(args);
  const retry = await executeTaskOperationV2(args);
  assert.equal(retry.alreadyApplied, true);
  assert.equal(repository.commits, 1);
  const log = decodeExecutionLogV2(repository.contents[`09_taskchute/v2/execution-logs/${date}.json`], date);
  assert.equal(log.events.length, 1);
});

test('retrying completion after its commit is idempotent and retains its execution identity', async () => {
  const repository = memoryRepository();
  const start = { repository, dateKey: date, taskID, kind: 'started', occurredAt: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID };
  await executeTaskOperationV2(start);
  const finish = { repository, dateKey: date, taskID, kind: 'completed', occurredAt: '2026-12-19T09:12:00+09:00',
    operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88' };
  await executeTaskOperationV2(finish);
  const retry = await executeTaskOperationV2(finish);
  assert.equal(retry.alreadyApplied, true);
  assert.equal(retry.committed, false);
  assert.equal(repository.commits, 2);
});

test('pause and resume preserve one execution ID; retrying an older event after progress fails closed', async () => {
  const repository = memoryRepository();
  const start = { repository, dateKey: date, taskID, kind: 'started', occurredAt: '2026-12-19T09:00:00+09:00',
    operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', executionID };
  await executeTaskOperationV2(start);
  const pause = { repository, dateKey: date, taskID, kind: 'paused', occurredAt: '2026-12-19T09:05:00+09:00',
    operationID: 'b05512d0-f6da-4d50-a9be-3962e4d0b13d', eventID: '99d3134d-580d-4503-91f7-834c94ac4510' };
  await executeTaskOperationV2(pause);
  const resume = { repository, dateKey: date, taskID, kind: 'resumed', occurredAt: '2026-12-19T09:10:00+09:00',
    operationID: 'f80add0f-bce6-4929-a0f4-5366321502b4', eventID: 'e31e4d92-9530-4dd1-84d3-27844a89f2d2' };
  await executeTaskOperationV2(resume);
  assert.equal(JSON.parse(repository.contents[`09_taskchute/v2/daily/${date}.json`]).tasks[0].activeExecutionID, executionID);
  const log = decodeExecutionLogV2(repository.contents[`09_taskchute/v2/execution-logs/${date}.json`], date);
  assert.deepEqual(log.events.map(event => event.executionID), [executionID, executionID, executionID]);
  await assert.rejects(executeTaskOperationV2(pause), /different execution event/i);
  assert.equal(repository.commits, 3);
});

for (const [minutes, expected] of [[12,13],[25,0],[30,0]]) {
  test('interruption atomically duplicates remaining estimate: '+minutes, async () => {
    const repository = memoryRepository();
    await executeTaskOperationV2({repository,dateKey:date,taskID,kind:'started',occurredAt:'2026-12-19T09:00:00+09:00',operationID:'16ce4ad4-da14-4c17-91dc-4eb990de8af1',eventID:'4807baa6-2ea2-4f95-b642-fd2aa00e59ed',executionID});
    const duplicateTaskID='0bf182b8-0955-48c7-89dc-2e813c77287b';
    const args={repository,dateKey:date,taskID,kind:'completed',occurredAt:new Date(Date.parse('2026-12-19T09:00:00+09:00')+minutes*60000).toISOString(),operationID:'80a39dd0-e47f-42ed-9987-8622b2064114',eventID:'c0880805-4b5a-4211-9324-44c87a2a2c88',duplicateTaskID};
    const result=await executeTaskOperationV2(args);
    const copy=result.daily.tasks.find(t=>t.taskID===duplicateTaskID);
    assert.equal(copy.status,'todo');assert.equal(copy.estimateMinutes,expected);assert.equal(copy.title,'作業');assert.equal(copy.activeExecutionID,undefined);assert.equal(copy.startedAt,undefined);
    assert.equal(result.daily.tasks[0].status,'completed');assert.equal(result.executionLog.events.length,2);assert.equal(repository.commits,2);
    assert.equal((await executeTaskOperationV2(args)).alreadyApplied,true);assert.equal(repository.commits,2);
  });
}

test('interruption excludes paused time from remaining estimate', async () => {
 const repository=memoryRepository();
 const base={repository,dateKey:date,taskID};
 await executeTaskOperationV2({...base,kind:'started',occurredAt:'2026-12-19T09:00:00+09:00',operationID:'16ce4ad4-da14-4c17-91dc-4eb990de8af1',eventID:'4807baa6-2ea2-4f95-b642-fd2aa00e59ed',executionID});
 await executeTaskOperationV2({...base,kind:'paused',occurredAt:'2026-12-19T09:05:00+09:00',operationID:'b05512d0-f6da-4d50-a9be-3962e4d0b13d',eventID:'99d3134d-580d-4503-91f7-834c94ac4510'});
 await executeTaskOperationV2({...base,kind:'resumed',occurredAt:'2026-12-19T09:15:00+09:00',operationID:'f80add0f-bce6-4929-a0f4-5366321502b4',eventID:'e31e4d92-9530-4dd1-84d3-27844a89f2d2'});
 const result=await executeTaskOperationV2({...base,kind:'completed',occurredAt:'2026-12-19T09:20:00+09:00',operationID:'80a39dd0-e47f-42ed-9987-8622b2064114',eventID:'c0880805-4b5a-4211-9324-44c87a2a2c88',duplicateTaskID:'0bf182b8-0955-48c7-89dc-2e813c77287b'});
 assert.equal(result.daily.tasks[1].estimateMinutes,15);
});

test('completion and interruption across 04:00 retain original execution day and are idempotent', async () => {
 const repository=memoryRepository();
 const base={repository,dateKey:date,taskID};
 await executeTaskOperationV2({...base,kind:'started',occurredAt:'2026-12-20T03:55:00+09:00',operationID:'16ce4ad4-da14-4c17-91dc-4eb990de8af1',eventID:'4807baa6-2ea2-4f95-b642-fd2aa00e59ed',executionID});
 const finish={...base,kind:'completed',occurredAt:'2026-12-20T04:10:00+09:00',operationID:'80a39dd0-e47f-42ed-9987-8622b2064114',eventID:'c0880805-4b5a-4211-9324-44c87a2a2c88',duplicateTaskID:'0bf182b8-0955-48c7-89dc-2e813c77287b'};
 const result=await executeTaskOperationV2(finish);
 assert.equal(result.daily.tasks[0].status,'completed');
 assert.equal(result.daily.tasks[1].estimateMinutes,10);
 const log=decodeExecutionLogV2(repository.contents[`09_taskchute/v2/execution-logs/${date}.json`],date);
 assert.equal(log.events[1].executionID,executionID);
 assert.equal(log.events[1].occurredAt,finish.occurredAt);
 assert.equal((await executeTaskOperationV2(finish)).alreadyApplied,true);
 assert.equal(repository.commits,2);
});

test('a replayed or specified start cannot overlap an already recorded execution',async()=>{
 const repository=memoryRepository(),path=`09_taskchute/v2/daily/${date}.json`,nextID='0bf182b8-0955-48c7-89dc-2e813c77287b';
 const initial=JSON.parse(repository.contents[path]);initial.tasks.push({taskID:nextID,title:'次のタスク',sectionID,estimateMinutes:5,orderKey:'a1',status:'todo'});repository.contents[path]=encodeDailyV2(initial);
 await executeTaskOperationV2({repository,dateKey:date,taskID,kind:'started',occurredAt:'2026-12-19T09:00:00+09:00',operationID:'16ce4ad4-da14-4c17-91dc-4eb990de8af1',eventID:'4807baa6-2ea2-4f95-b642-fd2aa00e59ed',executionID});
 await executeTaskOperationV2({repository,dateKey:date,taskID,kind:'completed',occurredAt:'2026-12-19T09:12:00+09:00',operationID:'80a39dd0-e47f-42ed-9987-8622b2064114',eventID:'c0880805-4b5a-4211-9324-44c87a2a2c88'});
 const args={repository,dateKey:date,taskID:nextID,kind:'started',operationID:'6cb3dc13-a304-4bf8-95fc-a0b0bb0e8440',eventID:'529e7891-fb99-4230-b02b-2a739b0a4a94',executionID:'08d920b1-070b-4af3-a3b8-8fa57fbfffd2'};
 await assert.rejects(executeTaskOperationV2({...args,occurredAt:'2026-12-19T09:11:00+09:00'}),/overlap/i);assert.equal(repository.commits,2);
 await executeTaskOperationV2({...args,occurredAt:'2026-12-19T09:12:00+09:00'});assert.equal(repository.commits,3);
});
