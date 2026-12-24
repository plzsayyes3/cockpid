import { decodeDailyV2, encodeDailyV2 } from './daily-document-v2.js';
import { decodeExecutionLogV2, encodeExecutionLogV2 } from './execution-log-v2.js?v=20261223-cross-day';
import { commitDayBundleV2 } from './day-bundle-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS = new Set(['started', 'paused', 'resumed', 'completed', 'completed_without_time', 'cancelled']);

function requireUUID(value, field) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new TypeError(`${field} must be a UUID`);
}

function equalEvent(event, expected) {
  return ['eventID', 'taskID', 'executionID', 'operationID', 'kind', 'occurredAt']
    .every(key => (event[key] ?? null) === (expected[key] ?? null));
}

function retryMatches(executionLog, task, event, expected) {
  const latestTaskEvent = [...executionLog.events].reverse().find(item => item.taskID === task.taskID);
  if (latestTaskEvent?.eventID !== event.eventID || !equalEvent(event, { ...expected, executionID: event.executionID })) return false;
  if (event.kind === 'completed_without_time') return !event.executionID && task.status === 'completed';
  const started = executionLog.events.some(item => item.taskID === task.taskID && item.executionID === event.executionID && item.kind === 'started');
  return UUID.test(event.executionID ?? '') && started;
}

function expectedStatus(kind) {
  if (kind === 'started' || kind === 'resumed') return 'running';
  if (kind === 'completed' || kind === 'completed_without_time') return 'completed';
  return 'deferred';
}

