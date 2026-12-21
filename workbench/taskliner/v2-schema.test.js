import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureDirectory = path.join(here, 'fixtures', 'v2');
const schemaPath = path.join(fixtureDirectory, 'taskliner-v2.schema.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

const requiredFixtures = [
  'daily-basic.json',
  'daily-running-crossday.json',
  'settings-sections.json',
  'execution-log.json',
  'template-catalog.json',
];

function isUUID(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validateDaily(document) {
  assert.equal(document.schemaVersion, 2);
  assert.match(document.operationalDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(`${document.operationalDate}T00:00:00Z`).toISOString().slice(0, 10), document.operationalDate);
  assert.ok(Array.isArray(document.tasks));
  const ids = document.tasks.map(task => task.taskID);
  assert.ok(ids.every(isUUID), 'each taskID must be a UUID');
  assert.equal(new Set(ids).size, ids.length, 'taskID values must be unique within a day');
  const orderKeys = document.tasks.map(task => task.orderKey);
  assert.equal(new Set(orderKeys).size, orderKeys.length, 'orderKey values must be unique within an operational day');
  for (const task of document.tasks) {
    assert.equal(typeof task.title, 'string');
    assert.ok(['todo', 'running', 'completed', 'deferred'].includes(task.status));
    assert.ok(isUUID(task.sectionID));
    assert.equal(typeof task.orderKey, 'string');
    assert.ok(Number.isInteger(task.estimateMinutes) && task.estimateMinutes >= 0);
    if (task.activeExecutionID !== undefined) assert.ok(isUUID(task.activeExecutionID));
    if (task.plannedTime !== undefined) assert.match(task.plannedTime, /^([01]\d|2[0-3]):[0-5]\d$/);
    if (task.repeatNotificationAt !== undefined) assert.match(task.repeatNotificationAt, /^([01]\d|2[0-3]):[0-5]\d$/);
    if (task.repeatNotificationEnabled !== undefined) assert.equal(typeof task.repeatNotificationEnabled, 'boolean');
    if (task.startedAt !== undefined) assert.ok(Number.isFinite(Date.parse(task.startedAt)));
    if (task.link !== undefined) {
      assert.equal(typeof task.link.url, 'string');
      assert.ok(/^[a-z][a-z0-9+.-]*:/i.test(task.link.url));
    }
  }
}

function operationalDateFor(timestamp, boundaryMinute = 240) {
  const instant = new Date(timestamp);
  assert.ok(Number.isFinite(instant.valueOf()), `invalid date-time: ${timestamp}`);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const get = type => Number(parts.find(part => part.type === type)?.value);
  const jstDate = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  if (get('hour') * 60 + get('minute') < boundaryMinute) jstDate.setUTCDate(jstDate.getUTCDate() - 1);
  return jstDate.toISOString().slice(0, 10);
}

function validateSettings(document) {
  assert.equal(document.schemaVersion, 2);
  assert.equal(document.timezone, 'Asia/Tokyo');
  assert.ok(Number.isInteger(document.operationalDayBoundaryMinute) && document.operationalDayBoundaryMinute >= 0 && document.operationalDayBoundaryMinute <= 1439);
  assert.ok(Array.isArray(document.sections));
  const ids = document.sections.map(section => section.sectionID);
  assert.ok(ids.every(isUUID));
  assert.equal(new Set(ids).size, ids.length);
  for (const section of document.sections) {
    assert.equal(typeof section.name, 'string');
    assert.ok(Number.isInteger(section.displayOrder) && section.displayOrder >= 0);
    assert.ok(Number.isInteger(section.startHour) && section.startHour >= 0 && section.startHour <= 23);
    assert.ok(Number.isInteger(section.endHour) && section.endHour >= 0 && section.endHour <= 24);
    assert.equal(typeof section.enabled, 'boolean');
  }
}

function validateExecutionLog(document) {
  assert.equal(document.schemaVersion, 2);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(document.operationalDate));
  assert.equal(new Date(`${document.operationalDate}T00:00:00Z`).toISOString().slice(0, 10), document.operationalDate);
  assert.ok(Array.isArray(document.events));
  const ids = document.events.map(event => event.eventID);
  assert.ok(ids.every(isUUID));
  assert.equal(new Set(ids).size, ids.length);
  for (const event of document.events) {
    assert.ok(isUUID(event.operationID));
    assert.ok(['confirmed', 'unassigned'].includes(event.assignmentStatus));
    assert.ok(['started', 'paused', 'resumed', 'completed', 'cancelled'].includes(event.kind));
    assert.ok(Number.isFinite(Date.parse(event.occurredAt)));
    assert.equal(typeof event.taskTitleSnapshot, 'string');
    assert.equal(operationalDateFor(event.occurredAt), document.operationalDate, 'event must belong to the log operational day at 04:00 JST');
    if (event.assignmentStatus === 'confirmed') {
      assert.ok(isUUID(event.taskID) && isUUID(event.executionID) && isUUID(event.sectionIDSnapshot));
    } else {
      assert.equal(Object.hasOwn(event, 'taskID'), false);
      assert.equal(typeof event.legacyTaskKey, 'string');
      assert.equal(typeof event.legacyPayload, 'object');
    }
  }
}

function validateCatalog(document) {
  assert.equal(document.schemaVersion, 2);
  assert.ok(Array.isArray(document.masters) && Array.isArray(document.repeats));
  const validateDefinition = definition => {
    assert.ok(isUUID(definition.id));
    assert.equal(typeof definition.title, 'string');
    assert.ok(definition.title.length >= 1, 'template title must not be empty');
    assert.ok(isUUID(definition.sectionID));
    assert.ok(Number.isInteger(definition.estimateMinutes) && definition.estimateMinutes >= 0);
    assert.equal(typeof definition.enabled, 'boolean');
    if (definition.link !== undefined) {
      assert.equal(typeof definition.link, 'object');
      assert.equal(typeof definition.link.url, 'string');
      assert.ok(/^[a-z][a-z0-9+.-]*:/i.test(definition.link.url), 'template link must be an absolute URI');
      assert.ok(!/%(?![0-9a-f]{2})/i.test(definition.link.url), 'template link must have valid percent escapes');
      assert.ok(!/\s/.test(definition.link.url), 'template link must not contain whitespace');
      assert.doesNotThrow(() => new URL(definition.link.url), 'template link must have valid URI escaping');
      if (definition.link.label !== undefined) assert.equal(typeof definition.link.label, 'string');
    }
  };
  for (const master of document.masters) validateDefinition(master);
  for (const repeat of document.repeats) {
    validateDefinition(repeat);
    assert.ok(repeat.schedule && ['daily', 'weekly', 'monthly'].includes(repeat.schedule.frequency), 'Repeat requires a supported schedule frequency');
    if (repeat.schedule.weekdays !== undefined) {
      assert.ok(Array.isArray(repeat.schedule.weekdays));
      assert.ok(repeat.schedule.weekdays.every(day => Number.isInteger(day) && day >= 1 && day <= 7));
      assert.equal(new Set(repeat.schedule.weekdays).size, repeat.schedule.weekdays.length);
    }
    if (repeat.schedule.dayOfMonth !== undefined) assert.ok(Number.isInteger(repeat.schedule.dayOfMonth) && repeat.schedule.dayOfMonth >= 1 && repeat.schedule.dayOfMonth <= 31);
  }
}

function validateFixture(name) {
  const document = JSON.parse(readFileSync(path.join(fixtureDirectory, name), 'utf8'));
  if (name.startsWith('daily-')) validateDaily(document);
  else if (name === 'settings-sections.json') validateSettings(document);
  else if (name === 'execution-log.json') validateExecutionLog(document);
  else if (name === 'template-catalog.json') validateCatalog(document);
  else assert.fail(`no contract validator for ${name}`);
  return document;
}

test('v2 schema declares the versioned daily, settings, event, and definition contracts', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.$defs.daily.properties.schemaVersion.const, 2);
  assert.deepEqual(schema.$defs.daily.required, ['schemaVersion', 'operationalDate', 'tasks']);
  assert.deepEqual(schema.$defs.task.properties.status.enum, ['todo', 'running', 'completed', 'deferred']);
  assert.equal(schema.$defs.settings.properties.timezone.const, 'Asia/Tokyo');
  assert.ok(schema.$defs.event.properties.eventID);
  assert.deepEqual(schema.$defs.event.properties.assignmentStatus.enum, ['confirmed', 'unassigned']);
  assert.notEqual(schema.$defs.master, schema.$defs.repeat);
  assert.deepEqual(schema.$defs.templateCatalog.properties.masters.items, { $ref: '#/$defs/master' });
  assert.deepEqual(schema.$defs.templateCatalog.properties.repeats.items, { $ref: '#/$defs/repeat' });
  assert.ok(schema.$defs.repeat.required.includes('schedule'));
  assert.ok(schema.$defs.repeat.properties.schedule.properties.frequency);
  assert.deepEqual(schema.$defs.repeat.properties.schedule.properties.frequency.enum, ['daily', 'weekly', 'monthly']);
  assert.ok(schema.$defs.repeat.properties.schedule.required.includes('frequency'));
  assert.equal(schema.$defs.daily.properties.tasks.description, 'Array order is authoritative; orderKey is unique within the operational day.');
  assert.ok(schema.$defs.task.allOf.some(rule => rule.if && rule.then));
  assert.ok(schema.$defs.event.allOf.some(rule => rule.then?.not));
  assert.equal(schema.oneOf.length, 4);
});

