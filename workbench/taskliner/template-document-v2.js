const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(message) { throw new TypeError(`Invalid TaskLiner v2 template: ${message}`); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function uri(value, field) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9+.-]*:/i.test(value) || /%(?![0-9a-f]{2})/i.test(value) || /\s/.test(value)) invalid(`${field} must be an absolute URI`);
  try { new URL(value); } catch { invalid(`${field} must be a valid URI`); }
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (isObject(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
function validateLink(link, field) {
  if (!isObject(link)) invalid(`${field} must be an object`);
  uri(link.url, `${field}.url`);
  if (link.label !== undefined && typeof link.label !== 'string') invalid(`${field}.label must be a string`);
}
function parse(text, expectedID, kind) {
  let document;
  try { document = JSON.parse(text); } catch (error) { throw new SyntaxError(`Invalid TaskLiner v2 ${kind} JSON: ${error.message}`); }
  return validate(document, expectedID, kind);
}
function validate(document, expectedID, kind) {
  if (!isObject(document)) invalid(`${kind} must be an object`);
  const idKey = kind === 'Master' ? 'id' : 'id';
  if (typeof document[idKey] !== 'string' || !UUID.test(document[idKey])) invalid(`${kind}.id must be a UUID`);
  if (expectedID !== undefined && document.id.toLowerCase() !== expectedID.toLowerCase()) invalid(`${kind} ID does not match its file path`);
  if (typeof document.title !== 'string' || !document.title.trim()) invalid(`${kind}.title must be nonempty`);
  if (typeof document.sectionID !== 'string' || !UUID.test(document.sectionID)) invalid(`${kind}.sectionID must be a UUID`);
  if (!Number.isInteger(document.estimateMinutes) || document.estimateMinutes < 0) invalid(`${kind}.estimateMinutes must be a nonnegative integer`);
  if (typeof document.enabled !== 'boolean') invalid(`${kind}.enabled must be boolean`);
  if (document.link !== undefined) validateLink(document.link, `${kind}.link`);
  if (kind === 'Repeat') {
    const schedule = document.schedule;
    if (!isObject(schedule) || !['daily', 'weekdays', 'weekly', 'biweekly', 'nthWeekday', 'monthEnd', 'monthly'].includes(schedule.frequency)) invalid('Repeat.schedule.frequency is invalid');
    if (schedule.weekdays !== undefined) {
      if (!Array.isArray(schedule.weekdays) || schedule.weekdays.some(day => !Number.isInteger(day) || day < 1 || day > 7)
        || new Set(schedule.weekdays).size !== schedule.weekdays.length) invalid('Repeat.schedule.weekdays must contain unique weekdays from 1 through 7');
    }
    if (schedule.dayOfMonth !== undefined && (!Number.isInteger(schedule.dayOfMonth) || schedule.dayOfMonth < 1 || schedule.dayOfMonth > 31)) invalid('Repeat.schedule.dayOfMonth must be from 1 through 31');
    if (schedule.frequency === 'biweekly') {
      const anchor = typeof schedule.anchorDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(schedule.anchorDate) ? new Date(`${schedule.anchorDate}T00:00:00Z`) : null;
      if (!anchor || !Number.isFinite(anchor.valueOf()) || anchor.toISOString().slice(0, 10) !== schedule.anchorDate) invalid('Repeat.schedule.anchorDate must be a valid date');
    }
    if (schedule.frequency === 'nthWeekday' && (!Number.isInteger(schedule.weekday) || schedule.weekday < 1 || schedule.weekday > 7 || !Number.isInteger(schedule.nth) || schedule.nth < 1 || schedule.nth > 5)) invalid('Repeat.schedule weekday and nth are invalid');
  }
  return document;
}

function encode(document, kind) {
  const snapshot = JSON.parse(JSON.stringify(document));
  validate(snapshot, undefined, kind);
  return `${JSON.stringify(canonical(snapshot), null, 2)}\n`;
}

export function decodeMasterV2(text, expectedID) { return parse(text, expectedID, 'Master'); }
export function encodeMasterV2(document) { return encode(document, 'Master'); }
export function decodeRepeatV2(text, expectedID) { return parse(text, expectedID, 'Repeat'); }
export function encodeRepeatV2(document) { return encode(document, 'Repeat'); }

export function createMasterIndexV2(masters) {
  if (!Array.isArray(masters)) invalid('masters must be an array');
  const index = masters.map(master => {
    validate(master, undefined, 'Master');
    return { id: master.id, title: master.title, sectionID: master.sectionID, estimateMinutes: master.estimateMinutes, enabled: master.enabled };
  }).sort((left, right) => left.id.toLowerCase() < right.id.toLowerCase() ? -1 : left.id.toLowerCase() > right.id.toLowerCase() ? 1 : 0);
  const ids = new Set();
  for (const master of index) {
    const normalizedID = master.id.toLowerCase();
    if (ids.has(normalizedID)) invalid(`duplicate Master ID ${master.id}`);
    ids.add(normalizedID);
  }
  return `${JSON.stringify(canonical({ schemaVersion: 2, masters: index }), null, 2)}\n`;
}

export function masterIndexMatchesV2(index, masters) {
  const expected = JSON.parse(createMasterIndexV2(masters));
  if (!index || !Array.isArray(index.masters)) return false;
  const actualItems = [...index.masters].sort((left, right) => (String(left.id).toLowerCase() < String(right.id).toLowerCase() ? -1 : String(left.id).toLowerCase() > String(right.id).toLowerCase() ? 1 : 0));
  return JSON.stringify(canonical({ ...index, masters: actualItems }))
    === JSON.stringify(canonical(expected));
}

export function decodeMasterIndexV2(text) {
  let index;
  try { index = JSON.parse(text); } catch (error) { throw new SyntaxError(`Invalid TaskLiner v2 Master index JSON: ${error.message}`); }
  if (!isObject(index) || index.schemaVersion !== 2 || !Array.isArray(index.masters)) invalid('Master index must be a v2 object with masters');
  const ids = new Set();
  for (const [indexNumber, master] of index.masters.entries()) {
    if (!isObject(master) || typeof master.id !== 'string' || !UUID.test(master.id) || ids.has(master.id)) invalid(`Master index item ${indexNumber} has an invalid or duplicate id`);
    ids.add(master.id);
    if (typeof master.title !== 'string' || !master.title.trim() || typeof master.sectionID !== 'string' || !UUID.test(master.sectionID)
      || !Number.isInteger(master.estimateMinutes) || master.estimateMinutes < 0 || typeof master.enabled !== 'boolean') invalid(`Master index item ${indexNumber} is invalid`);
  }
  return index;
}

export function buildTemplateV2Changes({ masters = [], repeats = [] }) {
  const files = {};
  const masterIDs = new Set();
  for (const master of masters) {
    const content = encodeMasterV2(master);
    const normalizedID = master.id.toLowerCase();
    if (masterIDs.has(normalizedID)) invalid(`duplicate Master ID ${master.id}`);
    masterIDs.add(normalizedID);
    files[`09_taskchute/v2/templates/masters/${master.id}.json`] = content;
  }
  const repeatIDs = new Set();
  for (const repeat of repeats) {
    const content = encodeRepeatV2(repeat);
    const normalizedID = repeat.id.toLowerCase();
    if (repeatIDs.has(normalizedID)) invalid(`duplicate Repeat ID ${repeat.id}`);
    repeatIDs.add(normalizedID);
    files[`09_taskchute/v2/templates/repeats/${repeat.id}.json`] = content;
  }
  if (masters.length) files['09_taskchute/v2/templates/master-index.json'] = createMasterIndexV2(masters);
  return files;
}
