'use strict';
// Synthetic row corrections only. Existing numerical oracles remain separate.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {ClinicalEngine}=require('../../src/js/services/clinical-engine.js');global.ClinicalEngine=ClinicalEngine;
const {HistoryManager}=require('../../src/js/services/history-manager.js');global.HistoryManager=HistoryManager;
const {CSVManager}=require('../../src/js/services/csv-manager.js');global.CSVManager=CSVManager;
const {GrowthEngine}=require('../../src/js/services/growth-engine.js');
const {TransferManager}=require('../../src/js/services/transfer-manager.js');
const {WorkspaceApp}=require('../../src/js/workspace-app.js');
const {LotQuality}=require('../../src/js/services/lot-quality.js');
const json=p=>JSON.parse(fs.readFileSync(path.join(__dirname,'../..',p),'utf8'));
const engine=new GrowthEngine(...['who-official','who-2007','who-additional','cdc-growth'].map(n=>json('src/data/'+n+'.json'))),translations=json('src/data/interface-translations.json');
const input=extra=>({name:'FICTIF-CORRECTION',caseId:'FICTIF-CORRECTION',gender:'M',ageMode:'days',ageDays:365,measurementDate:'2026-10-28',weight:8500,height:75,position:'L',oedema:'n',...extra});
const workspace=entries=>({version:1,mode:'batch',draft:{caseId:'FICTIF-SINGLE-DRAFT'},batchDraft:{caseId:'FICTIF-ADD-DRAFT',weight:'9000'},single:null,batch:entries,paste:'FICTIF CSV waiting',stale:false});
global.localStorage=Object.create(null);
Object.defineProperties(global.localStorage,{getItem:{value:k=>global.localStorage[k]??null},setItem:{value:(k,v)=>{global.localStorage[k]=String(v);}}});
class MemoryHistory {
    constructor(){this.records=HistoryManager.emptyArchive();this.writes=0;}
    async addArchive(records){this.writes++;await this.beforeWrite?.(this.writes);for(const key of TransferManager.stores)this.records[key].push(...structuredClone(records[key]));}
    async readArchive(){return structuredClone(this.records);}
    async visitArchive(visit){for(const key of TransferManager.stores)for(const row of this.records[key])visit(key,structuredClone(row));}
}
function ui(state,draft,store=new MemoryHistory()){
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,engine,history:new HistoryManager(store),prefs:{language:'fr'},translations,saving:Promise.resolve(),page:'batch'});
    app.batchCorrection={workspace:state,index:0,entry:state.batch[0],draft};
    const buttons=[{disabled:false}],form={inert:false},progress={textContent:''},dialog={querySelectorAll:()=>buttons,setAttribute(){},removeAttribute(){},close(){app.closed=true;}};
    const before=global.document;global.document={getElementById:id=>({'workspace-dialog':dialog,'correction-form':form,'correction-progress':progress}[id])};
    app.readBatchCorrection=()=>{};app.updateSaveStatus=()=>{};app.checkpoint=()=>{};
    app.formError=(prefix,error)=>{app.error={prefix,key:WorkspaceApp.errorKey(error),raw:error};};app.render=id=>{app.focus=id;};app.toast=(key,error)=>{app.notice={key:WorkspaceApp.errorKey(key),error};};
    return {app,store,form,buttons,restore:()=>{global.document=before;}};
}

test('a queued close event cannot clear a reopened correction or import dialog; a real close releases its state',()=>{
    const context={draft:{weight:'9000'}},prepared={format:'stream'},password={value:'FICTIF-PASSWORD'},dialog={open:true},before=global.document,released=[];
    global.document={getElementById:()=>dialog,querySelectorAll:()=>[password]};
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{batchCorrection:context,preparedImport:prepared,encryptedPending:{name:'FICTIF'},transfers:()=>({release:x=>released.push(x)})});
    try{
        app.workspaceDialogClosed();assert.equal(app.batchCorrection,context);assert.equal(app.preparedImport,prepared);assert.equal(password.value,'FICTIF-PASSWORD');assert.equal(released.length,0);
        dialog.open=false;app.workspaceDialogClosed();assert.equal(app.batchCorrection,null);assert.equal(app.preparedImport,null);assert.equal(app.encryptedPending,null);assert.equal(password.value,'');assert.deepEqual(released,[prepared]);
    }finally{global.document=before;}
});

test('dialog Tab and Shift-Tab cycle through visible enabled controls without sending focus into hidden or inert form fields',()=>{
    const first={tabIndex:0,getClientRects:()=>[{}],closest:()=>null,focus(){focused=first;}},last={...first,focus(){focused=last;}};
    const hidden={...first,getClientRects:()=>[]},disabled={...first,disabled:true},inert={...first,closest:()=>({})},negative={...first,tabIndex:-1};
    const dialog={open:true,querySelectorAll:()=>[first,hidden,disabled,inert,negative,last]},before=global.document;let focused,prevented;
    const app=Object.create(WorkspaceApp.prototype);global.document={getElementById:()=>dialog,activeElement:last};
    const event=extra=>({key:'Tab',preventDefault(){prevented=true;},...extra});
    try{
        app.workspaceDialogKey(event());assert.equal(focused,first);assert.equal(prevented,true);
        global.document.activeElement=first;focused=null;prevented=false;app.workspaceDialogKey(event({shiftKey:true}));assert.equal(focused,last);assert.equal(prevented,true);
        focused=null;prevented=false;app.workspaceDialogKey(event());assert.equal(focused,null);assert.equal(prevented,false);
        dialog.open=false;app.workspaceDialogKey(event({shiftKey:true}));assert.equal(focused,null);assert.equal(prevented,false);
    }finally{global.document=before;}
});

