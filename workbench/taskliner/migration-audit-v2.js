import { createHash } from 'node:crypto';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function dateFromPath(path, expression) {
  const match = expression.exec(path);
  if (!match || !DATE.test(match[1])) return null;
  const parsed = new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === match[1] ? match[1] : null;
}

function fileEntries(files) {
  if (files instanceof Map) return [...files.entries()];
  if (files && typeof files === 'object' && !Array.isArray(files)) return Object.entries(files);
  throw new TypeError('Snapshot files must be a map or object');
}

function taskKeyTaskID(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const decoded = Buffer.from(value, 'base64').toString('utf8');
    const match = /(?:^|\|)task_id:([0-9a-f-]{36})(?:\||$)/i.exec(decoded);
    return match && UUID.test(match[1]) ? match[1].toLowerCase() : null;
  } catch { return null; }
}

function duplicateValues(records, field) {
  const grouped = new Map();
  for (const record of records) {
    const value = record[field];
    if (typeof value !== 'string' || !value) continue;
    const normalized = value.toLowerCase();
    const list = grouped.get(normalized) || [];
    list.push(record);
    grouped.set(normalized, list);
  }
  return [...grouped.entries()].filter(([, list]) => list.length > 1)
    .map(([value, list]) => ({ value, records: list.map(({ dateKey, path, index }) => ({ dateKey, path, index })) }));
}

