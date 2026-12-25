// The paper is independent of the accent and scoped to this book instance.
import {normalizeBookColor,relativeLuminance} from './book-color.mjs?v=20261225-book-accent1';
export const BOOK_PAPER_KEY='cockpid.planner.paper.v1';
export const BOOK_PAPER_EVENT='cockpid-planner-paper-changed';
export const DEFAULT_BOOK_PAPER='#fffdf8';
export function readBookPaper(storage){try{return normalizeBookColor(storage.getItem(BOOK_PAPER_KEY))}catch{return ''}}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex=values=>'#'+values.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
const mix=(color,target,amount)=>hex(rgb(color).map((c,i)=>c*(1-amount)+rgb(target)[i]*amount));
export function bookPaperPalette(value){
 const raw=normalizeBookColor(value);if(!raw)return null;
 let paper=raw;
 // Preserve light choices exactly. Keep the book a readable light-paper
 // theme even if a very dark or highly saturated custom color is selected.
 while(relativeLuminance(paper)<.73)paper=mix(paper,'#ffffff',.10);
 return {raw,paper,surface:mix(paper,'#ffffff',.32),edge:mix(paper,'#37352f',.07),line:mix(paper,'#77736b',.23),muted:'#59574f'};
}
const tokens={paper:'--planner-paper',surface:'--planner-paper-surface',edge:'--planner-paper-edge',line:'--planner-paper-line',muted:'--planner-paper-muted'};
export function applyBookPaper(element,value){
 const palette=bookPaperPalette(value);
 for(const [field,key] of Object.entries(tokens)){
  if(palette)element.style.setProperty(key,palette[field]);else element.style.removeProperty(key);
 }
}
export function applyFrameBookPaper(frame,value,page){
 try{
  const doc=frame.contentDocument;if(!doc?.head||frame.contentWindow.location.origin!==frame.ownerDocument.defaultView.location.origin)return;
  let style=doc.getElementById('cockpid-book-paper-style');const p=bookPaperPalette(value);
  if(!p){style?.remove();return}
  if(!style){style=doc.createElement('style');style.id='cockpid-book-paper-style';doc.head.append(style)}
  let rule=':root{'+Object.entries(tokens).map(([field,key])=>key+':'+p[field]).join(';')+'}';
  if(page==='calendar')rule+=':root{--bg:var(--planner-paper);--paper:var(--planner-paper);--paper-2:var(--planner-paper-surface);--muted:var(--planner-paper-muted)}.week-scroll{background:var(--planner-paper)}body[data-calendar-view="timeline2"] #viewContent,.timeline2-root{--tl-bg:var(--planner-paper);background:var(--planner-paper)}';
  if(page==='ai')rule+=':root{--bg:var(--planner-paper);--surface:var(--planner-paper-surface);--soft:var(--planner-paper-edge);--muted:var(--planner-paper-muted)}';
  if(page==='cards')rule+=':root{--paper:var(--planner-paper);--white:var(--planner-paper-surface);--muted:var(--planner-paper-muted);--line:var(--planner-paper-line)}';
  if(page==='inboxDaily')rule+=':root{--paper:var(--planner-paper-surface);--muted:var(--planner-paper-muted);--line:var(--planner-paper-line)}body{background:var(--planner-paper)}';
  if(style.textContent!==rule)style.textContent=rule;
 }catch{/* unloaded or cross-origin frame */}
}
