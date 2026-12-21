const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=path.join(__dirname,'sync.js');
function setup(remote={sha:'old',text:'- [ ] remote'}) {
  const data=new Map([['taskliner_github_sync_token_v1','fixture-token']]);
  const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value))};
  const requests=[];
  const fetch=async(url,options={})=>{
    requests.push({url,options});
    return remote?{ok:true,status:200,json:async()=>({sha:remote.sha,size:remote.text.length,encoding:'base64',content:Buffer.from(remote.text).toString('base64')})}:{ok:false,status:404};
  };
  return{sync:require(source).createSync({storage,fetch}),requests};
}
test('canonical daily saves cannot bypass the JSON, Markdown, and execution log bundle',async()=>{
  const {sync,requests}=setup();sync.markDirty('2026-12-10');
  await assert.rejects(sync.save('2026-12-10','- [x] local'),{code:'TASKLINER_CANONICAL_SAVE_REQUIRED'});
  assert.equal(requests.length,0);
  assert.equal(sync.isDirty('2026-12-10'),true);
});
test('the shared sync service creates a v2 repository from the current config and token',()=>{
  let received;const request=async()=>{};const data=new Map([['taskliner_github_sync_token_v1','fixture-token']]);
  const configured=require(source).createSync({storage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value))},fetch:request,createV2Repository:options=>{received=options;return'v2'}});
  configured.setConfig({repo:'owner/data',branch:'main'});
  assert.equal(configured.v2Repository(request),'v2');
  assert.equal(received.repo,'owner/data');assert.equal(received.branch,'main');assert.equal(received.token,'fixture-token');assert.equal(received.fetch,request);
});
test('legacy Markdown pull remains read-only and keeps the remote revision',async()=>{
  const {sync}=setup();
  const result=await sync.pull('2026-12-10');
  assert.equal(result.text,'- [ ] remote');
  assert.equal(result.sha,'old');
  assert.equal(sync.acceptPull(result),true);
  assert.equal(sync.isDirty('2026-12-10'),false);
});
test('native sync module is available',()=>assert.ok(fs.existsSync(source)));
