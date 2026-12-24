import {mount as mountTaskliner} from '../taskliner/controller.mjs?v=20261224-add-ready';
import {createNotebook} from './notebook.mjs?v=20261224-task-card-flow';
import './layout.js?v=20261221-book-index2';

let instance;
export function mount(container){
  if(!instance)instance=createPlanner(container.ownerDocument);
  container.replaceChildren(instance.element);
  instance.attachTaskliner();instance.setVisible(true);return instance;
}
function createPlanner(ownerDocument){
  const element=ownerDocument.createElement('div');element.dataset.planner='native';element.style.cssText='height:100%;min-height:0';
  const root=element.attachShadow({mode:'open'});
  root.innerHTML=`<link rel="stylesheet" href="${new URL('./planner.css?v=20261223-shared-index',import.meta.url)}"><div class="planner" aria-label="システム手帳"><section class="planner-panel" data-side="tasks" aria-label="タスクのページ"><div class="page-content" id="tasks"></div><button class="page-band" id="taskBand" type="button" aria-label="タスクを大きく開く" aria-expanded="false"><span>タスク</span><span aria-hidden="true">‹</span></button></section><section class="planner-panel" data-side="memo" aria-label="メモのページ"><div class="page-content" id="memo"></div><button class="page-band" id="memoBand" type="button" aria-label="メモを大きく開く" aria-expanded="false"><span>メモ</span><span aria-hidden="true">›</span></button></section></div>`;
  const $=id=>root.getElementById(id),book=root.querySelector('.planner'),panels=[...root.querySelectorAll('.planner-panel')];
  const layout=globalThis.DuoPlannerLayout,view=ownerDocument.defaultView;
  const spQuery=view.matchMedia('(max-width: '+layout.SP_MAX_WIDTH+'px)');
  const rail=ownerDocument.createElement('nav');rail.className='planner-index';rail.hidden=true;rail.setAttribute('aria-label','手帳のインデックス');
  const indexButtons=ownerDocument.createElement('div');indexButtons.className='index-pages';rail.append(indexButtons);
  const other=ownerDocument.createElement('details');other.className='planner-other';const otherLabel=ownerDocument.createElement('summary');otherLabel.textContent='その他';other.append(otherLabel);indexButtons.append(other);
  const primaryPages=new Set(['tasks','calendar','inboxDaily','display']);
  const extraPanels=new Map();
  for(const page of layout.pages){
    const button=ownerDocument.createElement('button');button.type='button';button.dataset.page=page.id;button.setAttribute('aria-label',page.label);
    const icon=ownerDocument.createElement('span');icon.className='index-icon';icon.setAttribute('aria-hidden','true');icon.textContent=page.icon;
    const label=ownerDocument.createElement('span');label.className='index-label';label.textContent=page.label;button.append(icon,label);
    (page.id==='display'?rail:primaryPages.has(page.id)?indexButtons:other).append(button);if(page.id==='display')label.textContent='設定';if(page.id==='tasks')label.textContent='タスク';if(page.id==='calendar')label.textContent='カレンダー';
    button.onclick=()=>switchIndex(page.id);
    if(page.src){const panel=ownerDocument.createElement('section');panel.className='planner-panel index-external';panel.dataset.side=page.side;panel.hidden=true;panel.setAttribute('aria-label',page.label);book.append(panel);extraPanels.set(page.id,panel)}
  }
  for(const id of ['tasks','calendar','inboxDaily']){const button=indexButtons.querySelector('[data-page="'+id+'"]');if(button)indexButtons.insertBefore(button,other)}
  const menuStyle=ownerDocument.createElement('style');menuStyle.textContent='.planner-other{flex:0 0 auto;min-width:0}.planner-other summary{display:flex;align-items:center;justify-content:center;min-height:44px;cursor:pointer;background:#d8d3c6;border-radius:0 5px 5px 0;font-size:10px;list-style:none}.planner-other summary::-webkit-details-marker{display:none}.planner-other button{margin-top:3px}.planner-index .index-label{white-space:normal;text-align:center}';root.append(menuStyle);
  const pageTitles=new Map();
  for(const panel of panels){const side=panel.dataset.side;const select=ownerDocument.createElement('select');select.className='planner-page-title';select.setAttribute('aria-label',side==='tasks'?'左ページの機能':'右ページの機能');for(const page of layout.pages.filter(p=>side==='tasks'?p.id==='tasks':p.id!=='tasks')){const option=ownerDocument.createElement('option');option.value=page.id;option.textContent=page.id==='tasks'?'TaskLiner':page.label;select.append(option)}select.onchange=()=>switchIndex(select.value);panel.prepend(select);pageTitles.set(side,select)}
  const titleStyle=ownerDocument.createElement('style');titleStyle.textContent='.planner-panel:not(.collapsed):not(.index-external){display:flex;flex-direction:column}.planner-panel:not(.collapsed)>.page-content{flex:1;min-height:0;height:auto}.planner-page-title{flex:0 0 auto;width:100%;min-height:30px;border:0;border-bottom:1px solid #d2cbbd;background:#f8f6ef;color:inherit;font:inherit;padding:4px 8px}.planner-panel.collapsed>.planner-page-title{display:none}';root.append(titleStyle);
  book.append(rail);
  const daily=createNotebook($('memo'));let taskliner=null,visible=false,focus='tasks',composing=false,pendingFocus=null,pendingIndex=null,indexed=false,indexTab='write',desktopMemoMode='write';
  try{focus=localStorage.getItem('cockpid.planner.focus.v1')==='memo'?'memo':'tasks'}catch{}
  try{indexTab=layout.page(localStorage.getItem('cockpid.planner.sp-page.v1')).id}catch{}
  function showIndexPage(page){
    if(page.side==='memo'&&daily.getMode()!==page.id)daily.setMode(page.id);
    if(page.src&&visible){
      const panel=extraPanels.get(page.id);
      if(!panel.firstChild){const frame=ownerDocument.createElement('iframe');frame.title=page.label;frame.src=new URL(page.src,import.meta.url).href;panel.append(frame)}
    }
  }
  function switchIndex(id){
    
    const next=layout.page(id).id;
    if(composing||daily.isComposing()){pendingIndex=next;(root.activeElement?.shadowRoot?.activeElement||root.activeElement)?.blur();return}
    indexTab=next;if(next!=='tasks')pageTitles.get('memo').value=next;if(!spQuery.matches){const page=layout.page(next);if(page.side==='tasks'){focus='tasks'}else{focus='memo';if(page.side==='memo')desktopMemoMode=next}}try{localStorage.setItem('cockpid.planner.sp-page.v1',next)}catch{}draw();
  }
  function ensureTaskliner(){if(taskliner?.element.parentNode!==$('tasks'))taskliner=mountTaskliner($('tasks'),{mode:'planner'})}
  function drawIndex(){
    const page=layout.page(indexTab);
    book.dataset.mode='index';book.dataset.focus=page.side;book.style.gridTemplateColumns='minmax(0,1fr) 56px';
    daily.setIndexed(true);rail.hidden=false;rail.style.gridArea='';
    showIndexPage(page);
    if(visible&&page.side==='tasks')ensureTaskliner();
    for(const panel of panels){
      const active=panel.dataset.side===page.side,content=panel.querySelector('.page-content');
      panel.hidden=!active;panel.classList.remove('collapsed');content.inert=!active;content.setAttribute('aria-hidden',String(!active));panel.querySelector('.page-band').hidden=true;
    }
    for(const [id,panel] of extraPanels){panel.hidden=id!==page.id;panel.inert=id!==page.id}
    for(const button of rail.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.page===page.id));
    taskliner?.setVisible(visible&&page.side==='tasks');daily.setVisible(visible&&page.side==='memo');
  }
  function draw(){
    pageTitles.get('memo').value=indexTab==='tasks'?desktopMemoMode:indexTab;
    if(spQuery.matches){
      if(!indexed){desktopMemoMode=daily.getMode();indexed=true}
      drawIndex();return;
    }
    if(indexed){indexed=false;daily.setIndexed(false);const selected=layout.page(indexTab);focus=selected.side==='tasks'?'tasks':'memo';if(selected.side==='memo')desktopMemoMode=selected.id;if(daily.getMode()!==desktopMemoMode)daily.setMode(desktopMemoMode)}
    rail.hidden=false;
    const page=layout.page(indexTab), external=page.src?extraPanels.get(page.id):null;
    const width=element.getBoundingClientRect().width;
    const state=globalThis.DuoPlannerLayout.layout(width,focus);
    const showExternal=!!external&&state.collapsed!=='memo';
    if(page.side==='memo')showIndexPage(page);
    if(external)showIndexPage(page);
    daily.setIndexed(true);
    for(const panel of panels)panel.hidden=showExternal&&panel.dataset.side==='memo';
    for(const panel of extraPanels.values()){panel.hidden=!showExternal||panel!==external;panel.inert=panel.hidden}
    for(const button of rail.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.page===page.id));

    if(visible)ensureTaskliner();
    taskliner?.setVisible(visible&&state.collapsed!=='tasks');daily.setVisible(visible&&!external&&state.collapsed!=='memo');
    book.dataset.mode=state.mode;book.dataset.focus=focus;book.style.gridTemplateColumns=state.columns+' 56px';rail.style.gridArea='1/3/2/4';if(external)external.style.visibility='';
    for(const panel of panels){
      const side=panel.dataset.side,collapsed=state.collapsed===side,content=panel.querySelector('.page-content'),band=panel.querySelector('.page-band');
      panel.classList.toggle('collapsed',collapsed);content.inert=collapsed;content.setAttribute('aria-hidden',String(collapsed));band.hidden=!collapsed;band.setAttribute('aria-expanded',String(!collapsed));
    }
  }
  function setFocus(side){
    focus=side==='memo'?'memo':'tasks';try{localStorage.setItem('cockpid.planner.focus.v1',focus)}catch{}draw();
  }
  function switchPage(side){
    if(composing||daily.isComposing()){
      pendingFocus=side;
      const path=root.activeElement?.shadowRoot?.activeElement;path?.blur();
      return;
    }
    setFocus(side);
    const target=side==='memo'?daily.element:taskliner?.element;
    // Focus the page container without opening a keyboard just to switch pages.
    if(target){target.tabIndex=-1;target.focus({preventScroll:true})}
  }
  $('taskBand').onclick=()=>switchPage('tasks');$('memoBand').onclick=()=>switchPage('memo');
  root.addEventListener('compositionstart',()=>{composing=true});
  root.addEventListener('compositionend',()=>{composing=false;if(pendingIndex){const next=pendingIndex;pendingIndex=null;queueMicrotask(()=>switchIndex(next))}if(pendingFocus){const side=pendingFocus;pendingFocus=null;queueMicrotask(()=>switchPage(side))}});
  root.addEventListener('focusin',event=>{
    if(indexed)return;
    const panel=event.composedPath().find(node=>node?.classList?.contains('planner-panel'));
    if(panel&&panels.includes(panel)&&!panel.classList.contains('collapsed')&&focus!==panel.dataset.side)setFocus(panel.dataset.side);
  });
  root.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.key==='Escape'&&!composing&&!event.composedPath().some(node=>/^(TEXTAREA|INPUT|SELECT)$/.test(node?.tagName||'')||node?.isContentEditable))ownerDocument.getElementById('appClose')?.click();
  });
  // Only width participates in layout. Viewport height is handled by the outer app shell.
  new ResizeObserver(draw).observe(element);
  spQuery.addEventListener('change',draw);
  return{element,attachTaskliner(){if(!spQuery.matches||indexTab==='tasks')ensureTaskliner();draw()},setVisible(value){visible=value;draw()},getDailyDate:daily.getDate};
}



