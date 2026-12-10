'use strict';
const {normalize,MEASURES,keys,decimal,token,fail}=require('./contract.cjs');
function version(v){if(v===null)return null;if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v))fail('version');return v;}
// This validates the INTERNAL result shape, not the still-unknown upstream response format.
// A trusted adapter supplies provenance separately; the raw provider body cannot select its own trust level.
function validate(input,response,{source,referenceVersion,apiVersion,appVersion}={}){
  const request=normalize(input);
  if(!['simulated','official'].includes(source))fail('source');
  const provenance={family:'FENTON2025',source,referenceVersion:version(referenceVersion),apiVersion:version(apiVersion),appVersion:version(appVersion)};
  if(provenance.appVersion===null)fail('version');
  keys(response,['version','requestId','rows']);
  if(response.version!==1||response.requestId!==request.requestId||!Array.isArray(response.rows))fail('responseMismatch');
  const expected=new Map();for(const i of request.infants)for(const o of i.observations)expected.set(o.observationId,{infantId:i.infantId,measures:o.measures});
  if(response.rows.length!==expected.size)fail('responseCount');
  const rows=response.rows.map(row=>{
    keys(row,['observationId','infantId','metrics']);
    const id=token(row.observationId),e=expected.get(id);
    if(!e||row.infantId!==e.infantId)fail('responseCorrelation');expected.delete(id);
    keys(row.metrics,Object.keys(e.measures));
    const metrics={};
    for(const k of Object.keys(e.measures)){
      const m=row.metrics[k];keys(m,['z','percentile'],['delta']);
      metrics[k]={z:decimal(m.z),percentile:decimal(m.percentile,{percent:true}),...(Object.hasOwn(m,'delta')?{delta:decimal(m.delta)}:{})};
    }
    return {observationId:id,infantId:e.infantId,metrics};
  });
  if(expected.size)fail('responseCount');
  return {version:1,mode:request.mode,requestId:request.requestId,provenance,rows};
}
function historyCandidate(input,response,trust){
  const result=validate(input,response,trust);
  if(result.provenance.source!=='official')fail('simulationNotArchivable');
  // Deliberately no storage or backup write. A caller must obtain a separately approved
  // persistence boundary; this object alone is not proof of provider authenticity.
  return {version:1,kind:'fenton-external-candidate',input:normalize(input),result};
}
module.exports={validate,historyCandidate};
