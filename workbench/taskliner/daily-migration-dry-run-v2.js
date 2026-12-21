import { createHash } from 'node:crypto';
import { encodeDailyV2 } from './daily-document-v2.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function deterministicUUID(namespace, value) {
  const bytes = createHash('sha256').update(`${namespace}\0${value}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function requireSource(sourcePath, text) {
  const match = /^09_taskchute\/daily\/(\d{4}-\d{2}-\d{2})\.json$/.exec(String(sourcePath || ''));
  if (!match) throw new TypeError('sourcePath must identify one legacy daily JSON file');
  let source;
  try { source = JSON.parse(text); }
  catch { throw new TypeError('source must be valid JSON'); }
  if (!source || source.schemaVersion !== 1 || source.dateKey !== match[1] || !Array.isArray(source.nodes)) {
    throw new TypeError('legacy daily document date mismatch or unsupported format');
  }
  return { dateKey: match[1], source };
}

function statusFor(task) {
  if (task.status === 'running') return 'running';
  if (task.status === 'completed' || task.isChecked === true) return 'completed';
  if (task.status === 'deferred' || task.deferred === true) return 'deferred';
  return 'todo';
}

/** Pure converter: reads one pinned v1 daily JSON and produces a validated V2 candidate, never writes. */
export function convertLegacyDailyV1ToV2({ sourcePath, text, activeExecutionByTaskID = {}, sectionIDByName = {} } = {}) {
  const { dateKey, source } = requireSource(sourcePath, text);
  if (!activeExecutionByTaskID || typeof activeExecutionByTaskID !== 'object' || Array.isArray(activeExecutionByTaskID)) {
    throw new TypeError('activeExecutionByTaskID must be an explicit mapping');
  }
  const blockers = [];
  if (!sectionIDByName || typeof sectionIDByName !== 'object' || Array.isArray(sectionIDByName)) throw new TypeError('sectionIDByName must be an explicit mapping');
  const sectionNames = [];
  let currentSection = '';
  const rows = [];
  let generatedTaskIDs = 0;
  const seenTaskIDs = new Set();
  for (const [nodeIndex, node] of source.nodes.entries()) {
    if (node?.kind === 'raw') {
      const heading = /^\s*##\s+(.+?)\s*$/.exec(String(node.rawLine || ''));
      if (heading) currentSection = heading[1].trim();
      continue;
    }
    if (node?.kind !== 'task' || !node.task || typeof node.task !== 'object') continue;
    const legacy = node.task;
    const title = String(legacy.title || '').trim();
    if (!title) { blockers.push(`行${nodeIndex + 1}: タスク名がありません。`); continue; }
    const sourceID = String(legacy.taskID || '').trim();
    const stablePosition = Number.isInteger(legacy.sourceLineIndex) && legacy.sourceLineIndex > 0 ? legacy.sourceLineIndex : nodeIndex;
    const taskID = UUID.test(sourceID) ? sourceID.toLowerCase() : deterministicUUID('task', `${sourcePath}\0${stablePosition}\0${title}`);
    if (!UUID.test(sourceID)) generatedTaskIDs++;
    if (seenTaskIDs.has(taskID)) throw new TypeError(`duplicate stable task ID: ${taskID}`);
    seenTaskIDs.add(taskID);
    const section = String(legacy.section || currentSection || '未分類').trim();
    if (!sectionNames.includes(section)) sectionNames.push(section);
    const status = statusFor(legacy);
    const activeExecutionID = status === 'running' ? activeExecutionByTaskID[taskID] : undefined;
    if (status === 'running' && !UUID.test(String(activeExecutionID || ''))) {
      blockers.push(`${title}: 実行中タスクのactiveExecutionIDをログから一意に確認できません。`);
    }
    const estimate = Number(legacy.estimateMinutes || 0);
    if (!Number.isSafeInteger(estimate) || estimate < 0) { blockers.push(`${title}: 見積もり値が不正です。`); continue; }
    const plannedTime = String(legacy.plannedAt || '').trim();
    if (plannedTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(plannedTime)) blockers.push(`${title}: 予定時刻を解釈できません。`);
    let link;
    if (legacy.link) {
      const url = typeof legacy.link === 'string' ? legacy.link : legacy.link.url;
      if (typeof url !== 'string' || !/^[a-z][a-z\d+.-]*:/i.test(url) || /\s/.test(url)) blockers.push(`${title}: リンクを安全に移行できません。`);
      else link = { url, ...(typeof legacy.link === 'object' && legacy.link.label ? { label: String(legacy.link.label) } : {}) };
    }
    const masterID = legacy.masterId ? (UUID.test(legacy.masterId) ? legacy.masterId.toLowerCase() : deterministicUUID('master', legacy.masterId)) : undefined;
    const repeatID = legacy.repeatId ? (UUID.test(legacy.repeatId) ? legacy.repeatId.toLowerCase() : deterministicUUID('repeat', legacy.repeatId)) : undefined;
    const mappedSectionID = sectionIDByName[section];
    if (mappedSectionID !== undefined && !UUID.test(String(mappedSectionID))) blockers.push(`${title}: 時間帯IDの対応が不正です。`);
    rows.push({
      taskID, title, status, sectionID: UUID.test(String(mappedSectionID || '')) ? mappedSectionID.toLowerCase() : deterministicUUID('section', section), orderKey: String(rows.length).padStart(10, '0'),
      estimateMinutes: estimate,
      ...(masterID ? { masterID } : {}), ...(repeatID ? { repeatID } : {}), ...(link ? { link } : {}),
      ...(plannedTime ? { plannedTime } : {}),
      ...(legacy.repeatNotificationEnabled === undefined ? {} : { repeatNotificationEnabled: !!legacy.repeatNotificationEnabled }),
      ...(legacy.repeatNotificationAt ? { repeatNotificationAt: String(legacy.repeatNotificationAt) } : {}),
      ...(status === 'running' && UUID.test(String(activeExecutionID || '')) ? { activeExecutionID, startedAt: legacy.startedAt || undefined } : {}),
      extensions: { legacyV1Task: legacy, legacyRawLine: String(node.rawLine || '') },
    });
  }
  const sections = sectionNames.map((name, displayOrder) => {
    const range = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(name);
    const startHour = range && Number(range[1]) <= 23 ? Number(range[1]) : 0;
    let endHour = range && Number(range[2]) <= 24 ? Number(range[2]) : 24;
    if (endHour <= startHour) endHour = Math.min(24, startHour + 1);
    const mappedID = sectionIDByName[name];
    return { sectionID: UUID.test(String(mappedID || '')) ? mappedID.toLowerCase() : deterministicUUID('section', name), name, displayOrder, startHour, endHour, enabled: true };
  });
  const settings = { schemaVersion: 2, timezone: 'Asia/Tokyo', operationalDayBoundaryMinute: 240, sections };
  if (blockers.length) return { ready: false, document: null, sections, settings, blockers, report: { tasks: rows.length, generatedTaskIDs, sections: sections.length } };
  let document;
  try {
    const encoded = encodeDailyV2({ schemaVersion: 2, operationalDate: dateKey, tasks: rows });
    document = JSON.parse(encoded);
  } catch (error) {
    throw new TypeError(`legacy daily document cannot be converted safely: ${error.message}`);
  }
  return { ready: true, document, sections, settings, blockers: [], report: { tasks: rows.length, generatedTaskIDs, sections: sections.length } };
}
