'use strict';
// Fictitious inputs only. These tests are independent of .local and the private suite.
// Expected domains/method: pinned WHO Anthro/AnthroPlus sources in tools/reference.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ClinicalEngine}=require('../../src/js/services/clinical-engine.js');global.ClinicalEngine=ClinicalEngine;
const {GrowthEngine}=require('../../src/js/services/growth-engine.js');
const {HistoryManager}=require('../../src/js/services/history-manager.js');global.HistoryManager=HistoryManager;
const {TransferManager}=require('../../src/js/services/transfer-manager.js');
const {EncryptedBackup}=require('../../src/js/services/encrypted-backup.js');
const {CSVManager}=require('../../src/js/services/csv-manager.js');
const {PDFManager}=require('../../src/js/services/pdf-manager.js');
const {WorkspaceApp}=require('../../src/js/workspace-app.js');
const {SupplementaryGrowth}=require('../../src/js/services/supplementary-growth.js');
const {LotAnalysis}=require('../../src/js/components/lot-analysis.js');
const json=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'../..',file),'utf8'));

test('the startup fallback remains available when bootstrap and PDF services are missing',()=>{
    const vm=require('node:vm'),root={setAttribute(name,value){this[name]=value;},append(button){this.retry=button;}};
    const document={getElementById:()=>root,createElement:()=>({addEventListener(){}})};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../src/js/workspace-app.js'),'utf8'),{document});
    assert.equal(root.role,'alert');
    assert.match(root.retry.textContent,/Réessayer/);
});

test('offline installation does not wait for the pinned GPL source downloads',async()=>{
    const vm=require('node:vm'),scope='https://example.test/',handlers={},writes=new Map(),requests=[];
    const read=name=>fs.readFileSync(path.join(__dirname,'../../src',name));
    const worker={
        URL,Request,Response,crypto:crypto.webcrypto,
        self:{registration:{scope},location:{origin:'https://example.test'},addEventListener:(name,fn)=>handlers[name]=fn},
        caches:{open:async()=>({put:async(url,response)=>writes.set(url,response),match:async url=>writes.get(url)?.clone()})},
        fetch:async request=>{
            const name=new URL(request.url).pathname.slice(1)||'index.html';
            requests.push(name);
            if(name.endsWith('.zip'))throw Error('Archive connection unavailable');
            return new Response(read(name));
        }
    };
    vm.runInNewContext(read('sw.js').toString(),worker);
    let install;handlers.install({waitUntil:promise=>{install=promise;}});
    await install;
    for(const file of ['data/zscore-sources.zip','data/who-data-sources.zip']){
        assert.ok(json('src/release-manifest.json').assets[file]);
        assert.ok(!requests.includes(file));
    }
    assert.equal(writes.size,Object.keys(json('src/release-manifest.json').assets).length-2);
    assert.ok(writes.has(scope+'js/workspace-app.js'));
    let request;
    handlers.fetch({request:new Request(scope+'data/zscore-sources.zip'),respondWith:promise=>{request=promise;}});
    assert.equal((await request).status,503);
    assert.ok(requests.includes('data/zscore-sources.zip'));
});
test('public Markdown local links stay inside the distributed file selection',()=>{
    const root=path.resolve(__dirname,'../..'),files=new Set(json('tools/git-sync-allowlist.json').files);
    for(const source of [...files].filter(file=>file.endsWith('.md'))){
        const text=fs.readFileSync(path.join(root,source),'utf8');
        for(const match of text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)){
            const href=match[1].trim().replace(/^<|>$/g,'');
            if(/^(?:https?:|mailto:|data:|#)/i.test(href))continue;
            const local=decodeURIComponent(href.split('#')[0]);if(!local)continue;
            const target=path.relative(root,path.resolve(path.dirname(path.join(root,source)),local)).split(path.sep).join('/');
            assert.ok(files.has(target),`${source}: local link is not distributed: ${href}`);
        }
    }
});
const engine=new GrowthEngine(json('src/data/who-official.json'),json('src/data/who-2007.json'),json('src/data/who-additional.json'));
const translations=json('src/data/interface-translations.json');
test('feedback links route FR EN AR on every view without embedding local records or navigating away',()=>{
    const previous=global.document,root={innerHTML:''};
    global.document={getElementById:id=>{assert.equal(id,'app-root');return root;}};
    try{
        for(const [language,id,label] of [['fr','bZ9xb7','Donner un avis ou signaler un problème'],['en','o9Dy6b','Send feedback or report a problem'],['ar','GeKzve','إرسال ملاحظة أو الإبلاغ عن مشكلة']]){
            for(const page of ['single','batch','history','references','settings']){
                const state={single:null,draft:{caseId:'FICTIF-NOT-FOR-TALLY',weight:8500},batch:[]};
                const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations,page,state,history:{recoveryErrors:[]}}),before=JSON.stringify(state);
                for(const method of ['closeChoice','closeInfo','observeHeader','updateConnection','updateSaveStatus','updateToast','syncImportNotice','renderHistoryList','refreshCapacity','enhanceSelects','updateCSVControls','syncBatchSelection'])app[method]=()=>{};
                for(const method of ['updateHTML','singleHTML','batchHTML','historyHTML','referencesHTML','settingsHTML','toolButton','icon'])app[method]=()=>'';
                app.render();
                const github=root.innerHTML.match(/<a class="github-footer-link"([^>]*)>([^<]*)<\/a>/);assert(github);assert.equal(github[2],translations[language].githubProject);assert(github[1].includes('href="https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator"'));assert(github[1].includes('rel="noopener noreferrer"'));assert(!github[0].includes('FICTIF-NOT-FOR-TALLY'));
                const links=[...root.innerHTML.matchAll(/<a class="feedback-footer-link"([^>]*)><span class="mobile-label-wide">([^<]*)<\/span><span class="mobile-label-short">([^<]*)<\/span><\/a>/g)];assert.equal(links.length,1);
                const [markup,attributes,text,short]=links[0];assert.equal(text,label);assert.equal(short,translations[language].mobileFeedbackShort);assert.ok(attributes.includes(`href="https://tally.so/r/${id}"`));assert.ok(attributes.includes('target="_blank"'));assert.ok(attributes.includes('rel="noopener noreferrer"'));assert.ok(attributes.includes('title="'));
                assert.ok(!markup.includes('FICTIF-NOT-FOR-TALLY'));assert.ok(!/[?&]|onclick=|data-action=/.test(markup));assert.equal(JSON.stringify(state),before);
                assert.ok(!/<(?:iframe|script)[^>]+tally\.so/i.test(root.innerHTML));
                assert.ok(root.innerHTML.includes('<span class="mobile-label-short">'+translations[language].mobileLegal+'</span>'));
                assert.ok(root.innerHTML.includes('<span class="footer-version">v'+WorkspaceApp.version+'</span>'));
                assert.ok(root.innerHTML.includes('data-mobile-offline-status'));
            }
        }
    }finally{if(previous===undefined)delete global.document;else global.document=previous;}
});
const example=extra=>({name:'FICTIF-PUBLIC',caseId:'FICTIF-PUBLIC',measurementDate:'2026-10-26',ageMode:'days',ageDays:365,gender:'M',weight:8500,height:75,position:'L',oedema:'n',...extra});
const workspace=entry=>({version:1,mode:'single',draft:entry.child,batchDraft:{},single:entry,batch:[],paste:'',stale:false});
global.localStorage=Object.create(null);
Object.defineProperties(global.localStorage,{getItem:{value:key=>global.localStorage[key]??null},setItem:{value:(key,value)=>{global.localStorage[key]=String(value);}}});
class MemoryHistory {
    constructor(){this.records=HistoryManager.emptyArchive();}
    async addArchive(records){for(const store of TransferManager.stores)this.records[store].push(...structuredClone(records[store]));}
    async readArchive(){return structuredClone(this.records);}
    async visitArchive(visit){for(const store of TransferManager.stores)for(const record of this.records[store])visit(store,structuredClone(record));}
}

