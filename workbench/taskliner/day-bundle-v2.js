import { encodeDailyV2 } from './daily-document-v2.js';
import { encodeExecutionLogV2 } from './execution-log-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';

/** Commit a task-state change and its execution-log change in the same Git tree update. */
export async function commitDayBundleV2({ repository, expectedHead, daily, executionLog, operationID = '' }) {
  if (!repository || typeof repository.commitV2Changes !== 'function') {
    throw new TypeError('A TaskLiner v2 repository is required');
  }
  if (typeof expectedHead !== 'string' || !expectedHead) {
    throw new TypeError('expectedHead is required');
  }
  if (!daily || !executionLog || daily.operationalDate !== executionLog.operationalDate) {
    throw new TypeError('Daily document and execution log must use the same operational date');
  }
  const paths = dailyV2Paths(daily.operationalDate);
  const files = {
    [paths.daily]: encodeDailyV2(daily),
    [paths.log]: encodeExecutionLogV2(executionLog),
  };
  return repository.commitV2Changes({ expectedHead, files, operationID });
}