test('correction changes one row only, preserves the visit and add draft, and creates a fresh result/version',()=>{
    const first=engine.calculate(input()),other=engine.calculate(input({caseId:'FICTIF-OTHER'}));first.result.imported=true;
    const state=workspace([first,other]),before=JSON.stringify(state),next=WorkspaceApp.correctedBatch(state,0,{...first.child,weight:9000,visitId:'untrusted-replacement'},engine);
    assert.equal(JSON.stringify(state),before);assert.deepEqual(next.batch[1],other);
    for(const key of ['draft','batchDraft','single','paste','mode','stale'])assert.deepEqual(next[key],state[key]);
    assert.equal(next.batch.length,2);assert.equal(next.batch[0].child.weight,9000);
    assert.equal(next.batch[0].child.visitId,first.child.visitId);assert.notEqual(next.batch[0].child.id,first.child.id);assert.notEqual(next.batch[0].result.id,first.result.id);
    assert.equal(next.batch[0].result.imported,undefined);assert.notEqual(next.batch[0].result.weightForAge.zscoreRaw,first.result.weightForAge.zscoreRaw);
    HistoryManager.checkWorkspace(next);assert.equal(next.version,1);
});

test('invalid row indices and invalid measures never mutate a lot or generate a partially corrected result',()=>{
    const state=workspace([engine.calculate(input())]),before=JSON.stringify(state);
    for(const index of [-1,1,0.5,NaN,'0'])assert.throws(()=>WorkspaceApp.correctedBatch(state,index,{},engine),/batchCorrectionChanged/);
    assert.throws(()=>WorkspaceApp.correctedBatch(state,0,{weight:'invalid'},engine),/weightInvalid/);
    assert.equal(JSON.stringify(state),before);
});

test('correction keeps an explicit WHO, CDC or postnatal profile and recomputes its context without assigning unknown ages',()=>{
    const inputs=[input(),input({growthProfile:'us',ageMode:'months',ageYears:3,ageMonths:0,weight:14000,height:95,position:'H'}),
        input({growthProfile:'intergrowth',ageMode:'pma',postmenstrualDays:224,ageDays:'',weight:1600,height:42,headCircumference:29}),
        input({growthProfile:'intergrowth',ageMode:'days',ageDays:14,gestationalAgeWeeks:30,gestationalAgeDays:0,weight:1600,height:42,headCircumference:29})];
    for(const raw of inputs){
        const original=engine.calculate(raw),next=WorkspaceApp.correctedBatch(workspace([original]),0,{...original.child,growthProfile:raw.growthProfile||'who',height:raw.height+1},engine),e=next.batch[0];
        assert.equal(e.result.referenceFamily,original.result.referenceFamily);assert.equal(e.child.visitId,original.child.visitId);HistoryManager.checkWorkspace(next);
        if(raw.ageMode==='pma'){assert.equal(e.child.ageDays,null);assert.equal(e.result.intergrowthContext.age.birthGestationDays,null);}
        if(raw.growthProfile==='intergrowth'){assert.equal(e.result.weightForHeight.zscore,null);assert.equal(e.result.bmi,null);}
    }
});

test('lot review accepts valid completed-month input strings without hiding missing or invalid age parts',()=>{
    const original=engine.calculate(input({growthProfile:'us',ageMode:'months',ageYears:2,ageMonths:0,position:'H',weight:12300,height:87}));
    const corrected=WorkspaceApp.correctedBatch(workspace([original]),0,{ageYears:'2',ageMonths:'0',weight:'12400'},engine).batch[0];
    assert.equal(LotQuality.build([corrected]).counts.qualityAgeUnusable,0);
    for(const ageYears of ['', ' ', null, undefined, false, {}, '-1', '2.5', 'invalid', Infinity]){
        const e=structuredClone(corrected);e.child.ageYears=ageYears;assert.equal(LotQuality.build([e]).counts.qualityAgeUnusable,1);
    }
    for(const ageMonths of ['', ' ', null, false, '12', '-1', '0.5']){
        const e=structuredClone(corrected);e.child.ageMonths=ageMonths;assert.equal(LotQuality.build([e]).counts.qualityAgeUnusable,1);
    }
});

