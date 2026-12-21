import { encodeDailyV2 } from './daily-document-v2.js';
import { encodeExecutionLogV2 } from './execution-log-v2.js';
import { encodeSettingsV2 } from './settings-v2.js';
import { operationalDateV2 } from './day-transition-v2.js';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

function escapeMarkdown(value) {
  return String(value ?? '').replace(/[\\`*_{}\[\]()#+.!|>]/g, '\\$&').replace(/[\r\n]+/g, ' ');
}

function parsedInstant(value) {
  const instant = new Date(value);
  if (!Number.isFinite(instant.valueOf())) throw new TypeError(`Invalid execution timestamp: ${value}`);
  return instant;
}

function clock(instant, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.hour}:${values.minute}`;
}

function calendarStamp(instant, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function elapsedSeconds(events) {
  let activeFrom = null, total = 0, terminal = null;
  for (const event of events) {
    const instant = parsedInstant(event.occurredAt);
    if (event.kind === 'started' || event.kind === 'resumed') {
      if (!activeFrom) activeFrom = instant;
    } else if (['paused', 'completed', 'cancelled'].includes(event.kind)) {
      if (activeFrom) total += Math.max(0, (instant.valueOf() - activeFrom.valueOf()) / 1000);
      activeFrom = null;
      if (event.kind === 'completed' || event.kind === 'cancelled') terminal = instant;
    }
  }
  return { total, terminal, active: activeFrom !== null };
}

function eventTimeRange(start, end, timezone) {
  if (!end) return `${clock(start, timezone)}–進行中`;
  const startDate = calendarStamp(start, timezone), endDate = calendarStamp(end, timezone);
  const startLabel = startDate === endDate ? clock(start, timezone) : `${startDate.slice(5).replace('-', '/')} ${clock(start, timezone)}`;
  const endLabel = startDate === endDate ? clock(end, timezone) : `${endDate.slice(5).replace('-', '/')} ${clock(end, timezone)}`;
  return `${startLabel}–${endLabel}`;
}

export function renderMonthlyMarkdownV2(yearMonth, dailyDocuments, executionLogs, settings) {
  if (typeof yearMonth !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(yearMonth)) throw new TypeError('Invalid month; expected YYYY-MM');
  if (!Array.isArray(dailyDocuments) || !Array.isArray(executionLogs)) throw new TypeError('Daily documents and execution logs must be arrays');
  encodeSettingsV2(settings);
  const dailyByDate = new Map();
  for (const document of dailyDocuments) {
    encodeDailyV2(document);
    if (dailyByDate.has(document.operationalDate)) throw new TypeError(`Duplicate daily document: ${document.operationalDate}`);
    dailyByDate.set(document.operationalDate, document);
  }
  const logByDate = new Map();
  for (const document of executionLogs) {
    encodeExecutionLogV2(document);
    if (logByDate.has(document.operationalDate)) throw new TypeError(`Duplicate execution log: ${document.operationalDate}`);
    logByDate.set(document.operationalDate, document);
  }

  const sectionNames = new Map(settings.sections.map(section => [section.sectionID, section.name]));
  const runs = new Map(), unassigned = new Map();
  for (const document of executionLogs) {
    for (const event of document.events) {
      const instant = parsedInstant(event.occurredAt);
      const operationDate = operationalDateV2(instant, settings);
      if (event.assignmentStatus === 'unassigned') {
        if (operationDate.startsWith(yearMonth)) {
          const rows = unassigned.get(operationDate) || [];
          rows.push({ event, instant });
          unassigned.set(operationDate, rows);
        }
        continue;
      }
      const key = `${event.taskID}:${event.executionID}`;
      const run = runs.get(key) || { taskID: event.taskID, executionID: event.executionID, events: [] };
      run.events.push({ event, instant, operationDate });
      runs.set(key, run);
    }
  }

  const recordsByDate = new Map();
  for (const run of runs.values()) {
    run.events.sort((left, right) => left.instant - right.instant || left.event.eventID.localeCompare(right.event.eventID));
    const start = run.events.find(item => item.event.kind === 'started') || run.events.find(item => item.event.kind === 'resumed');
    if (!start || !start.operationDate.startsWith(yearMonth)) continue;
    const { total, terminal, active } = elapsedSeconds(run.events.map(item => item.event));
    const title = start.event.taskTitleSnapshot;
    const sectionID = start.event.sectionIDSnapshot;
    const section = sectionNames.get(sectionID) || '区分不明';
    const end = terminal;
    const actual = Math.floor(total / 60);
    const state = end ? `実績 ${actual}分` : active ? '実行中' : `実績 ${actual}分`;
    const row = `- ${eventTimeRange(start.instant, end, settings.timezone)}｜${state}｜${escapeMarkdown(title)}｜${escapeMarkdown(section)}`;
    const rows = recordsByDate.get(start.operationDate) || [];
    rows.push({ start: start.instant, row, key: run.executionID });
    recordsByDate.set(start.operationDate, rows);
  }

  const dates = new Set();
  for (const [date] of dailyByDate) if (date.startsWith(yearMonth)) dates.add(date);
  for (const [date] of recordsByDate) dates.add(date);
  for (const [date] of unassigned) dates.add(date);

  const [year, month] = yearMonth.split('-').map(Number);
  const lines = [`# ${year}年${month}月`, ''];
  for (const date of [...dates].sort()) {
    const dateObject = new Date(`${date}T00:00:00.000Z`);
    lines.push(`## ${date}（${WEEKDAYS[dateObject.getUTCDay()]}）`);
    const document = dailyByDate.get(date);
    if (document) {
      lines.push('', '### タスク');
      const status = { todo: ' ', running: '/', completed: 'x', deferred: '>' };
      for (const task of [...document.tasks].sort((a, b) => a.orderKey.localeCompare(b.orderKey) || a.taskID.localeCompare(b.taskID))) {
        const section = sectionNames.get(task.sectionID) || '区分不明';
        lines.push(`- [${status[task.status]}] ${escapeMarkdown(task.title)}｜${escapeMarkdown(section)}｜見積 ${task.estimateMinutes}分`);
      }
    }
    const records = recordsByDate.get(date) || [];
    records.sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));
    if (records.length) lines.push('', '### 実行記録', ...records.map(record => record.row));
    const unresolved = unassigned.get(date) || [];
    unresolved.sort((a, b) => a.instant - b.instant || a.event.eventID.localeCompare(b.event.eventID));
    if (unresolved.length) {
      lines.push('', '### 未割当の実行記録');
      for (const { event, instant } of unresolved) lines.push(`- ${clock(instant, settings.timezone)}｜${event.kind}｜${escapeMarkdown(event.taskTitleSnapshot)}（未割当）`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
