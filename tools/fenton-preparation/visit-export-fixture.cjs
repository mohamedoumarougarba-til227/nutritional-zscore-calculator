'use strict';
const {generateKeyPairSync}=require('node:crypto'),{prepareLot}=require('./workspace-bridge.cjs'),{historyCandidate}=require('./results.cjs'),{bind}=require('./visit-binding.cjs'),R=require('./receipt.cjs');
function fixture(){
 let n=100;const tokenFactory=()=> (++n).toString(16).padStart(32,'0');
 const d={growthProfile:'fenton',fentonConfirmed:true,fentonMode:'growth',ageMode:'pma',postmenstrualDays:'213',gender:'F',weight:'1350.00',height:'39',headCircumference:'27'};
 const visits=[{visitId:'SELECTED-VISIT',revision:1,draft:d},{visitId:'OTHER-PRIVATE',revision:1,draft:{...d,weight:'1876.543',gender:'M'}}];
 const lot=prepareLot(visits.map(v=>({child:v.draft})),{tokenFactory}),input=lot.requests[0];
 const rows=input.infants.flatMap((i,k)=>i.observations.map(o=>({infantId:i.infantId,observationId:o.observationId,metrics:Object.fromEntries(Object.keys(o.measures).map(m=>[m,{z:k?'9.87654':'-0.4150',percentile:k?'99.999':'34',delta:k?'1.23456':'-0.190'}]))})));
 const envelope=historyCandidate(input,{version:1,requestId:input.requestId,rows},{source:'official',referenceVersion:'2025',apiVersion:null,appVersion:'5.15.0'});
 const binding=bind(input,lot.links.map(l=>({visitId:visits[l.index].visitId,revision:1,infantId:l.infantId,observationId:l.observationId})),visits);
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),sign=R.createSigner({privateKey,kid:'synthetic-only',testOnly:true}),verify=R.createVerifier({publicKeys:new Map([['synthetic-only',publicKey]]),testOnly:true});
 const receipt=sign(envelope),packet={envelope,binding,receipt};
 const original=R.canonical(binding);
 const options={testOnly:true,verify,currentVisits:visits,authorize:v=>v==='SELECTED-VISIT',verifyBinding:b=>R.canonical(b)===original};
 return {packet,options};
}
module.exports={fixture};