test('validation, pre-save and corrected-save failures keep the live row, other rows and correction draft available',async()=>{
    for(const failure of ['validation','before','after']){
        const state=workspace([engine.calculate(input()),engine.calculate(input({caseId:'FICTIF-OTHER'}))]),before=JSON.stringify(state);
        const h=ui(state,{...state.batch[0].child,weight:failure==='validation'?'invalid':9000});
        h.store.beforeWrite=n=>{if(n===(failure==='before'?1:failure==='after'?2:0))throw Error('storageFull');};
        const warn=console.warn,warnings=[];console.warn=(...args)=>warnings.push(args);
        try{
            await h.app.saveBatchCorrection();assert.equal(JSON.stringify(h.app.state),before);assert.equal(h.app.closed,undefined);assert.ok(h.app.batchCorrection);
            assert.equal(h.app.batchCorrection.draft.weight,failure==='validation'?'invalid':9000);
            assert.equal(h.app.error.prefix,'correction');assert.equal(h.app.error.key,failure==='validation'?'weightInvalid':'storageFull');
            assert.equal(h.form.inert,false);assert.equal(h.buttons[0].disabled,false);
            assert.equal(h.store.records.sessions.length,failure==='after'?1:0);
            if(failure==='after')assert.equal(h.store.records.sessions[0].metadata.workspace.batch[0].child.weight,8500);
            assert.equal(warnings.length,failure==='before'?1:0);if(warnings.length)assert.equal(warnings[0][1].message,'storageFull');
        }finally{console.warn=warn;h.restore();}
    }
});

test('a workspace replacement during the pre-save prevents the correction from touching the new work',async()=>{
    const state=workspace([engine.calculate(input())]),other=workspace([engine.calculate(input({caseId:'FICTIF-NEW-WORK',weight:10000}))]),before=JSON.stringify(other);
    const h=ui(state,{weight:9000});h.store.beforeWrite=n=>{if(n===1)h.app.state=other;};
    try{
        await h.app.saveBatchCorrection();assert.equal(JSON.stringify(h.app.state),before);assert.equal(h.store.records.sessions.length,1);
        assert.equal(h.app.notice.key,'batchCorrectionChanged');assert.equal(h.app.closed,undefined);
    }finally{h.restore();}
});

test('a correction becomes visible only after both durable saves, and repeated clicks cannot duplicate it',async()=>{
    const state=workspace([engine.calculate(input())]),before=JSON.stringify(state),h=ui(state,{...state.batch[0].child,weight:9000});
    let unlock,started;const writing=new Promise(resolve=>{started=resolve;});h.store.beforeWrite=n=>n===2?new Promise(resolve=>{unlock=resolve;started();}):undefined;
    try{
        const pending=h.app.saveBatchCorrection();await writing;
        assert.equal(JSON.stringify(h.app.state),before);assert.equal(h.app.batchCorrection.busy,true);assert.equal(h.form.inert,true);assert.equal(h.buttons[0].disabled,true);
        await h.app.saveBatchCorrection();assert.equal(h.store.writes,2);
        unlock();await pending;
        assert.equal(h.app.state.batch[0].child.weight,9000);assert.equal(h.store.records.sessions.length,2);
        assert.deepEqual(h.store.records.sessions.map(s=>s.metadata.reason),['beforeBatchCorrection','correctedBatch']);
        assert.equal(h.app.batchCorrection,null);assert.equal(h.app.closed,true);assert.equal(h.app.focus,'batch-correct-0');assert.equal(h.app.notice.key,'batchOtherFieldsSaved');assert.equal(h.app.state.batch[0].result,null);
    }finally{h.restore();}
});

test('historical originals survive correction, follow-up selects the corrected visit once, and current backup round-trips both versions',async()=>{
    const original=engine.calculate(input()),state=workspace([original]),next=WorkspaceApp.correctedBatch(state,0,{weight:9000},engine);
    original.result.calculatedAt='2026-10-28T10:00:00.000Z';next.batch[0].result.calculatedAt='2026-10-28T11:00:00.000Z';
    const store=new MemoryHistory(),history=new HistoryManager(store);await history.save(state,'beforeBatchCorrection',true);await history.save(next,'correctedBatch',true);
    const visits=await history.caseVisits(original.child.caseId,original.child.gender);
    assert.equal(visits.entries.length,1);assert.equal(visits.entries[0].child.weight,9000);assert.equal(store.records.sessions[0].metadata.workspace.batch[0].child.weight,8500);
    const file=await new TransferManager(store).export({language:'fr'}),sessions=[];
    const decoded=await TransferManager.inspect(file,(_,line)=>{const e=HistoryManager.parse(line);if(e.kind==='record'&&e.store==='sessions')sessions.push(e.record);});
    assert.equal(decoded.validator.counts.sessions,2);assert.deepEqual(sessions.map(s=>s.metadata.workspace.batch[0].child.weight),[8500,9000]);
    for(const s of sessions)HistoryManager.checkWorkspace(s.metadata.workspace);
});

test('correction actions use absolute row indices, translated labels and escaped identities, and never enter read-only tables or exports',()=>{
    const e=engine.calculate(input({name:'<FICTIF>'}));
    for(const language of ['fr','en','ar']){
        const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations});
        const html=app.tableHTML([e],{compact:true,editable:true,offset:8});
        assert.ok(html.includes('id="batch-correct-8"'));assert.ok(html.includes('data-index="8"'));assert.ok(html.includes(translations[language].batchCorrectionEdit));
        assert.ok(!html.includes('<FICTIF>'));assert.ok(html.includes('&lt;FICTIF&gt;'));
        assert.ok(!app.tableHTML([e]).includes('data-action="batch-correct"'));
        for(const key of ['batchCorrectionTitle','batchCorrectionHelp','batchCorrectionApply','batchCorrectionSaved','batchCorrectionChanged','beforeBatchCorrection','correctedBatch'])assert.ok(translations[language][key]);
    }
    assert.ok(!CSVManager.results([e]).includes('batch-correct'));
    const second=engine.calculate(input());assert.equal(LotQuality.build([e,second]).counts.qualityDuplicateMeasures,2);
    const corrected=WorkspaceApp.correctedBatch(workspace([e,second]),0,{weight:9000},engine);assert.equal(LotQuality.build(corrected.batch).counts.qualityDuplicateMeasures,0);
});