/** Read-only audit. Stable IDs and legacy keys are evidence; titles are never used to assign history. */
export function auditLegacyTaskLinerV2(snapshot) {
  if (!snapshot || typeof snapshot.sourceCommitSHA !== 'string' || !snapshot.sourceCommitSHA.trim()) {
    throw new TypeError('A pinned source commit is required for migration audit');
  }
  const entries = fileEntries(snapshot.files);
  const markdown = new Set();
  const dailyDatesSeen = new Set();
  const logDatesSeen = new Set();
  const dailyFiles = new Map();
  const logFiles = new Map();
  const v2DailyFiles = new Map();
  const v2LogFiles = new Map();
  const invalidFiles = [];
  const manifestFiles = [];
  for (const [path, fileValue] of entries) {
    const file = typeof fileValue === 'string' ? { text: fileValue } : fileValue;
    if (!file || typeof file.text !== 'string') {
      invalidFiles.push({ path, reason: 'file text missing' });
      continue;
    }
    const digest = createHash('sha256').update(file.text).digest('hex');
    manifestFiles.push({ path, sha: file.sha || digest, sha256: digest });
    const markdownDate = dateFromPath(path, /^09_taskchute\/(\d{4}-\d{2}-\d{2})\.md$/);
    if (markdownDate) { markdown.add(markdownDate); continue; }
    const dailyDate = dateFromPath(path, /^09_taskchute\/daily\/(\d{4}-\d{2}-\d{2})\.json$/);
    const logDate = dateFromPath(path, /^09_taskchute\/execution-logs\/(\d{4}-\d{2}-\d{2})\.json$/);
    const v2DailyDate = dateFromPath(path, /^09_taskchute\/v2\/daily\/(\d{4}-\d{2}-\d{2})\.json$/);
    const v2LogDate = dateFromPath(path, /^09_taskchute\/v2\/execution-logs\/(\d{4}-\d{2}-\d{2})\.json$/);
    if (dailyDate) dailyDatesSeen.add(dailyDate);
    if (logDate) logDatesSeen.add(logDate);
    const date = dailyDate || logDate || v2DailyDate || v2LogDate;
    if (!date) continue;
    try {
      const parsed = JSON.parse(file.text);
      if ((parsed.dateKey || parsed.operationalDate) !== date) throw new Error('embedded date does not match file date');
      if (v2DailyDate) {
        if (parsed.schemaVersion !== 2 || !Array.isArray(parsed.tasks)) throw new Error('v2 daily tasks are missing');
        v2DailyFiles.set(date, parsed);
        continue;
      }
      if (v2LogDate) {
        if (parsed.schemaVersion !== 2 || !Array.isArray(parsed.events)) throw new Error('v2 execution events are missing');
        v2LogFiles.set(date, parsed);
        continue;
      }
      if (dailyDate) {
        if (!Array.isArray(parsed.nodes)) throw new Error('daily nodes are missing');
        dailyFiles.set(date, parsed);
      } else {
        if (!Array.isArray(parsed.events)) throw new Error('execution events are missing');
        logFiles.set(date, parsed);
      }
    } catch (error) {
      invalidFiles.push({ path, reason: error.message });
    }
  }
  const destinationCollisions = [];
  for (const [dateKey, v2Daily] of [...v2DailyFiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const v1Daily = dailyFiles.get(dateKey);
    const v1Tasks = (v1Daily?.nodes || []).filter(node => node?.kind === 'task').map(node => node?.task).filter(Boolean);
    const v2Tasks = v2Daily.tasks;
    const v1ByID = new Map(v1Tasks.filter(task => UUID.test(String(task.taskID || ''))).map(task => [task.taskID.toLowerCase(), task]));
    const v2ByID = new Map(v2Tasks.filter(task => UUID.test(String(task.taskID || ''))).map(task => [task.taskID.toLowerCase(), task]));
    const sameTitleDifferentIDs = [];
    for (const left of v1Tasks) for (const right of v2Tasks) {
      if (String(left.title || '').trim().toLocaleLowerCase() === String(right.title || '').trim().toLocaleLowerCase()
          && String(left.taskID || '').toLowerCase() !== String(right.taskID || '').toLowerCase()) {
        sameTitleDifferentIDs.push({ title: left.title || '', v1TaskID: left.taskID || null, v2TaskID: right.taskID || null, v1Status: left.status || (left.isChecked ? 'completed' : 'todo'), v2Status: right.status });
      }
    }
    const differingSharedIDs = [];
    for (const [id, left] of v1ByID) {
      const right = v2ByID.get(id);
      if (right && ['title', 'status', 'estimateMinutes', 'sectionID', 'plannedTime', 'masterID', 'repeatID'].some(key => (left[key] ?? null) !== (right[key] ?? null))) {
        differingSharedIDs.push({ taskID: id, v1Title: left.title, v2Title: right.title });
      }
    }
    destinationCollisions.push({ dateKey, hasV1Source: Boolean(v1Daily), v1TaskCount: v1Tasks.length, v2TaskCount: v2Tasks.length,
      sharedTaskIDs: [...v1ByID.keys()].filter(id => v2ByID.has(id)),
      v1OnlyTaskIDs: [...v1ByID.keys()].filter(id => !v2ByID.has(id)),
      v2OnlyTaskIDs: [...v2ByID.keys()].filter(id => !v1ByID.has(id)),
      sameTitleDifferentIDs, differingSharedIDs,
      disposition: sameTitleDifferentIDs.length || differingSharedIDs.length ? 'manual-review-required' : 'safe-to-merge-by-stable-id' });
  }
  const allTasks = [];
  const allEvents = [];
  const days = [];
  for (const dateKey of [...new Set([...dailyFiles.keys(), ...logFiles.keys()])].sort()) {
    const daily = dailyFiles.get(dateKey);
    const eventsDoc = logFiles.get(dateKey);
    const tasks = (daily?.nodes || []).filter(node => node?.kind === 'task').map(node => node?.task).filter(Boolean);
    const taskRecords = tasks.map((task, index) => ({ dateKey, index, taskID: task.taskID || null,
      legacyTaskKey: task.legacyTaskKey || null, title: task.title || '' }));
    const taskIDCounts = new Map();
    for (const task of taskRecords) if (task.taskID) taskIDCounts.set(task.taskID.toLowerCase(), (taskIDCounts.get(task.taskID.toLowerCase()) || 0) + 1);
    const duplicateTaskIDs = [...taskIDCounts].filter(([, count]) => count > 1).map(([id]) => id);
    const logEvents = eventsDoc?.events || [];
    let exactMatches = 0, ambiguousMatches = 0, cancelledEventCount = 0;
    const unresolvedEvents = [];
    logEvents.forEach((event, index) => {
      const record = { ...event, dateKey, index, path: `09_taskchute/execution-logs/${dateKey}.json` };
      allEvents.push(record);
      if (event.kind === 'cancelled') { cancelledEventCount++; return; }
      const decodedID = taskKeyTaskID(event.taskKey);
      const candidates = taskRecords.filter(task =>
        (event.taskID && task.taskID?.toLowerCase() === String(event.taskID).toLowerCase())
        || (event.taskKey && task.legacyTaskKey === event.taskKey)
        || (decodedID && task.taskID?.toLowerCase() === decodedID));
      if (candidates.length === 1 && !duplicateTaskIDs.includes(candidates[0].taskID?.toLowerCase())) exactMatches++;
      else {
        if (candidates.length > 1) ambiguousMatches++;
        unresolvedEvents.push({ dateKey, eventID: event.eventID || null, operationID: event.operationID || null,
          kind: event.kind || null, taskKey: event.taskKey || null, titleSnapshot: event.taskTitleSnapshot || '',
          reason: candidates.length > 1 ? 'multiple stable-ID candidates' : candidates.length === 1 ? 'duplicate stable task ID' : 'no exact stable-ID match' });
      }
    });
    allTasks.push(...taskRecords.map(task => ({ ...task, path: `09_taskchute/daily/${dateKey}.json` })));
    days.push({ dateKey, taskCount: tasks.length, stableTaskIDs: taskRecords.filter(task => task.taskID).length,
      duplicateTaskIDs, eventCount: logEvents.length, exactMatches, ambiguousMatches, cancelledEventCount,
      unresolvedEventIDs: unresolvedEvents.map(event => event.eventID), unresolvedEvents,
      hasDailyJSON: Boolean(daily), hasExecutionLog: Boolean(eventsDoc), hasMarkdown: markdown.has(dateKey) });
  }
  const eventIdentityCollisions = [];
  const v1EventsByID = new Map(allEvents.filter(event => typeof event.eventID === 'string' && event.eventID).map(event => [event.eventID.toLowerCase(), event]));
  for (const [dateKey, v2Log] of [...v2LogFiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const event of v2Log.events) {
      const legacy = v1EventsByID.get(String(event.eventID || '').toLowerCase());
      if (!legacy) continue;
      const differs = ['kind', 'occurredAt', 'taskTitleSnapshot', 'taskID', 'executionID'].some(key => (legacy[key] ?? null) !== (event[key] ?? null));
      if (differs) eventIdentityCollisions.push({ eventID: event.eventID, dateKey, legacyKind: legacy.kind || null, v2Kind: event.kind || null,
        legacyTitle: legacy.taskTitleSnapshot || '', v2Title: event.taskTitleSnapshot || '', legacyPath: legacy.path,
        v2Path: `09_taskchute/v2/execution-logs/${dateKey}.json` });
    }
  }
  const duplicateEventIDs = duplicateValues(allEvents, 'eventID');
  const legacyOperationIDGroups = duplicateValues(allEvents, 'operationID').map(group => {
    const events = group.records.map(record => allEvents.find(event => event.dateKey === record.dateKey && event.index === record.index));
    const kinds = events.map(event => event.kind).sort();
    const dates = new Set(events.map(event => event.dateKey));
    const pairedLegacyTransaction = events.length === 2 && dates.size === 1
      && kinds.length === 2 && events[0].kind !== events[1].kind
      && new Set(kinds).size === 2 && ['ended', 'started'].every(kind => kinds.includes(kind))
      && Number.isInteger(events[0].index) && events[1].index === events[0].index + 1
      && typeof events[0].occurredAt === 'string' && events[0].occurredAt === events[1].occurredAt;
    return { ...group, classification: pairedLegacyTransaction ? 'paired-legacy-transaction' : 'unexpected-reuse' };
  });
  const pairedLegacyOperationIDs = legacyOperationIDGroups.filter(group => group.classification === 'paired-legacy-transaction');
  const unexpectedLegacyOperationIDReuse = legacyOperationIDGroups.filter(group => group.classification === 'unexpected-reuse');
  const unresolvedEvents = days.flatMap(day => day.unresolvedEvents);
  return {
    sourceCommitSHA: snapshot.sourceCommitSHA,
    summary: {
      dailyDocuments: dailyFiles.size, executionLogDocuments: logFiles.size, taskCount: allTasks.length,
      eventCount: allEvents.length, exactMatches: days.reduce((sum, day) => sum + day.exactMatches, 0),
      unresolvedEvents: unresolvedEvents.length, ambiguousEvents: days.reduce((sum, day) => sum + day.ambiguousMatches, 0),
      pairedLegacyOperationIDGroups: pairedLegacyOperationIDs.length,
      unexpectedLegacyOperationIDReuse: unexpectedLegacyOperationIDReuse.length,
    },
    days,
    destinationCollisions,
    eventIdentityCollisions,
    duplicateTaskIDs: duplicateValues(allTasks, 'taskID'),
    duplicateEventIDs,
    legacyOperationIDGroups,
    pairedLegacyOperationIDs,
    unexpectedLegacyOperationIDReuse,
    invalidFiles,
    missingDailyDates: [...logDatesSeen].filter(date => !dailyDatesSeen.has(date)).sort(),
    missingMarkdownDates: [...dailyDatesSeen].filter(date => !markdown.has(date)).sort(),
    backupManifest: { sourceCommitSHA: snapshot.sourceCommitSHA, files: manifestFiles.sort((a, b) => a.path.localeCompare(b.path)) },
  };
}
