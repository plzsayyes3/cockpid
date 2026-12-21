import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodeSettingsV2, encodeSettingsV2 } from './settings-v2.js';

const fixture = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'v2', 'settings-sections.json'), 'utf8'));

test('settings v2 codec round-trips stable sections and unknown properties', () => {
  const settings = decodeSettingsV2(JSON.stringify(fixture));
  const encoded = encodeSettingsV2(settings);
  const decoded = decodeSettingsV2(encoded);
  assert.deepEqual(decoded, settings);
  assert.deepEqual(decoded.extensions, fixture.extensions);
  assert.deepEqual(decoded.sections[0].extensions, fixture.sections[0].extensions);
});

test('settings v2 codec rejects unsupported version, timezone, and boundary', () => {
  const wrongVersion = structuredClone(fixture);
  wrongVersion.schemaVersion = 1;
  assert.throws(() => decodeSettingsV2(JSON.stringify(wrongVersion)), /schema version/i);
  const wrongTimezone = structuredClone(fixture);
  wrongTimezone.timezone = 'UTC';
  assert.throws(() => decodeSettingsV2(JSON.stringify(wrongTimezone)), /timezone/i);
  const badBoundary = structuredClone(fixture);
  badBoundary.operationalDayBoundaryMinute = 1440;
  assert.throws(() => decodeSettingsV2(JSON.stringify(badBoundary)), /boundary/i);
});

test('settings v2 codec rejects duplicate section IDs and invalid section ranges', () => {
  const duplicateID = structuredClone(fixture);
  duplicateID.sections[1].sectionID = duplicateID.sections[0].sectionID;
  assert.throws(() => decodeSettingsV2(JSON.stringify(duplicateID)), /duplicate.*sectionID/i);
  const invalidRange = structuredClone(fixture);
  invalidRange.sections[0].startHour = 24;
  assert.throws(() => decodeSettingsV2(JSON.stringify(invalidRange)), /startHour/i);
});