test('WHO reference selection respects the 60-month boundary and rejects the outer age domain',()=>{
    assert.equal(engine.calculate(example({ageDays:1826})).result.referenceFamily,'WHO2006');
    assert.equal(engine.calculate(example({ageDays:1827,position:'H'})).result.referenceFamily,'WHO2007');
    assert.throws(()=>engine.calculate(example({ageMode:'months',ageYears:19,ageMonths:1})),/ageInvalid/);
});
test('WHO 2007 has no WHZ and WAZ stops at 121 months, without extrapolation',()=>{
    const result=engine.calculate(example({ageMode:'months',ageYears:11,ageMonths:0,position:'H',height:140,weight:32000})).result;
    assert.equal(result.weightForHeight.zscore,null);assert.equal(result.weightForHeight.notApplicable,true);
    assert.equal(result.weightForAge.zscore,null);assert.equal(result.weightForAge.error,'weightAgeLimit2007');
    assert.ok(ClinicalEngine.applicable('WHO2007',120.999).includes('weightForAge'));
    assert.ok(!ClinicalEngine.applicable('WHO2007',121).includes('weightForAge'));
    assert.equal(engine.calculate(example({height:120})).result.weightForHeight.error,'outsideReference');
});
test('LMS logarithmic case and categorisation use the unrounded score',()=>{
    assert.equal(ClinicalEngine.lms(10,[1,10,.1]),0);
    assert.ok(Math.abs(ClinicalEngine.lms(10*Math.exp(.2),[0,10,.1],false)-2)<1e-12);
    assert.equal(Math.round(-2.0001*100)/100,-2);
    assert.equal(ClinicalEngine.category('weightForAge',-2.0001),'underweightModerate');
    assert.equal(ClinicalEngine.category('weightForAge',-2),'withinReference');
});
test('measurement position uses 0.7 cm correction and conservatively suspends standing infants',()=>{
    const standing=engine.calculate(example({position:'H'})).result;
    assert.equal(standing.correctedHeight,75.7);
    const infant=engine.calculate(example({ageDays:90,position:'H'})).result;
    assert.equal(infant.heightForAge.error,'infantPosition');
    const older=engine.calculate(example({ageMode:'months',ageYears:6,ageMonths:0})).result;
    assert.equal(older.heightForAge.error,'standingRequired2007');
});
test('exact dates and estimated years/months remain distinguishable',()=>{
    const exact=engine.calculate(example({ageMode:'dates',birthDate:'2025-10-26'}));
    const estimated=engine.calculate(example({ageMode:'months',ageYears:1,ageMonths:0}));
    assert.equal(exact.child.ageDays,365);assert.ok(!exact.result.warnings.includes('estimatedAge'));
    assert.ok(estimated.result.warnings.includes('estimatedAge'));
    assert.throws(()=>engine.calculate(example({ageMode:'dates',birthDate:'2025-02-30'})),/dateInvalid/);
});
test('unknown oedema is not assumed absent and present oedema suspends weight-related scores',()=>{
    assert(Number.isFinite(engine.calculate(example({oedema:''})).result.weightForAge.zscore));
    const swollen=engine.calculate(example({oedema:'y'})).result;
    assert.equal(swollen.weightForAge.zscore,null);assert.equal(swollen.bmiForAge.zscore,null);
    assert.ok(Number.isFinite(swollen.heightForAge.zscore));
});
test('absolute MUAC uses strict 115/125 mm thresholds within its intended age band',()=>{
    for(const [muac,expected] of [[114.9,'muacSevere'],[115,'muacModerate'],[124.9,'muacModerate'],[125,'muacNotLow']])assert.equal(engine.calculate(example({muac})).result.nutrition.muac,expected);
    assert.equal(engine.calculate(example({ageDays:90,muac:110})).result.nutrition.muac,'muacAgeUnsupported');
});
test('optional WHO indicators preserve the base assessment and enforce their separate age domains',()=>{
    const base=engine.calculate(example({muac:130})),extra=engine.calculate(example({muac:130,headCircumference:46,tricepsSkinfold:8,subscapularSkinfold:6}));
    assert.deepEqual(extra.result.nutrition,base.result.nutrition);
    assert.equal(Object.keys(extra.result.additionalGrowth.indicators).length,4);
    assert.equal(engine.calculate(example({ageDays:90,muac:130})).result.additionalGrowth.indicators.armCircumferenceForAge.error,'additionalAgeDomain');
    assert.throws(()=>engine.calculate(example({headCircumference:true})),/additionalMeasureInvalid/);
});
test('CSV output escapes formulas while numeric negative scores remain numeric; malformed input is refused',()=>{
    for(const text of ['=1+1','@SUM(A1)',' +42','-formula'])assert.ok(CSVManager.cell(text).startsWith('"\''));
    assert.equal(CSVManager.cell(-1.15),'"-1.15"');
    assert.throws(()=>CSVManager.parse('weight,height,gender,position,oedema,ageDays\n8500,75,M,L,n,"365'),/csvInvalid/);
    const csv=CSVManager.results([engine.calculate(example({name:'=FICTIF'}))]);assert.ok(csv.includes("'=FICTIF"));
});
test('history snapshots remain immutable and unchanged autosaves do not create duplicate versions',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
    await history.save(work);await history.save(work);work.draft.name='FICTIF-VERSION-2';await history.save(work);
    assert.equal(store.records.sessions.length,2);
    assert.equal(store.records.sessions[0].metadata.workspace.draft.name,'FICTIF-PUBLIC');
    assert.equal(store.records.sessions[1].metadata.workspace.draft.name,'FICTIF-VERSION-2');
});
test('backup export is accepted by the actual import protocol validator and restoration remaps a copy',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),entry=engine.calculate(example({headCircumference:46}));
    await history.save(workspace(entry));
    const file=await new TransferManager(store).export({language:'fr'}),verified=await TransferManager.inspect(file);
    assert.equal(verified.validator.counts.sessions,1);assert.equal(verified.validator.children.size,1);
    const saved=store.records.sessions[0],before=JSON.stringify(saved),copy=TransferManager.remapper('fictitious-import')('sessions',saved);
    assert.notEqual(copy.id,saved.id);assert.notEqual(copy.metadata.workspace.single.child.id,entry.child.id);
    assert.equal(copy.metadata.workspace.single.child.visitId,entry.child.visitId);
    HistoryManager.checkWorkspace(copy.metadata.workspace);assert.equal(JSON.stringify(saved),before);
});
test('corruption, truncation and unsupported backup versions fail before import',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store);await history.save(workspace(engine.calculate(example())));
    const text=await(await new TransferManager(store).export({language:'fr'})).text();
    await assert.rejects(TransferManager.inspect(new Blob([text.replace('FICTIF-PUBLIC','FICTIF-CHANGE')])),/importChecksum/);
    await assert.rejects(TransferManager.inspect(new Blob([text.split('\n').slice(0,-2).join('\n')])),/importChecksum/);
    await assert.rejects(TransferManager.inspect(new Blob([text.replace('"version":1','"version":999')])),/importVersion/);
    assert.equal(store.records.sessions.length,1);
});
test('synthetic encrypted backup round-trips bytes and refuses wrong passwords or modified ciphertext',async()=>{
    const plain=new Blob(['FICTIF-PUBLIC: no patient data']),password='fictitious-public-test-only';
    const cipher=await EncryptedBackup.encrypt(plain,password);
    assert.equal(await(await EncryptedBackup.decrypt(cipher,password)).text(),await plain.text());
    await assert.rejects(EncryptedBackup.decrypt(cipher,'wrong-fictitious-password'),/encryptedAuthenticationFailed/);
    const bytes=new Uint8Array(await cipher.arrayBuffer());bytes[bytes.length-1]^=1;
    await assert.rejects(EncryptedBackup.decrypt(new Blob([bytes]),password),/encryptedAuthenticationFailed/);
});
test('FR/EN/AR optional results and PDF notes retain labels and escape fictitious markup',()=>{
    const entry=engine.calculate(example({name:'<FICTIF>',headCircumference:46,muac:130}));
    const keys=Object.keys(translations.fr).sort();
    for(const language of ['fr','en','ar']){
        assert.deepEqual(Object.keys(translations[language]).sort(),keys);
        const ui=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations});
        const html=ui.resultsHTML(entry,false,true);assert.ok(!html.includes('<FICTIF>'));assert.ok(html.includes('&lt;FICTIF&gt;'));
        assert.ok(html.includes(translations[language].headCircumferenceForAge));
        assert.ok(PDFManager.model([entry],{language,translations}).rows[0].notes.some(note=>note.includes(translations[language].headCircumferenceForAge)));
    }
});
test('distributed reference bytes match all three pinned table manifests',()=>{
    for(const family of ['who','who-2007','who-additional']){
        const name=family==='who'?'who-manifest.json':family+'-manifest.json',manifest=json('src/data/'+name);
        const bytes=fs.readFileSync(path.join(__dirname,'../../src/data',manifest.file||(family==='who-2007'?'who-2007.json':'')));
        assert.equal(bytes.length,manifest.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),manifest.sha256);
    }
    assert.equal(Object.keys(SupplementaryGrowth.definitions).length,4);
});
test('the public runner refuses a missing or empty suite',()=>{
    const runner=require('../scripts/test-public.cjs'),directory=path.join(__dirname,'does-not-exist');
    let message='';assert.deepEqual(runner.discover(directory),[]);
    assert.equal(runner.run(directory,{stdout:{write:()=>{}},stderr:{write:s=>{message+=s;}}}),1);
    assert.match(message,/empty green suite/);
});
test('release source canonicalization is stable before and after integrity injection',()=>{
    const {canonicalHTML}=require('../scripts/build-source-archive.cjs');
    const {renderIntegrity}=require('../scripts/build-release.cjs');
    const html='<head><script src="new.js"></script><link rel="stylesheet" href="new.css"></head>';
    const assets={'new.js':'a'.repeat(64),'new.css':'b'.repeat(64)};
    for(const file of [...['data/interface-translations.json','data/who-manifest.json','data/who-official.json','data/who-2007.json','data/who-2007-manifest.json','data/LICENSE-anthroplus.txt','data/who-additional.json','data/who-additional-manifest.json','data/cdc-growth.json','data/cdc-growth-manifest.json'],...PDFManager.fontPaths])assets[file]='c'.repeat(64);
    const generated=renderIntegrity(html,assets);
    assert.equal(canonicalHTML(html),canonicalHTML(generated));
    assert.equal(canonicalHTML(generated),canonicalHTML(canonicalHTML(generated)));
});
test('optional lot summaries keep their own reference and count visits without population inference',()=>{
    const valid=engine.calculate(example({muac:130,headCircumference:46,tricepsSkinfold:8,subscapularSkinfold:6}));
    const missing=engine.calculate(example({})),outside=engine.calculate(example({ageDays:60,muac:130}));
    const foreign=structuredClone(valid);foreign.result.additionalGrowth.referenceVersion='foreign-reference';
    const entries=[valid,structuredClone(valid),missing,outside,foreign],saved=JSON.stringify(entries);
    const reference=engine.additional.data.referenceVersion;
    const model=LotAnalysis.build(entries,valid.result.referenceVersion,{additionalReference:reference});
    const arm=model.indicators.find(item=>item.key==='armCircumferenceForAge');
    assert.deepEqual([arm.usable,arm.missing,arm.suspended,arm.unverified],[2,1,1,1]);
    assert.equal(model.identifiedCases,1);assert.equal(model.total,5);
    assert.equal(arm.categories.reduce((sum,c)=>sum+c.count,0),2);
    assert.ok(arm.categories.every(c=>c.denominator===2));
    assert.ok(LotAnalysis.csvRows(model).filter(row=>row[1]==='armCircumferenceForAge').every(row=>row[6]===reference));
    assert.equal(JSON.stringify(entries),saved);
    for(const language of ['fr','en','ar']){
        const ui=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language}});
        const html=LotAnalysis.html(model,ui,{exportButton:false});
        assert.ok(html.includes(ui.esc(translations[language].additionalResultHelp)));
        assert.ok(html.includes(reference));
    }
});
test('source archive context cannot exempt active resources or silently replace Git checks',()=>{
    const {checkPublic}=require('../scripts/check-public-files.cjs');
    const {excludedFiles}=require('../scripts/build-source-archive.cjs');
    assert.deepEqual(excludedFiles,['src/vendor/pdf/jspdf-4.2.1.umd.min.js']);
    assert.throws(()=>checkPublic({sourceArchive:true,tracked:true}),/one distribution context/);
    assert.throws(()=>checkPublic({sourceArchive:true,base:path.join(__dirname,'nonexistent-archive')}),/Missing source archive marker/);
});

test('optional history chart tables display centiles from their own indicators in FR/EN/AR without recalculation',()=>{
    const {GrowthChart}=require('../../src/js/components/growth-chart.js');
    const entry=engine.calculate(example({muac:130,headCircumference:46,tricepsSkinfold:8,subscapularSkinfold:6}));
    const saved=JSON.stringify(entry),reference=entry.result.additionalGrowth.referenceVersion;
    for(const language of ['fr','en','ar']){
        const calls=[],ui=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language}});
        ui.percentileHTML=function(value,result){calls.push(value);return WorkspaceApp.prototype.percentileHTML.call(this,value,result);};
        const html=GrowthChart.html([entry],reference,ui);
        for(const value of Object.values(entry.result.additionalGrowth.indicators))assert.ok(calls.includes(value));
        assert.ok(!calls.includes(undefined));assert.match(html,/class="centile"/);
        assert.ok(html.includes(ui.esc(reference)));
    }
    assert.equal(JSON.stringify(entry),saved);
});

