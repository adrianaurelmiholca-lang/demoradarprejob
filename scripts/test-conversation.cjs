const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('releases/RADAR_PREJOB_FINAL.html','utf8');const js=html.match(/<script id="conversation-pilot-js">([\s\S]*?)<\/script>/)[1];const context={document:{documentElement:{lang:'ro'}},console};
// Exercise actual matcher, conversation state and responses independently of browser rendering.
const cut=js.indexOf('  function render(k,scroll=false)');assert(cut>0);vm.runInNewContext(js.slice(0,cut)+'function render(){};globalThis.test={catalog,visibleQuestions,state,score,matches,isAmbiguous,branch,submit,normalize,solonGuidance,newConversation,resolveHome,occupationOutlook};})();',context);const x=context.test;let count=0;
assert.equal((html.match(/class="dialog-model perspective-page"/g)||[]).length,3);assert.equal((html.match(/<section\b/g)||[]).length,11);assert.equal((html.match(/<\/section>/g)||[]).length,11);assert.equal((html.match(/data-dialog="(cariera|student|parinte)"/g)||[]).length,3);assert(!js.includes('fetch('));assert(!js.includes('localStorage'));assert(!js.includes('sessionStorage'));assert(!js.includes('innerHTML'));
// Render the real dialogue script with a small DOM stand-in. This checks the
// generated text, related choices, source links, reset and language switching;
// it is not a real browser or visual/layout test.
class MockElement {
 constructor(tag){this.dataset={};this.tagName=tag;this.children=[];this.handlers={};this.attributes={};this.value='';this._text='';}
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
const renderContext={clearTimeout,document:documentMock,matchMedia:()=>({matches:false}),console,location:{hash:''}};
vm.runInNewContext(js.replace(/\}\)\(\);\s*$/,'globalThis.renderTest={submit,state,catalog,resolveHome,seven,pilot,evidence,pick,normalize};})();'),renderContext);
const ui=renderContext.renderTest;

assert(!/pilot privat/i.test(html));
function findClass(n,cls){return n.className===cls?n:n.children.map(x=>findClass(x,cls)).find(Boolean)}
for(const k of Object.keys(roots)){
 const bank=findClass(roots[k],'dialog-questions').children[1].children;
 assert.equal(bank.length,7);
 assert.equal(new Set(ui.seven(k)).size,7);
 for(const [i,id] of ui.seven(k).entries()){
  const [q,a,refs,children]=ui.pilot[id];
  assert.equal(bank[i].dataset.card,id);
  assert.equal(ui.resolveHome(q),k,q);
  assert.equal(children.split(' ').length,2);
  for(const child of children.split(' ')){
   ui.state[k]=x.newConversation();
   bank[i].handlers.click();
   assert.equal(ui.state[k].messages.at(-1).id,id);
   assert(roots[k].textContent.includes(a));
   for(const ref of refs.split(' ')){
    assert(ui.evidence[ref].url.startsWith('https://'));
    assert(roots[k].textContent.includes(ui.evidence[ref].text));
   }
   ui.submit(k,ui.pilot[child][0]);
   assert.equal(ui.state[k].messages.at(-1).id,child);
   assert(roots[k].textContent.includes(ui.pilot[child][1]));
   assert.equal(findClass(roots[k],'dialog-questions').children[1].children.length,7);
  }
 }
 findClass(roots[k],'dialog-reset').handlers.click();
 assert.equal(ui.state[k].messages.length,0);
}
const cases=[
 ['cariera','electrician in cluj','scope'],['cariera','si in ilfov','scope','c8'],['cariera','cat castiga un profesor','payother','c8'],['cariera','ce salariu are un electrician','c8'],['cariera','cat castiga un electrician debutant','wages'],['cariera','ce competente are un electrician','tasks'],['cariera','se cauta electricieni','demand'],['cariera','ce salariu are un inginer electrician','payother'],['cariera','ce autorizatie anre trebuie','auth'],['student','cand fac practica la inginerie electrica','s8'],['parinte','electrician constructor in dual','p8'],['parinte','de ce apar doua coduri 487 si 716','p9'],['cariera','ce salariu are un electrician auto','payother'],['cariera','electrician fara experienta','c9']]
for(const [k,q,id,prev] of cases)assert.equal(ui.pick(k,q,prev),id,q)

for(const [k,q,id] of [['student','practica la inginerie electrica in 2028','noYear'],['cariera','cat castiga un electrician in arad','scope'],['parinte','ultima medie la electrician constructor','unknown']]){
 ui.state[k]=x.newConversation();ui.submit(k,q);assert.equal(ui.state[k].messages.at(-1).id,id);
}
console.log('PASS 21 questions, 42 follow-ups, references, reset, free dialogue and limits');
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

for(const k of Object.keys(roots))for(const item of ui.catalog[k]){
 ui.state[k]=x.newConversation();ui.submit(k,item.q.en,item);
 assert.equal(ui.state[k].messages.at(-1).item.id,item.id);
}
console.log('PASS English catalog');
