(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TaskLinerDailyRepository=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAILY_FOLDER='daily',LOG_FOLDER='execution-logs';
  function failure(code,message){const error=new Error(message);error.code=code;return error}
  function dailyPaths(dateKey,folder='09_taskchute'){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey||''))||!Number.isFinite(Date.parse(`${dateKey}T00:00:00Z`))||new Date(`${dateKey}T00:00:00Z`).toISOString().slice(0,10)!==dateKey)throw failure('TASKLINER_INVALID_DATE','日付が正しくありません。');
    const base=String(folder||'').replace(/^\/+|\/+$/g,'');
    if(!base||base.split('/').some(part=>!part||part==='.'||part==='..'))throw failure('TASKLINER_INVALID_PATH','TaskLinerの保存先が正しくありません。');
    return{json:`${base}/${DAILY_FOLDER}/${dateKey}.json`,markdown:`${base}/${dateKey}.md`,log:`${base}/${LOG_FOLDER}/${dateKey}.json`};
  }
  function createRepository({sync,fetch}){
    if(!sync||typeof fetch!=='function')throw new TypeError('sync and fetch are required');
    const encode=encodeURIComponent;
    function config(){const value=sync.config();if(!/^[^/]+\/[^/]+$/.test(value.repo||'')||!value.token)throw failure('TASKLINER_REPOSITORY_CONFIG','GitHub接続設定を確認してください。');if(value.repo!=='plzsayyes3/mynotebook'||value.branch!=='main'||String(value.folder||'').replace(/^\/+|\/+$/g,'')!=='09_taskchute')throw failure('TASKLINER_REPOSITORY_TARGET','Workbench 2との共有先はplzsayyes3/mynotebookのmain / 09_taskchuteです。');return value}
    function headers(c){return{Accept:'application/vnd.github+json',Authorization:`Bearer ${c.token}`,'Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'}}
    function api(c,path){return`https://api.github.com/repos/${c.repo}/${path}`}
    async function request(c,path,options={}){
      const response=await fetch(api(c,path),{...options,headers:{...headers(c),...(options.headers||{})},cache:'no-store'});
      if(!response.ok){let message=`GitHub API ${response.status}`;try{message=(await response.json()).message||message}catch{}if(response.status===409||response.status===422||response.status===404)throw failure('TASKLINER_SAVE_CONFLICT',message);throw failure('TASKLINER_REPOSITORY_ERROR',message)}
      return response.status===204?null:response.json();
    }
    async function head(c){const ref=await request(c,`git/ref/heads/${encode(c.branch)}`);const sha=ref?.object?.sha;if(!sha)throw failure('TASKLINER_REPOSITORY_ERROR','GitHubのmainブランチを読み取れません。');return sha}
    async function entriesAt(c,headSHA){
      const commit=await request(c,`git/commits/${encode(headSHA)}`),tree=await request(c,`git/trees/${encode(commit.tree.sha)}?recursive=1`);
      if(tree.truncated)throw failure('TASKLINER_REPOSITORY_ERROR','GitHubのファイル一覧が大きすぎて安全に確認できません。');
      return{commit,entries:new Map((tree.tree||[]).filter(item=>item.type==='blob').map(item=>[item.path,item]))};
    }
    async function snapshot(c,dateKey,headSHA,entries){
      const paths=dailyPaths(dateKey,c.folder);
      const files={};
      for(const [name,path] of Object.entries(paths)){
        const entry=entries.get(path);if(!entry){files[name]={path,text:null,sha:null,blobSHA:null};continue}
        const blob=await request(c,`git/blobs/${encode(entry.sha)}`);
        const bytes=Uint8Array.from(atob(String(blob.content||'').replace(/\s/g,'')),character=>character.charCodeAt(0));
        files[name]={path,text:new TextDecoder('utf-8',{fatal:true}).decode(bytes),sha:entry.sha,blobSHA:entry.sha};
      }
      return{dateKey,headSHA,paths,files};
    }
    async function readDays(dateKeys){const c=config(),keys=[...new Set(dateKeys)];if(!keys.length)throw failure('TASKLINER_INVALID_DATE','読み込む日付がありません。');keys.forEach(key=>dailyPaths(key,c.folder));const revision=await head(c),{entries}=await entriesAt(c,revision),days={};for(const key of keys)days[key]=await snapshot(c,key,revision,entries);return{headSHA:revision,days}}
    async function readDay(dateKey){return(await readDays([dateKey])).days[dateKey]}
    async function commitDays({days,expectedHead}){
      const c=config(),keys=Object.keys(days||{});if(!keys.length)throw failure('TASKLINER_INVALID_DOCUMENT','保存する日付がありません。');
      if(typeof expectedHead!=='string'||!expectedHead)throw failure('TASKLINER_SAVE_CONFLICT','保存前にGitHubから読み込み直してください。');
      keys.forEach(key=>dailyPaths(key,c.folder));
      // The repository also contains Inbox entries, Master templates and other
      // days. A different HEAD is not itself a conflict: only changes to the
      // three canonical files of the affected day(s) can invalidate the draft.
      // Always use a non-force ref update; if another writer wins the race,
      // start over from the new head and recheck every target SHA.
      let baselineChecked=false;
      for(let attempt=0;attempt<3;attempt++){
      const currentHead=await head(c);
      const {commit:baseCommit,entries}=await entriesAt(c,currentHead),contentsByDay={};
      if(!baselineChecked&&currentHead!==expectedHead){
        const baseline=await entriesAt(c,expectedHead);
        for(const dateKey of keys)for(const [name,path] of Object.entries(dailyPaths(dateKey,c.folder))){
          if(!Object.hasOwn(days[dateKey].expectedSHAs||{},name)||(baseline.entries.get(path)?.sha||null)!==(days[dateKey].expectedSHAs[name]||null))throw failure('TASKLINER_SAVE_CONFLICT','保存元のファイルが一致しません。ローカル下書きを保持しました。');
        }
      }
      baselineChecked=true;
      for(const dateKey of keys){
        const day=days[dateKey],paths=dailyPaths(dateKey,c.folder),files={};
        for(const [name,path] of Object.entries(paths)){
          const entry=entries.get(path);files[name]={path,text:null,sha:entry?.sha||null,blobSHA:entry?.sha||null};
          // Even when not writing the execution log, a remote log change
          // can invalidate the daily task state, so compare all three files.
          if(!Object.hasOwn(day.expectedSHAs||{},name)||(files[name].sha||null)!==(day.expectedSHAs[name]||null))throw failure('TASKLINER_SAVE_CONFLICT',`${path} がGitHub側で変更されています。ローカル下書きを保持しました。`);
        }
        const contents={json:day.document,markdown:day.markdown};if(day.changedLog!==false)contents.log=day.log;
        for(const [name,text] of Object.entries(contents)){
          if(typeof text!=='string')throw failure('TASKLINER_INVALID_DOCUMENT',`${dateKey} ${name}の保存内容がありません。`);
        }
        contentsByDay[dateKey]={paths,contents,files};
      }
      const blobs=[];
      for(const dateKey of keys)for(const [name,text] of Object.entries(contentsByDay[dateKey].contents)){
        const blob=await request(c,'git/blobs',{method:'POST',body:JSON.stringify({content:text,encoding:'utf-8'})});
        if(!blob?.sha)throw failure('TASKLINER_REPOSITORY_ERROR','GitHubが保存用データを受け付けませんでした.');
        blobs.push({path:contentsByDay[dateKey].paths[name],mode:'100644',type:'blob',sha:blob.sha});
      }
      const tree=await request(c,'git/trees',{method:'POST',body:JSON.stringify({base_tree:baseCommit.tree.sha,tree:blobs})});
      const commit=await request(c,'git/commits',{method:'POST',body:JSON.stringify({message:`TaskLiner shared days: ${keys.join(', ')}`,tree:tree.sha,parents:[currentHead]})});
      try{await request(c,`git/refs/heads/${encode(c.branch)}`,{method:'PATCH',body:JSON.stringify({sha:commit.sha,force:false})})}catch(error){
        let observed=null;try{observed=await head(c)}catch{}
        if(observed!==commit.sha){
          if(error.code==='TASKLINER_SAVE_CONFLICT'&&observed&&observed!==currentHead&&attempt<2)continue;
          throw error;
        }
      }
      const verifiedEntries=await entriesAt(c,commit.sha),results={};
      for(const dateKey of keys){const day=contentsByDay[dateKey],verified=await snapshot(c,dateKey,commit.sha,verifiedEntries.entries);for(const [name,text] of Object.entries(day.contents))if(verified.files[name]?.text!==text)throw failure('TASKLINER_SAVE_VERIFY_FAILED',`${day.paths[name]} の保存後確認に失敗しました。再読込して状態を確認してください。`);results[dateKey]={dateKey,headSHA:commit.sha,files:verified.files,paths:day.paths,changed:Object.keys(day.contents)}}
      return{headSHA:commit.sha,days:results};
      }
      throw failure('TASKLINER_SAVE_CONFLICT','GitHub側の更新が続いています。ローカル下書きを保持しました。');
    }
    async function commitDay({dateKey,document,markdown,log,expectedHead,expectedSHAs={},changedLog=true}){
      return(await commitDays({days:{[dateKey]:{document,markdown,log,expectedSHAs,changedLog}},expectedHead})).days[dateKey];
    }
    return{dailyPaths,readDay,readDays,commitDay,commitDays};
  }
  return{dailyPaths,createRepository};
});

