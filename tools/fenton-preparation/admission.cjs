'use strict';
const {keys,token,fail}=require('./contract.cjs');
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function policy(p){
  keys(p,['windowMs','globalRequests','globalRows','actorRequests','actorRows','concurrency','actorConcurrency','maxActors']);
  for(const k of Object.keys(p))if(!int(p[k],1,k==='windowMs'?86400000:1000000))fail('admissionPolicy');
  if(p.actorRequests>p.globalRequests||p.actorRows>p.globalRows||p.actorConcurrency>p.concurrency||p.concurrency>p.globalRequests)fail('admissionPolicy');
  return {...p};
}
function fresh(window,now){return {version:1,window,lastNow:now,requests:0,rows:0,actors:{},seen:{},active:{}};}
function verify(s,p){
  keys(s,['version','window','lastNow','requests','rows','actors','seen','active']);
  if(s.version!==1||!int(s.lastNow,0,Number.MAX_SAFE_INTEGER)||s.window!==Math.floor(s.lastNow/p.windowMs)||!int(s.requests,0,p.globalRequests)||!int(s.rows,0,p.globalRows))fail('quotaState');
  for(const k of ['actors','seen','active'])if(!s[k]||typeof s[k]!=='object'||Object.getPrototypeOf(s[k])!==Object.prototype)fail('quotaState');
  const actors=Object.entries(s.actors),seen=Object.entries(s.seen),active=Object.entries(s.active);
  if(actors.length>p.maxActors||seen.length!==s.requests||active.length>p.concurrency)fail('quotaState');
  let requests=0,rows=0;
  for(const [id,a] of actors){token(id);keys(a,['requests','rows']);if(!int(a.requests,1,p.actorRequests)||!int(a.rows,a.requests,p.actorRows))fail('quotaState');requests+=a.requests;rows+=a.rows;}
  if(requests!==s.requests||rows!==s.rows)fail('quotaState');
  for(const [id,v] of seen){token(id);if(v!==true)fail('quotaState');}
  const counts=new Map();
  for(const [id,a] of active){token(id);keys(a,['actor','state']);token(a.actor);if(!['active','uncertain'].includes(a.state))fail('quotaState');let n=(counts.get(a.actor)||0)+1;counts.set(a.actor,n);if(n>p.actorConcurrency)fail('quotaState');}
}
function advance(raw,p,now){
  if(!int(now,0,Number.MAX_SAFE_INTEGER))fail('quotaClock');
  if(raw===null)return fresh(Math.floor(now/p.windowMs),now);
  verify(raw,p);if(now<raw.lastNow)fail('quotaClock');
  const s=JSON.parse(JSON.stringify(raw)),w=Math.floor(now/p.windowMs);
  if(w>s.window)return {...fresh(w,now),active:s.active};s.lastNow=now;return s;
}
// Pure transaction transitions, not a deployed limiter. Null means explicitly initialized,
// never a fallback for failed storage. A durable serializable transaction is mandatory.
function reserve(raw,limits,{now,actor,requestId,rows}){
  const p=policy(limits);token(actor);token(requestId);if(!int(rows,1,p.globalRows))fail('quotaWeight');
  const s=advance(raw,p,now);
  if(Object.hasOwn(s.seen,requestId)||Object.hasOwn(s.active,requestId))fail('duplicateAdmission');
  const a=s.actors[actor]||{requests:0,rows:0},active=Object.values(s.active);
  if(s.requests>=p.globalRequests||s.rows+rows>p.globalRows||a.requests>=p.actorRequests||a.rows+rows>p.actorRows||active.length>=p.concurrency||active.filter(v=>v.actor===actor).length>=p.actorConcurrency||(!Object.hasOwn(s.actors,actor)&&Object.keys(s.actors).length>=p.maxActors))fail('quotaDenied');
  s.requests++;s.rows+=rows;s.actors[actor]={requests:a.requests+1,rows:a.rows+rows};
  s.seen[requestId]=true;s.active[requestId]={actor,state:'active'};return s;
}
// No automatic expiry/refund for uncertain upstream work; authorized reconciliation is future work.
function finish(raw,limits,{now,requestId,outcome}){
  const p=policy(limits);token(requestId);if(raw===null)fail('quotaState');const s=advance(raw,p,now);
  if(!Object.hasOwn(s.active,requestId)||s.active[requestId].state!=='active')fail('quotaReservation');
  if(outcome==='settled')delete s.active[requestId];else if(outcome==='uncertain')s.active[requestId].state='uncertain';else fail('quotaOutcome');return s;
}
module.exports={policy,reserve,finish};
