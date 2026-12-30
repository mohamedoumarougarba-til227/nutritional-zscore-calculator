const csvDecimal=value=>(typeof module!=='undefined'&&module.exports?require('./clinical-engine.js').ClinicalEngine:ClinicalEngine).decimal(value,'csvInvalid');
const NutritionCSV=typeof module!=='undefined'&&module.exports?require('./nutrition-assessment.js').NutritionAssessment:NutritionAssessment;
const SupplementaryCSV=typeof module!=='undefined'&&module.exports?require('./supplementary-growth.js').SupplementaryGrowth:SupplementaryGrowth;
const FentonCSV=typeof module!=='undefined'&&module.exports?require('./fenton-client.js'):globalThis.FentonClient;
class CSVManager {
    static maxBytes = 50 * 1024 * 1024;
    static maxRows = 50000;
    static batchSize = 5000;
    static fields = ['name', 'caseId', 'ageYears', 'ageMonths', 'ageDays', 'ageTotalMonths', 'ageMode', 'birthDate', 'measurementDate', 'weight', 'height', 'gender', 'position', 'oedema', 'growthProfile','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays', ...NutritionCSV.inputFields,...SupplementaryCSV.fields];
    static aliases = {name:['nom','nomprenom','nompseudo','pseudonyme'],caseId:['dossier','identifiant','identifiantdossier','id'],ageYears:['annees','ageannees','years'],ageMonths:['mois','agemois','months'],ageTotalMonths:['agetotalmois','totalmonths','totalagemois'],ageDays:['jours','agejours','days'],ageMode:['modeage'],birthDate:['datedenaissance','datenaissance','naissance','dob'],measurementDate:['datedemesure','datemesure','date'],weight:['poids','poidsg','poidskg','weightg','weightkg'],height:['taille','longueur','taillecm','heightcm'],gender:['sexe','sex'],position:['positiondemesure','mesureposition'],oedema:['oedeme','oedemes','oedemesbilateraux','edema'],muac:['pb','pbmm','pbcm','muacmm','muaccm'],headCircumference:['perimetrecranien','perimetrecraniencm','headc','headcircumferencecm'],tricepsSkinfold:['plitricipital','plitricipitalmm','triskin','tricepsmm'],subscapularSkinfold:['plisousscapulaire','plisousscapulairemm','subskin','subscapularmm']};
    static headerKey(value) { return String(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/œ/g,'oe').replace(/[^a-z0-9]/g,''); }
    static separator(text) {
        const counts={',':0,';':0,'\t':0};let quoted=false;
        for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted;}else if(!quoted){if(c==='\r'||c==='\n')break;if(Object.hasOwn(counts,c))counts[c]++;}}
        return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
    }
    static *rows(text, fixedSeparator=null) {
        text=String(text).replace(/^\uFEFF/,'');
        const separator=fixedSeparator??this.separator(text);
        let row=[],field='',quoted=false,afterQuote=false;
        for(let i=0;i<=text.length;i++){
            const c=text[i];
            if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;afterQuote=true;}}else if(c===undefined)throw Error('csvInvalid');else field+=c;continue;}
            if(c==='"'&&field===''&&!afterQuote){quoted=true;continue;}
            if(c===separator||c==='\n'||c==='\r'||c===undefined){row.push(field);field='';afterQuote=false;if(c!==separator){if(row.some(v=>v.trim()))yield row;row=[];if(c==='\r'&&text[i+1]==='\n')i++;}}
            else{if(afterQuote||c==='"')throw Error('csvInvalid');field+=c;}
        }
    }
    static inspect(text) {
        if(new TextEncoder().encode(text).length>this.maxBytes)throw Error('csvTooLarge');
        const iterator=this.rows(text),headers=iterator.next().value?.map(v=>v.trim());
        if(!headers?.length||headers.length>256||headers.some(h=>!h||h.length>200)||new Set(headers).size!==headers.length)throw Error('csvInvalid');
        const mapping={},ambiguous=[];
        for(const field of this.fields){const candidates=headers.filter(h=>this.headerKey(h)===this.headerKey(field)||(this.aliases[field]||[]).includes(this.headerKey(h)));if(candidates.length===1)mapping[field]=candidates[0];else if(candidates.length>1)ambiguous.push(field);}
        const sample=[];for(let i=0;i<3;i++){const next=iterator.next();if(next.done)break;sample.push(next.value);}
        if(!sample.length)throw Error('csvInvalid');
        return {headers,mapping,ambiguous,sample,needsMapping:ambiguous.length>0||headers.some(h=>!this.fields.includes(h)),weightUnit:/kg/i.test(mapping.weight||'')?'kg':/^(weight|weightg|poidsg)$/i.test(this.headerKey(mapping.weight||''))?'g':'',muacUnit:/cm/i.test(mapping.muac||'')?'cm':'mm'};
    }
    static options(text,options={}) {
        const info=this.inspect(text),mapping=options.mapping||Object.fromEntries(info.headers.filter(h=>this.fields.includes(h)).map(h=>[h,h]));
        const selected=Object.values(mapping).filter(Boolean);
        if(Object.keys(mapping).some(k=>!this.fields.includes(k))||selected.some(h=>!info.headers.includes(h))||new Set(selected).size!==selected.length||['gender'].some(k=>!mapping[k]))throw Error('csvMappingInvalid');
        if(!options.mapping&&info.headers.some(h=>!this.fields.includes(h)))throw Error('csvMappingInvalid');
        const units={weightUnit:options.weightUnit??'g',heightUnit:options.heightUnit??'cm',muacUnit:options.muacUnit??'mm',dateFormat:options.dateFormat??'iso',oedemaCodes:options.oedemaCodes??'text'};
        if(!['g','kg'].includes(units.weightUnit)||!['cm','m','mm'].includes(units.heightUnit)||!['mm','cm'].includes(units.muacUnit)||!['iso','dmy','mdy'].includes(units.dateFormat)||!['text','who12','zeroone'].includes(units.oedemaCodes))throw Error('csvMappingInvalid');
        return {...options,...units,mapping,headers:info.headers};
    }
    static child(values,options,line) {
        try{
            if(values.length!==options.headers.length)throw Error('csvInvalid');
            const raw=Object.fromEntries(Object.entries(options.mapping).filter(([,h])=>h).map(([k,h])=>[k,values[options.headers.indexOf(h)].trim()]));
            // A row can explicitly select its reference policy. Never infer it from language or units.
            raw.growthProfile=raw.growthProfile||options.growthProfile||'who';
            const numeric=value=>csvDecimal(value);
            for(const k of ['weight','height','muac','ageYears','ageMonths','ageTotalMonths','ageDays','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays',...SupplementaryCSV.fields])if(raw[k]!==undefined&&raw[k]!=='')raw[k]=numeric(raw[k]);
            if(raw.weight!==undefined&&raw.weight!=='')raw.weight*=options.weightUnit==='kg'?1000:1;if(raw.height!==undefined&&raw.height!=='')raw.height*=options.heightUnit==='m'?100:options.heightUnit==='mm'?.1:1;
            if(raw.muac!==undefined&&raw.muac!=='')raw.muac*=options.muacUnit==='cm'?10:1;
            const key=v=>this.headerKey(v||'');
            raw.gender=({m:'M',male:'M',masculin:'M',garcon:'M',homme:'M','1':'M',f:'F',female:'F',feminin:'F',fille:'F',femme:'F','2':'F'})[key(raw.gender)]||raw.gender;
            raw.position=({l:'L',lying:'L',supine:'L',couche:'L',longueur:'L',h:'H',standing:'H',debout:'H',taille:'H'})[key(raw.position)]||raw.position;
            raw.oedema=(options.oedemaCodes==='who12'?{'1':'y','2':'n'}:options.oedemaCodes==='zeroone'?{'0':'n','1':'y'}:{n:'n',non:'n',no:'n',y:'y',oui:'y',yes:'y'})[key(raw.oedema)]||raw.oedema;
            for(const k of ['birthDate','measurementDate'])if(raw[k]&&options.dateFormat!=='iso'){const a=raw[k].match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(!a)throw Error('dateInvalid');raw[k]=`${a[3]}-${(options.dateFormat==='dmy'?a[2]:a[1]).padStart(2,'0')}-${(options.dateFormat==='dmy'?a[1]:a[2]).padStart(2,'0')}`;}
            if(FentonCSV?.isFentonProfile(raw.growthProfile)){return FentonCSV.normalizeChild(raw);}
            if(!raw.ageMode)raw.ageMode=raw.growthProfile==='intergrowth'&&raw.postmenstrualDays!==undefined?'pma':raw.birthDate?'dates':raw.ageDays!==undefined?'days':raw.ageTotalMonths!==undefined?'totalMonths':'months';
            return ClinicalEngine.normalize(raw,{extended:!!options.extended});
        }catch(error){error.csvLine=line;throw error;}
    }
    // Bounded UTF-8 source reader: never reads the entire file or accumulates
    // logical rows. Quoted newlines and doubled quotes may cross byte slices.
    // Record cap protects parsing of one malformed/oversized record, not a file.
    static async *streamRecords(file,{chunkBytes=65536,cancelled=()=>false,startByte=0,startLine=1,positioned=false}={}){
        if(!file||!Number.isSafeInteger(file.size)||file.size<1||typeof file.slice!=='function'||!Number.isInteger(chunkBytes)||chunkBytes<1||chunkBytes>1048576||!Number.isSafeInteger(startByte)||startByte<0||startByte>file.size||!Number.isSafeInteger(startLine)||startLine<1)throw Error('csvInvalid');
        const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
        let raw='',quoted=false,skipLF=false,previousCR=false,byte=startByte,line=startLine,recordByte=byte,recordLine=line;
        const record=()=>positioned?{raw,byte:recordByte,line:recordLine}:raw;
        try{
            for(let offset=startByte;offset<file.size;offset+=chunkBytes){
                if(cancelled())throw Error('csvCancelled');
                const text=decoder.decode(await file.slice(offset,Math.min(file.size,offset+chunkBytes)).arrayBuffer(),{stream:true});
                for(const ch of text){
                    const cp=ch.codePointAt(0),before=byte;
                    byte+=cp<0x80?1:cp<0x800?2:cp<0x10000?3:4;
                    if(before===0&&cp===0xfeff){recordByte=byte;continue;}
                    if(ch==='\r'||ch==='\n'&&!previousCR)line++;
                    previousCR=ch==='\r';
                    if(skipLF){skipLF=false;if(ch==='\n'){recordByte=byte;recordLine=line;continue;}}
                    if(ch==='"')quoted=!quoted;
                    if(!quoted&&(ch==='\n'||ch==='\r')){
                        if(raw.trim())yield record();
                        raw='';skipLF=ch==='\r';recordByte=byte;recordLine=line;
                    }else{
                        raw+=ch;
                        if(raw.length>262144)throw Error('csvRecordTooLarge');
                    }
                }
            }
            // Fatal decoding rejects an incomplete UTF-8 sequence.
            decoder.decode();
            if(cancelled())throw Error('csvCancelled');
            if(quoted||byte!==file.size)throw Error('csvInvalid');
            if(raw.trim())yield record();
        }catch(error){
            if(error.message!=='csvCancelled'){
                if(error instanceof TypeError)error=Error('csvInvalid');
                if(!error.csvLine)error.csvLine=recordLine;
            }
            throw error;
        }
    }
    static async streamContext(file,config,chunkBytes){
        const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),x=>x.toString(16).padStart(2,'0')).join('');
        let header=null,separator=null;
        for await(const record of this.streamRecords(file,{chunkBytes,cancelled:config.cancelled,positioned:true})){
            const raw=record.raw;
            try{
                if(header===null){separator=this.separator(raw);if(![...this.rows(raw,separator)].length)continue;header=raw;continue;}
                const parsed=[...this.rows(raw,separator)];if(!parsed.length)continue;
                if(parsed.length!==1)throw Error('csvInvalid');
                const options=this.options(header+'\n'+raw,config);
                const configDigest=await digest(['zscore-csv-stream-v1',header,options.headers,Object.entries(options.mapping).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),options.weightUnit,options.heightUnit,options.muacUnit,options.dateFormat,options.oedemaCodes,options.growthProfile||'who',!!options.extended]);
                return {options,separator,configDigest,startByte:record.byte,startLine:record.line,digest};
            }catch(error){error.csvLine=record.line;throw error;}
        }
        throw Error('csvInvalid');
    }
    // Byte checkpoints always point at the beginning of a complete UTF-8 record.
    // Resume uses them only after the full immutable source fingerprint and
    // configuration are verified, and the last committed block matches the job.
    static async *streamBlocks(file,config={},limits={}){
        const {blockRows=500,blockChars=262144,chunkBytes=65536,resume=null}=limits;
        if(!Number.isInteger(blockRows)||blockRows<1||blockRows>5000||!Number.isInteger(blockChars)||blockChars<262144||blockChars>1048576)throw Error('csvInvalid');
        const ctx=limits.context||await this.streamContext(file,config,chunkBytes);
        if(resume&&(!PersonalCSVStage.validResume(resume)||resume.configDigest!==ctx.configDigest||resume.blockRows!==blockRows||resume.blockChars!==blockChars||resume.resumeByte<=ctx.startByte||resume.resumeLine<ctx.startLine))throw Error('csvStageConflict');
        let previous=resume?.lastDigest||ctx.configDigest,ordinal=resume?.blocks||0,total=resume?.rows||0,chars=0,records=[],entries=[],lastLine=resume?.resumeLine||ctx.startLine;
        const emit=async(byte,line)=>{
            const sourceDigest=await ctx.digest([previous,records]);
            const block={ordinal:ordinal++,first:total-entries.length+1,last:total,sourceDigest,previousDigest:previous,entries,resumeVersion:1,resumeByte:byte,resumeLine:line};
            previous=sourceDigest;records=[];entries=[];chars=0;
            return block;
        };
        for await(const record of this.streamRecords(file,{chunkBytes,cancelled:config.cancelled,startByte:resume?.resumeByte??ctx.startByte,startLine:resume?.resumeLine??ctx.startLine,positioned:true})){
            const raw=record.raw;
            let parsed;
            try{parsed=[...this.rows(raw,ctx.separator)];if(!parsed.length)continue;if(parsed.length!==1)throw Error('csvInvalid');}
            catch(error){error.csvLine=record.line;throw error;}
            if(entries.length&&(entries.length>=blockRows||chars+raw.length>blockChars)){
                yield await emit(record.byte,record.line);
                if(config.cancelled?.())throw Error('csvCancelled');
            }
            const child=this.child(parsed[0],ctx.options,record.line);
            records.push(raw);entries.push(child);chars+=raw.length;total++;lastLine=record.line;
        }
        if(!total)throw Error('csvInvalid');
        if(config.cancelled?.())throw Error('csvCancelled');
        if(entries.length)yield await emit(file.size,lastLine);
    }
    // Hash a Blob in fixed-size slices. Domain-separated chained hashes are
    // not the conventional SHA-256(file); the version and byte size bind the
    // fingerprint. A reselected file must match ALL its bytes before resume.
    static async sourceFingerprint(file,cancelled=()=>false){
        if(!(file instanceof Blob)||!Number.isSafeInteger(file.size)||file.size<1)throw Error('csvInvalid');
        let previous=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('zscore-csv-source-v1:'+file.size));
        for(let offset=0;offset<file.size;offset+=1048576){
            if(cancelled())throw Error('csvCancelled');
            const slice=new Uint8Array(await file.slice(offset,offset+1048576).arrayBuffer()),input=new Uint8Array(32+slice.length);
            input.set(new Uint8Array(previous));input.set(slice,32);
            previous=await crypto.subtle.digest('SHA-256',input);
        }
        if(cancelled())throw Error('csvCancelled');
        return Array.from(new Uint8Array(previous),b=>b.toString(16).padStart(2,'0')).join('');
    }
    // A stage is not a published workspace. Legacy checkpoints replay the
    // prefix; new checkpoints skip normalization and writes for committed rows.
    // The full source byte fingerprint is ALWAYS verified before either path.
    static async stageFile(file,jobId,store,config={},limits={}){
        if(typeof jobId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(jobId))throw Error('csvInvalid');
        const blockRows=limits.blockRows??500,blockChars=limits.blockChars??262144,chunkBytes=limits.chunkBytes??65536;
        if(!Number.isInteger(blockRows)||blockRows<1||blockRows>5000||!Number.isInteger(blockChars)||blockChars<262144||blockChars>1048576)throw Error('csvInvalid');
        const fingerprint=await this.sourceFingerprint(file,config.cancelled);
        const context=await this.streamContext(file,config,chunkBytes);
        const configuration={growthProfile:config.growthProfile||'who',extended:!!config.extended,weightUnit:config.weightUnit??'g',heightUnit:config.heightUnit??'cm',muacUnit:config.muacUnit??'mm',dateFormat:config.dateFormat??'iso',oedemaCodes:config.oedemaCodes??'text',...(config.mapping?{mapping:{...config.mapping}}:{})};
        const spec={jobId,version:1,fingerprint,bytes:file.size,configDigest:context.configDigest,blockRows,blockChars,configuration};
        if(config.cancelled?.())throw Error('csvCancelled');
        await store.begin(spec,{requireExisting:!!config.requireExisting});
        const resume=typeof store.resumeCheckpoint==='function'?await store.resumeCheckpoint(jobId):null;
        if(resume&&!PersonalCSVStage.sameSpec(resume,spec))throw Error('csvStageConflict');
        let blocks=resume?.blocks||0,rows=resume?.rows||0,lastDigest=resume?.lastDigest||null;
        if(resume)config.progress?.(rows);
        try{
            for await(const block of this.streamBlocks(file,config,{blockRows,blockChars,chunkBytes,context,resume})){
                await store.append(jobId,block);
                blocks++;rows=block.last;lastDigest=block.sourceDigest;
                config.progress?.(rows);
                if(config.cancelled?.())throw Error('csvCancelled');
            }
            return await store.finish(jobId,{blocks,rows,lastDigest});
        }catch(error){error.csvCheckpoint=rows;throw error;}
    }
    static async inspectFile(file,cancelled=()=>false){
        const sample=[];
        for await(const record of this.streamRecords(file,{cancelled})){
            sample.push(record);if(sample.length===4)break;
        }
        const text=sample.join('\n');
        return {text,info:this.inspect(text)};
    }
    // Bounded local calculation. Each block and its checkpoint are committed
    // together. Original normalized observations are retained, not regenerated.
    static async calculateStage(store,jobId,provenance,calculate,{cancelled=()=>false,progress=()=>{}}={}){
        if(typeof provenance!=='string'||!provenance||provenance.length>8192||typeof calculate!=='function')throw Error('csvStageConflict');
        let job=await store.beginCalculation(jobId,provenance);
        for(let ordinal=job.calculatedBlocks;ordinal<job.blocks;ordinal++){
            if(cancelled())throw Error('csvCancelled');
            const block=await store.readBlock(jobId,ordinal),results=[];
            for(const child of block.entries){
                if(cancelled())throw Error('csvCancelled');
                const entry=calculate(child);
                if(entry.child.id!==child.id||entry.child.visitId!==child.visitId||entry.result.childId!==child.id)throw Error('csvStageConflict');
                HistoryManager.checkChild(entry.child);HistoryManager.checkResult(entry.result,new Set([child.id]));HistoryManager.checkPair(child,entry.result);
                results.push(entry.result);
                if(results.length%100===0)await new Promise(r=>setTimeout(r,0));
            }
            if(cancelled())throw Error('csvCancelled');
            job=await store.saveCalculation(jobId,ordinal,provenance,results);
            progress(job.calculatedRows);
        }
        return job;
    }
    // CSV export consumes one persisted block at a time, without accumulating
    // all output bytes in a Blob. Header emitted once, even across blocks.
    static async writeStageCSV(store,jobId,sink,{cancelled=()=>false,progress=()=>{}}={}){
        const job=await store.job(jobId);
        if(job?.status!=='verified'||job.calculatedBlocks!==job.blocks||job.calculatedRows!==job.rows)throw Error('csvStageConflict');
        const encoder=new TextEncoder();
        let header=null,rows=0;
        for(let ordinal=0;ordinal<job.blocks;ordinal++){
            if(cancelled())throw Error('csvCancelled');
            const block=await store.readBlock(jobId,ordinal);
            if(!Array.isArray(block.results)||block.results.length!==block.entries.length)throw Error('csvStageConflict');
            const csv=this.results(block.entries.map((child,i)=>({child,result:block.results[i]})));
            const split=csv.indexOf('\r\n'),current=csv.slice(0,split);
            if(split<0||header!==null&&header!==current)throw Error('csvStageConflict');
            if(header===null){header=current;await sink.write(encoder.encode(header+'\r\n'));}
            await sink.write(encoder.encode(csv.slice(split+2)+'\r\n'));
            rows+=block.entries.length;progress(rows);
        }
        if(cancelled())throw Error('csvCancelled');
        if(rows!==job.rows)throw Error('csvStageConflict');
        return rows;
    }
    static summary(model) {
        return '\uFEFF'+LotAnalysis.csvRows(model).map(row=>row.map(CSVManager.cell).join(',')).join('\r\n');
    }
    static parse(text, config={}) {
        const options=this.options(text,config),iterator=this.rows(text);iterator.next();const children=[];
        for(const values of iterator){if(children.length>=this.maxRows)throw Error('csvRowsLimit');children.push(this.child(values,options,children.length+2));}return children;
    }
    static async parseAsync(text,options={}) {
        const config=this.options(text,options),iterator=this.rows(text);iterator.next();const children=[];
        for(const values of iterator){if(children.length>=this.maxRows)throw Error('csvRowsLimit');if(options.cancelled?.())throw Error('csvCancelled');children.push(this.child(values,config,children.length+2));if(children.length%500===0){options.progress?.(children.length);await new Promise(resolve=>setTimeout(resolve,0));}}
        if(options.cancelled?.())throw Error('csvCancelled');return children;
    }
    static cell(value) {
        if (typeof value !== 'number' && /^\s*[=+@\-\t\r]/.test(String(value ?? ''))) value = "'" + value;
        return '"' + String(value ?? '').replace(/"/g, '""') + '"';
    }
    static results(entries) {
        const keys = ['weightForAge', 'heightForAge', 'weightForHeight'];
        const percentileKeys=[...keys,'bmiForAge'];
        const additionalKeys=Object.keys(SupplementaryCSV.definitions),additionalColumns=['zscore','zscoreRaw','percentile','percentileStatus','flagged','error','reference'];
        const header = ['name', 'caseId', 'visitId', 'ageMode', 'ageDays', 'measurementDate', 'weight_g', 'height_cm', 'gender', 'position', 'oedema', ...keys, ...keys.map(k => k + '_flag'), 'status', 'reference', 'engineVersion', 'calculatedAt', 'bmi_kg_m2', 'bmiForAge', 'bmiForAge_flag', 'bmiForAge_error',...percentileKeys.map(k=>k+'_zscore_raw'),...percentileKeys.map(k=>k+'_percentile'),...percentileKeys.map(k=>k+'_percentile_status'),'reference_family','age_in_months',...percentileKeys.map(k=>k+'_not_applicable'),...NutritionCSV.legacyInputFields,'nutrition_category','nutrition_orientation','nutrition_reference','nutrition_version','nutrition_missing','nutrition_criteria',...SupplementaryCSV.fields,...additionalKeys.flatMap(k=>additionalColumns.map(c=>k+'_'+c))];
        const rows = entries.map(({child:c, result:r}) => [c.name, c.caseId, c.visitId, c.ageMode, c.ageDays, c.measurementDate, c.weight, c.height, c.gender, c.position, c.oedema,
            ...keys.map(k => r?.[k]?.zscore), ...keys.map(k => r?.referenceFamily==='INTERGROWTH2015'?'':r?.[k]?.flagged ? 1 : 0), r?.status || 'not-calculated', r?.referenceVersion || 'unknown', r?.engineVersion || '', r?.calculatedAt,
            r?.schemaVersion===4?r.bmi:'',r?.schemaVersion===4?r.bmiForAge?.zscore:'',r?.schemaVersion===4&&typeof r.bmiForAge?.zscore==='number'?(r.bmiForAge.flagged?1:0):'',r?.schemaVersion===4?r.bmiForAge?.error:'',
            ...percentileKeys.map(k=>r?.percentileVersion===1?r[k]?.zscoreRaw:''),...percentileKeys.map(k=>r?.percentileVersion===1?r[k]?.percentile:''),...percentileKeys.map(k=>r?.percentileVersion===1?r[k]?.percentileStatus:''),r?.referenceFamily||'',r?.ageInMonths??'',...percentileKeys.map(k=>r?.schemaVersion===4?(r[k]?.notApplicable?1:0):''),...NutritionCSV.legacyInputFields.map(k=>c[k]??''),r?.nutrition?.category,r?.nutrition?.orientation,r?.nutrition?.reference,r?.nutrition?.version,r?.nutrition?.missing.join('|'),r?.nutrition?.criteria?.join('|'),...SupplementaryCSV.fields.map(k=>c[k]??''),...additionalKeys.flatMap(k=>additionalColumns.map(field=>r?.additionalGrowth?.indicators?.[k]?.[field]??''))]);
        const contextColumns=['growth_profile','reported_age_months','age_precision','age_years','age_months',...percentileKeys.flatMap(k=>[k+'_method',k+'_modified_zscore']),...['p5','p85','p95','percentOfP95','originalZscoreRaw','sigma'].map(k=>'bmiForAge_'+k)];
        header.push(...contextColumns,'postmenstrual_days','gestational_age_weeks','gestational_age_days','birth_gestation_days','intergrowth_core_version','headCircumferenceForAge_method','headCircumferenceForAge_chart_range','intergrowth_clinical_eligibility_assessed',...['weightForAge','heightForAge','headCircumferenceForAge'].map(k=>k+'_biological_plausibility_assessed'));
        entries.forEach(({child:c,result:r},i)=>rows[i].push(c.growthProfile||'who',r?.profileContext?.reportedAgeInMonths??c.totalAgeMonths??'',r?.profileContext?.agePrecision||(['months','totalMonths'].includes(c.ageMode)&&Number.isInteger(c.totalAgeMonths)?'completedMonths':'exact'),c.ageYears??'',c.ageMonths??'',...percentileKeys.flatMap(k=>[r?.[k]?.method??'',r?.[k]?.modifiedZscore??'']),...['p5','p85','p95','percentOfP95','originalZscoreRaw','sigma'].map(k=>r?.bmiForAge?.[k]??'')));
        entries.forEach(({child:c,result:r},i)=>rows[i].push(c.postmenstrualDays??'',c.gestationalAgeWeeks??'',c.gestationalAgeDays??'',r?.intergrowthContext?.age.birthGestationDays??'',r?.intergrowthContext?.coreVersion??'',r?.additionalGrowth?.indicators.headCircumferenceForAge?.method??'',r?.additionalGrowth?.indicators.headCircumferenceForAge?.chartRange??'',r?.intergrowthContext?.clinicalEligibilityAssessed??'',...['weightForAge','heightForAge','headCircumferenceForAge'].map(k=>(k==='headCircumferenceForAge'?r?.additionalGrowth?.indicators[k]:r?.[k])?.biologicalPlausibilityAssessed??'')));
        header.push('warnings','measurement_position_used','measurement_position_assumed','age_estimated');
        entries.forEach(({child:c,result:r},i)=>{const warnings=r?.warnings||[],assumed=warnings.includes('positionAssumedLength')?'L':warnings.includes('positionAssumedHeight')?'H':'';rows[i].push(warnings.join('|'),assumed||c.position||'',!!assumed,['months','totalMonths'].includes(c.ageMode));});
        header.push(...NutritionCSV.nationalFields,'nutrition_reasons');
        entries.forEach(({child:c,result:r},i)=>rows[i].push(...NutritionCSV.nationalFields.map(k=>c[k]??''),r?.nutrition?.reasons?.join('|')||''));
        const extra=NutritionCSV.inputFields.filter(k=>!NutritionCSV.legacyInputFields.includes(k)&&!NutritionCSV.nationalFields.includes(k));
        header.push(...extra);entries.forEach(({child:c},i)=>rows[i].push(...extra.map(k=>c[k]??'')));
        return '\uFEFF' + [header, ...rows].map(row => row.map(CSVManager.cell).join(',')).join('\r\n');
    }
}
// Isolated PERSONAL staging only. No organization data, auth session,
// legacy database upgrade or automatic publication. Explicit abandonment
// is restricted to an unchanged unpublished job and its own records.
class PersonalCSVStage {
    static dbName='ZScoreNiger-personal-csv-staging-v1';
    constructor(db){this.db=db;}
    static open(){
        return new Promise((resolve,reject)=>{
            const req=indexedDB.open(this.dbName,2);
            req.onupgradeneeded=e=>{
                const db=req.result,tx=req.transaction;
                if(e.oldVersion<1){db.createObjectStore('jobs',{keyPath:'jobId'});db.createObjectStore('blocks',{keyPath:['jobId','ordinal']});}
                if(e.oldVersion<2){
                    const lookup=db.createObjectStore('lookup',{keyPath:['jobId','field','key','ordinal','offset']});
                    // Upgrade only this separate pilot DB, not ZScoreNiger-v5.
                    // Older staged blocks survive unchanged; abort the upgrade
                    // if the index cannot be built, rather than lose records.
                    if(e.oldVersion===1){
                        const scan=tx.objectStore('blocks').openCursor();
                        scan.onsuccess=()=>{const cursor=scan.result;if(!cursor)return;
                            try{for(const item of PersonalCSVStage.lookupRows(cursor.value.jobId,cursor.value))lookup.add(item);cursor.continue();}
                            catch(_){tx.abort();}
                        };
                    }
                }
            };
            req.onerror=()=>reject(Error('csvStageStorage'));
            req.onblocked=()=>reject(Error('csvStageStorage'));
            req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(new PersonalCSVStage(db));};
        });
    }
    close(){this.db.close();}
    static searchKey(value){
        return typeof value==='string'?value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim():'';
    }
    static lookupRows(jobId,block){
        const rows=[];
        if(typeof jobId!=='string'||!Number.isSafeInteger(block.ordinal)||!Array.isArray(block.entries))throw Error('csvStageConflict');
        for(let offset=0;offset<block.entries.length;offset++){
            const child=block.entries[offset];
            for(const field of ['caseId','name']){
                const key=this.searchKey(child[field]);
                if(key)rows.push({jobId,field,key,ordinal:block.ordinal,offset});
            }
        }
        return rows;
    }
    static searchRequest(jobId,field,query,after=null){
        const key=this.searchKey(query);
        if(typeof jobId!=='string'||!['caseId','name'].includes(field)||!key||key.length>256)throw Error('csvInvalid');
        if(after!==null&&(!Array.isArray(after)||after.length!==5||after[0]!==jobId||after[1]!==field||typeof after[2]!=='string'||!after[2].startsWith(key)||!Number.isSafeInteger(after[3])||after[3]<0||!Number.isSafeInteger(after[4])||after[4]<0))throw Error('csvStageConflict');
        return {key,start:after||[jobId,field,key],exclusive:after!==null};
    }
    async search(jobId,field,query,after=null){
        const spec=PersonalCSVStage.searchRequest(jobId,field,query,after);
        const job=await this.job(jobId);
        if(job?.status!=='verified')throw Error('csvStageConflict');
        const page=await new Promise((resolve,reject)=>{
            const tx=this.db.transaction(['lookup'],'readonly'),rows=[];
            const req=tx.objectStore('lookup').openCursor(IDBKeyRange.lowerBound(spec.start,spec.exclusive));
            req.onsuccess=()=>{
                const cursor=req.result;if(!cursor)return;
                const v=cursor.value;
                if(v.jobId!==jobId||v.field!==field||!v.key.startsWith(spec.key))return;
                rows.push(v);if(rows.length<9)cursor.continue();
            };
            tx.oncomplete=()=>resolve({rows:rows.slice(0,8),next:rows.length>8?[jobId,field,rows[7].key,rows[7].ordinal,rows[7].offset]:null});
            tx.onabort=tx.onerror=()=>reject(tx.error||Error('csvStageStorage'));
        });
        const cache=new Map(),entries=[];
        for(const hit of page.rows){
            if(!cache.has(hit.ordinal))cache.set(hit.ordinal,await this.readBlock(jobId,hit.ordinal));
            const block=cache.get(hit.ordinal),child=block.entries[hit.offset];
            if(!child||PersonalCSVStage.searchKey(child[field])!==hit.key)throw Error('csvStageConflict');
            entries.push({ordinal:block.first+hit.offset,child,result:block.results?.[hit.offset]||null});
        }
        return {entries,next:page.next};
    }
    static sameSpec(a,b){return ['jobId','version','fingerprint','bytes','configDigest','blockRows','blockChars'].every(k=>a[k]===b[k]);}
    static matchesBlock(a,b){return a&&['ordinal','first','last','sourceDigest','previousDigest'].every(k=>a[k]===b[k]);}
    static validResume(job){
        return job?.status==='staging'&&job.resumeVersion===1&&Number.isSafeInteger(job.blocks)&&job.blocks>0&&Number.isSafeInteger(job.rows)&&job.rows>0&&Number.isSafeInteger(job.resumeByte)&&job.resumeByte>0&&job.resumeByte<=job.bytes&&Number.isSafeInteger(job.resumeLine)&&job.resumeLine>0&&/^[a-f0-9]{64}$/.test(job.lastDigest);
    }
    static next(job,b){
        const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
        if(!job||job.status!=='staging'||!Number.isSafeInteger(b.ordinal)||b.ordinal!==job.blocks||b.first!==job.rows+1||!Number.isSafeInteger(b.last)||b.last<b.first||!Array.isArray(b.entries)||b.entries.length!==b.last-b.first+1||b.entries.length>job.blockRows||!hex(b.sourceDigest)||b.previousDigest!==job.lastDigest)throw Error('csvStageConflict');
        const checkpoint=b.resumeVersion===1?{resumeVersion:1,resumeByte:b.resumeByte,resumeLine:b.resumeLine}:{};
        if(b.resumeVersion!==undefined&&(b.resumeVersion!==1||!Number.isSafeInteger(b.resumeByte)||b.resumeByte<1||b.resumeByte>job.bytes||b.resumeByte<=(job.resumeByte||0)||!Number.isSafeInteger(b.resumeLine)||b.resumeLine<(job.resumeLine||1)))throw Error('csvStageConflict');
        return {...job,blocks:job.blocks+1,rows:b.last,lastDigest:b.sourceDigest,...checkpoint};
    }
    static finished(job,summary){
        if(!job||!['staging','verified'].includes(job.status)||job.blocks!==summary.blocks||job.rows!==summary.rows||job.lastDigest!==summary.lastDigest||job.rows<1)throw Error('csvStageConflict');
        return {...job,status:'verified'};
    }
    #tx(names,mode,fn){
        return new Promise((resolve,reject)=>{
            let tx;try{tx=this.db.transaction(names,mode);}catch(e){reject(e);return;}
            let result,error;
            const fail=e=>{error=e;try{tx.abort();}catch(_){reject(e);}};
            tx.oncomplete=()=>resolve(result);
            tx.onabort=tx.onerror=()=>reject(error||tx.error||Error('csvStageStorage'));
            const read=(store,key,cb)=>{const req=tx.objectStore(store).get(key);req.onsuccess=()=>{try{cb(req.result);}catch(e){fail(e);}};};
            try{fn(tx,read,v=>{result=v;},fail);}catch(e){fail(e);}
        });
    }
    begin(spec,{requireExisting=false}={}){
        return this.#tx(['jobs'],'readwrite',(tx,read,done)=>read('jobs',spec.jobId,job=>{
            if(job){if(!PersonalCSVStage.sameSpec(job,spec))throw Error('csvStageConflict');done(job);return;}
            if(requireExisting)throw Error('csvStageConflict');
            const next={...spec,status:'staging',blocks:0,rows:0,lastDigest:spec.configDigest};
            tx.objectStore('jobs').add(next);done(next);
        }));
    }
    resumeCheckpoint(jobId){
        return this.#tx(['jobs','blocks'],'readonly',(_,read,done)=>read('jobs',jobId,job=>{
            if(!PersonalCSVStage.validResume(job)){done(null);return;}
            read('blocks',[jobId,job.blocks-1],block=>{
                if(!block||block.last!==job.rows||block.ordinal!==job.blocks-1||block.sourceDigest!==job.lastDigest||block.resumeVersion!==1||block.resumeByte!==job.resumeByte||block.resumeLine!==job.resumeLine)throw Error('csvStageConflict');
                done(job);
            });
        }));
    }
    // Atomic range deletes touch only the confirmed unpublished job. Refuse
    // stale confirmation if another tab has progressed or published the job.
    abandon(jobId,expected){
        return this.#tx(['jobs','blocks','lookup'],'readwrite',(tx,read,done)=>read('jobs',jobId,job=>{
            if(!job||!['staging','restoring'].includes(job.status)||expected?.jobId!==jobId||!['status','blocks','rows','lastDigest','archiveTag','fingerprint','configDigest'].every(k=>job[k]===expected[k]))throw Error('csvStageConflict');
            const range=IDBKeyRange.bound([jobId],[jobId,[]],false,true);
            tx.objectStore('blocks').delete(range);
            tx.objectStore('lookup').delete(range);
            tx.objectStore('jobs').delete(jobId);done(true);
        }));
    }
    append(jobId,block){
        return this.#tx(['jobs','blocks','lookup'],'readwrite',(tx,read,done)=>read('jobs',jobId,job=>{
            if(!job)throw Error('csvStageConflict');
            if(block.ordinal<job.blocks){
                read('blocks',[jobId,block.ordinal],old=>{
                    if(!PersonalCSVStage.matchesBlock(old,block))throw Error('csvStageConflict');
                    done(job);
                });return;
            }
            const next=PersonalCSVStage.next(job,block);
            tx.objectStore('blocks').add({...block,jobId});
            for(const item of PersonalCSVStage.lookupRows(jobId,block))tx.objectStore('lookup').add(item);
            tx.objectStore('jobs').put(next);done(next);
        }));
    }
    finish(jobId,summary){
        return this.#tx(['jobs'],'readwrite',(tx,read,done)=>read('jobs',jobId,job=>{
            const next=PersonalCSVStage.finished(job,summary);tx.objectStore('jobs').put(next);done(next);
        }));
    }
    job(jobId){return this.#tx(['jobs'],'readonly',(_,read,done)=>read('jobs',jobId,done));}
    listJobs(after=null){
        return new Promise((resolve,reject)=>{
            const tx=this.db.transaction(['jobs'],'readonly'),rows=[];
            const req=tx.objectStore('jobs').openCursor(after?IDBKeyRange.lowerBound(after,true):null);
            req.onsuccess=()=>{const cursor=req.result;if(cursor&&rows.length<21){rows.push(cursor.value);if(rows.length<21)cursor.continue();}};
            tx.oncomplete=()=>resolve({jobs:rows.slice(0,20),next:rows.length>20?rows[19].jobId:null});
            tx.onabort=tx.onerror=()=>reject(tx.error||Error('csvStageStorage'));
        });
    }
    beginCalculation(jobId,provenance){
        return this.#tx(['jobs'],'readwrite',(tx,read,done)=>read('jobs',jobId,job=>{
            if(job?.status!=='verified'||job.calculationProvenance!==undefined&&job.calculationProvenance!==provenance)throw Error('csvStageConflict');
            if(job.calculationProvenance===provenance){done(job);return;}
            const next={...job,calculationProvenance:provenance,calculatedBlocks:0,calculatedRows:0};
            tx.objectStore('jobs').put(next);done(next);
        }));
    }
    saveCalculation(jobId,ordinal,provenance,results){
        return this.#tx(['jobs','blocks'],'readwrite',(tx,read,done)=>read('jobs',jobId,job=>{
            if(job?.status!=='verified'||job.calculationProvenance!==provenance||!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=job.blocks||ordinal>job.calculatedBlocks)throw Error('csvStageConflict');
            read('blocks',[jobId,ordinal],block=>{
                if(!block||!Array.isArray(results)||results.length!==block.entries.length)throw Error('csvStageConflict');
                if(ordinal<job.calculatedBlocks){if(!Array.isArray(block.results)||block.results.length!==results.length)throw Error('csvStageConflict');done(job);return;}
                if(block.first!==job.calculatedRows+1||block.results!==undefined||results.some((r,i)=>r?.childId!==block.entries[i].id))throw Error('csvStageConflict');
                const next={...job,calculatedBlocks:ordinal+1,calculatedRows:block.last};
                tx.objectStore('blocks').put({...block,results});tx.objectStore('jobs').put(next);done(next);
            });
        }));
    }
    beginRestore(meta,archiveTag){
        const spec=MassCSVArchive.metadata(meta);
        return this.#tx(['jobs'],'readwrite',(tx,read,done)=>read('jobs',spec.jobId,job=>{
            if(job){
                if(!['restoring','verified'].includes(job.status)||job.archiveTag!==archiveTag||job.archiveMeta!==JSON.stringify(spec))throw Error('csvStageConflict');
                done(job);return;
            }
            const next={...spec,status:'restoring',archiveTag,archiveMeta:JSON.stringify(spec),blocks:0,rows:0,lastDigest:spec.configDigest,calculatedBlocks:0,calculatedRows:0};
            tx.objectStore('jobs').add(next);done(next);
        }));
    }
    appendRestore(jobId,block,digest,archiveTag){
        return this.#tx(['jobs','blocks','lookup'],'readwrite',(tx,read,done,fail)=>read('jobs',jobId,job=>{
            if(!job||job.archiveTag!==archiveTag||!['restoring','verified'].includes(job.status))throw Error('csvStageConflict');
            if(block.ordinal<job.blocks){
                read('blocks',[jobId,block.ordinal],old=>{
                    if(old?.archiveDigest!==digest||!PersonalCSVStage.matchesBlock(old,block))throw Error('csvStageConflict');
                    done(job);
                });return;
            }
            if(job.status!=='restoring')throw Error('csvStageConflict');
            const meta=MassCSVArchive.metadata(JSON.parse(job.archiveMeta));
            MassCSVArchive.checkBlock(meta,block);
            const next={...PersonalCSVStage.next({...job,status:'staging'},block),status:'restoring'};
            if(block.results){next.calculatedBlocks++;next.calculatedRows=block.last;}
            tx.objectStore('blocks').add({...block,jobId,archiveDigest:digest});
            const lookup=tx.objectStore('lookup');
            for(const item of PersonalCSVStage.lookupRows(jobId,block))lookup.add(item);
            // Fixed ordinal and offset make duplicate IDs within this archive
            // a unique-key violation across blocks, without a memory-wide Set.
            const addIdentity=item=>{
                const req=lookup.add(item);
                req.onerror=event=>{
                    if(req.error?.name==='ConstraintError'){
                        event.preventDefault();event.stopPropagation();
                        fail(Error('csvStageIdentityCollision'));
                    }
                };
            };
            for(const child of block.entries)for(const field of ['id','visitId'])addIdentity({jobId,field:'restore-'+field,key:child[field],ordinal:0,offset:0});
            for(const result of block.results||[])addIdentity({jobId,field:'restore-resultId',key:result.id,ordinal:0,offset:0});
            tx.objectStore('jobs').put(next);done(next);
        }));
    }
    finishRestore(meta,archiveTag){
        const spec=MassCSVArchive.metadata(meta);
        return this.#tx(['jobs'],'readwrite',(tx,read,done)=>read('jobs',spec.jobId,job=>{
            if(!job||job.archiveTag!==archiveTag||job.archiveMeta!==JSON.stringify(spec)||job.blocks!==spec.blocks||job.rows!==spec.rows||job.lastDigest!==spec.lastDigest)throw Error('csvStageConflict');
            if(job.status==='verified'){done(job);return;} // exact archive replay, never regress later calculations
            if(job.status!=='restoring'||job.calculatedBlocks!==spec.calculatedBlocks||job.calculatedRows!==spec.calculatedRows)throw Error('csvStageConflict');
            const next={...job,status:'verified'};
            tx.objectStore('jobs').put(next);done(next);
        }));
    }
    readBlock(jobId,ordinal){
        return this.#tx(['jobs','blocks'],'readonly',(_,read,done)=>read('jobs',jobId,job=>{
            if(job?.status!=='verified'||!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=job.blocks)throw Error('csvStageConflict');
            read('blocks',[jobId,ordinal],block=>{if(!block)throw Error('csvStageConflict');done(block);});
        }));
    }
}
// Portable encrypted archive for ONE verified large-import job. This format
// is independent of classic .zscore archives and service backup keys.
class MassCSVArchive {
    static codec(){return typeof module!=='undefined'&&module.exports?require('./encrypted-backup.js').SegmentedBackup:globalThis.SegmentedBackup;}
    static metadata(job){
        const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
        const integer=(v,min=0)=>Number.isSafeInteger(v)&&v>=min;
        if(!job||typeof job.jobId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job.jobId)||job.version!==1||!hex(job.fingerprint)||!hex(job.configDigest)||!hex(job.lastDigest)||!integer(job.bytes,1)||!integer(job.blocks,1)||!integer(job.rows,job.blocks)||!integer(job.blockRows,1)||job.blockRows>5000||!integer(job.blockChars,262144)||job.blockChars>1048576||job.blocks>=0xfffffffd)throw Error('csvStageConflict');
        const calculatedBlocks=job.calculatedBlocks??0,calculatedRows=job.calculatedRows??0,provenance=job.calculationProvenance;
        if(!integer(calculatedBlocks)||calculatedBlocks>job.blocks||!integer(calculatedRows)||calculatedRows>job.rows||(calculatedBlocks===0)!==(calculatedRows===0)||(calculatedBlocks===job.blocks)!==(calculatedRows===job.rows)||calculatedBlocks>calculatedRows||calculatedBlocks>0&&typeof provenance!=='string'||provenance!==undefined&&(typeof provenance!=='string'||!provenance||provenance.length>8192))throw Error('csvStageConflict');
        let configuration;
        if(job.configuration!==undefined){
            const v=job.configuration;
            if(!v||typeof v!=='object'||Array.isArray(v)||!['who','us','intergrowth'].includes(v.growthProfile)||typeof v.extended!=='boolean'||!['g','kg'].includes(v.weightUnit)||!['cm','m','mm'].includes(v.heightUnit)||!['mm','cm'].includes(v.muacUnit)||!['iso','dmy','mdy'].includes(v.dateFormat)||!['text','who12','zeroone'].includes(v.oedemaCodes))throw Error('csvStageConflict');
            if(v.mapping!==undefined&&(!v.mapping||typeof v.mapping!=='object'||Array.isArray(v.mapping)||Object.entries(v.mapping).some(([k,h])=>!CSVManager.fields.includes(k)||typeof h!=='string'||h.length>200)))throw Error('csvStageConflict');
            configuration={growthProfile:v.growthProfile,extended:v.extended,weightUnit:v.weightUnit,heightUnit:v.heightUnit,muacUnit:v.muacUnit,dateFormat:v.dateFormat,oedemaCodes:v.oedemaCodes,...(v.mapping?{mapping:Object.fromEntries(Object.entries(v.mapping).sort(([a],[b])=>a<b?-1:a>b?1:0))}:{})};
        }
        return {jobId:job.jobId,version:1,fingerprint:job.fingerprint,bytes:job.bytes,configDigest:job.configDigest,blockRows:job.blockRows,blockChars:job.blockChars,blocks:job.blocks,rows:job.rows,lastDigest:job.lastDigest,calculatedBlocks,calculatedRows,...(provenance===undefined?{}:{calculationProvenance:provenance}),...(configuration?{configuration}:{})};
    }
    static checkBlock(meta,block){
        const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
        if(!block||!Number.isSafeInteger(block.ordinal)||block.ordinal<0||block.ordinal>=meta.blocks||!Number.isSafeInteger(block.first)||block.first<1||!Number.isSafeInteger(block.last)||block.last<block.first||block.last>meta.rows||!hex(block.sourceDigest)||!hex(block.previousDigest)||!Array.isArray(block.entries)||block.entries.length!==block.last-block.first+1||block.entries.length>meta.blockRows)throw Error('csvStageConflict');
        if(block.ordinal<meta.calculatedBlocks?(!Array.isArray(block.results)||block.results.length!==block.entries.length||block.last>meta.calculatedRows||(block.ordinal===meta.calculatedBlocks-1&&block.last!==meta.calculatedRows)):block.results!==undefined)throw Error('csvStageConflict');
        const ids=new Set(),visits=new Set(),results=new Set();
        for(let i=0;i<block.entries.length;i++){
            const child=block.entries[i];
            HistoryManager.checkChild(child);
            if(typeof child.visitId!=='string'||!child.visitId||child.visitId.length>200)throw Error('csvStageConflict');
            if(ids.has(child.id)||visits.has(child.visitId))throw Error('csvStageIdentityCollision');
            ids.add(child.id);visits.add(child.visitId);
            if(block.results){
                const result=block.results[i];
                HistoryManager.checkResult(result,new Set([child.id]));HistoryManager.checkPair(child,result);
                if(results.has(result.id))throw Error('csvStageIdentityCollision');results.add(result.id);
            }
        }
    }
    static async write(store,jobId,sink,password,{cancelled=()=>false,progress=()=>{}}={}){
        const job=await store.job(jobId);
        if(job?.status!=='verified')throw Error('csvStageConflict');
        const meta=this.metadata(job),self=this;
        async function* records(){
            yield {type:'meta',format:'zscore-large-import',version:1,meta};
            let rows=0,previous=meta.configDigest;
            for(let ordinal=0;ordinal<meta.blocks;ordinal++){
                if(cancelled())throw Error('csvCancelled');
                const raw=await store.readBlock(jobId,ordinal);
                const block={ordinal:raw.ordinal,first:raw.first,last:raw.last,sourceDigest:raw.sourceDigest,previousDigest:raw.previousDigest,entries:raw.entries,...(ordinal<meta.calculatedBlocks?{results:raw.results}:{})};
                self.checkBlock(meta,block);
                if(block.first!==rows+1||block.ordinal!==ordinal||block.previousDigest!==previous)throw Error('csvStageConflict');
                rows=block.last;previous=block.sourceDigest;
                yield {type:'block',block};progress(rows);
            }
            if(rows!==meta.rows||previous!==meta.lastDigest)throw Error('csvStageConflict');
            yield {type:'end',rows,blocks:meta.blocks,lastDigest:previous,calculatedRows:meta.calculatedRows,calculatedBlocks:meta.calculatedBlocks};
        }
        await this.codec().write(sink,password,records(),{cancelled});return meta;
    }
    static async restore(store,file,password,{cancelled=()=>false,progress=()=>{}}={}){
        let meta=null,tag=null,rows=0,blocks=0,previous=null,terminal=false;
        for await(const {value,digest,archiveTag} of this.codec().read(file,password,{cancelled})){
            if(cancelled())throw Error('csvCancelled');
            if(terminal||!value||typeof value!=='object')throw Error('encryptedInvalid');
            if(!meta){
                if(value.type!=='meta'||value.format!=='zscore-large-import'||value.version!==1)throw Error('encryptedInvalid');
                meta=this.metadata(value.meta);tag=archiveTag;previous=meta.configDigest;
                await store.beginRestore(meta,tag);continue;
            }
            if(value.type==='block'){
                const b=value.block;this.checkBlock(meta,b);
                if(b.ordinal!==blocks||b.first!==rows+1||b.previousDigest!==previous)throw Error('csvStageConflict');
                // Preserve only the explicit archive block fields.
                const block={ordinal:b.ordinal,first:b.first,last:b.last,sourceDigest:b.sourceDigest,previousDigest:b.previousDigest,entries:b.entries,...(b.results?{results:b.results}:{})};
                await store.appendRestore(meta.jobId,block,digest,tag);
                blocks++;rows=b.last;previous=b.sourceDigest;progress(rows);continue;
            }
            if(value.type!=='end'||blocks!==meta.blocks||rows!==meta.rows||previous!==meta.lastDigest||value.rows!==rows||value.blocks!==blocks||value.lastDigest!==previous||value.calculatedRows!==meta.calculatedRows||value.calculatedBlocks!==meta.calculatedBlocks)throw Error('encryptedInvalid');
            terminal=true;
        }
        if(cancelled())throw Error('csvCancelled');
        if(!terminal)throw Error('encryptedInvalid');
        // Publication only after authenticated terminal record and exact EOF.
        return store.finishRestore(meta,tag);
    }
}
CSVManager.resultsWithFenton = function(entries, lang = 'fr', t = k => k) {
    const Fenton = typeof module !== 'undefined' && module.exports ? require('./fenton-client.js') : globalThis.FentonClient;
    const localEntries = entries.filter(e => (e?.result?.referenceFamily || e?.output?.referenceFamily) !== 'FENTON2025');
    const fentonEntries = entries.filter(e => (e?.result?.referenceFamily || e?.output?.referenceFamily) === 'FENTON2025');
    const localCsv = localEntries.length ? CSVManager.results(localEntries, lang, t) : '';
    const fentonCsv = fentonEntries.length && Fenton ? [Fenton.csvHeader, ...fentonEntries.map(e => Fenton.csvRow(e))].join('\r\n') + '\r\n' : '';
    return { localCsv, fentonCsv, localCount: localEntries.length, fentonCount: fentonEntries.length };
};
if (typeof module !== 'undefined' && module.exports) module.exports = { CSVManager, PersonalCSVStage, MassCSVArchive };
else {window.CSVManager = CSVManager;window.PersonalCSVStage=PersonalCSVStage;window.MassCSVArchive=MassCSVArchive;}
