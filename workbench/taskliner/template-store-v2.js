import {
  createMasterIndexV2, decodeMasterIndexV2, decodeMasterV2, decodeRepeatV2,
  encodeMasterV2, encodeRepeatV2, masterIndexMatchesV2,
} from './template-document-v2.js';

const PREFIX = '09_taskchute/v2/templates/';
const MASTER_INDEX = `${PREFIX}master-index.json`;
const masterPath = id => `${PREFIX}masters/${id}.json`;
const repeatPath = id => `${PREFIX}repeats/${id}.json`;

function parseSnapshot(snapshot) {
  if (!snapshot || typeof snapshot.headSHA !== 'string' || !snapshot.headSHA || !snapshot.files || typeof snapshot.files !== 'object') {
    throw new TypeError('Invalid TaskLiner v2 template snapshot');
  }
  const masters = [], repeats = [];
  for (const [path, file] of Object.entries(snapshot.files)) {
    if (path.startsWith(`${PREFIX}masters/`) && path.endsWith('.json')) {
      const id = path.slice(`${PREFIX}masters/`.length, -'.json'.length);
      masters.push(decodeMasterV2(file.text, id));
    } else if (path.startsWith(`${PREFIX}repeats/`) && path.endsWith('.json')) {
      const id = path.slice(`${PREFIX}repeats/`.length, -'.json'.length);
      repeats.push(decodeRepeatV2(file.text, id));
    }
  }
  masters.sort((a, b) => a.id.toLowerCase() < b.id.toLowerCase() ? -1 : a.id.toLowerCase() > b.id.toLowerCase() ? 1 : 0);
  repeats.sort((a, b) => a.id.toLowerCase() < b.id.toLowerCase() ? -1 : a.id.toLowerCase() > b.id.toLowerCase() ? 1 : 0);
  if (new Set(masters.map(item => item.id.toLowerCase())).size !== masters.length
      || new Set(repeats.map(item => item.id.toLowerCase())).size !== repeats.length) {
    throw new Error('Duplicate stable template ID');
  }
  if (snapshot.files[MASTER_INDEX]) {
    const index = decodeMasterIndexV2(snapshot.files[MASTER_INDEX].text);
    if (!masterIndexMatchesV2(index, masters)) throw new Error('Master index does not match the versioned Master files');
  } else if (masters.length) throw new Error('Master index is missing while Master JSON files exist');
  return { masters, repeats };
}

export function createTemplateStoreV2(repository) {
  if (!repository || typeof repository.readTemplateFiles !== 'function' || typeof repository.commitV2Changes !== 'function') {
    throw new TypeError('A TaskLiner v2 repository is required');
  }
  async function load() {
    const snapshot = await repository.readTemplateFiles();
    return { ...parseSnapshot(snapshot), headSHA: snapshot.headSHA };
  }
  async function saveMaster(master) {
    const snapshot = await repository.readTemplateFiles();
    const current = parseSnapshot(snapshot);
    const next = current.masters.filter(item => item.id.toLowerCase() !== master.id.toLowerCase());
    next.push(master);
    const files = {
      [masterPath(master.id)]: encodeMasterV2(master),
      [MASTER_INDEX]: createMasterIndexV2(next),
    };
    return repository.commitV2Changes({ expectedHead: snapshot.headSHA, files, operationID: `master-${master.id}` });
  }
  async function saveRepeat(repeat) {
    const snapshot = await repository.readTemplateFiles();
    parseSnapshot(snapshot);
    return repository.commitV2Changes({ expectedHead: snapshot.headSHA,
      files: { [repeatPath(repeat.id)]: encodeRepeatV2(repeat) }, operationID: `repeat-${repeat.id}` });
  }
  async function saveMasterAndRepeat(master, repeat) {
    const snapshot = await repository.readTemplateFiles();
    const current = parseSnapshot(snapshot);
    const masters = current.masters.filter(item => item.id.toLowerCase() !== master.id.toLowerCase());
    masters.push(master);
    return repository.commitV2Changes({ expectedHead: snapshot.headSHA, operationID: `repeat-${repeat.id}`,
      files: { [masterPath(master.id)]: encodeMasterV2(master), [repeatPath(repeat.id)]: encodeRepeatV2(repeat), [MASTER_INDEX]: createMasterIndexV2(masters) } });
  }
  return { load, saveMaster, saveRepeat, saveMasterAndRepeat };
}
