// Display aliases deliberately do not become route IDs or data keys.
export const BOOK_NAMES_KEY='cockpid.planner.view-names.v1';
export const BOOK_NAMES_EVENT='cockpid-planner-view-names-changed';
export const BOOK_VIEW_NAMES=Object.freeze([
 Object.freeze({id:'tasks',title:'TaskLiner',rail:'タスク'}),
 Object.freeze({id:'calendar',title:'Calendar',rail:'カレンダー'}),
 Object.freeze({id:'inboxDaily',title:'Inbox→Daily',rail:'Inbox→Daily'}),
 Object.freeze({id:'write',title:'書く',rail:'書く'}),
 Object.freeze({id:'inbox',title:'Inbox',rail:'Inbox'}),
 Object.freeze({id:'daily',title:'Daily',rail:'Daily'}),
 Object.freeze({id:'ai',title:'AIアドバイス',rail:'AIアドバイス'}),
 Object.freeze({id:'cards',title:'Cards',rail:'Cards'}),
 Object.freeze({id:'display',title:'調整',rail:'設定'})
]);
export function normalizeBookNames(value){
 const result={};
 for(const {id} of BOOK_VIEW_NAMES){
  const raw=value&&Object.hasOwn(value,id)?value[id]:null;
  if(typeof raw!=='string')continue;
  const clean=Array.from(raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()).slice(0,32).join('').trim();
  if(clean)result[id]=clean;
 }
 return result;
}
export function readBookNames(storage){try{return normalizeBookNames(JSON.parse(storage.getItem(BOOK_NAMES_KEY)||'{}'))}catch{return {}}}
export function bookViewName(names,id,surface='title'){
 const defaults=BOOK_VIEW_NAMES.find(p=>p.id===id);
 return defaults?(normalizeBookNames(names)[id]||defaults[surface==='rail'?'rail':'title']):'';
}
