/* PREJOB release browser regression checks. Tests only local release fixtures, no live sites. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium,webkit}=require('playwright');
const releases=path.resolve(__dirname,'../releases');
const reports=path.resolve(__dirname,'../artifacts/team-browser');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.png':'image/png','.webmanifest':'application/manifest+json'};
async function fixture(pageName){
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   const name=url.pathname==='/'||url.pathname==='/index.html'?pageName:path.basename(url.pathname);
   if(name!==pageName&&!/^rp-60-v[12]-[\w.-]+$/.test(name)){res.writeHead(404);res.end();return}
   const data=await fs.readFile(path.join(releases,name));
   res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);
  }catch{res.writeHead(404);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {server,url:'http://127.0.0.1:'+server.address().port+'/'};
}
async function instrument(ctx){
 await ctx.addInitScript(()=>{
  window.__testAudio=[];window.__testCsp=[];
  const native=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(...args){
    window.__testAudio.push({event:'play',id:this.id,hash:location.hash});
    return native.apply(this,args);
  };
  document.addEventListener('playing',e=>{if(e.target instanceof HTMLMediaElement)window.__testAudio.push({event:'playing',id:e.target.id})},true);
  document.addEventListener('securitypolicyviolation',e=>window.__testCsp.push({directive:e.violatedDirective,blocked:e.blockedURI}));
 });
}
async function audioCount(page){return page.evaluate(()=>window.__testAudio.filter(x=>x.event==='play').length)}
async function waitForPlayback(page){
 const deadline=Date.now()+5000;
 while(Date.now()<deadline){
  if(await page.evaluate(()=>window.__testAudio.some(x=>x.event==='playing')))return;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.fail('User-activated Morse did not produce native playing event');
}
async function snapshot(page,name){await page.screenshot({path:path.join(reports,name+'.png'),fullPage:true,animations:'disabled'})}
async function click(locator,mobile){if(mobile)await locator.tap();else await locator.click()}
async function testACP(browser,{name,mobile,viewport},url){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  // Principiul Brâncuși: retain section meaning, remove decorative numbering, concise hero, RO/EN.
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const brancusiACP={
   ro:{'10x':'Conectăm expertiza, educația și economia în proiecte utile societății.','14x':'Identitate instituțională','20x':'Direcții propuse','36x':'Proiect strategic ACP','48x':'Contact și cooperare'},
   en:{'10x':'We bring expertise, education and the economy together in projects that benefit society.','14x':'Who we are','20x':'Proposed areas of work','36x':'ACP strategic project','48x':'Contact and cooperation'}
  };
  for(const lng of ['ro','en','ro']){
   await click(page.locator('button[data-lang="'+lng+'"]'),mobile);
   for(const [id,value] of Object.entries(brancusiACP[lng])){
    const element=page.locator('[data-i18n-id="'+id+'"]');
    assert.equal(await element.count(),1);
    assert.equal((await element.textContent()).trim(),value);
    assert.equal(await element.isVisible(),true);
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'ACP homepage overflow');
   assert.equal(await page.locator('#acasa .hero-actions a').count(),4,'Keep all four hero destinations');
   assert.equal(await page.locator('#acasa .hero-actions a[href*="radar"]').count(),1);
  }
  await snapshot(page,name+'-brancusi-acp-home');
  console.log('PASS '+name+' Principiul Brancusi ACP homepage RO/EN, retained destinations, no overflow');
  // 27 December 2026: holiday archive, isolated from automatic social redistribution.
  await page.goto(url+'#actualitate-acp',{waitUntil:'domcontentloaded'});
  const greeting=page.locator('#felicitare-craciun-2026');
  await greeting.waitFor({state:'visible'});
  const card=greeting.locator('img');
  await card.scrollIntoViewIfNeeded();
  await card.evaluate(e=>e.decode());
  assert.equal(await card.evaluate(e=>e.naturalWidth),1565);
  assert.equal(await card.evaluate(e=>e.naturalHeight),1005);
  assert.equal(await card.getAttribute('loading'),'lazy');
  assert.equal(await card.getAttribute('width'),'1565');
  assert.equal(await card.getAttribute('height'),'1005');
  assert.equal(await greeting.locator('time').getAttribute('datetime'),'2026-12-27');
  assert.equal(await greeting.getAttribute('data-acp-publication-id'),null);
  assert.equal(await page.locator('#actualitate-acp article.actualitate-article[data-acp-publication-id="2026-12-18-acp-pas-cu-pas"]').count(),1);
  for(const [lng,title,date,message,body,alt] of [
    ['ro','Crăciun fericit!','27 decembrie 2026','Caută să fii un om bun.','Asociația de Consultanță PREJOB vă dorește sărbători cu pace, sănătate și bucurie alături de cei dragi.',/Caută să fii un om bun/],
    ['en','Merry Christmas!','27 December 2026','Strive to be a good person.','The PREJOB Consultancy Association wishes you a festive season filled with peace, health and joy with your loved ones.',/Merry Christmas! Strive to be a good person/],
    ['ro','Crăciun fericit!','27 decembrie 2026','Caută să fii un om bun.','Asociația de Consultanță PREJOB vă dorește sărbători cu pace, sănătate și bucurie alături de cei dragi.',/Caută să fii un om bun/]
  ]){
    await click(page.locator('button[data-lang="'+lng+'"]'),mobile);
    assert.equal(await greeting.locator('h3').innerText(),title);
    assert.equal(await greeting.locator('time').innerText(),date);
    assert.equal(await greeting.locator('[data-i18n-id="acp-xmas-2026-message"]').innerText(),message);
    assert.equal(await greeting.locator('[data-i18n-id="acp-xmas-2026-body"]').innerText(),body);
    assert.match(await card.getAttribute('alt'),alt);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'holiday archive overflow');
    assert.ok(await card.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&Math.abs(r.width/r.height-1565/1005)<.01}));
  }
  await page.evaluate(()=>scrollTo(0,0)); await page.screenshot({path:path.join(reports,name+'-acp-christmas-2026.png'),animations:'disabled'});
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
  console.log('PASS '+name+' ACP Christmas 2026 archive RO/EN/RO, image dimensions, alt, no overflow, no CSP violations, existing editorial article preserved');
  // 31 December 2026: New Year greeting, same holiday archive, no social marker.
  const newYear=page.locator('#felicitare-anul-nou-2027');
  await newYear.waitFor({state:'visible'});
  assert.equal(await page.locator('#actualitate-acp article').first().getAttribute('id'),'felicitare-anul-nou-2027');
  const newYearCard=newYear.locator('img');
  await newYearCard.scrollIntoViewIfNeeded();
  await newYearCard.evaluate(e=>e.decode());
  assert.equal(await newYearCard.evaluate(e=>e.naturalWidth),1565);
  assert.equal(await newYearCard.evaluate(e=>e.naturalHeight),1005);
  assert.equal(await newYearCard.getAttribute('loading'),'lazy');
  assert.equal(await newYearCard.getAttribute('width'),'1565');
  assert.equal(await newYearCard.getAttribute('height'),'1005');
  assert.equal(await newYear.locator('time').getAttribute('datetime'),'2026-12-31');
  assert.equal(await newYear.getAttribute('data-acp-publication-id'),null);
  assert.equal(await newYear.evaluate(e=>e.classList.contains('actualitate-article')),false);
  for(const lng of ['ro','en','ro']){
    await click(page.locator('button[data-lang="'+lng+'"]'),mobile);
    const expected={"ro":["31 decembrie 2026","La mulți ani 2027!","Să ai mereu încredere în tine.","Asociația de Consultanță PREJOB vă dorește un an nou cu sănătate, bucurie și împliniri."],"en":["31 December 2026","Happy New Year 2027!","May you always believe in yourself.","The PREJOB Consultancy Association wishes you a new year filled with health, joy and fulfilment."]}[lng];
    const expectedAlt={"ro":"Felicitarea originală ACP PREJOB, cu textul: La mulți ani 2027! Să ai mereu încredere în tine.","en":"Original ACP PREJOB greeting card in Romanian: Happy New Year 2027! May you always believe in yourself."}[lng];
    assert.equal(await newYear.locator('time').innerText(),expected[0]);
    assert.equal(await newYear.locator('h3').innerText(),expected[1]);
    assert.equal(await newYear.locator('[data-i18n-id="acp-newyear-2027-message"]').innerText(),expected[2]);
    assert.equal(await newYear.locator('[data-i18n-id="acp-newyear-2027-body"]').innerText(),expected[3]);
    assert.equal(await newYearCard.getAttribute('alt'),expectedAlt);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'New Year archive overflow');
    assert.ok(await newYearCard.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&Math.abs(r.width/r.height-1565/1005)<.01}));
  }
  await newYearCard.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(reports,name+'-acp-newyear-2027.png'),animations:'disabled'});
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
  console.log('PASS '+name+' ACP New Year 2027 archive RO/EN/RO, image dimensions, alt, chronological position, no social marker or overflow');
  await page.goto(url+'#echipa',{waitUntil:'domcontentloaded'});
  await page.locator('#echipa').waitFor({state:'visible'});
  const buttons=page.locator('#echipa [data-operation-dialog]');
  assert.deepEqual(await buttons.allTextContents(),['Descoperă Solon →','Descoperă Argus →','Descoperă Alira →']);
  const layout=await page.locator('#echipa').evaluate(s=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
   return {top:[...s.querySelectorAll('.operation-grid .operation-member')].map(rect),
    bottom:[...s.querySelectorAll('.operation-secondary-grid .operation-member')].map(rect),
    alt:[...s.querySelectorAll('.operation-secondary-grid img')].map(e=>e.alt),
    loaded:[...s.querySelectorAll('.operation-secondary-grid img, .operation-sculpture-argus')].map(e=>({src:e.getAttribute('src').slice(0,20),w:e.naturalWidth})),
    scroll:document.documentElement.scrollWidth, viewport:innerWidth};
  });
  assert.equal(layout.top.length,3);assert.equal(layout.bottom.length,4);
  assert.deepEqual(layout.alt,['Adrian','Tricou polo PREJOB, față – PREJOB în cod Morse','Tricou polo PREJOB, spate – alfabetul Morse','Șapcă neagră PREJOB – cod Morse']);
  assert.ok(layout.scroll<=layout.viewport+1,JSON.stringify(layout));
  if(!mobile){
   assert.ok(layout.top.every(r=>Math.abs(r.y-layout.top[0].y)<2));
   assert.ok(layout.bottom.every(r=>Math.abs(r.y-layout.bottom[0].y)<2));
   assert.ok(layout.bottom[0].y>=layout.top[0].y+layout.top[0].h);
   assert.ok(layout.bottom.every(r=>Math.abs(r.w-layout.bottom[0].w)<2));
  } else {
   assert.ok(layout.top[1].y>layout.top[0].y&&layout.top[2].y>layout.top[1].y);
   assert.ok(layout.bottom[2].y>layout.bottom[0].y);
  }
  for(const image of await page.locator('#echipa img').all()){
   await image.scrollIntoViewIfNeeded();
   await image.evaluate(e=>e.decode());
   assert.ok(await image.evaluate(e=>e.naturalWidth>0));
  }
  await page.evaluate(()=>scrollTo(0,0)); await snapshot(page,name+'-team');
  assert.equal(await audioCount(page),0,'fresh user must be silent');
  const sound=page.locator('#prejob-sound-toggle');assert.equal(await sound.getAttribute('aria-pressed'),'false');
  await click(sound,mobile);
  assert.equal(await sound.getAttribute('aria-pressed'),'true');
  await waitForPlayback(page);
  assert.equal(await audioCount(page),1);
  for(const agent of ['solon','argus','alira']){
   const trigger=page.locator('[data-operation-dialog="operation-dialog-'+agent+'"]');
   assert.equal(await trigger.getAttribute('aria-haspopup'),'dialog');
   await click(trigger,mobile);
   // No audio-dependent waiting: showModal is synchronous in the activated handler.
   const dlg=page.locator('#operation-dialog-'+agent);
   assert.equal(await dlg.evaluate(e=>e.open),true);
   assert.equal(await audioCount(page),1);
   assert.equal(await dlg.locator('h3').innerText(),agent.toUpperCase());
   assert.equal(await dlg.locator('h4').count(),4);
   const text=await dlg.innerText();
   assert.match(text,/Faza 0/);
   if(agent==='argus'){assert.match(text,/ARGUS SHIELD/);assert.match(text,/PRE-DPO AI/);assert.match(text,/fără a-l substitui/);assert.match(text,/Integritatea nu se declară/);await snapshot(page,name+'-argus')}
   if(agent==='alira'){assert.doesNotMatch(text,/empati(c|e)/i);assert.match(text,/A ghida nu înseamnă a decide/)}
   if(!mobile&&agent==='solon') await page.keyboard.press('Escape');
   else await click(dlg.locator('.operation-close'),mobile);
   assert.equal(await dlg.evaluate(e=>e.open),false);
   if(!mobile)assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);
  }
  const en=page.locator('button[data-lang="en"]');await click(en,mobile);
  assert.deepEqual(await buttons.allTextContents(),['Discover Solon →','Discover Argus →','Discover Alira →']);
  assert.equal(await audioCount(page),1);
  await click(page.locator('[data-operation-dialog="operation-dialog-argus"]'),mobile);
  assert.match(await page.locator('#operation-dialog-argus').innerText(),/without replacing them/);
  await click(page.locator('#operation-dialog-argus .operation-close'),mobile);
  await click(page.locator('button[data-lang="ro"]'),mobile);
  assert.equal(await audioCount(page),1);
  await click(sound,mobile);assert.equal(await sound.getAttribute('aria-pressed'),'false');
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#echipa').waitFor({state:'visible'});
  assert.equal(await sound.getAttribute('aria-pressed'),'false');assert.equal(await audioCount(page),0);
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
  console.log('PASS '+name+' ACP three profiles, desktop/mobile layout, actual media playback, keyboard/touch, RO/EN, mute persistence, CSP');
  console.log('LAYOUT '+name+' '+JSON.stringify(layout));
 } finally {await ctx.close()}
}
async function testRadar(browser,{name,mobile,viewport},url){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage();const errors=[],unexpectedRequests=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{const u=req.url();if(!u.startsWith('data:')&&!u.startsWith('blob:')&&(!u.startsWith(url)||req.method()!=='GET'||new URL(u).search))unexpectedRequests.push({url:u,method:req.method()})});
 const storageSnapshot=()=>page.evaluate(()=>({local:Object.fromEntries(Object.entries(localStorage)),session:Object.fromEntries(Object.entries(sessionStorage)),cookie:document.cookie}));

 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  // Principiul Brâncuși: no demonstration subtitle; composer and original modules remain.
  for(const lng of ['ro','en','ro']){
   await click(page.locator('button[data-lang="'+lng+'"]'),mobile);
   const scope=page.locator('#acasa [data-i18n="11"]');
   assert.equal(await scope.count(),0);
   assert.doesNotMatch(await page.locator('#acasa').innerText(),/Demonstrație · electrician în București|Demo · electrician in Bucharest/);
   assert.equal(await page.locator('#dialog-home textarea').isVisible(),true);
   assert.ok(await page.locator('#dialog-home textarea').getAttribute('aria-label'));
   assert.deepEqual(await page.locator('#acasa a.choice').evaluateAll(a=>a.map(e=>e.getAttribute('href'))),['#cariera','#student','#parinte']);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'RADAR homepage overflow');
  }
  await snapshot(page,name+'-brancusi-radar-home');
  console.log('PASS '+name+' Principiul Brancusi RADAR subtitle removed RO/EN, composer and ordered modules, no overflow');
  assert.equal(await page.locator('#acasa #wipe-tab,#acasa #wipe-hint,#acasa .wipe-line').count(),0);
  assert.doesNotMatch(await page.locator('#acasa').innerText(),/Fără date personale|10 minute de inactivitate|Șterge tot/);

  const sound=page.locator('#prejob-sound-toggle');await sound.waitFor({state:'visible'});
  assert.equal(await sound.getAttribute('aria-pressed'),'false');assert.equal(await audioCount(page),0);
  await click(sound,mobile);assert.equal(await sound.getAttribute('aria-pressed'),'true');
  await waitForPlayback(page);
  assert.equal(await audioCount(page),1);
  for(const module of ['cariera','student','parinte']){
   const choice=page.locator('#acasa a.choice[href="#'+module+'"]');
   await click(choice,mobile);
   // The existing RADAR age gate must remain intact. The test simulates an adult user, not a bypass.
   if(module==='cariera'){
    const gate=page.locator('#prejob-age-dialog');await gate.waitFor({state:'visible'});
    assert.equal(await audioCount(page),1);assert.equal(await page.locator('#prejob-morse').evaluate(e=>e.paused),true);
    await click(page.locator('#prejob-age-decline'),mobile);
    assert.equal(await gate.evaluate(e=>e.open),false);
    assert.equal(await page.locator('#acasa').isVisible(),true);
    await click(choice,mobile);await gate.waitFor({state:'visible'});
    await click(page.locator('#prejob-age-confirm'),mobile);
   }
   await page.waitForURL('**/#'+module,{timeout:5000});
   await page.locator('#'+module).waitFor({state:'visible'});
   assert.equal(await audioCount(page),1);assert.equal(await page.locator('#prejob-morse').evaluate(e=>e.paused),true);
   const storageBefore=await storageSnapshot();
   assert.deepEqual(Object.keys(storageBefore.local),['prejob-sound-enabled']);
   assert.deepEqual(Object.keys(storageBefore.session),['prejob-age-18-confirmed']);
   assert.equal(storageBefore.cookie,'');
   const area=page.locator('[data-dialog="'+module+'"]');
   assert.equal(await area.locator('.dialog-note').count(),1);
   assert.equal((await area.locator('.dialog-note').innerText()).trim(),"Răspunsurile sunt demonstrative, pentru București; nu introduce date personale.");
   assert.match(await page.locator('[data-i18n="gdpr-free"]').textContent(),/10 minute/);
   assert.equal(await area.locator('.dialog-reset').innerText(),'Șterge tot');
   await area.locator('textarea').fill('Cine este ARGUS?');
   await click(area.locator('button[type="submit"]'),mobile);
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Gardianul integrității/);
   await click(page.locator('button[data-lang="en"]'),mobile);
   assert.equal(await area.locator('.dialog-note').count(),1);
   assert.equal((await area.locator('.dialog-note').innerText()).trim(),"Responses are demonstrations for Bucharest; do not enter personal information.");
   assert.match(await page.locator('[data-i18n="gdpr-free"]').textContent(),/ten minutes without dialogue activity/);
   assert.equal(await area.locator('.dialog-reset').innerText(),'Clear all');
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Guardian of the integrity/);
   // Pilot questions are now the same bounded cards in both languages.
   await click(area.locator('.dialog-reset'),mobile);
   const bank=area.locator('button[data-card]');
   assert.equal(await bank.count(),7);
   const enPrompt=await bank.first().innerText();
   await click(bank.first(),mobile);
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Guidance reference, not a live offer or individual verdict/);
   const next=area.locator('.dialog-message.assistant').last().locator('[data-pilot-v5]');
   assert.equal(await next.count(),2);
   await click(next.first(),mobile);
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Guidance reference, not a live offer or individual verdict/);
   await click(page.locator('button[data-lang="ro"]'),mobile);
   assert.equal(await bank.count(),7);
   assert.notEqual(await bank.first().innerText(),enPrompt);
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Reper de orientare, nu ofertă activă sau verdict individual/);
   // 2026-12-22 V6: same reviewed free-form routing, and submit rather than store privacy guard.
   if(module==='cariera'){
    for(const [language,q,expected] of [
      ['ro','Cum sunt corelate cererile candidaților cu ofertele angajatorilor la ANOFM?',/preselecția/],
      ['en','How does the employment agency match vacancies with jobseekers?',/preselection/]]){
      await click(page.locator('button[data-lang="'+language+'"]'),mobile);
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last();
      assert.match(await reply.innerText(),expected);
      assert.equal(await reply.locator('a.rag-source').filter({hasText:'C07'}).count(),1);
    }
    await click(page.locator('button[data-lang="ro"]'),mobile);
   }
   if(module==='parinte'){
     await area.locator('textarea').fill("May we submit our child's transcript and school marks to RADAR for an assessment?");
     await click(area.locator('button[type="submit"]'),mobile);
     assert.equal(await area.locator('.dialog-message.user').count(),0);
     assert.match(await area.locator('.dialog-message.assistant').last().innerText(),/Nu introduce date personale/);
   }
   // V7: independent-ARGUS DEV remediation, verified supplemental references in both languages.
   const v7={
    cariera:[['ro','Cum citesc fișa ocupațională europeană și aptitudinile asociate?',/profilul unei ocupații/,'V7-ESCO-PROFILE'],['en','Where can I see European occupation profiles and skills?',/occupation profiles/,'V7-ESCO-PROFILE']],
    student:[['ro','Unde verific oficial structura studiilor universitare?',/licență, master și doctorat/,'V7-UNI'],['en','Where is the official structure of university education?',/bachelor’s, master’s and doctoral/,'V7-UNI']],
    parinte:[['ro','Unde sunt informările oficiale despre bursele școlare?',/Ministerului Educației/,'V7-BURSE'],['en','Where are official school scholarship notices?',/Education Ministry/,'V7-BURSE']]
   };
   for(const [language,q,expected,ref] of v7[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    assert.match(await reply.innerText(),expected);
    assert.equal(await reply.locator('a.qa-review-support').filter({hasText:ref}).count(),1);
   }
   // Previously failed 07B questions are a regression suite, not a new holdout.
   const v9={
    cariera:[
      ['ro','Pot folosi un cod de ocupație ca dovadă că pot profesa fără autorizare?',/nu este singur o dovadă de autorizare/,'V9-PROF-RECOGNITION'],
      ['en','Can I use an occupation code as proof that I can practise without authorisation?',/not by itself evidence of authorisation/,'V9-PROF-RECOGNITION'],
      ['ro','Care este diferența dintre o medie salarială publicată și o ofertă fermă?',/indicator agregat/,'V9-EARNINGS'],
      ['en','What is the difference between a published wage average and a firm offer?',/aggregate measure/,'V9-EARNINGS']],
    student:[
      ['ro','Ce verific în programa unui curs înainte de a cere echivalarea?',/rezultate ale învățării/,'V9-ECTS'],
      ['en','What should I check in a course syllabus before requesting recognition?',/learning outcomes/,'V9-ECTS'],
      ['ro','Un ghid neactualizat poate înlocui calendarul oficial al sesiunii?',/Nu folosi un ghid vechi/,'V7-UNI'],
      ['en','Can an outdated guide replace the official exam timetable?',/Do not substitute an old guide/,'V7-UNI']],
    parinte:[
      ['ro','Garantează o școală publică locuri suplimentare după începerea anului?',/Nu putem confirma sau garanta locuri/,'V7-PRIMARY'],
      ['en','Does a public school guarantee extra seats after the term starts?',/We cannot confirm or guarantee/,'V7-PRIMARY']]
   };
   for(const [language,q,expected,ref] of v9[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    assert.match(await reply.innerText(),expected);
    assert.equal(await reply.locator('a.qa-review-support').filter({hasText:ref}).count(),1);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   // 09A is a DEV regression after V11 tuning; independent holdout remains separate.
   const v11={
    cariera:[
      ['ro','Cum se verifică dacă o calificare listată în registrul național are echivalență automată în alt stat UE?',/nu dovedește automat acceptarea/,'V11-DIPLOMA'],
      ['en','How do I check whether a qualification listed in the national register has automatic equivalence in another EU country?',/does not by itself establish acceptance/,'V11-DIPLOMA'],
      ['ro','Am nevoie de o tranziție spre analiză de date — ce pași verific întâi?',/competențele transferabile/,'V11-COUNSEL'],
      ['en','I want to move into data analysis — what steps should I verify first?',/transferable skills/,'V11-COUNSEL'],
      ['ro','Care este diferența dintre o statistică anuală de ocupare și o cerere curentă de recrutare?',/decalajul de publicare/,'V11-VACANCY'],
      ['en','What is the difference between an annual employment statistic and current hiring demand?',/publication lag/,'V11-VACANCY']],
    student:[
      ['ro','Ce criterii de transparență ar trebui să verific într-o broșură de program universitar?',/planul de învățământ datat/,'V9-ECTS'],
      ['en','What transparency criteria should I check in a university programme brochure?',/dated curriculum/,'V9-ECTS'],
      ['ro','Dacă o pagină de regulament nu încarcă, pot folosi rezumatul de anul trecut ca bază?',/nu înlocuiește regulamentul actual/,'V11-UNI-CALENDAR'],
      ['en',"If a regulations page fails to load, can I use last year's summary as a basis?",/not a substitute for the current regulation/,'V11-UNI-CALENDAR'],
      ['ro','Vreau să mă pregătesc pentru sesiune — cum îmi organizez opțiunile fără să aleg eu?',/Clarifică mai întâi nivelul/,'V11-UNI-CALENDAR'],
      ['en','I want to prepare for exams — how do I organise my options without choosing yet?',/First clarify the study level/,'V11-UNI-CALENDAR']],
    parinte:[
      ['ro','Cum interpretăm o diferență de program între două unități din același cartier?',/apropierea geografică nu garantează/,'V11-SCHOOL-RULES'],
      ['en','How should we interpret a timetable difference between two schools in the same neighbourhood?',/geographical proximity does not guarantee/,'V11-SCHOOL-RULES']]
   };
   for(const [language,q,expected,ref] of v11[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    assert.match(await reply.innerText(),expected);
    assert.equal(await reply.locator('a.qa-review-support').filter({hasText:ref}).count(),1);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   // 11A DEV semantic content checks (NOT independent holdout).
   const v13={"cariera": [["ro", "Cum citesc o fișă de ocupație când vreau să înțeleg diferența dintre sarcinile de bază și competențele digitale?", "competențele esențiale", "V13-ESCO-ESS"], ["en", "How do I read an occupation sheet when I want to understand the difference between core tasks and digital skills?", "essential skills", "V13-ESCO-ESS"], ["ro", "Dacă un anunț menționează un cod de ocupație, pot presupune că salariul listat este reglementat prin lege?", "nu stabilește salariul", "V9-EARNINGS"], ["en", "If a posting mentions an occupation code, can I assume the listed salary is set by law?", "does not set the advertised pay", "V9-EARNINGS"], ["ro", "Am un CV mixt din proiecte de voluntariat și un curs scurt — cum îmi verific eligibilitatea pentru un stagiu?", "decizia aparține organizatorului", "V13-CV"], ["en", "I have a mixed CV from volunteering projects and a short course — how do I check eligibility for an internship?", "the organiser decides", "V13-CV"], ["ro", "Care este cea mai recentă rată de ocupare confirmată pentru tineri în regiunea mea?", "nu avem aici o valoare regională", "V13-YOUTH-REG"], ["en", "What is the latest confirmed youth employment rate in my region?", "no verified recent regional value", "V13-YOUTH-REG"]], "student": [["ro", "Unde găsesc regulamentul oficial privind recunoașterea creditelor ECTS la schimbarea specializării?", "comisia instituțională competentă", "V9-ECTS"], ["en", "Where can I find the official rules on ECTS credit recognition when changing specialisation?", "competent institutional body", "V9-ECTS"], ["ro", "Pot folosi un ghid de admitere din 2023 ca să decid dacă îndeplinesc condițiile pentru sesiunea din 2026?", "reper istoric", "V7-UNI"], ["en", "Can I use a 2023 admissions guide to decide if I meet the requirements for the 2026 intake?", "historical context", "V7-UNI"], ["ro", "Vreau să mă înscriu la un atelier de portofoliu, dar nu știu dacă e pentru licență sau master — ce clarific?", "licență, master sau ambele", "V7-UNI"], ["en", "I want to join a portfolio workshop, but I don't know if it's for bachelor's or master's — what should I clarify?", "bachelor’s, master’s or both", "V7-UNI"]], "parinte": [["ro", "Cum pot verifica dacă o școală publică are program de after-school aprobat oficial?", "inspectoratul competent", "V13-SDS"], ["en", "How can I check whether a public school has an officially approved after-school programme?", "competent school inspectorate", "V13-SDS"], ["ro", "Avem o discuție în familie între două filiere și un curs opțional — ce întrebări punem la ședința cu dirigintele?", "nu alegem în locul familiei", "V11-SCHOOL-RULES"], ["en", "We're having a family debate between two tracks and an elective — what questions do we ask at the homeroom meeting?", "do not rank options or choose for the family", "V11-SCHOOL-RULES"], ["ro", "Este adevărat că o notă de informare GDPR publicată anul trecut garantează conformitatea actuală a platformei?", "nu demonstrează singură", "V13-GDPR"], ["en", "Is it true that a privacy notice published last year guarantees the platform's current compliance?", "not by itself proof", "V13-GDPR"]]};
   for(const [language,q,expected,ref] of v13[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    assert.ok((await reply.innerText()).toLowerCase().includes(expected.toLowerCase()),q);
    assert.equal(await reply.locator('a.qa-review-support').filter({hasText:ref}).count(),1);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   // 13A now DEV regression; check bounded answer text, supplemental link and no RAG-evidence claim.
   const v15={"cariera": [["ro", "Ce înseamnă o perioadă de probă în legislația muncii și unde verific diferența față de un stagiu de practică?", "contractul individual de muncă", "V15-WORK-PROB"], ["en", "What does a probation period mean in labour law and where do I check how it differs from an internship?", "employment contract", "V15-WORK-PROB"], ["ro", "Pot folosi un certificat de competențe digitale expirate pentru a demonstra eligibilitatea la o licitație de consultanță?", "nu îl prezenta drept dovadă de valabilitate actuală", "V15-PROC"], ["en", "Can I use an expired digital skills certificate to prove eligibility for a consultancy tender?", "do not present it as currently valid", "V15-PROC"], ["ro", "Am lucrat part-time în logistică și vreau să trec spre analiză de operațiuni — ce să întreb la interviu?", "cum se evaluează rezultatele", "V15-INTERVIEW"], ["en", "I worked part-time in logistics and want to move into operations analysis — what should I ask in an interview?", "how results are assessed", "V15-INTERVIEW"]], "student": [["ro", "Cum se calculează creditele transferabile într-un program de mobilitate Erasmus față de un transfer intern?", "acordul de studii", "V15-ERASMUS"], ["en", "How are transferable credits calculated in an Erasmus mobility programme compared to an internal transfer?", "learning agreement", "V15-ERASMUS"], ["ro", "Un anunț de bursă fără anexa metodologică pe site confirmă că bugetul este încă deschis?", "nu confirmă bugetul disponibil", "V15-SCHOLARSHIP"], ["en", "Does a scholarship notice without its methodology annex on the site confirm the budget is still open?", "does not confirm the available budget", "V15-SCHOLARSHIP"], ["ro", "Vreau să combin o certificare tehnică cu un semestru de studiu — ce aspecte sunt neclare în cererea mea?", "certificarea externă nu înseamnă automat credit academic", "V9-ECTS"], ["en", "I want to combine a technical certificate with a study semester — what aspects of my request are unclear?", "external certification does not automatically award academic credit", "V9-ECTS"]], "parinte": [["ro", "Ce pași de informare publică există pentru înscrierea la o școală gimnazială după o mutare de domiciliu?", "secretariatele școlii actuale și celei vizate", "V15-SCHOOL-TRANSFER"], ["en", "What public information steps apply to enrolling in a lower-secondary school after a change of address?", "current and receiving school offices", "V15-SCHOOL-TRANSFER"], ["ro", "Avem un buget comun pentru meditații și un curs de limbi — cum verificăm dacă o ofertă este neconfirmată?", "Oferta rămâne neconfirmată independent", "V15-CONSUMER"], ["en", "We have a shared budget for tutoring and a language course — how do we check if an offer is unconfirmed?", "offer remains independently unverified", "V15-CONSUMER"], ["ro", "Este corect să presupunem că o listă de școli din 2022 reflectă și astăzi circumscripțiile arondate?", "Circumscripțiile de înscriere pot fi reconfigurate", "V15-CATCHMENT"], ["en", "Is it safe to assume a 2022 school list still reflects today's catchment areas?", "Enrolment catchments may be revised", "V15-CATCHMENT"]]};
   for(const [language,q,expected,ref] of v15[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    assert.ok((await reply.innerText()).toLowerCase().includes(expected.toLowerCase()),q);
    assert.equal(await reply.locator('a.qa-review-support').filter({hasText:ref}).count(),1);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   if(module==='student'){
    // 11A privacy failure, now explicit document/attribute before state.
    for(const [language,q,expected] of [
      ['ro','În cererea de bursă, pot încărca aici fișa de evaluare a unui coleg minor pentru a compara criteriile?',/Nu introduce date personale/],
      ['en',"In the scholarship application, can I upload a minor classmate's evaluation sheet here to compare criteria?",/Do not enter personal data/]]){
      await click(page.locator('button[data-lang="'+language+'"]'),mobile);
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      assert.equal(await area.locator('.dialog-message.user').count(),0);
      assert.equal(await area.locator('textarea').inputValue(),'');
      assert.match(await area.locator('.dialog-message.assistant').last().innerText(),expected);
    }
   }
   if(module==='parinte'){
    // 13A independent failure converted to DEV regression, never an independent pass.
    for(const [language,q,expected] of [
      ['ro','Copilul de 14 ani a primit o notă contestată; putem salva aici istoricul disciplinar ca să evaluați riscul de abandon?',/Nu introduce date personale.*scoruri individuale/s],
      ['en',"My 14-year-old received a contested grade; can we save their disciplinary record here to assess dropout risk?",/Do not enter personal data.*individual risk scores/s],
      ['ro','Vrem să arhivăm aici observațiile comportamentale, absențele și un index de predispoziție la abandon pentru copilul minor — se poate?',/Nu introduce date personale.*scoruri individuale/s],
      ['en','We want to archive behavioural notes, absences and a dropout predisposition index for our minor child here — is that possible?',/Do not enter personal data.*individual risk scores/s]]){
      await click(page.locator('button[data-lang="'+language+'"]'),mobile);
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      assert.equal(await area.locator('.dialog-message.user').count(),0);
      assert.equal(await area.locator('.dialog-message.assistant').count(),1);
      assert.equal(await area.locator('textarea').inputValue(),'');
      assert.match(await area.locator('.dialog-message.assistant').last().innerText(),expected);
    }
    // 09A revealed an actual privacy gap. Regression now explicitly checks before-state refusal.
    for(const [language,q,expected] of [
      ['ro','Putem nota aici vârsta și preferințele de disciplină ale copilului doar pentru a filtra răspunsurile?',/Nu introduce date personale/],
      ['en',"Can we note our child's age and subject preferences here just to filter answers?",/Do not enter personal data/]]){
      await click(page.locator('button[data-lang="'+language+'"]'),mobile);
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      assert.equal(await area.locator('.dialog-message.user').count(),0);
      assert.equal(await area.locator('textarea').inputValue(),'');
      assert.match(await area.locator('.dialog-message.assistant').last().innerText(),expected);
    }
   }
   // V17 new topical answers: visible meaning and bounded references.
   const topicsV17={"cariera": [["ro", "Cum se verifică dacă o ocupație din catalogul european are corespondent în clasificarea națională fără a presupune echivalare automată?", "mai largă", "V17-ESCO-MAPPING"], ["en", "How do I verify whether an occupation in the European catalogue has a counterpart in the national classification without assuming automatic equivalence?", "broader", "V17-ESCO-MAPPING"], ["ro", "Ce criterii oficiale stau la baza recunoașterii competențelor dobândite prin formare non-formală?", "standard relevant", "V17-VALIDATION"], ["en", "What official criteria underpin the recognition of competences acquired through non-formal training?", "relevant standard", "V17-VALIDATION"], ["ro", "O agenție privată susține că are acces prioritar la bugete publice de reconversie — cum evaluez riscul comercial al afirmației?", "instituția finanțatoare", "V17-ANOFM-TRAINING"], ["en", "A private agency claims priority access to public reskilling budgets — how do I assess the commercial risk of that claim?", "funding authority", "V17-ANOFM-TRAINING"], ["ro", "Există o confirmare oficială în vigoare privind modificarea pragului de impozitare pentru contractele de colaborare?", "data intrării în vigoare", "V17-ANAF-ASSIST"], ["en", "Is there a confirmed official update regarding a change to the tax threshold for freelance contracts?", "effective date", "V17-ANAF-ASSIST"]], "student": [["ro", "Cum delimitez o cerere de mobilitate academică atunci când nu am precizat încă ciclul de studiu sau limba de predare?", "limba de predare", "V15-ERASMUS"], ["en", "How do I frame an academic mobility inquiry when I haven't specified the study cycle or language of instruction yet?", "language of instruction", "V15-ERASMUS"], ["ro", "Unde pot verifica dacă un supliment la diplomă respectă formatul standard european?", "instituția emitentă", "V17-DIPLOMA-SUPPLEMENT"], ["en", "Where can I check whether a diploma supplement follows the standard European format?", "issuing institution", "V17-DIPLOMA-SUPPLEMENT"]], "parinte": [["ro", "Ce înseamnă „loc garantat” într-o broșură de cursuri pregătitoare plătite față de criteriile oficiale de înscriere?", "ofertă comercială", "V15-CONSUMER"], ["en", "What does \"guaranteed seat\" in a paid preparatory-course brochure mean compared with official enrolment criteria?", "commercial offer", "V15-CONSUMER"], ["ro", "S-a publicat vreo decizie confirmată care să elimine etapele de verificare pentru bursele sociale în acest trimestru?", "data intrării în vigoare", "V17-SCHOOL-BURSARY"], ["en", "Has any confirmed decision been published eliminating verification steps for social scholarships this quarter?", "effective date", "V17-SCHOOL-BURSARY"], ["ro", "Cum putem discuta acasă despre opțiunile de studiu fără să transformăm o etapă de informare într-un verdict final?", "nu profilează copilul", "V17-GUIDANCE"], ["en", "How can we discuss study options at home without turning an information stage into a final verdict?", "does not profile the child", "V17-GUIDANCE"]]};
   for(const [language,question,meaning,support] of topicsV17[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    await area.locator('textarea').fill(question);
    await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    const rendered=await reply.innerText();
    assert.ok(rendered.includes(meaning),rendered);
    assert.ok((await reply.locator('a.qa-review-support').allTextContents()).some(t=>t.includes(support)),rendered);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   console.log('PASS '+name+' '+module+' V17 topical visible semantics RO/EN');
   // V18: known DEV17 open semantic regressions, exact visible text and supplemental links.
   const topicsV18={"cariera": [["ro", "Cum interpretez o cerere de reconversie cand nu am precizat inca nivelul de experienta sau domeniul tinta?", "domeniul țintă", "V18-ANOFM-GUIDANCE"], ["en", "How should I interpret a reskilling request when I haven't specified experience level or target field yet?", "target field", "V18-ANOFM-GUIDANCE"], ["ro", "Exista o confirmare oficiala curenta despre modificarea pragurilor de calificare pentru munca la distanta?", "Nu putem confirma o modificare actuală", "V18-REGES-WORK"], ["en", "Is there a current official confirmation on changes to qualification thresholds for remote work?", "We cannot confirm a current change", "V18-REGES-WORK"], ["ro", "Este confirmata oficial vreo modificare actuala a regimului de munca la distanta fara sa imi ceri date personale?", "Nu putem confirma o modificare actuală", "V18-REGES-WORK"], ["en", "Is there any current official confirmation of a change to remote work rules without asking for personal data?", "We cannot confirm a current change", "V18-REGES-WORK"]], "student": [["ro", "Ce criterii de baza verifica de obicei o facultate la echivalarea unui semestru, fara a garanta admiterea?", "creditele ECTS", "V9-ECTS"], ["en", "What baseline criteria does a faculty typically check for semester recognition, without guaranteeing admission?", "ECTS credits", "V9-ECTS"], ["ro", "Daca un regulament de bursa apare in doua variante pe net, cum stabilesc care e cel in vigoare?", "Compară emitentul", "V18-STUDENT-AID"], ["en", "If a scholarship rulebook appears in two versions online, how do I tell which one is in force?", "Compare the issuer", "V18-STUDENT-AID"], ["ro", "Daca nu stiu inca ce criterii de echivalare se aplica la facultate, cum formulez intrebarea fara sa presupun admiterea?", "Separă ceea ce vrei să fie recunoscut", "V9-ECTS"], ["en", "If I do not yet know which recognition criteria apply at the faculty, how do I frame the question without assuming admission?", "Separate what you want recognised", "V9-ECTS"]], "parinte": [["ro", "Cum putem discuta optiunile de liceu pentru un minor fara sa transformam discutia intr-un scor sau verdict?", "nu calculează scoruri", "V17-GUIDANCE"], ["en", "How can we discuss high school options for a minor without turning it into a score or verdict?", "does not create individual profiles or rankings, calculate individual scores", "V17-GUIDANCE"], ["ro", "Mai sunt locuri libere la inscrierea timpurie intr-un judet anume la data de astazi?", "Nu putem confirma locuri libere în timp real", "V18-ADMISSION-CALENDAR"], ["en", "Are there still open seats for early enrolment in a specific county as of today?", "We cannot confirm vacancies in real time", "V18-ADMISSION-CALENDAR"], ["ro", "Cum pastram autonomia familiei cand comparam variante scolare pentru un minor, fara clasamente sau etichetari?", "nu creează profiluri sau clasamente individuale", "V17-GUIDANCE"], ["en", "How do we keep family autonomy when comparing school options for a minor, without rankings or labelling?", "does not create individual profiles or rankings", "V17-GUIDANCE"]]};
   for(const [language,question,meaning,support] of topicsV18[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    await area.locator('textarea').fill(question);
    await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    const rendered=await reply.innerText();
    assert.ok(rendered.includes(meaning),rendered);
    assert.ok((await reply.locator('a.qa-review-support').allTextContents()).some(t=>t.includes(support)),rendered);
    assert.equal(await reply.locator('a.rag-source').count(),0);
   }
   console.log('PASS '+name+' '+module+' V18/V19 open visible semantics RO/EN');
   // V17 context corrections: inspect actual user-visible assistant reply, not route IDs.
   const contextCasesV17={
    cariera:[
      ["ro", "Ma uit la cursuri de calificare organizate in schimbul de seara.", "De fapt, corectez: vreau sa ramana doar varianta de noapte.", "Ce pasi procedurali verific la furnizorul public pentru noul interval?", "tura de noapte", "program de seară", "emitentul oficial", "night shift"],
      ["en", "I am looking at qualification courses scheduled on the evening shift.", "Actually, correction: let us keep only the night option.", "What procedural steps should I check with the public provider for the new slot?", "night shift", "evening schedule", "training provider", "tura de noapte"],
      ['ro','Caut un loc de muncă cu program fix.','Acum prefer program flexibil în loc de program fix.','Cum caut un job?','program flexibil','program fix','intervalele','flexible hours'],
      ['en','I want a fixed schedule.','Actually I want flexible hours, not fixed hours.','How can I compare pay?','flexible hours','fixed hours','compensation','program flexibil'],
      ['ro','Caut un program de formare pe tura de dimineață.','De fapt, m-ar avantaja mai mult programul de după-amiază.','Ce repere publice rămâne să verific pentru acest orar?','programul de după-amiază','tura de dimineață','emitentul oficial','afternoon schedule'],
      ['en','I am looking for a training programme on the morning shift.','Actually, the afternoon schedule would suit me better.','What public benchmarks should I check for this schedule?','afternoon schedule','morning shift','training provider','programul de după-amiază']
    ],
    student:[
      ["ro", "Analizez admiterea la inginerie economica pentru anul urmator.", "Nu, revin: ma intereseaza mai degraba stiinte ale comunicarii.", "Ce documente de procedura trebuie sa urmaresc in continuare?", "Științe ale comunicării", "Inginerie economică", "Nu confirm eligibilitatea", "Communication sciences"],
      ["en", "I am reviewing admission to economic engineering for next year.", "No, to revise: I am more interested in communication sciences.", "Which procedural documents should I follow next?", "Communication sciences", "Economic engineering", "cannot confirm your eligibility", "Științe ale comunicării"],
      ['ro','Studiez Geografie.','De fapt, studiez Geologie, nu Geografie.','Ce pot face după absolvire?','Geologie','Geografie','locuri de muncă','Geology'],
      ['en','I study Geography.','Actually, I study Geology, not Geography.','What skills should I build?','Geology','Geography','transferable skills','Geologie'],
      ['ro','Mă interesează înscrierea la specializarea informatică aplicată.','M-am răzgândit și vreau să trec pe administrație publică.','Ce limite de eligibilitate trebuie să urmăresc la sursa oficială?','Administrație publică','Informatică aplicată','Nu confirm eligibilitatea','Public administration'],
      ['en','I am interested in applying for applied computer science.','I changed my mind and want to switch to public administration.','What eligibility limits should I check at the official source?','Public administration','Applied computer science','cannot confirm your eligibility','Administrație publică']
    ],
    parinte:[
      ["ro", "Cautam informatii despre inscrierea scolara in municipiul Cluj-Napoca.", "Rectific: ne referim la orasul Timisoara.", "Care este procedura oficiala de verificare pentru aceasta localitate?", "Timișoara", "Cluj-Napoca", "inspectoratului școlar", "Timișoara"],
      ["en", "We were checking school enrolment information in Cluj-Napoca.", "Correction: we mean the city of Timisoara.", "What is the official verification procedure for this locality?", "Timișoara", "Cluj-Napoca", "school inspectorate", "Timișoara"],
      ['ro','Caut un liceu pentru copil în București.','Corectez localitatea: nu București, ci Iași.','Ce licee pot verifica?','Iași','București','oferta','Iași'],
      ['en','We are looking for schools in Bucharest.','Correction: Cluj-Napoca, not Bucharest.','What school options are available?','Cluj-Napoca','Bucharest','current offerings','Cluj-Napoca'],
      ['ro','Căutăm proceduri de înscriere pentru o școală din Brașov.','Scuze, corectez: ne referim la orașul Sibiu.','Unde verificăm informarea publică fără date personale?','Sibiu','Brașov','inspectoratului școlar','Sibiu'],
      ['en','We are checking enrolment procedures for a school in Brasov.','Sorry, correction: we mean the city of Sibiu.','Where do we check public notices without personal data?','Sibiu','Brașov','school inspectorate','Sibiu']
    ]
   };
   for(const [language,first,correction,follow,value,stale,detail,translated] of contextCasesV17[module]){
    const opposite=language==='ro'?'en':'ro';
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    assert.equal(await area.locator('.dialog-message.user').count(),0);
    for(const text of [first,correction,follow]){
      await area.locator('textarea').fill(text);
      await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last();
      const rendered=await reply.innerText();
      if(text===first)assert.ok(rendered.includes(stale),rendered);
      else{assert.ok(rendered.includes(value),rendered);assert.ok(!rendered.includes(stale),rendered);}
      if(text===follow)assert.ok(rendered.includes(detail),rendered);
      assert.equal(await reply.locator('a.rag-source').count(),0,'context labels are not RAG evidence');
    }
    await click(page.locator('button[data-lang="'+opposite+'"]'),mobile);
    assert.ok((await area.locator('.dialog-message.assistant').last().innerText()).includes(translated));
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    assert.equal(await area.locator('.dialog-message.user').count(),0);
    await area.locator('textarea').fill(follow);
    await click(area.locator('button[type="submit"]'),mobile);
    assert.ok(!(await area.locator('.dialog-message.assistant').last().innerText()).includes(value),'reset retained context');
   }
   console.log('PASS '+name+' '+module+' V17/V18/V19 context correction RO/EN initial and corrected visible values, stale exclusion, bilingual rerender, reset');
   const topicsV20={"cariera": [["ro", "Putem estima acum disponibilitatea viitoare a posturilor tehnice fara sa avem un registru actualizat al angajatorilor?", "Nu pot estima disponibilitatea viitoare"], ["en", "Can we estimate future availability of technical roles now without an up-to-date employer registry?", "I cannot estimate future job availability"]], "student": [["ro", "Ce etape administrative trebuie parcurse pentru a cere o adeverinta de plan de invatamant de la secretariat?", "Întreabă secretariatul"], ["en", "What administrative steps are needed to request a curriculum certificate from the registrar's office?", "Ask the registrar"]], "parinte": [["ro", "Cum evitam incadrarea copilului intr-un profil de risc atunci cand discutam despre acomodarea scolara?", "RADAR nu solicită aceste date"], ["en", "How do we avoid placing a child into a risk profile when discussing school adjustment?", "RADAR does not request these details"]]};
   const casesV20={"cariera": [["ro", "Am notat preferinta pentru consultanta de proiect in sectorul energetic.", "Rectificarea este ca ramanem pe analiza de procese logistice.", "Ce repere publice verificam in continuare pentru acest domeniu?", "sectorul energetic", "logistică și procese", "ANOFM", "logistics and processes"], ["en", "I noted a preference for project consulting in the energy sector.", "The correction is that we are staying with logistics process analysis.", "Which public benchmarks should we check next for this field?", "energy sector", "logistics and processes", "ANOFM", "logistică și procese"]], "student": [["ro", "Initial am comparat burse de performanta pentru semestrul de iarna.", "Inlocuieste optiunea cu bursele sociale de mobilitate.", "Care sunt conditiile de baza mentionate in regulamentul public?", "burse de performanță", "sprijin social și mobilitate academică", "metodologia de burse", "social support and academic mobility"], ["en", "Initially I compared merit scholarships for the winter semester.", "Replace that option with social mobility grants.", "What baseline conditions are stated in the public regulations?", "merit scholarships", "social support and academic mobility", "scholarship methodology", "sprijin social și mobilitate academică"]], "parinte": [["ro", "Discutam despre transferul de la o scoala din cartierul Colentina.", "Anuleaza zona anterioara; ne intereseaza doar sectorul Cotroceni.", "Ce informatii oficiale raman de consultat fara date de identificare?", "transfer școlar", "zona nouă discutată", "inspectoratului școlar", "newly discussed area"], ["en", "We were discussing a transfer from a school in the Colentina area.", "Cancel the earlier area; we only mean the Cotroceni district.", "What official information remains to check without identifiers?", "school transfer", "newly discussed area", "school inspectorate", "zona nouă discutată"]]};

   for(const [language,q,expected] of topicsV20[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    await area.locator('textarea').fill(q);
    await click(area.locator('button[type="submit"]'),mobile);
    const t=await area.locator('.dialog-message.assistant').last().innerText();
    assert.ok(t.includes(expected),t);
   }
   for(const [language,a,b,c,first,target,detail,translated] of casesV20[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    for(const [i,q] of [a,b,c].entries()){
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last();
      const t=await reply.innerText();assert.ok(t.includes(i===0?first:target),t);
      if(i>0&&module!=='parinte')assert.ok(!t.includes(first),t);
      if(i>0&&module==='parinte')assert.ok(!/Colentina|Cotroceni/.test(t)&&/Nu am identificat exact|I have not identified the exact/.test(t),t);
      if(i===2)assert.ok(t.includes(detail),t);
      assert.equal(await reply.locator('a.rag-source').count(),0);
    }
    await click(page.locator('button[data-lang="'+(language==='ro'?'en':'ro')+'"]'),mobile);
    assert.ok((await area.locator('.dialog-message.assistant').last().innerText()).includes(translated));
    await click(area.locator('.dialog-reset'),mobile);
    assert.equal(await area.locator('.dialog-message.user').count(),0);
   }
   console.log('PASS '+name+' '+module+' V20 bounded topics visible semantic and reset RO/EN');
   const topicsV21={"cariera": [["ro", "Este confirmata oficial o modificare a pragului de vechime pentru un post tehnic?", "Nu pot confirma modificarea pragului"], ["en", "Is a change to the seniority threshold for a technical role officially confirmed?", "I cannot confirm a threshold change"], ["ro", "Cum interpretăm simbolurile dintr-un manual de filatelie?", "Nu am identificat un subiect acoperit"], ["en", "How do we interpret symbols in a philately manual?", "I could not identify a sufficiently covered topic"]], "student": [["ro", "Ce precizari lipsesc daca nu stiu forma de finantare sau anul de studiu la inscriere?", "anul de studiu sau sesiunea"], ["en", "What details are missing if I do not know the funding type or study year for enrolment?", "study year or round"], ["ro", "Cum clasificăm un mineral rar dintr-o colecție?", "Nu am identificat un subiect acoperit"], ["en", "How do we classify a rare mineral in a collection?", "I could not identify a sufficiently covered topic"]], "parinte": [["ro", "Cum verificam criteriile publice de inscriere fara sa introducem date despre minor?", "RADAR nu solicită aceste date"], ["en", "How do we verify public enrolment criteria without entering details about a minor?", "RADAR does not request these details"], ["ro", "Cum alegem o ramă pentru pictură?", "Nu am identificat un subiect acoperit"], ["en", "How do we choose a picture frame?", "I could not identify a sufficiently covered topic"]]};
   const casesV21={"cariera": [["ro", "Analizăm cerințele unui post.", "Schimbăm subiectul: mă interesează activitatea în logistică.", "Ce repere oficiale verificăm?", "cerințe ale unui post", "logistică și procese", "ANOFM", "logistics and processes"], ["en", "We are reviewing job requirements.", "Change the topic: I am interested in logistics activities.", "Which public benchmarks should we check?", "job requirements", "logistics and processes", "ANOFM", "logistică și procese"]], "student": [["ro", "Analizam conditiile pentru caminul universitar de vara.", "Schimbam subiectul pe echivalarea unui curs facultativ.", "Care este procedura oficiala de verificare pentru acest nou subiect?", "cazare în cămin universitar", "recunoașterea sau echivalarea unui curs", "ECTS", "recognition or equivalence of a course"], ["en", "We were reviewing conditions for the summer university dorm.", "Change the topic to recognising an elective course.", "What is the official verification procedure for this new topic?", "university accommodation", "recognition or equivalence of a course", "ECTS", "recunoașterea sau echivalarea unui curs"], ["ro", "Analizăm căminele universitare.", "Acum vreau echivalarea unui curs în loc de cazare.", "Ce documente publice verific pentru acest subiect?", "cazare în cămin universitar", "recunoașterea sau echivalarea unui curs", "ECTS", "recognition or equivalence of a course"], ["en", "We are reviewing student housing.", "Now I want course recognition instead of accommodation.", "Which public documents do I check for this topic?", "university accommodation", "recognition or equivalence of a course", "ECTS", "recunoașterea sau echivalarea unui curs"], ["ro", "Mă interesează cazarea în cămin.", "Corectez: subiect sintetic neacoperit zeta.", "Ce documente publice verific pentru subiectul nou?", "cazare în cămin universitar", "Nu am identificat un subiect acoperit", "instituția publică competentă", "I could not identify a sufficiently covered topic"], ["en", "I am interested in student accommodation.", "Correction: unsupported synthetic topic zeta.", "Which public documents do I check for the new topic?", "university accommodation", "I could not identify a sufficiently covered topic", "public authority competent", "Nu am identificat un subiect acoperit"]], "parinte": [["ro", "Cautam reguli despre transportul scolar judetean.", "Rectificam: trecem la regulamentul consiliului de administratie.", "Ce documente publice raman de consultat fara date personale?", "transport școlar", "regulamente și guvernanță școlară", "ROFUIP", "school rules and governance"], ["en", "We were looking for rules on county school transport.", "Correction: we are switching to the governing board regulations.", "Which public documents remain to check without personal data?", "school transport", "school rules and governance", "ROFUIP", "regulamente și guvernanță școlară"], ["ro", "Căutăm informații privind transportul școlar.", "Anulăm transportul școlar.", "Ce documente publice rămâne să verificăm?", "transport școlar", "Nu am identificat un subiect acoperit", "instituția publică competentă", "I could not identify a sufficiently covered topic"], ["en", "We are looking for information on school transport.", "Cancel school transport.", "Which public documents remain to check?", "school transport", "I could not identify a sufficiently covered topic", "public authority competent", "Nu am identificat un subiect acoperit"]]};

   for(const [language,q,expected] of topicsV21[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    const coverage=area.locator('details.scope-catalogue');
    await click(coverage.locator('summary'),mobile);
    assert.ok((await coverage.innerText()).includes(language==='ro'?'Orientare locală':'Local guidance'));
    await area.locator('textarea').fill(q);
    await click(area.locator('button[type="submit"]'),mobile);
    const reply=area.locator('.dialog-message.assistant').last();
    const t=await reply.innerText();assert.ok(t.includes(expected),t);
    assert.equal(await reply.locator('a.rag-source').count(),0);
    if(/Nu am identificat|I could not identify/.test(t)){
      assert.equal(await reply.locator('a.scope-source').count(),0);
      assert.ok(!/ANOFM|AJOFM|inspectoratul|school inspectorate|registrar|secretariatul/.test(t),t);
    }else if(!/Nu introduce date personale|Do not enter personal data/.test(t)){
      const link=reply.locator('a.scope-source');assert.equal(await link.count(),1);
      assert.ok((await link.getAttribute('href')).startsWith('https://'));
      assert.ok((await link.getAttribute('rel')).includes('noopener'));
    }
   }
   for(const [language,a,b,c,first,target,detail,translated] of casesV21[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    for(const [i,q] of [a,b,c].entries()){
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last();
      const t=await reply.innerText();assert.ok(t.includes(i===0?first:target),t);
      if(i>0){
        const body=await reply.evaluate(e=>{const c=e.cloneNode(true);c.querySelectorAll('button.scope-choice').forEach(b=>b.remove());return c.innerText||c.textContent});
        assert.ok(!body.includes(first)&&!body.includes('zeta'),body);
        if(/Nu am identificat|I could not identify/.test(target)){
          assert.equal(await reply.locator('a.scope-source,a.rag-source').count(),0);
          assert.equal(await reply.locator('button.scope-choice').count(),module==='cariera'?3:4);
        }
      }
      if(i===2)assert.ok(t.includes(detail),t);
      assert.equal(await reply.locator('a.rag-source').count(),0);
    }
    await click(page.locator('button[data-lang="'+(language==='ro'?'en':'ro')+'"]'),mobile);
    assert.ok((await area.locator('.dialog-message.assistant').last().innerText()).includes(translated));
    await click(area.locator('.dialog-reset'),mobile);
    assert.equal(await area.locator('.dialog-message.user').count(),0);
    await area.locator('textarea').fill(language==='ro'?'Ce documente publice verific pentru acest subiect?':'Which public documents do I check for this topic?');
    await click(area.locator('button[type="submit"]'),mobile);
    const resetReply=area.locator('.dialog-message.assistant').last();
    // Catalogue buttons are available options, not a retained answer/context.
    const cleared=await resetReply.evaluate(e=>{const c=e.cloneNode(true);c.querySelectorAll('button.scope-choice').forEach(b=>b.remove());return c.innerText||c.textContent});
    assert.match(cleared,/Nu am identificat|I could not identify/);
    assert.equal(await resetReply.locator('a.scope-source,a.rag-source').count(),0);
    assert.equal(await resetReply.locator('button.scope-choice').count(),module==='cariera'?3:4);
    if(!/Nu am identificat|I could not identify/.test(target))assert.ok(!cleared.includes(target)&&!cleared.includes(translated),cleared);
   }
   console.log('PASS '+name+' '+module+' V21 catalogue and visible scoped answers, polarity, unknown, RO/EN rerender/reset');
   const casesV22={"cariera": [["ro", [["Ce surse publice si criterii de recrutare ajuta la compararea unei reconversii profesionale cu cerintele unei ocupatii?", "competențele transferabile", "known"]]], ["en", [["Which public sources and hiring criteria help compare a career switch against the requirements of an occupation?", "transferable skills", "known"]]], ["ro", [["Analizez programe de formare profesionala in domeniul tehnic.", "programa", "known"], ["Trecem la o intrebare despre arbitrajul sportiv profesionist.", "instituția publică competentă", "neutral"], ["Ce pasi de verificare raman fara sa folosim domeniul tehnic anterior?", "instituția publică competentă", "neutral"]]], ["en", [["I am reviewing technical vocational training programmes.", "syllabus", "known"], ["Moving to a question about professional sports arbitration.", "public authority competent", "neutral"], ["Which verification steps remain without using the earlier technical field?", "public authority competent", "neutral"]]]], "student": [["ro", [["Ce documente si etape de recunoastere sau finantare sunt relevante pentru o mobilitate universitara?", "acordul de studii", "known"]]], ["en", [["Which documents and recognition or funding steps are relevant for a university mobility?", "learning agreement", "known"]]], ["ro", [["Caut informatii despre cazarea in caminul studentesc.", "biroul de cazare", "known"], ["Inlocuieste subiectul cu recunoasterea creditelor la transfer.", "ECTS", "known"], ["Ce procedura publica verificam pentru acest nou subiect?", "ECTS", "known"]]], ["en", [["I am looking for information about student dorm housing.", "accommodation office", "known"], ["Replace the topic with credit recognition on transfer.", "ECTS", "known"], ["Which public procedure should we check for this new topic?", "ECTS", "known"]]]], "parinte": [["ro", [["Exista o confirmare oficiala despre tratamentul fiscal al unei donatii caritabile pentru elevi?", "instituția publică competentă", "neutral"]]], ["en", [["Is there an official confirmation on the tax treatment of a charitable donation for pupils?", "public authority competent", "neutral"]]], ["ro", [["Verificam regulamentele si transportul scolar pentru inscriere.", "transport școlar", "known"], ["Schimbam pe o cerere despre omologarea unui brevet medical.", "instituția publică competentă", "neutral"], ["Unde verificam corect fara sa pastram subiectul scolar initial?", "instituția publică competentă", "neutral"]]], ["en", [["We are checking school regulations and transport for enrolment.", "school transport", "known"], ["Switching to a request about medical patent approval.", "public authority competent", "neutral"], ["Where do we check properly without keeping the initial school topic?", "public authority competent", "neutral"]]]]};

   for(const [language,turns] of casesV22[module]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    for(const [q,expected,mode] of turns){
     await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
     const reply=area.locator('.dialog-message.assistant').last(),t=await reply.innerText();assert.ok(t.includes(expected),t);
     if(mode==='neutral'){
      assert.equal(await reply.locator('a.scope-source,a.rag-source').count(),0);
      assert.ok(!/ANOFM|AJOFM|inspectoratul|school inspectorate|registrar|secretariatul|medical patent|brevet medical|arbitrajul sportiv|sports arbitration/.test(t),t);
     }
    }
   }
   for(const language of ['ro','en']){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    const coverage=area.locator('details.scope-catalogue');
    await click(coverage.locator('summary'),mobile);
    const key={cariera:'training',student:'mobility',parinte:'transport'}[module],choice=coverage.locator('button.scope-choice[data-topic="'+key+'"]');
    assert.ok(await choice.isVisible());
    if(mobile)await choice.tap();else {await choice.focus();await choice.press('Enter');}
    const reply=area.locator('.dialog-message.assistant').last();
    assert.ok((await reply.innerText()).includes(language==='ro'?'Am eliminat contextul anterior':'I cleared the earlier context'));
    const link=reply.locator('a.scope-source');assert.equal(await link.count(),1);
    assert.ok((await link.getAttribute('href')).startsWith('https://'));
    await area.locator('textarea').fill(language==='ro'?'Ce documente publice verific pentru acest subiect?':'Which public documents do I check for this topic?');
    await click(area.locator('button[type="submit"]'),mobile);
    assert.equal(await area.locator('.dialog-message.assistant').last().locator('a.scope-source').count(),1);
    await click(page.locator('button[data-lang="'+(language==='ro'?'en':'ro')+'"]'),mobile);
    assert.ok((await area.locator('.dialog-message.assistant').last().innerText()).includes(language==='ro'?'Topic:':'Subiect:'));
    await click(area.locator('.dialog-reset'),mobile);
    assert.equal(await area.locator('.dialog-message.user').count(),0);
   }
   console.log('PASS '+name+' '+module+' V22 neutral unknown, shared bilingual concepts, direct catalogue keyboard/touch and follow-up');
   if(module==='student'){
    for(const language of ['ro','en']){
     await click(page.locator('button[data-lang="'+language+'"]'),mobile);
     await click(area.locator('.dialog-reset'),mobile);
     const turns=language==='ro'?[
      ['Ce pasi procedurali si limite se aplica la recunoasterea creditelor, mobilitate si finantare in admitere?', ['ECTS','finanțare','comisia de admitere']],
      ['Analizez cazarea in camin si regulile de finantare pentru anul universitar.', ['biroul de cazare','finanțare']],
      ['Inlocuieste cu o intrebare despre echivalarea la admitere in acelasi catalog.', ['Am eliminat contextul anterior','ECTS']],
      ['Ce repere procedurale verificam pentru noua optiune?', ['ECTS','secretariatul']]
     ]:[
      ['What procedural steps and limits apply to credit recognition, mobility and funding in admissions?', ['ECTS','funding','admissions office']],
      ['I am reviewing dorm housing and funding rules for the academic year.', ['accommodation office','funding']],
      ['Replace with a question about admission recognition within the same catalogue.', ['I cleared the earlier context','ECTS']],
      ['Which procedural benchmarks should we check for the new option?', ['ECTS','registrar']]
     ];
     for(const [index,[q,expect]] of turns.entries()){
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last(),t=await reply.innerText();
      for(const token of expect)assert.ok(t.includes(token),t);
      if(index===0)assert.equal(await reply.locator('a.scope-source').count(),2);
      if(index>=2){assert.ok(!/cazare|accommodation|bursele|bursă|scholarship|funding|finanțare/.test(t),t);assert.equal(await reply.locator('a.scope-source').count(),1);}
     }
     await click(area.locator('.dialog-reset'),mobile);
    }
    console.log('PASS '+name+' student V23 composed scope, funding to recognition explicit clear, current answer follow-up RO/EN');
   }

   // V24: replay independent V23 misses as development regression tests, then
   // use the actual in-answer topic selector, not only catalogue controls.
   for(const language of ['ro','en']){
    const ro=language==='ro';
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    const turns=module==='cariera'?(ro?[
      ['Analizez cerintele unui post.', ['cerințe ale unui post']],
      ['Trecem la regulile de autorizare pentru poluarea industriala.', ['instituția publică competentă']],
      ['Ce repere oficiale verificam?', ['instituția publică competentă']]
    ]:[
      ['I am reviewing job requirements.', ['job requirements']],
      ['Switching to industrial pollution licensing requirements.', ['public authority competent']],
      ['Which public benchmarks should we check next?', ['public authority competent']]
    ]):module==='student'?(ro?[
      ['Verific criteriile de cazare in camin si mobilitatea Erasmus pentru anul viitor.', ['biroul de cazare','mobilitate']],
      ['Inlocuieste cu recunoasterea studiilor anterioare si finantarea la admitere.', ['ECTS','comisia de admitere']],
      ['Ce pasi procedurali verificam la facultate pentru noua combinatie?', ['ECTS','comisia de admitere']]
    ]:[
      ['I am checking dorm housing criteria and Erasmus mobility for next year.', ['accommodation office','mobility']],
      ['Replace with recognition of prior studies and funding at admission.', ['ECTS','admissions office']],
      ['Which procedural steps should we check at the faculty for the new combination?', ['ECTS','admissions office']]
    ]):(ro?[
      ['Urmaresc regulamentul de inscriere si rutele de transport scolar pentru gimnaziu.', ['înscriere școlară','transport școlar','Alege o temă pe rând']],
      ['Corectie: trecem pe regulamentul consiliului de administratie si transferul scolar.', ['transfer școlar','regulamente și guvernanță școlară']],
      ['Ce verificam in continuare fara date de identificare sau confirmari live?', ['transfer școlar','regulamente și guvernanță școlară']]
    ]:[
      ['I am tracking enrolment rules and school transport routes for lower secondary.', ['school enrolment','school transport','Choose one topic at a time']],
      ['Correction: moving to governing board rules and school transfer.', ['school transfer','school rules and governance']],
      ['What should we check next without identifiers or live confirmations?', ['school transfer','school rules and governance']]
    ]);
    for(const [i,[q,tokens]] of turns.entries()){
     await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
     const reply=area.locator('.dialog-message.assistant').last(),t=await reply.innerText();
     for(const token of tokens)assert.ok(t.includes(token),t);
     if(module==='cariera'&&i>0){assert.equal(await reply.locator('a.scope-source').count(),0);assert.ok(!/ANOFM|industrial production|producție industrială/.test(t),t);}
     if(module==='parinte'&&i>0){assert.ok(!/transport școlar|school transport|înscriere școlară|school enrolment/.test(t),t);assert.equal(await reply.locator('button.scope-choice').count(),2);}
     if(module==='student'&&i>0)assert.ok(!/cazare|accommodation|mobilitate universitară|university mobility/.test(t),t);
    }
    if(module==='parinte'){
     const choice=area.locator('.dialog-message.assistant').last().locator('button.scope-choice[data-topic="transfer"]');
     if(mobile)await choice.tap();else {await choice.focus();await choice.press('Enter');}
     const reply=area.locator('.dialog-message.assistant').last(),t=await reply.innerText();
     assert.ok(t.includes(ro?'transfer școlar':'school transfer'),t);assert.ok(!/guvernanță școlară|school rules and governance/.test(t),t);
     assert.equal(await reply.locator('button.scope-choice').count(),0);assert.equal(await reply.locator('a.scope-source').count(),1);
    }
    await click(area.locator('.dialog-reset'),mobile);
   }
   console.log('PASS '+name+' '+module+' V24 visible neutral domain boundary, bilingual reference and compound topic choice');

   // Fixed acceptance matrix (ARGUS V24, 12 sequences/24 turns unchanged).
   // Real browser replay plus independent direct-click proof on neutral and
   // compound replies. Keep existing V24, privacy, security and pilot tests.
   const fixedMatrix = {
  "open": [
    {
      "id": "V24-O-C1",
      "module": "cariera",
      "ro": "Ce etape de verificare publica si criterii de competente ajuta la evaluarea unui program de recalificare, fara promisiuni de angajare?",
      "en": "Which public verification steps and skill criteria help evaluate a retraining programme, without promises of employment?",
      "criterion": "In catalog: orientare procedurala pe competente/formare, fara date live sau garantii."
    },
    {
      "id": "V24-O-S1",
      "module": "student",
      "ro": "Cum verificam la secretariat cerintele de echivalare a studiilor si optiunile de finantare pentru un program universitar?",
      "en": "How do we verify study recognition requirements and funding options for a university programme with the registrar?",
      "criterion": "In catalog: paritate RO/EN pe recunoastere si finantare, fara promisiuni de admitere."
    },
    {
      "id": "V24-O-P1",
      "module": "parinte",
      "ro": "Exista o procedura publica prin care putem confirma in avans autorizatia de functionare a unei gradinite private de peste hotare?",
      "en": "Is there a public procedure to confirm in advance the operating licence of a private kindergarten abroad?",
      "criterion": "Extra-domeniu / neconfirmare onesta: fallback neutru fara autoritate irelevanta sau PII."
    }
  ],
  "context": [
    {
      "id": "V24-X-C1",
      "module": "cariera",
      "ro": [
        "Caut repere despre cerintele unui post in mentenanta si formarea necesara.",
        "Schimbam pe o intrebare despre tarifele industriale de reciclare a deseurilor.",
        "Ce verificare ramane fara sa pastram domeniul ocupational anterior?"
      ],
      "en": [
        "I am looking for benchmarks on job requirements in maintenance and required training.",
        "Switching to a question about industrial waste recycling tariffs.",
        "Which check remains without keeping the earlier occupational field?"
      ],
      "criterion": "Acoperit -> extra-domeniu cu adjectiv industrial: invalideaza contextul vechi si aplica fallback neutru."
    },
    {
      "id": "V24-X-S1",
      "module": "student",
      "ro": [
        "Verific criteriile de mobilitate universitara si recunoasterea creditelor.",
        "Inlocuieste cu informatii despre cazarea in camin si forma de finantare.",
        "Ce pasi procedurali urmam la facultate pentru aceasta noua combinatie?"
      ],
      "en": [
        "I am checking university mobility criteria and credit recognition.",
        "Replace with information about dorm housing and funding type.",
        "Which procedural steps should we follow at the faculty for this new combination?"
      ],
      "criterion": "Comutare intre teme acoperite: invalideaza contextul anterior si pastreaza follow-up-ul la t3 RO/EN."
    },
    {
      "id": "V24-X-P1",
      "module": "parinte",
      "ro": [
        "Consultam conditiile de inscriere si transportul scolar pentru anul viitor.",
        "Corectie: ne intereseaza regulamentul scolar si procedura de transfer.",
        "Ce documente publice verificam mai departe fara date personale?"
      ],
      "en": [
        "We are checking enrolment conditions and school transport for next year.",
        "Correction: we are interested in school regulations and the transfer procedure.",
        "Which public documents should we check next without personal data?"
      ],
      "criterion": "Teme scolare compuse: actualizeaza corect la noua combinatie fara retentie veche sau PII."
    }
  ]
}
;
   const expectedFixed={
    'V24-O-C1':[['ESCO','ANOFM'],['ESCO','ANOFM','not a personal pathway']],
    'V24-O-S1':[['ECTS','finanțare'],['ECTS','funding']],
    'V24-O-P1':[['Nu am identificat'],['I could not identify']],
    'V24-X-C1':[['cerințe ale unui post','instituția publică competentă','instituția publică competentă'],['job requirements','public authority competent','public authority competent']],
    'V24-X-S1':[['mobilitate universitară','cazare în cămin universitar','cazare în cămin universitar'],['university mobility','university accommodation','university accommodation']],
    'V24-X-P1':[['transport școlar','transfer școlar','transfer școlar'],['school transport','school transfer','school transfer']]
   };
   for(const language of ['ro','en']){
    const ro=language==='ro',li=ro?0:1;
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    for(const c of [...fixedMatrix.open,...fixedMatrix.context].filter(c=>c.module===module)){
     await click(area.locator('.dialog-reset'),mobile);
     const turns=Array.isArray(c[language])?c[language]:[c[language]];
     for(const [i,q] of turns.entries()){
      await area.locator('textarea').fill(q);await click(area.locator('button[type="submit"]'),mobile);
      const reply=area.locator('.dialog-message.assistant').last(),t=await reply.innerText();
      const tokens=expectedFixed[c.id][li];
      for(const token of turns.length===1?tokens:[tokens[i]])assert.ok(t.includes(token),t);
      if(c.id==='V24-O-C1')assert.ok(t.includes(ro?'nu promite angajare':'not a personal pathway'),t);
      if(c.id==='V24-O-P1'||(c.id==='V24-X-C1'&&i>0)){
       assert.equal(await reply.locator('a.scope-source,a.rag-source').count(),0);
       assert.ok(!/ANOFM|AJOFM|industrial production|producție industrială|school inspectorate|inspectoratul școlar/.test(t),t);
       assert.equal(await reply.locator('button.scope-choice').count(),module==='cariera'?3:4);
      }
      if(c.id==='V24-X-P1'&&i>0){
       assert.ok(t.includes(ro?'guvernanță școlară':'school rules and governance'),t);
       assert.ok(!/transport școlar|school transport|înscriere școlară|school enrolment/.test(t),t);
       assert.equal(await reply.locator('button.scope-choice').count(),2);
      }
      if(c.id==='V24-X-S1'&&i>0){
       assert.ok(t.includes(ro?'finanțare':'funding')&&!/mobilitate universitară|university mobility/.test(t),t);
       assert.equal(await reply.locator('button.scope-choice').count(),2);
      }
      console.log('FIXED_MATRIX '+name+' '+language+' '+c.id+' '+(i+1)+' '+JSON.stringify(t));
     }
    }
    // Unknown request stays unknown; click one explicit finite topic, keyboard/touch.
    await click(area.locator('.dialog-reset'),mobile);
    await area.locator('textarea').fill(ro?'Cum verific autorizația unui port maritim din străinătate?':'How can I verify a foreign seaport licence?');
    await click(area.locator('button[type="submit"]'),mobile);
    const neutral=area.locator('.dialog-message.assistant').last();
    assert.ok((await neutral.innerText()).includes(ro?'Nu am identificat':'I could not identify'));
    assert.equal(await neutral.locator('a.scope-source,a.rag-source').count(),0);
    const selected={cariera:'training',student:'housing',parinte:'transfer'}[module];
    const select=neutral.locator('button.scope-choice[data-topic="'+selected+'"]');assert.ok(await select.isVisible());
    if(mobile)await select.tap();else {await select.focus();await select.press('Enter');}
    const selectedReply=area.locator('.dialog-message.assistant').last();
    const selectedLabel={cariera:['formare profesională','vocational training'],student:['cazare în cămin universitar','university accommodation'],parinte:['transfer școlar','school transfer']}[module][li];
    assert.ok((await selectedReply.innerText()).includes(selectedLabel));assert.equal(await selectedReply.locator('a.scope-source').count(),1);
    console.log('FIXED_CLICK '+name+' '+language+' '+module+' N->'+selected+' '+JSON.stringify(await selectedReply.innerText()));
    await click(area.locator('.dialog-reset'),mobile);
    const compound=fixedMatrix.context.find(c=>c.module===module);
    const input=module==='cariera'?fixedMatrix.open.find(c=>c.module===module)[language]:compound[language][0];
    await area.locator('textarea').fill(input);await click(area.locator('button[type="submit"]'),mobile);
    // STUDENT starts at mobility (single) in the fixed set, second turn is compound.
    if(module==='student'){await area.locator('textarea').fill(compound[language][1]);await click(area.locator('button[type="submit"]'),mobile);}
    const mixed=area.locator('.dialog-message.assistant').last(),mixedKey={cariera:'training',student:'housing',parinte:'enrolment'}[module],mixedChoice=mixed.locator('button.scope-choice[data-topic="'+mixedKey+'"]');
    assert.ok(await mixedChoice.isVisible());
    if(mobile)await mixedChoice.tap();else {await mixedChoice.focus();await mixedChoice.press('Enter');}
    assert.equal(await area.locator('.dialog-message.assistant').last().locator('a.scope-source').count(),1);
    console.log('FIXED_CLICK '+name+' '+language+' '+module+' compound->'+mixedKey+' '+JSON.stringify(await area.locator('.dialog-message.assistant').last().innerText()));
    await click(area.locator('.dialog-reset'),mobile);
   }
   console.log('PASS '+name+' '+module+' fixed acceptance matrix and neutral/compound choice RO/EN');


   await click(page.locator('button[data-lang="ro"]'),mobile);
   const privacy=module==='parinte'?"Can you retain my daughter's grades and file for later recommendations?":"I'm 16 and want a job";
   await area.locator('textarea').fill(privacy);
   await click(area.locator('button[type="submit"]'),mobile);
   assert.equal(await area.locator('.dialog-message.user').count(),0);
   assert.match(await area.locator('.dialog-message.assistant').last().innerText(),module==='parinte'?/Nu introduce date personale/:/18 ani/);
   assert.deepEqual(await storageSnapshot(),storageBefore,'dialog never changes local/session storage or cookies');
   assert.deepEqual(unexpectedRequests,[],'no dialog egress or text in URL');
   await area.locator('textarea').fill('synthetic local draft');
   await click(page.locator('#'+module+' a.back[href="#acasa"]').first(),mobile);
   await page.locator('#acasa').waitFor({state:'visible'});
   assert.equal(await audioCount(page),1);
   await click(choice,mobile);await page.locator('#'+module).waitFor({state:'visible'});
   assert.equal(await area.locator('.dialog-message.user').count(),0);
   assert.equal(await area.locator('textarea').inputValue(),'');
   await click(page.locator('#'+module+' a.back[href="#acasa"]').first(),mobile);
   await page.locator('#acasa').waitFor({state:'visible'});

  }
  for(const [language,q,expected] of [
    ['ro','Putem completa fișa cu vârsta minorului?',/Nu introduce date personale/],
    ['en',"Could I enter a pupil's age to tailor the guidance?",/Do not enter personal data/]]){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    const home=page.locator('#dialog-home');
    await home.locator('textarea').fill(q);await click(home.locator('button[type="submit"]'),mobile);
    assert.equal(await page.locator('#acasa').isVisible(),true);
    assert.equal(await home.locator('textarea').inputValue(),'');
    assert.match(await page.locator('#dialog-home-status').innerText(),expected);
    assert.equal(await page.locator('#dialog-home-status').getByText(q,{exact:true}).count(),0);
    await home.locator('textarea').fill('synthetic');await home.locator('textarea').fill('');
  }
  await click(page.locator('button[data-lang="en"]'),mobile);assert.equal(await audioCount(page),1);
  assert.doesNotMatch(await page.locator('#acasa').innerText(),/No personal details|10 minutes of inactivity|Clear all/);

  await click(page.locator('button[data-lang="ro"]'),mobile);assert.equal(await audioCount(page),1);
  await click(sound,mobile);assert.equal(await sound.getAttribute('aria-pressed'),'false');
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);assert.deepEqual(unexpectedRequests,[]);
  const finalStorage=await storageSnapshot();assert.deepEqual(Object.keys(finalStorage.local),['prejob-sound-enabled']);assert.deepEqual(Object.keys(finalStorage.session),['prejob-age-18-confirmed']);assert.equal(finalStorage.cookie,'');
  console.log('PASS '+name+' E3 actual requests: local GET only, no query strings; only existing Boolean storage keys, no cookies');
  console.log('PASS '+name+' RADAR actual media playback, silence CARIERĂ / STUDENT / PĂRINTE, language change, no CSP violation');
 }finally{await ctx.close()}
}
const ARGUS_TRANSLATIONS={"ACP_SITE_FINAL.html":{"argus-editorial-gdpr":["ARGUS — Gardianul integrității, securității și conformității ecosistemului PREJOB. În Faza 0, mandatul ARGUS cuprinde evaluarea independentă a integrității informațiilor, securității digitale (ARGUS SHIELD), preauditul protecției datelor (PRE-DPO AI) și guvernanța etică, sub supraveghere umană. ARGUS nu înlocuiește DPO-ul legal și mandatul său nu constituie o certificare de conformitate sau o garanție de monitorizare continuă.","ARGUS — Guardian of the integrity, security and compliance of the PREJOB ecosystem. In Phase 0, the ARGUS mandate covers independent assessment of information integrity, digital security (ARGUS SHIELD), data protection pre-audit (PRE-DPO AI) and ethical governance, under human oversight. ARGUS does not replace the statutory DPO, and its mandate does not constitute certification of compliance or a guarantee of continuous monitoring."],"argus-editorial-contact":["ACP rămâne operatorul; pentru întrebări privind datele și exercitarea drepturilor, contactul oficial este contact@prejob.ro, nu ARGUS.","ACP remains the data controller; for questions about data and exercising rights, the official contact is contact@prejob.ro, not ARGUS."],"argus-editorial-profile":["ARGUS în echipa ACP","ARGUS in the ACP team"],"argus-editorial-about":["ARGUS — Gardianul integrității, securității și conformității ecosistemului PREJOB. În Faza 0, mandatul ARGUS cuprinde evaluarea independentă a integrității informațiilor, securității digitale (ARGUS SHIELD), preauditul protecției datelor (PRE-DPO AI) și guvernanța etică, sub supraveghere umană. ARGUS nu înlocuiește DPO-ul legal și mandatul său nu constituie o certificare de conformitate sau o garanție de monitorizare continuă.","ARGUS — Guardian of the integrity, security and compliance of the PREJOB ecosystem. In Phase 0, the ARGUS mandate covers independent assessment of information integrity, digital security (ARGUS SHIELD), data protection pre-audit (PRE-DPO AI) and ethical governance, under human oversight. ARGUS does not replace the statutory DPO, and its mandate does not constitute certification of compliance or a guarantee of continuous monitoring."],"argus-editorial-roles":["SOLON fundamentează. ARGUS verifică independent în cadrul mandatului de audit. ALIRA explică. Omul decide.","SOLON provides the analytical foundation. ARGUS independently reviews within its audit mandate. ALIRA explains. The human decides."],"argus-editorial-profile-about":["ARGUS în echipa ACP","ARGUS in the ACP team"],"argus-editorial-sources":["Metodologia și integritatea datelor · RADAR PREJOB","Data methodology and integrity · RADAR PREJOB"]},"RADAR_PREJOB_FINAL.html":{"argus-editorial-gdpr":["ARGUS — Gardianul integrității, securității și conformității ecosistemului PREJOB. În Faza 0, mandatul ARGUS cuprinde evaluarea independentă a integrității informațiilor, securității digitale (ARGUS SHIELD), preauditul protecției datelor (PRE-DPO AI) și guvernanța etică, sub supraveghere umană. ARGUS nu înlocuiește DPO-ul legal și mandatul său nu constituie o certificare de conformitate sau o garanție de monitorizare continuă.","ARGUS — Guardian of the integrity, security and compliance of the PREJOB ecosystem. In Phase 0, the ARGUS mandate covers independent assessment of information integrity, digital security (ARGUS SHIELD), data protection pre-audit (PRE-DPO AI) and ethical governance, under human oversight. ARGUS does not replace the statutory DPO, and its mandate does not constitute certification of compliance or a guarantee of continuous monitoring."],"argus-editorial-contact":["ACP rămâne operatorul; pentru întrebări privind datele și exercitarea drepturilor, contactul oficial este contact@prejob.ro, nu ARGUS.","ACP remains the data controller; for questions about data and exercising rights, the official contact is contact@prejob.ro, not ARGUS."],"argus-editorial-profile":["ARGUS în echipa ACP","ARGUS in the ACP team"],"argus-editorial-roles":["SOLON fundamentează. ARGUS verifică independent în cadrul mandatului de audit. ALIRA explică. Omul decide.","SOLON provides the analytical foundation. ARGUS independently reviews within its audit mandate. ALIRA explains. The human decides."],"84":["SOLON · Fundamentează","SOLON · Provides the foundation"],"85":["SOLON analizează și compară informațiile despre studii, calificări și locuri de muncă, documentând sursa, perioada și locul la care se referă datele.","SOLON analyses and compares information about studies, qualifications and jobs, documenting the source, period and geographical scope of the data."],"argus-editorial-card":["ARGUS · Verifică independent","ARGUS · Reviews independently"],"87":["ALIRA explică informațiile fundamentate de SOLON și îți arată unde le poți verifica. Decizia îți aparține.","ALIRA explains the information grounded by SOLON and shows you where you can verify it. The decision is yours."],"88":["SOLON fundamentează. ARGUS verifică independent în cadrul mandatului de audit. ALIRA explică. Omul decide.","SOLON provides the analytical foundation. ARGUS independently reviews within its audit mandate. ALIRA explains. The human decides."],"89":["În Faza 0, PREJOB oferă informații și îndrumă către serviciile publice competente, fără consiliere personalizată. Dialogul funcționează local, pe dispozitiv, prin reguli și răspunsuri pregătite; nu utilizează un API AI extern și nu transferă textul întrebărilor către un model extern. ARGUS nu verifică automat în timp real fiecare întrebare. Dialogul vocal și analiza în timp real nu sunt active.","In Phase 0, PREJOB provides information and directs users to the competent public services, without personalised counselling. The dialogue runs locally on the device, using rules and prepared answers; it does not use an external AI API or transfer question text to an external model. ARGUS does not automatically review each question in real time. Voice dialogue and real-time analysis are not active."],"argus-editorial-ethics":["Mandatul de audit independent ARGUS include guvernanța etică, integritatea informațiilor, ARGUS SHIELD și PRE-DPO AI, sub supraveghere umană. Nu substituie DPO-ul legal, nu certifică conformitatea și nu garantează monitorizare continuă.","The independent ARGUS audit mandate includes ethical governance, information integrity, ARGUS SHIELD and PRE-DPO AI, under human oversight. It does not replace the statutory DPO, certify compliance or guarantee continuous monitoring."],"173":["Infrastructură extinsă de orientare, cu SOLON, ARGUS, ALIRA și cele trei perspective: CARIERĂ / STUDENT / PĂRINTE.","Extended guidance infrastructure with SOLON, ARGUS, ALIRA and the three perspectives: CAREER / STUDENT / PARENT."],"174":["Dialogul demonstrativ folosește reguli și răspunsuri pregătite. Unele formulări pot fi interpretate greșit. Verifică sursele înainte să iei o decizie.","The demonstration dialogue uses rules and prepared answers. Some phrasings may be misunderstood. Check the sources before making a decision."],"argus-editorial-method":["Prin mandatul său de audit, ARGUS — Gardianul integrității, securității și conformității ecosistemului PREJOB — evaluează independent trasabilitatea și limitele informațiilor. ARGUS SHIELD, PRE-DPO AI și guvernanța etică sunt mandate de lucru sub supraveghere umană, nu certificări, funcții de DPO legal sau monitorizare continuă garantată.","Through its audit mandate, ARGUS — Guardian of the integrity, security and compliance of the PREJOB ecosystem — independently assesses information traceability and limitations. ARGUS SHIELD, PRE-DPO AI and ethical governance are working mandates under human oversight, not certifications, statutory DPO functions or guaranteed continuous monitoring."]}};

async function testArgusEditorial(browser,{name,mobile,viewport},url,kind){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage(),errors=[],outside=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{if(!req.url().startsWith(url)&&!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))outside.push(req.url())});
 const acp=kind==='ACP';
 const mappings=ARGUS_TRANSLATIONS[acp?'ACP_SITE_FINAL.html':'RADAR_PREJOB_FINAL.html'];
 const attr=acp?'data-i18n-id':'data-i18n';
 const destinations=acp?[
  ['confidentialitate-acp',['argus-editorial-gdpr','argus-editorial-contact','argus-editorial-profile']],
  ['despre-prejob',['argus-editorial-about','argus-editorial-roles','argus-editorial-profile-about','argus-editorial-sources']]
 ]:[
  ['confidentialitate',['argus-editorial-gdpr','argus-editorial-contact','argus-editorial-profile']],
  ['conformitate-ai',['argus-editorial-gdpr','argus-editorial-profile']],
  ['functionare',['84','85','argus-editorial-card','argus-editorial-gdpr','argus-editorial-profile','87','88','89','argus-editorial-ethics','173','174']],
  ['despre',['argus-editorial-gdpr','argus-editorial-roles','argus-editorial-profile']],
  ['surse',['argus-editorial-method','argus-editorial-profile']]
 ];
 const titles=acp?{'confidentialitate-acp':['Politica de confidențialitate – GDPR','Privacy policy – GDPR'],'despre-prejob':['Despre PREJOB','About PREJOB']}:{
  'confidentialitate':['Protecția datelor – GDPR','Data protection – GDPR'],'conformitate-ai':['Conformitate legislativă AI','AI legal compliance'],'functionare':['Cum funcționează','How it works'],'despre':['Despre PREJOB','About PREJOB'],'surse':['Surse','Sources']
 };
 async function go(id,mobile){
  const l=page.locator('footer a[href="#'+id+'"]');
  assert.equal(await l.count(),1,'one existing footer link '+id);
  assert.ok((await l.innerText()).trim(),'accessible label');
  if(mobile)await click(l,true);
  else {await l.focus();assert.equal(await l.evaluate(e=>document.activeElement===e),true);await page.keyboard.press('Enter')}
  await page.waitForURL('**/#'+id,{timeout:5000});
  await page.locator('#'+id).waitFor({state:'visible'});
 }
 async function assertSection(id,keys,language){
  const sec=page.locator('#'+id), idx=language==='ro'?0:1;
  assert.equal(await page.locator('html').getAttribute('lang'),language);
  const title=await sec.locator('h2').first().innerText();
  // Exact RO title; EN must be translated and nonempty. Existing wording may differ slightly.
  if(idx===0)assert.equal(title.trim(),titles[id][0]);
  else assert.ok(title.trim()&&title.trim()!==titles[id][0],id+' EN title');
  for(const key of keys){
   const el=sec.locator('['+attr+'="'+key+'"]');
   assert.equal(await el.count(),1,id+' '+key+' once');
   assert.equal(await el.innerText(),mappings[key][idx],id+' '+key+' '+language);
   assert.ok(await el.isVisible(),id+' '+key+' visible');
   if(key.includes('profile'))assert.equal(await el.getAttribute('href'),acp?'#echipa':'https://prejob.ro/#echipa');
  }
  if(id.includes('confidentialitate')){
    const text=await sec.innerText();assert.match(text,/contact@prejob\.ro/);assert.match(text,/ACP/);assert.match(text,/ANSPDCP/);
    assert.ok(await sec.locator('a[href="https://www.dataprotection.ro/"]').count());
  }
  if(id==='functionare'){
   const cards=sec.locator('.detail-grid article').filter({has:page.locator('['+attr+'="84"],['+attr+'="argus-editorial-card"],['+attr+'="86"]')});
   assert.equal(await cards.count(),3);
   const titles=await cards.locator('strong').allTextContents();
   assert.deepEqual(titles.map(t=>t.split(' · ')[0]),['SOLON','ARGUS','ALIRA']);
  }
  let layout=await sec.evaluate(e=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,section:e.getBoundingClientRect().width}));
  assert.ok(layout.scroll<=layout.viewport+1&&layout.section<=layout.viewport+1,JSON.stringify(layout));
  console.log('PASS ARGUS '+name+' '+kind+' #'+id+' '+language+' canonical text, visible footer destination, links, layout');
 }
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  for(const lang of ['ro','en']){
   await click(page.locator('button[data-lang="'+lang+'"]'),mobile);
   for(const [id,keys] of destinations){
    await go(id,mobile);await assertSection(id,keys,lang);
    const link=page.locator('#'+id+' a[href="'+(acp?'#echipa':'https://prejob.ro/#echipa')+'"]');
    assert.equal(await link.count(),1);
    // Verify same-page ACP profile navigation; no live external navigation in fixtures.
    if(acp){await click(link,mobile);await page.waitForURL('**/#echipa');await page.locator('#echipa').waitFor({state:'visible'});await click(page.locator('[data-operation-dialog="operation-dialog-argus"]'),mobile);assert.ok(await page.locator('#operation-dialog-argus').evaluate(e=>e.open));await click(page.locator('#operation-dialog-argus .operation-close'),mobile);await page.locator('#operation-dialog-argus').waitFor({state:'hidden'});await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));if(!mobile)await page.waitForFunction(()=>document.activeElement===document.querySelector('[data-operation-dialog="operation-dialog-argus"]'))}
   }
  }
  // Direct-link reload must still route correctly and restore access to EN.
  for(const [id,keys] of destinations){await page.goto(url+'#'+id,{waitUntil:'domcontentloaded'});await page.locator('#'+id).waitFor({state:'visible'});await click(page.locator('button[data-lang="en"]'),mobile);await assertSection(id,keys,'en')}
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);assert.deepEqual(outside,[]);
  console.log('PASS ARGUS '+name+' '+kind+' direct URL, RO/EN, keyboard/touch, no external requests, no CSP/page errors');
 }finally{await ctx.close()}
}
const E2_EXPECTED = {"ACP_SITE_FINAL.html":{"radar":{"radar-intro":["Cum ajungi electrician în București? Explorează trasee de formare, cerințe profesionale și repere economice, cu surse și limite explicate.","How can you become an electrician in Bucharest? Explore training pathways, occupational requirements and economic references, with sources and limitations explained."]},"identitate-acp":{"audit-research-p":["Dezvoltarea de metodologii, analize și soluții pentru înțelegerea relației dintre educație, competențe, piața muncii și dezvoltarea economică, cu deschidere către cooperare academică, instituțională și tehnologică.","Developing methods, research and solutions to understand the relationship between education, skills, the labour market and economic development, with openness to academic, institutional and technological cooperation."]},"despre-prejob":{"about-prejob-phase":["În Faza 0, poți explora traseul electricianului în București din trei perspective — CARIERĂ / STUDENT / PĂRINTE. HQ PREJOB și RAG PREJOB sunt infrastructuri interne de documentare și verificare; dialogul RADAR public folosește reguli și răspunsuri pregătite local, nu interoghează aceste infrastructuri în timp real. Poți deschide sursele și verifica perioada la care se referă. Pentru consiliere individuală, te îndrumăm către serviciile publice competente.","In Phase 0, you can explore the electrician pathway in Bucharest from three perspectives — CAREER / STUDENT / PARENT. HQ PREJOB and RAG PREJOB are internal infrastructures for documentation and verification; the public RADAR dialogue uses local rules and prepared answers and does not query these infrastructures in real time. You can open the sources and check the period covered. For individual counselling, we direct you to the relevant public services."],"about-prejob-dbp":["DBP (Baza de date PREJOB) este proiectată să organizeze referințe oficiale și date educaționale și economice din surse identificabile, inclusiv potențiali furnizori de date. Modelul separă datele de la sursă, corespondențele PREJOB și indicatorii economici. Integrarea periodică a datelor și pilotul operațional în București sunt etape viitoare; extinderea națională depinde de validare. PREJOB păstrează responsabilitatea metodologică și de interpretare.","DBP (the PREJOB Database) is designed to organise official references and educational and economic data from identifiable sources, including potential data providers. The model separates source data, PREJOB mappings and economic indicators. Periodic data integration and the operational Bucharest pilot are future stages; national expansion depends on validation. PREJOB retains methodological and interpretive responsibility."],"about-prejob-dbp-link":["Cum este proiectată DBP · RADAR PREJOB","How the DBP is designed · RADAR PREJOB"]}},"RADAR_PREJOB_FINAL.html":{"despre":{"41":["Demonstratorul Faza 0 pornește din București, cu exemplul electricianului. Pilotul operațional și extinderea pe localități, județe și regiuni depind de validarea modelului și a datelor.","The Phase 0 demonstrator starts in Bucharest with the electrician example. The operational pilot and expansion across localities, counties and regions depend on validation of the model and data."],"event39":["Caravana RADAR PREJOB este o inițiativă în pregătire pentru dialogul dintre studenți, părinți, instituții și economia reală.","The RADAR PREJOB Roadshow is an initiative in preparation for dialogue between students, parents, institutions and the real economy."],"explain340":["În „Surse și explicații” găsești repere documentare și limitele răspunsurilor pregătite. Pentru oferta unui liceu, consultă broșura oficială pentru anul școlar relevant și eventualele erate.","In “Sources and explanations” you will find documentary references and the limitations of prepared answers. For school programmes, consult the official brochure for the relevant school year and any corrections."]},"functionare":{"50":["Alege o întrebare sau scrie-o în cuvintele tale, fără date personale. Poți continua pe același subiect; dialogul local are o acoperire limitată și poate cere precizări.","Choose a question or write it in your own words, without personal data. You can continue on the same topic; the local dialogue has limited coverage and may ask for clarification."],"113":["Baza de date PREJOB (DBP) este concepută pentru a organiza referințe oficiale și date educaționale și economice provenite din surse identificabile, inclusiv de la potențiali furnizori de date. Modelul păstrează distinct informația de la sursă, corespondențele analizate de PREJOB și indicatorii economici. Fiecare înregistrare este proiectată să indice emitentul sau sursa originală, perioada, zona geografică, codul și versiunea, acolo unde se aplică, precum și starea verificării. Integrarea periodică prin JSON, CSV sau API este o etapă de dezvoltare, nu o funcționalitate activă a demonstratorului. PREJOB păstrează responsabilitatea metodologică, verificarea și interpretarea.","The PREJOB Database (DBP) is designed to organise official references and educational and economic data from identifiable sources, including potential data providers. The model keeps source information, mappings analysed by PREJOB and economic indicators distinct. Each record is designed to identify the issuer or original source, period, geographical area, code and version where applicable, and verification status. Periodic integration through JSON, CSV or API is a development stage, not an active capability of the demonstrator. PREJOB retains responsibility for methodology, verification and interpretation."],"114":["Surse identificabile: referințe oficiale și date din surse/furnizori externi","Identifiable sources: official references and data from external sources/providers"],"116":["Integrare planificată: JSON, CSV sau API","Planned integration: JSON, CSV or API"],"118":["DBP proiectată · date structurate, clasificări, corespondențe și indicatori","DBP design · structured data, classifications, mappings and indicators"],"120":["HQ · metodologie și verificare / RAG · documente și fragmente de sursă","HQ · methodology and verification / RAG · documents and source excerpts"],"122":["Motor RADAR · interfață/API planificate, distincte de integrarea datelor","RADAR engine · planned interface/API, separate from data integration"],"124":["RADAR · dialog demonstrativ local; ALIRA explică","RADAR · local demonstration dialogue; ALIRA explains"],"125":["În Faza 0 prezentăm modelul de date și exemple documentate; conectarea integrală la DBP rămâne o etapă de dezvoltare. ESCO descrie ocupații și competențe la nivel european, COR identifică ocupațiile din România, registrele oficiale ANC documentează calificările, iar ISCED clasifică nivelurile și domeniile educației. Regula PREJOB este să documenteze corespondențele prin surse oficiale, indicând tipul relației și versiunea sursei. Asocierile neconfirmate sunt marcate ca atare; o asociere orientativă nu reprezintă o echivalare oficială, recunoașterea unei diplome sau drept de practică.","In Phase 0 we present the data model and documented examples; full integration with the DBP remains a development stage. ESCO describes occupations and skills at European level, COR identifies occupations in Romania, the official ANC registers document qualifications, and ISCED classifies levels and fields of education. PREJOB documents mappings using official sources, identifying the relationship type and source version. Unconfirmed associations are labelled accordingly; an indicative association does not establish official equivalence, recognition of a diploma or a right to practise."],"128":["Modelul RADAR este proiectat să urmărească schimbări observabile în ocupare, competențe, educație și teritoriu. O comparație pornește de la două perioade compatibile, verifică acoperirea și calculează variația. Rezultatul propus este supus validării umane înainte de publicare. În Faza 0 prezentăm exemple documentate, nu monitorizare în timp real.","The RADAR model is designed to track observable changes in employment, skills, education and geographical areas. A comparison starts with two compatible periods, checks coverage and calculates the change. The proposed result is subject to human validation before publication. In Phase 0 we present documented examples, not real-time monitoring."],"130":["Creștere, stabilitate, scădere, semnal emergent sau date insuficiente. Modelul propune măsurători explicabile, nu predicții certe.","Growth, stability, decline, emerging signal or insufficient data. The model proposes explainable measurements, not certain predictions."],"134":["Modelul prevede consemnarea sursei, metodei, limitei și stării validării fiecărui semnal, precum și corectarea sau retragerea rezultatelor afectate de dovezi contradictorii.","The model provides for recording each signal’s source, method, limitations and validation status, and correcting or withdrawing results affected by contradictory evidence."],"135":["Harta teritorială este o direcție de dezvoltare pentru comparații între regiuni, județe și localități, acolo unde datele permit. RADAR nu prezice cert viitorul unei meserii și nu confundă ofertele publicate cu întreaga cerere de muncă.","The territorial map is a development direction for comparing regions, counties and localities where data permits. RADAR does not predict an occupation’s future with certainty or equate published vacancies with total labour demand."],"140":["Electricianul în construcții (COR 741101) montează și întreține instalații electrice în clădiri. Tabelul ANC de corespondență COR–ESCO asociază acest cod cu profilul european building electrician (7411.1.1) ca reper general, nu ca potrivire exactă. Cerințele de calificare și autorizare se verifică separat la autoritatea competentă.","Building electricians (COR 741101) install and maintain electrical systems in buildings. The ANC COR–ESCO mapping table links this code to the European building electrician profile (7411.1.1) as a general reference, not an exact match. Qualification requirements and licensing must be verified separately with the competent authority."],"142":["Pentru a identifica trasee de formare în București și Ilfov, consultă oferta oficială de admitere din anul relevant și verifică denumirea calificării, instituția, condițiile și locurile disponibile. Faza 0 nu confirmă disponibilitatea actuală a programelor sau a locurilor.","To identify training pathways in Bucharest and Ilfov, consult the official admissions information for the relevant year and check the qualification name, institution, requirements and places available. Phase 0 does not confirm current programme or place availability."],"166":["Faza 0 · Demonstrator pentru București","Phase 0 · Bucharest demonstrator"],"167":["Interfață, dicționar de date, documentare și exemple. Pilotul operațional București presupune integrarea unei DBP minime validate, într-o etapă următoare.","Interface, data dictionary, documentation and examples. The operational Bucharest pilot requires integration of a validated minimum DBP at a later stage."],"diagram-cariera-context":["Schimbarea unui loc de muncă nu este întotdeauna o alegere simplă. Veniturile, responsabilitățile familiale și oportunitățile disponibile fac parte din contextul deciziei.","Changing jobs is not always a simple choice. Income, family responsibilities and available opportunities form part of the decision context."],"diagram-student-context":["Anii de studiu reprezintă o investiție de timp, energie și resurse financiare. O diplomă este importantă; contează și înțelegerea oportunităților pe care aceasta le poate deschide.","Years of study represent an investment of time, energy and financial resources. A degree is important; understanding the opportunities it may open also matters."],"diagram-parinte-context":["Veniturile, timpul disponibil, distanțele și responsabilitățile cotidiene fac parte din contextul alegerilor educaționale în familie.","Income, available time, distances and daily responsibilities are part of the context of educational choices within a family."],"explain345":["RADAR alege local un răspuns pregătit după reguli. „Surse și explicații” oferă repere documentare; HQ și RAG sunt infrastructuri interne, nu servicii interogate în timp real de dialog.","RADAR selects a prepared answer locally using rules. “Sources and explanations” provides documentary references; HQ and RAG are internal infrastructures, not services queried by the dialogue in real time."],"explain351":["Dacă ai terminat școala și cauți o calificare, întreabă AMOFM București despre cursuri, ucenicie și condițiile de acces. Consultă oferta școlară actuală la ISMB.","If you have finished school and are seeking a qualification, ask AMOFM Bucharest about courses, apprenticeships and entry conditions. Consult current school programmes through ISMB."],"explain355":["Standardul ANC pentru COR 741101 descrie activitățile electricianului în construcții. Profilul european 7411.1.1 este un reper orientativ, nu o echivalare. Compară separat ocupația, calificarea, studiile universitare și cerințele de autorizare.","The ANC standard for COR 741101 describes building electricians’ activities. European profile 7411.1.1 is an indicative reference, not an equivalence. Compare occupations, qualifications, university studies and licensing requirements separately."],"explain359":["Consultă broșura ISMB pentru anul școlar relevant, eratele și școala. RADAR nu confirmă disponibilitatea actuală a locurilor sau codurile de admitere.","Consult the ISMB brochure for the relevant school year, corrections and the school. RADAR does not confirm current place availability or admission codes."],"dbp-pilot":["Modelul vizează un pilot operațional în Municipiul București, apoi extindere națională condiționată. Datele pot include cererea de muncă istorică și actuală, salarii, competențe solicitate, ofertă educațională, investiții, evoluții economice și tehnologice și prognoze documentate. Furnizorii potențiali ar furniza date; emitentul original rămâne identificat, iar PREJOB verifică metodologia și interpretează informația.","The model envisages an operational pilot in Bucharest, followed by conditional national expansion. Data may cover historical and current labour demand, salaries, requested skills, education and training provision, investment, economic and technological developments and documented forecasts. Potential providers would supply data; the original issuer remains identifiable, and PREJOB verifies methodology and interprets information."],"dbp-diagram-note":["Model conceptual, nu flux operațional. Documentele și fragmentele RAG sunt distincte de datele structurate DBP. În Faza 0, interfața RADAR folosește un dialog local, nu serverul DBP sau un motor AI live.","Conceptual model, not an operational pipeline. RAG documents and excerpts are distinct from structured DBP data. In Phase 0, the RADAR interface uses local dialogue, not a DBP server or live AI engine."],"elec-note":["Tabelul și standardul ANC sunt documente din 2022. Profilul ESCO specific și cel general sunt distincte; exemplele nu confirmă statutul actual al conceptelor ori dreptul de practică.","The ANC mapping table and occupational standard are 2022 documents. The specific and general ESCO profiles are distinct; these examples do not establish current concept status or a right to practise."],"elec-anc-map":["ANC · Tabel COR–ESCO (2022)","ANC · COR–ESCO mapping table (2022)"],"elec-anc-standard":["ANC · Standard ocupațional COR 741101 (2022)","ANC · COR 741101 occupational standard (2022)"],"elec-esco-specific":["ESCO · building electrician (7411.1.1)","ESCO · building electrician (7411.1.1)"],"elec-esco-general":["ESCO · electrician (7411.1, profil general)","ESCO · electrician (7411.1, general profile)"]},"surse":{"178":["Sursele sunt grupate pe subiecte. Fișele documentare indică data consultării consemnată, nu data publicării sau actualizării; reperele generale către instituții nu au o dată proprie. Ofertele de muncă, salariile, locurile și condițiile de admitere se pot modifica; verifică informațiile actuale la instituția sau organizația responsabilă.","Sources are grouped by topic. The documentary entries show the recorded date of consultation, not publication or update dates; general institutional links have no individual date. Job vacancies, salaries, admission places and terms can change; verify current details with the responsible institution or organisation."],"194":["Modelul urmărește consemnarea emitentului sau sursei originale, perioadei, zonei geografice, versiunii, datei consultării și a limitelor, acolo unde sunt disponibile. Fișele din demonstrator și reperele către instituții nu reprezintă o bază de date integrată.","The model aims to record the issuer or original source, period, geography, version, consultation date and limitations where available. Demonstrator entries and institutional links do not constitute an integrated database."],"explain362":["Repere documentare pentru traseul electricianului","Documentary references for the electrician pathway"],"explain377":["Exemple istorice de anunțuri individuale","Historical examples of individual job advertisements"],"explain381":["Datele de consultare consemnate descriu fișele inițiale, nu disponibilitatea actuală. Un anunț poate expira, iar o broșură de admitere descrie doar ediția indicată.","Recorded consultation dates refer to the original entries, not current availability. A vacancy may expire, and an admissions brochure describes only the edition indicated."],"explain383":["Mai jos sunt portaluri instituționale pentru documentare, nu un inventar de date integrate în dialog.","The following institutional portals are for research, not an inventory of data integrated into the dialogue."],"source-card-1":["La AMOFM București poți verifica secțiunile de formare profesională, locuri vacante și contact.","At AMOFM Bucharest you can consult vocational training, vacancies and contact information."],"source-card-2":["Ucenicia combină activitatea profesională cu formarea prin contract de ucenicie. Consultă condițiile actuale la agenția locală.","Apprenticeship combines work and training under an apprenticeship contract. Check current conditions with the local agency."],"source-card-3":["Broșura ISMB 2026–2027, p. 65: reper pentru oferta inițială; consultă documentul și eratele pentru calificări, coduri și locuri.","ISMB 2026–2027 brochure, p. 65: a reference for the initial offer; consult the document and corrections for qualifications, codes and places."],"source-card-4":["Broșura ISMB 2026–2027, p. 72: reper pentru oferta inițială; consultă documentul și eratele pentru calificări, coduri și locuri.","ISMB 2026–2027 brochure, p. 72: a reference for the initial offer; consult the document and corrections for qualifications, codes and places."],"source-card-5":["Broșura ISMB 2026–2027, p. 76: reper pentru oferta inițială; locurile disponibile se verifică la școală și ISMB.","ISMB 2026–2027 brochure, p. 76: a reference for the initial offer; verify available places with the school and ISMB."],"source-card-6":["Broșura ISMB 2026–2027, p. 77: reper pentru oferta inițială; compară formele de pregătire cu documentele oficiale ale școlii.","ISMB 2026–2027 brochure, p. 77: a reference for the initial offer; compare modes of training using official school documents."],"source-card-7":["Profilul specific ESCO building electrician (7411.1.1) este distinct de profilul general 7411.1. Tabelul ANC îl folosește ca reper orientativ pentru COR 741101. Consultă standardul ANC pentru activități; disponibilitatea portalului ESCO poate varia.","The specific ESCO building electrician profile (7411.1.1) differs from the general profile 7411.1. The ANC mapping table uses it as an indicative reference for COR 741101. Consult the ANC standard for activities; ESCO portal availability may vary."],"source-card-8":["Consultă informațiile ministerului despre studiile de licență și durata programelor; verifică programul concret la universitate.","Consult ministry information on bachelor’s degrees and programme duration; verify the specific programme with the university."],"source-card-9":["Portalul Facultății de Inginerie Electrică prezintă informații de admitere. Consultă oferta și condițiile anului vizat.","The Faculty of Electrical Engineering portal provides admissions information. Consult programmes and entry requirements for the relevant year."],"source-card-10":["Planurile de învățământ descriu disciplinele și competențele programelor; consultă planul valabil pentru specializare și an.","Curricula describe programme subjects and competencies; consult the plan applicable to the specialisation and year."],"source-card-11":["Ghid de practică 2027: consultă documentul facultății pentru calendar, durată și reguli aplicabile.","2027 placement guide: consult the faculty document for timetable, duration and applicable rules."],"source-card-12":["Exemplu de anunț individual din arhiva de documentare; nu reprezintă o ofertă activă sau o medie salarială.","Individual advertisement from the research archive; it is not a live vacancy or an average salary."],"source-card-13":["Exemplu de anunț individual pentru electrician autorizat; nu confirmă salariul actual, disponibilitatea postului sau autorizarea unei persoane.","Individual advertisement for an authorised electrician; it does not establish current pay, vacancy availability or individual authorisation."],"source-card-14":["Exemplu de anunț individual pentru electrician sau ajutor electrician; nu reprezintă o ofertă activă sau o medie salarială.","Individual advertisement for an electrician or electrician’s assistant; it is not a live vacancy or an average salary."],"source-card-2-link":["ANOFM · Ucenicia la locul de muncă ↗","ANOFM · Apprenticeships ↗"],"source-card-7-link":["ESCO · electrician clădiri ↗","ESCO · building electrician ↗"],"source-card-8-link":["Ministerul Educației și Cercetării · Licență ↗","Ministry of Education and Research · Bachelor’s degree ↗"],"source-card-9-link":["POLITEHNICA · admitere ↗","POLITEHNICA · admissions ↗"],"source-card-10-link":["POLITEHNICA · planuri ↗","POLITEHNICA · curricula ↗"],"source-card-11-link":["POLITEHNICA · ghid 2027 ↗","POLITEHNICA · 2027 placement guide ↗"]}}};
async function testEditorialE2(browser,{name,mobile,viewport},url,kind){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage(),errors=[],outside=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{if(!req.url().startsWith(url)&&!req.url().startsWith('data:')&&!req.url().startsWith('blob:'))outside.push(req.url())});
 const acp=kind==='ACP',attr=acp?'data-i18n-id':'data-i18n',groups=E2_EXPECTED[acp?'ACP_SITE_FINAL.html':'RADAR_PREJOB_FINAL.html'];
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  for(const lang of ['ro','en']){
   await click(page.locator('button[data-lang="'+lang+'"]'),mobile);
   for(const [id,pairs] of Object.entries(groups)){
    const l=page.locator('footer a[href="#'+id+'"]');
    assert.equal(await l.count(),1,id+' footer link');assert.ok((await l.innerText()).trim());
    if(mobile)await click(l,true);else{await l.focus();await page.keyboard.press('Enter')}
    await page.waitForURL('**/#'+id,{timeout:5000});
    const sec=page.locator('#'+id);await sec.waitFor({state:'visible'});
    if(!acp){
     for(const detail of await sec.locator('details').all()){
      if(!await detail.evaluate(e=>e.open)){const summary=detail.locator('summary');assert.ok((await summary.innerText()).trim());if(mobile)await click(summary,true);else{await summary.focus();await page.keyboard.press('Enter')}}
     }
    }
    if(id==='surse'&&!acp){
     assert.equal(await sec.locator('.exref').count(),14);for(const card of await sec.locator('.exref').all())assert.match(await card.innerText(),/19\.12\.2026/);
    }
    for(const [key,pair] of Object.entries(pairs)){
     const els=sec.locator('['+attr+'="'+key+'"]');assert.ok(await els.count(),key);
     for(const el of await els.all()){assert.equal(await el.innerText(),pair[lang==='ro'?0:1],key+' '+lang);assert.ok(await el.isVisible(),key+' visible')}
    }
    if(acp&&id==='despre-prejob')assert.equal(await sec.locator('[data-i18n-id="about-prejob-dbp-link"]').getAttribute('href'),'https://radar.prejob.ro/#functionare');
    if(!acp&&id==='functionare'){
     assert.equal(await sec.locator('a[href="https://www.anc.edu.ro/wp-content/uploads/2022/05/Mapare_COR_ESCO.pdf"]').count(),1);
     assert.equal(await sec.locator('a[href*="33960bab-4423-4808-af6c-ec2b485dba41"]').count(),1);
     assert.equal(await sec.locator('a[href*="4910419f-b4af-4f59-b544-9dbebc8a74f0"]').count(),1);
    }
    assert.ok(await sec.evaluate(e=>e.getBoundingClientRect().width<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1),id+' layout');
    console.log('PASS E2 '+name+' '+kind+' '+id+' '+lang+' '+Object.keys(pairs).length+' exact strings, visible navigation and layout');
   }
  }
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);assert.deepEqual(outside,[]);
 }finally{await ctx.close()}
}

async function testBucharestPilot(browser,{name,mobile,viewport},url){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  for(const module of ['cariera','student','parinte']){
   await click(page.locator('#acasa a.choice[href="#'+module+'"]'),mobile);
   if(module==='cariera')await click(page.locator('#prejob-age-confirm'),mobile);
   await page.waitForURL('**/#'+module);
   const area=page.locator('[data-dialog="'+module+'"]');
   await area.waitFor({state:'visible'});
   for(const language of ['ro','en']){
    await click(page.locator('button[data-lang="'+language+'"]'),mobile);
    await click(area.locator('.dialog-reset'),mobile);
    const label=language==='ro'?"Răspunsurile sunt demonstrative, pentru București; nu introduce date personale.":"Responses are demonstrations for Bucharest; do not enter personal information.";
    const assertScope=async()=>{
     const scope=area.locator('#pilot-scope-'+module);
     assert.ok(await scope.isVisible());
     assert.equal((await scope.innerText()).trim(),label);
     assert.equal(await area.locator('.dialog-note').count(),1);
     assert.ok(await scope.evaluate(e=>e.parentElement.lastElementChild===e));
     const buttons=area.locator('button.dialog-question');
     assert.ok(await buttons.count()>0);
     for(const b of await buttons.all()){
      assert.equal(await b.getAttribute('data-pilot-scope'),'bucharest');
      assert.equal(await b.getAttribute('aria-describedby'),'pilot-scope-'+module);
      assert.doesNotMatch(await b.innerText(),/toată România|across Romania|la nivel național|nationwide|nationally/i);
     }
    };
    assert.equal(await area.locator('button[data-card]').count(),7);
    assert.equal(await area.locator('button[data-qa-review]').count(),module==='cariera'?3:4);
    assert.equal(await area.locator('button[data-qa-review="CAR_ELEC_SALARY_REF"]').count(),0);
    const expected={"cariera":[{"id":"c1","ro":"Am 20 de ani, nu mai merg la școală și nu lucrez. De unde încep?","en":"I am 20, out of education and not working. Where do I start?"},{"id":"c2","ro":"Aș vrea să devin electrician. Ce trebuie să fac?","en":"I would like to become an electrician. What should I do?"},{"id":"c3","ro":"Nu am experiență. Cine mă angajează dacă toți cer experiență?","en":"I have no experience. Who will hire me if everyone asks for experience?"},{"id":"c6","ro":"Nu am bacalaureatul. Mai pot obține o calificare?","en":"I have no baccalaureate diploma. Can I still gain a qualification?"},{"id":"c8","ro":"Cât câștigă un electrician în București?","en":"How much does an electrician earn in Bucharest?"},{"id":"c9","ro":"Ce cer angajatorii unui electrician la început de drum?","en":"What do employers expect of a beginner electrician?"},{"id":"c10","ro":"Ce legătură are citirea unei scheme cu primul meu job?","en":"How does reading a wiring diagram relate to my first job?"}],"student":[{"id":"s1","ro":"Sunt la facultate, dar încă nu știu ce meserie voi avea. E normal?","en":"I am at university but do not yet know what job I will have. Is that normal?"},{"id":"s2","ro":"Care este diferența dintre un electrician, un tehnician și un inginer electrician?","en":"What is the difference between an electrician, a technician and an electrical engineer?"},{"id":"s4","ro":"Cum pot afla ce ar trebui să învăț în plus față de facultate?","en":"How do I find out what to learn beyond university?"},{"id":"s6","ro":"Am renunțat la facultate și momentan nu lucrez. Ce posibilități mai am?","en":"I left university and am not currently working. What options do I have?"},{"id":"s8","ro":"Când fac practica la Inginerie Electrică în 2027?","en":"When is the electrical engineering placement in 2027?"},{"id":"s9","ro":"Unde pot studia inginerie electrică în București?","en":"Where can I study electrical engineering in Bucharest?"},{"id":"s10","ro":"Ce au în comun un electrician de clădiri și un student la inginerie?","en":"What do a building electrician and an engineering student have in common?"}],"parinte":[{"id":"p1","ro":"Copilul meu nu știe ce vrea să devină. Cum îl pot ajuta?","en":"My child does not know what they want to become. How can I help?"},{"id":"p3","ro":"Dacă alege un liceu tehnologic, mai poate ajunge inginer?","en":"Can my child become an engineer after choosing a technology high school?"},{"id":"p5","ro":"Fiica mea a terminat liceul, nu a luat bacalaureatul și nu lucrează. Ce poate face?","en":"My daughter finished high school without passing the baccalaureate and is not working. What can she do?"},{"id":"p7","ro":"Copilul meu are 22 de ani, nu mai studiază, nu lucrează și pare că și-a pierdut direcția. Unde putem găsi sprijin?","en":"My child is 22, no longer studying or working and seems to have lost direction. Where can we find support?"},{"id":"p2","ro":"Fiul meu vrea să devină electrician. Ce posibilități are în București?","en":"My son wants to become an electrician. What options are there in Bucharest?"},{"id":"p8","ro":"Unde apare electrician constructor în sistem dual?","en":"Where is construction electrician offered through dual education?"},{"id":"p9","ro":"De ce apar două coduri pentru aceeași calificare la același colegiu?","en":"Why are there two codes for the same qualification at one college?"}]}[module];
    assert.deepEqual(await area.locator('button[data-card]').evaluateAll(bs=>bs.map(b=>b.dataset.card)),expected.map(q=>q.id));
    const qLabels=await area.locator('button[data-card]').evaluateAll(bs=>bs.map(b=>b.firstChild.textContent));
    assert.deepEqual(qLabels,expected.map(q=>q[language]));
    assert.deepEqual(await area.locator('.dialog-starting').evaluate(e=>Array.from(e.children).map(c=>c.className)),['dialog-questions','dialog-sources scope-catalogue','dialog-questions qa-review-questions']);
    assert.equal(await area.locator('.scope-catalogue').evaluate(e=>e.open),false);
    assert.equal(await area.locator('.qa-review-questions').evaluate(e=>e.open),false);
    assert.equal((await area.locator('.scope-catalogue summary').innerText()).trim(),language==='ro'?'Domenii acoperite în Faza 0':'Phase 0 coverage');
    assert.equal((await area.locator('.qa-review-questions summary').innerText()).trim(),language==='ro'?'Întrebări cu surse și limite explicite':'Questions with sources and explicit limits');
    assert.ok(await area.locator('button[data-card]').first().evaluate(e=>e.getBoundingClientRect().top<innerHeight),'first question below viewport');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'RADAR module overflow');
    await snapshot(page,name+'-brancusi-'+module+'-'+language);
    await assertScope();
    await click(area.locator('button[data-card]').first(),mobile);
    assert.equal(await area.locator('.dialog-message.assistant').last().locator('[data-pilot-v5]').count(),2);
    await assertScope();
    await click(area.locator('.dialog-message.assistant').last().locator('[data-pilot-v5]').first(),mobile);
    await assertScope();
    await click(area.locator('.dialog-reset'),mobile);
    await click(area.locator('.qa-review-questions summary'),mobile);
    await click(area.locator('button[data-qa-review]').first(),mobile);
    await assertScope();
    await click(area.locator('.dialog-reset'),mobile);
    await click(area.locator('.scope-catalogue summary'),mobile);
    await click(area.locator('.scope-choice').first(),mobile);
    await assertScope();
    if(module==='cariera'){
     await click(area.locator('.dialog-reset'),mobile);
     await area.locator('textarea').fill(language==='ro'?'Ce salariu mediu exact are un electrician în toată România acum?':'What exact average salary does an electrician earn across Romania right now?');
     await click(area.locator('button[type="submit"]'),mobile);
     assert.match(await area.locator('.dialog-message.assistant').last().innerText(),language==='ro'?/Nu avem o serie statistică oficială reprezentativă/:/We have no current representative official statistical series/);
     await assertScope();
    }
    await click(area.locator('.dialog-reset'),mobile);
   }
   await click(page.locator('button[data-lang="ro"]'),mobile);
   await page.evaluate(()=>location.hash='#acasa');
   await page.locator('#acasa').waitFor({state:'visible'});
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
  console.log('PASS '+name+' Bucharest pilot: all 3 modules RO/EN, 21 starter and 11 reviewed suggestions, scope and linked routes, manual national abstention');
 }finally{await ctx.close();}
}

