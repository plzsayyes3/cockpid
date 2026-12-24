import assert from 'node:assert/strict';
import test from 'node:test';
import { createDailyRepositoryV2, dailyV2Paths } from './daily-repository-v2.js';

const validDate = '2026-12-18';
const dailyText = '{"schemaVersion":2,"operationalDate":"2026-12-18","tasks":[]}';
const settingsText = '{"schemaVersion":2,"timezone":"Asia/Tokyo","operationalDayBoundaryMinute":240,"sections":[]}';
const files = {
  [dailyV2Paths(validDate).daily]: dailyText,
  [dailyV2Paths(validDate).log]: '{"schemaVersion":2,"operationalDate":"2026-12-18","events":[]}',
  [dailyV2Paths(validDate).settings]: settingsText,
};

test('daily v2 paths are scoped to the shared v2 directory', () => {
  assert.deepEqual(dailyV2Paths(validDate), {
    daily: '09_taskchute/v2/daily/2026-12-18.json',
    log: '09_taskchute/v2/execution-logs/2026-12-18.json',
    settings: '09_taskchute/v2/settings.json',
  });
  assert.throws(() => dailyV2Paths('../secret'), /date/i);
  assert.throws(() => dailyV2Paths('2026-02-30'), /date/i);
});

test('repository rejects writes outside the v2 allowlist before network access', async () => {
  let calls = 0;
  const repository = createDailyRepositoryV2({ fetch: async () => { calls += 1; } });
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'head', files: { '09_taskchute/2026-12-18.md': 'unsafe' } }), /allowlist/i);
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'head', files: { '09_taskchute/v2/daily/2026-02-30.json': '{}' } }), /allowlist/i);
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'head', files: { '09_taskchute/v2/templates/masters/not-a-uuid.json': '{}' } }), /allowlist/i);
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'head', files: { [dailyV2Paths(validDate).daily]: '{"schemaVersion":2}' } }), /Invalid TaskLiner v2 JSON/i);
  assert.equal(calls, 0);
});

test('repository stops on stale branch head without writing', async () => {
  let writes = 0;
  const repository = createDailyRepositoryV2({ token: 'test-token', fetch: async (url, options = {}) => {
    if (options.method) writes += 1;
    if (String(url).includes('/git/ref/heads/main')) return Response.json({ object: { sha: 'current-head' } });
    if (String(url).includes('/contents/')) return Response.json({ message: 'Not Found' }, { status: 404 });
    throw new Error(`unexpected request: ${url}`);
  } });
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'old-head', files }), error => error.code === 'TASKLINER_V2_CONFLICT');
  assert.equal(writes, 0);
});

test('readDaily binds file contents to the same immutable branch-head snapshot', async () => {
  let refReads = 0;
  let observedRef = '';
  const repository = createDailyRepositoryV2({ token: 'test-token', fetch: async input => {
    const url = String(input);
    if (url.includes('/git/ref/heads/main')) {
      refReads += 1;
      return Response.json({ object: { sha: 'head-snapshot-1' } });
    }
    if (url.includes('/contents/')) {
      observedRef = new URL(url).searchParams.get('ref');
      return Response.json({ content: btoa(dailyText), encoding: 'base64', sha: 'daily-blob' });
    }
    throw new Error(`unexpected request: ${url}`);
  } });
  const snapshot = await repository.readDaily(validDate);
  assert.equal(refReads, 1);
  assert.equal(observedRef, 'head-snapshot-1');
  assert.equal(snapshot.headSHA, observedRef);
  assert.equal(snapshot.text, dailyText);
});

