import { assignTaskSectionV2 } from './section-timing-v2.js?v=20261223-time-sections';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isoWeekday(dateKey) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

function isDue(repeat, dateKey) {
  const schedule = repeat.schedule || {};
  const weekday = isoWeekday(dateKey);
  if (schedule.frequency === 'daily') return true;
  if (schedule.frequency === 'weekdays') return Array.isArray(schedule.weekdays) && schedule.weekdays.includes(weekday);
  if (schedule.frequency === 'weekly') return Array.isArray(schedule.weekdays) && schedule.weekdays.includes(weekday);
  if (schedule.frequency === 'biweekly') {
    if (weekday !== schedule.weekday) return false;
    const day = value => Date.parse(`${value}T00:00:00Z`);
    const days = Math.round((day(dateKey) - day(schedule.anchorDate)) / 86_400_000);
    return days >= 0 && days % 14 === 0;
  }
  if (schedule.frequency === 'nthWeekday') {
    if (weekday !== schedule.weekday) return false;
    const day = Number(dateKey.slice(8, 10));
    return Math.ceil(day / 7) === schedule.nth;
  }
  if (schedule.frequency === 'monthEnd') {
    const [year, month, day] = dateKey.split('-').map(Number);
    return day === new Date(Date.UTC(year, month, 0)).getUTCDate();
  }
  if (schedule.frequency === 'monthly') {
    const [, , day] = dateKey.split('-').map(Number);
    return Number.isInteger(schedule.dayOfMonth) && schedule.dayOfMonth === day;
  }
  return false;
}

/** Build immutable daily task snapshots from enabled V2 Repeat and Master records. */
export function generateDueRepeatsV2({ dateKey, masters = [], repeats = [], existingTasks = [], sections, now = new Date(), createID = () => globalThis.crypto.randomUUID() } = {}) {
  const parsedDate = typeof dateKey === 'string' ? new Date(`${dateKey}T00:00:00Z`) : null;
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Number.isFinite(parsedDate?.valueOf()) || parsedDate.toISOString().slice(0, 10) !== dateKey) throw new TypeError('A valid dateKey is required');
  const masterByID = new Map(masters.map(master => [master.id, master]));
  const existingRepeatIDs = new Set(existingTasks.map(task => task.repeatID).filter(Boolean));
  const seen = new Set();
  const due = repeats.filter(repeat => repeat?.enabled === true && !existingRepeatIDs.has(repeat.id) && isDue(repeat, dateKey))
    .sort((a, b) => String(a.plannedTime || '').localeCompare(String(b.plannedTime || '')) || a.id.localeCompare(b.id));
  return due.map(repeat => {
    const master = repeat.masterID ? masterByID.get(repeat.masterID) : null;
    if (repeat.masterID && !master) return null;
    const taskID = createID();
    if (!UUID.test(String(taskID)) || seen.has(taskID)) throw new TypeError('Generated daily task IDs must be unique UUIDs');
    seen.add(taskID);
    const source = master || repeat;
    const task = {
      taskID, title: String(source.title || repeat.title).trim(), sectionID: repeat.sectionID || source.sectionID,
      estimateMinutes: Number.isInteger(repeat.estimateMinutes) ? repeat.estimateMinutes : source.estimateMinutes,
      ...(repeat.masterID ? { masterID: repeat.masterID } : {}), repeatID: repeat.id,
      ...(repeat.plannedTime ? { plannedTime: repeat.plannedTime } : {}), ...(repeat.link ? { link: structuredClone(repeat.link) } : source.link ? { link: structuredClone(source.link) } : {}),
    };
    return sections ? assignTaskSectionV2(task, sections, now, { initialMigration: true }) : task;
  }).filter(Boolean);
}
