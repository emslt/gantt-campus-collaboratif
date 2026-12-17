/* Transactions Project Campus 1.8.4. CAS par champ de tâche, structure atomique. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const side=(o,k)=>Object.hasOwn(o,k)?{present:true,value:clone(o[k])}:{present:false};
const safe=k=>typeof k==='string'&&!['__proto__','constructor','prototype'].includes(k);
function diff(a,b){
  const changes=[];
  for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
    if(k==='nextId')continue;
    if(k==='tasks'&&eq(a.tasks.map(t=>t.id),b.tasks.map(t=>t.id))){
      for(let i=0;i<a.tasks.length;i++){
        const x=a.tasks[i],y=b.tasks[i];
        for(const field of new Set([...Object.keys(x),...Object.keys(y)])){
          if(field==='id')continue;
          const before=side(x,field),after=side(y,field);
          if(!eq(before,after))changes.push({key:'tasks',id:x.id,field,before,after});
        }
      }
    }else if(!eq(side(a,k),side(b,k)))changes.push({key:k,before:side(a,k),after:side(b,k)});
  }
  return changes;
}
function target(q,c){
  if(!c||!safe(c.key)||c.key==='nextId')throw Error('Transaction invalide');
  if(c.id===undefined){if(c.field!==undefined)throw Error('Champ invalide');return [q,c.key];}
  if(c.key!=='tasks'||!Number.isSafeInteger(c.id))throw Error('Type invalide');
  const i=q.tasks.findIndex(t=>t.id===c.id);
  if(i<0)throw Error('Tâche supprimée');
  if(c.field===undefined)return [q.tasks,i]; // anciennes sauvegardes 1.8.3
  if(!safe(c.field)||c.field==='id')throw Error('Champ invalide');
  return [q.tasks[i],c.field];
}
function current(q,c){try{const [obj,k]=target(q,c);return side(obj,k);}catch{return null;}}
function validSide(s){return s&&typeof s.present==='boolean'&&(!s.present||Object.hasOwn(s,'value'));}
function apply(state,changes,validate){
  const q=clone(state),seen=new Set();
  for(const c of changes){
    if(!validSide(c?.before)||!validSide(c.after))throw Error('Valeur invalide');
    const [obj,k]=target(q,c),tag=JSON.stringify([c.key,c.id,c.field]);
    if(seen.has(tag))throw Error('Transaction dupliquée');seen.add(tag);
    if(!eq(side(obj,k),c.before))throw Error('Conflit : '+c.key+(c.id?' / '+c.id:'')+(c.field?' / '+c.field:''));
    if(c.after.present)obj[k]=clone(c.after.value);
    else{if(Array.isArray(obj))throw Error('Suppression invalide');delete obj[k];}
  }
  q.nextId=Math.max(q.nextId||1,1+Math.max(0,...q.tasks.map(t=>t.id)));
  return validate?validate(q):q;
}
const inverse=cs=>cs.map(c=>({...c,before:c.after,after:c.before}));
root.CampusSync={diff,apply,inverse,current,eq};
if(typeof module!=='undefined')module.exports=root.CampusSync;
})(globalThis);
