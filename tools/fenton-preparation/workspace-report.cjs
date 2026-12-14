'use strict';
const {model}=require('./result-view.cjs'),{fail}=require('./contract.cjs');
// An independent report model for the future existing PDFManager/CSVManager dispatch.
// Never cast Fenton to a local clinical result or infer a screening category.
// Clinical report/export remains disabled for test/simulation input.
function report(input,result,{layout='detailed',testOnly=false}={}){
  if(!['detailed','compact'].includes(layout))fail('reportLayout');
  const m=model(input,result);
  if(m.provenance.source!=='official'&&testOnly!==true)fail('simulationNotExportable');
  const columns=['infant','observation','ageDays','measure','value','z','percentile','delta'];
  return {kind:'fenton-report-candidate',layout,provenance:m.provenance,mode:m.mode,clinicalScreening:'notApplicable',columns,rows:m.rows.map(r=>columns.map(k=>r[k])),officialChartPolicy:'provider-document-only'};
}
module.exports={report};
