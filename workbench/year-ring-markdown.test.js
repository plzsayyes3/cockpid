'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const md=require('./year-ring-markdown.js');
const showdown=require('./vendor/showdown-2.1.0.min.js');
const c=md.converter(showdown);
test('Markdown formatting',()=>{const html=c.makeHtml('# 見出し\n\n**太字** と *斜体*\n\n- 項目\n- [x] 完了\n\n> 引用\n\n~~削除~~\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```js\nconst x=1;\n```');for(const pattern of [/<h1/,/<strong>太字/,/<em>斜体/,/<ul>/,/<input[^>]*checkbox/,/<blockquote>/,/<del>削除/,/<table>/,/<pre><code/])assert.match(html,pattern);});
test('links are restricted and relative links resolve at the source note',()=>{const base='https://github.com/plzsayyes3/mynotebook/blob/main/01_Daily/2026-12-14.md';assert.equal(md.safeHref('javascript:alert(1)',base),null);assert.equal(md.safeHref('data:text/html,hi',base),null);assert.equal(md.safeHref('https://user:pass@example.com',base),null);assert.equal(md.safeHref('../99_assets/x.png',base),'https://github.com/plzsayyes3/mynotebook/blob/main/99_assets/x.png');assert.equal(md.safeHref('https://example.com/',base),'https://example.com/');});
test('Obsidian labels readable',()=>{assert.equal(md.wikiLabel('[[abc|別名]] ![[pic.png]]'),'別名 ［添付：pic.png］');});