test('all shared v2 fixtures are valid JSON and include every required scenario', () => {
  const names = readdirSync(fixtureDirectory).filter(name => name.endsWith('.json')).sort();
  for (const name of requiredFixtures) assert.ok(names.includes(name), `missing fixture: ${name}`);
  for (const name of requiredFixtures) assert.doesNotThrow(() => validateFixture(name));
});

test('execution events are dated by the 04:00 JST operational day', () => {
  const log = validateFixture('execution-log.json');
  assert.deepEqual(log.events.map(event => operationalDateFor(event.occurredAt)), ['2026-12-17', '2026-12-17', '2026-12-17']);
  assert.equal(log.operationalDate, '2026-12-17');
});

test('settings, events, and templates use stable IDs and retain ambiguous legacy records', () => {
  const settings = JSON.parse(readFileSync(path.join(fixtureDirectory, 'settings-sections.json'), 'utf8'));
  assert.equal(settings.schemaVersion, 2);
  assert.equal(settings.timezone, 'Asia/Tokyo');
  assert.equal(settings.operationalDayBoundaryMinute, 240);
  const sectionIDs = settings.sections.map(section => section.sectionID);
  assert.ok(sectionIDs.every(isUUID));
  assert.equal(new Set(sectionIDs).size, sectionIDs.length);

  const log = JSON.parse(readFileSync(path.join(fixtureDirectory, 'execution-log.json'), 'utf8'));
  assert.equal(log.schemaVersion, 2);
  assert.ok(log.events.every(event => isUUID(event.eventID) && isUUID(event.operationID)));
  assert.equal(new Set(log.events.map(event => event.eventID)).size, log.events.length);
  for (const event of log.events) {
    assert.ok(['confirmed', 'unassigned'].includes(event.assignmentStatus));
    if (event.assignmentStatus === 'unassigned') {
      assert.equal(Object.hasOwn(event, 'taskID'), false);
      assert.equal(typeof event.legacyTaskKey, 'string');
      assert.equal(typeof event.legacyPayload, 'object');
    } else {
      assert.ok(isUUID(event.taskID) && isUUID(event.executionID) && isUUID(event.sectionIDSnapshot));
    }
  }

  const catalog = JSON.parse(readFileSync(path.join(fixtureDirectory, 'template-catalog.json'), 'utf8'));
  assert.ok([...catalog.masters, ...catalog.repeats].every(definition => isUUID(definition.id)));
});

