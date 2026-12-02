import {group,transfer,batchEligible,transferTextBatch} from "./transfer-core.js?v=20261202-atomic-v2";import {createStore} from "./github-store.js?v=20261202-atomic-v2";const $=id=>document.getElementById(id);let rows=[],busy=false,stop=false;const sharedToken=()=>localStorage.getItem("zen-note-github-token")||"";const store=createStore(sharedToken);function log(s){$("log").textContent+=new Date().toLocaleTimeString("ja-JP")+" "+s+"\n";$("log").scrollTop=$("log").scrollHeight;}function render(){const done=rows.filter(x=>x.state==="完了").length,fail=rows.filter(x=>x.state==="失敗").length,held=rows.filter(x=>x.state==="要確認").length;$("counts").textContent="対象 "+rows.length+" / 完了 "+done+" / 要確認 "+held+" / 失敗 "+fail+" / 残り "+(rows.length-done-fail-held);$("progress").max=Math.max(1,rows.length);$("progress").value=done+fail+held;$("list").replaceChildren(...rows.map(x=>{const d=document.createElement("div");const a=document.createElement("span"),b=document.createElement("span");a.textContent=(x.md||x.images.join(", "))+" → "+x.date+(x.images.length?" · 画像 "+x.images.length+"枚":"")+(x.other.length?" · 付随 "+x.other.length+"件":"");b.textContent=x.detail||x.state;d.append(a,b);return d;}));$("pull").disabled=busy;$("one").disabled=$("all").disabled=busy||!rows.some(x=>x.state==="待機");$("pause").disabled=!busy;}async function pull(){if(busy)return;if(!sharedToken()){ $("status").textContent="作業台の共通設定でGitHub接続を設定してください";return;}busy=true;rows=[];render();$("status").textContent="Inbox取得中";try{const config=store.configure();const names=await store.list();rows=group(names).map(p=>({...p,state:"待機"}));log("画像転送先: "+config.images.repo+"/"+config.images.dir);$("status").textContent="Pull成功";log("対象 "+rows.length+" 件（画像 "+rows.reduce((n,x)=>n+x.images.length,0)+"枚） / 取得 "+names.length+" ファイル");}catch(e){$("status").textContent="Pull失敗: "+e.message;log(e.message);}finally{busy=false;render();}}async function run(one){if(busy)return;let atomicDisabled=false;const queue=rows.filter(x=>x.state==="待機");if(!queue.length||!confirm((one?1:queue.length)+"件を転送しますか？\n対象日のDailyがない場合は新規作成します。"))return;busy=true;stop=false;store.begin();render();try{for(let i=0;i<queue.length;i++){const x=queue[i];if(stop)break;if(x.state!=="待機")continue;
if(!one&&!atomicDisabled&&batchEligible(x)){
  const batch=[x];while(batch.length<10&&i+batch.length<queue.length&&batchEligible(queue[i+batch.length])&&queue[i+batch.length].date===x.date)batch.push(queue[i+batch.length]);
  if(batch.length>1){
    try{
      const report=phase=>{$("status").textContent=phase;log(phase);};
      let result;
      try{result=await transferTextBatch(store,batch,report);}catch(e){
        if(e.code!=="HEAD_CHANGED"||stop)throw e;
        log("同時更新を検出: 最新状態から1回だけ再試行");store.guard();
        result=await transferTextBatch(store,batch,report);
      }
      for(const r of result){r.entry.state=r.skip?"要確認":"完了";r.entry.detail=r.skip?"一括対象外・再取得後に1件転送":r.body+" / 一括反映";log(r.entry.name+" "+r.entry.detail);}
      i+=batch.length-1;render();continue;
    }catch(e){
      if(!stop&&(e.code==="HEAD_CHANGED"||e.code==="REF_REJECTED")){
        log("一括反映拒否: "+e.message+" / 最新Inboxを取得し個別転送へ切替");
        try{store.guard();const fresh=new Map(group(await store.list()).map(r=>[r.name,r]));
          atomicDisabled=true;
          for(const r of queue.slice(i)){const current=fresh.get(r.name);if(current){Object.assign(r,current);}else{r.state="要確認";r.detail="元ファイルが変更または移動済み・再取得";}}
          render();i--;continue;
        }catch(refreshError){log("切替中止: "+refreshError.message);}
      }
      stop=true;log("一括転送停止: "+e.message+" / 再取得して反映状況を確認してください");for(const r of batch){r.state="要確認";r.detail="一括結果要確認・再取得";}render();break;}
  }
}
try{store.guard();}catch(e){stop=true;log(e.message);break;}const n=rows.indexOf(x)+1;try{const result=await transfer(store,x,phase=>{x.detail=phase;$("status").textContent=n+" / "+rows.length+" · "+phase;log(x.name+" "+phase);render();});x.state=result.state==="complete"?"完了":result.state==="partial"?"要確認":"失敗";x.detail="本文: "+result.body+" / 画像: "+(result.images.length?result.images.map(i=>i.state).join("、"):"対象なし")+" / リンク: "+result.link;log(x.name+" "+x.detail);}catch(e){x.state="失敗";x.detail="失敗: "+e.message;log(x.name+" "+x.detail);}render();try{store.guard();}catch(e){stop=true;log(e.message);break;}if(one)break;}$("status").textContent=stop?"停止":"処理終了";try{store.guard();const names=await store.list();log("終了時Inbox再取得: "+names.length+" ファイル残存");}catch(e){log("終了時Pull失敗: "+e.message);}}finally{const m=store.stats();log("API "+m.calls+"回 / 残り "+(m.remaining??"不明")+" / "+(m.elapsed/1000).toFixed(1)+"秒");busy=false;render();}}$("pull").onclick=pull;$("one").onclick=()=>run(true);$("all").onclick=()=>run(false);$("pause").onclick=()=>{stop=true;log("現在の1件または一括処理終了後に停止");};render();
if(new URLSearchParams(location.search).get("from")==="merge"){pull();}