import { encodeDailyV2 } from './daily-document-v2.js';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function valid(document, label) {
  try {
    encodeDailyV2(document);
  } catch (error) {
    throw new TypeError(`${label} daily document is invalid: ${error.message}`);
  }
}

function hasReordered(base, side) {
  const sideIDs = new Set(side.tasks.map(task => task.taskID));
  const expected = base.tasks.map(task => task.taskID).filter(id => sideIDs.has(id));
  const actual = side.tasks.map(task => task.taskID).filter(id => base.tasks.some(task => task.taskID === id));
  return !equal(actual, expected);
}

export function mergeDailyV2({ base, local, remote }) {
  valid(base, 'base');
  valid(local, 'local');
  valid(remote, 'remote');
  if (base.operationalDate !== local.operationalDate || base.operationalDate !== remote.operationalDate) {
    throw new TypeError('Cannot merge daily documents with different operational dates');
  }

  const baseByID = new Map(base.tasks.map(task => [task.taskID, task]));
  const localByID = new Map(local.tasks.map(task => [task.taskID, task]));
  const remoteByID = new Map(remote.tasks.map(task => [task.taskID, task]));
  const ids = new Set([...baseByID.keys(), ...localByID.keys(), ...remoteByID.keys()]);
  const merged = new Map();
  const conflicts = [];

  function mergeObject(original, left, right, taskID, path = '') {
    const result = {};
    const fields = new Set([...Object.keys(original || {}), ...Object.keys(left || {}), ...Object.keys(right || {})]);
    for (const field of fields) {
      const fieldPath = path ? `${path}.${field}` : field;
      const baseHas = has(original || {}, field), localHas = has(left || {}, field), remoteHas = has(right || {}, field);
      const baseValue = original?.[field], localValue = left?.[field], remoteValue = right?.[field];
      const localChanged = localHas !== baseHas || (localHas && !equal(localValue, baseValue));
      const remoteChanged = remoteHas !== baseHas || (remoteHas && !equal(remoteValue, baseValue));
      if (localChanged && remoteChanged && (localHas !== remoteHas || (localHas && !equal(localValue, remoteValue)))) {
        if (baseHas && localHas && remoteHas && isPlainObject(baseValue) && isPlainObject(localValue) && isPlainObject(remoteValue)) {
          result[field] = mergeObject(baseValue, localValue, remoteValue, taskID, fieldPath);
          continue;
        }
        conflicts.push({ type: fieldPath.endsWith('orderKey') ? 'order-key' : 'field', taskID, field: fieldPath, base: baseValue, local: localValue, remote: remoteValue });
        if (remoteHas) result[field] = structuredClone(remoteValue);
      } else if (localChanged) {
        if (localHas) result[field] = structuredClone(localValue);
      } else if (remoteHas) result[field] = structuredClone(remoteValue);
    }
    return result;
  }

  for (const taskID of ids) {
    const original = baseByID.get(taskID);
    const left = localByID.get(taskID);
    const right = remoteByID.get(taskID);
    if (!original) {
      if (left && right && !equal(left, right)) {
        conflicts.push({ type: 'identity', taskID, base: null, local: left, remote: right });
        merged.set(taskID, structuredClone(right));
      } else if (left || right) merged.set(taskID, structuredClone(left || right));
      continue;
    }
    if (!left && !right) continue;
    if (!left) {
      if (equal(right, original)) continue;
      conflicts.push({ type: 'delete-edit', taskID, deletedBy: 'local', local: null, remote: structuredClone(right) });
      merged.set(taskID, structuredClone(right));
      continue;
    }
    if (!right) {
      if (equal(left, original)) continue;
      conflicts.push({ type: 'delete-edit', taskID, deletedBy: 'remote', local: structuredClone(left), remote: null });
      merged.set(taskID, structuredClone(left));
      continue;
    }

    merged.set(taskID, mergeObject(original, left, right, taskID));
  }

  const localReordered = hasReordered(base, local);
  const remoteReordered = hasReordered(base, remote);
  let preferredOrder;
  if (localReordered && remoteReordered) {
    const commonLocal = local.tasks.map(task => task.taskID).filter(id => remoteByID.has(id));
    const commonRemote = remote.tasks.map(task => task.taskID).filter(id => localByID.has(id));
    if (!equal(commonLocal, commonRemote)) {
      conflicts.push({ type: 'order', base: base.tasks.map(task => task.taskID), local: local.tasks.map(task => task.taskID), remote: remote.tasks.map(task => task.taskID) });
      preferredOrder = remote.tasks.map(task => task.taskID);
    } else preferredOrder = local.tasks.map(task => task.taskID);
  } else if (localReordered) preferredOrder = local.tasks.map(task => task.taskID);
  else preferredOrder = remote.tasks.map(task => task.taskID);

  const orderedIDs = [...new Set(preferredOrder.filter(id => merged.has(id)))];
  function insertMissing(sourceTasks) {
    for (let index = 0; index < sourceTasks.length; index += 1) {
      const id = sourceTasks[index].taskID;
      if (!merged.has(id) || orderedIDs.includes(id)) continue;
      let insertAt = -1;
      for (let previous = index - 1; previous >= 0; previous -= 1) {
        const previousIndex = orderedIDs.indexOf(sourceTasks[previous].taskID);
        if (previousIndex >= 0) { insertAt = previousIndex + 1; break; }
      }
      if (insertAt < 0) {
        for (let next = index + 1; next < sourceTasks.length; next += 1) {
          const nextIndex = orderedIDs.indexOf(sourceTasks[next].taskID);
          if (nextIndex >= 0) { insertAt = nextIndex; break; }
        }
      }
      if (insertAt < 0) orderedIDs.push(id);
      else orderedIDs.splice(insertAt, 0, id);
    }
  }
  insertMissing(local.tasks);
  insertMissing(remote.tasks);
  insertMissing(base.tasks);
  const tasks = orderedIDs.map(id => merged.get(id));

  const seenOrderKeys = new Map();
  for (const task of tasks) {
    if (!seenOrderKeys.has(task.orderKey)) {
      seenOrderKeys.set(task.orderKey, task.taskID);
      continue;
    }
    const priorID = seenOrderKeys.get(task.orderKey);
    conflicts.push({ type: 'order-key', taskIDs: [priorID, task.taskID], orderKey: task.orderKey });
    const remoteTask = remoteByID.get(task.taskID);
    const fallback = remoteTask?.orderKey;
    task.orderKey = fallback && !seenOrderKeys.has(fallback) ? fallback : `~merge-${task.taskID}`;
    seenOrderKeys.set(task.orderKey, task.taskID);
  }

  const documentFields = mergeObject(
    Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'tasks')),
    Object.fromEntries(Object.entries(local).filter(([key]) => key !== 'tasks')),
    Object.fromEntries(Object.entries(remote).filter(([key]) => key !== 'tasks')),
    null,
  );
  const document = { ...documentFields, tasks };
  valid(document, 'merged');
  return { document, conflicts };
}
