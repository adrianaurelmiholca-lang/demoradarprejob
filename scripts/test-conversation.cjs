const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('releases/RADAR_PREJOB_FINAL.html','utf8');const js=html.match(/<script id="conversation-pilot-js">([\s\S]*?)<\/script>/)[1];const context={document:{documentElement:{lang:'ro'}},console};
// Exercise actual matcher, conversation state and responses independently of browser rendering.
const cut=js.indexOf('  function render(k,scroll=false)');assert(cut>0);vm.runInNewContext(js.slice(0,cut)+'function render(){};globalThis.test={catalog,state,score,matches,isAmbiguous,branch,submit,normalize,solonGuidance,newConversation,resolveHome,occupationOutlook};})();',context);const x=context.test;let count=0;
for(const [k,items] of Object.entries(x.catalog)){
 assert.equal(items.length,15);for(const q of items){assert.equal(q.a.ro.length,3);assert.equal(q.a.en.length,3);assert.equal(x.matches(q.q.ro,items)[0].item.id,q.id);assert.equal(x.matches(q.q.en,items)[0].item.id,q.id);assert.equal(x.score(q.q.ro,q),100);assert.equal(x.score(q.q.en,q),100);x.state[k].messages=[];x.submit(k,q.q.ro,q);assert.equal(x.state[k].messages[1].item.id,q.id);assert.equal(x.state[k].messages[1].branch,0);count++;}
}
function reset(k){x.state[k]=x.newConversation()}
reset('cariera');x.submit('cariera','Vreau o marire si o discutie de negociere cu seful');assert.equal(x.state.cariera.messages[1].item.id,'cariera-13');assert.equal(x.state.cariera.messages[1].branch,2);
reset('cariera');x.submit('cariera','Caut ceva dupa serviciu, doar in weekend');assert.equal(x.state.cariera.messages[1].item.id,'cariera-05');assert.equal(x.state.cariera.messages[1].branch,1);
reset('cariera');x.submit('cariera','asdf gibberish 123');assert.equal(x.state.cariera.messages[1].type,'noMatch');
reset('cariera');x.submit('cariera',x.catalog.cariera[0].q.ro,x.catalog.cariera[0]);x.submit('cariera','Venit suplimentar, fara sa plec');assert.equal(x.state.cariera.messages[3].branch,2);
reset('student');x.submit('student','Sunt anul II la geografie. După licență ce opțiuni am?');assert.equal(x.state.student.messages[1].item.id,'student-01');
reset('student');x.submit('student','Sunt la facultate si ma gandesc sa fac bani din toamna');assert.equal(x.state.student.messages[1].type,'clarify');
reset('student');x.submit('student',x.catalog.student[0].q.ro,x.catalog.student[0]);x.submit('student','psihologie anul 2');let reply=x.state.student.messages[3];assert.equal(reply.type,'profile');assert.equal(reply.profile.id,'STUDY-PSYCHOLOGY-RO');assert.equal(reply.year,2);assert.equal(reply.profile.routes.length,4);assert(reply.profile.sources.length>=2);x.submit('student','psihologie clinică');reply=x.state.student.messages[5];assert.equal(reply.type,'profileRoute');assert.equal(reply.route.id,'clinical');assert.equal(reply.profile.id,'STUDY-PSYCHOLOGY-RO');
reset('student');x.submit('student','Sunt în anul II la psihologie. Ce pot să fac după ce termin facultatea?');reply=x.state.student.messages[1];assert.equal(reply.type,'profile');assert.equal(reply.year,2);
reset('student');x.submit('student',x.catalog.student[0].q.ro,x.catalog.student[0]);x.submit('student','informatică anul 2');assert.equal(x.state.student.messages[3].type,'missingProfile');
assert.equal((html.match(/class="dialog-model perspective-page"/g)||[]).length,3);assert.equal((html.match(/<section\b/g)||[]).length,11);assert.equal((html.match(/<\/section>/g)||[]).length,11);assert.equal((html.match(/data-dialog="(cariera|student|parinte)"/g)||[]).length,3);assert(!js.includes('fetch('));assert(!js.includes('localStorage'));assert(!js.includes('sessionStorage'));assert(!js.includes('innerHTML'));
console.log(`PASS ${count} întrebări RO/EN (90 potriviri exacte), selecții B/C, continuare, reformulare, ambiguitate, necunoscut, fișă documentată Psihologie, context an II, ramificație clinică, specializare fără fișă, structură și lipsa stocării/transmiterii în codul dialogului`);

