const DEFAULT_SECTIONS = Object.freeze([
  { sectionID: '04000000-0000-4000-8000-000000000004', name: '4-9', displayOrder: 0, startHour: 4, endHour: 9, enabled: true },
  { sectionID: '09000000-0000-4000-8000-000000000009', name: '9-19', displayOrder: 1, startHour: 9, endHour: 19, enabled: true },
  { sectionID: '19000000-0000-4000-8000-000000000019', name: '19-23', displayOrder: 2, startHour: 19, endHour: 23, enabled: true },
  { sectionID: '23000000-0000-4000-8000-000000000023', name: '23-4', displayOrder: 3, startHour: 23, endHour: 4, enabled: true },
]);

export function defaultSectionsV2() {
  return DEFAULT_SECTIONS.map(section => ({ ...section }));
}

function timeMinutes(time) {
  if (time instanceof Date) {
    if (!Number.isFinite(time.valueOf())) return null;
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(time);
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = Number(parts.find(part => part.type === 'minute')?.value);
    return Number.isInteger(hour) && Number.isInteger(minute) ? hour * 60 + minute : null;
  }
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function operationalMinutes(time) {
  const minutes = timeMinutes(time);
  if (minutes === null) return null;
  return minutes < 4 * 60 ? minutes + 24 * 60 : minutes;
}

export function sectionForTimeV2(sections, time) {
  const minutes = timeMinutes(time);
  if (minutes === null || !Array.isArray(sections)) return null;
  return sections.filter(section => section?.enabled).sort((a, b) => a.displayOrder - b.displayOrder).find(section => {
    const start = section.startHour * 60;
    const end = section.endHour * 60;
    return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
  }) || null;
}

export function assignTaskSectionV2(task, sections, now, { initialMigration = false } = {}) {
  const planned = task?.plannedTime ? sectionForTimeV2(sections, task.plannedTime) : null;
  if (planned) return { ...task, sectionID: planned.sectionID };
  const current = sectionForTimeV2(sections, now);
  const existing = sections.find(section => section?.enabled && section.sectionID === task?.sectionID);
  if (!task?.plannedTime && !initialMigration && existing) return { ...task };
  return current ? { ...task, sectionID: current.sectionID } : { ...task };
}

export function migrateTimeSectionsSettingsV2(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new TypeError('settings must be an object');
  if (settings.timeSectionsVersion === 1) {
    if (typeof settings.movePastTasksToCurrentSection === 'boolean') return { settings, changed: false };
    return { settings: { ...settings, movePastTasksToCurrentSection: false }, changed: true };
  }
  return {
    settings: {
      ...settings,
      sections: defaultSectionsV2(),
      timeSectionsVersion: 1,
      movePastTasksToCurrentSection: typeof settings.movePastTasksToCurrentSection === 'boolean' ? settings.movePastTasksToCurrentSection : false,
    },
    changed: true,
  };
}

export function applyTimeSectionsToDailyV2(daily, { sections, now, movePastTasks = false, isCurrentOperationalDay = false, initialMigration = false, preserveAssignedSections = false } = {}) {
  if (!daily || !Array.isArray(daily.tasks)) throw new TypeError('A TaskLiner daily document is required');
  const current = sectionForTimeV2(sections, now);
  const nowOperational = operationalMinutes(now);
  let changed = false;
  const tasks = daily.tasks.map(task => {
    if (!['todo', 'deferred'].includes(task.status)) return task;
    let target = task.plannedTime ? sectionForTimeV2(sections, task.plannedTime) : null;
    if (!task.plannedTime) {
      const oldSection = sections.find(section => section.enabled && section.sectionID === task.sectionID);
      if (initialMigration || !oldSection) target = current;
      else return task;
    } else if (movePastTasks && isCurrentOperationalDay && operationalMinutes(task.plannedTime) < nowOperational) target = current;
    else if (preserveAssignedSections && !initialMigration && sections.some(section=>section.enabled&&section.sectionID===task.sectionID)) return task;
    if (!target || target.sectionID === task.sectionID) return task;
    changed = true;
    return { ...task, sectionID: target.sectionID };
  });
  return { daily: changed ? { ...daily, tasks } : daily, changed };
}

