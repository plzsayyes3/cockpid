(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DuoPlannerLayout=api})(globalThis,function(){
 'use strict';
 function layout(width,focus='tasks'){
   focus=focus==='memo'?'memo':'tasks';
   if(Number(width)>=700)return{mode:'spread',focus,columns:'minmax(0,1fr) minmax(0,1fr)',collapsed:null};
   return{mode:'compact',focus,columns:focus==='tasks'?'minmax(0,1fr) 40px':'40px minmax(0,1fr)',collapsed:focus==='tasks'?'memo':'tasks'};
 }
 const SP_MAX_WIDTH=720;
 const pages=Object.freeze([
   Object.freeze({id:'write',label:'書く',side:'memo',icon:'✎'}),
   Object.freeze({id:'inbox',label:'Inbox',side:'memo',icon:'☷'}),
   Object.freeze({id:'daily',label:'Daily',side:'memo',icon:'▤'}),
   Object.freeze({id:'calendar',label:'Calendar',side:'calendar',icon:'▦',src:'../calendar.html'}),
   Object.freeze({id:'tasks',label:'Tasks',side:'tasks',icon:'✓'}),
   Object.freeze({id:'ai',label:'AIアドバイス',side:'ai',icon:'✦',src:'../advice.html'}),
   Object.freeze({id:'inboxDaily',label:'Inbox→Daily',side:'inboxDaily',icon:'⇢',src:'../inbox/?from=merge'}),
   Object.freeze({id:'cards',label:'Cards',side:'cards',icon:'▥',src:'../cards.html?v=20261201-extracted2'}),
   Object.freeze({id:'display',label:'調整',side:'memo',icon:'⚙'})
 ]);
 function page(value){return pages.find(item=>item.id===value)||pages[0]}
 function indexedLayout(viewportWidth){return Number(viewportWidth)>0&&Number(viewportWidth)<=SP_MAX_WIDTH}
 const validPage=(id,fallback)=>pages.some(item=>item.id===id)?id:fallback;
 function paneState(raw={}){return {pages:{left:validPage(raw?.pages?.left,'tasks'),right:validPage(raw?.pages?.right,'write')},focus:raw?.focus==='right'?'right':'left',full:raw?.full===true,mobileSpread:raw?.mobileSpread===true};}
 function focusPane(state,side){return {...state,focus:side==='right'?'right':'left'};}
 function selectPane(state,side,id){if(!['left','right'].includes(side)||!pages.some(p=>p.id===id))return state;return {...focusPane(state,side),pages:{...state.pages,[side]:id}};}
 function toggleFull(state,mobile=false){return mobile?{...state,mobileSpread:!state.mobileSpread}:{...state,full:!state.full};}
 function visiblePanes(state,mobile){return (mobile?!state.mobileSpread:state.full)?[state.focus]:['left','right'];}
 function taskOwner(state,mobile){const candidates=visiblePanes(state,mobile).filter(side=>state.pages[side]==='tasks');return candidates.includes(state.focus)?state.focus:candidates[0]||null;}
 return{layout,indexedLayout,page,pages,SP_MAX_WIDTH,paneState,focusPane,selectPane,toggleFull,visiblePanes,taskOwner};
});