// Synthetic service-worker lifecycle; no browser data or private fixtures.
// First-load documents are initially uncontrolled because the worker never claims tabs.
test('an immediate update after first-load install offers reload instead of a false failure',async t=>{
    const original=Object.getOwnPropertyDescriptor(global,'navigator');
    const worker=()=>({state:'installing',listeners:[],addEventListener(name,fn){this.listeners.push(fn);},emit(state){this.state=state;this.listeners.forEach(fn=>fn());}});
    const first=worker(),registration={active:null,installing:first,waiting:null,addEventListener(name,fn){this.onUpdate=fn;}};
    Object.defineProperty(global,'navigator',{configurable:true,value:{serviceWorker:{controller:null,register:async()=>registration,addEventListener(){}}}});
    t.after(()=>{if(original)Object.defineProperty(global,'navigator',original);else delete global.navigator;});
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{reloadAvailable:false,updateOfflineStatus(){},updateUpdateStatus(){}});
    await app.registerOffline();registration.active=first;first.emit('installed');first.emit('activated');
    assert.equal(app.reloadAvailable,false);assert.equal(app.updateError,null);
    const next=worker();registration.installing=next;registration.onUpdate();next.emit('installed');
    registration.active=next;registration.installing=null;first.emit('redundant');next.emit('activated');
    assert.equal(app.updateError,null);assert.equal(app.reloadAvailable,true);assert.equal(app.offlineState,'offlineReady');
});

test('a rejected installation still reports failure while preserving the active offline release',async t=>{
    const original=Object.getOwnPropertyDescriptor(global,'navigator');let listener;
    const next={state:'installing',addEventListener(name,fn){listener=fn;}};
    const active={state:'activated'},registration={active,installing:next,waiting:null,addEventListener(){}};
    Object.defineProperty(global,'navigator',{configurable:true,value:{serviceWorker:{controller:active,register:async()=>registration,addEventListener(){}}}});
    t.after(()=>{if(original)Object.defineProperty(global,'navigator',original);else delete global.navigator;});
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{reloadAvailable:false,updateOfflineStatus(){},updateUpdateStatus(){}});
    await app.registerOffline();registration.installing=null;next.state='redundant';listener();
    assert.equal(app.updateError,'updateFailedHelp');assert.equal(app.offlineState,'offlineReady');
    assert.equal(app.reloadAvailable,false);assert.equal(registration.active,active);
});


test('history previews distinguish an unknown MUAC from a measured value in FR EN AR',()=>{
    const missing=engine.calculate(example()),measured=engine.calculate(example({muac:114}));
    for(const language of ['fr','en','ar']){
        const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations,engine});
        const unknown=app.tableHTML([missing]);
        assert.ok(unknown.includes(app.t('muac')+' : '+app.t('unknown')));
        assert.ok(!unknown.includes(app.t('muac')+' :  mm'));
        const known=app.tableHTML([measured]);
        assert.ok(known.includes(app.t('muac')+' : '+app.number(114,1)+' mm'));
    }
});

test('PDF notes retain distinct warnings and provenance while removing exact repetitions',()=>{
    const input=engine.calculate(example()),before=JSON.stringify(input);
    input.result.warnings=['estimatedAge','estimatedAge'];
    for(const language of ['fr','en','ar']){
        const model=PDFManager.model([input],{language,translations}),notes=model.rows[0].notes;
        assert.equal(notes.length,new Set(notes).size);
        assert.equal(notes.filter(n=>n===translations[language].estimatedAge).length,1);
        assert.ok(notes.includes(translations[language][input.result.nutrition.category]));
        assert.ok(notes.some(n=>n.includes(input.result.nutrition.reference)));
        assert.equal(model.provenances[0][0],input.result.referenceVersion);
        assert.equal(model.rows[0].scores[0].split('\n')[0],'Z = -1.15');
    }
    assert.equal(input.result.warnings.length,2,'reporting never rewrites the archived input');
    assert.ok(before.includes('FICTIF-PUBLIC'));
});

test('PDF continuation markers use the original lot row in LTR and RTL and ignore ordinary rows',()=>{
    const raw=['6','FICTIF','stored measurements','notes'],before=JSON.stringify(raw);
    assert.equal(PDFManager.continuedRowIndex({section:'body',row:{index:-1,raw}}),'6');
    assert.equal(PDFManager.continuedRowIndex({section:'body',row:{index:-1,raw:[...raw].reverse()}},true),'6');
    for(const data of [null,{}, {section:'head',row:{index:-1,raw}}, {section:'body',row:{index:5,raw}},
        {section:'body',row:{index:-1,raw:['<FICTIF>']}}, {section:'body',row:{index:-1,raw:{}}}])assert.equal(PDFManager.continuedRowIndex(data),null);
    assert.equal(JSON.stringify(raw),before);
    for(const language of ['fr','en','ar'])assert.ok(translations[language].pdfRowContinuation.replace('{number}','6').includes('6'));
});


test('manual and forced safety saves never create empty or unchanged versions',async()=>{
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{growthProfile:'who',careProtocol:'niger2025'}}),store=new MemoryHistory(),history=new HistoryManager(store);
    for(const profile of ['who','us','intergrowth'])for(const ageMode of ['days','months','totalMonths','dates','pma']){
        const work=app.emptyWorkspace();work.draft={...app.emptyDraft(profile),ageMode,measurementDate:'2026-01-01',name:'  '};work.batchDraft=app.emptyDraft(profile);
        assert.equal(HistoryManager.hasWork(work),false);assert.equal(await history.save(work,'manual',true),null);assert.equal(await history.save(work,'beforeUpdate',true),null);
    }
    assert.equal(store.records.sessions.length,0);
    const work=app.emptyWorkspace();work.draft.name='FICTIF';assert.ok(await history.save(work,'automatic'));
    assert.equal(await history.save(work,'manual',true),null);work.mode='batch';work.batchDraft.ageMode='days';work.batchDraft.measurementDate='2026-01-01';assert.equal(await history.save(work,'manual',true),null);
    work.draft.cannotDrink='n';assert.ok(await history.save(work,'manual',true));work.draft.ageMonths=0;assert.ok(await history.save(work,'automatic'));
    assert.equal(store.records.sessions.length,3);assert.equal(store.records.sessions[0].metadata.workspace.draft.cannotDrink,undefined);
    for(const draft of [{ageDays:0},{oedema:'n'},{muac:'122'},{birthDate:'2026-01-01'},{caseId:'FICTIF'}])assert.ok(HistoryManager.hasWork({draft}));
});
test('real clinical versions and pending drafts survive deduplication, failed writes can retry',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
    const original=JSON.stringify(work);assert.ok(await history.save(work,'calculated'));assert.equal(await history.save(work,'manual',true),null);
    const second=structuredClone(work);second.single.result.calculatedAt='2026-11-25T01:00:00.000Z';assert.ok(await history.save(second,'calculated'));
    const third=structuredClone(second);third.draft.name='FICTIF-NEW';const write=store.addArchive.bind(store);store.addArchive=async()=>{throw Error('quota');};await assert.rejects(history.save(third,'manual',true),/quota/);store.addArchive=write;assert.ok(await history.save(third,'manual',true));
    assert.equal(store.records.sessions.length,3);assert.equal(JSON.stringify(store.records.sessions[0].metadata.workspace),original);
});
test('repeated recovery checkpoints retain the same journal and skip blank forms',()=>{
    const previous=global.localStorage,storage=new Map();global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
    try{const history=new HistoryManager(new MemoryHistory()),app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{growthProfile:'who'}}),work=app.emptyWorkspace();
        work.draft.ageMode='days';history.checkpoint(work);assert.equal(storage.size,0);work.draft.ageDays=0;history.checkpoint(work);const first=storage.get(history.journalKey);assert.ok(first);work.mode='batch';history.checkpoint(work);assert.equal(storage.get(history.journalKey),first);work.draft.ageDays=1;history.checkpoint(work);assert.notEqual(storage.get(history.journalKey),first);
        const last=storage.get(history.journalKey);history.checkpoint(app.emptyWorkspace());assert.equal(storage.get(history.journalKey),last);
    }finally{if(previous===undefined)delete global.localStorage;else global.localStorage=previous;}
});


test('parallel unchanged saves serialize and restored durable content does not create a new version',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
    const writes=await Promise.all([history.save(work,'automatic'),history.save(work,'manual',true),history.save(work,'beforeUpdate',true)]);
    assert.equal(writes.filter(Boolean).length,1);assert.equal(store.records.sessions.length,1);
    const restored=structuredClone(work);restored.single.child.id='child_restored';restored.single.result.id='result_restored';restored.single.result.childId='child_restored';
    await history.resumeSaved(restored);assert.equal(await history.save(restored,'manual',true),null);
    restored.draft.name='FICTIF-EDIT';assert.ok(await history.save(restored,'automatic'));assert.equal(store.records.sessions.length,2);
    assert.equal(store.records.sessions[0].metadata.workspace.single.child.id,work.single.child.id);
});

test('draft typing and tab hiding update one recovery journal without archiving intermediate states',async t=>{
    const storage=new Map(),previous=global.localStorage;
    global.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
    t.after(()=>{global.localStorage=previous;});
    const records=new MemoryHistory(),history=new HistoryManager(records),work=workspace(engine.calculate(example()));
    const ui=Object.assign(Object.create(WorkspaceApp.prototype),{state:work,history,readForms(){},updateSaveStatus(){}});
    await history.save(work,'calculated');
    const original=work.draft.weight;
    work.draft.weight='8600';ui.scheduleSave();ui.persistDraft();
    work.draft.weight='8700';ui.scheduleSave();
    assert.equal(storage.size,1);
    assert.equal(JSON.parse(storage.get(history.journalKey)).metadata.workspace.draft.weight,'8700');
    assert.equal(records.records.sessions.length,1);
    work.draft.weight=original;ui.persistDraft();
    assert.equal(storage.size,0);
    assert.equal(records.records.sessions.length,1);
    work.draft.weight='8750';ui.scheduleSave();
    assert.ok(await history.save(work,'beforeUpdate',true));
    assert.equal(records.records.sessions.length,2);
});

test('equivalent recalculation keeps the original calculation timestamp and real changes remain distinct',()=>{
    const before=engine.calculate(example());
    const onceMore=engine.calculate({...before.child,weight:'8,5',weightUnit:'kg'});
    assert.notEqual(before.result.id,onceMore.result.id);
    assert.equal(WorkspaceApp.retainCalculation(before,onceMore),before);
    const changed=engine.calculate({...before.child,weight:8600});
    assert.equal(WorkspaceApp.retainCalculation(before,changed),changed);
    const imported=structuredClone(before);imported.result.imported=true;
    assert.equal(WorkspaceApp.retainCalculation(imported,onceMore),onceMore);
});

 test('hidden result form is not reread as changed work after restoring a durable snapshot',async t=>{
 const original=global.document;t.after(()=>{global.document=original;});
 const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:work,page:'single',history});
 await history.resumeSaved(work);const before=JSON.stringify(work);
 global.document={getElementById:id=>id==='single-form'?{closest:selector=>selector==='[hidden]'?{}:null}:null};
 app.readForms();assert.equal(JSON.stringify(work),before);assert.equal(await history.save(work,'automatic'),null);
 assert.equal(store.records.sessions.length,0);
 });

