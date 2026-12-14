'use strict';
const YearRingCore=(function coreFactory(){
 function valid(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
 function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
 function move(s,n){const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
 function index(tree){return [...new Set(tree.filter(e=>e.type==='blob'&&/^\d{4}-\d{2}-\d{2}\.md$/.test(e.path)).map(e=>e.path.slice(0,-3)).filter(valid))].sort().reverse();}
 function matches(index,date){return index.filter(d=>d.slice(5)===date.slice(5));}
 return {valid,today,move,index,matches};
})();
if(typeof module==='object'&&module.exports)module.exports=YearRingCore;
if(typeof document!=='undefined')(function mount(c){
 const q=id=>document.getElementById(id),root=q('yearRingHome'),toggle=q('yearRingVisible');if(!root||!toggle)return;
 const list=q('yrList'),status=q('yrStatus'),picker=q('yrDate'),refresh=q('yrRefresh'),tokenKey='zen-note-github-token',visibleKey='cockpid.workbench.yearring.visible.v1';
 let date=c.today(),dates=null,auth='',source=null,opened=null,idx=null,note=null,observer=null,timer=null,epoch=0;
 const cache=new Map();
 let markdownPromise=null,markdownConverter=null;
 function loadScript(path){return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=path;script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Markdown renderer unavailable'))};document.head.append(script)})}
 function markdown(){if(!markdownPromise)markdownPromise=(async()=>{if(!window.showdown)await loadScript('vendor/showdown-2.1.0.min.js');if(!window.YearRingMarkdown)await loadScript('year-ring-markdown.js?v=20261214-2');markdownConverter ||= window.YearRingMarkdown.converter(window.showdown);return window.YearRingMarkdown})().catch(e=>{markdownPromise=null;throw e});return markdownPromise;}
 async function preview(content,value,base,ctrl,d){if(!value){content.textContent='本文は空です';return;}try{const renderer=await markdown();if(ctrl.signal.aborted||opened!==d||!same())return;const fragment=renderer.render(document,markdownConverter.makeHtml(value),base);content.replaceChildren(fragment);content.classList.add('yr-preview');}catch(e){if(ctrl.signal.aborted||opened!==d||!same())return;content.textContent=value;const warning=el('p','yr-md-warning','プレビューを読み込めなかったため原文を表示しています。');content.prepend(warning);}}
 const read=k=>{try{return localStorage.getItem(k)||''}catch(_){return ''}};
 const src=()=>window.COCKPID_SOURCES?.get('daily')||{repo:'mynotebook',dir:'01_Daily'};
 const same=()=>{const s=src();return auth===read(tokenKey)&&source?.repo===s.repo&&source?.dir===s.dir};
 const msg=s=>status.textContent=s;
 const el=(tag,cls,txt)=>{const e=document.createElement(tag);e.className=cls||'';if(txt!==undefined)e.textContent=txt;return e};
 const base=()=> 'https://api.github.com/repos/plzsayyes3/'+encodeURIComponent(source.repo);
 async function get(url,signal,raw=false){const r=await fetch(url,{signal,cache:'no-store',headers:{Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',Authorization:'Bearer '+auth}});if(!r.ok)throw Error('GitHub '+r.status);return raw?r.text():r.json()}
 function cancelNote(){note?.abort();note=null;opened=null}
 function cancel(){epoch++;idx?.abort();idx=null;cancelNote();observer?.disconnect();observer=null;clearTimeout(timer);timer=null;refresh.disabled=false}
 function render(){picker.value=date;q('yrDay').textContent=date.slice(5).replace('-','.');list.replaceChildren();if(!dates)return;const found=c.matches(dates,date);
 if(!found.length){list.append(el('p','yr-empty','この日の記録はありません'));return;}
 const frag=document.createDocumentFragment();
 for(const d of found){const item=el('div','yr-item'),b=el('button','yr-entry');b.type='button';b.dataset.date=d;b.setAttribute('aria-expanded','false');const y=d.slice(0,4),ago=Number(c.today().slice(0,4))-Number(y);b.append(el('span','yr-year',y),el('span','yr-ago',d===c.today()?'今日':ago>0?ago+'年前':''),el('span','yr-chevron','⌄'));item.append(b);frag.append(item)}list.append(frag)}
 async function load(force=false){cancel();dates=null;cache.clear();render();auth=read(tokenKey);source=src();if(!auth){msg('GitHub Tokenを設定してください');return}const seq=epoch,ctrl=new AbortController();idx=ctrl;refresh.disabled=true;msg('記録の索引を確認中…');
 try{
 let key=null;if(window.crypto?.subtle){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(auth));key='cockpid.yearring.index.v1:'+source.repo+'/'+source.dir+':'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')}
 if(seq!==epoch||!same())return;
 if(key&&!force){try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');if(saved?.day===c.today()&&Array.isArray(saved.dates)&&saved.dates.every(c.valid)){dates=saved.dates;render();msg(dates.length+'件の索引 · キャッシュ');return}}catch(_){}}
 let t=await get(base()+'/git/trees/main',ctrl.signal);
 for(const part of source.dir.split('/')){if(t.truncated)throw Error('索引が不完全です');const entry=t.tree?.find(e=>e.type==='tree'&&e.path===part);if(!entry)throw Error('Dailyフォルダが見つかりません');t=await get(base()+'/git/trees/'+encodeURIComponent(entry.sha),ctrl.signal)}
 if(t.truncated||!Array.isArray(t.tree))throw Error('索引が不完全です');if(seq!==epoch||!same())return;
 dates=c.index(t.tree);render();msg(dates.length+'件の索引');if(key)try{sessionStorage.setItem(key,JSON.stringify({day:c.today(),dates}))}catch(_){}
 }catch(e){if(seq===epoch&&e.name!=='AbortError'){dates=null;render();msg('索引取得失敗 · '+e.message+' · 更新で再試行')}}
 finally{if(seq===epoch){idx=null;refresh.disabled=false}}}
 function close(){cancelNote();for(const b of list.querySelectorAll('[aria-expanded="true"]')){b.setAttribute('aria-expanded','false');b.parentElement.querySelector('.yr-body')?.remove()}}
 async function open(b){if(!same()){reset();return}const d=b.dataset.date,was=opened===d;close();if(was)return;opened=d;b.setAttribute('aria-expanded','true');const body=el('div','yr-body'),content=el('div','yr-note','読み込み中…'),link=el('a','yr-link','原本を開く ↗');const path=(source.dir+'/'+d+'.md').split('/').map(encodeURIComponent).join('/');link.href='https://github.com/plzsayyes3/'+encodeURIComponent(source.repo)+'/blob/main/'+path;link.target='_blank';link.rel='noopener noreferrer';body.append(content,link);b.parentElement.append(body);
 const ctrl=new AbortController();note=ctrl;
 try{let value=cache.get(d);if(value===undefined){value=await get(base()+'/contents/'+path+'?ref=main',ctrl.signal,true);if(ctrl.signal.aborted||opened!==d||!same())return;if(value.length<=250000){cache.set(d,value);while(cache.size>20)cache.delete(cache.keys().next().value)}}else{cache.delete(d);cache.set(d,value)}
 if(!ctrl.signal.aborted&&opened===d&&same())await preview(content,value,link.href,ctrl,d);
 }catch(e){if(!ctrl.signal.aborted&&opened===d)content.textContent='本文取得失敗。閉じて再度開いてください。'}finally{if(note===ctrl)note=null}}
 function change(d){if(c.valid(d)){cancelNote();date=d;render()}}
 function reset(){cancel();dates=null;cache.clear();source=null;auth='';render();root.hidden=!toggle.checked;msg('記録の索引を準備中…');if(!toggle.checked)return;const start=()=>{timer=setTimeout(()=>{timer=null;load()},150)};if('IntersectionObserver'in window){observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer?.disconnect();observer=null;start()}},{rootMargin:'200px'});observer.observe(root)}else start()}
 list.addEventListener('click',e=>{const b=e.target.closest('button[data-date]');if(b)open(b)});
 q('yrPrev').onclick=()=>change(c.move(date,-1));q('yrNext').onclick=()=>change(c.move(date,1));q('yrToday').onclick=()=>change(c.today());picker.onchange=()=>change(picker.value);refresh.onclick=()=>{if(toggle.checked)load(true)};
 toggle.checked=read(visibleKey)!=='false';toggle.addEventListener('change',()=>{try{localStorage.setItem(visibleKey,String(toggle.checked))}catch(_){}reset()});
 window.addEventListener('cockpid:sources-changed',reset);window.addEventListener('storage',e=>{if(e.key===tokenKey||e.key===null)reset()});q('tokenClearWorkbench')?.addEventListener('click',reset);reset();
})(YearRingCore);