test('repository validates the requested day and execution-log document on read', async () => {
  let contents = dailyText;
  const repository = createDailyRepositoryV2({ token: 'test-token', fetch: async input => {
    const url = String(input);
    if (url.includes('/git/ref/heads/main')) return Response.json({ object: { sha: 'immutable-head' } });
    if (url.includes('/contents/')) return Response.json({ content: btoa(contents), encoding: 'base64', sha: 'file-sha' });
    throw new Error(`unexpected request: ${url}`);
  } });
  contents = '{"schemaVersion":2,"operationalDate":"2026-12-17","tasks":[]}';
  await assert.rejects(repository.readDaily(validDate), /date mismatch/i);
  contents = '{"schemaVersion":2,"operationalDate":"2026-12-18","events":[]}';
  const log = await repository.readExecutionLog(validDate);
  assert.equal(log.headSHA, 'immutable-head');
  assert.equal(log.path, dailyV2Paths(validDate).log);
  contents = '{"schemaVersion":2,"operationalDate":"2026-12-18","events":[{"eventID":"bad"}]}';
  await assert.rejects(repository.readExecutionLog(validDate), /eventID must be a UUID/i);
});

test('template tree reads are pinned to one head and filtered to v2 allowlisted paths', async () => {
  const masterID = 'ba3c487a-a56d-4544-b4bc-81199061a26d';
  const expectedPath = `09_taskchute/v2/templates/masters/${masterID}.json`;
  const fetch = async input => {
    const url = String(input);
    if (url.includes('/git/ref/heads/main')) return Response.json({ object: { sha: 'fixed-head' } });
    if (url.includes('/git/commits/fixed-head')) return Response.json({ tree: { sha: 'fixed-tree' } });
    if (url.includes('/git/trees/fixed-tree')) return Response.json({ tree: [
      { path: expectedPath, type: 'blob' },
      { path: '09_taskchute/templates/master.md', type: 'blob' },
    ] });
    if (url.includes('/contents/')) return Response.json({ content: btoa('{"id":"fixture"}'), encoding: 'base64', sha: 'master-blob' });
    throw new Error(`unexpected request: ${url}`);
  };
  const result = await createDailyRepositoryV2({ fetch, token: 'test-token' }).readTemplateFiles();
  assert.equal(result.headSHA, 'fixed-head');
  assert.deepEqual(Object.keys(result.files), [expectedPath]);
});

test('repository rejects invalid Master JSON before making network requests', async () => {
  let calls = 0;
  const repository = createDailyRepositoryV2({ fetch: async () => { calls += 1; } });
  const path = '09_taskchute/v2/templates/masters/ba3c487a-a56d-4544-b4bc-81199061a26d.json';
  await assert.rejects(repository.commitV2Changes({ expectedHead: 'head', files: { [path]: '{"id":"bad"}' } }), /Invalid TaskLiner v2 JSON/i);
  assert.equal(calls, 0);
});