test('numeric draft controls restored as strings do not create a duplicate archive',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
    work.batchDraft={name:'FICTIF-DRAFT',weight:8500,height:77.5,ageYears:2,ageMonths:0,muac:120};
    await history.resumeSaved(work);
    const restored=HistoryManager.clone(work);
    for(const k of ['weight','height','ageYears','ageMonths','muac'])restored.batchDraft[k]=String(restored.batchDraft[k]);
    assert.equal(HistoryManager.signature(work),HistoryManager.signature(restored));
    assert.equal(await history.save(restored,'automatic'),null);
    restored.batchDraft.muac='121';assert.ok(await history.save(restored,'automatic'));
    assert.equal(store.records.sessions.length,1);
});

test('equivalent measurement units do not create a new version but a changed quantity does',async()=>{
    const store=new MemoryHistory(),history=new HistoryManager(store),work=workspace(engine.calculate(example()));
    work.draft={name:'FICTIF-UNIT',weight:'12710',weightUnit:'g',height:'77,5',heightUnit:'cm'};
    assert.ok(await history.save(work,'automatic'));
    const formatted=structuredClone(work);
    Object.assign(formatted.draft,{weight:'12,71',weightUnit:'kg',height:'٠٫٧٧٥',heightUnit:'m'});
    assert.equal(await history.save(formatted,'manual',true),null);
    formatted.draft.height='0.776';
    assert.ok(await history.save(formatted,'automatic'));
    formatted.draft.height='unfinished';
    const signature=HistoryManager.signature(formatted);
    formatted.draft.heightUnit='cm';
    assert.notEqual(HistoryManager.signature(formatted),signature);
    assert.equal(store.records.sessions.length,2);
});

test('detected updates are persistent, non-dismissible and keep Settings actions in all languages',()=>{
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language:'fr',theme:'light',growthProfile:'who'},pendingUpdate:{severity:'normal'}});
 for(const language of ['fr','en','ar']){
  app.prefs.language=language;assert.ok(app.updateHTML().includes(translations[language].updateDetected));assert.ok(!app.updateHTML().includes('dismiss-update-notice'));assert.ok(app.updateHTML().includes('update-toast'));
  app.offlineRegistration={active:{},installing:{state:'installing'}};assert.ok(app.updateHTML().includes(translations[language].updateDownloading));
  app.offlineRegistration={waiting:{}};assert.ok(app.updateHTML().includes(translations[language].updateReady));assert.ok(app.settingsHTML().includes('data-action="apply-update"'));
  app.updateError='updateFailedHelp';assert.ok(app.updateHTML().includes(translations[language].updateFailed));assert.ok(app.settingsHTML().includes('data-action="check-update"'));
  app.updateError=null;app.offlineRegistration=null;
 }
});
test('pending release metadata survives restart and is removed only for the loaded target revision',t=>{
 const oldDoc=global.document,oldStorage=global.localStorage,values=new Map(),from='a'.repeat(64),target='b'.repeat(64);let current=from;
 global.document={querySelector:()=>({content:current})};global.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 t.after(()=>{global.document=oldDoc;global.localStorage=oldStorage;});
 const app=Object.create(WorkspaceApp.prototype);app.rememberPendingUpdate({revision:target,version:'5.15.0',updateSeverity:'important'});const restarted=Object.create(WorkspaceApp.prototype);restarted.restorePendingUpdate();assert.equal(restarted.pendingUpdate.target,target);assert.equal(restarted.pendingUpdate.severity,'important');
 current=target;const updated=Object.create(WorkspaceApp.prototype);updated.restorePendingUpdate();assert.equal(updated.pendingUpdate,undefined);assert.equal(values.size,0);
});
test('reference help keeps all fourteen sources and verification metadata without backup search in every language',()=>{
 for(const language of ['fr','en','ar']){
  const app=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language},engine,manifest:{referenceVersion:'test-version',sha256:'test-sha'}});
  const html=app.referencesHTML();assert.ok(!html.includes('id="reference-search"'));assert.ok(html.includes('quick-guide-grid'));assert.equal((html.match(/class="source-group"/g)||[]).length,4);assert.equal((html.match(/target="_blank"/g)||[]).length,14);assert.ok(html.includes('test-sha'));assert.ok(html.includes('reference-integrity'));
 }
});

test('about dialog includes the real application version in all languages and mobile status retains retry guidance',()=>{
    const previous=global.document,dialog={dataset:{},classList:{add(){},remove(){}},showModal(){}},wide={},mobile={};
    global.document={getElementById:id=>id==='header-dialog'?dialog:null,querySelectorAll:s=>s==='[data-mobile-offline-status]'?[mobile]:[wide]};
    try{
        for(const language of ['fr','en','ar']){
            const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations,offlineState:'offlineFailed',closeInfo(){},closeChoice(){},toolButton(){return '';},updateInstallStatus(){}});
            app.showInfo('appInfo','app-info-button');
            assert.ok(dialog.innerHTML.includes(translations[language].appVersionLabel+' : v'+WorkspaceApp.version));
            assert.ok(dialog.innerHTML.includes(translations[language].aboutShort));
            app.updateOfflineStatus();
            assert.equal(wide.textContent,translations[language].offlineFailed);
            assert.equal(mobile.textContent,translations[language].mobileOfflineFailed);
            app.offlineState='offlineUpdate';app.updateOfflineStatus();
            assert.equal(mobile.textContent,translations[language].offlineUpdate);
        }
    }finally{if(previous===undefined)delete global.document;else global.document=previous;}
});


test('floating mobile navigation relocates work actions and keeps navigation and status available without a close button',()=>{
    const previous=global.document,dialog={dataset:{},classList:{add(){},remove(){}},showModal(){this.open=true;},querySelector(){return null;}},opener={setAttribute(){}};
    global.document={getElementById:id=>id==='header-dialog'?dialog:id==='menu-button'?opener:null};
    try{
        for(const language of ['fr','en','ar'])for(const page of ['single','batch','history','references','collaboration','settings']){
            const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language},translations,page,closeInfo(){},closeChoice(){},updateConnection(){},updateSaveStatus(){},icon(){return ''; }});
            app.openHeaderPanel('menu');
            assert.equal(dialog.dataset.opener,'menu-button');
            assert.equal((dialog.innerHTML.match(/data-action="header-page"/g)||[]).length,6);
            assert.equal((dialog.innerHTML.match(/data-value="collaboration"/g)||[]).length,1);
            assert.ok(dialog.innerHTML.indexOf('data-value="collaboration"')<dialog.innerHTML.indexOf('data-value="settings"'));
            assert.equal((dialog.innerHTML.match(/aria-current="page"/g)||[]).length,1);
            assert.ok(!dialog.innerHTML.includes('data-action="close-header"'));
            assert.ok(dialog.innerHTML.includes('id="menu-connection"'));
            assert.ok(!dialog.innerHTML.includes('mobile-menu-context'));
            assert.ok(dialog.innerHTML.includes('id="header-dialog-title" class="sr-only"'));
            const work=['single','batch'].includes(page);
            assert.equal(dialog.innerHTML.includes('data-save-state'),work);
            assert.equal(dialog.innerHTML.includes('data-action="new"'),work);
            assert.equal(dialog.innerHTML.includes('data-history-pane="versions"'),work);
            if(work)assert.ok(dialog.innerHTML.indexOf('data-action="new"')<dialog.innerHTML.indexOf('data-history-pane="versions"'));
        }
    }finally{if(previous===undefined)delete global.document;else global.document=previous;}
});


test('floating menu anchors stay inside the viewport and switch direction based on available space',()=>{
    const view={left:0,top:0,width:360,height:800};
    const b=WorkspaceApp.floatingBounds(view,44,60);
    assert.deepEqual(b,{left:8,top:8,right:308,bottom:688});
    assert.deepEqual(WorkspaceApp.floatingAnchor(b,{side:'right',ratio:1}),{x:308,y:688});
    assert.deepEqual(WorkspaceApp.floatingSnap(b,220,999),{side:'right',ratio:1});
    assert.deepEqual(WorkspaceApp.floatingSnap(b,8,-10),{side:'left',ratio:0});
    for(const side of ['left','right'])for(const ratio of [0,0.45,1]){
        const {x,y}=WorkspaceApp.floatingAnchor(b,{side,ratio});
        const a={left:x,right:x+44,top:y,bottom:y+44,width:44};
        const m=WorkspaceApp.floatingDialogLayout(view,a,340,355);
        assert.ok(m.x>=8&&m.x+340<=352);
        assert.ok(m.y>=8&&m.y+Math.min(355,m.maxHeight)<=792);
        if(ratio===0)assert.equal(m.direction,'down');
        if(ratio===1)assert.equal(m.direction,'up');
        assert.ok(m.direction==='down'?m.y>=a.bottom:m.y+Math.min(355,m.maxHeight)<=a.top);
    }
    const short={left:12,top:30,width:320,height:280};
    const bounds=WorkspaceApp.floatingBounds(short,44,70);
    const point=WorkspaceApp.floatingAnchor(bounds,{side:'right',ratio:1});
    const m=WorkspaceApp.floatingDialogLayout(short,{left:point.x,right:point.x+44,top:point.y,bottom:point.y+44,width:44},300,355);
    assert.ok(m.maxHeight<355);assert.ok(m.x>=20&&m.x+300<=324);assert.ok(m.y>=38);
});


test('first visit defaults to English and light irrespective of device and preserves saved preferences',()=>{
    const {ReleaseGuard}=require('../../src/js/workspace-bootstrap.js');
    for(const [saved,legacy,languages,language,expected] of [
        ['ar','fr',['en-US'],'en-US','ar'],
        [null,'fr',['en-US'],'en-US','fr'],
        [null,null,['ar-NE','fr-FR'],'ar-NE','en'],
        [null,null,['en-GB'],'en-GB','en'],
        [null,null,['de-DE','en-US'],'de-DE','en'],
        ['invalid',null,['es-ES'],'es-ES','en'],
        [null,null,[],'fr-NE','en'],
        [null,null,[],'','en']
    ])assert.equal(ReleaseGuard.preferredLanguage(saved,legacy,languages,language),expected);
    for(const [saved,expected] of [[null,'light'],[undefined,'light'],['invalid','light'],['dark','dark'],['system','system'],['light','light']])assert.equal(ReleaseGuard.preferredTheme(saved),expected);
});
test('floating menu defaults to upper right and retains saved device position',()=>{
    const previous=global.localStorage;
    try{
        for(const language of ['fr','en','ar']){
            global.localStorage={getItem:()=>null};
            const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language}});
            assert.deepEqual(app.floatingPosition(),{side:'right',ratio:0});
            global.localStorage={getItem:()=>JSON.stringify({side:'left',ratio:.72})};
            delete app.floatingMenuPosition;
            assert.deepEqual(app.floatingPosition(),{side:'left',ratio:.72});
        }
    }finally{if(previous===undefined)delete global.localStorage;else global.localStorage=previous;}
});


