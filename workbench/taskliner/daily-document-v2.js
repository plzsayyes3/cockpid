const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const STATES = new Set(['todo', 'running', 'completed', 'deferred']);

function fail(message) {
  throw new TypeError(`Invalid TaskLiner v2 daily document: ${message}`);
}

function isUUID(value) {
  return typeof value === 'string' && UUID.test(value);
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validateLink(link, label) {
  if (!link || typeof link !== 'object' || Array.isArray(link)) fail(`${label}.link must be an object`);
  if (typeof link.url !== 'string' || !/^[a-z][a-z0-9+.-]*:/i.test(link.url)
    || /%(?![0-9a-f]{2})/i.test(link.url) || /\s/.test(link.url)) fail(`${label}.link.url must be an absolute URI`);
  try {
    new URL(link.url);
  } catch {
    fail(`${label}.link.url must be a valid URI`);
  }
  if (link.label !== undefined && typeof link.label !== 'string') fail(`${label}.link.label must be a string`);
}

function validateDaily(document, expectedDate) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) fail('document must be an object');
  if (document.schemaVersion !== 2) fail('unsupported schema version');
  if (!isDate(document.operationalDate)) fail('operationalDate must be a valid YYYY-MM-DD date');
  if (expectedDate !== undefined && document.operationalDate !== expectedDate) fail(`date mismatch (expected ${expectedDate}, received ${document.operationalDate})`);
  if (!Array.isArray(document.tasks)) fail('tasks must be an array');

  const taskIDs = new Set();
  const orderKeys = new Set();
  for (const [index, task] of document.tasks.entries()) {
    const label = `tasks[${index}]`;
    if (!task || typeof task !== 'object' || Array.isArray(task)) fail(`${label} must be an object`);
    if (!isUUID(task.taskID)) fail(`${label}.taskID must be a UUID`);
    if (taskIDs.has(task.taskID)) fail(`duplicate taskID ${task.taskID}`);
    taskIDs.add(task.taskID);
    if (typeof task.title !== 'string' || task.title.length < 1) fail(`${label}.title must be nonempty`);
    if (!STATES.has(task.status)) fail(`${label}.status is unsupported`);
    if (!isUUID(task.sectionID)) fail(`${label}.sectionID must be a UUID`);
    if (typeof task.orderKey !== 'string' || task.orderKey.length < 1) fail(`${label}.orderKey must be nonempty`);
    if (orderKeys.has(task.orderKey)) fail(`duplicate orderKey ${task.orderKey}`);
    orderKeys.add(task.orderKey);
    if (!Number.isInteger(task.estimateMinutes) || task.estimateMinutes < 0) fail(`${label}.estimateMinutes must be a nonnegative integer`);
    for (const key of ['masterID', 'repeatID', 'activeExecutionID']) {
      if (task[key] !== undefined && !isUUID(task[key])) fail(`${label}.${key} must be a UUID`);
    }
    if (task.status === 'running' && !isUUID(task.activeExecutionID)) fail(`${label}.activeExecutionID is required for a running task`);
    for (const key of ['plannedTime', 'repeatNotificationAt']) {
      if (task[key] !== undefined && (typeof task[key] !== 'string' || !CLOCK.test(task[key]))) fail(`${label}.${key} must be HH:mm`);
    }
    if (task.repeatNotificationEnabled !== undefined && typeof task.repeatNotificationEnabled !== 'boolean') fail(`${label}.repeatNotificationEnabled must be boolean`);
    if (task.startedAt !== undefined && (typeof task.startedAt !== 'string' || !Number.isFinite(Date.parse(task.startedAt)))) fail(`${label}.startedAt must be a date-time`);
    if (task.link !== undefined) validateLink(task.link, label);
  }
  return document;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
  }
  return value;
}

export function decodeDailyV2(text, expectedDate) {
  let document;
  try {
    document = JSON.parse(text);
  } catch (error) {
    throw new SyntaxError(`Invalid TaskLiner v2 daily JSON: ${error.message}`);
  }
  return validateDaily(document, expectedDate);
}

export function encodeDailyV2(document) {
  const snapshot = JSON.parse(JSON.stringify(document));
  validateDaily(snapshot);
  return `${JSON.stringify(canonicalize(snapshot), null, 2)}\n`;
}

