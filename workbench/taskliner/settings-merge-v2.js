import { encodeSettingsV2 } from './settings-v2.js';

const has = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (plain(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));

function mergeRecord(base, local, remote, conflicts, path, sectionID = null) {
  const result = {};
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(remote || {})]);
  for (const key of keys) {
    const b = has(base, key), l = has(local, key), r = has(remote, key);
    const localChanged = l !== b || (l && !equal(local[key], base[key]));
    const remoteChanged = r !== b || (r && !equal(remote[key], base[key]));
    if (localChanged && remoteChanged && (l !== r || (l && !equal(local[key], remote[key])))) {
      if (b && l && r && plain(base[key]) && plain(local[key]) && plain(remote[key])) {
        result[key] = mergeRecord(base[key], local[key], remote[key], conflicts, `${path}.${key}`, sectionID);
        continue;
      }
      conflicts.push({ type: 'field', sectionID, field: path ? `${path}.${key}` : key, base: base[key], local: local[key], remote: remote[key] });
      if (r) result[key] = structuredClone(remote[key]);
    } else if (localChanged) {
      if (l) result[key] = structuredClone(local[key]);
    } else if (r) result[key] = structuredClone(remote[key]);
  }
  return result;
}

export function mergeSettingsV2({ base, local, remote }) {
  encodeSettingsV2(base); encodeSettingsV2(local); encodeSettingsV2(remote);
  const conflicts = [];
  const baseByID = new Map(base.sections.map(section => [section.sectionID, section]));
  const localByID = new Map(local.sections.map(section => [section.sectionID, section]));
  const remoteByID = new Map(remote.sections.map(section => [section.sectionID, section]));
  const mergedSections = new Map();
  const allIDs = new Set([...baseByID.keys(), ...localByID.keys(), ...remoteByID.keys()]);
  for (const sectionID of allIDs) {
    const original = baseByID.get(sectionID), left = localByID.get(sectionID), right = remoteByID.get(sectionID);
    if (!original) {
      if (left && right && !equal(left, right)) {
        conflicts.push({ type: 'identity', sectionID, base: null, local: left, remote: right });
        mergedSections.set(sectionID, structuredClone(right));
      } else if (left || right) mergedSections.set(sectionID, structuredClone(left || right));
      continue;
    }
    if (!left && !right) continue;
    if (!left || !right) {
      const surviving = left || right;
      if (equal(surviving, original)) continue;
      conflicts.push({ type: 'delete-edit', sectionID, local: left || null, remote: right || null });
      mergedSections.set(sectionID, structuredClone(surviving));
      continue;
    }
    mergedSections.set(sectionID, mergeRecord(original, left, right, conflicts, '', sectionID));
  }

  const docBase = Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'sections'));
  const docLocal = Object.fromEntries(Object.entries(local).filter(([key]) => key !== 'sections'));
  const docRemote = Object.fromEntries(Object.entries(remote).filter(([key]) => key !== 'sections'));
  const documentFields = mergeRecord(docBase, docLocal, docRemote, conflicts, '');
  const sections = [...mergedSections.values()].sort((left, right) => left.displayOrder - right.displayOrder || left.sectionID.localeCompare(right.sectionID));
  const document = { ...documentFields, sections };
  encodeSettingsV2(document);
  return { document, conflicts };
}