// Multi-turn SOLON-local regression checks: every approved question gets a useful
// first explanation and a related continuation, not a one-clarification dead end.
const latest=k=>x.state[k].messages.at(-1);
for(const [k,items] of Object.entries(x.catalog)){
 for(const q of items){
  const g=x.solonGuidance[q.id];assert(g);
  assert(g.intro.ro.length>60&&g.intro.en.length>60&&g.step.ro.length>60&&g.step.en.length>60);
  assert(g.next.ro.endsWith('?')&&g.next.en.endsWith('?'));assert(g.related.length>=2);
  assert(g.related.every(id=>items.some(item=>item.id===id)));
  reset(k);
  x.submit(k,q.q.ro,q);assert.equal(latest(k).type,'intent');
  x.submit(k,'Aș vrea să detaliem');assert.equal(latest(k).type,'continuation',q.id);
  assert.equal(latest(k).item.id,q.id);assert.equal(latest(k).step,true);
  x.submit(k,'Nu știu încă');assert.equal(latest(k).type,'continuation',q.id);
  assert(latest(k).options.length>=2);
  const related=latest(k).options[0];
  x.submit(k,related.q.ro,related);assert.equal(latest(k).type,'intent');
  assert.equal(latest(k).previous.id,q.id);
  x.submit(k,'Aș vrea să continui');assert.equal(latest(k).type,'continuation');
  assert(x.state[k].topics.some(item=>item.id===q.id));
 }
}
// Cross-intent career example, with acquired facts and an additional objective.
reset('cariera');x.submit('cariera','Vreau să câștig mai mult');assert.equal(latest('cariera').item.id,'cariera-01');
x.submit('cariera','Lucrez în logistică de 12 ani');assert.equal(latest('cariera').type,'continuation');
assert.equal(latest('cariera').facts.field.ro,'logistică');assert.equal(latest('cariera').facts.years,12);
x.submit('cariera','Aș prefera să rămân, dar să lucrez mai aproape de casă');assert.equal(latest('cariera').item.id,'cariera-06');assert.equal(latest('cariera').previous.id,'cariera-01');
assert.equal(latest('cariera').facts.years,12);
x.submit('cariera','Maxim 30 de minute');assert.equal(latest('cariera').type,'continuation');assert.equal(latest('cariera').facts.commute,30);assert(latest('cariera').nextProbe.ro.includes('Am reținut timpul maxim'));assert(!latest('cariera').nextProbe.ro.includes('20, 40'));
x.submit('cariera','Ce angajatori oferă beneficii mai bune?');assert.equal(latest('cariera').item.id,'cariera-12');
x.submit('cariera','Transport și flexibilitate');assert.equal(latest('cariera').type,'continuation');assert(latest('cariera').nextProbe.ro.includes('transportul și flexibilitatea'));
assert.equal(latest('cariera').facts.field.ro,'logistică');assert.equal(latest('cariera').facts.commute,30);
assert(x.state.cariera.messages.length===12);
assert.equal(x.state.student.messages.length,10,'module state must remain isolated');
// Documented study profile continues across route, practice and salary prompts.
reset('student');x.submit('student','Ce fac după facultate?');assert.equal(latest('student').item.id,'student-01');
x.submit('student','Psihologie anul II');assert.equal(latest('student').type,'profile');
x.submit('student','Psihologie clinică');assert.equal(latest('student').type,'profileRoute');
x.submit('student','Ce pot face pentru practică?');assert.equal(latest('student').kind,'profilePractice');
x.submit('student','Ce salariu aș avea?');assert.equal(latest('student').kind,'profileSalary');assert.equal(latest('student').route.id,'clinical');
x.submit('student','Cum se obține atestatul?');assert.equal(latest('student').kind,'profileRequirements');assert.equal(latest('student').profile.id,'STUDY-PSYCHOLOGY-RO');
x.submit('student','De fapt studiez informatică anul 2');assert.equal(latest('student').type,'missingProfile');assert.equal(x.state.student.profile,null);
reset('parinte');x.submit('parinte','Copilul nu știe ce vrea să facă');assert.equal(latest('parinte').item.id,'parinte-03');
x.submit('parinte','Îi plac activitățile practice');assert.equal(latest('parinte').type,'continuation');
x.submit('parinte','Merită să urmeze o școală profesională?');assert.equal(latest('parinte').item.id,'parinte-04');
x.submit('parinte','Nu știm exact');assert.equal(latest('parinte').type,'continuation');
x.submit('parinte','Ce liceu ar trebui să aleagă copilul meu?');assert.equal(latest('parinte').item.id,'parinte-01');
x.submit('parinte','Mai degrabă activități practice');assert.equal(latest('parinte').type,'continuation');assert(latest('parinte').nextProbe.ro.includes('Am reținut interesul'));
assert.equal(x.state.parinte.messages.length,12);
console.log('PASS 45 dialoguri a câte 5 schimburi; scenarii de 6–7 schimburi CARIERĂ/STUDENT/PĂRINTE; păstrarea contextului și limite documentare; separare module');

