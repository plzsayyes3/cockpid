// One local system-text preference, independent of task and note content sizes.
export const SYSTEM_FONT_KEY='cockpid.system-font-scale.v1';
export const SYSTEM_FONT_EVENT='cockpid-system-font-scale-changed';
export function normalizeSystemFont(value){
 const n=Number(value);return value!==null&&value!==''&&Number.isFinite(n)&&n>=70&&n<=140?Math.round(n/5)*5:100;
}
export function readSystemFont(view){try{return normalizeSystemFont(view.localStorage.getItem(SYSTEM_FONT_KEY))}catch{return 100}}
export function observeSystemFont(view,apply){
 apply(readSystemFont(view));
 view.addEventListener(SYSTEM_FONT_EVENT,e=>apply(normalizeSystemFont(e.detail)));
 view.addEventListener('storage',e=>{if(e.key===SYSTEM_FONT_KEY||e.key===null)apply(readSystemFont(view))});
}
export function applySystemFont(element){
 observeSystemFont(element.ownerDocument.defaultView,value=>element.style.setProperty('--cockpid-system-scale',value/100));
}
export function bindSystemFont(input,output){
 const view=input.ownerDocument.defaultView;
 observeSystemFont(view,value=>{input.value=String(value);output.textContent=value+'%'});
 input.addEventListener('input',()=>{const value=normalizeSystemFont(input.value);try{view.localStorage.setItem(SYSTEM_FONT_KEY,String(value))}catch{}view.dispatchEvent(new CustomEvent(SYSTEM_FONT_EVENT,{detail:value}))});
}
