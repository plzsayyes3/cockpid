import assert from 'node:assert/strict';
import test from 'node:test';
import { convertLegacyDailyV1ToV2 } from './daily-migration-dry-run-v2.js';

const uuid = '63da67af-7920-430d-94ed-405822a30731';
function source(tasks) {
  return JSON.stringify({ schemaVersion: 1, dateKey: '2026-12-19', lineEnding: '\n', nodes: [
    { kind: 'raw', rawLine: '## 7-9' },
    ...tasks.map(task => ({ kind: 'task', rawLine: task.sourceLine || `- [ ] ${task.title}`, task })),
  ] });
}

test('daily dry run preserves stable task IDs, deterministic section/reference IDs, and legacy fields', () => {
  const text = source([{ taskID: uuid, title: '朝食', status: 'todo', section: '7-9', estimateMinutes: 10,
    masterId: 'legacy-master', repeatId: 'legacy-repeat', repeatNotificationEnabled: true,
    repeatNotificationAt: '06:50', sourceLine: '- [ ] 朝食', customValue: { keep: true } }]);
  const first = convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text });
  const second = convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text });
  assert.equal(first.ready, true);
  assert.equal(first.document.tasks[0].taskID, uuid);
  assert.equal(first.document.tasks[0].sectionID, second.document.tasks[0].sectionID);
  assert.equal(first.document.tasks[0].masterID, second.document.tasks[0].masterID);
  assert.equal(first.document.tasks[0].repeatID, second.document.tasks[0].repeatID);
  assert.equal(first.document.tasks[0].repeatNotificationEnabled, true);
  assert.equal(first.document.tasks[0].extensions.legacyV1Task.customValue.keep, true);
  assert.equal(first.settings.schemaVersion, 2);
  assert.equal(first.settings.timezone, 'Asia/Tokyo');
  assert.equal(first.settings.operationalDayBoundaryMinute, 240);
  assert.deepEqual(first.settings.sections[0], { sectionID: first.document.tasks[0].sectionID, name: '7-9', displayOrder: 0, startHour: 7, endHour: 9, enabled: true });
  assert.deepEqual(first.document.tasks.map(task => task.orderKey), ['0000000000']);
});

test('daily dry run creates deterministic IDs for missing legacy IDs and reports them', () => {
  const input = { sourcePath: '09_taskchute/daily/2026-12-19.json', text: source([
    { title: 'A', status: 'todo', section: '7-9' }, { title: 'B', status: 'completed', section: '7-9' },
  ]) };
  const first = convertLegacyDailyV1ToV2(input), second = convertLegacyDailyV1ToV2(input);
  assert.equal(first.ready, true);
  assert.deepEqual(first.document.tasks.map(task => task.taskID), second.document.tasks.map(task => task.taskID));
  assert.equal(new Set(first.document.tasks.map(task => task.taskID)).size, 2);
  assert.equal(first.report.generatedTaskIDs, 2);
});

test('running legacy task without an explicit execution mapping is blocked without data loss', () => {
  const text = source([{ taskID: uuid, title: '実行中', status: 'running', section: '7-9', sourceLine: '- [ ] 実行中' }]);
  const result = convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text });
  assert.equal(result.ready, false);
  assert.equal(result.document, null);
  assert.match(result.blockers[0], /activeExecutionID/i);
  const mapped = convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text,
    activeExecutionByTaskID: { [uuid]: 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d' } });
  assert.equal(mapped.ready, true);
  assert.equal(mapped.document.tasks[0].activeExecutionID, 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d');
});

test('daily dry run rejects date/path mismatch, duplicate stable IDs, and malformed input', () => {
  assert.throws(() => convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-18.json', text: source([]) }), /date mismatch/i);
  assert.throws(() => convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text: source([
    { taskID: uuid, title: 'A', section: '7-9' }, { taskID: uuid, title: 'B', section: '7-9' },
  ]) }), /duplicate stable task id/i);
  assert.throws(() => convertLegacyDailyV1ToV2({ sourcePath: '09_taskchute/daily/2026-12-19.json', text: '{' }), /valid JSON/i);
});
