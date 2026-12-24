const API = 'https://api.github.com';
const ROOT = '09_taskchute/v2/';

import { decodeDailyV2 } from './daily-document-v2.js';
import { decodeExecutionLogV2 } from './execution-log-v2.js';
import { decodeSettingsV2 } from './settings-v2.js';
import { decodeMasterIndexV2, decodeMasterV2, decodeRepeatV2 } from './template-document-v2.js';

function conflict(message) {
  const error = new Error(message);
  error.code = 'TASKLINER_V2_CONFLICT';
  return error;
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value) {
  const binary = atob(String(value || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function validDate(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === dateKey;
}

function allowedPath(path) {
  if (typeof path !== 'string' || !path.startsWith(ROOT) || path.includes('\\') || path.includes('//')) return false;
  const parts = path.split('/');
  if (parts.some(part => part === '.' || part === '..' || !part)) return false;
  if (path === `${ROOT}settings.json`) return true;
  const dated = /^09_taskchute\/v2\/(daily|execution-logs)\/(\d{4}-\d{2}-\d{2})\.json$/.exec(path);
  if (dated && validDate(dated[2])) return true;
  const template = /^09_taskchute\/v2\/templates\/(masters|repeats)\/([0-9a-f-]+)\.json$/i.exec(path);
  if (template && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(template[2])) return true;
  if (path === `${ROOT}templates/master-index.json`) return true;
  return false;
}

export function dailyV2Paths(dateKey) {
  if (!validDate(dateKey)) throw new TypeError('Invalid operational date');
  return {
    daily: `${ROOT}daily/${dateKey}.json`,
    log: `${ROOT}execution-logs/${dateKey}.json`,
    settings: `${ROOT}settings.json`,
  };
}

export function createDailyRepositoryV2({ fetch: fetchImpl, token = '', repo = 'plzsayyes3/mynotebook', branch = 'main' }) {
  if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required');
  const baseURL = `${API}/repos/${repo}`;
  function headers() {
    if (!token) throw new Error('GitHub token is required for TaskLiner v2 sync');
    return { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
  }
  async function request(url, options = {}) {
    const response = await fetchImpl(url, { ...options, headers: { ...headers(), ...options.headers }, cache: 'no-store' });
    if (!response.ok) {
      let detail = '';
      try { detail = (await response.json()).message || ''; } catch { /* response may have no JSON body */ }
      const message = detail || `GitHub API ${response.status}`;
      if ([409, 422].includes(response.status)) throw conflict(message);
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }
  async function readRef() {
    const result = await request(`${baseURL}/git/ref/heads/${encodeURIComponent(branch)}`);
    const sha = result?.object?.sha;
    if (!sha) throw new Error('GitHub branch head could not be read');
    return sha;
  }
  async function readFile(path, ref = branch) {
    const url = `${baseURL}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`;
    let data;
    try {
      data = await request(url);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
    if (data.encoding === 'base64' && typeof data.content === 'string') return { text: decodeBase64(data.content), sha: data.sha };
    if (data.sha) {
      const blob = await request(`${baseURL}/git/blobs/${encodeURIComponent(data.sha)}`);
      return { text: decodeBase64(blob.content), sha: data.sha };
    }
    throw new Error(`Could not read file content: ${path}`);
  }

  async function commitV2Changes({ expectedHead, files, operationID = '' }) {
    if (typeof expectedHead !== 'string' || !expectedHead) throw new TypeError('expectedHead is required');
    if (!files || typeof files !== 'object' || Array.isArray(files) || !Object.keys(files).length) throw new TypeError('At least one file is required');
    const entries = Object.entries(files).map(([path, text]) => {
      if (!allowedPath(path)) throw new TypeError(`Path is outside the TaskLiner v2 write allowlist: ${path}`);
      if (typeof text !== 'string') throw new TypeError(`File content must be text: ${path}`);
      try {
        if (path.startsWith(`${ROOT}daily/`)) decodeDailyV2(text, path.match(/daily\/(\d{4}-\d{2}-\d{2})\.json$/)?.[1]);
        else if (path.startsWith(`${ROOT}execution-logs/`)) decodeExecutionLogV2(text, path.match(/execution-logs\/(\d{4}-\d{2}-\d{2})\.json$/)?.[1]);
        else if (path === `${ROOT}settings.json`) decodeSettingsV2(text);
        else if (path === `${ROOT}templates/master-index.json`) decodeMasterIndexV2(text);
        else if (path.startsWith(`${ROOT}templates/masters/`)) decodeMasterV2(text, path.match(/masters\/([0-9a-f-]+)\.json$/i)?.[1]);
        else if (path.startsWith(`${ROOT}templates/repeats/`)) decodeRepeatV2(text, path.match(/repeats\/([0-9a-f-]+)\.json$/i)?.[1]);
      } catch (error) {
        throw new TypeError(`Invalid TaskLiner v2 JSON for ${path}: ${error.message}`);
      }
      return { path, text };
    }).sort((left, right) => left.path.localeCompare(right.path));

    const currentHead = await readRef();
    if (currentHead !== expectedHead) {
      const matches = await Promise.all(entries.map(async entry => (await readFile(entry.path))?.text === entry.text));
      if (matches.every(Boolean)) return { commitSHA: currentHead, verified: true, noOp: true };
      throw conflict('GitHub branch changed since the snapshot was read');
    }

    const parent = await request(`${baseURL}/git/commits/${encodeURIComponent(currentHead)}`);
    const blobs = [];
    for (const entry of entries) {
      const blob = await request(`${baseURL}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: entry.text, encoding: 'utf-8' }) });
      blobs.push({ path: entry.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const tree = await request(`${baseURL}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree: blobs }) });
    const commit = await request(`${baseURL}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message: `TaskLiner v2 update${operationID ? ` (${operationID})` : ''}`, tree: tree.sha, parents: [currentHead] }),
    });
    await request(`${baseURL}/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });

    const verifiedHead = await readRef();
    if (verifiedHead !== commit.sha) throw new Error('GitHub branch update could not be verified');
    const verifiedFiles = await Promise.all(entries.map(async entry => (await readFile(entry.path))?.text === entry.text));
    if (!verifiedFiles.every(Boolean)) throw new Error('GitHub v2 files did not match the committed contents');
    return { commitSHA: commit.sha, verified: true, noOp: false };
  }

  return {
    async readHead() { return readRef(); },
    async readDaily(dateKey) {
      const path = dailyV2Paths(dateKey).daily;
      const headSHA = await readRef();
      const file = await readFile(path, headSHA);
      if (file) decodeDailyV2(file.text, dateKey);
      return file ? { text: file.text, sha: file.sha, headSHA, path } : { text: null, sha: null, headSHA, path };
    },
    async readExecutionLog(dateKey) {
      const path = dailyV2Paths(dateKey).log;
      const headSHA = await readRef();
      const file = await readFile(path, headSHA);
      if (file) decodeExecutionLogV2(file.text, dateKey);
      return file ? { text: file.text, sha: file.sha, headSHA, path } : { text: null, sha: null, headSHA, path };
    },
    async readSettings() {
      const path = `${ROOT}settings.json`;
      const headSHA = await readRef();
      const file = await readFile(path, headSHA);
      if (file) decodeSettingsV2(file.text);
      return file ? { text: file.text, sha: file.sha, headSHA, path: `${ROOT}settings.json` } : { text: null, sha: null, headSHA, path: `${ROOT}settings.json` };
    },
    async readFiles(paths) {
      if (!Array.isArray(paths) || !paths.length || new Set(paths).size !== paths.length || !paths.every(allowedPath)) throw new TypeError('Invalid TaskLiner v2 read paths');
      const headSHA = await readRef();
      const files = {};
      for (const path of [...paths].sort()) {
        const file = await readFile(path, headSHA);
        if (file) files[path] = file;
      }
      return { headSHA, files };
    },
    async readTemplateFiles({cachedFiles={}} = {}) {
      const headSHA = await readRef();
      const commit = await request(`${baseURL}/git/commits/${encodeURIComponent(headSHA)}`);
      if (!commit?.tree?.sha) throw new Error('GitHub template tree could not be read');
      const tree = await request(`${baseURL}/git/trees/${encodeURIComponent(commit.tree.sha)}?recursive=1`);
      if (tree.truncated) throw new Error('TaskLiner v2 template tree is too large to list safely');
      const entries = (tree.tree || []).filter(item => item.type === 'blob' && allowedPath(item.path)
        && item.path.startsWith(`${ROOT}templates/`)).sort((a,b)=>a.path.localeCompare(b.path));
      const files = {};
      for (const {path,sha} of entries) {
        // Use only verified remote-cache blobs with the exact immutable tree SHA.
        // Removed paths are absent here; new or changed paths must be fetched.
        const cached=cachedFiles[path];
        if(sha&&cached?.sha===sha&&typeof cached.text==='string'){files[path]=cached;continue;}
        const file = await readFile(path, headSHA);
        if (file) {
          if(sha&&file.sha!==sha)throw new Error('TaskLiner v2 template blob did not match the pinned tree');
          files[path] = file;
        }
      }
      return { headSHA, files };
    },
    commitV2Changes,
  };
}
