export function nextTaskAfterV2(tasks, runningTaskID) {
  if (!Array.isArray(tasks)) return null;
  const currentIndex = tasks.findIndex(task => task.taskID === runningTaskID);
  if (currentIndex < 0) return null;
  return tasks.slice(currentIndex + 1).find(task => ['todo', 'deferred'].includes(task.status)) || null;
}

export function visibleTasksForSectionsV2(tasks, hiddenSectionIDs = []) {
  const hidden = new Set(hiddenSectionIDs);
  return (Array.isArray(tasks) ? tasks : []).filter(task => task.status === 'running' || !hidden.has(task.sectionID));
}

export function sectionGroupsV2(tasks, sections = []) {
  const ordered = [...sections].filter(section => section.enabled).sort((a, b) => a.displayOrder - b.displayOrder);
  const groups = ordered.map(section => ({ section, tasks: tasks.filter(task => task.sectionID === section.sectionID) })).filter(group => group.tasks.length);
  const known = new Set(ordered.map(section => section.sectionID));
  const unassigned = tasks.filter(task => !known.has(task.sectionID));
  if (unassigned.length) groups.push({ section: { sectionID: '__unassigned__', name: '時間帯未設定' }, tasks: unassigned });
  return groups;
}

export function executionStartAtV2(task, executionLog) {
  const recorded = Date.parse(task?.startedAt || '');
  if (Number.isFinite(recorded)) return recorded;
  if (!task?.taskID || !task?.activeExecutionID) return null;
  const starts = (executionLog?.events || []).filter(event =>
    event.assignmentStatus === 'confirmed' && event.kind === 'started'
    && event.taskID === task.taskID && event.executionID === task.activeExecutionID);
  if (starts.length !== 1) return null;
  const at = Date.parse(starts[0].occurredAt || '');
  return Number.isFinite(at) ? at : null;
}

export function estimatedCompletionAtV2(task, executionLog) {
  const started = executionStartAtV2(task, executionLog);
  const estimate = Number(task?.estimateMinutes);
  if (started === null || !Number.isFinite(estimate) || estimate < 0) return null;
  return new Date(started + estimate * 60_000);
}

export function formatTokyoDateTimeLocalV2(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.valueOf())) throw new TypeError('A valid date is required');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function validateSpecifiedEndTimeV2(value, task, now = new Date(), executionLog) {
  const text = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(text)) {
    return { ok: false, message: '終了日時を入力してください。' };
  }
  const at = new Date(`${text}:00+09:00`);
  if (!Number.isFinite(at.valueOf()) || formatTokyoDateTimeLocalV2(at) !== text) {
    return { ok: false, message: '終了日時を確認してください。' };
  }
  const started = executionStartAtV2(task, executionLog);
  if (started === null) return { ok: false, message: '開始記録を確認できません。先にPullして再読み込みしてください。' };
  if (at.valueOf() <= started) return { ok: false, message: '終了日時は開始日時より後にしてください。' };
  const current = now instanceof Date ? now.valueOf() : new Date(now).valueOf();
  if (!Number.isFinite(current) || at.valueOf() > current) return { ok: false, message: '終了日時は現在時刻以前にしてください。' };
  return { ok: true, at };
}
