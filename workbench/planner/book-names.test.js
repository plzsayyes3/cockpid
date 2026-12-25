import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOK_NAMES_KEY,normalizeBookNames,readBookNames,bookViewName} from './book-names.mjs';
test('view aliases only affect display, not allowed feature identifiers',()=>{
 assert.deepEqual(normalizeBookNames({tasks:' Task ',write:'Memo',calendar:'',unknown:'No',daily:null}),{tasks:'Task',write:'Memo'});
 assert.equal(bookViewName({tasks:'Task'},'tasks','title'),'Task');
 assert.equal(bookViewName({},'tasks','title'),'TaskLiner');
 assert.equal(bookViewName({},'tasks','rail'),'タスク');
 assert.equal(bookViewName({},'display','rail'),'設定');
});
test('name fields trim, reject controls, limit long labels and recover invalid preferences',()=>{
 assert.equal(normalizeBookNames({write:'a\n b'}).write,'a b');
 assert.equal(Array.from(normalizeBookNames({daily:'長'.repeat(60)}).daily).length,32);
 assert.deepEqual(readBookNames({getItem:()=>'{bad'}),{});
 assert.deepEqual(readBookNames({getItem:key=>{assert.equal(key,BOOK_NAMES_KEY);return '{"write":"Memo"}'}}),{write:'Memo'});
});
