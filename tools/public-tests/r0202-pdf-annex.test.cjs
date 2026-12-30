'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.crypto??=require('node:crypto').webcrypto;
const {PDFManager}=require('../../src/js/services/pdf-manager');
const {GrowthEngine}=require('../../src/js/services/growth-engine');
const {ClinicalEngine}=require('../../src/js/services/clinical-engine');
const Fenton=require('../../src/js/services/fenton-client');
const {jsPDF}=require('../../src/vendor/pdf/jspdf-4.2.1-til1.umd.min.js');
const {autoTable}=require('../../src/vendor/pdf/autotable-5.0.8.min.js');
const translations=require('../../src/data/interface-translations.json');
const fonts=PDFManager.fontPaths.map(name=>fs.readFileSync(path.join(__dirname,'../../src',name)).toString('base64'));
const engine=new GrowthEngine(...['who-official','who-2007','who-additional','cdc-growth'].map(name=>require('../../src/data/'+name+'.json')));
const engines=[engine.young,engine.older,engine.additional,engine.cdc];
globalThis.ClinicalEngine=ClinicalEngine;
// Synthetic JPEG, not a clinical reference or API response.
const jpg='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';
const child=Fenton.normalizeChild({name:'SYNTHETIC FENTON',caseId:'FEN-A',growthProfile:'fenton-birthsize',gender:'F',postmenstrualDays:268,measurementDate:'2026-11-25',weight:3100,height:49,headCircumference:34});
const metric={status:'ok',value:'34',z:'0.135',percentile:'55',deltaZ:'0.000',marker:null};
const fenton={child,result:Fenton.toEntryResult(child,{referenceVersion:'Fenton 2025',fentonMode:'birthsize',status:'complete',gaDays:268,indicators:{wfa:{...metric,value:'3100'},hcfa:metric,lhfa:{...metric,value:'49'}}})};
const who=engine.calculate({name:'SYNTHETIC WHO',caseId:'WHO-A',ageMode:'days',ageDays:365,measurementDate:'2026-11-25',gender:'M',position:'L',oedema:'n',weight:8000,height:70,muac:120,headCircumference:44});
const ig=engine.calculate({name:'SYNTHETIC IG',caseId:'IG-A',growthProfile:'intergrowth',gender:'F',ageMode:'pma',postmenstrualDays:268,measurementDate:'2026-11-25',weight:2050,height:43,headCircumference:30.5,position:'L',oedema:'n'});
const render=(entries,options)=>PDFManager.build(entries,{language:'fr',translations,...options},{jsPDF,autoTable,fonts,now:new Date('2026-11-25T10:00:00Z')});
const binary=x=>Buffer.from(x.bytes).toString('latin1');
test('Fenton summary + JPEG and charts-only produce real A4 PDF; image is included once',()=>{
 for(const language of ['fr','en','ar']){
  const report=render([fenton],{language,sections:['pdfSingleReport','pdfGrowthReport'],fentonChartJpg:jpg,print:true});
  assert.ok(report.pages>=2);assert.match(binary(report),/\/Subtype \/Image/);assert.match(binary(report),/\/Print/);
  const only=render([fenton],{language,sections:['pdfGrowthReport'],fentonChartJpg:jpg});
  assert.equal(only.pages,1);assert.match(binary(only),/\/Subtype \/Image/);
 }
});
test('mixed batch chart annexes use per-record identity and render valid PDF independently',()=>{
 const entries=[who,fenton,ig],before=JSON.stringify(entries);
 const annexes=entries.map((entry,index)=>({index,lotIndex:index+1,image:index===1?jpg:null,panels:index===1?[]:PDFManager.reportCharts([entry],index===2?[{data:{referenceVersion:ig.result.referenceVersion}}]:engines).sections.pdfGrowthReport}));
 assert.ok(annexes[0].panels.length);assert.ok(annexes[2].panels.length);
 for(const language of ['fr','en','ar']){
  const report=render(entries,{mode:'batch',language,layout:'detailed',chartAnnexes:annexes});
  assert.ok(report.pages>=4);assert.match(binary(report),/\/Subtype \/Image/);
  const only=render(entries,{mode:'batch',language,layout:'detailed',chartOnly:true,chartAnnexes:annexes});
  assert.ok(only.pages>=3);assert.ok(only.pages<report.pages);assert.match(binary(only),/\/Subtype \/Image/);
 }
 assert.equal(JSON.stringify(entries),before);
});