reset('cariera');x.submit('cariera','Cum pot câștiga mai mulți bani?');x.submit('cariera','Lucrez în transport');x.submit('cariera','negociere');assert.equal(latest('cariera').item.id,'cariera-13');assert.equal(latest('cariera').previous.id,'cariera-01');
console.log('PASS răspuns scurt, intenție corelată, timp maxim deplasare');

// Render the real dialogue script with a small DOM stand-in. This checks the
// generated text, related choices, source links, reset and language switching;
// it is not a real browser or visual/layout test.
class MockElement {
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.attributes={};this.value='';this._text='';}
 set textContent(t){this._text=String(t);this.children=[]}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join(' ')}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes;this._text=''}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,fn){this.handlers[k]=fn}
 querySelector(tag){return this.children.find(x=>x.tagName===tag)||this.children.map(x=>x.querySelector(tag)).find(Boolean)||null}
 get lastElementChild(){return this.children.at(-1)}
 focus(){}
 scrollIntoView(){}
}
const roots=Object.fromEntries(['cariera','student','parinte'].map(k=>[k,new MockElement('div')]));
const home=new MockElement('form');home.append(new MockElement('textarea'),new MockElement('button'));
const staticNodes={'#dialog-home':home,'#dialog-home-status':new MockElement('p'),'#dialog-home-note':new MockElement('p')};
const documentMock={documentElement:{lang:'ro'},handlers:{},createElement:t=>new MockElement(t),querySelector:s=>staticNodes[s]||roots[s.match(/data-dialog="(.*?)"/)?.[1]]||null,querySelectorAll:()=>[],addEventListener(k,fn){this.handlers[k]=fn}};
const renderContext={document:documentMock,console,location:{hash:''}};
vm.runInNewContext(js.replace(/\}\)\(\);\s*$/,'globalThis.renderTest={submit,state,catalog,resolveHome};})();'),renderContext);
const ui=renderContext.renderTest;
ui.submit('cariera','Vreau să câștig mai mult');assert(roots.cariera.textContent.includes('negocierea salariului'));
ui.submit('cariera','Lucrez în logistică de 12 ani');assert(roots.cariera.textContent.includes('12 ani de experiență'));
ui.submit('cariera','Aș prefera să lucrez mai aproape de casă');assert(roots.cariera.textContent.includes('obiectivul anterior'));
ui.submit('cariera','Maxim 30 de minute');assert(roots.cariera.textContent.includes('30 minute'));assert(findClass(roots.cariera,'dialog-transcript').lastElementChild.textContent.includes('Am reținut timpul maxim'));
ui.submit('cariera','Nu știu încă');assert(roots.cariera.textContent.includes('direcție apropiată'));
ui.submit('student','Ce fac după facultate?');ui.submit('student','Psihologie anul II');ui.submit('student','Psihologie clinică');ui.submit('student','Ce salariu aș avea?');
assert(roots.student.textContent.includes('Nu am valori salariale verificate'));assert(roots.student.textContent.includes('Surse și detalii'));
documentMock.documentElement.lang='en';documentMock.handlers['prejob-language-changed']();
assert(roots.student.textContent.includes('I do not have verified salary figures'));
assert(roots.cariera.textContent.includes('maximum commute: 30 minutes'));
function findClass(n,cls){return n.className===cls?n:n.children.map(x=>findClass(x,cls)).find(Boolean)}
findClass(roots.cariera,'dialog-reset').handlers.click();
assert.equal(ui.state.cariera.messages.length,0);assert(roots.cariera.textContent.includes('How can I help?'));
console.log('PASS randare mesaje și context, opțiuni, surse, RO/EN, conversație nouă (DOM simulat)');

