import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeSettingsV2 } from './settings-merge-v2.js';

const sectionA = '63da67af-7920-430d-94ed-405822a30731';
const sectionB = 'a4a2db20-14c2-42be-82f6-c890e39e06f3';
const sectionC = 'ba3c487a-a56d-4544-b4bc-81199061a26d';
const section = (sectionID, name, displayOrder) => ({ sectionID, name, displayOrder, startHour: displayOrder * 3, endHour: displayOrder * 3 + 3, enabled: true });
const settings = () => ({ schemaVersion: 2, timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240,
  sections: [section(sectionA, '朝', 0), section(sectionB, '日中', 1)], extensions: { retained: true } });

test('settings merge combines independent section fields and document fields by stable IDs', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.sections[0].name = '朝の時間';
  remote.sections[0].endHour = 4;
  local.operationalDayBoundaryMinute = 180;
  remote.extensions.remoteField = true;
  const result = mergeSettingsV2({ base, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.document.sections[0].name, '朝の時間');
  assert.equal(result.document.sections[0].endHour, 4);
  assert.equal(result.document.operationalDayBoundaryMinute, 180);
  assert.equal(result.document.extensions.remoteField, true);
});

test('same-section same-field edits are reported and keep the remote value', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.sections[0].name = '朝 local'; remote.sections[0].name = '朝 remote';
  const result = mergeSettingsV2({ base, local, remote });
  assert.ok(result.conflicts.some(item => item.type === 'field' && item.sectionID === sectionA && item.field === 'name'));
  assert.equal(result.document.sections[0].name, '朝 remote');
});

test('independent section additions union while conflicting same-ID additions are reported', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.sections.push(section(sectionC, '夜', 2));
  remote.sections[0].name = '朝リモート';
  let result = mergeSettingsV2({ base, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.ok(result.document.sections.some(item => item.sectionID === sectionC));
  const duplicateLocal = structuredClone(base), duplicateRemote = structuredClone(base);
  duplicateLocal.sections.push(section(sectionC, 'ローカル追加', 2));
  duplicateRemote.sections.push(section(sectionC, 'リモート追加', 2));
  result = mergeSettingsV2({ base, local: duplicateLocal, remote: duplicateRemote });
  assert.ok(result.conflicts.some(item => item.type === 'identity' && item.sectionID === sectionC));
  assert.equal(result.document.sections.find(item => item.sectionID === sectionC).name, 'リモート追加');
});

test('delete versus edit keeps the edited section and reports conflict', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.sections = local.sections.filter(item => item.sectionID !== sectionA);
  remote.sections[0].enabled = false;
  const result = mergeSettingsV2({ base, local, remote });
  assert.ok(result.conflicts.some(item => item.type === 'delete-edit' && item.sectionID === sectionA));
  assert.equal(result.document.sections.find(item => item.sectionID === sectionA).enabled, false);
});

test('one-sided section deletion is retained when the other side is unchanged', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.sections = local.sections.filter(item => item.sectionID !== sectionA);
  const result = mergeSettingsV2({ base, local, remote });
  assert.deepEqual(result.conflicts, []);
  assert.ok(!result.document.sections.some(item => item.sectionID === sectionA));
});

test('unknown section and document fields survive merge', () => {
  const base = settings(), local = structuredClone(base), remote = structuredClone(base);
  local.future = { left: true }; remote.sections[0].futureSectionField = { retained: 1 };
  const result = mergeSettingsV2({ base, local, remote });
  assert.deepEqual(result.document.future, { left: true });
  assert.deepEqual(result.document.sections[0].futureSectionField, { retained: 1 });
});
