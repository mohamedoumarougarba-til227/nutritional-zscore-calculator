'use strict';
const {fail}=require('./contract.cjs');
// Test-only orchestration. An uncertain upstream call must retain its quota reservation.
async function attempt({dispatch,schedule,timeoutMs,signal}={}){
  if(typeof dispatch!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)fail('requestConfiguration');
  if(signal?.aborted)return {state:'cancelled'};
  let cleanup,settled=false,started=false,onAbort;
  const result=await new Promise(resolve=>{
    const finish=value=>{if(!settled){settled=true;resolve(value);}};
    try{
      cleanup=schedule(()=>finish({state:started?'uncertain':'cancelled'}),timeoutMs);
      if(typeof cleanup!=='function')fail('requestConfiguration');
      onAbort=()=>finish({state:started?'uncertain':'cancelled'});
      if(signal&&typeof signal.addEventListener==='function')signal.addEventListener('abort',onAbort,{once:true});
      if(signal?.aborted)onAbort();
      if(settled)return;
      // Set started and call dispatch in the same microtask; no abort-to-dispatch gap.
      Promise.resolve().then(()=>{if(settled)return;started=true;return dispatch();}).then(value=>finish({state:'complete',value}),()=>finish({state:'uncertain'}));
    }catch(_){finish({state:started?'uncertain':'failed'});}
  });
  // A scheduler cleanup exception cannot erase whether dispatch occurred.
  try{if(typeof cleanup==='function')cleanup();}catch(_){}
  try{if(onAbort&&typeof signal?.removeEventListener==='function')signal.removeEventListener('abort',onAbort);}catch(_){}
  return result;
}
module.exports={attempt};
