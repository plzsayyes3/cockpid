(() => {
  'use strict';
  const target = document.getElementById('captureText');
  if (!target || document.getElementById('wbPerfPanel')) return;
  const panel = document.createElement('aside');
  panel.id = 'wbPerfPanel';
  panel.style.cssText = 'position:fixed;z-index:2147483647;right:12px;bottom:12px;width:min(350px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#fff;color:#292924;border:1px solid #aaa;border-radius:10px;padding:12px;box-shadow:0 4px 20px #0002;font:12px/1.6 system-ui';
  panel.innerHTML = '<b>入力パフォーマンス診断</b><div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><button data-act="start">30秒測定</button><button data-act="stop">停止</button><button data-act="copy">結果コピー</button><button data-act="close">閉じる</button></div><div>測定中は入力欄に普段どおり文字を入力してください。</div><pre style="white-space:pre-wrap;margin:8px 0" aria-live="off"></pre>';
  document.body.append(panel);
  const output = panel.querySelector('pre');
  let run = null, report = '', raf = 0, timer = 0, observer = null;
  const pending = new Set();
  const supported = globalThis.PerformanceObserver?.supportedEntryTypes || [];
  const baseline = document.body.dataset.perfBaseline === 'true';
  const round = n => Number.isFinite(n) ? Math.round(n*10)/10 : null;
  function stats(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a,b)=>a-b);
    return { count:sorted.length, mean:round(sorted.reduce((a,b)=>a+b,0)/sorted.length), p95:round(sorted[Math.ceil(sorted.length*.95)-1]), max:round(sorted[sorted.length-1]) };
  }
  function recordInput(e) {
    if (!run || !e.isTrusted || document.hidden) return;
    const current = run, now = performance.now();
    const stamp = e.timeStamp > 1e12 ? e.timeStamp - performance.timeOrigin : e.timeStamp;
    const start = Number.isFinite(stamp) && stamp >= 0 && stamp <= now ? stamp : now;
    current.inputs++;
    current.modes.add(baseline?'baseline':document.getElementById('captureModeBtn')?.getAttribute('aria-pressed')==='true'?'RAW':'normal');
    // Two animation frames approximate the next opportunity to present the input.
    const schedule = fn => { const id = requestAnimationFrame(t=>{pending.delete(id); if(run===current)fn(t);}); pending.add(id); };
    schedule(()=>schedule(()=>current.latency.push(performance.now()-start)));
  }
  function frame(t) {
    if (!run) return;
    if (document.hidden) { finish('タブ非表示のため停止'); return; }
    if (run.lastFrame !== null) { run.frames++; run.frameGaps.push(t-run.lastFrame); }
    run.lastFrame = t; raf=requestAnimationFrame(frame);
  }
  function snapshot(reason) {
    if (!run) return;
    const elapsed = (performance.now()-run.start)/1000;
    const heap = performance.memory?.usedJSHeapSize;
    const data = {status:reason, environment:baseline?'standalone':'workbench', seconds:round(elapsed), inputCount:run.inputs, modes:[...run.modes], inputToSecondFrameMs:stats(run.latency), frameGapMs:stats(run.frameGaps), fps:run.frameGaps.length?round(1000*run.frameGaps.length/run.frameGaps.reduce((a,b)=>a+b,0)):null, longTasks:supported.includes('longtask')?{count:run.tasks.length,totalMs:round(run.tasks.reduce((a,b)=>a+b,0)),maxMs:round(Math.max(0,...run.tasks))}:null, heapMB:Number.isFinite(heap)?round(heap/1048576):null, domCount:document.getElementsByTagName('*').length, timeline:!!document.getElementById('timelineHomeFrame'), viewport:[innerWidth,innerHeight]};
    report=JSON.stringify(data,null,2);
    output.textContent=report;
  }
  function finish(reason='完了') {
    if (!run) return;
    if(observer) for(const e of observer.takeRecords()) if(e.startTime>=run.start)run.tasks.push(e.duration);
    snapshot(reason); run=null;
    cancelAnimationFrame(raf); clearInterval(timer); observer?.disconnect(); observer=null;
    pending.forEach(id=>cancelAnimationFrame(id)); pending.clear();
    target.removeEventListener('input',recordInput,true);
  }
  function start() {
    finish('再測定');
    if(document.hidden)return;
    run={start:performance.now(),inputs:0,latency:[],modes:new Set(),frames:0,frameGaps:[],lastFrame:null,tasks:[]};
    target.addEventListener('input',recordInput,true);
    if(supported.includes('longtask')) { try{observer=new PerformanceObserver(list=>{if(run)for(const e of list.getEntries())if(e.startTime>=run.start)run.tasks.push(e.duration);});observer.observe({type:'longtask'});}catch(_){observer=null;} }
    raf=requestAnimationFrame(frame);
    timer=setInterval(()=>{if(!run)return;if(performance.now()-run.start>=30000)finish();else snapshot('測定中');},1000);
    target.focus(); snapshot('測定中');
  }
  function hide(){if(document.hidden)finish('タブ非表示のため停止');}
  document.addEventListener('visibilitychange',hide);
  panel.addEventListener('click',async e=>{
    const action=e.target.closest('button')?.dataset.act;
    if(action==='start')start();
    if(action==='stop')finish('手動停止');
    if(action==='copy'&&report){try{await navigator.clipboard.writeText(report);e.target.textContent='コピー済';}catch(_){output.textContent=report+'\\n手動で選択してコピーしてください';}}
    if(action==='close'){finish('終了');document.removeEventListener('visibilitychange',hide);panel.remove();}
  });
  output.textContent='未測定（入力文字の内容は収集しません）';
})();