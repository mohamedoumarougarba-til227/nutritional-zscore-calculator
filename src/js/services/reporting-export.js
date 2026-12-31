/** Offline aggregate interchange. Counts measurement rows, never admissions or unique people.
 * DHIS2 metadata must come from the receiving organisation. No remote requests.
 */
const ReportingNutrition=typeof module!=='undefined'&&module.exports?require('./nutrition-assessment.js').NutritionAssessment:globalThis.NutritionAssessment;
class ReportingExport {
    static metrics=['rows','eligible6to59','muacMissing','muacSevere','muacModerate','muacNotLow','nutritionSevere','nutritionModerateCriteria','nutritionIncomplete','dangerPresent'];
    static validPeriod(period) { return typeof period==='string'&&/^\d{4}(0[1-9]|1[0-2])$/.test(period); }
    static measurementPeriod(date) {
        if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
        const time=Date.parse(date+'T00:00:00Z');
        return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date?date.slice(0,7).replace('-',''):null;
    }
    static checkReport(report) {
        const fail=()=>{throw new Error('reportAggregateInvalid');};
        if(!report||report.format!=='zscore-measurement-aggregate'||report.version!==1||report.unit!=='measurement-rows'||!this.validPeriod(report.period))fail();
        const counts=report.counts;
        if(!counts||typeof counts!=='object'||Array.isArray(counts)||JSON.stringify(Object.keys(counts).sort())!==JSON.stringify(this.metrics.slice().sort()))fail();
        if([...Object.values(counts),report.excluded,report.unassessed].some(n=>!Number.isSafeInteger(n)||n<0))fail();
        if(report.assessmentReferences!==undefined&&(!Array.isArray(report.assessmentReferences)||!report.assessmentReferences.length||report.assessmentReferences.length>8||new Set(report.assessmentReferences).size!==report.assessmentReferences.length||report.assessmentReferences.some(v=>typeof v!=='string'||!/^[-A-Za-z0-9.]{1,100}$/.test(v))))fail();
        if(counts.eligible6to59>counts.rows||counts.dangerPresent>counts.rows||report.unassessed>counts.rows)fail();
        for(const group of [['muacMissing','muacSevere','muacModerate','muacNotLow'],['nutritionSevere','nutritionModerateCriteria','nutritionIncomplete']]){
            if(group.reduce((sum,key)=>sum+counts[key],0)>counts.eligible6to59)fail();
        }
        return true;
    }
    static aggregate(entries,period) {
        if(!this.validPeriod(period))throw new Error('reportPeriodInvalid');
        const counts=Object.fromEntries(this.metrics.map(k=>[k,0]));
        let excluded=0,unassessed=0;const assessmentReferences=new Set();
        for(const {child:c,result:r}of entries){
            if(this.measurementPeriod(c?.measurementDate)!==period){excluded++;continue;}
            counts.rows++;
            const eligible=!['intergrowth','fenton-growth','fenton-birthsize'].includes(c.growthProfile)&&Number.isFinite(c.totalAgeMonths)&&c.totalAgeMonths>=6&&c.totalAgeMonths<60;
            if(eligible)counts.eligible6to59++;
            const n=r?.nutrition;
            if(n?.reference)assessmentReferences.add(n.reference);
            if(n?.version!==1){unassessed++;if(eligible){counts.nutritionIncomplete++;if(c.muac===undefined||c.muac==='')counts.muacMissing++;}continue;}
            if(n.reasons.includes('dangerPresent'))counts.dangerPresent++;
            if(!eligible)continue;
            if(['muacMissing','muacSevere','muacModerate','muacNotLow'].includes(n.muac))counts[n.muac]++;
            if(['nutritionSevere','nutritionModerateCriteria','nutritionIncomplete'].includes(n.category))counts[n.category]++;
        }
        const report={format:'zscore-measurement-aggregate',version:1,period,unit:'measurement-rows',counts,excluded,unassessed};
        // Keep legacy reports unchanged; new national contexts must retain their provenance.
        if([...assessmentReferences].some(reference=>ReportingNutrition.isNational({reference})))report.assessmentReferences=[...assessmentReferences].sort();
        this.checkReport(report);return report;
    }
    static dhis2(report,profile) {
        this.checkReport(report);
        const uid=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9]{10}$/.test(value);
        if(!profile||profile.format!=='zscore-dhis2-mapping'||profile.version!==1||profile.unit!=='measurement-rows'||!uid(profile.orgUnit)||!uid(profile.dataSet)||!Array.isArray(profile.mappings)||!profile.mappings.length||profile.mappings.length>this.metrics.length)throw new Error('reportMappingInvalid');
        if(report.assessmentReferences?.some(reference=>ReportingNutrition.isNational({reference}))&&JSON.stringify(profile.assessmentReferences)!==JSON.stringify(report.assessmentReferences))throw new Error('reportProtocolMappingRequired');
        const seen=new Set(),metrics=new Set();
        const dataValues=profile.mappings.map(m=>{
            if(!this.metrics.includes(m.metric)||!uid(m.dataElement)||!uid(m.categoryOptionCombo)||metrics.has(m.metric))throw new Error('reportMappingInvalid');
            const coordinate=m.dataElement+':'+m.categoryOptionCombo;
            if(seen.has(coordinate))throw new Error('reportMappingInvalid');seen.add(coordinate);metrics.add(m.metric);
            const value=report.counts[m.metric];if(!Number.isSafeInteger(value)||value<0)throw new Error('reportMappingInvalid');
            return {dataElement:m.dataElement,categoryOptionCombo:m.categoryOptionCombo,value:String(value)};
        });
        // Explicit unit opt-in prevents relabelling row counts as patient/admission counts.
        return {dataSet:profile.dataSet,period:report.period,orgUnit:profile.orgUnit,dataValues};
    }
    static ageBand(months) {
        if(!Number.isFinite(months)||months<0)return 'unknown';
        if(months<6)return 'lt6m';
        if(months<24)return '6to23m';
        if(months<60)return '24to59m';
        return 'ge60m';
    }
    /**
     * SNIS/DHIS2 B07-B10 offline detailed measurement-row aggregate.
     * Preserves unit='measurement-rows' (never patients/admissions/episodes), separates zero vs unassessed vs excluded,
     * flags duplicate candidates without silent deduplication, and surfaces small-cell warnings without inventing rules.
     */
    static aggregateDetailed(entries,period,{smallCellThreshold=5}={}) {
        if(!Number.isSafeInteger(smallCellThreshold)||smallCellThreshold<2)throw Error('reportAggregateInvalid');
        const base=this.aggregate(entries,period);
        const bands=['lt6m','6to23m','24to59m','6to59m','ge60m','unknown'];
        const sexes=['M','F','unknown'];
        const disaggregations={};
        for(const b of bands){disaggregations[b]={M:0,F:0,unknown:0,total:0};}
        const referenceFamilies=new Set();
        const seenFingerprints=new Set();
        let duplicateCandidates=0;
        for(const {child:c,result:r}of entries){
            if(this.measurementPeriod(c?.measurementDate)!==period)continue;
            const sex=sexes.includes(c?.gender)?c.gender:'unknown';
            const band=this.ageBand(c?.totalAgeMonths);
            disaggregations[band][sex]++;disaggregations[band].total++;
            if(band==='6to23m'||band==='24to59m'){disaggregations['6to59m'][sex]++;disaggregations['6to59m'].total++;}
            if(r?.referenceFamily)referenceFamilies.add(r.referenceFamily);
            if(c?.caseId){
                const fp=[String(c.caseId).trim(),c.measurementDate,c.growthProfile||'who',c.gender||'',c.weight??'',c.height??'',c.muac??''].join('|');
                if(seenFingerprints.has(fp))duplicateCandidates++;else seenFingerprints.add(fp);
            }
        }
        const smallCellWarnings=[];
        if(Number.isSafeInteger(smallCellThreshold)&&smallCellThreshold>1){
            for(const [k,v]of Object.entries(base.counts))if(v>0&&v<smallCellThreshold)smallCellWarnings.push({scope:'metric',key:k,count:v,threshold:smallCellThreshold});
            for(const b of bands)for(const s of [...sexes,'total'])if(disaggregations[b][s]>0&&disaggregations[b][s]<smallCellThreshold)smallCellWarnings.push({scope:'disaggregation',key:`${b}:${s}`,count:disaggregations[b][s],threshold:smallCellThreshold});
        }
        return {
            ...base,
            format:'zscore-measurement-aggregate-detailed',
            version:2,
            disaggregations,
            referenceFamilies:[...referenceFamilies].sort(),
            duplicateCandidates,
            smallCellWarnings
        };
    }
    /**
     * SNIS/DHIS2 B11-B13 printable human-review summary, explicitly distinct from importable DHIS2 payloads.
     */
    static printableSummary(report,lang='fr') {
        if(!report||!['zscore-measurement-aggregate','zscore-measurement-aggregate-detailed'].includes(report.format)||report.unit!=='measurement-rows')throw new Error('reportAggregateInvalid');
        if(report.format==='zscore-measurement-aggregate-detailed'&&report.version!==2)throw Error('reportAggregateInvalid');
        this.checkReport(report.version===2&&report.format==='zscore-measurement-aggregate-detailed'?{...report,format:'zscore-measurement-aggregate',version:1}:report);
        const labels={
            fr:{title:'Synthèse imprimable (relecture humaine — non importable DHIS2)',period:'Période',unit:'Unité : fiches de mesure (jamais enfants uniques ni admissions)',excluded:'Fiches hors période / date invalide',unassessed:'Fiches non évaluées',dups:'Doublons potentiels signalés (non dédupliqués)',small:'Avertissements petits effectifs'},
            en:{title:'Printable summary (human review — not a DHIS2 import file)',period:'Period',unit:'Unit: measurement rows (never unique children or admissions)',excluded:'Out-of-period / invalid date rows',unassessed:'Unassessed rows',dups:'Potential duplicate rows flagged (not deduplicated)',small:'Small-cell warnings'},
            ar:{title:'ملخص قابل للطباعة (للمراجعة البشرية — ليس ملف استيراد DHIS2)',period:'الفترة',unit:'الوحدة: صفوف القياس (ليست أطفالاً فريدين ولا حالات قبول)',excluded:'صفوف خارج الفترة أو بتاريخ غير صالح',unassessed:'صفوف غير مقيّمة',dups:'صفوف مكررة محتملة (دون إزالة تلقائية)',small:'تنبيهات الأعداد الصغيرة'}
        }[lang]||{title:'Printable summary',period:'Period',unit:'Unit: measurement rows',excluded:'Excluded',unassessed:'Unassessed',dups:'Duplicate candidates',small:'Small-cell warnings'};
        const lines=[
            `# ${labels.title}`,
            `- ${labels.period}: ${report.period}`,
            `- ${labels.unit}`,
            `- ${labels.excluded}: ${report.excluded}`,
            `- ${labels.unassessed}: ${report.unassessed}`,
            ...(typeof report.duplicateCandidates==='number'?[`- ${labels.dups}: ${report.duplicateCandidates}`]:[]),
            ...(Array.isArray(report.smallCellWarnings)?[`- ${labels.small}: ${report.smallCellWarnings.length}`]:[]),
            '',
            '| Metric | Count |',
            '|---|---:|',
            ...Object.entries(report.counts).map(([k,v])=>`| ${k} | ${v} |`)
        ];
        return {kind:'printable-review-not-dhis2-import',period:report.period,unit:'measurement-rows',text:lines.join('\n')};
    }
    /**
     * SNIS/DHIS2 B14 Aggregate export with recipient-controlled zeroIsSignificant handling (zero invented UIDs, offline).
     */
    static dhis2Aggregate(report,profile) {
        if(report?.format==='zscore-measurement-aggregate-detailed'&&report.version!==2)throw Error('reportAggregateInvalid');
        if(profile?.zeroIsSignificant!==undefined&&typeof profile.zeroIsSignificant!=='boolean')throw Error('reportMappingInvalid');
        const normalized=report?.format==='zscore-measurement-aggregate-detailed'
            ?{format:'zscore-measurement-aggregate',version:1,period:report.period,unit:report.unit,counts:report.counts,excluded:report.excluded,unassessed:report.unassessed,...(report.assessmentReferences?{assessmentReferences:report.assessmentReferences}:{})}
            :report;
        const out=this.dhis2(normalized,profile);
        const zeroIsSignificant=profile?.zeroIsSignificant!==false;
        return {
            ...out,
            dataValues:zeroIsSignificant?out.dataValues:out.dataValues.filter(dv=>dv.value!=='0')
        };
    }
    /**
     * SNIS/DHIS2 B15 strictly separate offline Event/Tracker draft (potentially identifying, no network calls, zero aggregate mixing).
     */
    static dhis2EventDraft(entries,profile) {
        const uid=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9]{10}$/.test(value);
        const allowed=new Set(['gender','ageMonths','referenceFamily','nutritionCategory','muacStatus']);
        const fields=new Set(),elements=new Set();
        if(!profile||profile.format!=='zscore-dhis2-event-mapping'||profile.version!==1||!uid(profile.orgUnit)||!uid(profile.program)||!uid(profile.programStage)||!Array.isArray(profile.dataElements)||!profile.dataElements.length)throw new Error('reportEventMappingInvalid');
        for(const de of profile.dataElements){
            if(!de||!uid(de.dataElement)||typeof de.field!=='string'||!allowed.has(de.field))throw new Error('reportEventPiiForbidden');
            if(fields.has(de.field)||elements.has(de.dataElement))throw Error('reportEventMappingInvalid');
            fields.add(de.field);elements.add(de.dataElement);
        }
        const events=[];
        for(const {child:c,result:r}of entries){
            if(!this.measurementPeriod(c?.measurementDate))continue;
            const dataValues=[];
            for(const de of profile.dataElements){
                let val=null;
                if(de.field==='gender')val=c?.gender??null;
                else if(de.field==='ageMonths')val=Number.isFinite(c?.totalAgeMonths)?String(c.totalAgeMonths):null;
                else if(de.field==='referenceFamily')val=r?.referenceFamily??null;
                else if(de.field==='nutritionCategory')val=r?.nutrition?.category??null;
                else if(de.field==='muacStatus')val=r?.nutrition?.muac??null;
                if(val!==null&&val!=='')dataValues.push({dataElement:de.dataElement,value:String(val)});
            }
            events.push({program:profile.program,programStage:profile.programStage,orgUnit:profile.orgUnit,eventDate:c.measurementDate,status:'COMPLETED',dataValues});
        }
        return {format:'zscore-dhis2-event-draft',version:1,mode:'offline-draft-sensitive',events};
    }
}
if(typeof module!=='undefined'&&module.exports)module.exports={ReportingExport};else window.ReportingExport=ReportingExport;
