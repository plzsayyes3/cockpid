/* Year Rings: Markdown conversion and strict DOM allowlist. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.YearRingMarkdown=factory()})(typeof globalThis!=='undefined'?globalThis:this,function markdownFactory(){
 'use strict';
 const allowed=new Set('P H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE PRE CODE STRONG B EM I DEL S HR BR TABLE THEAD TBODY TFOOT TR TH TD A SPAN DIV KBD MARK SUP SUB'.split(' '));
 const blocked=new Set('SCRIPT STYLE IFRAME FRAME OBJECT EMBED SVG MATH FORM BUTTON SELECT TEXTAREA TEMPLATE LINK META BASE VIDEO AUDIO SOURCE CANVAS NOSCRIPT'.split(' '));
 function converter(showdown){return new showdown.Converter({tables:true,tasklists:true,strikethrough:true,ghCodeBlocks:true,simpleLineBreaks:true,literalMidWordUnderscores:true,ghCompatibleHeaderId:true,openLinksInNewWindow:false});}
 function safeHref(raw,base){
  if(!raw||/[\u0000-\u001f\u007f]/.test(raw))return null;
  try{const url=new URL(raw,base);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null}catch(_){return null}
 }
 function wikiLabel(text){return text.replace(/(!?)\[\[([^\]\n]+)\]\]/g,(_,embed,target)=>{const parts=target.split('|');const label=parts.length>1?parts.at(-1):parts[0];return embed?'［添付：'+label+'］':label})}
 function render(doc,html,base){
  const template=doc.createElement('template');template.innerHTML=html;
  const output=doc.createDocumentFragment();
  function copy(node,parent,literal=false){
   if(node.nodeType===3){parent.append(doc.createTextNode(literal?node.nodeValue:wikiLabel(node.nodeValue)));return}
   if(node.nodeType!==1)return;
   const tag=node.tagName.toUpperCase();if(blocked.has(tag))return;
   if(tag==='IMG'){
    const alt=node.getAttribute('alt')||'画像',url=safeHref(node.getAttribute('src'),base);
    const label='［画像：'+alt+'］';
    if(url){const a=doc.createElement('a');a.className='yr-md-attachment';a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=label;parent.append(a)}
    else parent.append(doc.createTextNode(label));return
   }
   if(tag==='INPUT'){
    if(node.getAttribute('type')?.toLowerCase()==='checkbox'){const input=doc.createElement('input');input.type='checkbox';input.disabled=true;input.checked=node.hasAttribute('checked');input.setAttribute('aria-label',input.checked?'完了':'未完了');parent.append(input)}return
   }
   if(!allowed.has(tag)){for(const child of node.childNodes)copy(child,parent,literal);return}
   const e=doc.createElement(tag.toLowerCase());
   if(tag==='A'){const url=safeHref(node.getAttribute('href'),base);if(url){e.href=url;e.target='_blank';e.rel='noopener noreferrer'}}
   if(tag==='OL'){const start=node.getAttribute('start');if(start&&/^\d{1,7}$/.test(start))e.start=Number(start)}
   for(const child of node.childNodes)copy(child,e,literal||tag==='PRE'||tag==='CODE');
   parent.append(e)
  }
  for(const node of template.content.childNodes)copy(node,output);
  return output
 }
 return {converter,safeHref,wikiLabel,render}
});
