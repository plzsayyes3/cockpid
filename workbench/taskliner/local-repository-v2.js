import { decodeDailyV2, encodeDailyV2 } from './daily-document-v2.js';
import { decodeExecutionLogV2, encodeExecutionLogV2, mergeExecutionLogV2 } from './execution-log-v2.js';
import { mergeDailyV2 } from './daily-merge-v2.js';
import { dailyV2Paths } from './daily-repository-v2.js';

const textOf = (files, path) => files[path]?.text ?? null;
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
function sameText(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return JSON.stringify(canonical(JSON.parse(a))) === JSON.stringify(canonical(JSON.parse(b)));
}
const emptyLog = date => ({ schemaVersion: 2, operationalDate: date, events: [] });
const pending = record => Object.keys(record.files).some(path => !sameText(textOf(record.files, path), textOf(record.base, path)));
const conflict = message => Object.assign(new Error(message), { code: 'TASKLINER_V2_CONFLICT' });

export function createIndexedTaskStore(indexedDB = globalThis.indexedDB) {
  let opening;
  function open() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!indexedDB) return reject(new Error('このブラウザではIndexedDBを利用できません。'));
      const request = indexedDB.open('taskliner-v2-local', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('bundles');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { opening = undefined; throw error; });
    return opening;
  }
  async function transaction(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('bundles', mode), store = tx.objectStore('bundles');
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('端末内保存に失敗しました。'));
      action(store, value => { result = value; });
    });
  }
  return {
    get: key => transaction('readonly', (store, done) => { const req = store.get(key); req.onsuccess = () => done(req.result); }),
    list: prefix => transaction('readonly', (store, done) => {
      const records = [], req = store.openCursor();
      req.onsuccess = () => { const cursor = req.result; if (!cursor) return done(records); if (String(cursor.key).startsWith(prefix)) records.push([cursor.key, cursor.value]); cursor.continue(); };
    }),
    compareAndSet: (key, expected, value) => transaction('readwrite', (store, done) => {
      const req = store.get(key);
      req.onsuccess = () => {
        if ((req.result?.revision ?? null) !== expected) return done(false);
        store.put(value, key);
        done(true);
      };
    }),
  };
}

function groupFor(paths) {
  if (paths.every(path => path.includes('/templates/'))) return 'templates';
  if (paths.length === 1 && paths[0].endsWith('/settings.json')) return 'settings';
  const dates = paths.map(path => /\/(\d{4}-\d{2}-\d{2})\.json$/.exec(path)?.[1]);
  if (!dates[0] || !dates.every(date => date === dates[0])) throw new Error('同じ日付のJSONを指定してください。');
  return dates[0];
}

function mergeDay(date, base, local, remote) {
  const paths = dailyV2Paths(date);
  const b = textOf(base, paths.daily), l = textOf(local, paths.daily), r = textOf(remote, paths.daily);
  if (!l || (b && !r)) throw conflict('日次データが移動または削除されています。端末の記録を保持しています。');
  if (!b && !r) return local;
  const baseDay=b?decodeDailyV2(b,date):{schemaVersion:2,operationalDate:date,tasks:[]};
  const daily = mergeDailyV2({ base: baseDay, local: decodeDailyV2(l,date), remote: decodeDailyV2(r,date) });
  const log = files => textOf(files, paths.log) ? decodeExecutionLogV2(textOf(files, paths.log), date) : emptyLog(date);
  const baseLog = log(base), localLog = log(local), remoteLog = log(remote);
  // An undo may remove previously synced events. Only accept a deletion if
  // the other side has kept the exact event and has not extended its execution.
  const removed = new Set();
  const equalEvent = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  for (const event of baseLog.events) {
    const left = localLog.events.find(item => item.eventID === event.eventID);
    const right = remoteLog.events.find(item => item.eventID === event.eventID);
    if (left && right) continue;
    const other = left || right;
    if (other && !equalEvent(other, event)) throw conflict('取り消し対象の実行ログが別の端末で変更されています。');
    const opposite = left ? localLog : remoteLog;
    if (opposite.events.some(item => item.taskID === event.taskID && !baseLog.events.some(old => old.eventID === item.eventID))) {
      throw conflict('取り消し対象のタスクに別の実行記録が追加されています。');
    }
    removed.add(event.eventID);
  }
  const withoutRemoved = document => ({ ...document, events: document.events.filter(event => !removed.has(event.eventID)) });
  const logs = mergeExecutionLogV2({ base: withoutRemoved(baseLog), local: withoutRemoved(localLog), remote: withoutRemoved(remoteLog) });
  if (daily.conflicts.length || logs.conflicts.length || daily.document.tasks.filter(task => task.status === 'running').length > 1) {
    throw conflict('同じタスクまたは実行ログに競合があります。端末の変更を保持しています。');
  }
  return { [paths.daily]: { text: encodeDailyV2(daily.document) }, [paths.log]: { text: encodeExecutionLogV2(logs.document) } };
}

