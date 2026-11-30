'use strict';
// Read-only provenance and notice checks. A green result does not grant publication rights.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname, '../..');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const vendorFiles=['jspdf-4.2.1.umd.min.js','jspdf-4.2.1.umd.min.js.LICENSE.txt','autotable-5.0.8.min.js','autotable-5.0.8.min.js.LICENSE.txt','Amiri-Regular.ttf','Amiri-Bold.ttf','OFL.txt','METADATA.pb'].map(file=>'vendor/pdf/'+file);
function auditLicenses(options={}){
    const read=options.readFile??(file=>fs.readFileSync(path.join(root,file)));
    const json=file=>JSON.parse(read(file).toString('utf8'));
    const provenance=json('src/vendor/pdf/provenance.json'),offline=json('tools/scripts/offline-assets.json');
    const inventory=[];
    function verify(file,expected,published=true){
        const bytes=read(file),actual=sha(bytes);
        if(bytes.length!==expected.bytes||actual!==expected.sha256)throw new Error('Changed pinned resource: '+file);
        if(published&&!offline.includes(file.replace(/^src\//,'')))throw new Error('Missing distributed notice/resource: '+file);
        const item={file,bytes:bytes.length,sha256:actual,published};inventory.push(item);return item;
    }
    if(!Array.isArray(provenance.selected)||provenance.selected.length!==vendorFiles.length)throw new Error('Unexpected PDF provenance inventory');
    for(const file of vendorFiles){const matches=provenance.selected.filter(item=>item.path===file);if(matches.length!==1)throw new Error('Missing PDF provenance: '+file);if(file!=='vendor/pdf/jspdf-4.2.1.umd.min.js')verify('src/'+file,matches[0]);}
    if(offline.includes('vendor/pdf/jspdf-4.2.1.umd.min.js'))throw Error('Historical PDF bundle must not be distributed');
    const report=json('src/vendor/pdf/report-provenance.json');
    if(report.format!==1||report.upstreamCommit!=='4562ce8aa35bd5ecd98cd5e262e3da2af96476f6'||report.variant!=='TIL report 1'||report.selected.length!==2)throw Error('Unexpected report bundle provenance');
    const sourceManifest=read('tools/reference/pdf-report/sources.json');
    if(sha(sourceManifest)!==report.sourceManifestSHA256)throw Error('Changed PDF source manifest');
    for(const item of JSON.parse(sourceManifest).files)verify('tools/reference/pdf-report/sources/'+item.path,item,false);
    for(const [file,expected]of Object.entries(report.localInputs))if(sha(read('tools/reference/pdf-report/'+file))!==expected)throw Error('Changed PDF adapter source');
    if(report.inputs.some(p=>/md5|rgbcolor|pdfsecurity/.test(p)))throw Error('Excluded PDF module included');
    for(const item of report.selected)verify('src/'+item.path,item);
    // Pin the approved SDK, exact sources and notices. Reproduction checks also run in public tests.
    const sdk=json('src/vendor/supabase/provenance.json');
    if(sdk.format!==1||sdk.version!=='2.120.0'||sdk.upstream!=='@supabase/supabase-js'||sdk.upstreamCommit!=='164e009e40f1a3e9293ca49af495ed4831e85360'||sdk.selected.length!==3||sdk.downloads.length!==9||sdk.sourceFileCount!==552)throw Error('Unexpected Supabase SDK provenance');
    const sdkPaths=['vendor/supabase/supabase-2.120.0.umd.js','vendor/supabase/supabase-2.120.0.umd.js.LICENSE.txt','vendor/supabase/NOTICE-supabase.txt'];
    for(const file of sdkPaths){const matches=sdk.selected.filter(item=>item.targetPath===file);if(matches.length!==1)throw Error('Missing SDK provenance: '+file);verify('src/'+file,matches[0]);}
    if(sdk.selected.find(item=>item.targetPath===sdkPaths[0]).sha256!=='41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474')throw Error('Unexpected SDK bundle digest');
    if(!offline.includes('vendor/supabase/provenance.json'))throw Error('Missing SDK provenance asset');
    const sdkManifest=read('src/vendor/supabase/sources-manifest.json');
    if(sha(sdkManifest)!==sdk.sourcesManifestSHA256||JSON.parse(sdkManifest).files.length!==552)throw Error('Changed SDK source manifest');
    verify('tools/reference/supabase-sdk/lock/package-lock.json',sdk.lockfile,false);
    const sdkLock=json('tools/reference/supabase-sdk/lock/package-lock.json');
    for(const item of sdk.downloads){
        if(!/^[a-z0-9.-]+\.tgz$/.test(item.file)||!['MIT','0BSD'].includes(item.license))throw Error('Invalid SDK source entry');
        const meta=sdkLock.packages['node_modules/'+item.package];
        if(!meta||meta.version!==item.version||meta.integrity!==item.integrity||meta.resolved!==item.url)throw Error('SDK lock mismatch');
        const file='tools/reference/supabase-sdk/tarballs/'+item.file;
        verify(file,item,false);
        if('sha512-'+crypto.createHash('sha512').update(read(file)).digest('base64')!==item.integrity)throw Error('SDK package integrity mismatch');
    }
    const downloads=json('tools/reference/who/downloads.json');
    const licenses=downloads.files.filter(item=>item.path==='LICENSE.md');
    if(licenses.length!==1)throw new Error('Missing Anthro licence provenance');
    verify('src/data/LICENSE-anthro.txt',licenses[0]);
    verify('tools/reference/who/LICENSE.md',licenses[0],false);
    const manifest=json('src/data/who-manifest.json'),who=json('src/data/who-official.json');
    const tableNames=['weianthro.txt','lenanthro.txt','wflanthro.txt','wfhanthro.txt','bmianthro.txt'];
    if(!Array.isArray(manifest.sources)||JSON.stringify(manifest.sources.map(item=>item.file).sort())!==JSON.stringify(tableNames.sort()))throw new Error('Missing WHO source inventory');
    if(downloads.commit!==who.sourceCommit)throw new Error('Anthro source commit mismatch');
    verify('src/data/who-official.json',manifest);
    for(const source of manifest.sources){const original=downloads.files.find(item=>item.path==='data-raw/growthstandards/'+source.file);if(!original||original.sha256!==source.sha256||original.bytes!==source.bytes)throw new Error('WHO source provenance mismatch');verify('tools/reference/who/data-raw__growthstandards__'+source.file,source,false);}
    const plusDownloads=json('tools/reference/who2007/downloads.json'),plusManifest=json('src/data/who-2007-manifest.json');
    verify('src/data/who-2007.json',plusManifest);const plusData=json('src/data/who-2007.json');
    if(plusDownloads.commit!==plusData.sourceCommit||plusManifest.sourceCommit!==plusData.sourceCommit||plusManifest.referenceVersion!==plusData.referenceVersion||plusManifest.sources.length!==3)throw new Error('WHO 2007 provenance mismatch');
    const plusLicense=plusDownloads.files.find(x=>x.localFile==='LICENSE.md');if(!plusLicense)throw new Error('Missing WHO 2007 licence');
    verify('src/data/LICENSE-anthroplus.txt',plusLicense);verify('tools/reference/who2007/LICENSE.md',plusLicense,false);
    for(const source of plusManifest.sources){const original=plusDownloads.files.find(x=>x.localFile===source.localFile);if(!original||original.sha256!==source.sha256||original.bytes!==source.bytes)throw new Error('WHO 2007 source mismatch');verify('tools/reference/who2007/'+source.localFile,source,false);}
    const extraManifest=json('src/data/who-additional-manifest.json'),extra=json('src/data/who-additional.json');
    verify('src/data/who-additional.json',extraManifest);
    if(extra.sourceCommit!==who.sourceCommit||extraManifest.referenceVersion!==extra.referenceVersion||JSON.stringify(extraManifest.sources.map(s=>s.file).sort())!==JSON.stringify(['acanthro.txt','hcanthro.txt','ssanthro.txt','tsanthro.txt']))throw Error('Additional WHO provenance mismatch');
    for(const source of extraManifest.sources)verify('tools/reference/who-additional/'+source.file,source,false);
    const cdcManifest=json('src/data/cdc-growth-manifest.json');
    // Reference bytes are now integrity-pinned and available offline; no endorsement is implied.
    verify('src/data/cdc-growth.json',cdcManifest);
    const cdcData=json('src/data/cdc-growth.json');
    if(cdcManifest.referenceVersion!==cdcData.referenceVersion||cdcManifest.sources.length!==3||!cdcData.endorsement?.includes('does not imply endorsement'))throw Error('CDC provenance or attribution missing');
    const cdcOriginals=json('tools/reference/additional-references.json').files.filter(s=>s.file.startsWith('cdc/'));
    for(const source of cdcManifest.sources){
        const original=cdcOriginals.find(item=>item.file===source.file);
        if(!original||source.bytes!==original.bytes||source.sha256!==original.sha256)throw Error('CDC original provenance mismatch');
        verify('tools/reference/'+source.file,source,false);
    }
    const ig=json('tools/reference/intergrowth/provenance.json');
    if(ig.commit!=='fb58fe6596d4b289d5362c5efe00f882984d3186'||ig.declaredLicense!=='GPL-3.0-or-later'||ig.sources.length!==3)throw Error('Unexpected prepared INTERGROWTH provenance');
    for(const source of ig.sources)verify('tools/reference/intergrowth/'+source.file,source,false);
    if(!read('tools/reference/intergrowth/DESCRIPTION').toString().includes('License: GPL (>= 3)'))throw Error('Missing GIGS licence declaration');
    const gpl=read('COPYING');if(!gpl.equals(read('src/data/LICENSE-anthro.txt')))throw Error('Application GPL text differs');
    const own=read('src/data/LICENSE-TIL.txt');if(!own.includes(gpl)||!own.toString().includes('GNU GPL version 3.'))throw Error('Missing application GPL notice');
    const pack=require('./build-source-archive.cjs').sourceArchive(),dataPack=require('./build-who-source-package.cjs').sourcePackage();
    // Build hosts may rewrite tracked configuration. Identify changed approved paths,
    // without printing their content, before rejecting the corresponding-source archive.
    const recordedPack=json('src/data/zscore-sources.json');
    const recordedFiles=new Map(recordedPack.files.map(item=>[item.file,item.sha256]));
    const changedSources=pack.manifest.files.filter(item=>recordedFiles.get(item.file)!==item.sha256).map(item=>item.file);
    for(const file of recordedFiles.keys())if(!pack.manifest.files.some(item=>item.file===file))changedSources.push(file);
    if(changedSources.length)throw Error('Changed pinned resource: src/data/zscore-sources.zip; corresponding source differs: '+changedSources.join(', '));
    for(const [file,b]of [['data/zscore-sources.zip',pack.zip],['data/zscore-sources.json',pack.metadata],['data/who-data-sources.zip',dataPack.zip],['data/who-data-sources.json',dataPack.metadata]])verify('src/'+file,{bytes:b.length,sha256:sha(b)});
    if(pack.manifest.files.some(x=>/^\.local\/|^(?:audit|node_modules)\//.test(x.file)||x.file==='src/vendor/pdf/jspdf-4.2.1.umd.min.js'))throw Error('Forbidden corresponding source');
    return {technicalPassed:true,licenseDistributionReady:true,legalReady:false,noticeFamilies:[
        {component:'WHO Anthro source/data',declaredLicense:'GPL-3',sourceCommit:downloads.commit,notice:'src/data/LICENSE-anthro.txt',scopeDecision:'Covered source tables and conversions supplied alongside the GPLv3 application'},
        {component:'WHO AnthroPlus source/data',declaredLicense:'GPL-3-or-later',sourceCommit:plusDownloads.commit,notice:'src/data/LICENSE-anthroplus.txt',scopeDecision:'Covered source tables and conversions supplied alongside the GPLv3 application'},
        {component:'CDC 2000 LMS data and prepared independent CDC 2022 method',declaredLicense:'CDC public-domain materials reuse conditions; original application code GPL-3.0-only',notice:'NOTICE.md',scopeDecision:'Attribution and no endorsement; originals and numerical checks supplied; explicit US profile with offline tables'},
        {component:'GIGS INTERGROWTH postnatal equations',declaredLicense:'GPL-3.0-or-later upstream; GPL-3.0-only TIL adaptation',sourceCommit:ig.commit,notice:'tools/reference/intergrowth/LICENSE.md',scopeDecision:'Original R, attribution, runtime equations and visit context supplied in corresponding sources; explicit postnatal profile; Oxford PDF tables not redistributed'},
        {component:'jsPDF 4.2.1 TIL report 1',declaredLicense:'MIT upstream; GPL-3.0-only TIL modifications; fflate MIT',notice:'src/vendor/pdf/NOTICE-report.txt'},
        {component:'AutoTable 5.0.8',declaredLicense:'MIT',notice:'src/vendor/pdf/autotable-5.0.8.min.js.LICENSE.txt'},
        {component:'Amiri Regular/Bold',declaredLicense:'OFL-1.1',notice:'src/vendor/pdf/OFL.txt'},
        {component:'Supabase JS 2.120.0 browser SDK',declaredLicense:'MIT; tslib 0BSD',sourceCommit:sdk.upstreamCommit,notice:'src/vendor/supabase/NOTICE-supabase.txt',correspondingSource:'src/data/zscore-sources.zip'},
        {component:'Z-score Niger original code',declaredLicense:'GPL-3.0-only',notice:'src/data/LICENSE-TIL.txt',correspondingSource:'src/data/zscore-sources.zip'}
    ],inventory,distributionReview:{date:'2026-10-21',preferredModel:'GPL-3.0-only',wholePackageExclusive:false,report:'docs/references/DISTRIBUTION_GPL.md',sourceArchiveSHA256:pack.manifest.sha256,sourceFiles:pack.manifest.files.length,issues:['Hosting plan and model-training preference require an operational decision']},remaining:['Use hosting terms and plan compatible with the intended use; verify model-training preference. Technical licence checks are not a legal opinion.']};
}
if(require.main===module){try{console.log(JSON.stringify(auditLicenses(),null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={auditLicenses};
