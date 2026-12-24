// Book-only preference; never overwrite standalone TaskLiner font settings.
export const BOOK_FONT_KEY='cockpid.planner.font-family.v1';
export const BOOK_FONT_EVENT='cockpid-planner-font-changed';
export const BOOK_FONTS=Object.freeze(['individual','system-ui','Noto Sans JP','BIZ UDPGothic','Zen Kaku Gothic New','M PLUS 1','Noto Serif JP','Shippori Mincho','monospace','Zen Kurenaido']);
export const normalizeBookFont=value=>BOOK_FONTS.includes(value)?value:'individual';
export function readBookFont(storage){try{return normalizeBookFont(storage.getItem(BOOK_FONT_KEY))}catch{return 'individual'}}
export function bookFontCSS(value){
  const family=normalizeBookFont(value);
  if(family==='individual')return '';
  if(family==='system-ui'||family==='monospace')return family;
  return '"'+family+'", '+(/Serif|Mincho/.test(family)?'serif':'sans-serif');
}
export function fontURL(value){
  const family=normalizeBookFont(value);
  return ['individual','system-ui','monospace'].includes(family)?'':'https://fonts.googleapis.com/css2?family='+encodeURIComponent(family).replace(/%20/g,'+')+'&display=swap';
}
export function syncFontLink(doc,value){
  const url=fontURL(value);let link=doc.getElementById('cockpid-book-font-link');
  if(!url){link?.remove();return}
  if(!link){link=doc.createElement('link');link.id='cockpid-book-font-link';link.rel='stylesheet';doc.head.append(link)}
  if(link.getAttribute('href')!==url)link.href=url;
}
export function applyBookFont(element,value){
  const css=bookFontCSS(value);
  if(css)element.style.setProperty('--planner-font-family',css);else element.style.removeProperty('--planner-font-family');
  syncFontLink(element.ownerDocument,value);
}
export function applyFrameBookFont(frame,value){
  // Only our embedded same-origin pages are affected. Never style a foreign navigation.
  try{
    const doc=frame.contentDocument;
    if(!doc?.head||frame.contentWindow.location.origin!==frame.ownerDocument.defaultView.location.origin)return;
    let style=doc.getElementById('cockpid-book-font-style');
    const css=bookFontCSS(value);
    if(!css){style?.remove();syncFontLink(doc,'individual');return}
    if(!style){style=doc.createElement('style');style.id='cockpid-book-font-style';doc.head.append(style)}
    const rule='body,body :where(button,input,select,textarea,summary,article,section,header,footer,main,nav,div,span,p,a,td,th,label,h1,h2,h3,h4,h5,h6,li,strong,em,small,b,output,time):not(:where(svg,svg *,pre,pre *,code,code *,[class*="icon"],[class*="Icon"],[aria-hidden="true"])){font-family:'+css+' !important}';
    if(style.textContent!==rule)style.textContent=rule;
    syncFontLink(doc,value);
  }catch{/* a cross-origin or unloaded frame has no accessible document */}
}