test('contextual tour routes differ by device, are translated, and stay within the viewport',()=>{
    const tr=json('src/data/interface-translations.json');
    const desktop=WorkspaceApp.contextTourRoute(false),mobile=WorkspaceApp.contextTourRoute(true);
    assert.ok(desktop.length>45&&mobile.length>45);
    assert.ok(desktop.some(s=>s.target==='#sidebar-button')&&!mobile.some(s=>s.target==='#sidebar-button'));
    assert.ok(mobile.some(s=>s.target==='#menu-button')&&!desktop.some(s=>s.target==='#menu-button'));
    assert.ok(mobile.some(s=>s.mode==='mobile-moved')&&mobile.some(s=>s.mode==='mobile-dock'));
    assert.ok(!desktop.some(s=>s.mode==='mobile-moved'||s.mode==='mobile-dock'));
    for(const s of WorkspaceApp.contextTourSteps)for(const l of ['fr','en','ar']){
        assert.ok(tr[l][s.key+'Title']&&tr[l][s.key+'Text']&&tr[l]['tourCh'+s.chapter]);
    }
    for(const [w,h] of [[320,568],[360,800],[1440,900]])for(const y of [5,h/2,h-50]){
        const p=WorkspaceApp.contextTourPlacement({width:w,height:h},{left:8,right:52,top:y,bottom:y+44,width:44,height:44},Math.min(320,w-16),220);
        assert.ok(p.x>=8&&p.y>=8&&p.x+Math.min(320,w-16)<=w-8&&p.y+220<=h-8);
    }
});
test('contextual demo uses separate fictitious records without storage or clinical workspace mutations',()=>{
    globalThis.LotAnalysis=LotAnalysis;
    globalThis.GrowthChart=require('../../src/js/components/growth-chart.js').GrowthChart;
    globalThis.CSVManager=CSVManager;
    const engine=new GrowthEngine(json('src/data/who-official.json'),json('src/data/who-2007.json'),json('src/data/who-additional.json'),json('src/data/cdc-growth.json'));
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr',theme:'system',dateFormat:'auto',timeZone:'system'},translations:json('src/data/interface-translations.json'),engine,manifest:json('src/data/who-manifest.json'),olderManifest:json('src/data/who-2007-manifest.json'),cdcManifest:json('src/data/cdc-growth-manifest.json'),state:{draft:{name:'PRIVATE'},batch:[]},history:{},offlineState:'offlineReady'});
    const before=JSON.stringify(app.state);
    for(const l of ['fr','en','ar']){
        const demo=app.contextTourDemo(l);
        assert.notEqual(demo.state,app.state);assert.notEqual(demo.history,app.history);assert.equal(demo.storage,undefined);
        assert.equal(demo.state.batch.length,10);assert.ok(demo.tourExample.result);
        for(const page of ['single','batch','history','settings','references']){
            demo.page=page;demo.batchPane='statistics';demo.historyPane='versions';
            const html=demo.workspaceHTML();assert.ok(html.includes('id="main-nav"'));assert.ok(!html.includes('PRIVATE'));
        }
    }
    assert.equal(JSON.stringify(app.state),before);
});

test('contextual tour controls advance desktop and mobile and persist only chosen interface preferences',()=>{
    const tr=json('src/data/interface-translations.json');
    const names=['document','matchMedia','localStorage','ResizeObserver'],old=names.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
    const run=(width,firstKey,startAt='Welcome')=>{
        const eventNode=()=>({events:{},dataset:{},style:{},setAttribute(){},addEventListener(k,fn){this.events[k]=fn;},removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k];},fire(k,e={}){this.events[k]?.(e);}});
        const focus={focus(){}},tip=Object.assign(eventNode(),{offsetWidth:300,offsetHeight:220,classList:{toggle(){}},contains:()=>true,querySelector:()=>focus});
        const spot=eventNode(),arrow=eventNode(),shield=eventNode(),choice=Object.assign(eventNode(),{innerHTML:''});
        const overlay={'#tour-tip':tip,'#tour-spot':spot,'#tour-spot-extra':eventNode(),'#tour-hole':eventNode(),'#tour-hole-extra':eventNode(),'#tour-arrow':arrow,'#tour-shield':shield};
        const dialog=Object.assign(eventNode(),{querySelector:k=>overlay[k],prepend(){},showModal(){this.open=true;},close(){this.open=false;},remove(){}});
        const demoDoc={documentElement:{clientWidth:width,clientHeight:800,dataset:{}},getElementById:k=>k==='tour-demo-choice'?choice:null};
        const view=Object.assign(eventNode(),{scrollTo(){}});
        const frame=Object.assign(eventNode(),{clientWidth:width,contentDocument:demoDoc,contentWindow:view});
        const media=Object.assign(eventNode(),{matches:false});
        const saved=[];
        Object.assign(globalThis,{document:{activeElement:{isConnected:true,focus(){}},querySelector:()=>null,createElement:k=>k==='dialog'?dialog:frame,body:{append(){}}},matchMedia:()=>media,localStorage:{setItem:(k,v)=>saved.push([k,v])},ResizeObserver:undefined});
        const clinical={draft:{name:'PRIVATE'},batch:[]};
        let persisted=0,rendered=0;
        const app=Object.assign(Object.create(WorkspaceApp.prototype),{
            prefs:{language:'fr',theme:'system'},state:clinical,t:k=>tr.fr[k]||k,
            contextTourDemo(language){return {prefs:{language},esc:s=>s,t:k=>tr[language][k]||k,number:n=>String(n),contextTourRender(_demo,step){return step.target?{getBoundingClientRect:()=>({left:8,right:52,top:8,bottom:52,width:44,height:44}),scrollIntoView(){}}:null;}};},
            readForms(){},persistPreferences(){persisted++;},applyPreferences(){},render(){rendered++;}
        });
        app.startContextTour();frame.fire('load');
        assert.ok(dialog.open&&app.contextTourActive);
        assert.ok(tip.innerHTML.includes(tr.fr.tour0Title));
        assert.ok(!frame.srcdoc.includes('id="tour-tip"'));
        const click=cmd=>dialog.fire('click',{target:{closest:()=>({dataset:{tour:cmd}})},preventDefault(){},stopPropagation(){}});
        const select=(name,value)=>dialog.fire('change',{target:{value,matches:k=>k==='[data-tour-'+name+']'}});
        const configHidden=()=>tip.innerHTML.includes('aria-label="'+(dialog.lang==='ar'?tr.ar.tourConfiguration:tr.fr.tourConfiguration)+'" hidden');
        assert.ok(!configHidden());assert.ok(tip.innerHTML.includes(tr.fr.tourStartChapter));
        if(startAt!=='Welcome'){select('chapter',startAt);assert.ok(tip.innerHTML.includes(tr.fr.tour0Title));assert.ok(tip.innerHTML.includes('value="'+startAt+'" selected'));}
        click('next');assert.ok(tip.innerHTML.includes(tr.fr[firstKey+'Title']));assert.ok(configHidden());
        assert.ok(tip.innerHTML.includes('data-tour-config-toggle'));
        select('theme','dark');assert.equal(dialog.dataset.theme,'light');
        click('configure');assert.ok(!configHidden());
        select('theme','dark');assert.equal(dialog.dataset.theme,'dark');assert.equal(demoDoc.documentElement.dataset.theme,'dark');
        assert.ok(tip.innerHTML.includes(tr.fr[firstKey+'Title']));assert.equal(app.prefs.theme,'system');assert.equal(persisted,0);
        select('language','ar');assert.equal(dialog.dir,'rtl');assert.ok(tip.innerHTML.includes(tr.ar[firstKey+'Title']));
        select('theme','system');media.matches=true;media.fire('change');assert.equal(dialog.dataset.theme,'dark');
        select('theme','light');assert.equal(dialog.dataset.theme,'light');
        click('configure');assert.ok(configHidden());
        click('configure');select('chapter','Welcome');assert.ok(configHidden());assert.ok(tip.innerHTML.includes(tr.ar.tour0Title));
        click('next');assert.ok(configHidden());
        click('prev');assert.ok(tip.innerHTML.includes(tr.ar.tour0Title));assert.ok(configHidden());click('skip');
        assert.equal(app.prefs.theme,'light');assert.equal(app.prefs.language,'ar');assert.equal(persisted,1);assert.equal(rendered,1);
        assert.equal(app.state,clinical);assert.equal(app.state.draft.name,'PRIVATE');assert.equal(app.contextTourActive,false);
        assert.equal(saved.length,1);assert.equal(media.events.change,undefined);
    };
    try{run(1440,'tour1');run(390,'tour3');const start=WorkspaceApp.contextTourRoute(false).find(s=>s.chapter==='Batch');run(1440,start.key,'Batch');}finally{names.forEach((k,i)=>old[i]?Object.defineProperty(globalThis,k,old[i]):delete globalThis[k]);}
});

test('contextual tour highlights only real status children and separate dropdown rectangles',()=>{
    const nodes={connection:{id:'desktop-connection'},save:{id:'desktop-save'},mobileConnection:{id:'mobile-connection'},mobileSave:{id:'mobile-save'}};
    const selectors={'.workspace-status-line .connection-badge':nodes.connection,'.workspace-status-line [data-save-state]':nodes.save,'.mobile-menu-status .connection-badge':nodes.mobileConnection,'.mobile-menu-status [data-save-state]':nodes.mobileSave};
    const doc={querySelector:s=>selectors[s]||null};
    assert.deepEqual(WorkspaceApp.contextTourStatusTargets(doc,false),[nodes.connection,nodes.save]);
    assert.deepEqual(WorkspaceApp.contextTourStatusTargets(doc,true),[nodes.mobileConnection,nodes.mobileSave]);
    const field={left:240,top:400,right:840,bottom:438},popup={left:240,top:442,right:440,bottom:620};
    const holes=WorkspaceApp.contextTourHighlight([field,popup],1440,900);
    assert.equal(holes.length,2);
    const inside=(x,y)=>holes.some(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);
    assert.ok(inside(300,420)&&inside(300,500));assert.equal(inside(650,500),false);
    assert.ok(WorkspaceApp.contextTourBounds(holes).right>640);
    for(const [w,h] of [[320,568],[390,844],[1440,900]])for(const rtl of [false,true]){
        const rect={left:12,right:w-12,top:h*.45,bottom:h*.45+40,width:w-24};
        const p=WorkspaceApp.contextTourChoicePlacement(rect,w,h,220,rtl,260);
        assert.ok(p.left>=8&&p.left+p.width<=w-8);
        assert.ok(p.top>=8&&p.top+Math.min(p.maxHeight,220)<=h-8);
        assert.ok(p.top>=rect.bottom||p.top+Math.min(p.maxHeight,220)<=rect.top);
    }
});

