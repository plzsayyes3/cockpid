import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOK_PAPER_KEY,readBookPaper,bookPaperPalette} from './book-paper.mjs';
import {relativeLuminance} from './book-color.mjs';

test('paper preference is independent, accepts only hex and preserves default on reset',()=>{
 assert.equal(readBookPaper({getItem:key=>{assert.equal(key,BOOK_PAPER_KEY);return '#E9EDF3'}}),'#e9edf3');
 assert.equal(readBookPaper({getItem:()=>{throw Error('storage')}}),'');
 assert.equal(bookPaperPalette('bad'),null);
 assert.equal(bookPaperPalette(''),null); // empty means the original theme
});
test('light paper colors remain exact; darker choices are brightened for legibility',()=>{
 const original=bookPaperPalette('#e9edf3');assert.equal(original.paper,'#e9edf3');
 for(const color of ['#ffffff','#000000','#990022','#0033ff','#ffff00','#e9edf3']){
  const p=bookPaperPalette(color);assert.equal(p.raw,color);
  assert.ok(relativeLuminance(p.paper)>=.73);
  assert.ok(relativeLuminance(p.surface)>=relativeLuminance(p.paper));
  assert.ok(relativeLuminance(p.edge)<=relativeLuminance(p.paper));
 }
});
