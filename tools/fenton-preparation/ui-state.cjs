'use strict';
const {fail,token}=require('./contract.cjs');
// Pure view model. No network, DOM, storage or public UI binding.
// Simulation is an explicit test-only instance; public initial state is hard disabled.
function createState({testOnly=false}={}){
  let s={phase:testOnly?'idle':'disabled',testOnly:testOnly===true,requestId:null,result:null};
  function snapshot(){return {...s};}
  function begin(id,{explicit=false}={}){
    if(!s.testOnly||s.phase==='disabled')fail('fentonDisabled');
    if(explicit!==true)fail('explicitConfirmationRequired');
    if(!['idle','complete','failed','cancelled'].includes(s.phase))fail('requestInProgress');
    s={...s,phase:'sending',requestId:token(id),result:null};return snapshot();
  }
  function settle(id,phase,result=null){
    if(s.phase!=='sending'||s.requestId!==id)return false; // Late response ignored.
    if(!['complete','failed','uncertain','cancelled'].includes(phase))fail('stateTransition');
    if(phase==='complete'&&(!result||result.requestId!==id||result.provenance?.source!=='simulated'))fail('simulationOnly');
    if(phase!=='complete'&&result!==null)fail('unexpectedResult');
    s={...s,phase,result};return true;
  }
  return Object.freeze({snapshot,begin,settle});
}
module.exports={createState};
