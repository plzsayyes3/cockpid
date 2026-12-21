import assert from 'node:assert/strict';
import test from 'node:test';
import { createTemplateStoreV2 } from './template-store-v2.js';
import { createMasterIndexV2, encodeMasterV2, encodeRepeatV2 } from './template-document-v2.js';

const masterA = { id: 'ba3c487a-a56d-4544-b4bc-81199061a26d', title: '連絡', sectionID: '1af913a6-ff9e-41f4-a7a6-cbdbab934bb5', estimateMinutes: 5, enabled: true };
const masterB = { id: 'c0880805-4b5a-4211-9324-44c87a2a2c88', title: '準備', sectionID: 'cc60b332-6f32-4562-8681-402a7d3b7af6', estimateMinutes: 10, enabled: true };
const repeat = { id: 'a4a2db20-14c2-42be-82f6-c890e39e06f3', title: '英語', sectionID: 'cc60b332-6f32-4562-8681-402a7d3b7af6', estimateMinutes: 5, enabled: true, schedule: { frequency: 'daily' } };
const masterKey = id => `09_taskchute/v2/templates/masters/${id}.json`;
const repeatKey = id => `09_taskchute/v2/templates/repeats/${id}.json`;
const indexKey = '09_taskchute/v2/templates/master-index.json';

function memoryRepo(initial = {}) {
  let headSHA = 'head-1';
  let files = structuredClone(initial);
  const commits = [];
  return {
    commits,
    async readTemplateFiles() { return { headSHA, files: structuredClone(files) }; },
    async commitV2Changes(change) {
      if (change.expectedHead !== headSHA) throw new Error('stale branch head');
      commits.push(structuredClone(change));
      files = Object.fromEntries(Object.entries({ ...files, ...change.files }).map(([path, text]) => [path, { text, sha: `sha-${path}` }]));
      headSHA = `head-${commits.length + 1}`;
      return { commitSHA: headSHA, verified: true };
    },
  };
}

test('template store reads Master and Repeat JSON from one immutable snapshot', async () => {
  const repo = memoryRepo({
    [masterKey(masterA.id)]: { text: encodeMasterV2(masterA), sha: 'master-sha' },
    [indexKey]: { text: createMasterIndexV2([masterA]), sha: 'index-sha' },
    [repeatKey(repeat.id)]: { text: encodeRepeatV2(repeat), sha: 'repeat-sha' },
  });
  const result = await createTemplateStoreV2(repo).load();
  assert.equal(result.headSHA, 'head-1');
  assert.deepEqual(result.masters, [masterA]);
  assert.deepEqual(result.repeats, [repeat]);
});

test('saving a Master and its reproducible index is one commit', async () => {
  const repo = memoryRepo({ [masterKey(masterA.id)]: { text: encodeMasterV2(masterA), sha: 'master-sha' },
    [indexKey]: { text: createMasterIndexV2([masterA]), sha: 'index-sha' } });
  const updated = { ...masterA, title: '連絡する' };
  const result = await createTemplateStoreV2(repo).saveMaster(updated);
  assert.equal(result.verified, true);
  assert.deepEqual(Object.keys(repo.commits[0].files).sort(), [indexKey, masterKey(masterA.id)].sort());
  assert.equal(JSON.parse(repo.commits[0].files[indexKey]).masters[0].title, '連絡する');
});

test('saving a Repeat writes its stable-ID JSON without touching Markdown', async () => {
  const repo = memoryRepo();
  await createTemplateStoreV2(repo).saveRepeat(repeat);
  assert.deepEqual(Object.keys(repo.commits[0].files), [repeatKey(repeat.id)]);
});

test('saving a new Master and Repeat creates both plus the matching index atomically', async () => {
  const repo = memoryRepo();
  const createdMaster = { ...masterA, link: { url: 'shortcuts://run-shortcut?name=連絡' } };
  const createdRepeat = { ...repeat, masterID: createdMaster.id };
  await createTemplateStoreV2(repo).saveMasterAndRepeat(createdMaster, createdRepeat);
  assert.equal(repo.commits.length, 1);
  assert.deepEqual(Object.keys(repo.commits[0].files).sort(), [indexKey, masterKey(createdMaster.id), repeatKey(createdRepeat.id)].sort());
  assert.equal(JSON.parse(repo.commits[0].files[indexKey]).masters[0].id, createdMaster.id);
});

test('template store refuses an index that does not match its Master records', async () => {
  const mismatched = { ...masterA, title: '違う名前' };
  const repo = memoryRepo({ [masterKey(masterA.id)]: { text: encodeMasterV2(masterA), sha: 'master-sha' },
    [indexKey]: { text: createMasterIndexV2([mismatched]), sha: 'index-sha' } });
  await assert.rejects(createTemplateStoreV2(repo).load(), /does not match/i);
});
