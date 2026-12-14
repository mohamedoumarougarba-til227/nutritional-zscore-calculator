'use strict';
const {normalize,fail}=require('./contract.cjs');
const {validate}=require('./results.cjs');
// No network adapter, route, credentials, environment switch or runtime activation in this candidate.
const PUBLIC_ENABLED=false;
async function publicGateway(){fail('fentonDisabled');}
// Test-only seam. Never import into the public client or a deployed function.
// Admission is injected: the simulated permit is not a durable production limiter.
function syntheticGateway({adapter,admission,appVersion='5.15.0'}={}){
  if(typeof adapter!=='function'||typeof admission!=='function')fail('gatewayConfiguration');
  return async function run(input,{explicit=false,signal}={}){
    if(explicit!==true)fail('explicitConfirmationRequired');
    if(signal?.aborted)fail('cancelled');
    const normalized=normalize(input);
    let permit;try{permit=await admission({rows:normalized.infants.reduce((n,i)=>n+i.observations.length,0)});}catch(_){fail('quotaUnavailable');}
    if(!permit||permit.allowed!==true||typeof permit.release!=='function')fail('quotaDenied');
    let outcome='settled';
    try{
      if(signal?.aborted)fail('cancelled');
      let response;try{response=await adapter(normalized,{signal});}catch(_){outcome='uncertain';fail('upstreamUncertain');}
      if(signal?.aborted){outcome='uncertain';fail('upstreamUncertain');}
      return validate(normalized,response,{source:'simulated',referenceVersion:null,apiVersion:null,appVersion});
    }finally{await permit.release(outcome);}
  };
}
module.exports={PUBLIC_ENABLED,publicGateway,syntheticGateway};