test('display unit conversions are exact and never mutate stored measurements; inline corrections preserve pending state',()=>{
    const original=engine.calculate(input()),pending={child:original.child,result:null},state=workspace([pending,original]),before=JSON.stringify(state);
    assert.equal(WorkspaceApp.batchDisplayMeasure(13500,'weight','kg'),13.5);
    assert.equal(WorkspaceApp.batchDisplayMeasure(92,'height','m'),0.92);
    assert.equal(WorkspaceApp.batchDisplayMeasure(null,'height','m'),null);
    const next=WorkspaceApp.inlineCorrectedBatch(state,0,'weight','9,5','kg',engine);
    assert.equal(next.batch[0].child.weight,9500);assert.equal(next.batch[0].result,null);
    assert.deepEqual(next.batch[1],original);assert.equal(next.batch[0].child.visitId,original.child.visitId);
    const calculated=WorkspaceApp.inlineCorrectedBatch(state,1,'height','0.76','m',engine);
    assert.equal(calculated.batch[1].child.height,76);assert.ok(calculated.batch[1].result);assert.deepEqual(calculated.batch[0],pending);
    assert.equal(JSON.stringify(state),before);assert.throws(()=>WorkspaceApp.inlineCorrectedBatch(state,0,'weight','bad','kg',engine));
    for(const language of ['fr','en','ar']){
        const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,prefs:{language},translations,batchWeightUnit:'kg',batchHeightUnit:'m'});
        const html=app.batchRecordsHTML([pending],[0]);assert.ok(html.includes('data-field="weight"'));assert.ok(!html.includes(translations[language].birthDate));assert.ok(html.includes(translations[language].position));
        const dated=engine.calculate(input({ageMode:'dates',birthDate:'2025-10-28',ageDays:''}));
        assert.ok(app.batchRecordsHTML([{child:dated.child,result:null}],[0]).includes(translations[language].birthDate));
        const table=app.tableHTML([pending],{compact:true,editable:true,indices:[0]});assert.ok(table.includes('data-batch-unit="weight"'));assert.ok(table.includes('data-field="height"'));
        assert.ok(!app.tableHTML([pending]).includes('data-batch-unit'));
    }
});

test('compact records merge pending scores with measures and KPI filters use original indices, not page indices',()=>{
 const base=engine.calculate(input()),entries=Array.from({length:20},(_,i)=>({child:{...base.child,caseId:'TEST-'+i,name:'TEST-'+i},result:i===11?{...base.result,nutrition:{...base.result.nutrition,category:'nutritionSevere'}}:i===14?{...base.result,nutrition:{...base.result.nutrition,category:'nutritionModerateCriteria'}}:null}));
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace(entries),prefs:{language:'fr'},translations,batchPage:0});
 const before=JSON.stringify(app.state),html=app.batchRecordsHTML([entries[0]],[0]);
 assert.ok(!html.includes('batch-record-results'));assert.ok(!html.includes('batch-record-toolbar'));assert.ok(html.includes('batch-record-id-date'));
 assert.ok(html.includes('data-field="measurementDate"'));assert.ok(html.includes('Longueur /\ntaille (cm)'));
 assert.equal((html.match(/class="batch-record-field batch-record-score"/g)||[]).length,4);
 app.batchFilter='nutritionSevere';assert.deepEqual(app.batchDisplayView().indices,[11]);
 app.batchFilter='nutritionModerateCriteria';assert.deepEqual(app.batchDisplayView().indices,[14]);
 app.batchFilter='quality';assert.equal(app.batchDisplayView().total,LotQuality.build(entries).signalledRows);
 app.batchFilter='all';assert.equal(app.batchDisplayView().total,20);
 assert.equal(JSON.stringify(app.state),before);
});

