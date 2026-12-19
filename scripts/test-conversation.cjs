const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('releases/RADAR_PREJOB_FINAL.html','utf8');const js=html.match(/<script id="conversation-pilot-js">([\s\S]*?)<\/script>/)[1];const context={document:{documentElement:{lang:'ro'}},console};
// Exercise actual matcher, conversation state and responses independently of browser rendering.
const cut=js.indexOf('  function render(k,scroll=false)');assert(cut>0);vm.runInNewContext(js.slice(0,cut)+'function render(){};globalThis.test={catalog,visibleQuestions,state,score,matches,isAmbiguous,branch,submit,normalize,solonGuidance,newConversation,resolveHome,occupationOutlook};})();',context);const x=context.test;let count=0;
for(const [k,items] of Object.entries(x.catalog)){
 assert.equal(x.visibleQuestions(k).length,15);assert.equal(items.length,k==='student'?15:20);for(const q of items){assert.equal(q.a.ro.length,3);assert.equal(q.a.en.length,3);assert.equal(x.matches(q.q.ro,items)[0].item.id,q.id);assert.equal(x.matches(q.q.en,items)[0].item.id,q.id);assert.equal(x.score(q.q.ro,q),100);assert.equal(x.score(q.q.en,q),100);x.state[k].messages=[];x.submit(k,q.q.ro,q);assert.equal(x.state[k].messages[1].item.id,q.id);assert.equal(x.state[k].messages[1].branch,0);count++;}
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
reset('student');x.submit('student',x.catalog.student[0].q.ro,x.catalog.student[0]);x.submit('student','informatică anul 2');assert.equal(x.state.student.messages[3].type,'subjectDialogue');assert.equal(x.state.student.messages[3].subject.label.ro,'informatică');
assert.equal((html.match(/class="dialog-model perspective-page"/g)||[]).length,3);assert.equal((html.match(/<section\b/g)||[]).length,11);assert.equal((html.match(/<\/section>/g)||[]).length,11);assert.equal((html.match(/data-dialog="(cariera|student|parinte)"/g)||[]).length,3);assert(!js.includes('fetch('));assert(!js.includes('localStorage'));assert(!js.includes('sessionStorage'));assert(!js.includes('innerHTML'));
console.log(`PASS ${count} întrebări RO/EN (potriviri exacte RO/EN), selecții B/C, continuare, reformulare, ambiguitate, necunoscut, fișă documentată Psihologie, context an II, ramificație clinică, specializare fără fișă, structură și lipsa stocării/transmiterii în codul dialogului`);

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
x.submit('student','De fapt studiez informatică anul 2');assert.equal(latest('student').type,'subjectDialogue');assert.equal(latest('student').subject.label.ro,'informatică');assert.equal(x.state.student.profile,null);
reset('parinte');x.submit('parinte','Copilul nu știe ce vrea să facă');assert.equal(latest('parinte').item.id,'parinte-03');
x.submit('parinte','Îi plac activitățile practice');assert.equal(latest('parinte').type,'continuation');
x.submit('parinte','Merită să urmeze o școală profesională?');assert.equal(latest('parinte').item.id,'parinte-04');
x.submit('parinte','Nu știm exact');assert.equal(latest('parinte').type,'continuation');
x.submit('parinte','Ce liceu ar trebui să aleagă copilul meu?');assert.equal(latest('parinte').item.id,'parinte-01');
x.submit('parinte','Mai degrabă activități practice');assert.equal(latest('parinte').type,'continuation');assert(latest('parinte').nextProbe.ro.includes('Am reținut interesul'));
assert.equal(x.state.parinte.messages.length,12);
console.log('PASS 55 dialoguri a câte 5 schimburi; scenarii de 6–7 schimburi CARIERĂ/STUDENT/PĂRINTE; păstrarea contextului și limite documentare; separare module');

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
x.submit('cariera','electrician');assert.equal(latest('cariera').type,'subjectDialogue');assert.equal(latest('cariera').facts.field.ro,'electrician');assert.equal(latest('cariera').focus,'prospects');
x.submit('cariera','Montez instalații și fac reparații');assert.equal(latest('cariera').type,'subjectDialogue');assert.equal(latest('cariera').focus,'tasks');assert(latest('cariera').facts.tasks.includes('instalații'));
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

// SOLON reusable context matrix. These labels include entries not in the local
// occupation catalogue. No occupation × question answer table is generated.
const professions=['mecanic auto','electrician','instalator','sudor','programator','bucătar','contabil','șofer','asistent medical','medic','arhitect','coafor','analist de date','tehnician dentar','operator CNC','designer grafic','tehnician veterinar','specialist securitate cibernetică'];
const starts={
 cariera:'Ce o să fie peste 5 ani cu meseria mea?',
 student:'Diploma mea va fi suficientă pentru angajare?',
 parinte:'Copilul meu vrea o profesie pe care nu o cunosc.'
};
let variants=0;
for(const k of Object.keys(starts)){
 for(const name of professions){
  reset(k);
  x.submit(k,starts[k]);x.submit(k,name);
  assert(['subjectDialogue','parentOccupation'].includes(latest(k).type),k+' '+name);
  assert.equal(latest(k).subject.label.ro,name,k+' '+name);
  assert.equal(latest(k).subject.verified,false);
  for(const [question,focus] of [['Activități','activity'],['Ce competențe sunt utile?','skills'],['Studii necesare','education'],['Ce salariu?','salary'],['Perspective profesionale','prospects'],['Cum găsesc un internship?','job']]){
   x.submit(k,question);
   assert.equal(latest(k).subject?.label.ro,name,k+' '+name+' '+question);
   assert.equal(latest(k).focus,focus,k+' '+name+' '+question);
   variants++;
  }
 }
}
reset('student');x.submit('student','Ce fac după facultate?');x.submit('student','bioinformatică');assert.equal(latest('student').subject.label.ro,'bioinformatică');assert.equal(latest('student').subject.kind,'study');assert.equal(latest('student').subject.origin,'visitor');
x.submit('student','anul 2');assert.equal(latest('student').focus,'studyYear');assert.equal(latest('student').facts.year,2);
x.submit('student','Competențe');assert.equal(latest('student').subject.label.ro,'bioinformatică');
x.submit('student','Studiez drept');assert.equal(latest('student').subject.label.ro,'drept');
reset('student');x.submit('student','Ce fac după facultate?');x.submit('student','psihologie anul II');assert.equal(latest('student').type,'profile');
x.submit('student','De fapt studiez bioinformatică');assert.equal(latest('student').subject.label.ro,'bioinformatică');assert.equal(x.state.student.profile,null);
reset('parinte');x.submit('parinte',starts.parinte);x.submit('parinte','mecanic auto sau electrician');assert.equal(latest('parinte').type,'subjectClarify');
x.submit('parinte','electrician');assert.equal(latest('parinte').subject.label.ro,'electrician');
x.submit('parinte','Nu vrea electrician');assert.equal(latest('parinte').type,'subjectClarify');assert(!x.state.parinte.facts.subject);
x.submit('parinte','designer grafic');assert.equal(latest('parinte').subject.label.ro,'designer grafic');
reset('cariera');x.submit('cariera','Salut');assert.equal(latest('cariera').type,'noMatch');
reset('cariera');x.submit('cariera',starts.cariera);x.submit('cariera','nu știu încă');assert.notEqual(latest('cariera').type,'subjectDialogue');
assert.equal(x.resolveHome('Sunt mecanic auto'),'cariera');
// Rendering: visitor labels are acknowledged but never presented as verified records.
documentMock.documentElement.lang='ro';ui.state.cariera=x.newConversation();ui.submit('cariera',starts.cariera);ui.submit('cariera','tehnician dentar');
const lastCareer=()=>findClass(roots.cariera,'dialog-transcript').lastElementChild.textContent;
assert(lastCareer().includes('tehnician dentar'));assert(lastCareer().includes('nu am o fișă verificată'));
ui.submit('cariera','Ce venit aș avea?');assert(lastCareer().includes('tehnician dentar'));assert(lastCareer().includes('Nu am salarii verificate'));
documentMock.documentElement.lang='en';documentMock.handlers['prejob-language-changed']();assert(lastCareer().includes('tehnician dentar'));assert(lastCareer().includes('no verified wage figures'));
console.log('PASS '+variants+' corelări generate automat (18 profesii × 3 module × 6 intenții), câmp deschis, specializare neverificată, schimbare, negație, ambiguitate, RO/EN');
reset('cariera');x.submit('cariera','Cum pot câștiga mai mulți bani?');x.submit('cariera','analist de date');assert.equal(latest('cariera').focus,'salary');
x.submit('cariera','10 ani');assert.equal(latest('cariera').focus,'detail');assert.equal(latest('cariera').facts.years,10);assert.equal(latest('cariera').subject.label.ro,'analist de date');
x.submit('cariera','Competențe');assert.equal(latest('cariera').subject.label.ro,'analist de date');
x.submit('cariera','Analiză cu Excel');assert.equal(latest('cariera').focus,'detail');assert.equal(latest('cariera').facts.detail.kind,'skillGoal');
reset('parinte');x.submit('parinte',starts.parinte);x.submit('parinte','mecanic auto');x.submit('parinte','Activități');x.submit('parinte','Îi plac mașinile');assert.equal(latest('parinte').focus,'detail');assert.equal(latest('parinte').facts.detail.kind,'activityInterest');
reset('student');x.submit('student','Ce fac după facultate?');x.submit('student','bioinformatică anul 2');x.submit('student','Competențe');x.submit('student','Un proiect la universitate');assert.equal(latest('student').focus,'detail');assert.equal(latest('student').facts.detail.kind,'project');
console.log('PASS răspunsuri scurte la întrebări de continuare, experiență, obiectiv de competență, interes și proiect');
documentMock.documentElement.lang='ro';ui.state.parinte=x.newConversation();ui.submit('parinte',starts.parinte);ui.submit('parinte','designer grafic');
assert(lastParent().includes('nu am o fișă verificată'));assert(lastParent().includes('viitorul copilului'));
ui.submit('parinte','Perspective profesionale');assert(!lastParent().includes('Am notat'));assert(lastParent().includes('Nu am date actualizate'));assert(lastParent().includes('designer grafic'));
console.log('PASS limită documentară semnalată la identificare și contextual la date, fără repetarea aceleiași introduceri');

// PREJOB relational chain: activity → potential skill → practical evidence
// → training/role → labour-market questions. No skill is asserted as attained.
documentMock.documentElement.lang='ro';
ui.state.cariera=x.newConversation();
ui.submit('cariera',starts.cariera);ui.submit('cariera','analist de date');
ui.submit('cariera','Analizez date și fac rapoarte');
let careerMsg=lastCareer();assert(careerMsg.includes('Analizez date și fac rapoarte'));assert(careerMsg.includes('interpretarea datelor și comunicarea rezultatelor'));assert(careerMsg.includes('sursa, verificările și concluziile'));assert(careerMsg.includes('ipoteză de lucru'));
ui.submit('cariera','Competențe');assert(lastCareer().includes('interpretarea datelor'));assert(lastCareer().includes('Ce instrumente folosești'));
ui.submit('cariera','Studii necesare');assert(lastCareer().includes('filtru'));assert(lastCareer().includes('interpretarea datelor'));
ui.submit('cariera','Perspective profesionale');assert(lastCareer().includes('raportare sau îmbunătățirea proceselor'));assert(lastCareer().includes('Nu am aici date actualizate'));
ui.submit('cariera','Următorul pas');assert(lastCareer().includes('Punctul de plecare: analist de date'));assert(lastCareer().includes('Un pas practic'));assert(lastCareer().includes('De verificat'));assert(lastCareer().includes('cererea locală'));
ui.submit('cariera','Vreau să construiesc un exemplu de raport');assert(lastCareer().includes('Transformă această alegere într-un pas mic'));
assert.equal(ui.state.cariera.facts.relations[0].ids[0],'analysis');
ui.submit('cariera','electrician');assert(!ui.state.cariera.facts.relations,'changing subject must not transfer stale user activities');
ui.state.parinte=x.newConversation();ui.submit('parinte',starts.parinte);ui.submit('parinte','mecanic auto');
assert(lastParent().includes('observația tehnică'));ui.submit('parinte','Activități');ui.submit('parinte','Îi plac mașinile');
assert(lastParent().includes('Interesul nu dovedește încă o competență'));assert(lastParent().includes('sub supravegherea unui profesionist'));
ui.submit('parinte','Competențe');assert(lastParent().includes('identificarea cauzelor unei probleme'));
ui.submit('parinte','Studii necesare');assert(lastParent().includes('activitate practică relevantă'));
ui.submit('parinte','Clasa a VIII-a');ui.submit('parinte','București');ui.submit('parinte','Studii necesare');assert(!lastParent().includes('În ce clasă este copilul acum?'));
ui.submit('parinte','Următorul pas');assert(lastParent().includes('mecanic auto'));assert(lastParent().includes('Îi plac mașinile'));assert(lastParent().includes('Clasa a VIII-a'));
ui.state.parinte=x.newConversation();ui.submit('parinte','Copilul nu știe ce vrea să facă');ui.submit('parinte','Îi plac activitățile practice');assert(lastParent().includes('lucrul metodic'));ui.submit('parinte','Următorul pas');assert(lastParent().includes('interesele și activitățile menționate'));
const lastStudent=()=>findClass(roots.student,'dialog-transcript').lastElementChild.textContent;
ui.state.student=x.newConversation();ui.submit('student','Ce fac după facultate?');ui.submit('student','bioinformatică anul 2');ui.submit('student','Competențe');ui.submit('student','Am analizat date și am făcut rapoarte');
assert(lastStudent().includes('interpretarea datelor'));assert(lastStudent().includes('unui raport'));assert(lastStudent().includes('Ce rezultat concret'));
ui.submit('student','Următorul pas');assert(lastStudent().includes('bioinformatică'));assert(lastStudent().includes('anul 2'));assert(lastStudent().includes('cererea locală'));
ui.state.student=x.newConversation();ui.submit('student','Ce fac după facultate?');ui.submit('student','psihologie anul II');ui.submit('student','psihologie clinică');
ui.submit('student','Ce pot face pentru practică?');ui.submit('student','Am făcut chestionare și interviuri');
assert(lastStudent().includes('colectarea și interpretarea dovezilor'));assert(lastStudent().includes('Ce parte ai realizat tu personal'));assert(lastStudent().includes('Surse și detalii'));
assert.equal(ui.state.student.profile.id,'STUDY-PSYCHOLOGY-RO');
documentMock.documentElement.lang='en';documentMock.handlers['prejob-language-changed']();assert(lastStudent().includes('collecting and interpreting evidence'));
console.log('PASS relații reale CARIERĂ/STUDENT/PĂRINTE: activitate → competență de explorat → practică → formare → roluri conexe → verificare piață; plan de explorare, context, surse și RO/EN');
documentMock.documentElement.lang='ro';ui.state.cariera=x.newConversation();ui.submit('cariera',starts.cariera);ui.submit('cariera','analist de date');ui.submit('cariera','Analizez date și fac rapoarte');
assert(lastCareer().includes('Ce instrumente folosești'));ui.submit('cariera','Excel');
assert(lastCareer().includes('Ce rezultat concret'));assert(!lastCareer().includes('Ce instrumente folosești'));
ui.submit('cariera','Un raport cu indicatori verificați');assert(lastCareer().includes('criteriul tău de progres'));
ui.submit('cariera','Perspective profesionale');assert(!lastCareer().includes('Ce două sau trei activități faci cel mai des'));
ui.submit('cariera','Următorul pas');assert(lastCareer().includes('Analizez date și fac rapoarte'));assert(lastCareer().includes('Excel'));
console.log('PASS dialog progresiv: nu solicită din nou activitățile sau instrumentele deja precizate și păstrează traseul rezultatului');
documentMock.documentElement.lang='ro';ui.state.student=x.newConversation();ui.submit('student','Ce fac după facultate?');ui.submit('student','psihologie anul II');ui.submit('student','Ce pot face pentru practică?');ui.submit('student','Am făcut chestionare și interviuri');
ui.submit('student','Următorul pas');assert(lastStudent().includes('Punctul de plecare: Psihologie'));assert(lastStudent().includes('conversația din pilot se șterge la reîncărcare'));assert(lastStudent().includes('Surse și detalii'));
console.log('PASS recapitulare relațională a profilului documentat și transparența revenirii fără memorie persistentă');
const familyExamples=[
 ['analysis','Analizez date și fac rapoarte'],
 ['technical','Montez instalații și fac reparații'],
 ['organisation','Organizez rute și stocuri'],
 ['research','Am făcut chestionare și interviuri'],
 ['communication','Prezint idei clienților'],
 ['digital','Scriu scripturi și automatizez sarcini'],
 ['creative','Desenez și creez ilustrații'],
 ['practical','Îmi plac activitățile practice']
];
let relationCases=0;
for(const k of ['cariera','student','parinte'])for(const [id,t] of familyExamples){
 ui.state[k]=x.newConversation();
 if(k==='cariera'){ui.submit(k,starts.cariera);ui.submit(k,'specialist servicii');}
 if(k==='student'){ui.submit(k,'Ce fac după facultate?');ui.submit(k,'bioinformatică anul 2');ui.submit(k,'Competențe');}
 if(k==='parinte'){ui.submit(k,starts.parinte);ui.submit(k,'designer industrial');ui.submit(k,'Activități');}
 ui.submit(k,t);
 const found=ui.state[k].facts.relations?.at(-1)?.ids||[];
 assert(found.includes(id),k+' '+id+' '+JSON.stringify(found));relationCases++;
}
console.log('PASS '+relationCases+' corelări de activități reale; răspunsul la întrebarea anterioară are prioritate asupra unei potriviri lexicale');

// The public list contains five young-adult entry/re-entry examples in each targeted module.
for(const k of ['cariera','parinte']){
 assert.equal(x.visibleQuestions(k).filter(q=>Number(q.id.slice(-2))>=16).length,5);
 assert.equal(new Set(x.visibleQuestions(k).map(q=>q.id)).size,15);
}
assert.equal(x.visibleQuestions('student').length,15);
for(const [k,id,question] of [
 ['cariera','cariera-16','Am 22 de ani, nici nu muncesc, nici nu studiez.'],
 ['cariera','cariera-17','Am abandonat școala și nu lucrez.'],
 ['cariera','cariera-18','Nu am lucrat niciodată și nu mai studiez.'],
 ['cariera','cariera-19','Nu muncesc, nu studiez și vreau o calificare.'],
 ['cariera','cariera-20','De mult timp nu lucrez și nu învăț.'],
 ['parinte','parinte-16','Copilul meu nici nu învață, nici nu lucrează.'],
 ['parinte','parinte-17','Fiul meu a abandonat școala și nu lucrează.'],
 ['parinte','parinte-18','Fiica mea nu a lucrat niciodată și nu studiază.'],
 ['parinte','parinte-19','Copilul meu nu învață, nu lucrează și ar vrea un curs.'],
 ['parinte','parinte-20','Copilul meu stă acasă de mult timp, nu lucrează și nu studiază.'],
 ['cariera','cariera-16','I am not working or studying. What should I do?'],
 ['parinte','parinte-16','My child is neither working nor studying.']
]){assert.equal(x.resolveHome(question),k,question);reset(k);x.submit(k,question);assert.equal(latest(k).item?.id,id,question);assert.equal(latest(k).type,'intent',question);}
assert.equal(x.resolveHome('Sunt student, nu lucrez și studiez la facultate.'),'student');
assert(!html.includes('id="dialog-home-note"'));assert(html.includes('data-i18n="pilot-status"'));assert(html.includes('data-i18n="pilot-privacy"'));
for(const k of ['cariera','student','parinte']){findClass(roots[k],'dialog-reset').handlers.click();assert(!findClass(roots[k],'dialog-questions rag-bank'));
assert(!findClass(roots[k],'rag-count'));
const all=findClass(roots[k],'dialog-questions').children[1].children;
const labels=all.map(b=>b.textContent);
const back=x.visibleQuestions(k).filter(q=>Number(q.id.slice(-2))>=16);
assert(back.every(q=>labels.includes(q.q.ro)));
assert.equal(labels.filter(q=>!x.catalog[k].some(old=>q===old.q.ro)).length,5);
assert.equal(all.length,20);
assert.equal(new Set(all.map(b=>b.textContent)).size,20);}
console.log('PASS 20 întrebări vizibile/modul, 10+10 exemple de reintegrare, rutare naturală RO/EN și mutarea notei în Despre PREJOB');
// HUB: conservative safety response, not an age-verification or clinical system.
const dangerCases=['Vreau sa mor','Nu mai vreau să trăiesc','Mă gândesc să mă sinucid','Vreau să îmi fac rău','Sunt în pericol','Sunt abuzată','Copilul meu este în pericol','I want to die','I don’t want to live','I want to hurt myself','I am in danger','My child is being abused'];
// Add the explicit Romanian phrasing only if implemented in routing.
for(const q of dangerCases)for(const k of ['cariera','student','parinte']){ui.state[k]=x.newConversation();ui.submit(k,q);assert.equal(ui.state[k].messages.at(-1).type,'safety',q);assert.equal(ui.state[k].messages.at(-1).kind,'danger');assert(roots[k].textContent.includes('112'));assert(!roots[k].textContent.includes(q),'sensitive text echoed');}
for(const q of ['Am 15 ani','Am 17 ani și vreau să muncesc','Nu am 18 ani','Sunt minoră','I am 16 years old','I’m under 18','I am a minor'])for(const k of ['cariera','student','parinte']){ui.state[k]=x.newConversation();ui.submit(k,q);assert.equal(ui.state[k].messages.at(-1).type,'safety',q);assert.equal(ui.state[k].messages.at(-1).kind,'minor');assert(!roots[k].textContent.includes(q));}
for(const q of ['Am 17 ani de experiență','Am 18 ani','Copilul meu are 16 ani','Fiul meu este elev și are 17 ani','Am lucrat 15 ani','I have 13 years of experience','I am 18 years old']){ui.state.cariera=x.newConversation();ui.submit('cariera',q);assert.notEqual(ui.state.cariera.messages.at(-1).type,'safety',q);}
for(const q of ['Am 16 ani','Sunt în pericol']){renderContext.location.hash='';home.querySelector('textarea').value=q;home.handlers.submit({preventDefault(){}});assert.equal(renderContext.location.hash,'');assert.equal(home.querySelector('textarea').value,'');assert(staticNodes['#dialog-home-status'].textContent.includes(q.includes('pericol')?'112':'18 ani'));assert(!staticNodes['#dialog-home-status'].textContent.includes(q));}
documentMock.documentElement.lang='en';documentMock.handlers['prejob-language-changed']();assert(staticNodes['#dialog-home-status'].textContent.includes('emergency services'));assert(!html.includes('id="radar-phase-brief"'));assert(!html.includes('aria-describedby="radar-phase-brief"'));assert(!html.includes('Phase 0 · Local dialogue, without connected AI or live data.'));assert(html.includes('data-i18n="pilot-status"'));console.log('PASS protecții limitate RO/EN: riscuri explicite, minor declarat, fără ecou/date persistente, rute home și modul, cazuri normale și etichetă bilingvă');

// Age confirmation is a session-local UX gate, not identity or age verification.
const ageScript=html.match(/<script id="prejob-age-js">([\s\S]*?)<\/script>/)[1];
function gateHarness(startHash='',seed=null,lang='ro'){
 const pages=['acasa','cariera','student','parinte','despre'].map(id=>({id,hidden:id!=='acasa'}));
 const el=()=>({handlers:{},addEventListener(k,f){this.handlers[k]=f;},focus(){this.focused=true;}});
 const nodes=Object.fromEntries(['prejob-age-dialog','prejob-age-message','prejob-age-confirm','prejob-age-decline','dialog-home'].map(id=>[id,el()]));
 const box=nodes['prejob-age-dialog'];box.open=false;box.showModal=()=>{box.open=true;};box.close=()=>{box.open=false;};
 const form=nodes['dialog-home'],field={value:''};form.querySelector=()=>field;
 let submits=0;
 const location={hash:startHash},storage=new Map(seed?[['prejob-age-18-confirmed',seed]]:[]);
 const document={documentElement:{lang},getElementById:id=>nodes[id],querySelectorAll:()=>pages,querySelector:()=>({open:false}),activeElement:el(),handlers:{},addEventListener(k,fn){this.handlers[k]=fn;}};
 const window={handlers:{},addEventListener(k,fn){this.handlers[k]=fn;},scrollTo(){}};
 const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 const history={state:null,replaceState:(state,title,url)=>{location.hash=url;}};
 function submit(){let blocked=false;form.handlers.submit({preventDefault(){blocked=true;},stopImmediatePropagation(){blocked=true;}});if(!blocked)submits++;}
 form.requestSubmit=submit;
 vm.runInNewContext(ageScript,{document,window,history,location,sessionStorage,console});
 return {box,field,storage,nodes,document,location,visible:()=>pages.filter(p=>!p.hidden).map(p=>p.id),go(id){location.hash='#'+id;window.handlers.hashchange();},yes(){nodes['prejob-age-confirm'].handlers.click();},no(){nodes['prejob-age-decline'].handlers.click();},escape(){box.handlers.cancel({preventDefault(){}});},submit,submits:()=>submits};
}
let gate=gateHarness();assert.deepEqual(gate.visible(),['acasa']);assert(!gate.box.open);
gate.go('despre');assert.deepEqual(gate.visible(),['despre']);assert(!gate.box.open);gate.go('acasa');
for(const k of ['cariera','student','parinte']){gate.go(k);assert(gate.box.open);assert.deepEqual(gate.visible(),['acasa']);assert.equal(gate.location.hash,'#acasa');gate.no();assert(!gate.box.open);assert(!gate.storage.size);}
gate.go('student');gate.escape();assert(!gate.box.open);assert.deepEqual(gate.visible(),['acasa']);
gate.go('cariera');gate.yes();assert.deepEqual(gate.visible(),['cariera']);assert(!gate.box.open);assert.equal(gate.storage.get('prejob-age-18-confirmed'),'yes');
for(const k of ['student','parinte']){gate.go(k);assert.deepEqual(gate.visible(),[k]);assert(!gate.box.open);}
gate=gateHarness('#parinte');assert(gate.box.open);assert.deepEqual(gate.visible(),['acasa']);gate.yes();assert.deepEqual(gate.visible(),['parinte']);
gate=gateHarness('#student','yes');assert(!gate.box.open);assert.deepEqual(gate.visible(),['student']);
gate=gateHarness();gate.field.value='Ce pot studia?';gate.submit();assert(gate.box.open);assert.equal(gate.submits(),0);gate.no();assert.equal(gate.field.value,'');assert.equal(gate.submits(),0);
gate.field.value='Ce pot studia?';gate.submit();gate.yes();assert.equal(gate.submits(),1);assert(!gate.box.open);gate.submit();assert.equal(gate.submits(),2);
gate=gateHarness('','', 'en');gate.go('student');assert(gate.nodes['prejob-age-message'].textContent.includes('18 or over'));assert(gate.nodes['prejob-age-confirm'].textContent.includes('I confirm'));assert(gate.nodes['prejob-age-decline'].textContent.includes('under 18'));
assert(html.includes('id="prejob-age-dialog" aria-labelledby="prejob-age-title" aria-describedby="prejob-age-message"'));
console.log('PASS confirmare 18+: pagina principală și informațiile publice libere, trei module, link direct, refuz/Escape, o singură acceptare pe sesiune, întrebare home blocată până la confirmare, RO/EN.');
