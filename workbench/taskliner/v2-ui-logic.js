export function nextTaskAfterV2(tasks, runningTaskID) {
  if (!Array.isArray(tasks)) return null;
  const currentIndex = tasks.findIndex(task => task.taskID === runningTaskID);
  if (currentIndex < 0) return null;
  return tasks.slice(currentIndex + 1).find(task => ['todo', 'deferred'].includes(task.status)) || null;
}

export function estimatedCompletionAtV2(task) {
  const started = Date.parse(task?.startedAt || '');
  const estimate = Number(task?.estimateMinutes);
  if (!Number.isFinite(started) || !Number.isFinite(estimate) || estimate < 0) return null;
  return new Date(started + estimate * 60_000);
}
