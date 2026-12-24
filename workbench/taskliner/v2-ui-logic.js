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

// The operating day begins at 04:00 in Tokyo; early morning belongs at its end.
export function operationalTimeOrderV2(tasks) {
  const key=task=>{let time=task?.plannedTime;const started=Date.parse(task?.startedAt||'');
    if(Number.isFinite(started))time=formatTokyoDateTimeLocalV2(started).slice(-5);
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time||''))return Infinity;
    const [h,m]=time.split(':').map(Number);return (h*60+m-240+1440)%1440;};
  return [...tasks].sort((a,b)=>{const x=key(a),y=key(b);return x===y?String(a.orderKey||'').localeCompare(String(b.orderKey||'')):x-y});
}
export function reorderVisibleTaskIDsV2(allTasks,visibleGroup,taskID,direction){
  if(![-1,1].includes(direction))return null;
  const eligible=visibleGroup.filter(task=>task.status!=='running'),index=eligible.findIndex(task=>task.taskID===taskID),neighbor=eligible[index+direction];
  if(index<0||!neighbor)return null;
  const order=allTasks.map(task=>task.taskID),a=order.indexOf(taskID),b=order.indexOf(neighbor.taskID);
  if(a<0||b<0)return null;[order[a],order[b]]=[order[b],order[a]];return order;
}
export function previousExecutionEndV2(log,now=new Date()){
  const limit=new Date(now).valueOf();
  return (log?.events||[]).filter(event=>event.assignmentStatus==='confirmed'&&['completed','paused'].includes(event.kind)&&Number.isFinite(Date.parse(event.occurredAt))&&Date.parse(event.occurredAt)<=limit).sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)).at(-1)?.occurredAt||'';
}
export function validateSpecifiedStartTimeV2(value,dateKey,log,now=new Date()){
  const error={ok:false,message:'前の終了時刻以降、現在時刻以前の表示運用日内の日時を指定してください。'};
  if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value||''))return error;
  const at=new Date(value+':00+09:00');if(!Number.isFinite(+at)||formatTokyoDateTimeLocalV2(at)!==value||+at>+new Date(now))return error;
  const day=new Date(value.slice(0,10)+'T00:00:00Z');if(Number(value.slice(11,13))<4)day.setUTCDate(day.getUTCDate()-1);
  if(day.toISOString().slice(0,10)!==dateKey)return error;
  const previous=Date.parse(previousExecutionEndV2(log,now));if(Number.isFinite(previous)&&+at<previous)return error;
  return {ok:true,at};
}
