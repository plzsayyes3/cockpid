const {test}=require('node:test');
const assert=require('node:assert/strict');
const Repository=require('./daily-repository.js');

function fixture(){
  const paths=Repository.dailyPaths('2026-12-10'),fileBodies={
    [paths.json]:'{"schemaVersion":1}\n',[paths.markdown]:'## 9-19\n- [ ] A (5m)\n',[paths.log]:'{"schemaVersion":1,"dateKey":"2026-12-10","events":[]}\n'
  };
  const blobs=new Map(),blobFor=text=>{const sha=`blob-${blobs.size+1}`;blobs.set(sha,text);return sha};
  const initialEntries=new Map(Object.entries(fileBodies).map(([path,text])=>[path,{sha:blobFor(text),path,type:'blob'}]));
  const commits=new Map([['head-1',{tree:{sha:'tree-1'},parents:[]}]]),trees=new Map([['tree-1',initialEntries]]);
  let head='head-1',blobNumber=blobs.size,treeNumber=1,commitNumber=1;const requests=[];
  let race=null;
  function advanceRemote(path,text){
    const blob=`blob-${++blobNumber}`;blobs.set(blob,text);
    const tree=`tree-${++treeNumber}`,next=new Map(trees.get(commits.get(head).tree.sha));next.set(path,{sha:blob,path,type:'blob'});trees.set(tree,next);
    const nextHead=`head-${++commitNumber}`;commits.set(nextHead,{tree:{sha:tree},parents:[head]});head=nextHead;
    return head;
  }
  const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
  const fetch=async(url,options={})=>{
    const method=options.method||'GET',path=decodeURIComponent(new URL(url).pathname.split('/repos/plzsayyes3/mynotebook/')[1]||'');requests.push({method,path,body:options.body?JSON.parse(options.body):null});
    if(path==='git/ref/heads/main'&&method==='GET')return response(200,{object:{sha:head}});
    if(path.startsWith('git/commits/')&&method==='GET'){const commit=commits.get(path.slice('git/commits/'.length));return commit?response(200,commit):response(404,{message:'missing'})}
    if(path.startsWith('git/trees/')&&method==='GET'){const tree=trees.get(path.slice('git/trees/'.length));return tree?response(200,{tree:[...tree].map(([itemPath,item])=>({...item,path:itemPath}))}):response(404,{message:'missing'})}
    if(path.startsWith('git/blobs/')&&method==='GET'){const text=blobs.get(path.slice('git/blobs/'.length));return text===undefined?response(404,{message:'missing'}):response(200,{content:Buffer.from(text).toString('base64')})}
    if(path==='git/blobs'&&method==='POST'){const body=JSON.parse(options.body),text=body.encoding==='utf-8'?body.content:Buffer.from(body.content,'base64').toString();const sha=`blob-${++blobNumber}`;blobs.set(sha,text);return response(201,{sha})}
    if(path==='git/trees'&&method==='POST'){const body=JSON.parse(options.body),merged=new Map(trees.get(body.base_tree));for(const item of body.tree)merged.set(item.path,{sha:item.sha,path:item.path,type:'blob'});const sha=`tree-${++treeNumber}`;trees.set(sha,merged);return response(201,{sha})}
    if(path==='git/commits'&&method==='POST'){const body=JSON.parse(options.body),sha=`head-${++commitNumber}`,commit={tree:{sha:body.tree},parents:body.parents};commits.set(sha,commit);return response(201,{sha,...commit})}
    if(path==='git/refs/heads/main'&&method==='PATCH'){if(race){advanceRemote(...race);race=null}const body=JSON.parse(options.body);if(head!==body.force&&head!==commits.get(body.sha)?.parents?.[0])return response(422,{message:'non fast-forward'});head=body.sha;return response(200,{object:{sha:head}})}
    return response(500,{message:`unhandled ${method} ${path}`});
  };
  const sync={config:()=>({repo:'plzsayyes3/mynotebook',branch:'main',folder:'09_taskchute',token:'fixture'})};
  return{repository:Repository.createRepository({sync,fetch}),requests,readHead:()=>head,advanceRemote,raceOnPatch:(path,text)=>{race=[path,text]},readPath:path=>blobs.get(trees.get(commits.get(head).tree.sha).get(path)?.sha)};
}

test('shared paths stay fixed and reject invalid traversal',()=>{
  assert.deepEqual(Repository.dailyPaths('2026-12-10'),{json:'09_taskchute/daily/2026-12-10.json',markdown:'09_taskchute/2026-12-10.md',log:'09_taskchute/execution-logs/2026-12-10.json'});
  assert.throws(()=>Repository.dailyPaths('../2026-12-10'),{code:'TASKLINER_INVALID_DATE'});
  assert.throws(()=>Repository.dailyPaths('2026-12-10','../outside'),{code:'TASKLINER_INVALID_PATH'});
});

