
export function createStore(token, sources=()=>globalThis.COCKPID_SOURCES) {
  const encode=s=>btoa(Array.from(new TextEncoder().encode(s),x=>String.fromCharCode(x)).join(""));
  const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,"")),x=>x.charCodeAt(0)));
  const defaults={inbox:{repo:"mynotebook",dir:"00_inbox"},daily:{repo:"mynotebook",dir:"01_Daily"},images:{repo:"mynotebook",dir:"99_assets"}};
  let config;
  let calls=0, remaining=null, reset=0, blockedUntil=0, lastWrite=0, started=Date.now();
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const stats=()=>({calls,remaining,reset,blockedUntil,elapsed:Date.now()-started});
  const begin=()=>{calls=0;started=Date.now();};
  const guard=()=>{if(Date.now()<blockedUntil)throw Error('API制限保護: '+new Date(blockedUntil).toLocaleTimeString('ja-JP')+' 以降に再取得してください');};
  function configure(){
    const api=sources();
    config=Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,api?.get(k)||v]));
    const {inbox,daily,images}=config;
    if(inbox.repo!==daily.repo||images.repo!==daily.repo)throw Error("画像とDailyは相対リンク維持のため同じRepositoryを指定してください");
    const overlaps=(a,b)=>a===b||a.startsWith(b+"/")||b.startsWith(a+"/");
    if([inbox,daily,images].some(x=>typeof x.dir!=="string"||!x.dir||x.dir.split("/").some(p=>!p||p==="."||p==="..")||x.dir.includes("\\"))||overlaps(inbox.dir,daily.dir)||overlaps(inbox.dir,images.dir))throw Error("Inboxと転送先は別フォルダを指定してください");
    return config;
  }
  async function request(path,method="GET",body,accept="application/vnd.github+json",raw=false,git=false,ref="main"){
    const c=config||configure();
    const root="https://api.github.com/repos/plzsayyes3/"+encodeURIComponent(c.daily.repo)+(git?"/git/":"/contents/");
    guard();
    if(method!=="GET"){await sleep(Math.max(0,1100-(Date.now()-lastWrite)));guard();lastWrite=Date.now();}
    calls++;
    const res=await fetch(root+path.split("/").map(encodeURIComponent).join("/")+(method==="GET"&&!git?"?ref="+encodeURIComponent(ref):""),{method,cache:"no-store",headers:{Authorization:"Bearer "+token(),Accept:accept,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
    const left=res.headers.get('x-ratelimit-remaining'), until=res.headers.get('x-ratelimit-reset');
    if(left!==null)remaining=Number(left);
    if(until!==null)reset=Number(until)*1000;
    const retry=res.headers.get('retry-after');
    if(remaining!==null&&remaining<=50)blockedUntil=Math.max(blockedUntil,reset||Date.now()+60000);
    if(res.status===429||res.status===403){
      const detail=await res.clone().json().catch(()=>({}));
      if(res.status===429||retry!==null||remaining===0||/rate limit|abuse/i.test(detail.message||'')){
        const retryMs=retry===null?60000:(Number.isFinite(Number(retry))?Number(retry)*1000:Math.max(0,Date.parse(retry)-Date.now())||60000);
        blockedUntil=Math.max(blockedUntil,Date.now()+retryMs,remaining===0?reset:0);
        guard();
      }
    }
    if(res.status===404&&method==="GET")return null;
    if(!res.ok){const detail=await res.json().catch(()=>({}));const msg=String(detail.message||"");if(res.status===422&&/spam|abuse|rate.limit/i.test(msg)){blockedUntil=Math.max(blockedUntil,Date.now()+60000);guard();}throw Object.assign(Error(method+" "+path+" HTTP "+res.status+(msg?" / "+msg:"")),{status:res.status});}
    return raw?res.arrayBuffer():res.json();
  }
  async function snapshot(){const head=await request("ref/heads/main","GET",undefined,undefined,false,true);const sha=head.object.sha;const commit=await request("commits/"+sha,"GET",undefined,undefined,false,true);return {sha,tree:commit.tree.sha};}
  async function listAt(ref){const rows=await request((config||configure()).inbox.dir,"GET",undefined,undefined,false,false,ref);if(!Array.isArray(rows)||rows.length>=1000)throw Error("一括処理: Inbox一覧を確認できません");return rows.filter(x=>x.type==="file").map(x=>x.name);}
  async function readAt(p,ref){const r=await request(p,"GET",undefined,undefined,false,false,ref);if(!r)return null;if(r.type!=="file"||r.encoding!=="base64"||typeof r.content!=="string")throw Error("一括処理対象外: "+p);return {sha:r.sha,text:decode(r.content)};}
  async function commitBatch(base,entries){const tree=await request("trees","POST",{base_tree:base.tree,tree:entries},"application/vnd.github+json",false,true);const commit=await request("commits","POST",{message:"inbox manager: atomic text transfer",tree:tree.sha,parents:[base.sha]},"application/vnd.github+json",false,true);try{await request("refs/heads/main","PATCH",{sha:commit.sha,force:false},"application/vnd.github+json",false,true);}catch(e){if(e.status===409||e.status===422){const head=await request("ref/heads/main","GET",undefined,undefined,false,true);if(head?.object?.sha===commit.sha)return commit.sha;throw Object.assign(e,{code:head?.object?.sha&&head.object.sha!==base.sha?"HEAD_CHANGED":"REF_REJECTED"});}throw e;}return commit.sha;}
  async function readMeta(p){const r=await request(p,'GET',undefined,'application/vnd.github.object+json');if(!r)return null;if(!r.sha||r.type!=='file')throw Error('ファイル情報を取得できません: '+p);return {sha:r.sha};}
  async function readBinary(p){
    const r=await request(p);if(!r)return null;
    if(!r.sha||r.type!=="file")throw Error("ファイル情報を取得できません: "+p);
    if(r.encoding==="base64"&&typeof r.content==="string")return {sha:r.sha,content:r.content.replace(/\s/g,"")};
    if(r.size>100*1024*1024)throw Error("GitHubの100MiB上限超過: "+p);
    const buf=await request(p,"GET",undefined,"application/vnd.github.raw+json",true);
    if(!buf||buf.byteLength!==r.size)throw Error("バイナリ取得サイズ不一致: "+p);
    const bytes=new Uint8Array(buf), header=new TextEncoder().encode("blob "+bytes.length+"\0");
    const git=new Uint8Array(header.length+bytes.length);git.set(header);git.set(bytes,header.length);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",git)),b=>b.toString(16).padStart(2,"0")).join("");
    if(digest!==r.sha)throw Error("バイナリSHA不一致: "+p);
    let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return {sha:r.sha,content:btoa(binary)};
  }
  const writeBinary=(p,content,sha)=>request(p,"PUT",{message:"inbox manager: "+p,branch:"main",content,...(sha?{sha}:{})});
  return {configure,stats,begin,guard,snapshot,listAt,readAt,commitBatch,get inbox(){return (config||configure()).inbox.dir},get daily(){return (config||configure()).daily.dir},get images(){return (config||configure()).images.dir},list:async()=>{const c=config||configure();const rows=await request(c.inbox.dir);if(!Array.isArray(rows))throw Error("Inbox一覧を取得できません");if(rows.length>=1000)throw Error("Inbox一覧上限に達しました");return rows.filter(x=>x.type==="file").map(x=>x.name);},readMeta,readBinary,writeBinary,read:async p=>{const r=await readBinary(p);return r?{sha:r.sha,text:decode(r.content)}:null;},write:(p,text,sha)=>writeBinary(p,encode(text),sha),remove:(p,sha)=>request(p,"DELETE",{message:"inbox manager: archive "+p,branch:"main",sha})};
}