test('specialized other-fields dialog omits inline values, retains conditional fields and never recalculates',()=>{
 const original=engine.calculate(input({careProtocol:'niger2025',headCircumference:48})),other=engine.calculate(input({caseId:'FICTIF-OTHER'})),state=workspace([original,other]),before=JSON.stringify(state);
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr'},translations,state});
 const draft={...app.emptyDraft('who'),...original.child,growthProfile:'who'};
 const context={entry:original,draft,initialDraft:structuredClone(draft),units:{weight:'kg',height:'m'}};
 const html=app.batchOtherFieldsHTML(context);
 for(const k of ['name','caseId','measurementDate','weight','height','gender','muac','oedema','ageDays'])assert.ok(!html.includes('name="'+k+'"'),k);
 for(const k of ['ageMode','growthProfile','careProtocol','headCircumference','tricepsSkinfold','subscapularSkinfold','oedemaGrade','cannotDrink','appetite','maternalDanger','highRiskContext','displayWeightUnit','displayHeightUnit'])assert.ok(html.includes('name="'+k+'"'),k);
 assert.equal(WorkspaceApp.otherFieldsChanged(context),false);
 const changed=WorkspaceApp.correctionAgeChange(draft,'dates',original.child);assert.equal(changed.birthDate,'');
 assert.ok(app.batchOtherFieldsHTML({...context,draft:changed}).includes('name="birthDate"'));
 const noCalc={constructor:engine.constructor,calculate(){throw Error('must not calculate');}};
 const next=WorkspaceApp.pendingBatchCorrection(state,0,{...draft,feedingDifficulty:'y'},noCalc);
 assert.equal(next.batch[0].result,null);assert.equal(next.batch[0].child.feedingDifficulty,'y');assert.equal(next.batch[0].child.weight,original.child.weight);assert.equal(next.batch[0].child.visitId,original.child.visitId);assert.deepEqual(next.batch[1],other);assert.equal(JSON.stringify(state),before);
 app.batchUnitsByVisit=new Map([[original.child.visitId,{weight:'kg',height:'m'}]]);
 assert.equal(app.batchUnit('weight',original.child),'kg');assert.equal(app.batchUnit('weight',other.child),'g');
 const row=app.batchRecordsHTML([original],[0]);assert.ok(!row.includes('data-action="quality-view"'));assert.ok(row.includes('data-action="batch-correct"'));assert.ok(row.includes('Poids (kg)'));
});
test('unchanged other-fields dialog saves display units only and keeps historical scores',async()=>{
 const original=engine.calculate(input({muac:120})),state=workspace([original]),h=ui(state,{...original.child});
 h.app.batchCorrection.initialDraft=structuredClone(h.app.batchCorrection.draft);h.app.batchCorrection.units={weight:'kg',height:'m'};
 h.app.batchCorrection.draft.muac='١٢٠,٠';
 assert.equal(WorkspaceApp.sameBatchField('weight','8.4','8,400'),true);
 assert.equal(WorkspaceApp.sameBatchField('caseId','120','120.0'),false);
 assert.equal(WorkspaceApp.sameBatchField('muac',120,'120.1'),false);
 assert.equal(WorkspaceApp.sameBatchField('muac','',0),false);
 try{await h.app.saveBatchCorrection();assert.equal(h.store.writes,0);assert.equal(h.app.state,state);assert.equal(h.app.state.batch[0].result,original.result);assert.equal(h.app.batchUnit('height',original.child),'m');assert.equal(h.app.notice.key,'batchDisplaySaved');}finally{h.restore();}
});

test('preterm contextual editor always shows the applicable PMA or birth gestation and preserves an explicitly recorded age',()=>{
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr'},translations});
 for(const mode of ['pma','days']){
  const entry=engine.calculate(input({growthProfile:'intergrowth',ageMode:mode,postmenstrualDays:mode==='pma'?224:'',ageDays:mode==='days'?14:'',gestationalAgeWeeks:mode==='days'?30:'',gestationalAgeDays:mode==='days'?0:'',weight:1600,height:42,headCircumference:29}));
  const html=app.batchOtherFieldsHTML({entry,draft:entry.child,units:{weight:'g',height:'cm'}});
  assert.ok(html.includes('name="'+(mode==='pma'?'postmenstrualDays':'gestationalAgeWeeks')+'"'));
  assert.ok(!html.includes('name="tricepsSkinfold"'));
 }
});

test('compact screening filters cover every stored category and notes stay below identity, without modifying scores',()=>{
 const entry=engine.calculate(input()),categories=['nutritionModerateCriteria','nutritionSevere','nutritionNoCriteria','nutritionIncomplete','nutritionAgeUnsupported','intergrowthNoScreening'];
 const entries=[{child:entry.child,result:null},...categories.map(category=>({child:entry.child,result:{...entry.result,nutrition:{...entry.result.nutrition,category}}}))];
 entries[1].result.imported=true;entries[1].result.warnings=['estimatedAge','oedemaWarning'];
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace(entries),prefs:{language:'fr'},translations,batchPage:0});
 const before=JSON.stringify(app.state),options=app.batchKpiOptions();
 assert.deepEqual(options.map(k=>k.key),['pending',...categories]);assert.ok(options.every(k=>k.count===1));
 const filters=app.batchKpisHTML();assert.ok(!filters.includes('data-value="quality"'));assert.ok(!filters.includes('data-value="all"'));assert.ok(filters.includes('id="batch-select-all"'));
 for(const [i,key] of ['pending',...categories].entries()){app.batchFilter=key;assert.deepEqual(app.batchDisplayView().indices,[i]);}
 const html=app.batchRecordsHTML([entries[1]],[1]);
 const notes=html.indexOf('class="batch-record-notes"'),body=html.indexOf('class="batch-record-body"');
 assert.ok(notes>html.indexOf('class="batch-record-person"')&&notes<body);
 assert.ok(html.slice(notes,body).includes(app.esc(app.t('oedemaWarning'))));
 assert.ok(html.includes('Œdèmes bilatéraux\nau godet'));
 assert.equal(JSON.stringify(app.state),before);
});

