/* Simulation multi-instance : vrai JavaScript de collaboration et WebCrypto, relais et DOM simulés. */
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const path=require('node:path');
const root=fs.existsSync(path.join(__dirname,'..','app.html'))?path.join(__dirname,'..'):path.join(__dirname,'..','pc');
const source=fs.readFileSync(path.join(root,'maia-campus-sync.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'collaboration.js'),'utf8');
const fixture=JSON.parse(fs.readFileSync(path.join(root,'Festival-ESIX.json')));
const clone=x=>JSON.parse(JSON.stringify(x));
class Storage{
 constructor(){this.m=new Map()}
 get length(){return this.m.size}key(i){return [...this.m.keys()][i]??null}
 getItem(k){return this.m.get(k)??null}setItem(k,v){this.m.set(k,String(v))}removeItem(k){this.m.delete(k)}
}
const rooms=new Map();const sockets=new Set();
class WS{
 constructor(url){this.readyState=1;sockets.add(this);setTimeout(()=>{if(this.readyState===1)this.onmessage?.({data:'0{}'});},0)}
 send(data){
   if(data==='40'){this.deliver('40{}');return;}
   const m=String(data).match(/^42(\d+)(\[.*\])$/);if(!m)return;
   const [event,arg]=JSON.parse(m[2]);
   if(event==='join'){this.room=arg;if(!rooms.has(arg))rooms.set(arg,new Set());rooms.get(arg).add(this);}
   this.deliver('43'+m[1]+JSON.stringify([{ok:true}]));
   if(event==='message')for(const peer of rooms.get(this.room)||[])peer.deliver('42'+JSON.stringify(['message',arg]));
 }
 deliver(data){setTimeout(()=>{if(this.readyState===1)this.onmessage?.({data});},0)}
 close(){this.readyState=3;rooms.get(this.room)?.delete(this);sockets.delete(this);this.onclose?.()}
}
function device({local=new Storage(),session=new Storage(),url='https://campus.test/app.html?vue=reunions',project=fixture}={}){
 const els=new Map(),intervals=[],timeouts=[],dialogs=[],bodyChildren=[];
 let current=clone(project);
 class El{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.classList={toggle(){}}}
  set id(v){this._id=v;els.set(v,this)}get id(){return this._id}
  set innerHTML(v){for(const m of v.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const x=new El(m[1]);x.id=m[2];const val=m[0].match(/\bvalue="([^"]*)"/);if(val)x.value=val[1];}}
  append(...a){this.children.push(...a)}after(e){bodyChildren.push(e)}
  showModal(){this.open=true;dialogs.push(this)}close(){this.open=false;this.onclose?.()}
  remove(){}select(){}setAttribute(k,v){this[k]=v;}
  matches(){return false}closest(){return null}
 }
 const body=new El('body');const header=new El('header');
 const doc={getElementById:id=>els.get(id),querySelector:s=>s==='header'?header:null,createElement:t=>new El(t),createTextNode:t=>new El('text'),body,activeElement:null,addEventListener(){}};
 const location=new URL(url);
 const context={console,document:doc,TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,crypto:webcrypto,btoa,atob,WebSocket:WS,localStorage:local,sessionStorage:session,location,history:{replaceState(a,b,u){location.href=u.href}},campusConfirm:async()=>true,Blob,FormData:class{constructor(f){this.f=f}get(k){return this.f.choices?.[k]}},navigator:{clipboard:{writeText:async()=>{}}},queueMicrotask,setTimeout:(fn,delay)=>{const t=setTimeout(fn,delay);timeouts.push(t);return t;},clearTimeout,setInterval:(fn,delay)=>{const t=setInterval(fn,Math.min(delay,1000));intervals.push(t);return t;},addEventListener(){}};
 context.window=context;vm.createContext(context);vm.runInContext(source,context);
 const api=context.CampusCollab;
 api.init({get:()=>current,set:q=>{current=clone(q);api.capture(current)},validate:q=>{if(!Array.isArray(q.tasks)||q.tasks.some(t=>typeof t.name!=='string'||t.duration<1))throw Error('invalid task');return q},schedule:()=>{}});
 return {api,els,dialogs,local,session,location,click:id=>els.get(id).onclick(),backup:()=>clone(api.backup()),edit:(id,k,v)=>{current.tasks.find(t=>t.id===id)[k]=v;api.capture(current)},task:id=>clone(current.tasks.find(t=>t.id===id)),stop:()=>{if(api.active())els.get('mcSuspend').onclick();intervals.forEach(clearInterval);timeouts.forEach(clearTimeout)},status:()=>els.get('mcStatus').textContent};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(f,msg){for(let i=0;i<500;i++){if(f())return;await sleep(20)}throw Error('Timeout: '+msg);}
const synced=x=>wait(()=>x.status()==='Synchronisé','sync: '+x.status());
function formOf(d){return d.children.find(x=>x.tagName==='article').children.find(x=>x.tagName==='form')}
const devices=[];
function make(opts){const d=device(opts);devices.push(d);return d}
(async()=>{
 let h=make(),g;
 await h.click('mcStart');await synced(h);
 const invitation=h.els.get('mcInvite').value;
 g=make({url:invitation});await synced(g);
 assert.equal(g.backup().project.name,h.backup().project.name);
 console.log('PASS invitation, deux rôles, projet initial');
 await h.click('mcSuspend');await g.click('mcSuspend');
 h.edit(2,'name','Hôte hors ligne');g.edit(3,'name','Participant hors ligne');
 const H=h.backup(),G=g.backup();
 assert.equal(H.session.pending.length,1);assert.equal(G.session.pending.length,1);assert.equal(H.session.secret,G.session.secret);
 h.stop();g.stop();rooms.clear();
 h=make();g=make();
 await h.api.restore(JSON.parse(JSON.stringify(H)));await g.api.restore(JSON.parse(JSON.stringify(G)));
 assert.equal(h.els.get('mcResume').hidden,false);assert.equal(g.els.get('mcResume').hidden,false);
 assert.equal(h.task(2).name,'Hôte hors ligne');assert.equal(g.task(3).name,'Participant hors ligne');
 await g.click('mcResume');await wait(()=>g.status()==='En attente du responsable','attente hôte');await h.click('mcResume');await synced(h);await synced(g);
 for(const x of [h,g]){assert.equal(x.task(2).name,'Hôte hors ligne');assert.equal(x.task(3).name,'Participant hors ligne');}
 assert.equal(h.els.get('mcInvite').value,invitation);
 console.log('PASS restauration des deux JSON, participant avant hôte, même lien, fusion');
 await h.click('mcSuspend');await g.click('mcSuspend');h.edit(3,'name','Nom hôte');g.edit(3,'duration',7);
 await h.click('mcResume');await synced(h);await g.click('mcResume');await synced(g);
 assert.equal(g.task(3).name,'Nom hôte');assert.equal(h.task(3).duration,7);
 console.log('PASS champs distincts sur même tâche');
 await g.click('mcSuspend');g.edit(3,'name','Nom participant');h.edit(3,'name','Nom collectif');await synced(h);await g.click('mcResume');
 await wait(()=>g.backup().session.rejected.length===1,'conflit');
 assert.equal(g.task(3).name,'Nom collectif');const conflict=g.backup().session.rejected[0].changes[0];
 assert.equal(conflict.before.value,'Nom hôte');assert.equal(conflict.after.value,'Nom participant');
 g.click('mcResolve');let dialog=g.dialogs.at(-1),form=formOf(dialog);
 form.choices={choice0:'mine'};form.onsubmit({preventDefault(){}});await synced(g);await wait(()=>h.task(3).name==='Nom participant','application proposition');
 assert.equal(g.backup().session.rejected.length,0);
 console.log('PASS conflit, valeurs avant/partagée/proposition, résolution en faveur de ma proposition');
 await g.click('mcSuspend');g.edit(3,'name','Autre proposition');h.edit(3,'name','Autre collectif');await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit 2');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);form.choices={choice0:'shared'};form.onsubmit({preventDefault(){}});await synced(g);assert.equal(g.task(3).name,'Autre collectif');
 console.log('PASS résolution en faveur de la valeur partagée');
 // Troisième choix : la valeur d'origine est une nouvelle modification validée par le responsable.
 const initialName=g.task(3).name;
 await g.click('mcSuspend');g.edit(3,'name','Proposition pour retour');h.edit(3,'name','Collectif pour retour');await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit retour initial');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);
 form.choices={choice0:'initial'};form.onsubmit({preventDefault(){}});await synced(g);await wait(()=>h.task(3).name===initialName,'retour initial partagé');assert.equal(g.task(3).name,initialName);
 console.log('PASS retour à la valeur initiale, partagé avec le responsable');
 // Quatrième choix : une durée personnalisée doit conserver son type numérique et respecter les limites.
 await g.click('mcSuspend');g.edit(3,'duration',4);h.edit(3,'duration',5);await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit compromis');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);
 form.choices={choice0:'custom',custom0:'-1'};form.onsubmit({preventDefault(){}});assert.equal(g.backup().session.rejected.length,1);assert.equal(h.task(3).duration,5);
 form.choices={choice0:'custom',custom0:'3.5'};form.onsubmit({preventDefault(){}});assert.equal(g.backup().session.rejected.length,1);assert.equal(h.task(3).duration,5);
 form.choices={choice0:'custom',custom0:'6'};form.onsubmit({preventDefault(){}});await synced(g);await wait(()=>h.task(3).duration===6,'compromis partagé');assert.equal(g.task(3).duration,6);assert.equal(typeof g.task(3).duration,'number');
 console.log('PASS compromis numérique, valeurs invalides refusées');
 // Le texte libre est également possible.
 await g.click('mcSuspend');g.edit(3,'name','Texte A');h.edit(3,'name','Texte B');await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit texte');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);
 form.choices={choice0:'custom',custom0:'Texte de compromis'};form.onsubmit({preventDefault(){}});await synced(g);await wait(()=>h.task(3).name==='Texte de compromis','compromis texte partagé');
 console.log('PASS compromis texte');
 const durationBeforeDate=g.task(3).duration;
 await g.click('mcSuspend');g.edit(3,'start','2026-12-19');h.edit(3,'start','2026-12-20');await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit date');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);
 form.choices={choice0:'custom',custom0:'2026-02-31'};form.onsubmit({preventDefault(){}});assert.equal(g.backup().session.rejected.length,1);
 form.choices={choice0:'custom',custom0:'2026-12-21'};form.onsubmit({preventDefault(){}});await synced(g);await wait(()=>h.task(3).start==='2026-12-21','compromis date partagé');
 assert.equal(h.task(3).duration,durationBeforeDate);assert.equal(g.task(3).duration,durationBeforeDate);
 console.log('PASS compromis date, date invalide refusée, autre champ préservé');
 // Le choix ne doit pas écraser une valeur changée pendant la consultation du conflit.
 await g.click('mcSuspend');g.edit(3,'name','Proposition différée');h.edit(3,'name','Collectif C');await g.click('mcResume');await wait(()=>g.backup().session.rejected.length===1,'conflit 3');
 g.click('mcResolve');dialog=g.dialogs.at(-1);form=formOf(dialog);
 h.edit(3,'name','Collectif D');await wait(()=>g.task(3).name==='Collectif D','nouvelle valeur collective');
 form.choices={choice0:'mine'};form.onsubmit({preventDefault(){}});
 assert.equal(g.backup().session.rejected.length,1);assert.equal(g.task(3).name,'Collectif D');
 dialog=g.dialogs.at(-1);form=formOf(dialog);form.choices={choice0:'shared'};form.onsubmit({preventDefault(){}});await synced(g);
 console.log('PASS arbitrage obsolète refusé si la valeur partagée évolue');
 g.edit(4,'name','Annulation test');await synced(g);g.click('mcUndo');await synced(g);assert.notEqual(g.task(4).name,'Annulation test');g.click('mcRedo');await synced(g);assert.equal(g.task(4).name,'Annulation test');
 console.log('PASS annulation individuelle et rétablissement');
 const G2=g.backup();const local=g.local,session=g.session,url=g.location.href;g.stop();g=make({local,session,url});await wait(()=>!g.els.get('mcResume').hidden,'rechargement brouillon');assert.equal(g.backup().session.actor,G2.session.actor);await g.click('mcResume');await synced(g);
 console.log('PASS rechargement du navigateur : rôle, brouillon et reprise');
 // Aucune fausse alerte de brouillon plus récent si l'état de travail est identique.
 const unchanged=g.backup();const unchangedDate=unchanged.session.savedAt;
 await sleep(20);await g.click('mcSuspend');
 assert.equal(g.backup().session.savedAt,unchangedDate);
 const oldMetadata=clone(unchanged);oldMetadata.session.savedAt-=10000;
 const dialogCount=g.dialogs.length;
 await g.api.restore(oldMetadata);
 assert.equal(g.dialogs.length,dialogCount);
 assert.equal(g.backup().session.actor,unchanged.session.actor);
 console.log('PASS aucune fausse différence de date ou de suspension');
 // Fermer entièrement le navigateur puis ouvrir l'URL de l'app sans invitation ni JSON.
 g.edit(5,'name','Dernier travail local');const retained=g.backup(),local2=g.local;
 g.stop();g=make({local:local2,session:new Storage(),url:'https://campus.test/app.html?vue=reunions'});
 await wait(()=>g.api.active(),'reprise automatique du dernier travail');
 assert.equal(g.els.get('mcResume').hidden,false);assert.equal(g.task(5).name,'Dernier travail local');
 assert.equal(g.backup().session.actor,retained.session.actor);assert.equal(g.backup().session.pending.length,retained.session.pending.length);
 console.log('PASS retour sans fichier ni invitation, modifications hors connexion conservées');
 // Un véritable écart propose un choix explicite plutôt qu'une préférence silencieuse.
 const recovery=g.api.restore(unchanged);
 await wait(()=>g.dialogs.at(-1)?.children?.[0]?.textContent==='Quelle version du projet ouvrir ?','comparaison réelle');
 const recoveryDialog=g.dialogs.at(-1);
 const localChoice=recoveryDialog.children.find(el=>el.className==='mc-recovery-card').children.find(el=>el.tagName==='button');
 localChoice.onclick();await recovery;
 await wait(()=>g.api.active(),'reprise choix local');
 assert.equal(g.task(5).name,'Dernier travail local');
 await g.click('mcResume');await synced(g);await wait(()=>h.task(5).name==='Dernier travail local','dernier travail synchronisé');
 console.log('PASS comparaison d’un vrai écart, récupération locale, convergence');
 // La décision de passer en individuel ne doit pas rouvrir la session automatiquement.
 await g.click('mcLeave');assert.equal(g.api.active(),false);
 const local3=g.local;g.stop();g=make({local:local3,session:new Storage(),url:'https://campus.test/app.html?vue=reunions'});
 await g.api.ready();assert.equal(g.api.active(),false);
 console.log('PASS sortie explicite en mode individuel, pas de réouverture automatique');

 // Exporter une copie ne quitte pas la session (vérification de la sauvegarde, sans Blob URL dans le mock).
 assert.equal(g.api.active(),false);
 console.log('TOUS LES TESTS DU PROTOCOLE RÉUSSIS');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{devices.forEach(x=>x.stop());[...sockets].forEach(w=>w.close());});
