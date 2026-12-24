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
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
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
   const area=page.locator('[data-dialog="'+module+'"]');
   assert.equal(await area.locator('.dialog-note').filter({hasText:/Fără date personale.*10 minute de inactivitate/}).count(),1);
   assert.equal(await area.locator('.dialog-reset').innerText(),'Șterge tot');
   await area.locator('textarea').fill('Ce face un electrician?');
   await click(area.locator('button[type="submit"]'),mobile);
   assert.ok(await area.locator('.dialog-message.assistant').count()>0);
   await click(page.locator('button[data-lang="en"]'),mobile);
   assert.equal(await area.locator('.dialog-note').filter({hasText:/No personal details.*10 minutes of inactivity/}).count(),1);
   assert.equal(await area.locator('.dialog-reset').innerText(),'Clear all');
   assert.ok(await area.locator('.dialog-message.assistant').count()>0);
   await click(page.locator('button[data-lang="ro"]'),mobile);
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
  await click(page.locator('button[data-lang="en"]'),mobile);assert.equal(await audioCount(page),1);
  assert.doesNotMatch(await page.locator('#acasa').innerText(),/No personal details|10 minutes of inactivity|Clear all/);

  await click(page.locator('button[data-lang="ro"]'),mobile);assert.equal(await audioCount(page),1);
  await click(sound,mobile);assert.equal(await sound.getAttribute('aria-pressed'),'false');
  assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>window.__testCsp),[]);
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

(async()=>{
 await fs.mkdir(reports,{recursive:true});
 const acp=await fixture('ACP_SITE_FINAL.html'),radar=await fixture('RADAR_PREJOB_FINAL.html');
 try{
  for(const [engine,cfg] of [[chromium,{name:'chromium-desktop',mobile:false,viewport:{width:1440,height:900}}],[chromium,{name:'chromium-mobile',mobile:true,viewport:{width:390,height:844}}],[webkit,{name:'webkit-mobile',mobile:true,viewport:{width:390,height:844}}]]){
   const browser=await engine.launch({headless:true});try{await testACP(browser,cfg,acp.url);await testRadar(browser,cfg,radar.url);await testArgusEditorial(browser,cfg,acp.url,'ACP');await testArgusEditorial(browser,cfg,radar.url,'RADAR');await testEditorialE2(browser,cfg,acp.url,'ACP');await testEditorialE2(browser,cfg,radar.url,'RADAR')}finally{await browser.close()}
  }
 }finally{acp.server.close();radar.server.close()}
 console.log('PREJOB_TEAM_BROWSER_ALL_PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