test('compact contextual dialog places escaped identity, accessible SVG actions and help in header; retains conditional groups in all languages',()=>{
 const entry=engine.calculate(input({name:'<TEST>',careProtocol:'niger2025'}));
 for(const language of ['fr','en','ar']){
  const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations});
  const context={entry,draft:entry.child,units:{weight:'g',height:'cm'}},html=app.batchCorrectionDialogHTML(context);
  const top=html.slice(0,html.indexOf('<div class="dialog-body"'));
  assert.ok(top.includes('id="dialog-title"'));assert.ok(top.includes('&lt;TEST&gt;'));assert.ok(!top.includes('<TEST>'));
  assert.ok(top.indexOf('other-fields-help')<top.indexOf('id="dialog-title"'));
  assert.ok(top.indexOf('data-action="save-batch-correction"')<top.indexOf('data-action="close-dialog"'));
  assert.equal((html.match(/data-action="save-batch-correction"/g)||[]).length,1);
  assert.equal((html.match(/data-action="close-dialog"/g)||[]).length,1);
  assert.ok(top.includes('aria-label="'+app.esc(app.t('batchSaveChanges'))+'"'));assert.ok(top.includes('<svg'));
  assert.ok(!html.includes('class="toolbar"'));assert.ok(!html.slice(top.length).includes(app.esc(app.t('batchOtherFieldsHelp'))));
  for(const kind of ['references','age','units','supplements','clinical'])assert.ok(html.includes('other-fields-'+kind));
  assert.ok(html.includes('id="correction-progress"'));assert.ok(html.includes('id="correction-error"'));assert.ok(html.includes('name="maternalDanger"'));
 }
});

test('row selection is absolute across pages, removal preserves other entries and previous workspace',()=>{
 const base=engine.calculate(input()),entries=Array.from({length:13},(_,i)=>({child:{...base.child,caseId:'T-'+i},result:null})),state=workspace(entries),before=JSON.stringify(state);
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,prefs:{language:'fr'},translations,batchPage:1});
 app.batchSelectionSet().add(9);
 const view=app.batchDisplayView(),html=app.batchRecordsHTML(view.entries,view.indices);
 assert.ok(html.includes('data-batch-select="9"'));assert.ok(html.includes('data-batch-select="9" aria-label="Sélectionner la ligne 10" checked'));
 assert.ok(html.includes('data-action="batch-delete-row"'));
 const next=WorkspaceApp.batchWithoutRows(state,[0,9,9]);
 assert.equal(next.batch.length,11);assert.deepEqual(next.batch.map(e=>e.child.caseId),entries.filter((_,i)=>i!==0&&i!==9).map(e=>e.child.caseId));assert.equal(JSON.stringify(state),before);
 assert.throws(()=>WorkspaceApp.batchWithoutRows(state,[13]));
 app.state=next;assert.equal(app.batchSelectionSet().size,0);
});
test('history filters classify stored versions with the same predicate for counters and filtering',()=>{
 const sessions=[{summary:{mode:'batch',records:3,calculated:1},metadata:{importedAt:'2026-11-25'}},{summary:{mode:'single',records:1,calculated:1},metadata:{}},{summary:{mode:'batch',records:0,calculated:0},metadata:{}},{summary:{mode:'batch',records:1,calculated:0},metadata:{}}];
 const counts=Object.fromEntries(['all','single','batch','imported','draft','pending','complete','mixed'].map(k=>[k,sessions.filter(s=>WorkspaceApp.historyMatches(s,k)).length]));
 assert.deepEqual(counts,{all:4,single:1,batch:3,imported:1,draft:1,pending:1,complete:1,mixed:1});
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{sessions,prefs:{language:'fr'},translations});
 assert.equal((app.historyKpisHTML().match(/data-action="history-kpi"/g)||[]).length,8);
 const html=app.historyHTML();assert.ok(html.includes('id="history-view-versions" data-workspace-panel="history" data-view="versions" hidden'));assert.ok(html.includes('id="history-view-backup"'));
 const toolbar=html.slice(html.indexOf('<div class="history-filter-bar">'),html.indexOf('<div id="history-list"'));
 assert.ok(toolbar.includes('id="history-search" placeholder="'));assert.ok(toolbar.includes('id="history-filter"'));assert.equal((toolbar.match(/data-action="history-kpi"/g)||[]).length,8);assert.ok(toolbar.endsWith('</div></div>'));
});
test('quality counter filters keep review expanded and select matching technical signals',()=>{
 const entry=engine.calculate(input()),state=workspace([{child:entry.child,result:null},entry]);
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,prefs:{language:'fr'},translations});
 const html=app.qualityHTML({open:true});assert.ok(html.includes('class="lot-analysis quality-review" open'));assert.ok(html.includes('data-action="quality-filter"'));
 const code=LotQuality.build(state.batch).rows[0].codes[0];app.qualityFilter=code;
 const filtered=app.qualityHTML({open:true});assert.ok(filtered.includes('data-value="'+code+'" aria-pressed="true"'));assert.ok(filtered.includes('class="lot-analysis quality-review" open'));
});