test('workspace scope keeps legacy personal keys and isolates accounts, organizations and services',async()=>{
    const {StorageManager,WorkspaceScope}=require('../../src/js/services/storage-manager.js');
    const ids=[1,2,3,4].map(n=>'00000000-0000-4000-8000-00000000000'+n);
    const personal=WorkspaceScope.personal(),a=WorkspaceScope.organization(...ids.slice(0,3)),b=WorkspaceScope.organization(ids[0],ids[1],ids[3]),c=WorkspaceScope.organization(ids[3],ids[1],ids[2]),d=WorkspaceScope.organization(ids[0],ids[3],ids[2]);
    const raw=Object.create(null);Object.defineProperties(raw,{getItem:{value:k=>raw[k]??null},setItem:{value:(k,v)=>{raw[k]=String(v);}},removeItem:{value:k=>{delete raw[k];}}});
    const previous=global.localStorage;global.localStorage=raw;
    try{
        assert.ok(Object.isFrozen(a));assert.equal(personal.dbName,'ZScoreNiger-v5');assert.equal(new Set([personal,a,b,c,d].map(x=>x.dbName)).size,5);
        assert.throws(()=>WorkspaceScope.organization('bad',ids[1],ids[2]));
        assert.throws(()=>new StorageManager({kind:'personal'}));
        for(const [index,scope] of [personal,a,b,c,d].entries()){
            const store=new StorageManager(scope);await store.addArchive({sessions:[{id:'same',name:String(index)}],children:[],results:[],settings:[{key:'same',value:{importFingerprint:String(index)}}]});
            store.local.setItem('zscore-work-v5-same',String(index));
        }
        for(const [index,scope] of [personal,a,b,c,d].entries()){
            const store=new StorageManager(scope);assert.equal((await store.readArchive()).sessions[0].name,String(index));assert.deepEqual([...await store.importFingerprints()],[String(index)]);
            assert.equal(store.local.getItem('zscore-work-v5-same'),String(index));
            assert.equal(store.local.keys().filter(k=>k.startsWith('zscore-current-archive-')).length,1);
            assert.equal(TransferManager.stageName(scope.stagePrefix+ids[0],scope),true);
            for(const other of [personal,a,b,c,d].filter(x=>x!==scope))assert.equal(TransferManager.stageName(other.stagePrefix+ids[0],scope),false);
            assert.equal(TransferManager.remember(scope.stagePrefix+ids[0],scope),true);
            assert.equal(TransferManager.registry(scope).length,1);
        }
        assert.equal(raw['zscore-work-v5-same'],'0');assert.throws(()=>personal.local(raw).getItem(a.prefix+'zscore-work-v5-same'));
    }finally{global.localStorage=previous;}
});

test('queued save retains original history service when workspace changes',async()=>{
    let release;const gate=new Promise(r=>{release=r;}),writes=[];
    const a={save:async data=>{writes.push(['a',data]);return 'a';}},b={save:async data=>{writes.push(['b',data]);return 'b';}};
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{state:{draft:{name:'synthetic A'}},history:a,saving:gate,updateSaveStatus(){}});
    const pending=app.queueSave();app.history=b;app.state={draft:{name:'synthetic B'}};app.saveState='ready';release();
    assert.equal(await pending,'a');assert.deepEqual(writes,[['a',{draft:{name:'synthetic A'}}]]);assert.equal(app.saveState,'ready');
});

test('calendar input follows selected display format without changing the stored date',()=>{
    const iso='2026-11-30';
    for(const [format,visible] of [['iso','2026-11-30'],['dmy','30/11/2026'],['mdy','11/30/2026']]){
        assert.equal(WorkspaceApp.displayCalendarInput(iso,format),visible);
        assert.equal(WorkspaceApp.parseCalendarInput(visible,format),iso);
        assert.equal(WorkspaceApp.parseCalendarInput(visible.replace(/[-\/]/g,''),format),iso);
        assert.equal(WorkspaceApp.parseCalendarInput(iso,format),iso);
        assert.equal(WorkspaceApp.parseCalendarInput('',format),'');
    }
    assert.equal(WorkspaceApp.calendarInputFormat('fr','auto'),'dmy');
    assert.equal(WorkspaceApp.calendarInputFormat('en','auto'),'iso');
    assert.equal(WorkspaceApp.calendarInputFormat('ar','auto'),'iso');
    assert.equal(WorkspaceApp.calendarInputFormat('ar','mdy'),'mdy');
    assert.equal(WorkspaceApp.parseCalendarInput('01/02/2026','dmy'),'2026-02-01');
    assert.equal(WorkspaceApp.parseCalendarInput('01/02/2026','mdy'),'2026-01-02');
    assert.equal(WorkspaceApp.parseCalendarInput('٢٩/٠٢/٢٠٢٤','dmy'),'2024-02-29');
    assert.equal(WorkspaceApp.parseCalendarInput('29/02/2026','dmy'),'29/02/2026');
    assert.equal(WorkspaceApp.parseCalendarInput('31/11/2026','dmy'),'31/11/2026');
    assert.equal(WorkspaceApp.parseCalendarInput('30/','dmy'),'30/');
    assert.equal(WorkspaceApp.validCalendarInput('2026-02-29'),false);
    assert.equal(WorkspaceApp.validCalendarInput('2024-02-29'),true);
    const app=Object.assign(Object.create(WorkspaceApp.prototype),{prefs:{language:'fr',dateFormat:'dmy'}});
    assert.match(app.calendarInputAttrs(iso),/data-calendar-date="dmy"/);
    assert.match(app.calendarInputAttrs(iso),/value="30\/11\/2026"/);
    assert.equal(WorkspaceApp.readCalendarInput({value:'11/30/2026',dataset:{calendarDate:'mdy'}}),iso);
});


test('progressive CSV blocks preserve quoted fields, UTF-8, CRLF and source digests across byte boundaries',async()=>{
    const raw='\uFEFFname,ageDays,weight,height,gender,position,oedema\r\n"Éva ""A""",365,8500,75,F,L,n\r\n"Deux\nlignes",365,8500,75,M,L,n\r\n';
    const file=new Blob([raw]),read=async chunkBytes=>{const blocks=[];for await(const b of CSVManager.streamBlocks(file,{}, {chunkBytes,blockRows:1}))blocks.push(b);return blocks;};
    const a=await read(1),b=await read(31);
    assert.equal(a.length,2);
    assert.deepEqual(a.map(x=>x.sourceDigest),b.map(x=>x.sourceDigest));
    assert.equal(a[1].previousDigest,a[0].sourceDigest);
    assert.equal(a[0].entries[0].name,'Éva "A"');
    assert.equal(a[1].entries[0].name,'Deux\nlignes');
    assert.deepEqual(a.map(x=>[x.first,x.last]),[[1,1],[2,2]]);
    await assert.rejects(async()=>{for await(const x of CSVManager.streamBlocks(new Blob([raw+'"bad']))){}},/csvInvalid/);
});

test('progressive CSV exceeds the old total row cap without a full-file read',async()=>{
    const count=50001,row='365,8500,75,M,L,n\n',file=new Blob(['ageDays,weight,height,gender,position,oedema\n',row.repeat(count)]);
    let total=0,prior=null,max=0;
    const source={size:file.size,slice:(a,b)=>{assert.ok(b-a<=65536);return file.slice(a,b);}};
    for await(const b of CSVManager.streamBlocks(source)){
        assert.equal(b.first,total+1);assert.equal(b.last,b.first+b.entries.length-1);
        assert.equal(b.ordinal,Math.floor(total/500));
        if(prior)assert.equal(b.previousDigest,prior);
        prior=b.sourceDigest;total+=b.entries.length;max=Math.max(max,b.entries.length);
    }
    assert.equal(total,count);assert.ok(max<=500);
});


test('CSV staging resumes a verified prefix without replacing the original normalized rows',async()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const id='81000000-0000-4000-8000-000000000001';
    const file=new Blob(['ageDays,weight,height,gender,position,oedema\n','365,8500,75,M,L,n\n'.repeat(7)]);
    let job=null,blocks=new Map(),stop=false;
    const store={
        async begin(spec){if(job){assert.ok(PersonalCSVStage.sameSpec(job,spec),'source or config changed');return job;}job={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};},
        async append(jobId,b){assert.equal(jobId,id);if(b.ordinal<job.blocks){assert.ok(PersonalCSVStage.matchesBlock(blocks.get(b.ordinal),b));return;}job=PersonalCSVStage.next(job,b);blocks.set(b.ordinal,b);},
        async finish(jobId,s){assert.equal(jobId,id);job=PersonalCSVStage.finished(job,s);return job;}
    };
    await assert.rejects(CSVManager.stageFile(file,id,store,{cancelled:()=>stop,progress:n=>{if(n>=4)stop=true;}},{blockRows:2}),/csvCancelled/);
    assert.equal(job.rows,4);assert.equal(job.status,'staging');
    const before=blocks.get(0);stop=false;
    const complete=await CSVManager.stageFile(file,id,store,{}, {blockRows:2});
    assert.equal(complete.rows,7);assert.equal(complete.blocks,4);assert.equal(complete.status,'verified');assert.equal(blocks.get(0),before);
    await assert.rejects(CSVManager.stageFile(new Blob([await file.text(),'365,8501,75,M,L,n\n']),id,store,{}, {blockRows:2}),/source or config changed/);
    assert.throws(()=>PersonalCSVStage.finished(job,{blocks:4,rows:8,lastDigest:job.lastDigest}),/csvStageConflict/);
});


test('large staged CSV inspection uses bounded file slices and preserves header mapping',async()=>{
    const file=new Blob(['nom;ageDays;weight;height;gender;position;oedema\nÉva;365;8500;75;F;L;n\n','A;365;8500;75;F;L;n\n'.repeat(80000)]);
    const {info}=await CSVManager.inspectFile({size:file.size,slice:(a,b)=>{assert.ok(b-a<=65536);return file.slice(a,b);}});
    assert.equal(info.mapping.name,'nom');assert.equal(info.needsMapping,true);assert.equal(info.sample.length,3);
});
test('large staged CSV export emits one header and bounded blocks, rejects unfinished work',async()=>{
    const child=ClinicalEngine.normalize({ageMode:'days',ageDays:365,weight:8500,height:75,gender:'F',position:'L',oedema:'n'});
    const chunks=[],result={childId:child.id},job={status:'verified',blocks:2,rows:2,calculatedBlocks:2,calculatedRows:2};
    const store={job:async()=>job,readBlock:async()=>({entries:[child],results:[result]})};
    assert.equal(await CSVManager.writeStageCSV(store,'synthetic',{write:async b=>chunks.push(new TextDecoder().decode(b))}),2);
    assert.equal(chunks.length,3);assert.equal(chunks.join('').trim().split('\r\n').length,3);
    job.calculatedRows=1;await assert.rejects(CSVManager.writeStageCSV(store,'synthetic',{write:async()=>assert.fail()}),/csvStageConflict/);
});