function mergeFiles(group, record, remote) {
  if (!pending(record)) return remote;
  if (group !== 'templates' && group !== 'settings') return mergeDay(group, record.base, record.files, remote);
  const result = { ...remote };
  for (const path of Object.keys(record.files)) {
    const b = textOf(record.base, path), l = textOf(record.files, path), r = textOf(remote, path);
    if (sameText(l, b)) continue;
    if (!sameText(r, b) && !sameText(r, l)) throw conflict('共有設定またはRepeatが両側で変更されています。端末の変更を保持しています。');
    result[path] = record.files[path];
  }
  return result;
}

/** The session sees a repository; normal reads and commits use IndexedDB only after the first Pull. */
export function createLocalRepositoryV2({ remote, store, namespace, id = () => crypto.randomUUID() }) {
  const prefix = `${namespace}\n`, keyFor = group => prefix + group;
  let syncing;
  async function fetchGroup(group) {
    if (group === 'templates') return remote.readTemplateFiles();
    if (group === 'settings') {
      const file = await remote.readSettings();
      return { headSHA: file.headSHA, files: file.text ? { [file.path]: { text: file.text, sha: file.sha } } : {} };
    }
    const paths = dailyV2Paths(group);
    const result = await remote.readFiles([paths.daily, paths.log]);
    if (result.files[paths.daily]) decodeDailyV2(result.files[paths.daily].text, group);
    if (result.files[paths.log]) decodeExecutionLogV2(result.files[paths.log].text, group);
    return result;
  }
  async function cached(group) {
    const key = keyFor(group), existing = await store.get(key);
    if (existing) return existing;
    const snapshot = await fetchGroup(group);
    const record = { revision: id(), base: snapshot.files, files: snapshot.files, verifiedAt: Date.now() };
    if (await store.compareAndSet(key, null, record)) return record;
    return store.get(key);
  }
  const snapshot = record => ({ headSHA: record.contentRevision ?? record.revision, files: structuredClone(record.files) });
  async function syncGroup(group, { upload }) {
    const key = keyFor(group), record = await store.get(key);
    if (!record) return cached(group);
    for (let attempt = 0; attempt < 3; attempt++) {
      const fresh = await fetchGroup(group);
      const merged = mergeFiles(group, record, fresh.files);
      const files = Object.fromEntries(Object.entries(merged).filter(([path, file]) => !sameText(file.text, textOf(fresh.files, path))).map(([path, file]) => [path, file.text]));
      let base = fresh.files;
      if (upload && Object.keys(files).length) {
        try { await remote.commitV2Changes({ expectedHead: fresh.headSHA, files }); }
        catch (error) { if (error.code === 'TASKLINER_V2_CONFLICT' && attempt < 2) continue; throw error; }
        base = merged;
      }
      let current = record, nextFiles = merged;
      const updated = () => ({
        revision: id(),
        contentRevision: Object.keys(nextFiles).length === Object.keys(current.files).length && Object.keys(nextFiles).every(path => sameText(textOf(nextFiles, path), textOf(current.files, path))) ? current.contentRevision ?? current.revision : id(),
        base, files: nextFiles, verifiedAt: Date.now(),
      });
      while (!await store.compareAndSet(key, current.revision, updated())) {
        current = await store.get(key);
        // Rebase edits made while uploading on the exact version that was sent.
        nextFiles = mergeFiles(group, { base: record.files, files: current.files }, merged);
      }
      return;
    }
  }
  async function forcePull(date) {
    if (syncing) {
      try { await syncing; } catch { /* a failed regular sync must not block an explicit replacement */ }
      return forcePull(date);
    }
    const work = async () => {
      const remoteSnapshot = await fetchGroup(date);
      const dailyPath = dailyV2Paths(date).daily;
      if (!remoteSnapshot.files?.[dailyPath]?.text) throw new Error('GitHubに当日日次JSONがありません。ローカルの内容は破棄せず中止しました。');
      const key = keyFor(date);
      for (let attempt = 0; attempt < 5; attempt++) {
        const current = await store.get(key);
        const revision = id();
        const replacement = {
          revision,
          contentRevision: revision,
          base: structuredClone(remoteSnapshot.files),
          files: structuredClone(remoteSnapshot.files),
          verifiedAt: Date.now(),
        };
        if (await store.compareAndSet(key, current?.revision ?? null, replacement)) {
          return { headSHA: revision, files: structuredClone(remoteSnapshot.files), verifiedAt: replacement.verifiedAt };
        }
      }
      throw conflict('別の画面で端末データが更新されました。強制Pullをもう一度実行してください。');
    };
    syncing = (globalThis.navigator?.locks
      ? navigator.locks.request(`taskliner-sync:${namespace}`, work)
      : work()).finally(() => { syncing = undefined; });
    return syncing;
  }

  async function sync(date, upload = true) {
    if (syncing) { await syncing; return sync(date, upload); }
    const work = async () => {
      const records = await store.list(prefix);
      const groups = new Set([date, ...(upload ? records.filter(([, record]) => pending(record)).map(([key]) => key.slice(prefix.length)) : [])]);
      if (!upload) { groups.add('settings'); if (records.some(([key]) => key === keyFor('templates'))) groups.add('templates'); }
      for (const group of groups) {
        try { await syncGroup(group, { upload }); }
        catch (error) {
          const detail = new Error(`同期対象: ${group} — ${error.message}`, { cause: error });
          detail.code = error.code;
          detail.status = error.status;
          throw detail;
        }
      }
    };
    syncing = (globalThis.navigator?.locks ? navigator.locks.request(`taskliner-sync:${namespace}`, work) : work()).finally(() => { syncing = undefined; });
    return syncing;
  }
  return {
    async readFiles(paths) { return snapshot(await cached(groupFor(paths))); },
    async readSettings() { const path = dailyV2Paths('2000-01-01').settings, record = await cached('settings'); return { path, text: textOf(record.files, path), headSHA: record.contentRevision ?? record.revision }; },
    async readTemplateFiles() { return snapshot(await cached('templates')); },
    async commitV2Changes({ expectedHead, files }) {
      const group = groupFor(Object.keys(files)), key = keyFor(group);
      for (let attempt = 0; attempt < 3; attempt++) {
        const record = await cached(group);
        if ((record.contentRevision ?? record.revision) !== expectedHead) throw conflict('別の画面で更新されました。読み直して再操作してください。');
        const revision = id();
        const updated = { ...record, revision, contentRevision: revision, files: { ...record.files, ...Object.fromEntries(Object.entries(files).map(([path, text]) => [path, { text }])) } };
        if (await store.compareAndSet(key, record.revision, updated)) return { commitSHA: revision, verified: true };
      }
      throw conflict('別の画面で更新されました。読み直して再操作してください。');
    },
    sync,
    forcePull,
    async status(date) {
      const records = await store.list(prefix), record = records.find(([key]) => key === keyFor(date))?.[1];
      return { count: records.filter(([, value]) => pending(value)).length, verifiedAt: record?.verifiedAt || null };
    },
  };
}
