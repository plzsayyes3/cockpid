// Browser regression test: run with Playwright installed and CHROME_BIN set if needed.
const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined,headless:true,args:['--no-sandbox']});const context=await browser.newContext({viewport:{width:1400,height:900}});await context.route('**/*',route=>{const url=route.request().url();if(!url.startsWith('http://127.0.0.1:8765/'))return route.abort();let path=require('node:path').resolve(__dirname,'../..','.'+new URL(url).pathname);const fs=require('node:fs');if(fs.existsSync(path)&&fs.statSync(path).isDirectory())path=require('node:path').join(path,'index.html');const mime=path.endsWith('.mjs')||path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')?'text/html':undefined;return fs.existsSync(path)&&fs.statSync(path).isFile()?route.fulfill({path,contentType:mime}):route.fulfill({status:404,body:'not found'})});const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
const side=n=>page.locator(`.planner-panel[data-side=${n}]`),select=n=>side(n).locator('.planner-page-title'),date=n=>side(n).locator('[data-daily=native] input[type=date]'),editor=n=>side(n).locator('[data-daily=native] textarea');const check=async()=>{assert.deepEqual(errors,[])};
await page.goto('http://127.0.0.1:8765/workbench/book.html');await select('left').waitFor();assert.equal(await select('left').inputValue(),'tasks');assert.equal(await select('right').inputValue(),'write');
const menu=await page.locator('.index-pages').evaluate(e=>[...e.children].map(c=>c.dataset.page||c.querySelector('summary')?.textContent));assert.deepEqual(menu,['tasks','calendar','inboxDaily','その他']);assert.equal(await page.locator('.planner-index > button').getAttribute('data-page'),'display');await select('right').selectOption('display');const shift=side('right').locator('#shift'),top=side('right').locator('#railTop'),inset=side('right').locator('#inset');await shift.fill('12');await top.fill('20');await inset.fill('-8');assert.deepEqual(await page.evaluate(()=>['--planner-shift-x','--planner-rail-top','--planner-extra-right'].map(k=>document.documentElement.style.getPropertyValue(k))),['12px','20px','-8px']);await side('right').locator('#resetLayout').click();await select('right').selectOption('write');console.log('PASS right rail order and three calibration controls');
// The index is a quiet, consistent line-icon navigation, not filled blocks.
const railDesign=await page.locator('.planner-index').evaluate(e=>{
 const primary=[...e.querySelectorAll('.index-pages > button,.planner-other > summary,.planner-index > button')];
 return primary.map(b=>({icon:b.querySelector('svg')?.getAttribute('stroke'),label:b.textContent.trim(),height:b.getBoundingClientRect().height,fill:getComputedStyle(b).backgroundColor,active:b.getAttribute('aria-pressed'),radius:getComputedStyle(b).borderRadius}));
});
assert.equal(railDesign.length,5);
assert.ok(railDesign.every(b=>b.icon==='currentColor'&&b.height>=44),'each top-level control has a line icon and accessible touch target');
assert.equal(railDesign.find(b=>b.label==='カレンダー').fill,'rgba(0, 0, 0, 0)','unselected controls are not filled blocks');
assert.ok(railDesign.every(b=>!/[✓▦⇢⚙]/.test(b.label)),'labels no longer include symbol text');
await page.locator('.planner-other summary').click();await page.locator('.planner-other button[data-page=daily]').click();
assert.equal(await page.locator('.planner-other').getAttribute('data-current'),'true');
assert.equal(await page.locator('.planner-other').getAttribute('open'),null);
assert.equal(await select('right').inputValue(),'daily');
await select('right').selectOption('write');console.log('PASS consistent quiet line-icon rail, selection and collapsed Other state');
// Rail navigation is always for the right page, regardless of focus or layout.
const railButton=id=>page.locator(`.planner-index button[data-page=${id}]`);
await select('left').selectOption('tasks');
await railButton('calendar').click();
assert.equal(await select('left').inputValue(),'tasks','the rail must never replace the left TaskLiner');
assert.equal(await select('right').inputValue(),'calendar');
await select('left').selectOption('daily');
assert.equal(await railButton('calendar').getAttribute('aria-pressed'),'true','highlight follows the right page, not focus');
await railButton('inboxDaily').click();assert.equal(await select('left').inputValue(),'daily');assert.equal(await select('right').inputValue(),'inboxDaily');
await select('left').selectOption('daily');await page.locator('.planner-other summary').click();await railButton('write').click();
assert.equal(await select('left').inputValue(),'daily');assert.equal(await select('right').inputValue(),'write');
await select('left').selectOption('daily');await railButton('display').click();assert.equal(await select('left').inputValue(),'daily');assert.equal(await select('right').inputValue(),'display');
await select('left').selectOption('tasks');await page.locator('.planner-other summary').click();await page.getByText('全面表示',{exact:true}).click();assert.equal(await side('right').isVisible(),false);
await railButton('calendar').click();assert.equal(await side('right').isVisible(),true);assert.equal(await side('left').isVisible(),false);assert.equal(await select('left').inputValue(),'tasks');assert.equal(await select('right').inputValue(),'calendar');
await page.locator('.planner-other summary').click();await page.getByText('2分割表示',{exact:true}).click();assert.equal(await side('left').isVisible(),true);assert.equal(await select('left').inputValue(),'tasks');
await select('left').selectOption('tasks');await page.setViewportSize({width:390,height:780});await side('right').waitFor({state:'hidden'});
await railButton('tasks').click();assert.equal(await side('right').isVisible(),true);assert.equal(await select('left').inputValue(),'tasks');assert.equal(await select('right').inputValue(),'tasks');
await side('right').getByRole('button',{name:'左ページへ'}).click();assert.equal(await side('left').isVisible(),true);assert.equal(await select('left').inputValue(),'tasks');
await page.setViewportSize({width:1400,height:900});await side('right').waitFor();await select('right').selectOption('write');
console.log('PASS rail always changes right page, preserves manually selected left page, full/split/mobile');

await select('left').selectOption('daily');await select('right').selectOption('daily');await date('left').waitFor();await date('right').waitFor();await date('left').fill('2026-12-22');await date('left').dispatchEvent('change');await date('right').fill('2026-12-23');await date('right').dispatchEvent('change');await editor('left').fill('左ページの下書き');await editor('right').fill('右ページの下書き');assert.equal(await editor('left').inputValue(),'左ページの下書き');assert.equal(await editor('right').inputValue(),'右ページの下書き');console.log('PASS independent Daily dates and input');
const long=Array.from({length:200},(_,i)=>'Line '+i).join('\n');await editor('left').fill(long);await editor('left').evaluate(e=>{e.scrollTop=330;e.dispatchEvent(new Event('scroll'))});const originalScroll=await editor('left').evaluate(e=>e.scrollTop);assert.ok(originalScroll>100);await select('left').selectOption('calendar');await select('left').selectOption('daily');assert.equal(await editor('left').evaluate(e=>e.scrollTop),originalScroll);await page.reload();await editor('left').waitFor();assert.equal(await editor('left').evaluate(e=>e.scrollTop),originalScroll);await editor('left').fill('左ページの下書き');console.log('PASS per-pane scroll retention through switch and reload');
await date('right').fill('2026-12-22');await date('right').dispatchEvent('change');assert.equal(await editor('right').inputValue(),'左ページの下書き');await editor('right').fill('共通の日付');assert.equal(await editor('left').inputValue(),'共通の日付');console.log('PASS shared same-date draft');
await date('right').fill('2026-12-23');await date('right').dispatchEvent('change');await select('left').selectOption('calendar');assert.equal(await side('left').locator('iframe').count(),1);assert.equal(await select('right').inputValue(),'daily');await select('left').selectOption('daily');assert.equal(await date('left').inputValue(),'2026-12-22');assert.equal(await editor('left').inputValue(),'共通の日付');assert.equal(await editor('right').inputValue(),'右ページの下書き');console.log('PASS switching preserves Daily state and external title');
await page.locator('.planner-other summary').click();await page.getByText('全面表示',{exact:true}).click();assert.equal(await side('right').isVisible(),false);await page.reload();await select('left').waitFor();assert.equal(await side('right').isVisible(),false);await page.locator('.planner-other summary').click();await page.getByText('2分割表示',{exact:true}).click();assert.equal(await side('right').isVisible(),true);assert.equal(await date('left').inputValue(),'2026-12-22');assert.equal(await date('right').inputValue(),'2026-12-23');assert.equal(await editor('right').inputValue(),'右ページの下書き');console.log('PASS full/spread and persisted dates/drafts');
await select('left').selectOption('tasks');await select('right').selectOption('tasks');await side('right').locator('[data-taskliner=native]').waitFor();assert.equal(await page.locator('[data-taskliner=native]').count(),1);await side('left').locator('.task-mirror .tl-body').waitFor({state:'attached'});await side('left').getByText('このページでTaskLinerを操作').click();await side('left').locator('[data-taskliner=native]').waitFor();assert.equal(await page.locator('[data-taskliner=native]').count(),1);assert.equal(await side('right').getByText('このページでTaskLinerを操作').isVisible(),true);console.log('PASS dual TaskLiner with one owner and mirror handoff');
await page.setViewportSize({width:390,height:780});await side('right').waitFor({state:'hidden'});assert.equal(await side('left').isVisible(),true);assert.equal(await side('right').isVisible(),false);await side('left').getByRole('button',{name:'右ページへ'}).click();assert.equal(await side('right').isVisible(),true);await page.locator('.planner-other summary').click();await page.getByText('2分割表示',{exact:true}).click();assert.equal(await side('left').isVisible(),true);assert.equal(await side('right').isVisible(),true);assert.equal(await page.locator('[data-taskliner=native]').count(),1);console.log('PASS mobile single / stacked split');
await page.setViewportSize({width:390,height:500});
const railScroll=page.locator('.index-pages');await page.locator('.planner-other summary').click();
const railMetrics=await railScroll.evaluate(e=>{e.scrollLeft=100;e.scrollTop=100;return {width:e.clientWidth,scrollWidth:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight,x:e.scrollLeft,y:e.scrollTop,overflowX:getComputedStyle(e).overflowX,touchAction:getComputedStyle(e).touchAction}});
console.log('Rail metrics',railMetrics);assert.ok(railMetrics.scrollHeight>railMetrics.height&&railMetrics.y>0,'expanded rail must still scroll vertically');assert.equal(railMetrics.scrollWidth,railMetrics.width,'rail labels must fit within the viewport');assert.equal(railMetrics.x,0,'rail must not move horizontally');assert.equal(railMetrics.overflowX,'hidden');assert.match(railMetrics.touchAction,/pan-y/);console.log('PASS vertical-only expanded rail in narrow viewport');
await page.setViewportSize({width:1400,height:900});await select('left').selectOption('tasks');await select('right').selectOption('display');
const systemControl=side('right').locator('#bookSystemFont');
const fontSize=loc=>loc.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
const railLabel=page.locator('.planner-index button[data-page=tasks] .index-label');
const status=side('left').locator('[data-taskliner=native] #tlSaveState');
const baselineSystem=[await fontSize(select('left')),await fontSize(railLabel),await fontSize(status)];
await systemControl.fill('130',{timeout:4000});
assert.deepEqual([await fontSize(select('left')),await fontSize(railLabel),await fontSize(status)],baselineSystem.map(n=>Math.round(n*130)/100));
await select('right').selectOption('write');assert.equal(await fontSize(side('right').locator('#write #editor')),16);assert.equal(await fontSize(side('right').locator('#write #state')),14.3);
await page.reload();await select('right').waitFor();await select('right').selectOption('display');assert.equal(await systemControl.inputValue(),'130');
await systemControl.fill('140');await page.setViewportSize({width:390,height:600});await select('right').waitFor();assert.equal(await railScroll.evaluate(e=>e.scrollWidth),await railScroll.evaluate(e=>e.clientWidth));await page.setViewportSize({width:1400,height:900});await side('left').waitFor();
await side('left').locator('#tlMenuToggle').click();await side('left').locator('#tlSystemFont').fill('90');assert.equal(await systemControl.inputValue(),'90');
await side('left').locator('.tl-menu-close').click();await systemControl.fill('100');
console.log('PASS shared system font size on both page headers and TaskLiner, independent editor, reload and sync controls');
const fontControl=side('right').locator('#bookFont');
const family=locator=>locator.evaluate(e=>getComputedStyle(e).fontFamily);
await fontControl.selectOption('Zen Kurenaido',{timeout:5000});
assert.match(await family(select('left')),/Zen Kurenaido/);
assert.match(await family(page.locator('.index-pages button').first()),/Zen Kurenaido/);
assert.match(await family(side('left').locator('[data-taskliner=native] .tl-body')),/Zen Kurenaido/);
await select('left').selectOption('daily');await select('right').selectOption('write');assert.match(await family(editor('left')),/Zen Kurenaido/);assert.match(await family(side('right').locator('#write #editor')),/Zen Kurenaido/);
await select('left').selectOption('calendar');
await side('left').locator('iframe').waitFor();
await page.waitForFunction(()=>{const frame=document.querySelector('[data-planner]').shadowRoot.querySelector('[data-side=left] iframe');return frame?.contentDocument?.body&&getComputedStyle(frame.contentDocument.body).fontFamily.includes('Zen Kurenaido')});
for(const external of ['inboxDaily','ai','cards']){
 await select('left').selectOption(external);
 await page.waitForFunction(()=>{const frame=[...document.querySelector('[data-planner]').shadowRoot.querySelectorAll('[data-side=left] iframe')].find(e=>!e.hidden);return frame?.contentDocument?.body&&getComputedStyle(frame.contentDocument.body).fontFamily.includes('Zen Kurenaido')});
}
await page.reload();await select('right').waitFor();await select('right').selectOption('display');assert.equal(await side('right').locator('#bookFont').inputValue(),'Zen Kurenaido');
await select('left').selectOption('display');await side('left').locator('#bookFont').selectOption('Noto Serif JP');assert.equal(await side('right').locator('#bookFont').inputValue(),'Noto Serif JP');
await side('right').locator('#bookFont').selectOption('Zen Kurenaido');assert.equal(await side('left').locator('#bookFont').inputValue(),'Zen Kurenaido');
await select('left').selectOption('tasks');assert.match(await family(side('left').locator('[data-taskliner=native] .tl-body')),/Zen Kurenaido/);
await side('right').locator('#bookFont').selectOption('individual');assert.doesNotMatch(await family(side('left').locator('[data-taskliner=native] .tl-body')),/Zen Kurenaido/);
assert.doesNotMatch(await family(select('left')),/Zen Kurenaido/);
console.log('PASS shared book font reaches all pane types and restores individual settings');// A custom book color reaches both sides without mutating TaskLiner settings.
const color=side('right').locator('#bookColor');await color.waitFor({timeout:4000});
await select('left').selectOption('display');await color.fill('#385a83');
assert.equal(await side('left').locator('#bookColor').inputValue(),'#385a83');
const css=(locator,property)=>locator.evaluate((e,key)=>getComputedStyle(e).getPropertyValue(key).trim(),property);
assert.equal(await css(page.locator('.planner-index button[data-page=display]'),'color'),'rgb(56, 90, 131)');
assert.equal(await css(side('right').locator('#shift'),'accent-color'),'rgb(56, 90, 131)');
await select('left').selectOption('write');assert.equal(await css(side('left').locator('#send'),'background-color'),'rgb(56, 90, 131)');
await select('left').selectOption('daily');assert.equal(await css(side('left').locator('.daily-actions button').first(),'background-color'),'rgb(56, 90, 131)');
await select('left').selectOption('tasks');
const body=side('left').locator('[data-taskliner=native] .tl-body');
assert.equal(await css(body,'--accent'),'#385a83');
await side('left').locator('#tlMenuToggle').click();await side('left').locator('#tlDesign').selectOption('minimal');
assert.equal(await css(body,'--accent'),'#385a83');
for(const external of ['calendar','inboxDaily','ai','cards']){
 await select('left').selectOption(external);
 await page.waitForFunction(()=>{const frame=[...document.querySelector('[data-planner]').shadowRoot.querySelectorAll('[data-side=left] iframe')].find(e=>!e.hidden);return frame?.contentDocument?.documentElement&&getComputedStyle(frame.contentDocument.documentElement).getPropertyValue('--planner-accent').trim()==='#385a83'});
}
await page.reload();await select('right').waitFor();assert.equal(await color.inputValue(),'#385a83');
await side('right').locator('#resetBookColor').click();assert.equal(await page.evaluate(()=>localStorage.getItem('cockpid.planner.accent.v1')),null);
await select('left').selectOption('tasks');assert.notEqual(await css(side('left').locator('[data-taskliner=native] .tl-body'),'--accent'),'#385a83');
console.log('PASS custom accent across both panes, both task designs, embedded pages, reload and reset');
// Both settings panels share the paper color, independently of the accent.
const paper=side('right').locator('#bookPaper');await paper.waitFor({timeout:4000});
await select('left').selectOption('display');await color.fill('#385a83');await paper.fill('#e9edf3');
assert.equal(await side('left').locator('#bookPaper').inputValue(),'#e9edf3');
assert.equal(await css(page.locator('.planner-panel[data-side=right]'),'background-color'),'rgb(233, 237, 243)');
await select('left').selectOption('write');assert.equal(await css(side('left').locator('#write'),'background-color'),'rgb(233, 237, 243)');assert.equal(await css(side('left').locator('#send'),'background-color'),'rgb(56, 90, 131)');
await select('left').selectOption('daily');assert.equal(await css(editor('left'),'background-color'),'rgb(233, 237, 243)');
await select('left').selectOption('tasks');assert.equal(await css(side('left').locator('[data-taskliner=native] .tl-body'),'--bg'),'#e9edf3');
await side('left').locator('#tlMenuToggle').click();await side('left').locator('#tlDesign').selectOption('classic');
assert.equal(await css(side('left').locator('[data-taskliner=native] .tl-body'),'--bg'),'#e9edf3');
for(const external of ['calendar','inboxDaily','ai','cards']){
 await select('left').selectOption(external);
 await page.waitForFunction(()=>{const frame=[...document.querySelector('[data-planner]').shadowRoot.querySelectorAll('[data-side=left] iframe')].find(e=>!e.hidden);return frame?.contentDocument?.documentElement&&getComputedStyle(frame.contentDocument.documentElement).getPropertyValue('--planner-paper').trim()==='#e9edf3'});
}
await page.reload();await select('right').waitFor();assert.equal(await paper.inputValue(),'#e9edf3');assert.equal(await color.inputValue(),'#385a83');
await side('right').locator('#resetBookPaper').click();assert.equal(await page.evaluate(()=>localStorage.getItem('cockpid.planner.paper.v1')),null);assert.equal(await color.inputValue(),'#385a83');
assert.notEqual(await css(page.locator('.planner-panel[data-side=right]'),'background-color'),'rgb(233, 237, 243)');
console.log('PASS paper color across both panes, both TaskLiner designs, embedded pages, independent accent, reload & reset');
// Renaming a view changes its title and navigation label, not its underlying ID.
const taskName=side('right').locator('#viewName-tasks');await taskName.waitFor({timeout:4000});
await select('left').selectOption('display');await taskName.fill('Task');await taskName.dispatchEvent('change');
assert.equal(await side('left').locator('#viewName-tasks').inputValue(),'Task');
await side('right').locator('#viewName-write').fill('Memo');await side('right').locator('#viewName-write').dispatchEvent('change');
assert.equal(await select('left').locator('option[value=tasks]').textContent(),'Task');
assert.equal(await select('right').locator('option[value=write]').textContent(),'Memo');
assert.equal(await page.locator('.planner-index button[data-page=tasks]').getAttribute('aria-label'),'Task');
await select('left').selectOption('write');assert.equal(await side('left').locator('#write #editor').isVisible(),true);assert.equal(await select('left').inputValue(),'write');
await select('left').selectOption('tasks');assert.equal(await select('left').getAttribute('title'),'Task');assert.equal(await select('left').inputValue(),'tasks');
await page.reload();await select('right').waitFor();assert.equal(await taskName.inputValue(),'Task');assert.equal(await select('left').inputValue(),'tasks');
await side('right').locator('#viewName-calendar').fill('すごく長いカレンダーの表示タイトル');await side('right').locator('#viewName-calendar').dispatchEvent('change');
await page.setViewportSize({width:390,height:500});await page.locator('.planner-other summary').click();
assert.equal(await railScroll.evaluate(e=>e.scrollWidth),await railScroll.evaluate(e=>e.clientWidth));
await page.setViewportSize({width:1400,height:900});await side('right').locator('#resetBookNames').click();
assert.equal(await select('left').locator('option[value=tasks]').textContent(),'TaskLiner');assert.equal(await page.locator('.planner-index button[data-page=tasks]').getAttribute('aria-label'),'タスク');
assert.equal(await page.evaluate(()=>localStorage.getItem('cockpid.planner.view-names.v1')),null);
console.log('PASS view aliases update both panes, persist, preserve IDs, fit the rail and reset');
// Write follows the TaskLiner appearance while retaining the exact Inbox draft/send behavior.
await select('left').selectOption('tasks');await select('right').selectOption('write');
const write=side('right').locator('#write'),writeEditor=write.locator('#editor');
await write.locator('.write-card').waitFor({timeout:4000});
assert.equal(await write.getAttribute('data-design'),'classic');
assert.equal(await css(write.locator('.write-card'),'border-radius'),'12px');
assert.equal(await css(write.locator('#send span'),'color'),'rgb(255, 255, 255)');
await writeEditor.fill('作業台のテストメモ');
await side('left').locator('#tlMenuToggle').click();await side('left').locator('#tlDesign').selectOption('minimal');
assert.equal(await write.getAttribute('data-design'),'minimal');assert.equal(await writeEditor.inputValue(),'作業台のテストメモ');
assert.equal(await css(write.locator('.write-card'),'box-shadow'),'none');
await select('left').selectOption('write');assert.equal(await side('left').locator('#write #editor').inputValue(),'作業台のテストメモ');
await page.setViewportSize({width:390,height:600});await side('left').locator('#write').waitFor();
assert.ok(await side('left').locator('#send').evaluate(e=>e.getBoundingClientRect().height)>=44);
await page.setViewportSize({width:1400,height:900});
let fixtureWrites=[];
await page.route('https://api.github.com/repos/plzsayyes3/mynotebook/contents/00_inbox/**',route=>{
 const req=route.request();if(req.method()==='GET')return route.fulfill({status:404,contentType:'application/json',body:'{}'});
 if(req.method()==='PUT'){fixtureWrites.push(JSON.parse(req.postData()));return route.fulfill({status:201,contentType:'application/json',body:'{}'})}
 return route.abort();
});
await page.evaluate(()=>localStorage.setItem('zen-note-github-token','fixture-token'));
await side('left').locator('#write #editor').press('Control+Enter');
await side('left').locator('#write #state').filter({hasText:'Inboxに保存しました'}).waitFor({timeout:5000});
assert.equal(fixtureWrites.length,1);assert.equal(Buffer.from(fixtureWrites[0].content,'base64').toString('utf8'),'作業台のテストメモ\n');
assert.equal(await side('left').locator('#write #editor').inputValue(),'');assert.equal(await side('right').locator('#write #editor').inputValue(),'');
console.log('PASS TaskLiner-matched Write classic/minimal, mobile target, shared draft and exact fixture send');
await check();await browser.close();})().catch(e=>{console.error(e);process.exit(1)})
