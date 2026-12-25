// A device-local, book-only accent preference. Empty means the original colors.
export const BOOK_COLOR_KEY='cockpid.planner.accent.v1';
export const BOOK_COLOR_EVENT='cockpid-planner-accent-changed';
export const DEFAULT_BOOK_COLOR='#4c6658';
export const normalizeBookColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():'';
export function readBookColor(storage){try{return normalizeBookColor(storage.getItem(BOOK_COLOR_KEY))}catch{return ''}}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex=values=>'#'+values.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
export function relativeLuminance(value){
 const [r,g,b]=rgb(value).map(n=>{const c=n/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
 return .2126*r+.7152*g+.0722*b;
}
export function bookPalette(value){
 const raw=normalizeBookColor(value);if(!raw)return null;
 const original=rgb(raw);let shade=original,accent=raw;
 // Keep light choices visibly related to the chosen hue but legible on white
 // buttons and the softly tinted index.
 while(relativeLuminance(accent)>.15){shade=shade.map(c=>Math.floor(c*.93));accent=hex(shade)}
 const tint=hex(original.map((c,i)=>.13*c+.87*[255,253,248][i]));
 return {raw,accent,tint};
}
export function applyBookColor(element,value){
 const palette=bookPalette(value);
 for(const [key,field] of [['--planner-accent','accent'],['--planner-accent-tint','tint'],['--planner-accent-raw','raw']]){
  if(palette)element.style.setProperty(key,palette[field]);else element.style.removeProperty(key);
 }
}
export function applyFrameBookColor(frame,value,page){
 try{
  const doc=frame.contentDocument;if(!doc?.head||frame.contentWindow.location.origin!==frame.ownerDocument.defaultView.location.origin)return;
  let style=doc.getElementById('cockpid-book-accent-style');const p=bookPalette(value);
  if(!p){style?.remove();return}
  if(!style){style=doc.createElement('style');style.id='cockpid-book-accent-style';doc.head.append(style)}
  let rule=':root{--planner-accent:'+p.accent+';--planner-accent-tint:'+p.tint+';accent-color:var(--planner-accent)}';
  // Theme only interface accents, not event categories, warnings or status colors.
  if(page==='cards'||page==='inboxDaily')rule+=':root{--accent:var(--planner-accent)}';
  if(page==='calendar')rule+='.view-tab.active{color:var(--planner-accent);background:var(--planner-accent-tint)}.btn.primary{background:var(--planner-accent);color:white}';
  if(page==='ai')rule+='.mail-item.unread::after{background:var(--planner-accent)}.thought-paper-card .thought-paper-kicker,.thought-paper-card button:hover{color:var(--planner-accent);border-color:var(--planner-accent)}';
  if(style.textContent!==rule)style.textContent=rule;
 }catch{/* unloaded or cross-origin frame */}
}
