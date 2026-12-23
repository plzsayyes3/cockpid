import { encodeDailyV2 } from './daily-document-v2.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function copyValidated(document) {
  const copy = structuredClone(document);
  encodeDailyV2(copy);
  return copy;
}

function findTask(document, taskID) {
  const index = document.tasks.findIndex(task => task.taskID === taskID);
  if (index < 0) throw new Error(`Task not found: ${taskID}`);
  return index;
}

export function addTaskV2(document, { taskID, title, sectionID, estimateMinutes = 0, plannedTime, link } = {}) {
  if (!UUID.test(String(taskID || '')) || !UUID.test(String(sectionID || ''))) throw new TypeError('Task and section IDs must be UUIDs');
  const next = copyValidated(document);
  if (next.tasks.some(task => task.taskID === taskID)) throw new Error(`Duplicate taskID: ${taskID}`);
  const maxOrder = next.tasks.reduce((max, task) => task.orderKey > max ? task.orderKey : max, '');
  const task = {
    taskID, title: String(title ?? '').trim(), status: 'todo', sectionID,
    orderKey: `${maxOrder}~${taskID}`, estimateMinutes: Math.max(0, Math.round(Number(estimateMinutes) || 0)),
    ...(plannedTime ? { plannedTime } : {}), ...(link ? { link: structuredClone(link) } : {}),
  };
  next.tasks.push(task);
  encodeDailyV2(next);
  return next;
}

export function addTasksV2(document, tasks) {
  if (!Array.isArray(tasks) || tasks.some(task => !UUID.test(String(task?.taskID || '')) || !UUID.test(String(task?.sectionID || '')))) {
    throw new TypeError('Every task and section ID must be a UUID');
  }
  const next = copyValidated(document);
  const ids = new Set(next.tasks.map(task => task.taskID));
  const maxOrder = next.tasks.reduce((max, task) => task.orderKey > max ? task.orderKey : max, '');
  for (const [index, input] of tasks.entries()) {
    if (ids.has(input.taskID)) throw new Error(`Duplicate taskID: ${input.taskID}`);
    ids.add(input.taskID);
    const task = {
      taskID: input.taskID, title: String(input.title ?? '').trim(), status: 'todo', sectionID: input.sectionID,
      orderKey: `${maxOrder}~${String(index).padStart(5, '0')}~${input.taskID}`,
      estimateMinutes: Math.max(0, Math.round(Number(input.estimateMinutes) || 0)),
      ...(input.masterID ? { masterID: input.masterID } : {}), ...(input.repeatID ? { repeatID: input.repeatID } : {}),
      ...(input.plannedTime ? { plannedTime: input.plannedTime } : {}), ...(input.link ? { link: structuredClone(input.link) } : {}),
    };
    next.tasks.push(task);
  }
  encodeDailyV2(next);
  return next;
}

export function updateTaskV2(document, taskID, changes = {}) {
  const editable = new Set(['title', 'estimateMinutes', 'plannedTime', 'link', 'sectionID']);
  if (Object.keys(changes).some(key => !editable.has(key))) throw new TypeError('Only editable task fields may be changed');
  const next = copyValidated(document);
  const task = next.tasks[findTask(next, taskID)];
  if ('title' in changes) task.title = String(changes.title).trim();
  if ('sectionID' in changes) {
    if (!UUID.test(String(changes.sectionID || ''))) throw new TypeError('sectionID must be a UUID');
    task.sectionID = changes.sectionID;
  }
  if ('estimateMinutes' in changes) task.estimateMinutes = Math.max(0, Math.round(Number(changes.estimateMinutes) || 0));
  if ('plannedTime' in changes) {
    if (changes.plannedTime == null || changes.plannedTime === '') delete task.plannedTime;
    else task.plannedTime = changes.plannedTime;
  }
  if ('link' in changes) {
    if (changes.link == null) delete task.link;
    else task.link = structuredClone(changes.link);
  }
  encodeDailyV2(next);
  return next;
}

export function removeTaskV2(document, taskID) {
  const next = copyValidated(document);
  const index = findTask(next, taskID);
  if (next.tasks[index].status === 'running') throw new Error('A running task cannot be removed');
  next.tasks.splice(index, 1);
  encodeDailyV2(next);
  return next;
}

export function reorderTasksV2(document, orderedTaskIDs) {
  const next = copyValidated(document);
  if (!Array.isArray(orderedTaskIDs) || orderedTaskIDs.length !== next.tasks.length
      || new Set(orderedTaskIDs).size !== next.tasks.length
      || orderedTaskIDs.some(id => !next.tasks.some(task => task.taskID === id))) {
    throw new TypeError('orderedTaskIDs must contain every task exactly once');
  }
  const byID = new Map(next.tasks.map(task => [task.taskID, task]));
  next.tasks = orderedTaskIDs.map((id, index) => ({ ...byID.get(id), orderKey: `${String(index).padStart(8, '0')}~${id}` }));
  encodeDailyV2(next);
  return next;
}
