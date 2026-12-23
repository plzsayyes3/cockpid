const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS = new Set(['started', 'paused', 'resumed', 'completed', 'completed_without_time', 'cancelled']);
const STATUSES = new Set(['confirmed', 'unassigned']);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function fail(message) {
  throw new TypeError(`Invalid TaskLiner v2 execution log: ${message}`);
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

function jstOperationalDate(instant) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const date = new Date(`${values.year}-${values.month}-${values.day}T00:00:00.000Z`);
  if (Number(values.hour) < 4) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function equal(left, right) {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function validate(document, expectedDate, { allowDuplicateOperationIDs = false } = {}) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) fail('document must be an object');
  if (document.schemaVersion !== 2) fail('unsupported schema version');
  if (!isDate(document.operationalDate)) fail('operationalDate must be a valid YYYY-MM-DD date');
  if (expectedDate !== undefined && document.operationalDate !== expectedDate) fail(`date mismatch (expected ${expectedDate}, received ${document.operationalDate})`);
  if (!Array.isArray(document.events)) fail('events must be an array');

  const eventIDs = new Set();
  const operationIDs = new Set();
  for (const [index, event] of document.events.entries()) {
    const label = `events[${index}]`;
    if (!event || typeof event !== 'object' || Array.isArray(event)) fail(`${label} must be an object`);
    for (const key of ['eventID', 'operationID']) {
      if (typeof event[key] !== 'string' || !UUID.test(event[key])) fail(`${label}.${key} must be a UUID`);
      const seen = key === 'eventID' ? eventIDs : operationIDs;
      if (seen.has(event[key]) && !(key === 'operationID' && allowDuplicateOperationIDs)) fail(`duplicate ${key} ${event[key]}`);
      seen.add(event[key]);
    }
    if (!STATUSES.has(event.assignmentStatus)) fail(`${label}.assignmentStatus is unsupported`);
    if (!KINDS.has(event.kind)) fail(`${label}.kind is unsupported`);
    const occurredAt = typeof event.occurredAt === 'string' ? new Date(event.occurredAt) : null;
    if (!occurredAt || !Number.isFinite(occurredAt.valueOf())) fail(`${label}.occurredAt must be a date-time`);
    if (jstOperationalDate(occurredAt) !== document.operationalDate) {
      const start = document.events.find(item => item && item.kind === 'started' && item.assignmentStatus === 'confirmed' && item.taskID === event.taskID && item.executionID === event.executionID);
      const validContinuation = event.assignmentStatus === 'confirmed' && ['paused','resumed','completed','cancelled'].includes(event.kind)
        && jstOperationalDate(occurredAt) > document.operationalDate && start
        && Number.isFinite(Date.parse(start.occurredAt)) && jstOperationalDate(new Date(start.occurredAt)) === document.operationalDate
        && occurredAt.valueOf() >= Date.parse(start.occurredAt);
      if (!validContinuation) fail(`${label}.occurredAt is outside the 04:00 JST operational date`);
    }
    if (typeof event.taskTitleSnapshot !== 'string') fail(`${label}.taskTitleSnapshot must be a string`);
    if (event.assignmentStatus === 'confirmed') {
      for (const key of ['taskID', 'sectionIDSnapshot']) {
        if (typeof event[key] !== 'string' || !UUID.test(event[key])) fail(`${label}.${key} must be a UUID for confirmed events`);
      }
      if (event.kind === 'completed_without_time') {
        if (has(event, 'executionID')) fail(`${label}.completed_without_time must not contain executionID`);
      } else if (typeof event.executionID !== 'string' || !UUID.test(event.executionID)) {
        fail(`${label}.executionID must be a UUID for confirmed events`);
      }
    } else {
      if (typeof event.legacyTaskKey !== 'string' || !event.legacyTaskKey) fail(`${label}.legacyTaskKey is required for unassigned events`);
      if (!event.legacyPayload || typeof event.legacyPayload !== 'object' || Array.isArray(event.legacyPayload)) fail(`${label}.legacyPayload must be an object for unassigned events`);
      if (has(event, 'taskID')) fail(`${label}.unassigned event must not contain taskID`);
    }
  }
  return document;
}