test('repository writes daily JSON, event log, and settings in one verified Git Data commit', async () => {
  const observed = { blobs: [], tree: null, commit: null, ref: null };
  let currentHead = 'head-1';
  let blobIndex = 0;
  const fetch = async (input, options = {}) => {
    const url = String(input);
    const method = options.method || 'GET';
    if (url.includes('/git/ref/heads/main') && method === 'GET') return Response.json({ object: { sha: currentHead } });
    if (url.includes('/git/commits/head-1') && method === 'GET') return Response.json({ tree: { sha: 'tree-1' } });
    if (url.endsWith('/git/blobs') && method === 'POST') {
      const body = JSON.parse(options.body);
      observed.blobs.push(body);
      return Response.json({ sha: `blob-${++blobIndex}` });
    }
    if (url.endsWith('/git/trees') && method === 'POST') {
      observed.tree = JSON.parse(options.body);
      return Response.json({ sha: 'tree-2' });
    }
    if (url.endsWith('/git/commits') && method === 'POST') {
      observed.commit = JSON.parse(options.body);
      return Response.json({ sha: 'commit-2' });
    }
    if (url.includes('/git/refs/heads/main') && method === 'PATCH') {
      observed.ref = JSON.parse(options.body);
      currentHead = observed.ref.sha;
      return Response.json({ object: { sha: currentHead } });
    }
    const path = Object.keys(files).find(candidate => url.includes(encodeURIComponent(candidate).replaceAll('%2F', '/')));
    if (path && method === 'GET') {
      const text = files[path];
      return Response.json({ content: btoa(text), encoding: 'base64', sha: `verified-${path}` });
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  const repository = createDailyRepositoryV2({ fetch, token: 'test-token' });
  const result = await repository.commitV2Changes({ expectedHead: 'head-1', files, operationID: 'op-123' });
  assert.equal(result.commitSHA, 'commit-2');
  assert.equal(result.verified, true);
  assert.equal(observed.blobs.length, 3);
  assert.equal(observed.tree.base_tree, 'tree-1');
  assert.equal(observed.tree.tree.length, 3);
  assert.equal(observed.commit.parents[0], 'head-1');
  assert.equal(observed.ref.sha, 'commit-2');
});

test('repository retry after an uncertain ref response recognizes the already committed files', async () => {
  const path = dailyV2Paths(validDate).settings;
  const text = settingsText;
  let currentHead = 'head-1';
  let commitCount = 0;
  let lostResponse = false;
  const fetch = async (input, options = {}) => {
    const url = String(input);
    const method = options.method || 'GET';
    if (url.includes('/git/ref/heads/main') && method === 'GET') return Response.json({ object: { sha: currentHead } });
    if (url.includes('/contents/') && method === 'GET') return Response.json({ content: btoa(text), encoding: 'base64', sha: 'blob-final' });
    if (url.endsWith('/git/commits/head-1') && method === 'GET') return Response.json({ tree: { sha: 'tree-1' } });
    if (url.endsWith('/git/blobs') && method === 'POST') return Response.json({ sha: 'blob-next' });
    if (url.endsWith('/git/trees') && method === 'POST') return Response.json({ sha: 'tree-next' });
    if (url.endsWith('/git/commits') && method === 'POST') { commitCount += 1; return Response.json({ sha: 'commit-2' }); }
    if (url.includes('/git/refs/heads/main') && method === 'PATCH') {
      currentHead = 'commit-2';
      if (!lostResponse) { lostResponse = true; throw new Error('network lost after ref update'); }
      return Response.json({ object: { sha: currentHead } });
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  const repository = createDailyRepositoryV2({ fetch, token: 'test-token' });
  const operation = { expectedHead: 'head-1', files: { [path]: text }, operationID: 'retry-safe' };
  await assert.rejects(repository.commitV2Changes(operation), /network lost/);
  const retry = await repository.commitV2Changes(operation);
  assert.deepEqual(retry, { commitSHA: 'commit-2', verified: true, noOp: true });
  assert.equal(commitCount, 1);
});


test('template refresh reads only changed blobs from the pinned tree, and drops removed paths', async () => {
  const root='09_taskchute/v2/templates/', paths=Array.from({length:39},(_,i)=>root+'masters/ba3c487a-a56d-4544-b4bc-'+String(i).padStart(12,'0')+'.json');
  const cached=Object.fromEntries(paths.map((path,i)=>[path,{sha:'blob-'+i,text:JSON.stringify({i})}]));
  const changed=paths[1], removed=paths[2], contentReads=[];
  const fetch=async input=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/git/ref/heads/main'))return Response.json({object:{sha:'new-head'}});
    if(url.pathname.endsWith('/git/commits/new-head'))return Response.json({tree:{sha:'new-tree'}});
    if(url.pathname.endsWith('/git/trees/new-tree'))return Response.json({tree:paths.filter(path=>path!==removed).map(path=>({path,type:'blob',sha:path===changed?'changed-sha':cached[path].sha}))});
    if(url.pathname.includes('/contents/')){
      const path=decodeURIComponent(url.pathname.split('/contents/')[1]);contentReads.push(path);assert.equal(url.searchParams.get('ref'),'new-head');
      const entry=path===changed?{sha:'changed-sha',text:'{"changed":true}'}:cached[path];return Response.json({content:btoa(entry.text),encoding:'base64',sha:entry.sha});
    }
    throw Error('unexpected request: '+input);
  };
  const result=await createDailyRepositoryV2({fetch,token:'test-token'}).readTemplateFiles({cachedFiles:cached});
  assert.deepEqual(contentReads,[changed]);
  assert.equal(result.files[changed].text,'{"changed":true}');assert.equal(result.files[removed],undefined);assert.equal(result.files[paths[0]].text,cached[paths[0]].text);assert.equal(Object.keys(result.files).length,38);
});
