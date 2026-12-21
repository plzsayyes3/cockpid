import { decodeDailyV2, encodeDailyV2 } from './daily-document-v2.js';
import { applyTransitionV2, operationalDateV2, planTransitionsV2 } from './day-transition-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

/** Move all unfinished tasks into a target day with one compare-and-swap commit. */
export async function applyTaskDayTransitionsV2({ repository, sourceDates, targetDate, settings, now, operationID }) {
  if (!repository || typeof repository.readFiles !== 'function' || typeof repository.commitV2Changes !== 'function') {
    throw new TypeError('A TaskLiner v2 repository is required');
  }
  if (!Array.isArray(sourceDates) || !sourceDates.length || new Set(sourceDates).size !== sourceDates.length
      || sourceDates.some(date => !validDateKey(date) || date >= targetDate)
      || !validDateKey(targetDate) || !UUID.test(operationID || '')
      || operationalDateV2(now, settings) !== targetDate) {
    throw new TypeError('Invalid TaskLiner v2 transition request');
  }
  const dates = [...sourceDates].sort();
  const paths = [...dates, targetDate].map(date => dailyV2Paths(date).daily);
  const snapshot = await repository.readFiles(paths);
  if (typeof snapshot?.headSHA !== 'string' || !snapshot.headSHA) throw new Error('A stable repository snapshot is required');

  const sourceDays = dates.map(date => {
    const file = snapshot.files[ dailyV2Paths(date).daily ];
    if (!file?.text) throw new Error(`TaskLiner v2 source day is missing: ${date}`);
    return decodeDailyV2(file.text, date);
  });
  const targetPath = dailyV2Paths(targetDate).daily;
  const targetFile = snapshot.files[targetPath];
  let targetDay = targetFile?.text
    ? decodeDailyV2(targetFile.text, targetDate)
    : { schemaVersion: 2, operationalDate: targetDate, tasks: [] };
  const transitions = planTransitionsV2({ dailyDocuments: sourceDays, now, settings });
  if (transitions.some(transition => transition.targetDate !== targetDate)) throw new TypeError('Transition target does not match current operational day');

  const changedSources = new Map();
  let movedCount = 0;
  for (const transition of transitions) {
    const source = changedSources.get(transition.sourceDate)
      || sourceDays.find(day => day.operationalDate === transition.sourceDate);
    const result = applyTransitionV2(transition, source, targetDay);
    if (result.conflict) throw new Error(`TaskLiner v2 transition conflict for task ${transition.taskID}`);
    if (result.applied) {
      changedSources.set(transition.sourceDate, result.sourceDay);
      targetDay = result.targetDay;
      movedCount++;
    }
  }
  if (movedCount === 0) return { alreadyApplied: true, committed: false, commitSHA: snapshot.headSHA, movedCount, targetDay };

  const files = Object.fromEntries([...changedSources.entries()].map(([date, daily]) => [dailyV2Paths(date).daily, encodeDailyV2(daily)]));
  files[targetPath] = encodeDailyV2(targetDay);
  const commit = await repository.commitV2Changes({ expectedHead: snapshot.headSHA, files, operationID });
  return { alreadyApplied: false, committed: true, commitSHA: commit.commitSHA, movedCount, targetDay };
}
