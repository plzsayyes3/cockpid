// View ordering never changes the canonical Markdown or execution log.
export function orderedTasks(items,nodes,mode,clockOrder){
  if(mode==='markdown'){
    const rank=new Map(nodes.filter(n=>n.type==='task').map((n,i)=>[n.id,i]));
    return [...items].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
  }
  if(mode==='execution')return [...items].sort((a,b)=>clockOrder(a)-clockOrder(b));
  return [...items];
}
export function nextTodo(items,currentId,stateOf){
  const current=items.findIndex(t=>t.id===currentId);
  if(current<0)return null;
  return [...items.slice(current+1),...items.slice(0,current)].find(t=>stateOf(t)==='todo')||null;
}
export function estimatedEnd(date,start,minutes,boundary,shiftDate){
  if(!start||!Number.isFinite(minutes)||minutes<=0)return null;
  const day=Number(start.split(':')[0])<boundary?shiftDate(date,1):date;
  return new Date(Date.parse(day+'T'+start+':00+09:00')+minutes*60000);
}
export async function finishThenStart({finish,commit,canStart,start}){
  finish();
  if(await commit()!==true)return false;
  if(!canStart())return false;
  start();
  await commit();
  return true;
}
// Scope the recovery snapshot to the shared repository, branch, folder and day.
export function draftStorage(storage,config){
  const key=date=>{const c=config();return 'taskliner_v2_draft:'+JSON.stringify([c.repo,c.branch,c.folder,date])};
  return {
    read(date){try{return JSON.parse(storage.getItem(key(date))||'null')}catch{return null}},
    write(date,draft){storage.setItem(key(date),JSON.stringify(draft))},
    clear(date){storage.removeItem(key(date))}
  };
}

// Never label cached or unverified content as the latest GitHub revision.
export function syncStatusView({state='',dirty=false,count=0,working='',verified=false,error=false}={}){
  const pending=dirty?'未同期の変更 '+Math.max(1,Number(count)||0)+'件':'';
  if(working)return {tone:'busy',label:[working,pending].filter(Boolean).join(' · ')};
  if(state==='conflict')return {tone:'alert',label:['競合あり',pending].filter(Boolean).join(' · ')};
  if(error||state==='error')return {tone:'alert',label:['同期エラー',pending].filter(Boolean).join(' · ')};
  if(dirty)return {tone:'pending',label:pending};
  if(verified)return {tone:'current',label:'同期済み · 最新確認済み'};
  return {tone:'idle',label:'未確認 · Pull待ち'};
}
