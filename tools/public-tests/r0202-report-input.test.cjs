'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.crypto??=require('node:crypto').webcrypto;
const {ClinicalEngine}=require('../../src/js/services/clinical-engine');
const {IntergrowthResult}=require('../../src/js/services/intergrowth-result');
const {CSVManager}=require('../../src/js/services/csv-manager');
const Fenton=require('../../src/js/services/fenton-client');
const {WorkspaceApp}=require('../../src/js/workspace-app');
const {NoticeQueue}=require('../../src/js/workspace-bootstrap');
const fixture={growthProfile:'fenton-birthsize',gender:'F',postmenstrualDays:268,measurementDate:'2026-11-25',weight:'3 100',height:'49',headCircumference:'34'};
test('localized decimals preserve units and reject ambiguous/invalid grouping',()=>{
    for(const input of ['3 100','3\u00a0100','3\u202f100','٣٬١٠٠','۳ ۱۰۰'])assert.equal(ClinicalEngine.decimal(input,'bad'),3100);
    for(const input of ['30,5','٣٠٫٥','30.5'])assert.equal(ClinicalEngine.decimal(input,'bad'),30.5);
    for(const input of ['3 10','3 100 00','3.100,5','1e3','Infinity',''])assert.throws(()=>ClinicalEngine.decimal(input,'bad'),/bad/);
    assert.equal(ClinicalEngine.measurements({weight:'3,1',weightUnit:'kg',height:'0,49',heightUnit:'m',headCircumference:'30,5'}).weight,3100);
});
test('Fenton grouped grams and explicit weeks+days',()=>{
    const child=Fenton.normalizeChild(fixture);assert.equal(child.weight,3100);
    assert.equal(child.headCircumference,34);
    const weeks={...fixture,postmenstrualDays:'',gestationalAgeWeeks:'38',gestationalAgeDays:'2'};
    assert.equal(Fenton.normalizeChild(weeks).postmenstrualDays,268);
    assert.throws(()=>Fenton.normalizeChild({...weeks,gestationalAgeDays:''}),/fentonDaysRequired/);
    assert.throws(()=>Fenton.normalizeChild({...fixture,weight:'3 10'}),/fentonWeightInvalid/);
});
test('CSV grouped grams and comma decimal use same validation',()=>{
    const text='growthProfile;gender;postmenstrualDays;weight;height;headCircumference\nfenton-birthsize;F;268;3 100;49;34,0';
    const o=CSVManager.options(text),rows=[...CSVManager.rows(text)];let c=CSVManager.child(rows[1],o,2);
    assert.equal(c.weight,3100);assert.equal(c.headCircumference,34);
    assert.throws(()=>CSVManager.child(['fenton-birthsize','F','268','3 10','49','34'],o,2),/csvInvalid/);
});
test('INTERGROWTH uses chronological age plus explicit birth gestation; suspended scores stay null',()=>{
    const data={growthProfile:'intergrowth',gender:'F',ageMode:'days',ageDays:30,gestationalAgeWeeks:34,gestationalAgeDays:0,measurementDate:'2026-11-25',weight:'2 050',height:'43',headCircumference:'30,5',position:'',oedema:''};
    assert.throws(()=>IntergrowthResult.normalize({...data,gestationalAgeDays:''}),/intergrowthBirthAgeInvalid/);
    const a=IntergrowthResult.calculate(data,'4.7.0');
    assert.equal(a.child.postmenstrualDays,268);assert.equal(a.result.status,'incomplete');assert.equal(a.result.weightForAge.zscore,null);assert.equal(a.result.heightForAge.zscore,null);
    assert.ok(Number.isFinite(a.result.additionalGrowth.indicators.headCircumferenceForAge.zscore));
    const b=IntergrowthResult.calculate({...data,position:'L',oedema:'n'},'4.7.0');
    assert.equal(b.result.status,'complete');assert.ok(Number.isFinite(b.result.weightForAge.zscore));assert.ok(Number.isFinite(b.result.heightForAge.zscore));
});
test('chart requests require confirmation; deduplication, exact visit and language isolation',async()=>{
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr'}});
    const entry={child:Fenton.normalizeChild(fixture),result:{id:'r1',referenceFamily:'FENTON2025',fentonMode:'birthsize',referenceVersion:'Fenton 2025',status:'complete'}};
    const orig=Fenton.fetchOfficialChart;let calls=0;
    Fenton.fetchOfficialChart=async(visits,opts)=>{calls++;assert.deepEqual(visits,[entry.child]);assert.equal(opts.format,'jpg');assert.equal(opts.explicit,true);return {dataBase64:'/9j/AA=='};};
    try{
        assert.equal(await app.requestFentonChart(entry,[],{}),null);assert.equal(calls,0);
        const [a,b]=await Promise.all([app.requestFentonChart(entry,[entry.child],{confirmed:true}),app.requestFentonChart(entry,[entry.child],{confirmed:true})]);
        assert.equal(a,b);assert.equal(calls,1);
        assert.equal(await app.requestFentonChart(entry,[entry.child],{confirmed:true}),a);assert.equal(calls,1);
        assert.equal(app.cachedFentonChart({...entry,child:{...entry.child,weight:3200}}),null);
        assert.equal(app.cachedFentonChart({...entry,result:{...entry.result,id:'r2'}}),null);
        assert.equal(app.cachedFentonChart(entry,'en'),null);
        app.prefs.language='en';await app.requestFentonChart(entry,[entry.child],{confirmed:true});assert.equal(calls,2);
    }finally{Fenton.fetchOfficialChart=orig;}
});
test('failed official chart is not cached or retried automatically',async()=>{
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr'}});
    const entry={child:Fenton.normalizeChild(fixture),result:{id:'r2',referenceFamily:'FENTON2025',fentonMode:'birthsize',status:'complete'}};
    const orig=Fenton.fetchOfficialChart;let calls=0;Fenton.fetchOfficialChart=async()=>{calls++;throw Error('rateLimited');};
    try{await assert.rejects(app.requestFentonChart(entry,[entry.child],{confirmed:true}),/rateLimited/);assert.equal(calls,1);assert.equal(app.cachedFentonChart(entry),null);}
    finally{Fenton.fetchOfficialChart=orig;}
});
test('notification queue expires and dismisses on demand',()=>{
    let now=0;const q=new NoticeQueue(()=>now);const id=q.push('error',{kind:'error'});
    assert.equal(q.live().length,1);q.dismiss(id);assert.equal(q.live().length,0);
    q.push('ok',{kind:'success'});now=10000;assert.equal(q.live().length,0);
});
test('Fenton validation messages exist in every interface language',()=>{
    const translations=require('../../src/data/interface-translations.json');
    for(const locale of ['fr','en','ar']){
        for(const key of ['fentonWeightInvalid','fentonSexInvalid','fentonGaMissing','fentonBirthDomain','fentonGrowthDomain','chartViewerZoom','chartViewerHelp']){
            assert.ok(translations[locale][key]?.trim(),locale+' '+key);
        }
        assert.equal(translations[locale].chartZoom,undefined,locale+' chartZoom removed');
        assert.equal(translations[locale].chartFit,undefined,locale+' chartFit removed');
    }
});
test('Fenton chart viewer markup uses bounded custom element without duplicate zoom controls or heading',()=>{
    const translations=require('../../src/data/interface-translations.json');
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{
        prefs:{language:'fr',timeZone:'UTC',dateFormat:'auto'},
        state:{single:null,batch:[],stale:false},
        translations,
        fentonCharts:new Map()
    });
    const entry={child:Fenton.normalizeChild(fixture),result:{id:'r-view',referenceFamily:'FENTON2025',fentonMode:'birthsize',referenceVersion:'Fenton 2025',apiVersion:'0.1.2025',engineVersion:'4.7.0',calculatedAt:'2027-01-01T12:00:00Z',status:'complete',gaDays:268,applicableIndicators:[],indicators:{wfa:{status:'ok',value:'3100',z:'0.00',percentile:'50.0'},lhfa:{status:'ok',value:'49',z:'0.00',percentile:'50.0'},hcfa:{status:'ok',value:'34',z:'0.00',percentile:'50.0'}}}};
    const key=WorkspaceApp.fentonChartIdentity(entry,'fr');
    app.fentonCharts.set(key,{pending:null,image:'/9j/AA=='});
    const html=app.fentonPreviewHTML(entry);
    assert.match(html,/^<fenton-image-viewer\b/);
    assert.match(html,/type="range" min="100" max="500" step="1" value="100"/);
    assert.match(html,/<output aria-hidden="true">100%<\/output>/);
    assert.doesNotMatch(html,/fenton-chart-zoom/);
    const prevCE=globalThis.ClinicalEngine;globalThis.ClinicalEngine=ClinicalEngine;
    try{
        const resHtml=app.resultsHTML(entry,false,false);
        assert.match(resHtml,/id="single-view-charts"[^>]*><section class="dashboard-charts"[^>]*><div data-single-charts><\/div><\/section><\/section>/);
    }finally{if(prevCE===undefined)delete globalThis.ClinicalEngine;else globalThis.ClinicalEngine=prevCE;}
});