test('three canonical files commit in one Git commit and are verified after save',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10'),paths=snapshot.paths;
  const contents={json:'{"schemaVersion":1,"dateKey":"2026-12-10"}\n',markdown:'## 9-19\n- [x] A (5m)\n',log:'{"schemaVersion":1,"dateKey":"2026-12-10","events":[]}\n'};
  const result=await f.repository.commitDay({dateKey:'2026-12-10',document:contents.json,markdown:contents.markdown,log:contents.log,expectedHead:snapshot.headSHA,expectedSHAs:Object.fromEntries(Object.entries(snapshot.files).map(([name,file])=>[name,file.sha]))});
  assert.equal(result.headSHA,f.readHead());
  assert.deepEqual(Object.keys(result.files).sort(),['json','log','markdown']);
  assert.deepEqual(result.changed.sort(),['json','log','markdown']);
  const commitRequests=f.requests.filter(request=>request.method==='POST'&&request.path==='git/commits');
  assert.equal(commitRequests.length,1);
  const patch=f.requests.find(request=>request.method==='PATCH');
  assert.ok(patch);
  assert.equal(paths.json,'09_taskchute/daily/2026-12-10.json');
});

test('unknown baseline head stops before creating any blobs and reports conflict',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  const fresh=await f.repository.readDay('2026-12-10');
  await assert.rejects(f.repository.commitDay({dateKey:'2026-12-10',document:'{}',markdown:'x',log:'{}',expectedHead:'old-head',expectedSHAs:Object.fromEntries(Object.entries(fresh.files).map(([name,file])=>[name,file.sha]))}),{code:'TASKLINER_SAVE_CONFLICT'});
  assert.equal(f.requests.filter(request=>request.method==='POST'&&request.path==='git/blobs').length,0);
  assert.notEqual(snapshot.headSHA,'old-head');
});

test('repository target mismatch refuses reads before network access',async()=>{
  const f=fixture();
  const bad=Repository.createRepository({sync:{config:()=>({repo:'plzsayyes3/cockpid',branch:'main',folder:'09_taskchute',token:'fixture'})},fetch:async()=>{throw new Error('should not request')}});
  await assert.rejects(bad.readDay('2026-12-10'),{code:'TASKLINER_REPOSITORY_TARGET'});
  assert.equal(f.requests.length,0);
});


function payload(snapshot,changedLog=true){return{dateKey:snapshot.dateKey,document:'new-json',markdown:'new-markdown',log:'new-log',expectedHead:snapshot.headSHA,expectedSHAs:Object.fromEntries(Object.entries(snapshot.files).map(([name,file])=>[name,file.sha])),changedLog}}

test('unrelated Inbox and Master commits do not invalidate the daily snapshot',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  f.advanceRemote('00_inbox/new.md','memo');
  const head=f.advanceRemote('09_taskchute/templates/master-index.json','index');
  const result=await f.repository.commitDay(payload(snapshot));
  assert.equal(f.readPath('00_inbox/new.md'),'memo');
  assert.equal(f.readPath('09_taskchute/templates/master-index.json'),'index');
  assert.equal(result.files.json.text,'new-json');
  assert.deepEqual(f.requests.find(r=>r.method==='POST'&&r.path==='git/commits').body.parents,[head]);
});

test('a real remote daily change is still rejected before writing any blob',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  f.advanceRemote(snapshot.paths.json,'remote-json');
  await assert.rejects(f.repository.commitDay(payload(snapshot)),{code:'TASKLINER_SAVE_CONFLICT'});
  assert.equal(f.requests.filter(r=>r.method==='POST'&&r.path==='git/blobs').length,0);
  assert.equal(f.readPath(snapshot.paths.json),'remote-json');
});

test('remote execution log change blocks a JSON-only edit too',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  f.advanceRemote(snapshot.paths.log,'remote-log');
  await assert.rejects(f.repository.commitDay(payload(snapshot,false)),{code:'TASKLINER_SAVE_CONFLICT'});
  assert.equal(f.requests.filter(r=>r.method==='POST'&&r.path==='git/blobs').length,0);
});

test('when another unrelated writer wins ref update, retry against its new tree',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  f.raceOnPatch('00_inbox/race.md','concurrent memo');
  const result=await f.repository.commitDay(payload(snapshot));
  assert.equal(result.files.markdown.text,'new-markdown');
  assert.equal(f.readPath('00_inbox/race.md'),'concurrent memo');
  const patches=f.requests.filter(r=>r.method==='PATCH');
  assert.equal(patches.length,2);
  assert.ok(patches.every(r=>r.body.force===false));
});

test('when a writer changes the target during ref update, retry rejects the change',async()=>{
  const f=fixture(),snapshot=await f.repository.readDay('2026-12-10');
  f.raceOnPatch(snapshot.paths.markdown,'concurrent task update');
  await assert.rejects(f.repository.commitDay(payload(snapshot)),{code:'TASKLINER_SAVE_CONFLICT'});
  assert.equal(f.readPath(snapshot.paths.markdown),'concurrent task update');
  assert.equal(f.requests.filter(r=>r.method==='PATCH').length,1);
});