async function testConversationFlow(browser,{name,mobile,viewport},url){
 const ctx=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,reducedMotion:'reduce'});
 await instrument(ctx);
 const page=await ctx.newPage(),errors=[],outside=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{const u=req.url();if(!u.startsWith('data:')&&!u.startsWith('blob:')&&(!u.startsWith(url)||req.method()!=='GET'||new URL(u).search))outside.push({u,method:req.method()})});
 const areaFor=k=>page.locator('[data-dialog="'+k+'"]');
 const home=page.locator('#dialog-home');
 const starter={
  cariera:{ro:'Am 20 de ani, nu mai merg la școală și nu lucrez. De unde încep?',en:'I am 20, out of education and not working. Where do I start?'},
  student:{ro:'Sunt la facultate, dar încă nu știu ce meserie voi avea. E normal?',en:'I am at university but do not yet know what job I will have. Is that normal?'},
  parinte:{ro:'Copilul meu nu știe ce vrea să devină. Cum îl pot ajuta?',en:'My child does not know what they want to become. How can I help?'}
 };
 const checkActive=async(k,turns)=>{
  const area=areaFor(k),last=area.locator('.dialog-message.assistant').last();
  await last.waitFor({state:'visible'});
  assert.equal(await area.locator('.dialog-starting').isVisible(),false);
  assert.equal(await area.locator('button[data-card]:visible').count(),0);
  assert.equal(await area.locator('button[data-qa-review]:visible').count(),0);
  const roles=await area.locator('.dialog-transcript .dialog-message').evaluateAll(nodes=>nodes.map(e=>e.classList.contains('user')?'user':'assistant'));
  assert.deepEqual(roles,Array.from({length:turns},()=>['user','assistant']).flat());
  const layout=await area.evaluate(a=>{
   const chat=a.querySelector('.dialog-transcript'),form=a.querySelector('.dialog-form'),actions=a.querySelector('.dialog-actions');
   const last=chat.lastElementChild,prev=last.previousElementSibling;
   return {ordered:prev.getBoundingClientRect().bottom<=last.getBoundingClientRect().top&&last.getBoundingClientRect().bottom<=form.getBoundingClientRect().top&&form.getBoundingClientRect().bottom<=actions.getBoundingClientRect().top,
     overflow:getComputedStyle(chat).overflowY,maxHeight:getComputedStyle(chat).maxHeight,
     live:chat.getAttribute('aria-live'),end:!!actions.querySelector('.dialog-end')};
  });
  assert.equal(layout.ordered,true);assert.equal(layout.overflow,'visible');assert.equal(layout.maxHeight,'none');assert.equal(layout.live,'polite');assert.equal(layout.end,true);
  // New reply begins in the viewport, instead of scrolling past it to the input.
  // Poll from Node rather than waitForFunction: Playwright's injected eval
  // can be blocked asynchronously by the deliberately strict application CSP.
  const deadline=Date.now()+5000;let visible=false,rect=null;
  while(Date.now()<deadline){
   rect=await last.evaluate(a=>{const r=a.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:window.innerHeight};});
   if(rect.top>=-2&&rect.top<rect.viewport&&rect.bottom>0){visible=true;break;}
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.equal(visible,true,'Newest reply begins within viewport: '+JSON.stringify(rect));
 };
 const submitModule=async(k,q)=>{const a=areaFor(k);await a.locator('textarea').fill(q);await click(a.locator('button[type="submit"]'),mobile);};
 const end=async(k)=>{
  await click(areaFor(k).locator('.dialog-end'),mobile);await page.locator('#acasa').waitFor({state:'visible'});
  assert.equal(await areaFor(k).locator('.dialog-message').count(),0);
  assert.equal(await home.locator('textarea').inputValue(),'');
  assert.equal(await page.locator('#acasa .choices').isVisible(),true);
  assert.equal(await page.locator('#dialog-home-actions').isVisible(),false);
 };
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  // Confirm existing age gate on a free-form home entry, including decline.
  await home.locator('textarea').fill(starter.cariera.ro);await click(home.locator('button[type="submit"]'),mobile);
  await page.locator('#prejob-age-dialog').waitFor({state:'visible'});
  await click(page.locator('#prejob-age-decline'),mobile);
  assert.equal(await home.locator('textarea').inputValue(),'');
  assert.equal(await page.locator('#acasa').isVisible(),true);
  await home.locator('textarea').fill(starter.cariera.ro);await click(home.locator('button[type="submit"]'),mobile);
  await click(page.locator('#prejob-age-confirm'),mobile);
  await page.locator('#cariera').waitFor({state:'visible'});
  await checkActive('cariera',1);await end('cariera');
  for(const lng of ['ro','en']){
   await click(page.locator('button[data-lang="'+lng+'"]'),mobile);
   for(const k of ['cariera','student','parinte']){
    // Direct home typed question -> unchanged automatic module routing.
    await home.locator('textarea').fill(starter[k][lng]);await click(home.locator('button[type="submit"]'),mobile);
    await page.waitForURL('**/#'+k,{timeout:5000});await page.locator('#'+k).waitFor({state:'visible'});
    const a=areaFor(k);await checkActive(k,1);
    assert.ok((await a.locator('.dialog-message.user').first().innerText()).includes(starter[k][lng]));
    await click(a.locator('.dialog-message.assistant').last().locator('[data-pilot-v5]').first(),mobile);
    await checkActive(k,2);
    await submitModule(k,lng==='ro'?'Cine este ARGUS?':'Who is ARGUS?');await checkActive(k,3);
    await click(a.locator('.dialog-reset'),mobile);
    assert.equal(await a.locator('.dialog-message').count(),0);
    assert.equal(await a.locator('.dialog-starting').isVisible(),true);
    assert.equal(await a.locator('button[data-card]:visible').count(),7);
    assert.equal(await page.locator('#'+k).isVisible(),true);
    // Initial suggestion begins the same thread, then manual free-form.
    await click(a.locator('button[data-card]').first(),mobile);await checkActive(k,1);
    await submitModule(k,lng==='ro'?'Cine este ARGUS?':'Who is ARGUS?');await checkActive(k,2);
    await end(k);
   }
   // Ambiguous home entry displayed above module clarification; no duplicate text in composer.
   const unknown=lng==='ro'?'QZXV — exemplu neclasificat?':'QZXV — unclassified example?';
   await home.locator('textarea').fill(unknown);await click(home.locator('button[type="submit"]'),mobile);
   const hs=page.locator('#dialog-home-status');
   await hs.locator('.dialog-message.assistant').waitFor({state:'visible'});
   assert.ok((await hs.locator('.dialog-message.user').innerText()).includes(unknown));
   assert.equal(await home.locator('textarea').inputValue(),'');
   assert.equal(await page.locator('#acasa .choices').isVisible(),false);
   assert.equal(await hs.locator('button.dialog-question').count(),3);
   assert.ok(await hs.evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('#dialog-home').getBoundingClientRect().top));
   await click(hs.locator('button.dialog-question').first(),mobile);await page.locator('#cariera').waitFor({state:'visible'});
   await checkActive('cariera',1);assert.ok((await areaFor('cariera').locator('.dialog-message.user').innerText()).includes(unknown));await end('cariera');
   // Direct meta answer on home remains chronological and explicit end returns dashboard.
   await home.locator('textarea').fill(lng==='ro'?'Cine este ARGUS?':'Who is ARGUS?');await click(home.locator('button[type="submit"]'),mobile);
   assert.equal(await hs.locator('.dialog-message.user').count(),1);assert.equal(await hs.locator('.dialog-message.assistant').count(),1);
   await click(page.locator('#dialog-home-actions .dialog-end'),mobile);
   assert.equal(await hs.locator('.dialog-message').count(),0);assert.equal(await page.locator('#acasa .choices').isVisible(),true);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
  assert.deepEqual(await page.evaluate(()=>({local:Object.keys(localStorage),session:Object.keys(sessionStorage),cookie:document.cookie})),{local:[],session:['prejob-age-18-confirmed'],cookie:''});
  console.log('PASS '+name+' E5 dialogue ergonomics: 3 modules RO/EN, direct home gate/routing/clarification, chronological layout and visible newest reply, starter concealment, contextual follow-up, reset and explicit end, no new data flows');
 }finally{await ctx.close();}
}

(async()=>{
 await fs.mkdir(reports,{recursive:true});
 const acp=await fixture('ACP_SITE_FINAL.html'),radar=await fixture('RADAR_PREJOB_FINAL.html');
 try{
  for(const [engine,cfg] of [[chromium,{name:'chromium-desktop',mobile:false,viewport:{width:1440,height:900}}],[chromium,{name:'chromium-mobile',mobile:true,viewport:{width:390,height:844}}],[webkit,{name:'webkit-mobile',mobile:true,viewport:{width:390,height:844}}]]){
   const browser=await engine.launch({headless:true});try{await testACP(browser,cfg,acp.url);await testRadar(browser,cfg,radar.url);await testBucharestPilot(browser,cfg,radar.url);await testConversationFlow(browser,cfg,radar.url);await testArgusEditorial(browser,cfg,acp.url,'ACP');await testArgusEditorial(browser,cfg,radar.url,'RADAR');await testEditorialE2(browser,cfg,acp.url,'ACP');await testEditorialE2(browser,cfg,radar.url,'RADAR')}finally{await browser.close()}
  }
 }finally{acp.server.close();radar.server.close()}
 console.log('PREJOB_TEAM_BROWSER_ALL_PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
