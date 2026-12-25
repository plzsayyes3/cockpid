import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOK_COLOR_KEY,normalizeBookColor,readBookColor,bookPalette,relativeLuminance} from './book-color.mjs';

test('book color safely accepts only explicit hex colors; missing or invalid retains default',()=>{
 assert.equal(normalizeBookColor('#AB12f0'),'#ab12f0');
 for(const value of [null,'','#abc','red','url(javascript:alert(1))','#123456; color:red'])assert.equal(normalizeBookColor(value),'');
 assert.equal(readBookColor({getItem:key=>{assert.equal(key,BOOK_COLOR_KEY);return '#385a83'}}),'#385a83');
 assert.equal(readBookColor({getItem:()=>{throw Error('private storage')}}),'');
 assert.equal(bookPalette(''),null);
});
test('arbitrary light colors are shaded to readable foreground/button colors and get a soft tint',()=>{
 const contrast=(a,b)=>{const x=relativeLuminance(a),y=relativeLuminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 assert.equal(bookPalette('#385a83').accent,'#385a83');
 for(const selected of ['#ffffff','#ffff00','#ffb9dc','#00ff00','#000000','#385a83']){
  const palette=bookPalette(selected);
  assert.equal(palette.raw,selected);
  assert.ok(contrast(palette.accent,'#ffffff')>=4.5,selected);
  assert.ok(contrast(palette.accent,palette.tint)>=4.5,selected);
 }
});
