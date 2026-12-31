'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ReportingExport:R}=require('../../src/js/services/reporting-export.js');
const {NutritionAssessment}=require('../../src/js/services/nutrition-assessment.js');
const {PcimaNiger}=require('../../src/js/services/pcima-niger.js');
const {PcimaNiger2025}=require('../../src/js/services/pcima-niger-2025.js');
const profile=()=>({format:'zscore-dhis2-mapping',version:1,unit:'measurement-rows',orgUnit:'A0000000001',dataSet:'A0000000002',mappings:[{metric:'rows',dataElement:'A0000000003',categoryOptionCombo:'A0000000004'}]});
const visit=extra=>({child:{name:'FICTIF-PUBLIC',caseId:'FICTIF-MEME-DOSSIER',measurementDate:'2024-02-29',totalAgeMonths:12},result:{nutrition:{version:1,muac:'muacSevere',category:'nutritionSevere',reasons:[]}},...extra});

test('aggregate counts visits including repeated dossier IDs, excludes invalid dates and never exports individual identity',()=>{
    const first=visit(),second=visit(),other=visit();other.child.measurementDate='2024-03-01';
    const bad=visit();bad.child.measurementDate='2024-02-30';
    const missing=visit({result:null});
    const entries=[first,second,other,bad,missing],before=JSON.stringify(entries),report=R.aggregate(entries,'202402');
    assert.equal(report.counts.rows,3);assert.equal(report.counts.eligible6to59,3);
    assert.equal(report.counts.muacSevere,2);assert.equal(report.counts.muacMissing,1);
    assert.equal(report.counts.nutritionSevere,2);assert.equal(report.counts.nutritionIncomplete,1);
    assert.equal(report.excluded,2);assert.equal(report.unassessed,1);
    assert.equal(R.checkReport(report),true);assert.equal(JSON.stringify(entries),before);
    assert.doesNotMatch(JSON.stringify(report),/FICTIF|caseId|childId|name/);
    assert.deepEqual(R.dhis2(report,profile()),{dataSet:'A0000000002',period:'202402',orgUnit:'A0000000001',dataValues:[{dataElement:'A0000000003',categoryOptionCombo:'A0000000004',value:'3'}]});
    for(const period of [202402,null,'202400','202413','2024-02',''])assert.throws(()=>R.aggregate([],period),/reportPeriodInvalid/);
});

test('DHIS2 refuses a report relabelled as unique children or admissions, unsupported schema and impossible counts',()=>{
    const original=R.aggregate([visit()],'202402');
    for(const mutate of [
        r=>r.unit='unique-children',r=>r.unit='admissions',r=>delete r.unit,
        r=>r.version=2,r=>r.format='different',r=>r.period='202413',r=>r.period=202402,
        r=>r.counts.rows=-1,r=>r.counts.rows='1',r=>r.counts.rows=1.5,
        r=>r.counts.rows=Number.MAX_SAFE_INTEGER+1,r=>r.counts.rows=NaN,
        r=>r.counts.eligible6to59=2,r=>r.counts.dangerPresent=2,r=>r.unassessed=2,
        r=>r.excluded=-1,r=>r.counts.muacModerate=1,r=>r.counts.nutritionIncomplete=1,
        r=>delete r.counts.muacMissing,r=>r.counts.patients=1
    ]){const changed=structuredClone(original);mutate(changed);assert.throws(()=>R.dhis2(changed,profile()),/reportAggregateInvalid/);}
    const empty=R.aggregate([],'202402');assert.equal(R.checkReport(empty),true);
    assert.equal(R.dhis2(empty,profile()).dataValues[0].value,'0');
});

test('DHIS2 mapping refuses duplicate coordinates, malformed codes and unsupported units without rewriting the report',()=>{
    const report=R.aggregate([visit()],'202402'),before=JSON.stringify(report);
    for(const mutate of [p=>p.unit='admissions',p=>p.orgUnit='invalid',p=>p.mappings[0].metric='name',
        p=>p.mappings.push({...p.mappings[0]}),p=>p.mappings.push({...p.mappings[0],metric:'muacSevere'}),
        p=>p.mappings[0].categoryOptionCombo='https://example.test']){
        const changed=profile();mutate(changed);assert.throws(()=>R.dhis2(report,changed),/reportMappingInvalid/);
    }
    assert.equal(JSON.stringify(report),before);
});

test('DHIS2 requires an explicit mapping for either national edition and retains mixed provenance',()=>{
    const references=[PcimaNiger.reference,PcimaNiger2025.reference,NutritionAssessment.reference];
    for(const selected of [[references[0]],[references[1]],references]){
        const entries=selected.map(reference=>{
            const entry=visit();
            entry.result.nutrition.reference=reference;
            return entry;
        });
        const report=R.aggregate(entries,'202402');
        assert.deepEqual(report.assessmentReferences,selected.slice().sort());
        assert.throws(()=>R.dhis2(report,profile()),/reportProtocolMappingRequired/);
        assert.throws(()=>R.dhis2(report,{...profile(),assessmentReferences:[references[2]]}),/reportProtocolMappingRequired/);
        assert.equal(R.dhis2(report,{...profile(),assessmentReferences:report.assessmentReferences}).dataValues[0].value,String(selected.length));
    }
});