/** Apply one idempotent execution action to a same-day JSON bundle and atomically commit it. */
export async function executeTaskOperationV2({
  repository, dateKey, taskID, kind, occurredAt, operationID, eventID, executionID, duplicateTaskID,
}) {
  if (!repository || typeof repository.readFiles !== 'function' || typeof repository.commitV2Changes !== 'function') {
    throw new TypeError('A TaskLiner v2 repository is required');
  }
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new TypeError('A valid operational date is required');
  requireUUID(taskID, 'taskID');
  requireUUID(operationID, 'operationID');
  requireUUID(eventID, 'eventID');
  if (!KINDS.has(kind)) throw new TypeError('Unsupported execution operation');
  if (typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) throw new TypeError('occurredAt must be an ISO date-time');

  if (duplicateTaskID !== undefined) { requireUUID(duplicateTaskID, 'duplicateTaskID'); if (kind !== 'completed') throw new Error('Duplication requires completion'); }
  const paths = dailyV2Paths(dateKey);
  const snapshot = await repository.readFiles([paths.daily, paths.log]);
  const dailyFile = snapshot.files[paths.daily];
  if (!dailyFile?.text) throw new Error(`TaskLiner v2 daily document is missing: ${dateKey}`);
  const daily = decodeDailyV2(dailyFile.text, dateKey);
  const logFile = snapshot.files[paths.log];
  const executionLog = logFile?.text
    ? decodeExecutionLogV2(logFile.text, dateKey)
    : { schemaVersion: 2, operationalDate: dateKey, events: [] };

  const task = daily.tasks.find(item => item.taskID === taskID);
  if (!task) throw new Error(`Task not found: ${taskID}`);
  if (['started', 'resumed'].includes(kind)
      && daily.tasks.some(item => item.taskID !== taskID && item.status === 'running')) {
    throw new Error('Another task is already running');
  }
  const existingOperation = executionLog.events.find(event => event.operationID === operationID);
  if (existingOperation) {
    const expected = { eventID, taskID, operationID, kind, occurredAt };
    if (!retryMatches(executionLog, task, existingOperation, expected) ||
        (kind === 'started' && existingOperation.executionID !== executionID)) {
      throw new Error('operationID is already used by a different execution event');
    }
    if (task.status !== expectedStatus(kind)) throw new Error('The committed event and task state do not match');
    if (duplicateTaskID && !daily.tasks.some(item => item.taskID === duplicateTaskID)) throw new Error('Committed duplicate is missing');
    return { alreadyApplied: true, committed: false, commitSHA: snapshot.headSHA, daily, executionLog };
  }

  // Revalidate against the latest local/remote snapshot, not only the menu's old view.
  // Equal timestamps allow the ordinary finish-and-start handoff.
  if (['started','resumed'].includes(kind)) {
    const latest=Math.max(-Infinity,...executionLog.events.filter(event=>event.assignmentStatus==='confirmed'&&event.kind!=='completed_without_time').map(event=>Date.parse(event.occurredAt)));
    if (Date.parse(occurredAt)<latest) throw new Error('Execution time overlap: start must not precede the latest recorded execution event');
  }
  if (['completed','paused','cancelled'].includes(kind)&&task.activeExecutionID) {
    const latest=Math.max(Date.parse(task.startedAt||'')||-Infinity,...executionLog.events.filter(event=>event.assignmentStatus==='confirmed'&&event.executionID===task.activeExecutionID).map(event=>Date.parse(event.occurredAt)));
    if (Date.parse(occurredAt)<latest) throw new Error('Execution end time precedes the latest recorded execution event');
  }
  let activeExecutionID;
  switch (kind) {
    case 'started':
      if (!['todo', 'deferred'].includes(task.status) || task.activeExecutionID) throw new Error('Task cannot start from its current state');
      requireUUID(executionID, 'executionID');
      activeExecutionID = executionID;
      task.status = 'running';
      task.activeExecutionID = executionID;
      task.startedAt = occurredAt;
      break;
    case 'resumed':
      if (task.status !== 'deferred' || !task.activeExecutionID) throw new Error('Task cannot resume without a paused execution');
      activeExecutionID = task.activeExecutionID;
      task.status = 'running';
      break;
    case 'paused':
      if (task.status !== 'running' || !task.activeExecutionID) throw new Error('Task cannot pause unless it is running');
      activeExecutionID = task.activeExecutionID;
      task.status = 'deferred';
      break;
    case 'completed':
      if (task.status !== 'running' || !task.activeExecutionID) throw new Error('Task cannot complete unless it is running');
      activeExecutionID = task.activeExecutionID;
      task.status = 'completed';
      delete task.activeExecutionID;
      break;
    case 'completed_without_time':
      if (!['todo', 'deferred'].includes(task.status) || task.activeExecutionID) throw new Error('Task cannot complete without time from its current state');
      task.status = 'completed';
      delete task.startedAt;
      break;
    case 'cancelled':
      if (!['running', 'deferred'].includes(task.status) || !task.activeExecutionID) throw new Error('Task has no execution to cancel');
      activeExecutionID = task.activeExecutionID;
      task.status = 'deferred';
      delete task.activeExecutionID;
      break;
  }

  const event = {
    eventID, operationID, assignmentStatus: 'confirmed', taskID,
    ...(activeExecutionID ? { executionID: activeExecutionID } : {}), kind, occurredAt,
    taskTitleSnapshot: task.title, sectionIDSnapshot: task.sectionID,
  };
  if (duplicateTaskID) {
    if (daily.tasks.some(item => item.taskID === duplicateTaskID)) throw new Error('Duplicate task ID already exists');
    const history = executionLog.events.filter(item => item.assignmentStatus === 'confirmed' && item.taskID === taskID && item.executionID === activeExecutionID);
    const start = Date.parse(task.startedAt || history.find(item => item.kind === 'started')?.occurredAt || '');
    const end = Date.parse(occurredAt);
    if (!Number.isFinite(start) || end < start) throw new Error('Invalid interruption time');
    let elapsed = 0, activeSince = start;
    for (const item of history) {
      const time = Date.parse(item.occurredAt);
      if (item.kind === 'paused' && activeSince !== null) {
        if (time < activeSince || time > end) throw new Error('Invalid pause time');
        elapsed += time - activeSince; activeSince = null;
      } else if (item.kind === 'resumed' && activeSince === null) {
        if (time > end) throw new Error('Invalid resume time');
        activeSince = time;
      }
    }
    if (activeSince !== null) elapsed += end - activeSince;
    const remaining = Math.max(0, Math.round(task.estimateMinutes - elapsed / 60000));
    const maxOrder = daily.tasks.reduce((max, item) => item.orderKey > max ? item.orderKey : max, '');
    daily.tasks.push({ taskID: duplicateTaskID, title: task.title, status: 'todo', sectionID: task.sectionID,
      orderKey: maxOrder + '~' + duplicateTaskID, estimateMinutes: remaining,
      ...(task.masterID ? { masterID: task.masterID } : {}), ...(task.link ? { link: structuredClone(task.link) } : {}) });
  }
  executionLog.events.push(event);
  encodeDailyV2(daily);
  encodeExecutionLogV2(executionLog);
  const committed = await commitDayBundleV2({ repository, expectedHead: snapshot.headSHA, daily, executionLog, operationID });
  return { alreadyApplied: false, committed: true, commitSHA: committed.commitSHA, daily, executionLog };
}
