import assert from 'node:assert/strict';
import test from 'node:test';
import { renderMonthlyMarkdownV2 } from './monthly-export-v2.js';

const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const taskID = '63da67af-7920-430d-94ed-405822a30731';
const executionID = 'f86d6752-8ac6-4c3e-9f1d-3f5878de393d';
const settings = { schemaVersion: 2, timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240,
  sections: [{ sectionID, name: '夜', displayOrder: 0, startHour: 21, endHour: 24, enabled: true }] };
const daily = [{ schemaVersion: 2, operationalDate: '2026-12-31', tasks: [
  { taskID, title: '年末の作業', status: 'completed', sectionID, orderKey: 'a0', estimateMinutes: 30 },
] }];
const log = [{ schemaVersion: 2, operationalDate: '2026-12-31', events: [
  { eventID: '4807baa6-2ea2-4f95-b642-fd2aa00e59ed', operationID: '16ce4ad4-da14-4c17-91dc-4eb990de8af1', assignmentStatus: 'confirmed', taskID, executionID, kind: 'started', occurredAt: '2026-12-31T23:50:00+09:00', taskTitleSnapshot: '年末の作業', sectionIDSnapshot: sectionID },
  { eventID: 'c0880805-4b5a-4211-9324-44c87a2a2c88', operationID: '80a39dd0-e47f-42ed-9987-8622b2064114', assignmentStatus: 'confirmed', taskID, executionID, kind: 'completed', occurredAt: '2027-01-01T00:20:00+09:00', taskTitleSnapshot: '年末の作業', sectionIDSnapshot: sectionID },
  { eventID: 'd414ac33-10b2-41d5-873f-880950bfa50a', operationID: 'cdb1c501-6b35-41ab-a6fe-f8c4855dc470', assignmentStatus: 'unassigned', legacyTaskKey: 'old-key', legacyPayload: { source: 'legacy' }, kind: 'completed', occurredAt: '2027-01-01T03:10:00+09:00', taskTitleSnapshot: '未確認ログ' },
] }];

test('monthly Markdown groups runs by their start operational day across month boundaries', async () => {
  const text = renderMonthlyMarkdownV2('2026-12', daily, log, settings);
  const { readFile } = await import('node:fs/promises');
  const fixture = await readFile(new URL('./fixtures/v2/monthly-export-cross-month.md', import.meta.url), 'utf8');
  assert.equal(text, fixture);
  assert.match(text, /2026-12-31（木）/);
  assert.match(text, /12\/31 23:50–01\/01 00:20/);
  assert.match(text, /実績 30分/);
  assert.match(text, /未確認ログ（未割当）/);
  assert.doesNotMatch(renderMonthlyMarkdownV2('2027-01', [], log, settings), /年末の作業/);
});

test('monthly export uses current section labels, stable task order, and deterministic bytes', () => {
  const first = renderMonthlyMarkdownV2('2026-12', daily, log, settings);
  assert.equal(first, renderMonthlyMarkdownV2('2026-12', daily, log, settings));
  assert.match(first, /年末の作業｜夜｜見積 30分/);
  assert.match(first, /## 2026-12-31（木）[\s\S]*### タスク[\s\S]*### 実行記録/);
});

test('monthly export rejects invalid month, duplicate daily documents, and invalid settings', () => {
  assert.throws(() => renderMonthlyMarkdownV2('2026-13', daily, log, settings), /month/i);
  assert.throws(() => renderMonthlyMarkdownV2('2026-12', [...daily, ...daily], log, settings), /duplicate/i);
  assert.throws(() => renderMonthlyMarkdownV2('2026-12', daily, log, { ...settings, timezone: 'UTC' }), /settings/i);
});
