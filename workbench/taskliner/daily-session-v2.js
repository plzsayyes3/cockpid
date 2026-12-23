import { decodeDailyV2, encodeDailyV2 } from './daily-document-v2.js';
import { decodeExecutionLogV2, encodeExecutionLogV2 } from './execution-log-v2.js?v=20261223-journal-no-time-complete';
import { addTaskV2, addTasksV2, removeTaskV2, reorderTasksV2, updateTaskV2 } from './daily-mutations-v2.js?v=20261223-time-sections';
import { createOperationJournalV2 } from './operation-journal-v2.js?v=20261223-force-pull-datefix';
import { createTaskOperationCoordinatorV2 } from './task-operation-coordinator-v2.js?v=20261223-force-pull';
import { dailyV2Paths } from './daily-repository-v2.js';
import { applyTimeSectionsToDailyV2 } from './section-timing-v2.js?v=20261223-time-sections';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * UI-facing JSON V2 day session. It intentionally refuses to create a missing
 * day: initial migration must be reviewed and approved separately.
 */
export function createDailySessionV2({ repository, storage = globalThis.localStorage, now = () => new Date(), createID = () => globalThis.crypto.randomUUID() } = {}) {
  if (!repository || typeof repository.readFiles !== 'function' || typeof repository.commitV2Changes !== 'function') throw new TypeError('A TaskLiner v2 repository is required');
  const journal = createOperationJournalV2({ storage });
  const operations = createTaskOperationCoordinatorV2({ repository, journal, now, createID });
  let snapshot = null;

  async function load(dateKey) {
    const paths = dailyV2Paths(dateKey);
    const remote = await repository.readFiles([paths.daily, paths.log]);
    const dailyFile = remote.files[paths.daily];
    if (!dailyFile?.text) {
      snapshot = null;
      return { status: 'missing', dateKey, headSHA: remote.headSHA, daily: null, executionLog: null };
    }
    const daily = decodeDailyV2(dailyFile.text, dateKey);
    const logFile = remote.files[paths.log];
    const executionLog = logFile?.text
      ? decodeExecutionLogV2(logFile.text, dateKey)
      : { schemaVersion: 2, operationalDate: dateKey, events: [] };
    snapshot = { dateKey, headSHA: remote.headSHA, daily, executionLog };
    return { status: 'ready', ...structuredClone(snapshot), pendingOperations: operations.pending().filter(item => item.dateKey === dateKey).length };
  }

  function requireDay(dateKey) {
    if (!snapshot || snapshot.dateKey !== dateKey) throw new Error('先に対象日をJSON V2から読み込んでください。');
    return snapshot;
  }

  async function commitDaily(next, executionLog) {
    const current = requireDay(next.operationalDate);
    const paths = dailyV2Paths(next.operationalDate);
    const log = executionLog ?? current.executionLog;
    const result = await repository.commitV2Changes({ expectedHead: current.headSHA, files: {
      [paths.daily]: encodeDailyV2(next),
      [paths.log]: encodeExecutionLogV2(log),
    } });
    snapshot = { ...current, daily: next, executionLog: log, headSHA: result.commitSHA || current.headSHA };
    return structuredClone(snapshot);
  }

  return {
    load,
    current() { return snapshot ? structuredClone(snapshot) : null; },
    async prepareDay(dateKey, build) {
      const paths=dailyV2Paths(dateKey);
      const stored=await repository.readFiles([paths.daily,paths.log]);
      const daily=stored.files[paths.daily]?.text?decodeDailyV2(stored.files[paths.daily].text,dateKey):null;
      const executionLog=stored.files[paths.log]?.text?decodeExecutionLogV2(stored.files[paths.log].text,dateKey):{schemaVersion:2,operationalDate:dateKey,events:[]};
      const result=await build(daily);
      if(result.alreadyPrepared)return result;
      await repository.commitV2Changes({expectedHead:stored.headSHA,files:{[paths.daily]:encodeDailyV2(result.daily),[paths.log]:encodeExecutionLogV2(executionLog)}});
      await load(dateKey);
      return result;
    },
    async undo(dateKey, before, after) {
      const current = requireDay(dateKey);
      if (!before || !after || before.dateKey !== dateKey || after.dateKey !== dateKey
          || current.headSHA !== after.headSHA || operations.pending().length) {
        throw new Error('別の変更が加わっているため、元に戻せません。最新内容を確認してください。');
      }
      return commitDaily(before.daily, before.executionLog);
    },
    async add(dateKey, task) {
      const current = requireDay(dateKey);
      if (!UUID.test(String(task?.taskID || ''))) task = { ...task, taskID: createID() };
      return commitDaily(addTaskV2(current.daily, task));
    },
    async addMany(dateKey, tasks) {
      return commitDaily(addTasksV2(requireDay(dateKey).daily, tasks));
    },
    async update(dateKey, taskID, changes) {
      return commitDaily(updateTaskV2(requireDay(dateKey).daily, taskID, changes));
    },
    async remove(dateKey, taskID) {
      return commitDaily(removeTaskV2(requireDay(dateKey).daily, taskID));
    },
    async reorder(dateKey, orderedTaskIDs) {
      return commitDaily(reorderTasksV2(requireDay(dateKey).daily, orderedTaskIDs));
    },
    async applyTimeSections(dateKey, options) {
      const current = requireDay(dateKey);
      if (!options.isCurrentOperationalDay) return structuredClone(current);
      const marker = current.daily.extensions?.timeSectionsAssignedV1 === true;
      const result = applyTimeSectionsToDailyV2(current.daily, { ...options, initialMigration: options.initialMigration ?? !marker });
      if (!result.changed && marker) return structuredClone(current);
      const daily = {
        ...result.daily,
        extensions: { ...(result.daily.extensions || {}), timeSectionsAssignedV1: true },
      };
      const paths = dailyV2Paths(dateKey);
      const saved = await repository.commitV2Changes({ expectedHead: current.headSHA, files: { [paths.daily]: encodeDailyV2(daily) } });
      snapshot = { ...current, daily, headSHA: saved.commitSHA || current.headSHA };
      return structuredClone(snapshot);
    },
    async perform(dateKey, taskID, kind, occurredAt) {
      const result = await operations.perform({ dateKey, taskID, kind, occurredAt });
      if (result.status === 'saved') await load(dateKey);
      return result;
    },
    async replay(dateKey) {
      const result = await operations.replay();
      if (snapshot?.dateKey === dateKey) await load(dateKey);
      return result;
    },
    async forcePull(dateKey) {
      if (typeof repository.forcePull !== 'function') throw new Error('このリポジトリは強制Pullに対応していません。');
      const remote = await repository.forcePull(dateKey);
      const discardedOperations = operations.discardPending(dateKey);
      const result = await load(dateKey);
      return { ...result, discardedOperations, verifiedAt: remote.verifiedAt };
    },
    pending(dateKey) { return operations.pending().filter(item => !dateKey || item.dateKey === dateKey); },
  };
}