test('SNIS/DHIS2 B07-B15 detailed disaggregations, zero vs missing, small-cell warnings, printable summary, zeroIsSignificant and Event separation',()=>{
    const entries=[
        {child:{name:'FICTIF-A',caseId:'DUP-1',gender:'M',measurementDate:'2026-02-10',totalAgeMonths:4},result:{referenceFamily:'WHO2006',nutrition:{version:1,muac:'muacNotLow',category:'nutritionNotSevere',reasons:[]}}},
        {child:{name:'FICTIF-B',caseId:'DUP-1',gender:'M',measurementDate:'2026-02-10',totalAgeMonths:4},result:{referenceFamily:'WHO2006',nutrition:{version:1,muac:'muacNotLow',category:'nutritionNotSevere',reasons:[]}}},
        {child:{name:'FICTIF-C',caseId:'ID-2',gender:'F',measurementDate:'2026-02-15',totalAgeMonths:18},result:{referenceFamily:'WHO2006',nutrition:{version:1,muac:'muacSevere',category:'nutritionSevere',reasons:[]}}},
        {child:{name:'FICTIF-D',caseId:'ID-3',gender:'M',measurementDate:'2026-02-20',totalAgeMonths:36},result:{referenceFamily:'WHO2006',nutrition:{version:1,muac:'muacModerate',category:'nutritionModerateCriteria',reasons:[]}}},
        {child:{name:'FICTIF-OUT',caseId:'ID-4',gender:'F',measurementDate:'2026-03-01',totalAgeMonths:12},result:null}
    ];
    const detailed=R.aggregateDetailed(entries,'202602',{smallCellThreshold:5});
    assert.equal(detailed.format,'zscore-measurement-aggregate-detailed');
    assert.equal(detailed.unit,'measurement-rows');
    assert.equal(detailed.counts.rows,4);
    assert.equal(detailed.excluded,1);
    assert.equal(detailed.duplicateCandidates,1);
    assert.equal(detailed.disaggregations.lt6m.M,2);
    assert.equal(detailed.disaggregations['6to23m'].F,1);
    assert.equal(detailed.disaggregations['24to59m'].M,1);
    assert.equal(detailed.disaggregations['6to59m'].total,2);
    assert.ok(detailed.smallCellWarnings.length>0);
    assert.doesNotMatch(JSON.stringify(detailed),/FICTIF|DUP-1|ID-2/);

    // B11-B13 printable summary clearly distinct from DHIS2 import
    const printable=R.printableSummary(detailed,'fr');
    assert.equal(printable.kind,'printable-review-not-dhis2-import');
    assert.ok(printable.text.includes('non importable DHIS2'));

    // B14 Aggregate zeroIsSignificant=false omits zeros, true retains zeros
    const aggProfile={...profile(),mappings:[{metric:'rows',dataElement:'A0000000003',categoryOptionCombo:'A0000000004'},{metric:'dangerPresent',dataElement:'A0000000005',categoryOptionCombo:'A0000000006'}]};
    assert.equal(R.dhis2Aggregate(detailed,{...aggProfile,zeroIsSignificant:true}).dataValues.length,2);
    assert.equal(R.dhis2Aggregate(detailed,{...aggProfile,zeroIsSignificant:false}).dataValues.length,1);

    // B15 Event/Tracker draft strictly separate and rejects PII fields
    const eventProfile={format:'zscore-dhis2-event-mapping',version:1,orgUnit:'A0000000001',program:'A0000000010',programStage:'A0000000011',dataElements:[{field:'gender',dataElement:'A0000000012'},{field:'ageMonths',dataElement:'A0000000013'},{field:'nutritionCategory',dataElement:'A0000000014'}]};
    const evDraft=R.dhis2EventDraft(entries,eventProfile);
    assert.equal(evDraft.format,'zscore-dhis2-event-draft');
    assert.equal(evDraft.events.length,5);
    assert.doesNotMatch(JSON.stringify(evDraft),/FICTIF|DUP-1|ID-2/);
    assert.throws(()=>R.dhis2EventDraft(entries,{...eventProfile,dataElements:[{field:'name',dataElement:'A0000000015'}]}),/reportEventPiiForbidden/);
    assert.throws(()=>R.dhis2EventDraft(entries,{...eventProfile,dataElements:[{field:'caseId',dataElement:'A0000000015'}]}),/reportEventPiiForbidden/);
});

test('Mixed reports keep screening denominators separate and reject ambiguous mapping',()=>{
    const rows=['fenton-growth','fenton-birthsize','intergrowth','who'].map(growthProfile=>({child:{growthProfile,totalAgeMonths:9,measurementDate:'2026-10-01'}}));
    const d=R.aggregateDetailed(rows,'202610');
    assert.equal(d.counts.rows,4);
    assert.equal(d.counts.eligible6to59,1);
    assert.equal(d.disaggregations['6to59m'].total,4);
    assert.ok(d.smallCellWarnings.some(s=>s.key==='6to59m:unknown'));
    assert.throws(()=>R.aggregateDetailed(rows,'202610',{smallCellThreshold:0}));
    assert.throws(()=>R.dhis2Aggregate({...d,version:3},profile()));
    assert.throws(()=>R.dhis2Aggregate(d,{...profile(),zeroIsSignificant:'false'}));
    const p={format:'zscore-dhis2-event-mapping',version:1,orgUnit:'A0000000001',program:'A0000000010',programStage:'A0000000011',dataElements:[{field:'gender',dataElement:'A0000000012'}]};
    assert.equal(R.dhis2EventDraft(rows,p).mode,'offline-draft-sensitive');
    assert.throws(()=>R.dhis2EventDraft(rows,{...p,dataElements:[...p.dataElements,...p.dataElements]}));
    assert.throws(()=>R.dhis2EventDraft(rows,{...p,dataElements:[{field:'freeText',dataElement:'A0000000013'}]}));
});
