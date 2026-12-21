import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodeDailyV2, encodeDailyV2 } from './daily-document-v2.js';

const fixtureDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'v2');
const fixtureText = name => readFileSync(path.join(fixtureDirectory, name), 'utf8');
const fixture = name => JSON.parse(fixtureText(name));

test('daily v2 codec round-trips supported task states and unknown fields', () => {
  const text = fixtureText('daily-basic.json');
  const document = decodeDailyV2(text, '2026-12-18');
  const encoded = encodeDailyV2(document);
  const decodedAgain = decodeDailyV2(encoded, '2026-12-18');
  assert.deepEqual(decodedAgain, document);
  assert.deepEqual(decodedAgain.extensions, { fixtureRevision: 1 });
  assert.deepEqual(decodedAgain.tasks[0].extensions, { origin: 'fixture', futureField: { preserved: true } });
  assert.deepEqual(decodedAgain.tasks.map(task => task.taskID), document.tasks.map(task => task.taskID));
});

test('daily v2 codec rejects unsupported schema versions', () => {
  const document = fixture('daily-basic.json');
  document.schemaVersion = 99;
  assert.throws(() => decodeDailyV2(JSON.stringify(document), document.operationalDate), /schema version/i);
});

test('daily v2 codec rejects duplicate stable task IDs', () => {
  const document = fixture('daily-basic.json');
  document.tasks[1].taskID = document.tasks[0].taskID;
  assert.throws(() => decodeDailyV2(JSON.stringify(document), document.operationalDate), /duplicate.*taskID/i);
});

test('daily v2 codec rejects a document whose operational date differs from the requested day', () => {
  assert.throws(() => decodeDailyV2(fixtureText('daily-basic.json'), '2026-12-19'), /date mismatch/i);
});

