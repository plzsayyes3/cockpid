const {test}=require('node:test');
const assert=require('node:assert/strict');
require('./execution-log.js');
const Daily=require('./daily-document.js');
const Merge=require('./daily-merge.js');
const dateKey='2026-12-10';
function fixture(){return Daily.fromMarkdown('- [ ] Task (5m)',dateKey,globalThis.TaskLinerExecutionLog.empty(dateKey)).document}

test('three-way reconciliation keeps the only side that changed',()=>{
  const base=fixture(),local=structuredClone(base),remote=structuredClone(base);
  local.localOnlyField={value:1};
  assert.equal(Merge.reconcile({base,local,remote,dateKey,codec:Daily}).source,'local');
  const remoteChange=structuredClone(base);remoteChange.remoteOnlyField={value:2};
  assert.equal(Merge.reconcile({base,local:base,remote:remoteChange,dateKey,codec:Daily}).document.remoteOnlyField.value,2);
});

test('matching changes are accepted and independent concurrent daily changes stop safely',()=>{
  const base=fixture(),local=structuredClone(base),sameRemote=structuredClone(base);
  local.sharedField='same';sameRemote.sharedField='same';
  assert.equal(Merge.reconcile({base,local,remote:sameRemote,dateKey,codec:Daily}).source,'same');
  const remote=structuredClone(base);remote.remoteField='new';
  assert.throws(()=>Merge.reconcile({base,local,remote,dateKey,codec:Daily}),{code:'TASKLINER_DAILY_CONFLICT'});
  assert.equal(base.remoteField,undefined);
});

test('schema and date validation run before choosing a reconciliation side',()=>{
  const base=fixture(),local=structuredClone(base),remote=structuredClone(base);remote.schemaVersion=9;
  assert.throws(()=>Merge.reconcile({base,local,remote,dateKey,codec:Daily}),{code:'TASKLINER_INVALID_DOCUMENT'});
});
