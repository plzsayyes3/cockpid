import {bindSystemFont} from './system-font.mjs?v=20261225-system-font1';
import {BOOK_NAMES_KEY,BOOK_NAMES_EVENT,BOOK_VIEW_NAMES,readBookNames,normalizeBookNames} from './book-names.mjs?v=20261225-view-names1';
import {BOOK_PAPER_KEY,BOOK_PAPER_EVENT,DEFAULT_BOOK_PAPER,readBookPaper,bookPaperPalette} from './book-paper.mjs?v=20261225-book-paper1';
import {BOOK_COLOR_KEY,BOOK_COLOR_EVENT,DEFAULT_BOOK_COLOR,readBookColor,normalizeBookColor} from './book-color.mjs?v=20261225-book-accent1';
import {BOOK_FONT_KEY,BOOK_FONT_EVENT,BOOK_FONTS,readBookFont,normalizeBookFont} from './book-font.mjs?v=20261224-book-font1';
import {createDailyView} from './daily-view.mjs?v=20261225-system-font1';
import './inbox-store.js';
const inboxSessions=new WeakMap();
function inboxSession(doc){if(inboxSessions.has(doc))return inboxSessions.get(doc);const listeners=new Set(),storage=doc.defaultView.localStorage;
 const store=globalThis.DuoInboxStore.createStore({storage,fetch:globalThis.fetch.bind(globalThis),source:()=>globalThis.COCKPID_SOURCES?.get('inbox')||{repo:'mynotebook',dir:'00_inbox'},token:()=>storage.getItem('zen-note-github-token')||'',onChange:record=>{for(const listener of listeners)listener(record)}});const session={store,listeners};inboxSessions.set(doc,session);return session;}