test('daily fixtures cover unique stable IDs, supported states, and unknown-field preservation', () => {
  const basic = JSON.parse(readFileSync(path.join(fixtureDirectory, 'daily-basic.json'), 'utf8'));
  const running = JSON.parse(readFileSync(path.join(fixtureDirectory, 'daily-running-crossday.json'), 'utf8'));
  validateDaily(basic);
  validateDaily(running);
  assert.ok(basic.tasks.some(task => task.status === 'completed'));
  assert.ok(basic.tasks.some(task => task.status === 'deferred'));
  assert.ok(basic.tasks.some(task => task.link?.url));
  assert.ok(basic.tasks.some(task => task.repeatID));
  assert.ok(running.tasks.some(task => task.status === 'running' && task.activeExecutionID));
  assert.ok(schema.$defs.task.properties.startedAt);
  const executionLog = JSON.parse(readFileSync(path.join(fixtureDirectory, 'execution-log.json'), 'utf8'));
  const unresolved = executionLog.events.find(event => event.assignmentStatus === 'unassigned');
  assert.ok(unresolved);
  assert.equal(Object.hasOwn(unresolved, 'taskID'), false);
  assert.deepEqual(unresolved.legacyPayload, { source: 'execution-log-v1', index: 12, opaqueValue: 'preserve-verbatim' });
  const encoded = JSON.stringify(basic);
  assert.deepEqual(JSON.parse(encoded).tasks[0].extensions, basic.tasks[0].extensions);
  const settings = validateFixture('settings-sections.json');
  const log = validateFixture('execution-log.json');
  const catalog = validateFixture('template-catalog.json');
  const dailyRoundTrip = JSON.parse(JSON.stringify(basic));
  const settingsRoundTrip = JSON.parse(JSON.stringify(settings));
  const logRoundTrip = JSON.parse(JSON.stringify(log));
  const catalogRoundTrip = JSON.parse(JSON.stringify(catalog));
  assert.deepEqual(dailyRoundTrip.extensions, { fixtureRevision: 1 });
  assert.deepEqual(dailyRoundTrip.tasks[0].extensions, { origin: 'fixture', futureField: { preserved: true } });
  assert.equal(settingsRoundTrip.extensions.settingsRevision, 4);
  assert.equal(logRoundTrip.events.at(-1).extensions.retainedUnknownEventMetadata, true);
  assert.equal(catalogRoundTrip.extensions.fixtureNote, 'unknown catalog fields remain intact');
  assert.equal(catalogRoundTrip.masters[0].extensions.futureMasterField, 'preserve');
  assert.equal(catalogRoundTrip.repeats[0].extensions.futureRepeatField, 'preserve');
  assert.equal(settings.extensions.settingsRevision, 4);
  assert.equal(log.events.at(-1).extensions.retainedUnknownEventMetadata, true);
  assert.equal(catalog.extensions.fixtureNote, 'unknown catalog fields remain intact');
  assert.equal(catalog.masters[0].extensions.futureMasterField, 'preserve');
  assert.equal(catalog.repeats[0].extensions.futureRepeatField, 'preserve');
});

