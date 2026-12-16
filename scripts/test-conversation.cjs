const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('releases/RADAR_PREJOB_FINAL.html','utf8');const js=html.match(/<script id="conversation-pilot-js">([\s\S]*?)<\/script>/)[1];const context={document:{documentElement:{lang:'ro'}},console};
// Exercise actual matcher, conversation state and responses independently of browser rendering.
const cut=js.indexOf('  function render(k,scroll=false)');assert(cut>0);vm.runInNewContext(js.slice(0,cut)+'function render(){};globalThis.test={catalog,state,score,matches,isAmbiguous,branch,submit,normalize};})();',context);const x=context.test;let count=0;
for(const [k,items] of Object.entries(x.catalog)){
 assert.equal(items.length,15);for(const q of items){assert.equal(q.a.ro.length,3);assert.equal(q.a.en.length,3);assert.equal(x.matches(q.q.ro,items)[0].item.id,q.id);assert.equal(x.matches(q.q.en,items)[0].item.id,q.id);assert.equal(x.score(q.q.ro,q),100);assert.equal(x.score(q.q.en,q),100);x.state[k].messages=[];x.submit(k,q.q.ro,q);assert.equal(x.state[k].messages[1].item.id,q.id);assert.equal(x.state[k].messages[1].branch,0);count++;}
}
function reset(k){Object.assign(x.state[k],{messages:[],active:null,branch:null,probeAnswered:false})}
reset('cariera');x.submit('cariera','Vreau o marire si o discutie de negociere cu seful');assert.equal(x.state.cariera.messages[1].item.id,'cariera-13');assert.equal(x.state.cariera.messages[1].branch,2);
reset('cariera');x.submit('cariera','Caut ceva dupa serviciu, doar in weekend');assert.equal(x.state.cariera.messages[1].item.id,'cariera-05');assert.equal(x.state.cariera.messages[1].branch,1);
reset('cariera');x.submit('cariera','asdf gibberish 123');assert.equal(x.state.cariera.messages[1].type,'noMatch');
reset('cariera');x.submit('cariera',x.catalog.cariera[0].q.ro,x.catalog.cariera[0]);x.submit('cariera','Venit suplimentar, fara sa plec');assert.equal(x.state.cariera.messages[3].branch,2);
reset('student');x.submit('student','Sunt anul II la geografie. După licență ce opțiuni am?');assert.equal(x.state.student.messages[1].item.id,'student-01');
reset('student');x.submit('student','Sunt la facultate si ma gandesc sa fac bani din toamna');assert.equal(x.state.student.messages[1].type,'clarify');
assert.equal((html.match(/class="dialog-model perspective-page"/g)||[]).length,3);assert.equal((html.match(/<section\b/g)||[]).length,11);assert.equal((html.match(/<\/section>/g)||[]).length,11);assert.equal((html.match(/data-dialog="(cariera|student|parinte)"/g)||[]).length,3);assert(!js.includes('fetch('));assert(!js.includes('localStorage'));assert(!js.includes('sessionStorage'));assert(!js.includes('innerHTML'));
console.log(`PASS ${count} întrebări RO/EN (90 potriviri exacte), selecții B/C, continuare, reformulare, ambiguitate, necunoscut, structură și lipsa stocării/transmiterii în codul dialogului`);