export function decodeExecutionLogV2(text, expectedDate) {
  let document;
  try {
    document = JSON.parse(text);
  } catch (error) {
    throw new SyntaxError(`Invalid TaskLiner v2 execution log JSON: ${error.message}`);
  }
  return validate(document, expectedDate);
}

export function encodeExecutionLogV2(document) {
  const snapshot = JSON.parse(JSON.stringify(document));
  validate(snapshot);
  return `${JSON.stringify(canonical(snapshot), null, 2)}\n`;
}

function mergeEnvelope(base, local, remote, conflicts) {
  const result = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const key of keys) {
    if (key === 'events') continue;
    const b = has(base, key), l = has(local, key), r = has(remote, key);
    const localChanged = l !== b || (l && !equal(local[key], base[key]));
    const remoteChanged = r !== b || (r && !equal(remote[key], base[key]));
    if (localChanged && remoteChanged && (l !== r || (l && !equal(local[key], remote[key])))) {
      conflicts.push({ type: 'document-field', field: key, base: base[key], local: local[key], remote: remote[key] });
      if (r) result[key] = structuredClone(remote[key]);
    } else if (localChanged) {
      if (l) result[key] = structuredClone(local[key]);
    } else if (r) result[key] = structuredClone(remote[key]);
  }
  return result;
}

export function mergeExecutionLogV2({ base, local, remote }) {
  // Duplicate operation IDs are precisely the corruption this merge must report safely.
  validate(base, undefined, { allowDuplicateOperationIDs: true });
  validate(local, undefined, { allowDuplicateOperationIDs: true });
  validate(remote, undefined, { allowDuplicateOperationIDs: true });
  if (base.operationalDate !== local.operationalDate || base.operationalDate !== remote.operationalDate) {
    throw new TypeError('Cannot merge execution logs with different operational dates');
  }
  const conflicts = [];
  const baseByID = new Map(base.events.map(event => [event.eventID, event]));
  const localByID = new Map(local.events.map(event => [event.eventID, event]));
  const remoteByID = new Map(remote.events.map(event => [event.eventID, event]));
  const orderedIDs = [...base.events, ...local.events, ...remote.events].map(event => event.eventID);
  const mergedByID = new Map();
  for (const eventID of orderedIDs) {
    if (mergedByID.has(eventID)) continue;
    const b = baseByID.get(eventID), l = localByID.get(eventID), r = remoteByID.get(eventID);
    if (l && r && !equal(l, r)) {
      conflicts.push({ type: 'event-id', eventID, base: b ?? null, local: l, remote: r });
      mergedByID.set(eventID, structuredClone(r));
    } else if (l || r) mergedByID.set(eventID, structuredClone(l || r));
  }

  const operationOwners = new Map();
  for (const event of mergedByID.values()) {
    const previous = operationOwners.get(event.operationID);
    if (previous && previous.eventID !== event.eventID) {
      conflicts.push({ type: 'operation-id', operationID: event.operationID, eventIDs: [previous.eventID, event.eventID], events: [structuredClone(previous), structuredClone(event)] });
      // Retain the remote/base-owned row; never infer a replacement event or task identity.
      const remoteOwner = remote.events.find(item => item.operationID === event.operationID);
      if (remoteOwner) mergedByID.set(remoteOwner.eventID, structuredClone(remoteOwner));
      if (remoteOwner?.eventID !== event.eventID) mergedByID.delete(event.eventID);
    } else operationOwners.set(event.operationID, event);
  }

  const envelope = mergeEnvelope(base, local, remote, conflicts);
  const document = { ...envelope, events: [...mergedByID.values()] };
  validate(document);
  return { document, conflicts };
}