test('daily acceptance checks reject duplicate IDs, invalid UUIDs, and unsupported states', () => {
  const basic = JSON.parse(readFileSync(path.join(fixtureDirectory, 'daily-basic.json'), 'utf8'));
  const duplicate = structuredClone(basic);
  duplicate.tasks[1].taskID = duplicate.tasks[0].taskID;
  assert.throws(() => validateDaily(duplicate));

  const invalidId = structuredClone(basic);
  invalidId.tasks[0].taskID = 'legacy-id';
  assert.throws(() => validateDaily(invalidId));

  const invalidState = structuredClone(basic);
  invalidState.tasks[0].status = 'in-progress';
  assert.throws(() => validateDaily(invalidState));

  const invalidDate = structuredClone(basic);
  invalidDate.operationalDate = '2026-02-30';
  assert.throws(() => validateDaily(invalidDate));

  const missingRequiredField = structuredClone(basic);
  delete missingRequiredField.tasks[0].title;
  assert.throws(() => validateDaily(missingRequiredField));

  const duplicateOrderKey = structuredClone(basic);
  duplicateOrderKey.tasks[1].orderKey = duplicateOrderKey.tasks[0].orderKey;
  assert.throws(() => validateDaily(duplicateOrderKey), /orderKey/);
});

test('template contract rejects a Repeat without a valid schedule frequency', () => {
  const catalog = validateFixture('template-catalog.json');
  const noSchedule = structuredClone(catalog);
  delete noSchedule.repeats[0].schedule;
  assert.throws(() => validateCatalog(noSchedule), /schedule frequency/);
  const badFrequency = structuredClone(catalog);
  badFrequency.repeats[0].schedule.frequency = 'sometimes';
  assert.throws(() => validateCatalog(badFrequency), /schedule frequency/);
  const duplicateWeekdays = structuredClone(catalog);
  duplicateWeekdays.repeats[0].schedule = { frequency: 'weekly', weekdays: [1, 1] };
  assert.throws(() => validateCatalog(duplicateWeekdays));
});

