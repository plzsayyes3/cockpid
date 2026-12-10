(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TaskLinerMarkdown=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function metadataFrom(value){
    const result={};
    for(const match of String(value||'').matchAll(/<!--\s*tl:([^>]*)-->/gi)){
      for(const token of match[1].trim().split(/\s+/)){
        const i=token.indexOf('=');if(i<1)continue;
        let decoded=token.slice(i+1);try{decoded=decodeURIComponent(decoded)}catch{}
        const key=token.slice(0,i);
        if(key==='master')result.masterId=decoded;
        if(key==='repeat')result.repeatId=decoded;
        if(key==='planned')result.plannedAt=decoded;
        if(key==='task_id')result.taskID=decoded;
        if(key==='legacy_task_key')result.legacyTaskKey=decoded;
        if(key==='carried_from')result.carriedFrom=decoded;
        if(key==='repeat_notification')result.repeatNotificationEnabled=/^(1|true)$/i.test(decoded)?true:/^(0|false)$/i.test(decoded)?false:null;
        if(key==='repeat_notification_at')result.repeatNotificationAt=decoded;
      }
    }
    return result;
  }
  const KNOWN_METADATA=new Set(['master','repeat','planned','task_id','legacy_task_key','carried_from','repeat_notification','repeat_notification_at']);
  function encodeMetadataValue(value){return encodeURIComponent(String(value)).replace(/[!'()*]/g,char=>`%${char.charCodeAt(0).toString(16).toUpperCase()}`)}
  function updateTaskMetadata(line,task={}){
    const source=String(line||''),match=source.match(/\s*(?:<!--\s*tl:([^>]*)-->\s*)+$/i),tokens=[];
    if(match)for(const token of match[0].matchAll(/<!--\s*tl:([^>]*)-->/gi))for(const item of token[1].trim().split(/\s+/)){const i=item.indexOf('=');if(i>0&&(!KNOWN_METADATA.has(item.slice(0,i))||item.slice(0,i)==='repeat_notification'&&!/^(1|0|true|false)$/i.test(item.slice(i+1))))tokens.push(item)}
    const add=(key,value)=>{if(value!==undefined&&value!==null&&value!=='')tokens.push(`${key}=${encodeMetadataValue(value)}`)};
    add('master',task.masterId);add('repeat',task.repeatId);add('planned',task.plannedAt);
    if(typeof task.repeatNotificationEnabled==='boolean')tokens.push(`repeat_notification=${task.repeatNotificationEnabled?'1':'0'}`);
    add('repeat_notification_at',task.repeatNotificationAt);
    add('carried_from',task.carriedFrom);add('task_id',task.taskID);add('legacy_task_key',task.legacyTaskKey);
    const base=match?source.slice(0,match.index).trimEnd():source.trimEnd();
    return tokens.length?`${base} <!-- tl:${tokens.join(' ')} -->`:base;
  }
  function stripTaskMetadata(value){
    return String(value||'').replace(/(?:\s*<!--\s*tl:[^>]*-->)+\s*$/i,'').trimEnd();
  }
  function displayTitle(value){
    let text=stripTaskMetadata(value);
    text=text.replace(/\[\[([^\]]+)\]\]/g,(_,raw)=>{const source=String(raw||'').trim(),pipe=source.indexOf('|'),targetWithHeading=(pipe>=0?source.slice(0,pipe):source).trim(),alias=(pipe>=0?source.slice(pipe+1):'').trim(),hash=targetWithHeading.indexOf('#'),target=(hash>=0?targetWithHeading.slice(0,hash):targetWithHeading).trim();return alias||target.split('/').pop()||targetWithHeading||source});
    return text.replace(/\[([^\]]+)\]\((?:\\.|[^()\\]|\([^()]*\))*\)/g,'$1');
  }
  function nativeMarkdownTitle(value){
    const normalize=raw=>{
      const withoutFragment=String(raw||'').split('#',1)[0].trim();let target=withoutFragment;
      if(target.startsWith('./11-1_note/'))target=target.slice('./11-1_note/'.length);else if(target.startsWith('11-1_note/'))target=target.slice('11-1_note/'.length);else if(target.startsWith('./'))target=target.slice(2);
      if(target.endsWith('.md'))target=target.slice(0,-3);
      return target&&!['.','..'].includes(target)&&!target.includes('/')&&!target.includes('\\')&&!target.includes('%')&&!/[\u0000-\u001f\u007f]/.test(target)?target:null;
    };
    const link=(rawTarget,label)=>{const target=normalize(rawTarget);if(!target)return label;const escaped=String(label).replace(/\\/g,'\\\\').replace(/\]/g,'\\]');return`[${escaped}](workbench-taskliner://markdown?target=${encodeURIComponent(target)})`};
    let text=String(value||'');
    text=text.replace(/\[\[([^\]]+)\]\]/g,(_,raw)=>{const source=String(raw).trim(),pipe=source.indexOf('|'),target=(pipe>=0?source.slice(0,pipe):source).trim(),alias=(pipe>=0?source.slice(pipe+1):'').trim(),withoutHeading=target.split('#',1)[0].trim(),label=alias||withoutHeading.split('/').pop()||target;return link(target,label)});
    return text.replace(/\[([^\]]+)\]\(([^)\s]+\.md(?:#[^)\s]*)?)\)/g,(_,label,target)=>link(target,label));
  }
  function parseTaskLine(raw,currentSection=''){
    const m=String(raw||'').match(/^([-*+])\s+(?:\[([^\]])\]\s+)?(.*)$/);if(!m)return null;
    const metadata=metadataFrom(m[3]);
    let body=stripTaskMetadata(m[3].trim()),mark=m[2]===undefined?' ':m[2],skipDate='';
    const sm=body.match(/\s*\[SKIP(?:\s+(\d{4}-\d{2}-\d{2}|\d{4}))?\]\s*$/i);if(sm){skipDate=sm[1]||'';body=body.slice(0,sm.index).trimEnd()}
    let start='',end='',actualMin=0;
    const tm=body.match(/\s*【\s*(\d{1,2}:\d{2})?\s*[-－ー~〜～]\s*(\d{1,2}:\d{2})?\s*(?:\/\s*(\d+)m)?\s*】\s*$/);
    const pm=tm?null:body.match(/\s+(\d{1,2}:\d{2})\s*[-－ー~〜～]\s*(\d{1,2}:\d{2})\s*$/);
    const range=tm||pm;
    if(range){start=range[1]||'';end=range[2]||'';actualMin=Number(range[3])||0;body=body.slice(0,range.index).trimEnd()}
    const legacyEta=body.match(/\s*\[ETA\s+\d{1,2}:\d{2}\]\s*$/i);if(legacyEta)body=body.slice(0,legacyEta.index).trimEnd();
    let estimate=0,estimateStyle='paren',estimateGap=' ';
    const hm=body.match(/(\s*)⏳\s*(\d+)m\s*$/);if(hm){estimate=Number(hm[2])||0;estimateStyle='hourglass';estimateGap=hm[1]||' ';body=body.slice(0,hm.index).trimEnd()}
    else{const em=body.match(/(\s*)\((\d+)m\)\s*$/);if(em){estimate=Number(em[2])||0;estimateStyle='paren';estimateGap=em[1]||'';body=body.slice(0,em.index).trimEnd()}}
    const task={title:body,estimate,start,end,actualMin,completed:/^x$/i.test(mark)||Boolean(start&&end),deferred:mark==='>'||mark==='<',skipDate,section:currentSection,bullet:m[1],hadCheckbox:m[2]!==undefined,estimateStyle,estimateGap,childLines:[],...metadata};
    Object.defineProperty(task,'isChecked',{value:/^x$/i.test(mark),enumerable:false});
    return task;
  }
  function renderTaskLine(task,sourceLine=''){
    const original=String(sourceLine||task.sourceLine||''),parsed=parseTaskLine(original,task.section||'');
    if(parsed&&sameTaskFields(parsed,task))return original;
    const prefix=original.match(/^([ \t]*[-*+]\s+)/),bullet=prefix?prefix[1]:`${task.bullet||'-'} `;
    const storedTitle=String(task.titleMarkdown??task.title??parsed?.title??'').trimEnd();
    const title=parsed&&nativeMarkdownTitle(parsed.title)===storedTitle?parsed.title:storedTitle;
    const status=task.status||(task.deferred?'deferred':task.completed?'completed':task.start?'running':'todo');
    const checkbox=task.hasCheckbox??task.hadCheckbox??true;
    const checked=task.isChecked===undefined?Boolean(task.completed&&!task.start&&!task.end):Boolean(task.isChecked);
    const mark=checked?'x':status==='deferred'||task.deferred?'>':status==='running'||task.start&&!task.end?'/':' ';
    let line=`${bullet}${checkbox?`[${mark}] `:''}${title}`;
    const estimate=Number(task.estimateMinutes??task.estimate)||0;
    if(estimate>0)line+=task.estimateStyle==='hourglass'?` ⏳ ${estimate}m`:` (${estimate}m)`;
    const start=String(task.startTime??task.start??''),end=String(task.endTime??task.end??''),actual=Number(task.actualMinutes??task.actualMin)||0;
    if(start||end)line+=` 【${start}-${end}${actual>0?` / ${actual}m`:''}】`;
    const skip=String(task.skipDate||'');if(skip)line+=` [SKIP ${skip}]`;
    return updateTaskMetadata(line,task);
  }
  function sameTaskFields(parsed,task){
    const status=task.status||(task.deferred?'deferred':task.completed?'completed':task.start?'running':'todo');
    const oldStatus=parsed.deferred?'deferred':parsed.completed?'completed':parsed.start?'running':'todo';
    const checked=task.isChecked===undefined?Boolean(task.completed&&!task.start&&!task.end):Boolean(task.isChecked);
    return nativeMarkdownTitle(parsed.title)===(task.titleMarkdown??task.title)&&parsed.isChecked===checked&&parsed.estimate===Number((task.estimateMinutes??task.estimate)||0)&&parsed.start===String(task.startTime??task.start??'')&&parsed.end===String(task.endTime??task.end??'')&&parsed.actualMin===Number((task.actualMinutes??task.actualMin)||0)&&oldStatus===status&&parsed.skipDate===String(task.skipDate||'')&&String(parsed.taskID||'')===String(task.taskID||'')&&String(parsed.legacyTaskKey||'')===String(task.legacyTaskKey||'')&&String(parsed.masterId||'')===String(task.masterId||'')&&String(parsed.repeatId||'')===String(task.repeatId||'')&&String(parsed.plannedAt||'')===String(task.plannedAt||'')&&String(parsed.carriedFrom||'')===String(task.carriedFrom||'')&&(parsed.repeatNotificationEnabled??null)===(task.repeatNotificationEnabled??null)&&String(parsed.repeatNotificationAt||'')===String(task.repeatNotificationAt||'');
  }
  function parseMarkdown(text){const result=[],nodes=[],lines=String(text||'').split(/\r?\n/);let currentSection='',lastTask=null,frontMatter=lines[0]?.trim()==='---',fence=false;for(let index=0;index<lines.length;index++){const raw=lines[index],trimmed=raw.trim();if(index===0&&frontMatter){nodes.push({type:'raw',text:raw});continue}if(frontMatter){nodes.push({type:'raw',text:raw});if(trimmed==='---')frontMatter=false;lastTask=null;continue}if(trimmed.startsWith('```')||trimmed.startsWith('~~~')){fence=!fence;nodes.push({type:'raw',text:raw});lastTask=null;continue}if(fence){nodes.push({type:'raw',text:raw});lastTask=null;continue}const heading=raw.match(/^\s*##\s+(.+?)\s*$/);if(heading){currentSection=heading[1].trim();nodes.push({type:'raw',text:raw});lastTask=null;continue}if(/^\s+\S/.test(raw)&&lastTask){lastTask.childLines.push(raw);continue}const task=parseTaskLine(raw,currentSection);if(task){result.push(task);nodes.push({type:'task',id:task.id||''});lastTask=task;continue}nodes.push({type:'raw',text:raw});if(trimmed!=='')lastTask=null}return{tasks:result,nodes}}
  return{displayTitle,nativeMarkdownTitle,metadataFrom,parseTaskLine,parseMarkdown,stripTaskMetadata,updateTaskMetadata,renderTaskLine};
});