// Home entry regression: the exact real-world paraphrase must launch a relevant dialogue.
for(const [k,items] of Object.entries(x.catalog)){
 for(const q of items){assert.equal(x.resolveHome(q.q.ro),k,q.id);assert.equal(x.resolveHome(q.q.en),k,q.id);}
}
const homeQuestion='ce o sa fie peste 5 ani cu meseria mea ?';
assert.equal(x.resolveHome(homeQuestion),'cariera');
assert.equal(x.resolveHome('Ce se va întâmpla cu profesia mea în viitor?'),'cariera');
assert.equal(x.resolveHome('Ce o să fie cu meseria copilului meu peste 5 ani?'),'parinte');
assert.equal(x.resolveHome('Sunt student la psihologie și vreau să îmi găsesc un job'),'student');
assert.equal(x.resolveHome('Mai găsesc ceva de lucru la vârsta mea?'),'cariera');
assert.equal(x.resolveHome('Ce să fac?'),null);
reset('cariera');x.submit('cariera',homeQuestion);assert.equal(latest('cariera').item.id,'cariera-15');assert.equal(latest('cariera').futureOutlook,true);
x.submit('cariera','electrician');assert.equal(latest('cariera').type,'outlookFollow');assert.equal(latest('cariera').facts.field.ro,'electrician');
x.submit('cariera','Montez instalații și fac reparații');assert.equal(latest('cariera').type,'outlookFollow');assert.equal(latest('cariera').stage,2);assert(latest('cariera').options.some(q=>q.id==='cariera-14'));
documentMock.documentElement.lang='ro';documentMock.handlers['prejob-language-changed']();
home.querySelector('textarea').value=homeQuestion;home.handlers.submit({preventDefault(){}});
assert.equal(renderContext.location.hash,'cariera');
assert(roots.cariera.textContent.includes('Ce meserie ai în prezent?'));
assert(roots.cariera.textContent.includes('Nu putem prezice cu certitudine'));
home.querySelector('textarea').value='Ce să fac?';home.handlers.submit({preventDefault(){}});
const clarification=staticNodes['#dialog-home-status'];assert(clarification.textContent.includes('păstrăm întrebarea deja scrisă'));
const choiceButtons=clarification.children.find(n=>n.className==='dialog-question-list').children;
assert.equal(choiceButtons.length,3);choiceButtons.find(n=>n.textContent==='STUDENT').handlers.click();
assert.equal(renderContext.location.hash,'student');assert(roots.student.textContent.includes('Ce să fac?'));
assert.equal(home.querySelector('textarea').value,'');
console.log('PASS intrarea principală: 90 întrebări exacte, reformulări naturale, viitorul meseriei, 3 perspective, clarificare activă și păstrarea întrebării');

// Live feedback: the parent has named a profession; do not ask for it again.
reset('parinte');x.submit('parinte','Copilul meu vrea o profesie pe care nu o cunosc.');
x.submit('parinte','mecanic auto');
assert.equal(latest('parinte').type,'parentOccupation');
assert.equal(latest('parinte').occupation.label.ro,'mecanic auto');
assert.equal(latest('parinte').focus,'overview');
for(const [question,focus] of [['Studii necesare','education'],['Clasa a VIII-a','schoolYear'],['București','location'],['Care sunt perspectivele profesionale?','prospects'],['Ce salariu ar avea?','salary'],['Activități','activity']]){
 x.submit('parinte',question);
 assert.equal(latest('parinte').type,'parentOccupation',question);
 assert.equal(latest('parinte').focus,focus,question);
 assert.equal(latest('parinte').occupation.label.ro,'mecanic auto');
}
x.submit('parinte','electrician');assert.equal(latest('parinte').occupation.label.ro,'electrician');
reset('parinte');x.submit('parinte','Copilul meu nu știe ce vrea să facă.');x.submit('parinte','calculator și mecanica auto');assert.equal(latest('parinte').occupation.label.ro,'mecanic auto');
reset('parinte');x.submit('parinte','Copilul meu vrea o profesie pe care nu o cunosc.');x.submit('parinte','Nu vrea mecanic auto');assert.notEqual(latest('parinte').type,'parentOccupation');
reset('parinte');x.submit('parinte','Copilul meu vrea o profesie pe care nu o cunosc.');x.submit('parinte','mecanic auto sau electrician');assert.notEqual(latest('parinte').type,'parentOccupation');
reset('cariera');x.submit('cariera',homeQuestion);x.submit('cariera','mecanic auto');assert.equal(latest('cariera').facts.field.ro,'mecanic auto');
ui.state.parinte= x.newConversation();
ui.submit('parinte','Copilul meu vrea o profesie pe care nu o cunosc.');ui.submit('parinte','mecanic auto');
let lastParent=()=>findClass(roots.parinte,'dialog-transcript').lastElementChild.textContent;
assert(lastParent().includes('mecanic auto'));assert(lastParent().includes('diagnoza electronică'));assert(!lastParent().includes('fără a identifica profesia'));
ui.submit('parinte','Studii necesare');assert(lastParent().includes('mecanic auto'));assert(lastParent().includes('În ce clasă'));
ui.submit('parinte','Perspective profesionale');assert(lastParent().includes('mecanic auto'));assert(lastParent().includes('Nu am aici date actualizate'));
documentMock.documentElement.lang='en';documentMock.handlers['prejob-language-changed']();assert(lastParent().includes('automotive mechanic'));
console.log('PASS profesia comunicată de părinte: mecanic auto, activități, studii, clasă, localitate, perspective, salarii, schimbarea profesiei, ambiguitate, negație și RO/EN');
