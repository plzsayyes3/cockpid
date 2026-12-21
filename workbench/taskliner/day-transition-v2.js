import { encodeDailyV2 } from './daily-document-v2.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDateKey(value) {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function shiftDate(dateKey, amount) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function settingsValues(settings) {
  const timezone = settings?.timezone;
  const boundary = settings?.operationalDayBoundaryMinute;
  if (typeof timezone !== 'string' || !Number.isInteger(boundary) || boundary < 0 || boundary >= 1440) {
    throw new TypeError('Invalid TaskLiner v2 operational-day settings');
  }
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0)); }
  catch { throw new TypeError('Unsupported operational-day timezone'); }
  return { timezone, boundary };
}

export function operationalDateV2(instant, settings) {
  const { timezone, boundary } = settingsValues(settings);
  const date = instant instanceof Date ? instant : new Date(instant);
  if (!Number.isFinite(date.valueOf())) throw new TypeError('Invalid transition instant');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const localDate = `${values.year}-${values.month}-${values.day}`;
  if (!validDateKey(localDate)) throw new TypeError('Could not determine local operational date');
  return Number(values.hour) * 60 + Number(values.minute) < boundary ? shiftDate(localDate, -1) : localDate;
}

export function planTransitionsV2({ dailyDocuments, now, settings }) {
  if (!Array.isArray(dailyDocuments)) throw new TypeError('dailyDocuments must be an array');
  const targetDate = operationalDateV2(now, settings);
  const transitions = [];
  for (const document of dailyDocuments) {
    if (!document || !validDateKey(document.operationalDate) || !Array.isArray(document.tasks)) {
      throw new TypeError('Invalid daily document in transition snapshot');
    }
    if (document.operationalDate >= targetDate) continue;
    for (const task of document.tasks) {
      if (task.status === 'completed') continue;
      transitions.push({
        transitionID: `${task.taskID}:${document.operationalDate}->${targetDate}`,
        sourceDate: document.operationalDate,
        targetDate,
        taskID: task.taskID,
        task: JSON.parse(JSON.stringify(task)),
      });
    }
  }
  transitions.sort((left, right) => left.sourceDate.localeCompare(right.sourceDate)
    || left.task.orderKey.localeCompare(right.task.orderKey) || left.taskID.localeCompare(right.taskID));
  return transitions;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

function sameTaskIgnoringOrder(left, right) {
  const a = { ...left }, b = { ...right };
  delete a.orderKey; delete b.orderKey;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function validatePair(transition, sourceDay, targetDay) {
  if (!transition || typeof transition.transitionID !== 'string' || !transition.transitionID
    || !validDateKey(transition.sourceDate) || !validDateKey(transition.targetDate)
    || !sourceDay || !targetDay || sourceDay.operationalDate !== transition.sourceDate
    || targetDay.operationalDate !== transition.targetDate || transition.task?.taskID !== transition.taskID) {
    throw new TypeError('Invalid TaskLiner v2 transition pair');
  }
}

export function applyTransitionV2(transition, sourceDay, targetDay) {
  validatePair(transition, sourceDay, targetDay);
  const source = JSON.parse(JSON.stringify(sourceDay));
  const target = JSON.parse(JSON.stringify(targetDay));
  const sourceIndex = source.tasks.findIndex(task => task.taskID === transition.taskID);
  const targetIndex = target.tasks.findIndex(task => task.taskID === transition.taskID);
  if (sourceIndex < 0) {
    return { sourceDay: source, targetDay: target, applied: false, conflict: false };
  }
  if (targetIndex >= 0) {
    if (!sameTaskIgnoringOrder(source.tasks[sourceIndex], target.tasks[targetIndex])) {
      return { sourceDay: source, targetDay: target, applied: false, conflict: true };
    }
    source.tasks.splice(sourceIndex, 1);
    encodeDailyV2(source); encodeDailyV2(target);
    return { sourceDay: source, targetDay: target, applied: true, conflict: false };
  }

  const moving = source.tasks[sourceIndex];
  const lastOrderKey = target.tasks.map(task => task.orderKey).sort().at(-1) || '';
  moving.orderKey = `${lastOrderKey}~${transition.transitionID}`;
  source.tasks.splice(sourceIndex, 1);
  target.tasks.push(moving);
  encodeDailyV2(source); encodeDailyV2(target);
  return { sourceDay: source, targetDay: target, applied: true, conflict: false };
}