test('progressive staged calculation preserves identities and completed results across resume',async()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const eng=new GrowthEngine(json('src/data/who-official.json'),json('src/data/who-2007.json'),json('src/data/who-additional.json'),json('src/data/cdc-growth.json'));
    const input=new Blob(['ageDays,weight,height,gender,position,oedema\n','365,8500,75,F,L,n\n'.repeat(5)]);
    let job=null,blocks=[],stop=false,calls=0;
    const store={
        async begin(spec){job={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};},
        async append(id,b){job=PersonalCSVStage.next(job,b);blocks.push(b);},
        async finish(id,s){job=PersonalCSVStage.finished(job,s);return job;},
        async beginCalculation(id,p){if(job.calculationProvenance&&job.calculationProvenance!==p)throw Error('csvStageConflict');job={...job,calculationProvenance:p,calculatedBlocks:job.calculatedBlocks||0,calculatedRows:job.calculatedRows||0};return job;},
        async readBlock(id,o){return blocks[o];},
        async saveCalculation(id,o,p,results){assert.equal(o,job.calculatedBlocks);blocks[o]={...blocks[o],results};job={...job,calculatedBlocks:o+1,calculatedRows:blocks[o].last};return job;},
        async job(){return job;}
    };
    await CSVManager.stageFile(input,'81000000-0000-4000-8000-000000000010',store,{extended:true},{blockRows:2});
    const calculate=o=>{calls++;return eng.calculate(o);};
    await assert.rejects(CSVManager.calculateStage(store,'synthetic','fixture',calculate,{cancelled:()=>stop,progress:n=>{if(n===2)stop=true;}}),/csvCancelled/);
    assert.equal(job.calculatedRows,2);assert.equal(calls,2);const prior=blocks[0].results;
    stop=false;await CSVManager.calculateStage(store,'synthetic','fixture',calculate);
    assert.equal(job.calculatedRows,5);assert.equal(calls,5);assert.equal(blocks[0].results,prior);
    for(const b of blocks)for(let i=0;i<b.entries.length;i++){assert.equal(b.results[i].childId,b.entries[i].id);assert.ok(Number.isFinite(b.results[i].weightForAge.zscore));}
    await assert.rejects(CSVManager.calculateStage(store,'synthetic','different',calculate),/csvStageConflict/);
});


test('staged CSV search indexes only scoped normalized identity prefixes with stable cursor coordinates',()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js'),job='81000000-0000-4000-8000-000000000010';
    const rows=PersonalCSVStage.lookupRows(job,{ordinal:3,entries:[{name:' Éva ',caseId:'TEST-001'},{name:'إبراهيم',caseId:'TEST-001'},{name:'',caseId:''}]});
    assert.equal(rows.length,4);assert.ok(rows.every(r=>r.jobId===job&&r.ordinal===3));
    assert.equal(rows.find(r=>r.field==='name'&&r.offset===0).key,'eva');
    assert.equal(rows.filter(r=>r.field==='caseId'&&r.key==='test-001').length,2);
    const cursor=[job,'name','eva',3,0];
    assert.deepEqual(PersonalCSVStage.searchRequest(job,'name','ÉV',cursor),{key:'ev',start:cursor,exclusive:true});
    assert.throws(()=>PersonalCSVStage.searchRequest(job,'caseId','test',cursor),/csvStageConflict/);
    assert.throws(()=>PersonalCSVStage.searchRequest(job,'name','',null),/csvInvalid/);
});


test('segmented large import archive preserves original observations/results, authenticates terminal and refuses truncated or wrong-password archives',async()=>{
    const {MassCSVArchive,PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const eng=new GrowthEngine(json('src/data/who-official.json'),json('src/data/who-2007.json'),json('src/data/who-additional.json'),json('src/data/cdc-growth.json'));
    const id='81000000-0000-4000-8000-000000000090',password='Synthetic-large-archive-123';
    const file=new Blob(['ageDays,weight,height,gender,position,oedema\n','365,8500,75,F,L,n\n'.repeat(3)]);
    let job=null,blocks=[];
    const src={async begin(spec){job={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};},async append(id,b){job=PersonalCSVStage.next(job,b);blocks.push(b);},async finish(id,s){job=PersonalCSVStage.finished(job,s);return job;},async job(){return job;},async readBlock(id,n){return blocks[n];}};
    await CSVManager.stageFile(file,id,src,{extended:true},{blockRows:2});
    blocks[0]={...blocks[0],results:blocks[0].entries.map(c=>eng.calculate(c).result)};
    job={...job,calculatedBlocks:1,calculatedRows:2,calculationProvenance:'synthetic-engine-v1'};
    const parts=[],meta=await MassCSVArchive.write(src,id,{write:async b=>parts.push(b)},password),archive=new Blob(parts);
    assert.equal(meta.rows,3);assert.equal(meta.calculatedRows,2);
    const target=()=>{let spec,tag,finished=false,saved=[];return {
        async beginRestore(m,t){if(spec){assert.deepEqual(m,spec);assert.equal(t,tag);}else{spec=m;tag=t;}},
        async appendRestore(id,b,d,t){assert.equal(t,tag);if(b.ordinal<saved.length){assert.equal(saved[b.ordinal].digest,d);assert.deepEqual(saved[b.ordinal].block,b);}else saved.push({block:b,digest:d});},
        async finishRestore(m,t){assert.deepEqual(m,spec);assert.equal(t,tag);assert.equal(saved.length,m.blocks);finished=true;return m;},
        get finished(){return finished;},get saved(){return saved;}
    };};
    const dst=target();
    await assert.rejects(MassCSVArchive.restore(dst,archive.slice(0,-8),password),/encryptedInvalid/);
    assert.equal(dst.finished,false);assert.equal(dst.saved.length,2);
    const recovered=await MassCSVArchive.restore(dst,archive,password);
    assert.deepEqual(recovered,meta);assert.equal(dst.finished,true);
    assert.deepEqual(dst.saved.map(v=>v.block.entries),blocks.map(b=>b.entries));
    assert.deepEqual(dst.saved[0].block.results,blocks[0].results);
    assert.equal(dst.saved[1].block.results,undefined);
    const wrong=target();await assert.rejects(MassCSVArchive.restore(wrong,archive,'Wrong-passphrase-123'),/encryptedAuthenticationFailed/);assert.equal(wrong.saved.length,0);
    const tampered=new Uint8Array(await archive.arrayBuffer());tampered[tampered.length-1]^=1;
    const bad=target();await assert.rejects(MassCSVArchive.restore(bad,new Blob([tampered]),password),/encryptedAuthenticationFailed/);assert.equal(bad.finished,false);
    const extra=target();await assert.rejects(MassCSVArchive.restore(extra,new Blob([archive,new Uint8Array([0])]),password),/encryptedInvalid/);assert.equal(extra.finished,false);
});


test('disaster-recovery harness accepts only isolated local synthetic database targets and encrypted output',()=>{
    const {options,pgArgs,pgEnv}=require('../scripts/qualify-disaster-recovery.cjs');
    const args=['--source-port','58331','--source-db','zscore_qualification_source','--target-port','58336','--target-db','zscore_qualification_recovery','--recipient','A'.repeat(40),'--out','synthetic.gpg'];
    const o=options(args);
    assert.deepEqual(pgArgs(o,'target'),['--host=127.0.0.1','--port=58336','--dbname=zscore_qualification_recovery','--no-password']);
    assert.equal(pgEnv().PGSERVICE,undefined);
    for(const [i,v] of [[1,'443'],[3,'postgres'],[5,'58331'],[7,'zscore_qualification_source'],[9,'short'],[11,'plain.sql']]){
        const changed=[...args];changed[i]=v;assert.throws(()=>options(changed));
    }
});


test('mass CSV offset resume validates complete source and skips normalized prefix, including UTF-8, CRLF and quoted multiline records',async()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;
    global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const store=await PersonalCSVStage.open(),id=crypto.randomUUID();
    const file=new Blob(['\uFEFFname,ageDays,weight,height,gender,position,oedema\r\n','"Éva 😀",365,8500,75,F,L,n\r\n','"Deux\r\nlignes",365,8500,75,F,L,n\r\n\r\n','أمل,365,8500,75,F,L,n\r\n','Dernier,365,8500,75,F,L,n']);
    let stop=false;
    try{
        await assert.rejects(CSVManager.stageFile(file,id,store,{cancelled:()=>stop,progress:n=>{if(n===2)stop=true;}},{blockRows:1,chunkBytes:1}),/csvCancelled/);
        const checkpoint=await store.resumeCheckpoint(id);assert.equal(checkpoint.rows,2);assert.equal(checkpoint.resumeLine,6);
        assert.match(await file.slice(checkpoint.resumeByte).text(),/^أمل,/);
        await assert.rejects(CSVManager.stageFile(new Blob([(await file.text()).replace('8500','8501')]),id,store,{}, {blockRows:1,chunkBytes:1}),/csvStageConflict/);
        await assert.rejects(CSVManager.stageFile(file,id,store,{growthProfile:'us'}, {blockRows:1,chunkBytes:1}),/csvStageConflict/);
        const prefix=await new Promise((resolve,reject)=>{const t=store.db.transaction('blocks'),r=t.objectStore('blocks').get([id,0]);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
        const original=CSVManager.child;let calls=0;CSVManager.child=function(...args){calls++;return original.apply(this,args);};
        try{const finished=await CSVManager.stageFile(file,id,store,{requireExisting:true},{blockRows:1,chunkBytes:7});assert.equal(finished.rows,4);assert.equal(calls,2);}
        finally{CSVManager.child=original;}
        assert.deepEqual(await store.readBlock(id,0),prefix);
        assert.equal((await store.readBlock(id,2)).entries[0].name,'أمل');
        const independent=[];for await(const b of CSVManager.streamBlocks(file,{}, {blockRows:1,chunkBytes:11}))independent.push(b);
        for(let i=0;i<4;i++)assert.equal((await store.readBlock(id,i)).sourceDigest,independent[i].sourceDigest);
        assert.equal(await store.resumeCheckpoint(id),null);
        await assert.rejects(store.abandon(id,await store.job(id)),/csvStageConflict/);
    }finally{store.close();global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});

test('mass CSV abandonment removes only an explicitly selected unchanged incomplete job and never a verified job',async()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const store=await PersonalCSVStage.open(),id=crypto.randomUUID(),other=crypto.randomUUID(),source=new Blob(['name,ageDays,weight,height,gender,position,oedema\n','Synthetic,365,8500,75,F,L,n\n'.repeat(5)]);
    let stopped=false;
    try{
        await CSVManager.stageFile(source,other,store,{}, {blockRows:1});
        await assert.rejects(CSVManager.stageFile(source,id,store,{cancelled:()=>stopped,progress:n=>{if(n===2)stopped=true;}},{blockRows:1}),/csvCancelled/);
        const job=await store.job(id);assert.equal(job.status,'staging');
        await assert.rejects(store.abandon(id,{...job,rows:1}),/csvStageConflict/);
        await assert.rejects(store.abandon(other,await store.job(other)),/csvStageConflict/);
        assert.equal(await store.abandon(id,job),true);assert.equal(await store.job(id),undefined);
        await assert.rejects(CSVManager.stageFile(source,id,store,{requireExisting:true},{blockRows:1}),/csvStageConflict/);
        const counts=await new Promise((resolve,reject)=>{const tx=store.db.transaction(['blocks','lookup']),range=IDBKeyRange.bound([id],[id,[]],false,true),a=tx.objectStore('blocks').count(range),b=tx.objectStore('lookup').count(range);tx.oncomplete=()=>resolve([a.result,b.result]);tx.onabort=()=>reject(tx.error);});
        assert.deepEqual(counts,[0,0]);assert.equal((await store.job(other)).rows,5);assert.equal((await store.readBlock(other,4)).entries[0].name,'Synthetic');
    }finally{store.close();global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});

test('mass CSV malformed final quoted record reports physical line and last confirmed checkpoint',async()=>{
    const {PersonalCSVStage}=require('../../src/js/services/csv-manager.js');
    const file=new Blob(['name,ageDays,weight,height,gender,position,oedema\r\n','"A\r\nB",365,8500,75,F,L,n\r\n','C,365,8500,75,F,L,n\r\n','"unfinished']);
    const id=crypto.randomUUID();let job;
    const store={async begin(spec){job={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};},async append(id,b){job=PersonalCSVStage.next(job,b);},async finish(){assert.fail('must not publish');}};
    await assert.rejects(CSVManager.stageFile(file,id,store,{}, {blockRows:1,chunkBytes:1}),e=>e.message==='csvInvalid'&&e.csvLine===5&&e.csvCheckpoint===1);
});

test('mass archive duplicate identities produce a distinct error and rollback the entire conflicting block',async()=>{
    const {PersonalCSVStage,MassCSVArchive}=require('../../src/js/services/csv-manager.js');
    const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
    const oldDB=global.indexedDB,oldRange=global.IDBKeyRange;global.indexedDB=indexedDB;global.IDBKeyRange=IDBKeyRange;
    const store=await PersonalCSVStage.open(),id=crypto.randomUUID(),source=new Blob(['name,ageDays,weight,height,gender,position,oedema\n','Synthetic,365,8500,75,F,L,n\n'.repeat(2)]);
    let job,blocks=[];
    const src={async begin(spec){job={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};},async append(id,b){job=PersonalCSVStage.next(job,b);blocks.push(b);},async finish(id,s){job=PersonalCSVStage.finished(job,s);return job;}};
    try{
        await CSVManager.stageFile(source,id,src,{}, {blockRows:1});
        const meta=MassCSVArchive.metadata(job),tag='a'.repeat(64);
        await store.beginRestore(meta,tag);
        const first={...blocks[0]},second={...blocks[1],entries:[blocks[0].entries[0]]};
        await store.appendRestore(id,first,'b'.repeat(64),tag);
        await assert.rejects(store.appendRestore(id,second,'c'.repeat(64),tag),/csvStageIdentityCollision/);
        const partial=await store.job(id);assert.equal(partial.rows,1);assert.equal(partial.status,'restoring');
        assert.equal(await store.abandon(id,partial),true);assert.equal(await store.job(id),undefined);
    }finally{store.close();global.indexedDB=oldDB;global.IDBKeyRange=oldRange;}
});

test('release metadata detects a same-version revision before worker download and persists it without trusting malformed metadata',async t=>{
 const originalDoc=global.document,originalStorage=global.localStorage,originalFetch=global.fetch,originalNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
 const from='a'.repeat(64),target='b'.repeat(64),values=new Map();let meta={format:1,version:'5.15.0',revision:target,id:'c'.repeat(64),updateSeverity:'normal'};
 global.document={baseURI:'https://example.invalid/',querySelector:()=>({content:from})};global.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 Object.defineProperty(global,'navigator',{configurable:true,value:{onLine:true,serviceWorker:{}}});
 global.fetch=async(url,opts)=>{assert.equal(String(url),'https://example.invalid/release-manifest.json');assert.equal(opts.cache,'no-store');return {ok:true,json:async()=>meta};};
 t.after(()=>{global.document=originalDoc;global.localStorage=originalStorage;global.fetch=originalFetch;if(originalNavigator)Object.defineProperty(global,'navigator',originalNavigator);else delete global.navigator;});
 const app=Object.assign(Object.create(WorkspaceApp.prototype),{updateUpdateStatus(){},offlineRegistration:{active:{}}});
 await app.inspectPublishedRelease();assert.equal(app.pendingUpdate.target,target);assert.equal(app.updateNoticeState().stage,'detected');assert.equal(app.updateNoticeState().available,false);
 navigator.onLine=false;assert.equal(app.updateNoticeState().stage,'offline');assert.ok(values.size);
 navigator.onLine=true;meta={...meta,revision:'invalid'};await app.inspectPublishedRelease();assert.equal(app.pendingUpdate.target,target);
 meta={...meta,revision:from};await app.inspectPublishedRelease();assert.equal(app.pendingUpdate,null);assert.equal(values.size,0);
});

test('R0.138 history navigation displays the destination before IndexedDB finishes and ignores an obsolete destination',async()=>{const calls=[];let resolve;const app=Object.assign(Object.create(WorkspaceApp.prototype),{history:{catalog:()=>new Promise(r=>{resolve=r;})},render(focus){calls.push(['render',this.page,this.historyCatalogLoading,focus]);},renderHistoryList(){calls.push(['list',this.page,this.historyCatalogLoading]);}});const pending=app.openHistoryPage('versions','main');assert.deepEqual(calls,[['render','history',true,'main']]);app.page='single';resolve([{id:'old'}]);await pending;assert.equal(app.sessions,undefined);assert.equal(app.historyCatalogLoading,false);assert.equal(calls.length,1);const fresh=app.openHistoryPage('backup');resolve([{id:'new'}]);await fresh;assert.equal(app.sessions[0].id,'new');assert.deepEqual(calls.at(-1),['list','history',false]);});
test('R0.138 loading skeleton uses localized status without claiming a percentage',()=>{for(const language of ['fr','en','ar']){const app=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language}});const html=app.loadingSkeletonHTML();assert.ok(html.includes(translations[language].uiLoadingSection));assert.ok(html.includes('role="status"'));assert.ok(html.includes('aria-hidden="true"'));assert.ok(!html.includes('%'));}});

