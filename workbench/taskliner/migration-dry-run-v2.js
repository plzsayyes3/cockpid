import { createHash } from 'node:crypto';
import { encodeExecutionLogV2 } from './execution-log-v2.js';

function deterministicUUID(seed) {
  const bytes = createHash('sha256').update(seed).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function dateFromSourcePath(path) {
  const match = /^09_taskchute\/execution-logs\/(\d{4}-\d{2}-\d{2})\.json$/.exec(path);
  if (!match || new Date(`${match[1]}T00:00:00Z`).toISOString().slice(0, 10) !== match[1]) {
    throw new TypeError('Source path must contain a valid execution log date');
  }
  return match[1];
}

function normalizedKind(kind) {
  if (kind === 'ended') return 'completed';
  if (['started', 'paused', 'resumed', 'completed', 'cancelled'].includes(kind)) return kind;
  throw new TypeError(`Unsupported legacy event kind: ${String(kind)}`);
}

function operationalDateFor(value) {
  const instant = new Date(value);
  if (!Number.isFinite(instant.valueOf())) throw new TypeError('Legacy event has an invalid date-time');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const day = new Date(`${fields.year}-${fields.month}-${fields.day}T00:00:00.000Z`);
  if (Number(fields.hour) < 4) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Converts one pinned legacy log into a deterministic preview. It never writes data.
 * Events remain unassigned unless every stable reference is explicitly supplied.
 */
export function prepareExecutionLogMigrationV2({ sourcePath, sourceText, dailyTasks = [], mappings = {} }) {
  if (typeof sourceText !== 'string') throw new TypeError('Source log text is required');
  const operationalDate = dateFromSourcePath(sourcePath);
  let source;
  try { source = JSON.parse(sourceText); }
  catch (error) { throw new SyntaxError(`Legacy execution log is invalid JSON: ${error.message}`); }
  if (!source || source.dateKey !== operationalDate || !Array.isArray(source.events)) {
    throw new TypeError('Legacy execution log date or events are invalid');
  }
  const digest = createHash('sha256').update(sourceText).digest('hex');
  const taskIDsForDate = date => new Set((Array.isArray(dailyTasks) ? dailyTasks : dailyTasks[date] || [])
    .map(task => task?.taskID).filter(Boolean));
  const usedEventIDs = new Set();
  const usedOperationIDs = new Set();
  const routed = source.events.map((legacy, index) => {
    if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) throw new TypeError(`Legacy event ${index} is invalid`);
    const seed = `${sourcePath}\n${digest}\n${index}`;
    let eventID = typeof legacy.eventID === 'string' ? legacy.eventID.toLowerCase() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(eventID) || usedEventIDs.has(eventID)) {
      eventID = deterministicUUID(`${seed}\nevent`);
    }
    usedEventIDs.add(eventID);
    let operationID = deterministicUUID(`${seed}\noperation`);
    while (usedOperationIDs.has(operationID)) operationID = deterministicUUID(`${operationID}\ncollision`);
    usedOperationIDs.add(operationID);

    const eventDate = operationalDateFor(legacy.occurredAt);
    const mapping = mappings[eventID];
    const mapped = Boolean(mapping);
    if (mapped && (!taskIDsForDate(eventDate).has(mapping.taskID))) {
      throw new TypeError(`Mapped taskID is not present in the day's stable task list: ${mapping.taskID}`);
    }
    const extensions = { ...(legacy.extensions && typeof legacy.extensions === 'object' ? legacy.extensions : {}) };
    if (legacy.operationID) extensions.legacyOperationID = legacy.operationID;
    const common = {
      eventID, operationID, assignmentStatus: mapped ? 'confirmed' : 'unassigned',
      kind: normalizedKind(legacy.kind), occurredAt: legacy.occurredAt,
      taskTitleSnapshot: typeof legacy.taskTitleSnapshot === 'string' ? legacy.taskTitleSnapshot : '',
      extensions,
    };
    const event = mapped
      ? { ...common, taskID: mapping.taskID, executionID: mapping.executionID, sectionIDSnapshot: mapping.sectionIDSnapshot }
      : { ...common, legacyTaskKey: typeof legacy.taskKey === 'string' && legacy.taskKey ? legacy.taskKey : `legacy-unkeyed:${digest}:${index}`,
        legacyPayload: structuredClone(legacy) };
    return { eventDate, event };
  });

  const groups = new Map();
  for (const item of routed) {
    const events = groups.get(item.eventDate) || [];
    events.push(item.event);
    groups.set(item.eventDate, events);
  }
  const documents = [...groups].sort(([left], [right]) => left.localeCompare(right)).map(([date, events]) => {
    const document = { schemaVersion: 2, operationalDate: date, events };
    return { operationalDate: date, path: `09_taskchute/v2/execution-logs/${date}.json`, document,
      encoded: encodeExecutionLogV2(document) };
  });
  return {
    status: 'ready', sourcePath, sourceSHA256: digest, sourceEventCount: source.events.length,
    assignedCount: routed.filter(item => item.event.assignmentStatus === 'confirmed').length,
    unassignedCount: routed.filter(item => item.event.assignmentStatus === 'unassigned').length,
    documents, document: documents.length === 1 ? documents[0].document : null,
  };
}
