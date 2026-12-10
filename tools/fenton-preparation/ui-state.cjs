'use strict';
const {fail,token}=require('./contract.cjs');
// Pure view model. No network, DOM, storage or public UI binding.
// Simulation is an explicit test-only instance; public initial state is hard disabled.
function createState({testOnly=false}={}){
  const used=new Set();
  let s={phase:testOnly===true?'idle':'disabled',testOnly:testOnly===true,requestId:null,result:null};
  function snapshot(){return JSON.parse(JSON.stringify(s));}
  function begin(id,{explicit=false}={}){
    if(!s.testOnly||s.phase==='disabled')fail('fentonDisabled');
    if(explicit!==true)fail('explicitConfirmationRequired');
    if(!['idle','complete','failed','cancelled'].includes(s.phase))fail('requestInProgress');
    token(id);if(used.has(id)||used.size>=10000)fail('requestIdReuseOrLimit');used.add(id);
    s={...s,phase:'sending',requestId:id,result:null};return snapshot();
  }
  function settle(id,phase,result=null){
    if(s.phase!=='sending'||s.requestId!==id)return false; // Late response ignored.
    if(!['complete','failed','uncertain','cancelled'].includes(phase))fail('stateTransition');
    if(phase==='complete'&&(!result||result.requestId!==id||result.provenance?.source!=='simulated'))fail('simulationOnly');
    if(phase!=='complete'&&result!==null)fail('unexpectedResult');
    s={...s,phase,result:result===null?null:JSON.parse(JSON.stringify(result))};return true;
  }
  return Object.freeze({snapshot,begin,settle});
}
module.exports={createState};
