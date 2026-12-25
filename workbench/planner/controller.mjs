import {applySystemFont} from './system-font.mjs?v=20261225-system-font1';
import {BOOK_NAMES_KEY,BOOK_NAMES_EVENT,readBookNames,normalizeBookNames,bookViewName} from './book-names.mjs?v=20261225-view-names1';
import {BOOK_PAPER_KEY,BOOK_PAPER_EVENT,readBookPaper,applyBookPaper,applyFrameBookPaper} from './book-paper.mjs?v=20261225-book-paper1';
import {BOOK_COLOR_KEY,BOOK_COLOR_EVENT,readBookColor,normalizeBookColor,applyBookColor,applyFrameBookColor} from './book-color.mjs?v=20261225-book-accent1';
import {BOOK_FONT_KEY,BOOK_FONT_EVENT,readBookFont,normalizeBookFont,applyBookFont,applyFrameBookFont} from './book-font.mjs?v=20261224-book-font1';
import {mount as mountTaskliner} from '../taskliner/controller.mjs?v=20261225-system-font1';
import {createNotebook} from './notebook.mjs?v=20261225-system-font1';
import './layout.js?v=20261224-independent-panes';

let instance;
export function mount(container){
  if(!instance)instance=createPlanner(container.ownerDocument);
  container.replaceChildren(instance.element);
  instance.setVisible(true);return instance;
}
function createPlanner(ownerDocument){
  const element=ownerDocument.createElement('div');element.dataset.planner='native';element.style.cssText='height:100%;min-height:0';
  applySystemFont(element);
  const root=element.attachShadow({mode:'open'}),layout=globalThis.DuoPlannerLayout,view=ownerDocument.defaultView;
  root.innerHTML=`<link rel="stylesheet" href="${new URL('./planner.css?v=20261225-system-font1',import.meta.url)}"><div class="planner independent-panes" aria-label="システム手帳"></div>`;
  const book=root.querySelector('.planner'),spQuery=view.matchMedia('(max-width: '+layout.SP_MAX_WIDTH+'px)'),prefs='cockpid.planner.panes.v2';
  const storage=view.localStorage,make=(tag,cls)=>{const e=ownerDocument.createElement(tag);if(cls)e.className=cls;return e;};
  let viewNames=readBookNames(storage);
  const title=id=>bookViewName(viewNames,id,'title')||layout.page(id).label;
  let state=layout.paneState(),visible=false,composing=false,pendingAction=null,taskliner=null,currentOwner=null,taskVisible=false,mirrorObserver=null,mirrorFrame=0;
  try{
    const saved=storage.getItem(prefs);
    if(saved)state=layout.paneState(JSON.parse(saved));
    else {const old=storage.getItem('cockpid.planner.sp-page.v1'),focus=storage.getItem('cockpid.planner.focus.v1');state=layout.paneState({pages:{left:'tasks',right:old&&old!=='tasks'?old:'write'},focus:old&&old!=='tasks'||focus==='memo'?'right':'left'});}
  }catch{}
  const panes=new Map();let bookFont=readBookFont(storage);
  function refreshBookFont(value=readBookFont(storage)){bookFont=normalizeBookFont(value);applyBookFont(element,bookFont);for(const pane of panes.values())for(const frame of pane.frames.values())applyFrameBookFont(frame,bookFont)}
  refreshBookFont();
  view.addEventListener(BOOK_FONT_EVENT,event=>refreshBookFont(event.detail));
  view.addEventListener('storage',event=>{if(event.key===BOOK_FONT_KEY)refreshBookFont()});
  let bookColor=readBookColor(storage);
  function refreshBookColor(value=readBookColor(storage)){bookColor=normalizeBookColor(value);applyBookColor(element,bookColor);for(const pane of panes.values())for(const [id,frame] of pane.frames)applyFrameBookColor(frame,bookColor,id)}
  refreshBookColor();
  view.addEventListener(BOOK_COLOR_EVENT,event=>refreshBookColor(event.detail));
  view.addEventListener('storage',event=>{if(event.key===BOOK_COLOR_KEY||event.key===null)refreshBookColor()});
  let bookPaper=readBookPaper(storage);
  function refreshBookPaper(value=readBookPaper(storage)){bookPaper=typeof value==='string'?value:'';applyBookPaper(element,bookPaper);for(const pane of panes.values())for(const [id,frame] of pane.frames)applyFrameBookPaper(frame,bookPaper,id)}
  refreshBookPaper();
  view.addEventListener(BOOK_PAPER_EVENT,event=>refreshBookPaper(event.detail));
  view.addEventListener('storage',event=>{if(event.key===BOOK_PAPER_KEY||event.key===null)refreshBookPaper()});


  for(const side of ['left','right']){
    const panel=make('section','planner-panel');panel.dataset.side=side;panel.setAttribute('aria-label',side==='left'?'左ページ':'右ページ');
    const head=make('header','planner-pane-head'),select=make('select','planner-page-title');select.setAttribute('aria-label',side==='left'?'左ページの機能':'右ページの機能');
    for(const page of layout.pages){const option=make('option');option.value=page.id;option.textContent=title(page.id);select.append(option)}
    select.onchange=()=>change(()=>layout.selectPane(state,side,select.value));head.append(select);
    const switchSide=side==='left'?'right':'left',flip=make('button','planner-pane-flip');flip.type='button';flip.textContent=side==='left'?'右頁 ›':'‹ 左頁';flip.setAttribute('aria-label',side==='left'?'右ページへ':'左ページへ');flip.onclick=()=>change(()=>layout.focusPane(state,switchSide));head.append(flip);
    const content=make('div','page-content'),taskHost=make('div','planner-pane-view'),notebookHost=make('div','planner-pane-view'),mirror=make('div','planner-pane-view task-mirror');
    const activate=make('button','task-mirror-activate');activate.type='button';activate.textContent='このページでTaskLinerを操作';activate.onclick=()=>change(()=>layout.focusPane(state,side));
    const mirrorHost=make('div','task-mirror-host'),mirrorRoot=mirrorHost.attachShadow({mode:'open'});mirror.append(activate,mirrorHost);
    content.append(taskHost,mirror,notebookHost);panel.append(head,content);book.append(panel);
    const notebook=createNotebook(notebookHost,{pane:side});notebook.setIndexed(true);notebook.setVisible(false);
    panes.set(side,{panel,head,select,flip,content,taskHost,mirror,mirrorRoot,notebookHost,notebook,frames:new Map()});
    panel.addEventListener('pointerdown',event=>{if(state.focus!==side&&!event.composedPath().some(node=>node===mirror||node===select||node===flip))change(()=>layout.focusPane(state,side));});
    // Focus follows the keyboard, except the read-only mirror which is switched explicitly.
    panel.addEventListener('focusin',event=>{if(state.focus!==side&&!event.composedPath().includes(mirror)&&!event.composedPath().includes(select))change(()=>layout.focusPane(state,side));});
  }
  const rail=make('nav','planner-index');rail.setAttribute('aria-label','手帳のインデックス');const indexButtons=make('div','index-pages');rail.append(indexButtons);
  // One restrained line-icon family, independent of the device's emoji font.
  const glyphs={
    tasks:'M5 5h14v14H5z M8 12l2.5 2.5L16 9',
    calendar:'M4 6h16v14H4z M8 3v6 M16 3v6 M4 10h16 M8 14h2 M14 14h2',
    inboxDaily:'M4 4h11v5 M4 4v16h11v-4 M9 12h12 M17 8l4 4-4 4',
    other:'M5 12h.01 M12 12h.01 M19 12h.01',
    display:'M4 7h16 M4 12h16 M4 17h16 M8 5v4 M16 10v4 M11 15v4',
    write:'M5 19l4-1 11-11-3-3L6 15z M14 7l3 3',
    inbox:'M4 5h16v14H4z M4 13h5l1 3h4l1-3h5',
    daily:'M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5',
    ai:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z',
    cards:'M7 4h13v13H7z M4 7v13h13',
    full:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M20 15v5h-5',
    split:'M4 5h16v14H4z M12 5v14'
  };
  function indexFace(control,id,text){
    const ns='http://www.w3.org/2000/svg',icon=ownerDocument.createElementNS(ns,'svg'),path=ownerDocument.createElementNS(ns,'path');
    icon.setAttribute('class','index-icon');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width',id==='other'?'2.8':'1.6');icon.setAttribute('stroke-linecap','round');icon.setAttribute('stroke-linejoin','round');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
    path.setAttribute('d',glyphs[id]);icon.append(path);
    const label=make('span','index-label');
    paintIndexLabel(label,id,text,!!viewNames[id]);control.append(icon,label);return label;
  }
  function paintIndexLabel(label,id,text,custom){
    label.replaceChildren();label.classList.toggle('custom-name',custom);
    if(!custom&&id==='inboxDaily')label.append('Inbox',make('br'),'→Daily');
    else if(!custom&&id==='ai')label.append('AI',make('br'),'アドバイス');
    else label.textContent=text;
  }
  const other=make('details','planner-other'),otherLabel=make('summary');indexFace(otherLabel,'other','その他');other.append(otherLabel);
  const primary=['tasks','calendar','inboxDaily'];
  function addIndex(page,parent){const button=make('button');button.type='button';button.dataset.page=page.id;const name=bookViewName(viewNames,page.id,'rail')||page.label;button.setAttribute('aria-label',name);button.title=name;indexFace(button,page.id,name);button.onclick=()=>{change(()=>layout.selectPane(state,'right',page.id));other.open=false};parent.append(button)}
  for(const id of primary)addIndex(layout.page(id),indexButtons);indexButtons.append(other);
  for(const page of layout.pages.filter(p=>!primary.includes(p.id)&&p.id!=='display'))addIndex(page,other);
  const fullButton=make('button','planner-full-toggle'),fullLabel=indexFace(fullButton,'full','全面表示');fullButton.type='button';fullButton.onclick=()=>{change(()=>layout.toggleFull(state,spQuery.matches));other.open=false};other.append(fullButton);addIndex(layout.page('display'),rail);book.append(rail);
  function refreshViewNames(value=readBookNames(storage)){
    viewNames=normalizeBookNames(value);
    for(const [side,pane] of panes){
      for(const option of pane.select.options)option.textContent=title(option.value);
      pane.select.title=title(state.pages[side]);
      for(const [id,frame] of pane.frames)frame.title=title(id);
    }
    for(const button of rail.querySelectorAll('[data-page]')){
      const id=button.dataset.page,name=bookViewName(viewNames,id,'rail');
      button.setAttribute('aria-label',name);button.title=name;paintIndexLabel(button.querySelector('.index-label'),id,name,!!viewNames[id]);
    }
  }
  refreshViewNames();view.addEventListener(BOOK_NAMES_EVENT,event=>refreshViewNames(event.detail));
  view.addEventListener('storage',event=>{if(event.key===BOOK_NAMES_KEY||event.key===null)refreshViewNames()});
  function persist(){try{storage.setItem(prefs,JSON.stringify(state))}catch{}}
  function change(action){if(composing||[...panes.values()].some(p=>p.notebook.isComposing())){pendingAction=action;(root.activeElement?.shadowRoot?.activeElement||root.activeElement)?.blur();return}state=action();persist();draw();}
  function external(pane,page){if(!page.src)return null;if(!pane.frames.has(page.id)&&visible){const frame=make('iframe','planner-external-frame');frame.title=title(page.id);frame.addEventListener('load',()=>{applyFrameBookFont(frame,bookFont);applyFrameBookColor(frame,bookColor,page.id);applyFrameBookPaper(frame,bookPaper,page.id)});frame.src=new URL(page.src,import.meta.url).href;pane.content.append(frame);pane.frames.set(page.id,frame)}return pane.frames.get(page.id)||null;}
  function getTaskliner(owner){const host=panes.get(owner).taskHost;
    if(!taskliner){taskliner=mountTaskliner(host,{mode:'planner'});taskVisible=true;}
    else if(taskliner.element.parentNode!==host){host.append(taskliner.element);taskliner.setLayoutMode('planner');}
    currentOwner=owner;
  }
  function syncMirror(){mirrorFrame=0;if(!visible||!taskliner||!currentOwner)return;
    for(const [side,pane] of panes){if(side===currentOwner||pane.mirror.hidden)continue;const target=pane.mirrorRoot;
      const offsets=[...target.querySelectorAll('.tl-scroll,.tl-v2-panel')].map(e=>e.scrollTop);
      const fragment=ownerDocument.createDocumentFragment();for(const child of taskliner.root.childNodes)fragment.append(child.cloneNode(true));
      const shell=make('div','taskliner-copy');shell.inert=true;shell.setAttribute('aria-hidden','true');shell.style.cssText='height:100%;min-height:0;overflow:hidden';shell.append(fragment);
      for(const node of shell.querySelectorAll('dialog,input[type=password]'))node.remove();
      // Read-only repaint: no live handlers, sessions, timers, or network calls in the copy.
      target.replaceChildren(shell);[...target.querySelectorAll('.tl-scroll,.tl-v2-panel')].forEach((e,i)=>{e.scrollTop=offsets[i]||0});
    }
  }
  function scheduleMirror(){if(!mirrorFrame)mirrorFrame=view.requestAnimationFrame(syncMirror)}
  function draw(){
    const mobile=spQuery.matches,shown=layout.visiblePanes(state,mobile),owner=layout.taskOwner(state,mobile),single=shown.length===1,stack=mobile&&!single;
    book.dataset.mode=single?'single':stack?'stack':'spread';book.dataset.focus=state.focus;
    book.style.gridTemplateColumns=single||stack?'minmax(0,1fr) 56px':'minmax(0,1fr) minmax(0,1fr) 56px';
    fullLabel.textContent=single?'2分割表示':'全面表示';fullButton.querySelector('path').setAttribute('d',single?glyphs.split:glyphs.full);fullButton.setAttribute('aria-pressed',String(single));
    for(const [side,pane] of panes){const page=layout.page(state.pages[side]),active=shown.includes(side),selected=active&&visible;
      pane.select.value=page.id;pane.select.title=title(page.id);pane.panel.hidden=!active;pane.panel.inert=!active;pane.panel.dataset.active=String(side===state.focus);pane.flip.hidden=!single;
      const frame=selected?external(pane,page):pane.frames.get(page.id);
      for(const f of pane.frames.values()){f.hidden=f!==frame||!active;f.inert=f.hidden}
      const isNotebook=page.side==='memo';pane.notebookHost.hidden=!isNotebook;pane.notebookHost.inert=!isNotebook||!active;
      if(isNotebook&&selected&&pane.notebook.getMode()!==page.id)pane.notebook.setMode(page.id);
      pane.notebook.setVisible(selected&&isNotebook);
      pane.taskHost.hidden=page.id!=='tasks'||side!==owner;pane.taskHost.inert=pane.taskHost.hidden||!active;
      pane.mirror.hidden=page.id!=='tasks'||side===owner||!active;
    }
    if(visible&&owner)getTaskliner(owner);
    const nextVisible=!!(visible&&owner);if(taskliner&&taskVisible!==nextVisible){taskliner.setVisible(nextVisible);taskVisible=nextVisible;}
    const needsMirror=nextVisible&&[...panes.values()].some(p=>!p.mirror.hidden);
    if(needsMirror){if(!mirrorObserver){mirrorObserver=new MutationObserver(scheduleMirror);mirrorObserver.observe(taskliner.root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','class','data-state']});}scheduleMirror();}
    else if(mirrorObserver){mirrorObserver.disconnect();mirrorObserver=null;}
    other.dataset.current=String(!primary.includes(state.pages.right)&&state.pages.right!=='display');
    for(const button of rail.querySelectorAll('[data-page]'))button.setAttribute('aria-pressed',String(button.dataset.page===state.pages.right));
  }
  root.addEventListener('compositionstart',()=>{composing=true});root.addEventListener('compositionend',()=>{composing=false;if(pendingAction){const action=pendingAction;pendingAction=null;queueMicrotask(()=>change(action))}});
  root.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'&&!composing&&!event.composedPath().some(node=>/^(TEXTAREA|INPUT|SELECT)$/.test(node?.tagName||'')||node?.isContentEditable))ownerDocument.getElementById('appClose')?.click()});
  new ResizeObserver(draw).observe(element);spQuery.addEventListener('change',draw);
  return{element,attachTaskliner:draw,setVisible(value){visible=value;draw()},getDailyDate:()=>panes.get(state.focus).notebook.getDate()};
}
