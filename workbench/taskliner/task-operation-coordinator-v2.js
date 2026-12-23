import { executeTaskOperationV2 } from './task-operation-v2.js?v=20261223-interrupt-copy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS = new Set(['started', 'paused', 'resumed', 'completed', 'completed_without_time', 'cancelled']);

/** Durable UI entry point: journal first, then attempt ordered replay through the atomic V2 repository. */
export function createTaskOperationCoordinatorV2({ repository, journal, now = () => new Date(), createID = () => globalThis.crypto.randomUUID() } = {}) {
  if (!repository || typeof repository.readFiles !== 'function') throw new TypeError('A TaskLiner v2 repository is required');
  if (!journal || typeof journal.enqueue !== 'function' || typeof journal.replay !== 'function') throw new TypeError('A persistent operation journal is required');
  if (typeof now !== 'function' || typeof createID !== 'function') throw new TypeError('Clock and ID providers are required');

  async function apply(operation) {
    return executeTaskOperationV2({
      repository, dateKey: operation.dateKey, taskID: operation.taskID, kind: operation.kind,
      occurredAt: operation.occurredAt, operationID: operation.operationID, eventID: operation.eventID,
      executionID: operation.executionID, duplicateTaskID: operation.duplicateTaskID,
    });
  }

  return {
    async perform({ dateKey, taskID, kind, occurredAt, executionID, duplicate = false } = {}) {
      if (!UUID.test(String(taskID || ''))) throw new TypeError('taskID must be a UUID');
      if (!KINDS.has(kind)) throw new TypeError('Unsupported execution operation');
      const time = occurredAt === undefined ? now() : new Date(occurredAt);
      if (!(time instanceof Date) || !Number.isFinite(time.valueOf())) throw new TypeError('occurredAt must be a valid date');
      const operation = {
        dateKey, taskID, kind, occurredAt: time.toISOString(), operationID: createID(), eventID: createID(),
        ...(duplicate && kind === 'completed' ? { duplicateTaskID: createID() } : {}),
        ...(kind === 'started' ? { executionID: executionID || createID() } : {}),
      };
      journal.enqueue(operation);
      try {
        const result = await journal.replay(apply);
        return result.remaining === 0
          ? { status: 'saved', applied: result.applied, operationID: operation.operationID }
          : { status: 'queued', applied: result.applied, remaining: result.remaining, operationID: operation.operationID };
      } catch (error) {
        return { status: 'queued', remaining: journal.list().length, operationID: operation.operationID, error };
      }
    },
    replay() { return journal.replay(apply); },
    pending() { return journal.list(); },
    discardPending(dateKey) { return journal.discard(dateKey); },
  };
}
