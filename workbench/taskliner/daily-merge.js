(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.TaskLinerDailyMerge=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function fail(message){const error=new Error(message);error.code='TASKLINER_DAILY_CONFLICT';return error}
  function normalize(value){if(Array.isArray(value))return value.map(normalize);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,normalize(value[key])]));return value}
  function same(a,b){return JSON.stringify(normalize(a))===JSON.stringify(normalize(b))}
  function reconcile({base,local,remote,dateKey,codec}){
    if(!codec||typeof codec.validate!=='function')throw new TypeError('daily document codec is required');
    for(const document of [base,local,remote])codec.validate(document,dateKey);
    if(same(local,remote))return{document:remote,source:'same'};
    if(same(remote,base))return{document:local,source:'local'};
    if(same(local,base))return{document:remote,source:'remote'};
    throw fail('GitHubとこの端末の両方で日次タスクが変更されています。どちらの変更も失わないよう自動上書きを止めました。最新を読み直して、必要な変更を反映し直してください。端末の下書きは保持しています。');
  }
  return{reconcile};
});
