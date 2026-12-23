const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS = new Set(['started', 'paused', 'resumed', 'completed', 'completed_without_time', 'cancelled']);
const DEFAULT_KEY = 'taskliner.v2.operation-journal.v1';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

function equal(left, right) {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function jstOperationalDate(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.valueOf())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const day = new Date(`${fields.year}-${fields.month}-${fields.day}T00:00:00.000Z`);
  if (Number(fields.hour) < 4) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function validateOperation(operation) {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) throw new TypeError('Operation must be an object');
  for (const key of ['taskID', 'operationID', 'eventID']) {
    if (typeof operation[key] !== 'string' || !UUID.test(operation[key])) throw new TypeError(`${key} must be a UUID`);
  }
  if (typeof operation.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(operation.dateKey)
      || new Date(`${operation.dateKey}T00:00:00.000Z`).toISOString().slice(0, 10) !== operation.dateKey) {
    throw new TypeError('dateKey must be a valid operational date');
  }
  if (!KINDS.has(operation.kind)) throw new TypeError('Unsupported operation kind');
  if (typeof operation.occurredAt !== 'string' || !Number.isFinite(Date.parse(operation.occurredAt))) throw new TypeError('occurredAt must be a date-time');
  const eventDate = jstOperationalDate(operation.occurredAt);
  const continuation = ['paused','resumed','completed','cancelled'].includes(operation.kind) && eventDate > operation.dateKey;
  if (eventDate !== operation.dateKey && !continuation) throw new TypeError('occurredAt does not belong to the supplied 04:00 JST operational date');
  if (operation.kind === 'started' && (typeof operation.executionID !== 'string' || !UUID.test(operation.executionID))) {
    throw new TypeError('executionID must be a UUID for a start operation');
  }
  return JSON.parse(JSON.stringify(operation));
}

function decodeStored(raw) {
  if (raw === null) return [];
  let document;
  try { document = JSON.parse(raw); }
  catch (error) { throw new Error(`Saved TaskLiner operation journal is unreadable: ${error.message}`); }
  if (!document || document.schemaVersion !== 1 || !Array.isArray(document.operations)) {
    throw new Error('Saved TaskLiner operation journal has an unsupported format');
  }
  const ids = new Set();
  return document.operations.map(value => {
    const operation = validateOperation(value);
    if (ids.has(operation.operationID)) throw new Error('Saved TaskLiner operation journal contains duplicate operation IDs');
    ids.add(operation.operationID);
    return operation;
  });
}

/** Durable, ordered local queue. It has no network access; callers provide the commit operation. */
export function createOperationJournalV2({ storage = globalThis.localStorage, key = DEFAULT_KEY } = {}) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new TypeError('A persistent key/value storage is required');
  }
  if (typeof key !== 'string' || !key) throw new TypeError('A journal storage key is required');
  let replaying = false;
  const read = () => decodeStored(storage.getItem(key));
  const write = operations => storage.setItem(key, JSON.stringify({ schemaVersion: 1, operations }));

  return {
    list() { return structuredClone(read()); },
    enqueue(value) {
      const operation = validateOperation(value);
      const current = read();
      const previous = current.find(item => item.operationID === operation.operationID);
      if (previous) {
        if (!equal(previous, operation)) throw new Error('operationID is already used by different queued content');
        return false;
      }
      write([...current, operation]);
      return true;
    },
    async replay(applyOperation) {
      if (typeof applyOperation !== 'function') throw new TypeError('An operation applier is required');
      if (replaying) throw new Error('Operation journal replay is already running');
      replaying = true;
      let applied = 0;
      try {
        for (const operation of read()) {
          await applyOperation(structuredClone(operation));
          const current = read();
          const remaining = current.filter(item => item.operationID !== operation.operationID);
          if (remaining.length === current.length) continue;
          write(remaining);
          applied++;
        }
        return { applied, remaining: read().length };
      } finally {
        replaying = false;
      }
    },
    discard(dateKey) {
      if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new TypeError('A valid operational date is required');
      const current = read();
      const remaining = current.filter(operation => operation.dateKey !== dateKey);
      write(remaining);
      return current.length - remaining.length;
    },
  };
}
