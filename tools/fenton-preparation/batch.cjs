'use strict';
const {normalize,fail}=require('./contract.cjs');
function byteLength(body){
  if(body instanceof Uint8Array)return body.byteLength;
  if(typeof body!=='string')fail('serializedBody');
  let count=0;for(const c of body){const cp=c.codePointAt(0);count+=cp<=127?1:cp<=2047?2:cp<=65535?3:4;}return count;
}
// Exact size of caller-supplied serialized bytes; no assumed Fenton encoding or 1 MB definition.
// Split by whole infant groups, preserving source order. No submission or automatic retry.
function plan(input,{serialize,maxBytes,maxPackets=1000}={}){
  const request=normalize(input);
  if(typeof serialize!=='function'||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isSafeInteger(maxPackets)||maxPackets<1)fail('batchConfiguration');
  const packets=[];
  function visit(infants){
    const packet={...request,infants};
    const body=serialize(packet),bytes=byteLength(body);
    if(bytes<=maxBytes){
      if(packets.length>=maxPackets)fail('packetCount');
      packets.push({ordinal:packets.length,infantIds:infants.map(i=>i.infantId),observationIds:infants.flatMap(i=>i.observations.map(o=>o.observationId)),bytes,body});return;
    }
    if(infants.length===1)fail('seriesTooLarge');
    const mid=Math.floor(infants.length/2);visit(infants.slice(0,mid));visit(infants.slice(mid));
  }
  visit(request.infants);
  return packets;
}
// Local execution ledger, no persistent retries. Uncertain submissions require an explicit resolution.
function ledger(packets){
  const states=packets.map(p=>({ordinal:p.ordinal,state:'pending'}));
  const transitions={pending:['sending','cancelled'],sending:['complete','failed','uncertain','cancelled'],complete:[],failed:[],uncertain:[],cancelled:[]};
  return Object.freeze({
    transition(ordinal,next){const s=states[ordinal];if(!s||!transitions[s.state].includes(next))fail('packetTransition');s.state=next;},
    snapshot(){return states.map(s=>({...s}));},
    cancelPending(){for(const s of states)if(s.state==='pending')s.state='cancelled';}
  });
}
module.exports={byteLength,plan,ledger};
