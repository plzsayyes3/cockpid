import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOK_FONT_KEY,BOOK_FONTS,normalizeBookFont,readBookFont,bookFontCSS,fontURL} from './book-font.mjs';

test('book prefers individual settings on missing or invalid saved choice',()=>{
  assert.equal(readBookFont({getItem:key=>{assert.equal(key,BOOK_FONT_KEY);return null}}),'individual');
  assert.equal(readBookFont({getItem:()=>{throw Error('unavailable')}}),'individual');
  assert.equal(normalizeBookFont('invalid; color: red'),'individual');
  assert.equal(bookFontCSS('invalid; color: red'),'');
  assert.equal(fontURL('individual'),'');
});

test('book accepts the existing font choices, uses safe font stacks and only requests selected web fonts',()=>{
  for(const value of BOOK_FONTS)assert.equal(normalizeBookFont(value),value);
  assert.equal(bookFontCSS('Zen Kurenaido'),'"Zen Kurenaido", sans-serif');
  assert.equal(bookFontCSS('Noto Serif JP'),'"Noto Serif JP", serif');
  assert.equal(bookFontCSS('monospace'),'monospace');
  assert.equal(fontURL('system-ui'),'');
  assert.equal(fontURL('monospace'),'');
  assert.equal(fontURL('Zen Kurenaido'),'https://fonts.googleapis.com/css2?family=Zen+Kurenaido&display=swap');
});
