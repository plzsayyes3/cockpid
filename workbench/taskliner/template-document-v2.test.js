import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeMasterV2, encodeMasterV2, decodeRepeatV2, encodeRepeatV2, createMasterIndexV2, decodeMasterIndexV2, masterIndexMatchesV2 } from './template-document-v2.js';

const masterID = 'ba3c487a-a56d-4544-b4bc-81199061a26d';
const repeatID = 'a4a2db20-14c2-42be-82f6-c890e39e06f3';
const sectionID = '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5';
const repeatSectionID = 'cc60b332-6f32-4562-8681-402a7d3b7af6';

test('Master and Repeat codecs round-trip shared fixtures and unknown fields', async () => {
  const { readFile } = await import('node:fs/promises');
  const fixturePath = new URL('./fixtures/v2/template-catalog.json', import.meta.url);
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
  assert.deepEqual(JSON.parse(encodeMasterV2(decodeMasterV2(JSON.stringify(fixture.masters[0]), masterID))), fixture.masters[0]);
  assert.deepEqual(JSON.parse(encodeRepeatV2(decodeRepeatV2(JSON.stringify(fixture.repeats[0]), repeatID))), fixture.repeats[0]);
});

test('Master and Repeat codecs reject malformed IDs, sections, links, and schedules', () => {
  const master = { id: masterID, title: '朝', sectionID, estimateMinutes: 5, enabled: true };
  const repeat = { id: repeatID, title: '英語', sectionID: repeatSectionID, estimateMinutes: 5, enabled: true, schedule: { frequency: 'weekly', weekdays: [1, 3] } };
  assert.throws(() => encodeMasterV2({ ...master, id: 'bad' }), /UUID/i);
  assert.throws(() => encodeMasterV2({ ...master, link: { url: 'not a uri' } }), /URI/i);
  assert.throws(() => encodeRepeatV2({ ...repeat, schedule: { frequency: 'annual' } }), /frequency/i);
  assert.throws(() => encodeRepeatV2({ ...repeat, schedule: { frequency: 'weekly', weekdays: [0, 8] } }), /weekday/i);
});

test('Repeat codec accepts every preserved legacy schedule family', () => {
  const base={id:repeatID,title:'定例',sectionID:repeatSectionID,estimateMinutes:5,enabled:true};
  const schedules=[
    {frequency:'daily'}, {frequency:'weekdays',weekdays:[1,2,3,4,5]},
    {frequency:'weekly',weekdays:[1]}, {frequency:'biweekly',weekday:1,anchorDate:'2026-12-07'},
    {frequency:'nthWeekday',weekday:1,nth:3}, {frequency:'monthEnd'}, {frequency:'monthly',dayOfMonth:31},
  ];
  for(const schedule of schedules)assert.deepEqual(decodeRepeatV2(encodeRepeatV2({...base,schedule})).schedule,schedule);
  assert.throws(()=>encodeRepeatV2({...base,schedule:{frequency:'biweekly',weekday:1,anchorDate:'2026-02-30'}}),/anchorDate/);
  assert.throws(()=>encodeRepeatV2({...base,schedule:{frequency:'nthWeekday',weekday:8,nth:3}}),/weekday and nth/);
});

test('Master index projection is deterministic and contains catalog summaries', () => {
  const items = [
    { id: repeatID, title: 'B', sectionID: repeatSectionID, estimateMinutes: 5, enabled: true },
    { id: masterID, title: 'A', sectionID, estimateMinutes: 10, enabled: true },
    { id: 'c0880805-4b5a-4211-9324-44c87a2a2c88', title: 'off', sectionID, estimateMinutes: 1, enabled: false },
  ];
  const first = createMasterIndexV2(items), second = createMasterIndexV2([...items].reverse());
  assert.equal(first, second);
  assert.deepEqual(JSON.parse(first).masters.map(item => item.id), [masterID, repeatID, 'c0880805-4b5a-4211-9324-44c87a2a2c88'].sort());
  const reordered = JSON.stringify({ schemaVersion: 2, masters: JSON.parse(first).masters.slice().reverse().map(item => ({ enabled: item.enabled, estimateMinutes: item.estimateMinutes, sectionID: item.sectionID, title: item.title, id: item.id })) });
  assert.equal(masterIndexMatchesV2(decodeMasterIndexV2(reordered), items), true);
});