test('R0.138 identical in-flight local follow-up reads coalesce, but never persist after completion or cross entry identity',async()=>{const entry={child:{caseId:'fixture',gender:'F',birthDate:''}},other={child:{...entry.child}};let calls=0;const releases=[];const app=Object.assign(Object.create(WorkspaceApp.prototype),{history:{caseVisits(){calls++;return new Promise(r=>releases.push(r));}},saving:Promise.resolve()});const x=app.pendingFollowupRead(entry),y=app.pendingFollowupRead(entry),z=app.pendingFollowupRead(other);assert.equal(x,y);assert.notEqual(x,z);await Promise.resolve();assert.equal(calls,2);releases[0]({entries:[]});releases[1]({entries:[]});await Promise.all([x,z]);assert.equal(app.followupRead,null);const fresh=app.pendingFollowupRead(entry);await Promise.resolve();assert.equal(calls,3);releases[2]({entries:[]});await fresh;});

test('R0.139 local history reads coalesce only while pending in the same history and save chain',async()=>{let calls=0;const releases=[];const history={catalog(){calls++;return new Promise(r=>releases.push(r));}};const app=Object.assign(Object.create(WorkspaceApp.prototype),{history,saving:Promise.resolve()});const a=app.pendingHistoryCatalog(),b=app.pendingHistoryCatalog();assert.equal(a,b);assert.equal(calls,1);app.saving=Promise.resolve();const c=app.pendingHistoryCatalog();assert.notEqual(c,a);assert.equal(calls,2);releases[0]([]);releases[1]([]);await Promise.all([a,c]);assert.equal(app.historyCatalogFlight,null);});
test('R0.139 loading shapes are distinct and never advertise synthetic clinical values',()=>{const app=Object.assign(Object.create(WorkspaceApp.prototype),{translations,prefs:{language:'fr'}});assert.match(app.loadingSkeletonHTML('table'),/zs-skeleton-table-local/);assert.match(app.loadingSkeletonHTML('chart'),/zs-skeleton-chart/);assert.match(app.loadingSkeletonHTML(),/zs-skeleton-lines/);});

test('Fenton visit picker is informative only and cannot enter calculations or preferences',()=>{const {GrowthProfile}=require('../../src/js/services/growth-profile.js'),a=Object.assign(Object.create(WorkspaceApp.prototype),{activeChoice:{selectId:'single-growthProfile'},prefs:{growthProfile:'who'},state:{draft:{growthProfile:'who'},batchDraft:{growthProfile:'intergrowth'}},closeChoice(focus){assert.equal(focus,true);this.closed=true;},toast(key){this.notice=key;}});const before=JSON.stringify(a.state);a.chooseValue('fenton-unavailable');assert.equal(a.notice,'fentonNotActivated');assert.equal(a.closed,true);assert.equal(JSON.stringify(a.state),before);assert.equal(a.prefs.growthProfile,'who');a.activeChoice={selectId:'batch-growthProfile'};a.chooseValue('fenton-unavailable');assert.equal(JSON.stringify(a.state),before);assert.throws(()=>GrowthProfile.read({growthProfile:'fenton'}),/growthProfileInvalid/);assert.throws(()=>GrowthProfile.read({growthProfile:'fenton-unavailable'}),/growthProfileInvalid/);const text=fs.readFileSync(path.join(__dirname,'../../src/js/workspace-app.js'),'utf8');assert.ok(text.includes("options.push({value:'fenton-unavailable'"));const translations=json('src/data/interface-translations.json');for(const lang of ['fr','en','ar'])assert.ok(translations[lang].fentonNotActivated&&translations[lang].profileFentonUnavailable);});

test('bounded numeric formatting preserves FR EN AR output, fallback precision and invalid values',()=>{
    const app=Object.create(WorkspaceApp.prototype);
    for(const language of ['fr','en','ar','en-US'])for(const digits of [0,1,2,3,4,5,6,7]){
        app.prefs={language};
        const options={minimumFractionDigits:digits,maximumFractionDigits:digits};
        for(const value of [0,-0,0.005,-0.005,1234.5678,-99999.9999,1e20,1e-9,Number.MAX_SAFE_INTEGER,NaN,Infinity,-Infinity,null,undefined,'','42.125','bad',false,true]){
            const expected=value===null||value===undefined||value===''||!Number.isFinite(Number(value))?'—':Number(value).toLocaleString(language,options);
            assert.equal(app.number(value,digits),expected);
            if(Number.isFinite(value))for(const flexible of [false,true]){
                const formatOptions=flexible?{maximumFractionDigits:digits}:options;
                assert.equal(PDFManager.numberFormatter(language,digits,flexible).format(value),new Intl.NumberFormat(language,formatOptions).format(value));
            }
        }
    }
    assert.equal(PDFManager.numberFormatter('ar',2),PDFManager.numberFormatter('ar',2));
    assert.ok(PDFManager.numberFormats.size<=42);
    assert.ok(WorkspaceApp.numberFormats.size<=21);
    assert.throws(()=>app.number(1,-1),RangeError);
    assert.throws(()=>PDFManager.numberFormatter('fr',-1),RangeError);
});
