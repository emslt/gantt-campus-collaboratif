/* Project Campus 1.8.6 — transport compatible Maia Relay 0.4. */
(function(){
'use strict';
const $=id=>document.getElementById(id), E=new TextEncoder(), D=new TextDecoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''),bytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16)),clone=x=>JSON.parse(JSON.stringify(x));
const S=CampusSync, DEFAULT='https://maia-relay.onrender.com', PREFIX='campus18:';
const LAST=PREFIX+'last:'+location.pathname;
let startup=Promise.resolve(),fileWrite=Promise.resolve();
let active=false,suspended=false,host=false,ready=false,joined=false,initialized=false,applying=false,busy=false;
let ws,key,room,secret,actor,relay,app,base,view,hostId=null,rev=0,pending=[],rejected=[],undo=[],redo=[],seen=new Map();
let epoch=0,timer,queue=Promise.resolve(),seq=0,acks=new Map(),lastHost=0,lastProposal=0,handle=null,needsRefresh=false,saveError='',networkError='',lastSaved=0;
function notify(s){networkError=s;ui();}
const roleName=isHost=>isHost?'Responsable du projet':'Collaborateur';
const countLabel=(n,singular,plural)=>n+' '+(n===1?singular:plural);
function ui(){
  let state=!active?'Mode individuel':suspended?'Travail hors connexion':!joined?'Connexion en cours…':!ready?'En attente du responsable':(pending.length||needsRefresh)?'Synchronisation en cours':rejected.length?'Modifications à comparer':'Synchronisé';
  $('mcPanel').className=active?(suspended?'mc-offline':!joined||!ready||pending.length||needsRefresh?'mc-waiting':rejected.length?'mc-review':'mc-online'):'mc-solo';
  $('mcStatus').textContent=state;
  $('mcRole').textContent=active?roleName(host):'';
  $('mcCount').textContent=active?[pending.length?countLabel(pending.length,'modification en attente','modifications en attente'):'',rejected.length?countLabel(rejected.length,'conflit à résoudre','conflits à résoudre'):''].filter(Boolean).join(' · '):'';
  $('mcMessage').textContent=[saveError,networkError].filter(Boolean).join(' · ');
  const draft=active?{savedAt:lastSaved,error:saveError}:app.draftStatus?.()||{};
  $('mcSaved').textContent=draft.error?'Sauvegarde locale indisponible':draft.savedAt?'Enregistré sur cet appareil à '+new Date(draft.savedAt).toLocaleTimeString('fr-FR'):'';
  $('mcSaved').className=draft.error?'mc-save-error':'mc-save-ok';
  $('mcUndo').disabled=!active||!undo.length||!!pending.length;
  $('mcRedo').disabled=!active||!redo.length||!!pending.length;
  for(const id of ['mcStart','mcRelaySettings'])$(id).hidden=active;
  $('mcRecover').hidden=active||!localSessions().length;
  for(const id of ['mcCopy','mcMail','mcInviteLabel'])$(id).hidden=!active||!host;
  for(const id of ['mcUndo','mcRedo','mcExtra','mcRole','mcHistory'])$(id).hidden=!active;
  $('mcResume').hidden=!active||!suspended;
  $('mcSuspend').hidden=!active||suspended;
  $('mcResolve').hidden=!active||!rejected.length;
  $('mcExport').hidden=!active||(!pending.length&&!rejected.length);
  $('mcFile').textContent=handle?'Changer le fichier de sauvegarde…':'Activer la sauvegarde automatique dans un fichier…';
  if(!handle)$('mcFileNote').textContent='';
  document.body.classList.toggle('mc-active',active);document.body.classList.toggle('mc-host',active&&host);
}
function session(){return {secret,relay,actor,host,base,rev,pending,rejected,seen:[...seen],hostId,initialized,undo,redo,suspended,savedAt:lastSaved};}
function backup(){return active?{format:'campus-collab-1',project:clone(app.get()),session:clone(session())}:clone(app.get());}
function workState(r){
  return {base:r.base,pending:r.pending||[],rejected:r.rejected||[],undo:r.undo||[],redo:r.redo||[],initialized:r.initialized??true};
}
function sessionKey(){return PREFIX+room+':'+actor;}
function remember(value){
  // La préférence de l’onglet prévaut sur celle de l’appareil.
  // Une session explicitement ouverte devient le dernier travail, pas une simple réception réseau.
  try{sessionStorage.setItem(LAST,value);}catch{}
  try{localStorage.setItem(LAST,value);}catch{}
}
function lastWork(){
  try{return sessionStorage.getItem(LAST)??localStorage.getItem(LAST);}catch{return null;}
}
function persist(){
  if(!active)return true;
  try{
    let previous=null;
    try{previous=JSON.parse(localStorage.getItem(sessionKey())||'null');}catch{}
    const current=session();
    // Une simple suspension ou un rafraîchissement ne rajeunit pas le travail.
    if(!previous||!S.eq(workState(previous),workState(current)))lastSaved=Date.now();
    else lastSaved=previous.savedAt||lastSaved||Date.now();
    localStorage.setItem(sessionKey(),JSON.stringify(session()));saveError='';return true;
  }catch(e){saveError='Sauvegarde locale impossible. Téléchargez une sauvegarde JSON.';return false;}
}
function readCachedWork(){
  const ref=lastWork();
  if(!ref||ref==='individual'||!ref.startsWith(PREFIX))return null;
  try{const r=JSON.parse(localStorage.getItem(ref)||'null');if(!r)throw Error('absent');return validSession(r);}catch{throw Error('Le dernier travail enregistré n’a pas pu être récupéré. Ouvrez votre sauvegarde JSON.');}
}
function captureAndPersist(){
  if(!active)return app.saveDraft?.()!==false;
  capture(app.get());
  const ok=persist();ui();return ok;
}
async function flush(){
  const localOK=captureAndPersist();
  const fileOK=await saveFile();
  return {localOK,fileOK};
}
async function pauseAndFlush(){
  if(active){suspended=true;stopSocket();}
  return flush();
}
function check(q){const v=app.validate(clone(q));app.schedule(v);return v;}
function editing(){
  const el=document.activeElement;
  return !!document.querySelector('dialog[open]:not(.mc-dialog)')||
    !!(el&&el.matches('input:not([readonly]),textarea,select,[contenteditable=true]')&&!el.closest('#mcPanel'))||
    !!app.editing?.();
}
function show(q,force=false){
  if(!force&&S.eq(q,view)){needsRefresh=false;return;}
  if(!force&&editing()){needsRefresh=true;return;}
  needsRefresh=false;view=clone(q);applying=true;
  try{app.set(clone(q));view=clone(app.get());}finally{applying=false;}
}
function rebuild(force=false){
  let q=clone(base);
  for(const tx of pending){try{q=S.apply(q,tx.changes,check);}catch{/* Proposition conservée, arbitrage par l’hôte. */}}
  show(q,force);persist();ui();
}
function emit(event,arg,w=ws){
  return new Promise((resolve,reject)=>{
    if(!w||w!==ws||w.readyState!==1)return reject(Error('Déconnecté'));
    const id=++seq,t=setTimeout(()=>{acks.delete(id);reject(Error('Envoi non confirmé'));},5000);
    acks.set(id,a=>{clearTimeout(t);a?.ok?resolve():reject(Error('Relais refusé'));});
    try{w.send('42'+id+JSON.stringify([event,arg]));}catch(e){clearTimeout(t);acks.delete(id);reject(e);}
  });
}
async function send(m){
  if(!joined||suspended)throw Error('Déconnecté');
  const w=ws,iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:E.encode(room)},key,E.encode(JSON.stringify({...m,actor})));
  const b64=btoa(Array.from(new Uint8Array(data),x=>String.fromCharCode(x)).join(''));
  if(b64.length>240000)throw Error('Projet trop volumineux pour ce relais');
  await emit('message',{iv:hex(iv),data:b64},w);
}
function transmit(m){const e=epoch;return send(m).catch(err=>{if(e===epoch&&!suspended)notify(err.message);});}
function finish(tx,ok,reason){
  const i=pending.findIndex(t=>t.id===tx.id);if(i<0)return;
  const t=pending.splice(i,1)[0];lastProposal=0;
  if(ok){
    if(t.resolves)rejected=rejected.filter(x=>x.id!==t.resolves);
    if(t.kind==='undo'){undo.pop();redo.push(t.original);}
    else if(t.kind==='redo'){redo.pop();undo.push(t.original);}
    else{undo.push(t);redo=[];}
  }else{
    if(t.resolves)rejected=rejected.filter(x=>x.id!==t.resolves);
    rejected.push({...t,reason});
  }
}
function accept(tx){
  let result=seen.get(tx.id);
  if(!result){
    try{
      const next=S.apply(base,tx.changes,check);
      if(E.encode(JSON.stringify(next)).length>150000)throw Error('Projet trop volumineux');
      base=next;rev++;result={ok:true};
    }catch(e){result={ok:false,reason:e.message};}
    seen.set(tx.id,result);if(seen.size>500)seen.delete(seen.keys().next().value);
  }
  if(tx.actor===actor)finish(tx,result.ok,result.reason);
  persist();
  if(joined&&!suspended)void transmit({type:'result',to:tx.actor,id:tx.id,...result,rev,project:base});
}
function drain(){
  if(!active||suspended||!pending.length)return;
  if(host){while(pending.length)accept(pending[0]);rebuild();}
  else if(joined&&ready&&Date.now()-lastProposal>4000){
    lastProposal=Date.now();void transmit({type:'proposal',tx:pending[0]});
  }
}
async function receive(m){
  if(m.actor===actor||suspended)return;
  if(host){
    drain(); // appliquer les modifications hors ligne de l’hôte avant les propositions reçues
    if(m.type==='hello')void transmit({type:'snapshot',to:m.actor,rev,project:base});
    if(m.type==='proposal'&&m.tx?.actor===m.actor&&typeof m.tx.id==='string'&&Array.isArray(m.tx.changes)&&m.tx.changes.length<=500){accept(m.tx);rebuild();}
    return;
  }
  if(m.type==='host-online'){void transmit({type:'hello'});return;}
  if(m.type==='snapshot'&&m.to===actor){
    if(hostId&&hostId!==m.actor){notify('Responsable différent : ouvrez la sauvegarde originale du responsable.');return;}
    if(!Number.isInteger(m.rev)||m.rev<rev||(initialized&&m.rev===rev&&!S.eq(check(m.project),base))){
      ready=false;notify('Le responsable a ouvert une sauvegarde plus ancienne ou différente. Demandez-lui de reprendre son fichier le plus récent.');return;
    }
    const changed=!initialized||hostId!==m.actor||m.rev!==rev;
    hostId=m.actor;lastHost=Date.now();networkError='';base=check(m.project);rev=m.rev;ready=true;initialized=true;if(changed)rebuild();else ui();drain();
  }else if(m.type==='result'&&m.actor===hostId){
    if(!ready||!Number.isInteger(m.rev))return;
    if(m.rev===rev&&!S.eq(check(m.project),base)){ready=false;notify('Versions incompatibles. Demandez au responsable de reprendre sa dernière sauvegarde.');return;}
    lastHost=Date.now();
    if(m.rev>rev){base=check(m.project);rev=m.rev;}
    if(m.to===actor)finish({id:m.id},m.ok,m.reason);
    if(ready){networkError='';rebuild();drain();}else ui();
  }
}
function connect(){
  clearTimeout(timer);if(!active||suspended||ws)return;
  const url=new URL(relay);url.protocol='wss:';url.pathname='/socket.io/';url.search='EIO=4&transport=websocket';
  let w;
  try{w=ws=new WebSocket(url);}catch(e){notify(e.message);timer=setTimeout(connect,2500);return;}
  w.onmessage=e=>{
    if(w!==ws)return;const s=e.data;
    if(s[0]==='0'){w.send('40');return;}
    if(s==='2'){w.send('3');return;}
    if(s.startsWith('40')){
      emit('join',room,w).then(()=>{
        if(w!==ws)return;joined=true;ready=host;networkError='';lastProposal=0;
        if(host){drain();void transmit({type:'host-online'});}
        else void transmit({type:'hello'});
        ui();
      }).catch(e=>{if(w===ws){notify(e.message);w.close();}});
      return;
    }
    if(s.startsWith('43')){const m=s.match(/^43(\d+)(\[.*)$/);if(m){const cb=acks.get(+m[1]);acks.delete(+m[1]);cb?.(JSON.parse(m[2])[0]);}return;}
    if(s.startsWith('42')){
      queue=queue.then(async()=>{
        if(w!==ws)return;const [event,m]=JSON.parse(s.slice(2));if(event!=='message')return;
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(m.iv),additionalData:E.encode(room)},key,Uint8Array.from(atob(m.data),c=>c.charCodeAt(0)));
        if(w===ws)await receive(JSON.parse(D.decode(plain)));
      }).catch(e=>{if(w===ws)notify(e.message);});
    }
  };
  w.onclose=()=>{if(w!==ws)return;ws=null;joined=ready=false;ui();if(active&&!suspended)timer=setTimeout(connect,2500);};
  w.onerror=()=>{if(w===ws)notify('Connexion au relais impossible. Vos modifications restent locales.');};
}
function stopSocket(){clearTimeout(timer);const old=ws;ws=null;joined=ready=false;old?.close();lastProposal=0;}
function linkFor(){const u=new URL(location.href);u.hash='maia='+secret;u.searchParams.set('relay',relay);return u;}
function localSessions(){
  const entries=[];
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(PREFIX))continue;try{const r=JSON.parse(localStorage.getItem(k));if(r?.secret&&r?.actor&&r?.base?.name)entries.push(r);}catch{}}}catch{}
  return entries.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
}
function recoverDialog(){
  const d=element('dialog',undefined,'mc-dialog');d.append(element('h2','Récupérer mon travail'),element('p','Choisissez le travail enregistré sur cet appareil. Vous pourrez ensuite reprendre le travail collectif.'));
  for(const r of localSessions()){
    const item=element('article',undefined,'mc-conflict-card');
    item.append(element('h3',r.base.name+' — '+roleName(r.host)),element('p',(r.savedAt?new Date(r.savedAt).toLocaleString('fr-FR'):'Date inconnue')+' · '+(r.pending?.length||0)+' en attente · '+(r.rejected?.length||0)+' conflit(s)'));
    const b=element('button','Récupérer ce travail','primary');b.onclick=async()=>{d.close();try{if(await campusConfirm('Récupérer ce travail ?','Le projet affiché sera remplacé par le travail sélectionné. Téléchargez d’abord un JSON si vous souhaitez le conserver.','Récupérer'))await start(r.secret,r);}catch(e){notify(e.message);}};item.append(b);d.append(item);
  }
  const close=element('button','Annuler');close.onclick=()=>d.close();d.append(close);d.onclose=()=>d.remove();document.body.append(d);d.showModal();
}
function reset(){
  persist();epoch++;stopSocket();active=suspended=host=initialized=false;handle=null;remember('individual');
  pending=[];rejected=[];undo=[];redo=[];seen=new Map();rev=0;hostId=null;view=base=null;needsRefresh=false;lastHost=lastSaved=0;networkError=saveError='';
  const u=new URL(location.href);u.hash='';u.searchParams.delete('relay');history.replaceState(null,'',u);ui();
}
function validSession(r){
  if(!r||typeof r.host!=='boolean'||typeof r.actor!=='string'||!r.actor||!Array.isArray(r.pending)||!Array.isArray(r.rejected)||!Number.isInteger(r.rev)||r.rev<0||!/^([a-f0-9]{64})$/.test(r.secret||''))throw Error('Sauvegarde collaborative invalide');
  check(r.base);return r;
}
async function start(invite,restore,auto=false){
  if(busy||active)return;busy=true;
  try{
    relay=(restore?.relay||$('mcRelay').value).trim();const u=new URL(relay);
    if(u.protocol!=='https:')throw Error('Relais HTTPS requis');relay=u.origin;
    secret=invite||hex(crypto.getRandomValues(new Uint8Array(32)));if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Lien invalide');
    const material=await crypto.subtle.importKey('raw',bytes(secret),'HKDF',false,['deriveKey','deriveBits']),params=info=>({name:'HKDF',hash:'SHA-256',salt:E.encode('maia-campus-v1'),info:E.encode(info)});
    key=await crypto.subtle.deriveKey(params('key'),material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    room=hex(await crypto.subtle.deriveBits(params('room'),material,256));
    actor=restore?.actor||sessionStorage.getItem('campus18actor:'+room)||crypto.randomUUID();
    let cached=null;
    try{const c=JSON.parse(localStorage.getItem(PREFIX+room+':'+actor)||'null');if(c&&c.secret===secret&&c.actor===actor)cached=validSession(c);}catch{}
    const saved=restore?validSession(restore):cached;
    host=saved?saved.host:!invite;initialized=saved?(saved.initialized??true):host;
    base=check(saved?saved.base:app.get());
    if(host&&E.encode(JSON.stringify(base)).length>150000)throw Error('Projet trop volumineux pour la collaboration (limite 150 ko).');
    rev=saved?.rev||0;hostId=saved?.hostId||null;lastSaved=saved?.savedAt||0;
    pending=clone(saved?.pending||[]);rejected=clone(saved?.rejected||[]);undo=clone(saved?.undo||[]);redo=clone(saved?.redo||[]);seen=new Map(saved?.seen||[]);
    sessionStorage.setItem('campus18actor:'+room,actor);
    suspended=!!saved;active=true;view=clone(base);remember(sessionKey());
    // L’ouverture d’une sauvegarde ne rejoint jamais automatiquement la session.
    history.replaceState(null,'',linkFor());$('mcInvite').value=linkFor().href;
    rebuild(true);
    if(!suspended)connect();else ui();
  }finally{busy=false;}
}
function capture(q){
  if(!active||applying)return;
  const changes=S.diff(view,q);if(!changes.length)return;
  if(!host&&!initialized){queueMicrotask(()=>show(view,true));notify('Attendez la première synchronisation.');return;}
  pending.push({id:crypto.randomUUID(),actor,changes,kind:'normal'});view=clone(q);remember(sessionKey());persist();ui();queueMicrotask(drain);
}
function historyTx(kind){
  if(!active||pending.length)return;
  const t=(kind==='undo'?undo:redo).at(-1);if(!t)return;
  const changes=kind==='undo'?S.inverse(t.changes):t.changes;
  try{const q=S.apply(view,changes,check);pending.push({id:crypto.randomUUID(),actor,changes,kind,original:t});show(q,true);persist();ui();drain();}
  catch(e){notify('Annulation impossible : '+e.message);}
}
function saveFile(){
  if(!handle)return Promise.resolve(null);
  const target=handle,sessionEpoch=epoch,data=JSON.stringify(backup(),null,2);
  fileWrite=fileWrite.catch(()=>{}).then(async()=>{
    try{const w=await target.createWritable();await w.write(data);await w.close();if(epoch===sessionEpoch&&handle===target)$('mcFileNote').textContent='Fichier enregistré à '+new Date().toLocaleTimeString('fr-FR');return true;}
    catch(e){if(epoch===sessionEpoch&&handle===target){$('mcFileNote').textContent='Fichier non enregistré : '+e.message;notify('Sauvegarde dans le fichier impossible. Le brouillon local est distinct.');}return false;}
  });
  return fileWrite;
}
function download(data,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function inviteTeam(id){
  if(!active||!host)return;
  const recipients=app.get().resources.filter(r=>id===undefined||r.id===id).map(r=>String(r.email||'').trim()).filter(e=>/^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(e));
  if(!recipients.length){notify('Renseignez une adresse e-mail dans Paramètres → Équipe.');return;}
  location.href='mailto:'+recipients.map(encodeURIComponent).join(',')+'?subject='+encodeURIComponent('Invitation Project Campus')+'&body='+encodeURIComponent('Bonjour,\n\nRejoignez notre projet collaboratif :\n'+$('mcInvite').value+'\n\nÀ bientôt !');
}
const labels={name:'Intitulé',start:'Date au plus tôt',duration:'Durée (jours)',level:'Niveau hiérarchique',mode:'Mode de planification',deps:'Dépendances',assignments:'Affectations',actual:'Avancement et temps réel',milestone:'Jalon',color:'Couleur',notes:'Notes',tasks:'Planning (structure)',resources:'Équipe',risks:'Risques',expenses:'Dépenses',purchases:'Achats',meetings:'Réunions',charter:'Charte',week:'Jours ouvrés',hours:'Heures par jour',baseline:'Référence',holidays:'Jours fériés'};
function label(c){
  if(c.id!==undefined){
    const t=base.tasks.find(t=>t.id===c.id);
    return 'Tâche « '+(t?.name||c.before?.value?.name||c.after?.value?.name||'#'+c.id)+' » — '+(labels[c.field]||c.field||'fiche complète');
  }
  return labels[c.key]||c.key;
}
function format(s,c){
  if(!s)return 'Élément supprimé';
  if(!s.present)return 'Non renseigné';
  const v=s.value;
  if(v===null||v==='')return '—';
  if(typeof v==='boolean')return v?'Oui':'Non';
  if(typeof v!=='object'){
    if(typeof v==='number'&&c?.field==='duration')return v+' j';
    if(typeof v==='number'&&c?.key==='hours'&&c.id===undefined)return v+' h';
    return String(v);
  }
  if(Array.isArray(v))return v.map((x,i)=>typeof x==='object'&&x!==null?'— '+(x.name||'Élément '+(i+1))+' —\n'+format({present:true,value:x}):String(x)).join('\n\n')||'Aucun élément';
  return Object.entries(v).map(([k,a])=>(labels[k]||k)+' : '+(typeof a==='object'?format({present:true,value:a}):String(a))).join('\n');
}
function element(tag,t,cls){const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(cls)e.className=cls;return e;}
// Le choix libre est réservé aux champs dont le type et les limites sont connus.
function customSpec(c,shared){
  if(!shared)return null;
  const key=c.id===undefined?c.key:c.field;
  if(c.id!==undefined&&c.key!=='tasks')return null;
  if(key==='name')return {type:'text',placeholder:'Saisir un intitulé',read:v=>{
    if(typeof v!=='string'||!v.trim())throw Error('Saisissez un intitulé.');
    return v.trim();
  }};
  if(key==='start')return {type:'date',read:v=>{
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error('Saisissez une date valide.');
    const d=new Date(v+'T00:00:00Z');
    if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)throw Error('Saisissez une date valide.');
    return v;
  }};
  if(c.id!==undefined&&key==='duration')return {type:'number',min:1,max:1000,step:1,read:v=>{
    const n=Number(v);
    if(v===null||String(v).trim()===''||!Number.isInteger(n)||n<1||n>1000)throw Error('La durée doit être un nombre entier de 1 à 1 000 jours.');
    return n;
  }};
  if(c.id===undefined&&key==='hours')return {type:'number',min:.5,max:24,step:'any',read:v=>{
    const n=Number(v);
    if(v===null||String(v).trim()===''||!Number.isFinite(n)||n<.5||n>24)throw Error('La durée journalière doit être comprise entre 0,5 et 24 heures.');
    return n;
  }};
  return null;
}
function resolveDialog(){
  const d=element('dialog',undefined,'mc-dialog mc-resolution');d.id='mcResolution';
  d.append(element('h2','Comparer les modifications'),element('p','Plusieurs modifications ne peuvent pas être réunies automatiquement. Pour chaque champ, choisissez la valeur à retenir dans le projet commun.'));
  if(pending.length)d.append(element('p','Attendez la fin de la synchronisation pour appliquer vos choix.','mc-error'));
  for(const tx of rejected){
    const box=element('article',undefined,'mc-conflict-card'),form=element('form');
    if(tx.reason&&!tx.reason.startsWith('Conflit :'))form.append(element('p','Modification non intégrée : '+tx.reason,'mc-error'));
    const records=tx.changes.map((c,i)=>{
      const shared=S.current(base,c),row=element('fieldset',undefined,'mc-comparison');
      row.append(element('legend',label(c)));
      const grid=element('div',undefined,'mc-values');
      const spec=customSpec(c,shared);
      let customInput=null,customRadio=null;
      function updateCustom(){if(customInput){customInput.disabled=!customRadio.checked;customInput.required=customRadio.checked;}}
      const options=[
        ['initial','Valeur initiale','Avant votre modification',c.before],
        ['shared',!shared||S.eq(shared,c.before)?'Valeur partagée':'Modification de l’équipe','Actuellement dans le projet partagé',shared],
        ['mine','Ma modification','Votre proposition',c.after]
      ];
      for(const [value,title,description,val] of options){
        const l=element('label',undefined,'mc-choice mc-choice-'+value),r=element('input');r.type='radio';r.name='choice'+i;r.value=value;r.required=true;
        r.disabled=value!=='shared'&&!shared;
        if(shared&&S.eq(shared,c.before))r.checked=value==='mine';
        else if(shared&&S.eq(shared,c.after))r.checked=value==='shared';
        else if(!shared)r.checked=value==='shared';
        r.onchange=updateCustom;
        const content=element('div',undefined,'mc-choice-content');
        content.append(element('strong',title),element('small',description),element('pre',format(val,c)));
        l.append(r,content);grid.append(l);
      }
      row.append(grid);
      if(!shared)row.append(element('p','Cette tâche n’existe plus dans le projet partagé. La conserver supprimée est le seul choix disponible ici.','mc-structure-warning'));
      if(c.field===undefined&&c.key==='tasks')row.append(element('p','Ce choix concerne la structure complète du planning ou de la tâche : appliquer une autre version peut remplacer plusieurs modifications de l’équipe. Vérifiez les valeurs avant de valider.','mc-structure-warning'));
      else if(c.field===undefined&&[c.before,shared,c.after].some(v=>v?.present&&v.value!==null&&typeof v.value==='object'))row.append(element('p','Ce choix concerne l’ensemble de cette rubrique, et non un seul champ.','mc-structure-warning'));
      if(spec){
        const custom=element('div',undefined,'mc-custom'),l=element('label',undefined,'mc-custom-choice');
        customRadio=element('input');customRadio.type='radio';customRadio.name='choice'+i;customRadio.value='custom';customRadio.required=true;customRadio.onchange=updateCustom;
        l.append(customRadio,document.createTextNode('Saisir une nouvelle valeur'));
        const field=element('label',undefined,'mc-custom-field');
        field.append(element('span','Nouvelle valeur'));
        customInput=element('input');customInput.name='custom'+i;customInput.type=spec.type;customInput.disabled=true;
        for(const k of ['min','max','step','placeholder'])if(spec[k]!==undefined)customInput[k]=spec[k];
        field.append(customInput);custom.append(l,field);row.append(custom);
      }
      form.append(row);return {c,shared,i,spec};
    });
    const actions=element('div',undefined,'mc-form-actions'),b=element('button','Appliquer mes choix','primary');
    b.type='submit';b.disabled=pending.length>0;
    const errBox=element('p','','mc-error');errBox.setAttribute('role','alert');actions.append(b,errBox);form.append(actions);
    form.onsubmit=e=>{
      e.preventDefault();errBox.textContent='';
      if(pending.length){errBox.textContent='Attendez la fin des modifications en attente.';return;}
      if(records.some(r=>!S.eq(S.current(base,r.c),r.shared))){d.close();notify('Les valeurs partagées ont changé. Vérifiez de nouveau vos choix.');resolveDialog();return;}
      const fd=new FormData(form),changes=[];
      try{
        for(const {c,shared,i,spec} of records){
          const choice=fd.get('choice'+i);
          if(choice==='shared')continue;
          if(!shared||!['initial','mine','custom'].includes(choice))throw Error('Choisissez une valeur pour chaque modification.');
          const after=choice==='initial'?c.before:choice==='mine'?c.after:spec?{present:true,value:spec.read(fd.get('custom'+i))}:null;
          if(!after)throw Error('Cette valeur ne peut pas être modifiée librement.');
          if(!S.eq(shared,after))changes.push({...c,before:shared,after});
        }
        if(changes.length){const q=S.apply(base,changes,check);pending.push({id:crypto.randomUUID(),actor,kind:'resolution',resolves:tx.id,changes});show(q,true);}
        else rejected=rejected.filter(t=>t.id!==tx.id);
        persist();ui();d.close();drain();
      }catch(err){errBox.textContent='Choix impossible : '+err.message;}
    };
    box.append(form);d.append(box);
  }
  const close=element('button','Décider plus tard');close.onclick=()=>d.close();d.append(close);d.onclose=()=>d.remove();document.body.append(d);d.showModal();
}
function sameSession(a,b){return a&&b&&a.secret===b.secret&&a.actor===b.actor&&a.host===b.host;}
function snapshotSummary(r){
  return [r.base.name,r.savedAt?new Date(r.savedAt).toLocaleString('fr-FR'):'Date inconnue',countLabel(r.pending?.length||0,'modification en attente','modifications en attente'),countLabel(r.rejected?.length||0,'conflit','conflits')].join(' · ');
}
function chooseRecovery(cached,file){
  return new Promise(resolve=>{
    const d=element('dialog',undefined,'mc-dialog mc-recovery');
    d.append(element('h2','Quelle version du projet ouvrir ?'),element('p','Le fichier sélectionné et le travail enregistré sur cet appareil ne contiennent pas le même état. Choisissez lequel reprendre. Les modifications ne sont pas fusionnées par cette action.'));
    let result=null;
    for(const [title,r,recommended] of [['Travail enregistré sur cet appareil',cached,(cached.savedAt||0)>(file.savedAt||0)||cached.rev>file.rev],['Fichier sélectionné',file,false]]){
      const section=element('div',undefined,'mc-recovery-card');section.append(element('strong',title),element('p',snapshotSummary(r)));
      if(recommended)section.append(element('small','Plus récent selon la date ou la révision connue. Vérifiez le contenu avant de remplacer.'));
      const b=element('button',r===cached?'Reprendre mon travail local':'Ouvrir le fichier',recommended?'primary':'');
      b.onclick=()=>{result=r;d.close();};section.append(b);d.append(section);
    }
    d.append(element('p','Si vous changez de projet, pensez à télécharger une sauvegarde de celui qui est affiché avant de continuer.'));
    const cancel=element('button','Annuler');cancel.onclick=()=>d.close();d.append(cancel);
    d.onclose=()=>{d.remove();resolve(result);};document.body.append(d);d.showModal();
  });
}
async function leaveCurrent(){
  if(!active)return true;
  const result=await pauseAndFlush();
  if(!result.localOK&&result.fileOK!==true){
    notify('Sauvegarde impossible. Téléchargez un JSON avant de changer de projet.');return false;
  }
  reset();return true;
}
async function replaceAllowed(title='Ouvrir un autre projet ?'){
  await startup;
  const message=active?'Le travail collectif actuel sera conservé sur cet appareil. Pour disposer d’une copie sur un autre navigateur, téléchargez d’abord un JSON.':'Le projet affiché sera remplacé. Téléchargez d’abord une sauvegarde JSON si vous souhaitez le conserver.';
  if(!await campusConfirm(title,message,'Continuer'))return false;
  if(active&&!await leaveCurrent())return false;
  remember('individual');return true;
}
async function restore(data){
  await startup;
  const r=validSession(data.session);check(data.project);
  if(active)captureAndPersist();
  const cached=localSessions().find(c=>sameSession(c,r));
  let chosen=r;
  if(cached){
    // Date, suspension et simple historique des accusés réseau ne sont pas des changements de projet.
    if(S.eq(workState(cached),workState(r))){
      chosen=cached.rev>=r.rev?cached:r;
      if(active&&sameSession(session(),chosen)&&S.eq(workState(session()),workState(chosen))){notify('Ce travail est déjà ouvert.');return true;}
    }else{
      chosen=await chooseRecovery(cached,r);
      if(!chosen)return false;
      // La fenêtre ci-dessus est déjà la confirmation de remplacement.
      if(active&&!await leaveCurrent())return false;
      await start(chosen.secret,chosen);return true;
    }
  }
  if(active||!cached){
    if(!await replaceAllowed('Ouvrir la sauvegarde collaborative ?'))return false;
  }else if(!await campusConfirm('Reprendre le projet enregistré ?','Le projet affiché sera remplacé par le travail de cette sauvegarde.','Reprendre'))return false;
  await start(chosen.secret,chosen);return true;
}
window.CampusCollab={
  backup,active:()=>active,inviteTeam,capture,undo:()=>historyTx('undo'),redo:()=>historyTx('redo'),replaceAllowed,restore,flush,pauseAndFlush,refresh:()=>{if(app)ui();},ready:()=>startup,
  init(adapter){
    app=adapter;
    const panel=element('div');panel.id='mcPanel';
    panel.innerHTML=`
      <div class="mc-top">
        <div class="mc-context">
          <strong class="mc-heading">Collaboration</strong>
          <span id="mcRole" class="mc-role"></span>
          <span id="mcStatus" role="status"></span>
          <span id="mcCount" aria-live="polite"></span>
        </div>
        <div class="mc-actions">
          <button id="mcStart" class="primary">Partager le projet</button>
          <button id="mcRecover">Récupérer mon travail</button>
          <button id="mcResume" class="primary">Reprendre le travail collectif</button>
          <button id="mcSuspend">Travailler hors connexion</button>
          <button id="mcResolve" class="primary">Comparer les modifications</button>
          <button id="mcCopy">Copier l’invitation</button>
          <button id="mcMail">Inviter par mail</button>
          <span id="mcHistory" class="mc-history">
            <button id="mcUndo" title="Annuler ma dernière modification" aria-label="Annuler ma dernière modification">↶</button>
            <button id="mcRedo" title="Rétablir ma modification" aria-label="Rétablir ma modification">↷</button>
          </span>
          <details id="mcRelaySettings"><summary>Paramètres de connexion</summary><div class="mc-options"><label>Adresse HTTPS du relais<input id="mcRelay" value="${DEFAULT}"></label></div></details>
          <details id="mcExtra"><summary>Plus d’options</summary><div class="mc-options">
            <label id="mcInviteLabel">Lien d’invitation<input id="mcInvite" readonly></label>
            <strong>Sauvegarde</strong>
            <button id="mcFile"></button>
            <span id="mcFileNote"></span>
            <button id="mcIndependent">Enregistrer une copie personnelle</button>
            <small>La copie personnelle ne sera plus liée au projet partagé. Votre collaboration actuelle reste active.</small>
            <button id="mcExport">Exporter les modifications non intégrées</button>
            <strong>Collaboration</strong>
            <button id="mcLeave">Passer en mode individuel…</button>
            <small>Les sauvegardes collaboratives et les invitations contiennent une clé d’accès. Gardez-les privées.</small>
          </div></details>
        </div>
      </div>
      <div class="mc-footer"><span id="mcSaved"></span><span id="mcMessage" role="status"></span><button type="button" class="mc-privacy-link" id="mcPrivacy" title="Comprendre la conservation de vos données"><span aria-hidden="true">✓</span> Vos données restent sous votre contrôle</button><a class="mc-help-link" href="guide.html" target="_blank" rel="noopener">Guide utilisateur</a></div>`;
    document.querySelector('header').after(panel);
    $('mcStart').onclick=()=>startup.then(()=>start()).catch(e=>notify(e.message));
    $('mcRecover').onclick=recoverDialog;
    $('mcPrivacy').onclick=()=>app.openPrivacy?.();
    $('mcSuspend').onclick=async()=>{networkError='';const result=await pauseAndFlush();if(result.localOK)notify(result.fileOK===false?'Travail local conservé, mais fichier automatique non enregistré. Téléchargez une sauvegarde JSON.':'Travail conservé sur cet appareil. Pour changer de navigateur, téléchargez une sauvegarde JSON.');ui();};
    $('mcResume').onclick=()=>{suspended=false;networkError='';persist();if(host)drain();connect();ui();};
    $('mcCopy').onclick=()=>navigator.clipboard.writeText($('mcInvite').value).then(()=>notify('Invitation copiée.')).catch(()=>{ $('mcExtra').open=true;$('mcInvite').select();});
    $('mcMail').onclick=()=>inviteTeam();
    $('mcUndo').onclick=()=>historyTx('undo');$('mcRedo').onclick=()=>historyTx('redo');
    $('mcFile').onclick=async()=>{try{if(!window.showSaveFilePicker)throw Error('Ce navigateur ne permet pas l’enregistrement automatique dans un fichier. Le brouillon local reste actif.');handle=await showSaveFilePicker({suggestedName:'project-campus-session.gantt.json'});await saveFile();ui();}catch(e){if(e.name!=='AbortError')notify(e.message);}};
    $('mcIndependent').onclick=()=>download(app.get(),'project-campus-copie.gantt.json');
    $('mcExport').onclick=()=>download({pending,rejected},'campus-modifications.json');
    $('mcResolve').onclick=resolveDialog;
    $('mcLeave').onclick=async()=>{
      if(!await campusConfirm('Passer en mode individuel ?','Le travail collectif sera conservé dans ce navigateur. Vous retrouverez une copie personnelle du projet affiché. Pour reprendre le collectif depuis un autre navigateur, téléchargez une sauvegarde JSON avant de quitter.','Passer en mode individuel'))return;
      const q=clone(app.get());if(!await leaveCurrent())return;app.set(q);
    };
    setInterval(saveFile,120000);
    setInterval(()=>{
      if(!active)return;
      if(needsRefresh&&!editing())rebuild();
      if(suspended||!joined)return;
      if(!host){if(Date.now()-lastHost>16000){ready=false;ui();}void transmit({type:'hello'});}
      drain();
    },5000);
    document.addEventListener('focusout',()=>setTimeout(()=>{if(active&&needsRefresh&&!editing())rebuild();},0));
    window.addEventListener('pagehide',()=>{captureAndPersist();});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){captureAndPersist();void saveFile();}});
    ui();
    const invite=new URLSearchParams(location.hash.slice(1)).get('maia');
    startup=(async()=>{
      if(invite){
        $('mcRelay').value=new URLSearchParams(location.search).get('relay')||DEFAULT;
        const material=await crypto.subtle.importKey('raw',bytes(invite),'HKDF',false,['deriveBits']);
        const r=hex(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:E.encode('maia-campus-v1'),info:E.encode('room')},material,256));
        const a=sessionStorage.getItem('campus18actor:'+r);
        if(a&&localStorage.getItem(PREFIX+r+':'+a)){await start(invite);return;}
        if(await campusConfirm('Rejoindre le projet partagé ?','Le projet affiché peut être remplacé. Annulez pour ouvrir une sauvegarde collaborative ou conserver votre travail.','Rejoindre'))await start(invite);
        else {const u=new URL(location.href);u.hash='';u.searchParams.delete('relay');history.replaceState(null,'',u);}
      }else{
        const saved=readCachedWork();
        if(saved)await start(saved.secret,saved,true);
        else remember('individual');
      }
    })().catch(e=>notify('Reprise impossible : '+e.message));
    return startup;

  }
};
})();