test('confirmed removals archive the full previous lot before publishing the new state; cancellation and storage failure preserve current data',async()=>{
 const one=engine.calculate(input()),two=engine.calculate(input({caseId:'FICTIF-SECOND'})),state=workspace([one,two]),before=JSON.stringify(state),previous=global.ZScoreConfirm;
 const h=ui(state,{});h.app.batchCorrection=null;h.app.syncBatchSelection=()=>{};
 try{
  global.ZScoreConfirm={ask:async()=>false};
  await h.app.deleteBatchRows([1]);assert.equal(h.store.writes,0);assert.equal(h.app.state,state);
  global.ZScoreConfirm={ask:async()=>true};
  await h.app.deleteBatchRows([1]);
  assert.equal(h.store.writes,2);assert.equal(h.app.state.batch.length,1);assert.deepEqual(h.app.state.batch[0],one);assert.equal(JSON.stringify(state),before);
  const versions=h.store.records.sessions.map(s=>s.metadata.workspace.batch.length);assert.deepEqual(versions,[2,1]);
 }finally{h.restore();if(previous===undefined)delete global.ZScoreConfirm;else global.ZScoreConfirm=previous;}
 const failed=ui(state,{});failed.app.batchCorrection=null;failed.app.syncBatchSelection=()=>{};
 try{
  global.ZScoreConfirm={ask:async()=>true};failed.store.beforeWrite=()=>{throw Error('disk unavailable');};
  await assert.rejects(()=>failed.app.deleteBatchRows([0]),/disk unavailable/);assert.equal(failed.app.state,state);assert.equal(JSON.stringify(state),before);assert.equal(failed.app.batchDeleting,false);
 }finally{failed.restore();if(previous===undefined)delete global.ZScoreConfirm;else global.ZScoreConfirm=previous;}
});

test('global batch selection includes every row across pagination and filters and clears completely',()=>{
 const base=engine.calculate(input()),entries=Array.from({length:13},(_,i)=>({child:{...base.child,caseId:'S-'+i},result:i%2?base.result:null}));
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace(entries),prefs:{language:'fr'},translations,batchPage:1,batchFilter:'pending'});
 app.syncBatchSelection=()=>{};
 app.toggleBatchSelection({id:'batch-select-all',checked:true});
 assert.deepEqual([...app.batchSelectionSet()],Array.from({length:13},(_,i)=>i));
 assert.ok(app.batchSelectionHTML().includes('id="batch-select-all"'));assert.ok(app.batchSelectionHTML().includes(' checked'));
 app.toggleBatchSelection({id:'batch-select-all',checked:false});assert.equal(app.batchSelectionSet().size,0);
});
test('oedema warning is shown once per batch row, suspended scores keep their explicit status and deletion is separate',()=>{
 const entry=engine.calculate(input({oedema:'y'})),app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace([entry]),prefs:{language:'fr'},translations});
 const before=JSON.stringify(entry),html=app.batchRecordsHTML([entry],[0]),warning=app.esc(app.t('oedemaWarning'));
 assert.equal(html.split(warning).length-1,1);assert.ok(html.includes(app.esc(app.t('pdfOedemaSuspended'))));
 assert.ok(html.indexOf('class="batch-record-delete"')<html.indexOf('class="batch-record-identity"'));
 assert.equal(JSON.stringify(entry),before);
});
test('quality controls are outside the native disclosure summary in every language',()=>{
 const entry=engine.calculate(input()),state=workspace([{child:entry.child,result:null}]);
 for(const language of ['fr','en','ar']){
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,prefs:{language},translations});
 const html=app.qualityHTML({open:true}),summary=html.slice(html.indexOf('<summary>'),html.indexOf('</summary>'));
 assert.ok(!summary.includes('data-action="quality-filter"'));assert.ok(html.indexOf('data-action="quality-filter"')>html.indexOf('</summary>'));
 }
});

test('mobile batch and quality filters expose existing counts and preserve the source workspace',()=>{
 const one=engine.calculate(input()),state=workspace([{child:one.child,result:null},one]),before=JSON.stringify(state);
 for(const language of ['fr','en','ar']){
  const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,prefs:{language},translations,batchFilter:'pending'});
  const html=app.batchKpisHTML();assert.ok(html.includes('id="batch-mobile-filter"'));assert.ok(html.includes('value="pending" selected'));assert.ok(html.includes('id="batch-select-all"'));
  const quality=app.qualityHTML({open:true});assert.ok(quality.includes('id="quality-mobile-filter"'));
  const pager=app.paginationHTML({current:0,pages:2,total:13,from:1,to:8},{action:'batch-page'});
  assert.ok(pager.includes('pager-mobile'));assert.ok(pager.includes('range-mobile'));
  assert.equal(JSON.stringify(state),before);
 }
});


test('mobile profile and protocol rerenders preserve the clinical disclosure without changing the workspace',()=>{
 const oldDoc=global.document,oldMedia=global.matchMedia;
 const state=workspace([]),before=JSON.stringify(state);
 try{
  for(const prefix of ['single','batch'])for(const open of [true,false])for(const mobile of [true,false]){
   let section={open},focus;
   global.document={getElementById:id=>id===prefix+'-form'?{querySelector:selector=>selector==='.clinical-fields'?section:null}:null};
   global.matchMedia=()=>({matches:mobile});
   const app=Object.assign(Object.create(WorkspaceApp.prototype),{state,render:id=>{focus=id;section={open:!open};}});
   app.renderEntryProfile(prefix,prefix+'-careProtocol-picker');
   assert.equal(focus,prefix+'-careProtocol-picker');
   assert.equal(section.open,mobile?open:!open);
   assert.equal(JSON.stringify(state),before);
  }
 }finally{if(oldDoc===undefined)delete global.document;else global.document=oldDoc;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;}
});