export function createNotebook(container,{pane='right'}={}){
 const doc=container.ownerDocument,element=doc.createElement('div');element.style.cssText='height:100%;min-height:0';const root=element.attachShadow({mode:'open'});
 root.innerHTML=`<link rel="stylesheet" href="${new URL('./notebook.css?v=20261225-system-font1',import.meta.url)}"><section class="notebook"><main><section id="write" data-design="classic"><header class="write-toolbar"><div class="write-heading"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M5 19l4-1L20 7l-3-3L6 15z M14 7l3 3"/></svg><strong id="writeTitle">Inboxに書く</strong></div><span id="state" role="status">端末に下書き</span></header><div class="write-card"><textarea id="editor" aria-label="Inboxのメモ" placeholder="思いついたことを、ここへ。" spellcheck="false"></textarea><footer class="write-footer"><span id="message" role="status">⌘ / Ctrl + Enter で送信</span><button id="send" type="button"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15 M13 6l6 6-6 6"/></svg><span>Inboxへ送る</span></button></footer></div></section><section id="inbox" hidden><header><strong>Inbox</strong><button id="refresh">更新</button></header><div id="entries"></div><pre id="preview"></pre></section><section id="daily" hidden></section><section id="display" hidden><header><strong>表示調整 · v5</strong><button id="resetLayout" type="button">初期値に戻す</button></header><div class="tune-help">数値をスクリーンショットで共有できます。変更は即時反映・保存されます。</div><label for="bookFont">ブック全体のフォント<select id="bookFont" aria-label="ブック全体のフォント"></select></label><p>フォントを選ぶと左右のページとインデックスに共通で反映します。個別設定を使用すると従来の表示に戻ります。</p><label for="bookSystemFont">システムの文字サイズ <output id="bookSystemFontValue">100%</output><input id="bookSystemFont" type="range" min="70" max="140" step="5" value="100"></label><p>ページタイトル・メニュー・操作部分の文字サイズ。タスク名やメモ本文は変更しません。</p><div class="book-color"><label for="bookColor">ブック全体のメインカラー <output id="bookColorValue"></output></label><div class="book-color-row"><input id="bookColor" type="color" value="#4c6658" aria-label="ブック全体のメインカラー"><button id="resetBookColor" type="button">標準色に戻す</button></div><div id="bookColorPresets" aria-label="おすすめの色"></div><p>好きな色を選べます。文字が読める濃さに自動調整し、変更はこの端末に保存します。</p></div><div class="book-color"><label for="bookPaper">ブック全体の背景色 <output id="bookPaperValue"></output></label><div class="book-color-row"><input id="bookPaper" type="color" value="#fffdf8" aria-label="ブック全体の背景色"><button id="resetBookPaper" type="button">標準色に戻す</button></div><div id="bookPaperPresets" class="book-swatches" aria-label="おすすめの紙色"></div><p id="bookPaperApplied">明るい紙色を自由に選択できます。濃い色は読みやすい明るさに整えます。</p></div><div class="book-view-names"><div class="book-names-heading"><strong>ビューの表示名</strong><button id="resetBookNames" type="button">すべて標準に戻す</button></div><p>空欄は標準の名前。入力後、欄を離れると左右のページタイトルと右端メニューに反映します。</p><div id="bookNamesFields"></div><p id="bookNamesStatus" role="status"></p></div><label>手帳全体の左右位置 <output id="shiftValue"></output><input id="shift" aria-label="手帳全体の左右位置" type="range" min="-120" max="120" step="4"></label><label>右側メニューを下へ <output id="railTopValue"></output><input id="railTop" aria-label="右側メニューを下へ" type="range" min="0" max="400" step="4"></label><label>右端の余白 <output id="insetValue"></output><input id="inset" aria-label="右端の余白" type="range" min="-96" max="96" step="4"></label><p>現在値：<strong id="layoutValues"></strong></p><p>メニューがOSの表示に近づく場合は右端の余白を増やしてください。</p><hr><strong>GitHub接続設定</strong><label for="githubToken">GitHubトークン</label><input id="githubToken" type="password" autocomplete="off" spellcheck="false" placeholder="新しいトークンを入力" style="width:100%;min-width:0;padding:8px"><div style="display:flex;gap:6px;flex-wrap:wrap"><button id="saveToken" type="button">保存・接続確認</button><button id="checkToken" type="button">接続確認</button><button id="deleteToken" type="button">削除</button></div><p id="tokenStatus" role="status"></p></section></main><nav aria-label="右ページの切替"><div class="rail-actions"><button type="button" data-mode="write" aria-label="書く"><span class="rail-icon" aria-hidden="true">✎</span><span class="rail-text">書く</span></button><button type="button" data-mode="inbox" aria-label="Inbox"><span class="rail-icon" aria-hidden="true">☷</span><span class="rail-text">Inbox</span></button><button type="button" data-mode="daily" aria-label="Daily"><span class="rail-icon" aria-hidden="true">▤</span><span class="rail-text">Daily</span></button></div><button type="button" data-mode="display" aria-label="表示調整"><span class="rail-icon" aria-hidden="true">⚙</span><span class="rail-text">調整</span></button></nav></section>`;
 container.append(element);const $=id=>root.getElementById(id),editor=$('editor');let mode='write',daily=null,visible=true,composing=false,pendingMode=null,pendingClear=null,listGeneration=0;
 const designKey='taskliner_design_v1';
 function refreshWriteDesign(value){let design=value;try{if(design===undefined)design=doc.defaultView.localStorage.getItem(designKey)}catch{}$('write').dataset.design=design==='minimal'?'minimal':'classic'}
 refreshWriteDesign();doc.defaultView.addEventListener('cockpid-taskliner-design-changed',event=>refreshWriteDesign(event.detail));doc.defaultView.addEventListener('storage',event=>{if(event.key===designKey||event.key===null)refreshWriteDesign()});
 const {store,listeners}=inboxSession(doc);
 listeners.add(record=>{if(!composing&&editor.value!==record.text){editor.value=record.text;$('state').textContent=record.pending?'未送信':'端末に下書き'}});
 try{editor.value=store.draft().text}catch(error){$('message').textContent=error.message}
 editor.addEventListener('input',()=>{try{store.edit(editor.value);$('state').textContent='端末に下書き'}catch{$('state').textContent='端末保存に失敗・画面を閉じずコピーしてください'}});
 async function send(){if(composing)return;const sentText=editor.value;$('send').disabled=true;try{store.edit(editor.value);$('state').textContent='送信中…';const result=await store.send();if(result.remaining===''){if(composing)pendingClear=sentText;else if(editor.value===sentText)editor.value='';}$('state').textContent='Inboxに保存しました';$('message').textContent='送信済みのメモはInboxで確認できます。'}catch(error){$('state').textContent='未送信';$('message').textContent=error.message}finally{$('send').disabled=false}}
 $('send').onclick=send;editor.addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&!event.isComposing){event.preventDefault();send()}});
 async function loadList(){const generation=++listGeneration;$('entries').textContent='読込中…';$('preview').textContent='';try{const rows=await store.list();if(generation!==listGeneration)return;$('entries').replaceChildren();if(!rows.length)$('entries').textContent='未整理のメモはありません。';for(const row of rows){const button=doc.createElement('button');button.className='entry';button.textContent=row.name.replace('.md','');button.onclick=async()=>{const readGeneration=++listGeneration;$('preview').textContent='読込中…';try{const text=await store.read(row);if(readGeneration===listGeneration)$('preview').textContent=text}catch(error){if(readGeneration===listGeneration)$('preview').textContent=error.message}};$('entries').append(button)}}catch(error){if(generation===listGeneration)$('entries').textContent=error.message}}
 function changeMode(next){if(composing||daily?.isComposing()){pendingMode=next;(root.activeElement?.shadowRoot?.activeElement||root.activeElement)?.blur();return}mode=next;for(const name of ['write','inbox','daily','display'])$(name).hidden=name!==mode;for(const button of root.querySelectorAll('[data-mode]'))button.setAttribute('aria-pressed',String(button.dataset.mode===mode));if(mode==='daily'&&!daily)daily=createDailyView($('daily'),{pane});daily?.setVisible(visible&&mode==='daily');if(mode==='inbox'&&!$('entries').childNodes.length)loadList();if(mode==='display')refreshLayoutControls()}
 for(const button of root.querySelectorAll('[data-mode]'))button.onclick=()=>changeMode(button.dataset.mode);
 root.addEventListener('compositionstart',()=>{composing=true});root.addEventListener('compositionend',()=>{composing=false;if(pendingClear!==null){if(editor.value===pendingClear)editor.value='';pendingClear=null;try{store.edit(editor.value)}catch{}}if(pendingMode){const next=pendingMode;pendingMode=null;queueMicrotask(()=>changeMode(next))}});
 $('refresh').onclick=loadList;
 const tokenKey='zen-note-github-token';
 const tokenStatus=message=>{$('tokenStatus').textContent=message};
 function refreshTokenStatus(){try{tokenStatus(localStorage.getItem(tokenKey)?'登録済み（端末内）':'未登録')}catch{tokenStatus('端末保存を利用できません')}}
 async function verifyToken(save){const input=$('githubToken');const token=save?input.value.trim():localStorage.getItem(tokenKey);if(!token){tokenStatus('トークンを入力してください');return}const buttons=['saveToken','checkToken','deleteToken'].map($);buttons.forEach(b=>b.disabled=true);tokenStatus('接続確認中…');try{for(const repo of ['mynotebook','my-storage-note']){const response=await fetch('https://api.github.com/repos/plzsayyes3/'+repo+'/contents?ref=main',{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token},cache:'no-store'});if(!response.ok){tokenStatus(repo+' 接続失敗（HTTP '+response.status+'）');return}}localStorage.setItem(tokenKey,token);localStorage.setItem('taskliner_github_sync_token_v1',token);if(save)input.value='';globalThis.dispatchEvent(new Event('cockpid-github-token-changed'));tokenStatus(save?'保存・読み取り接続確認済み':'読み取り接続確認済み')}catch{tokenStatus('接続または端末保存に失敗しました')}finally{buttons.forEach(b=>b.disabled=false)}}
 $('saveToken').onclick=()=>verifyToken(true);$('checkToken').onclick=()=>verifyToken(false);$('deleteToken').onclick=()=>{if(!globalThis.confirm('共通GitHubトークンをこの端末から削除しますか？'))return;try{localStorage.removeItem(tokenKey);localStorage.removeItem('taskliner_github_sync_token_v1');globalThis.dispatchEvent(new Event('cockpid-github-token-changed'));$('githubToken').value='';refreshTokenStatus()}catch{tokenStatus('削除に失敗しました')}};refreshTokenStatus();
 bindSystemFont($('bookSystemFont'),$('bookSystemFontValue'));
 const fontControl=$('bookFont');
 for(const family of BOOK_FONTS){const option=doc.createElement('option');option.value=family;option.textContent=family==='individual'?'個別設定を使用':family==='system-ui'?'システム標準':family==='monospace'?'等幅フォント':family;fontControl.append(option)}
 fontControl.value=readBookFont(localStorage);
 fontControl.onchange=()=>{const family=normalizeBookFont(fontControl.value);try{localStorage.setItem(BOOK_FONT_KEY,family)}catch{}doc.defaultView.dispatchEvent(new CustomEvent(BOOK_FONT_EVENT,{detail:family}))};
 doc.defaultView.addEventListener(BOOK_FONT_EVENT,event=>{fontControl.value=normalizeBookFont(event.detail)});
 doc.defaultView.addEventListener('storage',event=>{if(event.key===BOOK_FONT_KEY)fontControl.value=readBookFont(localStorage)});
 const colorControl=$('bookColor'),presetBox=$('bookColorPresets');
 const presets=[['グリーン','#4c6658'],['セピア','#8a6245'],['ネイビー','#385a83'],['ボルドー','#874c59'],['チャコール','#50545b']];
 for(const [name,value] of presets){const button=doc.createElement('button');button.type='button';button.dataset.color=value;button.style.setProperty('--swatch',value);button.setAttribute('aria-label',name);button.title=name;button.onclick=()=>saveBookColor(value);presetBox.append(button)}
 function showBookColor(value=readBookColor(localStorage)){
  const chosen=normalizeBookColor(value);colorControl.value=chosen||DEFAULT_BOOK_COLOR;$('bookColorValue').textContent=chosen||'標準';
  for(const button of presetBox.querySelectorAll('button'))button.setAttribute('aria-pressed',String(chosen===button.dataset.color));
 }
 function saveBookColor(value){
  const chosen=normalizeBookColor(value);try{if(chosen)localStorage.setItem(BOOK_COLOR_KEY,chosen);else localStorage.removeItem(BOOK_COLOR_KEY)}catch{}
  doc.defaultView.dispatchEvent(new CustomEvent(BOOK_COLOR_EVENT,{detail:chosen}));
 }
 colorControl.addEventListener('input',()=>saveBookColor(colorControl.value));colorControl.addEventListener('change',()=>saveBookColor(colorControl.value));$('resetBookColor').onclick=()=>saveBookColor('');
 doc.defaultView.addEventListener(BOOK_COLOR_EVENT,event=>showBookColor(event.detail));
 doc.defaultView.addEventListener('storage',event=>{if(event.key===BOOK_COLOR_KEY||event.key===null)showBookColor()});
 showBookColor();
 const paperControl=$('bookPaper'),paperPresets=$('bookPaperPresets');
 for(const [name,value] of [['ホワイト','#ffffff'],['アイボリー','#fff7e4'],['ウォームグレー','#eae8e3'],['ブルーグレー','#e9edf3'],['セージ','#e9f0e5']]){
  const button=doc.createElement('button');button.type='button';button.dataset.color=value;button.style.setProperty('--swatch',value);button.setAttribute('aria-label',name);button.title=name;button.onclick=()=>saveBookPaper(value);paperPresets.append(button);
 }
 function showBookPaper(value=readBookPaper(localStorage)){
  const chosen=normalizeBookColor(value),palette=bookPaperPalette(chosen);paperControl.value=chosen||DEFAULT_BOOK_PAPER;$('bookPaperValue').textContent=chosen||'標準';
  $('bookPaperApplied').textContent=palette&&palette.paper!==chosen?'適用色：'+palette.paper+'（読みやすい紙色に補正）':'明るい紙色を自由に選択できます。濃い色は読みやすい明るさに整えます。';
  for(const button of paperPresets.querySelectorAll('button'))button.setAttribute('aria-pressed',String(chosen===button.dataset.color));
 }
 function saveBookPaper(value){
  const chosen=normalizeBookColor(value);try{if(chosen)localStorage.setItem(BOOK_PAPER_KEY,chosen);else localStorage.removeItem(BOOK_PAPER_KEY)}catch{}
  doc.defaultView.dispatchEvent(new CustomEvent(BOOK_PAPER_EVENT,{detail:chosen}));
 }
 paperControl.addEventListener('input',()=>saveBookPaper(paperControl.value));paperControl.addEventListener('change',()=>saveBookPaper(paperControl.value));$('resetBookPaper').onclick=()=>saveBookPaper('');
 doc.defaultView.addEventListener(BOOK_PAPER_EVENT,event=>showBookPaper(event.detail));doc.defaultView.addEventListener('storage',event=>{if(event.key===BOOK_PAPER_KEY||event.key===null)showBookPaper()});showBookPaper();
 let currentNames=readBookNames(localStorage);
 const refreshWriteTitle=()=>{$('writeTitle').textContent=currentNames.write||'Inboxに書く';$('writeTitle').title=$('writeTitle').textContent};refreshWriteTitle();
 const nameFields=$('bookNamesFields');
 for(const item of BOOK_VIEW_NAMES){
  const field=doc.createElement('label'),label=doc.createElement('span'),input=doc.createElement('input');
  label.textContent=item.id==='tasks'?'TaskLiner':item.rail;
  input.id='viewName-'+item.id;input.type='text';input.placeholder=item.title;input.maxLength=64;input.spellcheck=false;input.autocomplete='off';input.value=currentNames[item.id]||'';input.dataset.viewId=item.id;input.setAttribute('aria-label',label.textContent+'の表示名');
  input.addEventListener('change',()=>saveBookNames({...readBookNames(localStorage),[item.id]:input.value}));
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();input.blur()}});
  field.append(label,input);nameFields.append(field);
 }
 function showBookNames(value=readBookNames(localStorage)){currentNames=normalizeBookNames(value);refreshWriteTitle();for(const input of nameFields.querySelectorAll('input'))input.value=currentNames[input.dataset.viewId]||''}
 function saveBookNames(value){
  const names=normalizeBookNames(value);try{if(Object.keys(names).length)localStorage.setItem(BOOK_NAMES_KEY,JSON.stringify(names));else localStorage.removeItem(BOOK_NAMES_KEY);$('bookNamesStatus').textContent='端末に保存しました'}catch{$('bookNamesStatus').textContent='端末に保存できませんでした';return}
  doc.defaultView.dispatchEvent(new CustomEvent(BOOK_NAMES_EVENT,{detail:names}));
 }
 $('resetBookNames').onclick=()=>saveBookNames({});
 doc.defaultView.addEventListener(BOOK_NAMES_EVENT,event=>showBookNames(event.detail));
 doc.defaultView.addEventListener('storage',event=>{if(event.key===BOOK_NAMES_KEY||event.key===null)showBookNames()});
 const controls=[
  {id:'shift',key:'cockpid.planner.horizontal-shift.v1',css:'--planner-shift-x',min:-120,max:120},
  {id:'railTop',key:'cockpid.planner.rail-top.v1',css:'--planner-rail-top',max:400},
  {id:'inset',key:'cockpid.planner.right-inset.v1',css:'--planner-extra-right',min:-96,max:96}
 ];
 function clamp(value,max,min=0){const number=Number(value);return Number.isFinite(number)?Math.min(max,Math.max(min,Math.round(number/4)*4)):0}
 function refreshLayoutControls(){for(const control of controls){try{$(control.id).value=String(clamp(localStorage.getItem(control.key),control.max,control.min??0))}catch{}}applyLayout(false)}
 function applyLayout(save=true){
  for(const control of controls){
   const value=clamp($(control.id).value,control.max,control.min??0);
   $(control.id).value=String(value);
   doc.documentElement.style.setProperty(control.css,value+'px');
   $(control.id+'Value').textContent=value+'px';
   if(save)try{localStorage.setItem(control.key,String(value))}catch{}
  }
  $('layoutValues').textContent='左右 '+$('shift').value+'px ／ メニュー下 '+$('railTop').value+'px ／ 右余白 '+$('inset').value+'px';
 }
 for(const control of controls){
  let value=0;try{value=clamp(localStorage.getItem(control.key),control.max,control.min??0)}catch{}
  $(control.id).value=String(value);
  $(control.id).addEventListener('input',()=>{const changed=$(control.id).value;refreshLayoutControls();$(control.id).value=changed;applyLayout();doc.defaultView.dispatchEvent(new Event('planner-calibration-changed'))});
 }
 $('resetLayout').onclick=()=>{for(const control of controls)$(control.id).value='0';applyLayout();doc.defaultView.dispatchEvent(new Event('planner-calibration-changed'))};
 doc.defaultView.addEventListener('planner-calibration-changed',refreshLayoutControls);
 applyLayout();changeMode(mode);
 return{element,getDate:()=>daily?.getDate(),getMode:()=>mode,setMode:changeMode,setIndexed(value){root.querySelector('.notebook').classList.toggle('indexed',value)},isComposing:()=>composing||!!daily?.isComposing(),setVisible(value){visible=value;daily?.setVisible(value&&mode==='daily')}};
}