test('template contract rejects empty titles and malformed links on Master and Repeat', () => {
  const catalog = validateFixture('template-catalog.json');
  const emptyMasterTitle = structuredClone(catalog);
  emptyMasterTitle.masters[0].title = '';
  assert.throws(() => validateCatalog(emptyMasterTitle), /title/);

  const malformedMasterLink = structuredClone(catalog);
  malformedMasterLink.masters[0].link.url = 'not a uri';
  assert.throws(() => validateCatalog(malformedMasterLink), /absolute URI/);

  const malformedEscape = structuredClone(catalog);
  malformedEscape.masters[0].link.url = 'https://example.com/path%ZZ';
  assert.throws(() => validateCatalog(malformedEscape));

  const whitespaceLink = structuredClone(catalog);
  whitespaceLink.masters[0].link.url = 'https://example.com/a b';
  assert.throws(() => validateCatalog(whitespaceLink));

  const malformedRepeatLink = structuredClone(catalog);
  malformedRepeatLink.repeats[0].link = { url: 'relative/path' };
  assert.throws(() => validateCatalog(malformedRepeatLink), /absolute URI/);

  const malformedLinkLabel = structuredClone(catalog);
  malformedLinkLabel.masters[0].link.label = 42;
  assert.throws(() => validateCatalog(malformedLinkLabel));
});

test('settings, execution log, and template contracts reject invalid required fields and enums', () => {
  const settings = validateFixture('settings-sections.json');
  const badSettingsUUID = structuredClone(settings);
  badSettingsUUID.sections[0].sectionID = 'not-a-uuid';
  assert.throws(() => validateSettings(badSettingsUUID));
  const badBoundary = structuredClone(settings);
  badBoundary.operationalDayBoundaryMinute = 1440;
  assert.throws(() => validateSettings(badBoundary));
  const missingSectionField = structuredClone(settings);
  delete missingSectionField.sections[0].enabled;
  assert.throws(() => validateSettings(missingSectionField));
  const badSectionRange = structuredClone(settings);
  badSectionRange.sections[0].startHour = 24;
  assert.throws(() => validateSettings(badSectionRange));

  const log = validateFixture('execution-log.json');
  const badEventUUID = structuredClone(log);
  badEventUUID.events[0].eventID = 'not-a-uuid';
  assert.throws(() => validateExecutionLog(badEventUUID));
  const badEventKind = structuredClone(log);
  badEventKind.events[0].kind = 'reordered';
  assert.throws(() => validateExecutionLog(badEventKind));
  const assignedLegacyEvent = structuredClone(log);
  assignedLegacyEvent.events.at(-1).taskID = '63da67af-7920-430d-94ed-405822a30731';
  assert.throws(() => validateExecutionLog(assignedLegacyEvent));
  const wrongOperationalDate = structuredClone(log);
  wrongOperationalDate.operationalDate = '2026-12-18';
  assert.throws(() => validateExecutionLog(wrongOperationalDate));

  const catalog = validateFixture('template-catalog.json');
  const missingMasterField = structuredClone(catalog);
  delete missingMasterField.masters[0].enabled;
  assert.throws(() => validateCatalog(missingMasterField));
  const badTemplateUUID = structuredClone(catalog);
  badTemplateUUID.repeats[0].sectionID = 'not-a-uuid';
  assert.throws(() => validateCatalog(badTemplateUUID));
});