test('local batch pagination reads only the visible eight records and preserves original indices across combined filters',()=>{
 const entries=Array.from({length:101},(_,i)=>({child:{id:'synthetic-'+i,name:['Élodie','علي','José'][i%3],caseId:'TEST-'+i,measurementDate:'2026-12-14'},result:i%5===0?null:{nutrition:i%7===0?{}:{category:i%2?'nutritionSevere':'nutritionNoCriteria'}}}));
 let reads=0;const batch=new Proxy(entries,{get(target,key,receiver){if(/^[0-9]+$/.test(String(key)))reads++;return Reflect.get(target,key,receiver);}});
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace(batch),prefs:{language:'fr'},translations,batchPage:3});
 const unfiltered=app.batchDisplayView();assert.equal(reads,8);assert.equal(unfiltered.total,101);assert.deepEqual(unfiltered.indices,[24,25,26,27,28,29,30,31]);
 const signs=new Set([1,5,25,78,100]);app.qualityReport=()=>({rows:entries.map((e,i)=>({index:i+1,codes:signs.has(i)?['synthetic']:[]}))});
 for(const language of ['fr','en','ar'])for(const filter of ['all','quality','pending','unclassified','nutritionSevere','nutritionNoCriteria'])for(const query of ['','elodie','علي','no match'])for(const page of [0,1,99]){
  Object.assign(app,{batchFilter:filter,batchSearch:query,batchPage:page});app.prefs.language=language;
  const matches=entries.map((entry,index)=>({entry,index})).filter(({entry,index})=>{
   const {child,result}=entry;
   return (!query||app.historySearchKey([child.name,child.caseId,child.measurementDate].filter(Boolean).join(' ')).includes(app.historySearchKey(query)))&&(filter==='all'||(filter==='quality'?signs.has(index):filter==='pending'?!result:filter==='unclassified'?!!result&&!result.nutrition?.category:result?.nutrition?.category===filter));
  });
  const actual=app.batchDisplayView(),current=Math.min(page,Math.max(0,Math.ceil(matches.length/8)-1)),shown=matches.slice(current*8,(current+1)*8);
  assert.equal(actual.total,matches.length);assert.equal(actual.current,current);assert.deepEqual(actual.indices,shown.map(r=>r.index));assert.deepEqual(actual.entries,shown.map(r=>r.entry));
  actual.entries.forEach((entry,i)=>assert.equal(entry,entries[actual.indices[i]]));
 }
});

test('lot grouping preserves reference order, entry identity, pending-family fallback and optional CDC',()=>{
 const {GrowthProfile}=require('../../src/js/services/growth-profile.js'),old=global.LotAnalysis;
 const base=engine.calculate(input()),entries=['INTERGROWTH2015','WHO2007','CDC2000','WHO2006','WHO2007'].map((family,i)=>({child:{...base.child,caseId:'S-'+i},result:{referenceFamily:family}}));entries.push({child:base.child,result:null});
 const pendingFamily=GrowthProfile.family(base.child);
 global.LotAnalysis={build:(rows,reference,options)=>({rows,reference,options})};
 try{
  for(const cdc of [false,true]){
   const fake={data:{referenceVersion:'w6'},older:{data:{referenceVersion:'w7'}},additional:{data:{referenceVersion:'extra'}},...(cdc?{cdc:{data:{referenceVersion:'cdc'}}}:{})};
   const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:workspace(entries),engine:fake});
   const families=[['WHO2006','w6'],['WHO2007','w7'],...(cdc?[['CDC2000','cdc']]:[]),['INTERGROWTH2015','INTERGROWTH2015-postnatal-gigs-fb58fe6596d4']];
   const expected=families.flatMap(([family,reference])=>{const rows=entries.filter(e=>(e.result?.referenceFamily||pendingFamily)===family);return rows.length?[{rows,reference,options:{family,additionalReference:'extra'}}]:[];});
   const actual=app.lotModels();assert.deepEqual(actual,expected);actual.forEach((model,i)=>model.rows.forEach((row,j)=>assert.equal(row,expected[i].rows[j])));
  }
 }finally{if(old===undefined)delete global.LotAnalysis;else global.LotAnalysis=old;}
});

test('history summary retains exact order, deduplication, search text and origin for mixed local versions',()=>{
 const w={mode:'batch',draft:{name:'Élodie',caseId:'D'},batchDraft:{caseId:'B'},batch:[{child:{id:'a',name:'علي',caseId:'S'},result:{}},{child:{id:'a',name:'José',caseId:'S'},result:null},{child:{id:'b',name:'',caseId:''},result:{}}],single:{child:{id:'c',name:'Ana',caseId:'T'},result:{}}};
 const origin={kind:'journal',order:7},session={id:'test',createdAt:'2026-12-14',metadata:{kind:'workspace-v2',reason:'automatic',workspace:w}},before=JSON.stringify(session);
 const actual=HistoryManager.summary(session,origin),entries=[...w.batch,w.single],people=[w.draft,w.batchDraft,...entries.map(e=>e.child)];
 const searchText=(' '+people.map(c=>(c?.name||'')+' '+(c?.caseId||'')).join(' ')+' '+session.createdAt).toLocaleLowerCase();
 assert.deepEqual(actual.summary,{mode:'batch',records:4,calculated:3,count:3,caseIds:['S','T'],searchText});assert.equal(actual.name,'Élodie');assert.equal(actual.origin,origin);assert.equal(JSON.stringify(session),before);
});
