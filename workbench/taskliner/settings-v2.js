const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(message) {
  throw new TypeError(`Invalid TaskLiner v2 settings: ${message}`);
}

function validate(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) invalid('document must be an object');
  if (settings.schemaVersion !== 2) invalid('unsupported schema version');
  if (settings.timezone !== 'Asia/Tokyo') invalid('timezone must be Asia/Tokyo');
  if (!Number.isInteger(settings.operationalDayBoundaryMinute) || settings.operationalDayBoundaryMinute < 0 || settings.operationalDayBoundaryMinute > 1439) invalid('boundary must be an integer from 0 through 1439');
  if (settings.movePastTasksToCurrentSection !== undefined && typeof settings.movePastTasksToCurrentSection !== 'boolean') invalid('movePastTasksToCurrentSection must be boolean');
  if (settings.timeSectionsVersion !== undefined && settings.timeSectionsVersion !== 1) invalid('unsupported time sections version');
  if (!Array.isArray(settings.sections)) invalid('sections must be an array');
  const ids = new Set();
  for (const [index, section] of settings.sections.entries()) {
    const label = `sections[${index}]`;
    if (!section || typeof section !== 'object' || Array.isArray(section)) invalid(`${label} must be an object`);
    if (typeof section.sectionID !== 'string' || !UUID.test(section.sectionID)) invalid(`${label}.sectionID must be a UUID`);
    if (ids.has(section.sectionID)) invalid(`duplicate sectionID ${section.sectionID}`);
    ids.add(section.sectionID);
    if (typeof section.name !== 'string' || section.name.length < 1) invalid(`${label}.name must be nonempty`);
    if (!Number.isInteger(section.displayOrder) || section.displayOrder < 0) invalid(`${label}.displayOrder must be nonnegative`);
    if (!Number.isInteger(section.startHour) || section.startHour < 0 || section.startHour > 23) invalid(`${label}.startHour must be between 0 and 23`);
    if (!Number.isInteger(section.endHour) || section.endHour < 0 || section.endHour > 24) invalid(`${label}.endHour must be between 0 and 24`);
    if (typeof section.enabled !== 'boolean') invalid(`${label}.enabled must be boolean`);
  }
  if (settings.timeSectionsVersion === 1) {
    const ordered = [...settings.sections].sort((a, b) => a.displayOrder - b.displayOrder);
    const expected = [['4-9', 4, 9], ['9-19', 9, 19], ['19-23', 19, 23], ['23-4', 23, 4]];
    if (ordered.length !== expected.length || ordered.some((section, index) => !section.enabled || section.name !== expected[index]?.[0] || section.displayOrder !== index || section.startHour !== expected[index]?.[1] || section.endHour !== expected[index]?.[2])) {
      invalid('versioned time sections must be contiguous and cover all 24 hours');
    }
  }
  return settings;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
  return value;
}

export function decodeSettingsV2(text) {
  let document;
  try {
    document = JSON.parse(text);
  } catch (error) {
    throw new SyntaxError(`Invalid TaskLiner v2 settings JSON: ${error.message}`);
  }
  validate(document);
  if (document.movePastTasksToCurrentSection === undefined) document.movePastTasksToCurrentSection = false;
  return document;
}

export function encodeSettingsV2(settings) {
  const snapshot = JSON.parse(JSON.stringify(settings));
  validate(snapshot);
  return `${JSON.stringify(canonicalize(snapshot), null, 2)}\n`;
}
