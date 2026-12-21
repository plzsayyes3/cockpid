import assert from 'node:assert/strict';
import test from 'node:test';
import { auditLegacyTaskLinerV2 } from './migration-audit-v2.js';

const taskID = '63da67af-7920-430d-94ed-405822a30731';
const eventID = '4807baa6-2ea2-4f95-b642-fd2aa00e59ed';
const otherEventID = 'c0880805-4b5a-4211-9324-44c87a2a2c88';
const date = '2026-12-18';
const key = Buffer.from(`${date}|task_id:${taskID}|0`, 'utf8').toString('base64');

function snapshot() {
  return {
    sourceCommitSHA: 'abc123',
    files: {
      [`09_taskchute/daily/${date}.json`]: { sha: 'daily-sha', text: JSON.stringify({ dateKey: date, nodes: [
        { kind: 'task', task: { taskID, title: '作業', legacyTaskKey: key } },
      ] }) },
      [`09_taskchute/${date}.md`]: { sha: 'markdown-sha', text: '## 9-19\n- 作業\n' },
      [`09_taskchute/execution-logs/${date}.json`]: { sha: 'log-sha', text: JSON.stringify({ dateKey: date, events: [
        { eventID, operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', kind: 'started', taskKey: key, taskTitleSnapshot: '作業' },
        { eventID: otherEventID, operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', kind: 'ended', taskKey: 'ambiguous', taskTitleSnapshot: '作業' },
        { eventID: 'd414ac33-10b2-41d5-873f-880950bfa50a', operationID: 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470', kind: 'cancelled', taskKey: '' },
      ] }) },
    },
  };
}

test('audit exact stable-ID matches and leaves ambiguous events unresolved without writes', () => {
  const input = snapshot();
  const before = JSON.stringify(input.files);
  const report = auditLegacyTaskLinerV2(input);
  assert.equal(report.sourceCommitSHA, 'abc123');
  assert.equal(report.days[0].taskCount, 1);
  assert.equal(report.days[0].exactMatches, 1);
  assert.equal(report.days[0].unresolvedEventIDs[0], otherEventID);
  assert.equal(report.days[0].cancelledEventCount, 1);
  assert.equal(report.summary.unresolvedEvents, 1);
  assert.equal(JSON.stringify(input.files), before);
});

test('audit compares existing V2 daily data and flags same-title different-ID collisions without merging', () => {
  const input = snapshot();
  input.files[`09_taskchute/v2/daily/${date}.json`] = { sha: 'v2-sha', text: JSON.stringify({ schemaVersion: 2, operationalDate: date, tasks: [
    { taskID: 'e978c3ce-efca-4d66-96cf-a4bf974f8a62', title: '作業', status: 'todo', sectionID: taskID, orderKey: 'a0', estimateMinutes: 10 },
    { taskID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', title: 'V2だけ', status: 'todo', sectionID: taskID, orderKey: 'a1', estimateMinutes: 5 },
  ] }) };
  const report = auditLegacyTaskLinerV2(input);
  assert.equal(report.destinationCollisions.length, 1);
  assert.equal(report.destinationCollisions[0].sameTitleDifferentIDs.length, 1);
  assert.deepEqual(report.destinationCollisions[0].v2OnlyTaskIDs.sort(), ['c0880805-4b5a-4211-9324-44c87a2a2c88', 'e978c3ce-efca-4d66-96cf-a4bf974f8a62'].sort());
  assert.equal(input.files[`09_taskchute/v2/daily/${date}.json`].sha, 'v2-sha');
});

test('audit flags V1 and V2 event-ID reuse when event payloads differ', () => {
  const input = snapshot();
  input.files[`09_taskchute/v2/execution-logs/${date}.json`] = { sha: 'v2-log', text: JSON.stringify({ schemaVersion: 2, operationalDate: date, events: [
    { eventID, operationID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', assignmentStatus: 'unassigned', kind: 'paused', occurredAt: '2026-12-18T09:00:00Z', taskTitleSnapshot: '違う操作' },
  ] }) };
  const report = auditLegacyTaskLinerV2(input);
  assert.equal(report.eventIdentityCollisions.length, 1);
  assert.equal(report.eventIdentityCollisions[0].eventID, eventID);
});

test('audit reports duplicate stable IDs, duplicate event IDs, malformed files, and missing pairs', () => {
  const input = snapshot();
  const dailyPath = `09_taskchute/daily/${date}.json`;
  input.files[dailyPath].text = JSON.stringify({ dateKey: date, nodes: [
    { kind: 'task', task: { taskID, title: 'A', legacyTaskKey: key } },
    { kind: 'task', task: { taskID, title: 'B', legacyTaskKey: key } },
  ] });
  const logPath = `09_taskchute/execution-logs/${date}.json`;
  input.files[logPath].text = JSON.stringify({ dateKey: date, events: [
    { eventID, operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', kind: 'started', taskKey: key },
    { eventID, operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', kind: 'ended', taskKey: key },
  ] });
  input.files[`09_taskchute/daily/2026-12-17.json`] = { sha: 'bad', text: '{' };
  const report = auditLegacyTaskLinerV2(input);
  assert.equal(report.days.find(day => day.dateKey === date).duplicateTaskIDs.length, 1);
  assert.equal(report.duplicateEventIDs.length, 1);
  assert.equal(report.invalidFiles.length, 1);
  assert.equal(report.missingMarkdownDates.includes('2026-12-17'), true);
});

test('audit rejects snapshots without a pinned source commit', () => {
  assert.throws(() => auditLegacyTaskLinerV2({ files: {} }), /source commit/i);
});

test('audit distinguishes a legacy end-and-start pair from unsafe operation ID reuse', () => {
  const input = snapshot();
  const logPath = `09_taskchute/execution-logs/${date}.json`;
  const log = JSON.parse(input.files[logPath].text);
  const operationID = '16ce4ad4-da14-4c17-91dc-4eb990de8af1';
  const unsafeOperationID = 'b05512d0-f6da-4d50-a9be-3962e4d0b13d';
  log.events = [
    { eventID, operationID, kind: 'ended', taskKey: key, occurredAt: '2026-12-18T09:00:00Z' },
    { eventID: otherEventID, operationID, kind: 'started', taskKey: key, occurredAt: '2026-12-18T09:00:00Z' },
    { eventID: 'd414ac33-10b2-41d5-873f-880950bfa50a', operationID: unsafeOperationID, kind: 'started', taskKey: key },
    { eventID: '3c9558c1-0a8e-4bd0-bfb0-2b779ad6f81d', operationID: unsafeOperationID, kind: 'started', taskKey: key },
    { eventID: '9cae776b-43f8-4f71-905f-6d57cd1c1cf8', operationID: unsafeOperationID, kind: 'ended', taskKey: key },
  ];
  input.files[logPath].text = JSON.stringify(log);
  const report = auditLegacyTaskLinerV2(input);
  assert.equal(report.pairedLegacyOperationIDs.length, 1);
  assert.equal(report.unexpectedLegacyOperationIDReuse.length, 1);
});
