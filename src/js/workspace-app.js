/** Public, local-first workspace: no administrator credentials and no remote mutation API. */
const NutritionUI=typeof module!=='undefined'&&module.exports?require('./services/nutrition-assessment.js').NutritionAssessment:globalThis.NutritionAssessment;
const SecureBackup=typeof module!=='undefined'&&module.exports?require('./services/encrypted-backup.js').EncryptedBackup:globalThis.EncryptedBackup;
const ReportingUI=typeof module!=='undefined'&&module.exports?require('./services/reporting-export.js').ReportingExport:globalThis.ReportingExport;
const SupplementaryUI=typeof module!=='undefined'&&module.exports?require('./services/supplementary-growth.js').SupplementaryGrowth:globalThis.SupplementaryGrowth;
const ProfileUI=typeof module!=='undefined'&&module.exports?require('./services/growth-profile.js').GrowthProfile:globalThis.GrowthProfile;
const PretermUI=typeof module!=='undefined'&&module.exports?require('./services/reference-intergrowth.js').IntergrowthPostnatal:globalThis.IntergrowthPostnatal;
const QualityUI=typeof module!=='undefined'&&module.exports?require('./services/lot-quality.js').LotQuality:globalThis.LotQuality;
const CentileUI=typeof module!=='undefined'&&module.exports?require('./services/percentile-display.js').PercentileDisplay:globalThis.PercentileDisplay;
const DateUI=typeof module!=='undefined'&&module.exports?require('./services/pdf-manager.js').PDFManager:typeof PDFManager!=='undefined'?PDFManager:null;
const DraftHistoryUI=typeof module!=='undefined'&&module.exports?require('./services/history-manager.js').HistoryManager:globalThis.HistoryManager;
const LanguageUI=typeof module!=='undefined'&&module.exports?require('./workspace-bootstrap.js').ReleaseGuard:globalThis.ReleaseGuard;
const FentonUI=typeof module!=='undefined'&&module.exports?require('./services/fenton-client.js'):globalThis.FentonClient;
// Local image viewer: no requests, no persisted chart or viewport data.
function defineFentonImageViewer(){
    if(!globalThis.customElements||customElements.get('fenton-image-viewer'))return;
    customElements.define('fenton-image-viewer',class extends HTMLElement{
        connectedCallback(){
            if(this.controller)return;
            const img=this.querySelector('img'),stage=this.querySelector('.fenton-image-stage'),range=this.querySelector('input'),label=this.querySelector('output');
            if(!img||!stage||!range||!label)return;
            const abort=new AbortController(),listen=(el,event,fn,options={})=>el.addEventListener(event,fn,{...options,signal:abort.signal});
            this.controller=abort;
            const controls=this.querySelector('.fenton-image-controls'),rotate=this.querySelector('[data-fenton-rotate]');
            const points=new Map();let zoom=1,x=0,y=0,w=0,h=0,angle=[0,90,180,270].includes(Number(this.dataset?.rotation))?Number(this.dataset.rotation):0,timer=0,dragged=false,pinch=null,origin=null;
            const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
            const render=()=>{
                if(!img.naturalWidth||!this.clientWidth||!stage.clientHeight)return;
                const gap=parseFloat(getComputedStyle(this).columnGap)||0;
                const available=Math.max(1,this.clientWidth-controls.offsetWidth-gap);
                const sideways=angle%180!==0;
                const rw=sideways?img.naturalHeight:img.naturalWidth,rh=sideways?img.naturalWidth:img.naturalHeight;
                const fit=Math.min(Math.max(1,available-2)/rw,Math.max(1,stage.clientHeight-2)/rh,1);
                w=img.naturalWidth*fit;h=img.naturalHeight*fit;
                const bw=rw*fit*zoom,bh=rh*fit*zoom;
                // The portrait frame grows into the available horizontal space, never beyond its parent.
                this.style.setProperty('--fenton-stage-width',Math.min(available,Math.ceil(bw+2))+'px');
                const maxX=Math.max(0,(bw-stage.clientWidth)/2),maxY=Math.max(0,(bh-stage.clientHeight)/2);
                x=clamp(x,-maxX,maxX);y=clamp(y,-maxY,maxY);
                img.style.width=(w*zoom)+'px';img.style.height=(h*zoom)+'px';
                img.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) rotate('+angle+'deg)';
                range.value=String(Math.round(zoom*100));label.textContent=range.value+'%';
                range.setAttribute('aria-valuetext',label.textContent);
                stage.classList.toggle('is-zoomed',zoom>1.001);
            };
            const measure=()=>render();
            const setZoom=(next,cx=stage.clientWidth/2,cy=stage.clientHeight/2)=>{
                next=clamp(next,1,5);const ratio=next/zoom;
                x=(x-(cx-stage.clientWidth/2))*ratio+cx-stage.clientWidth/2;
                y=(y-(cy-stage.clientHeight/2))*ratio+cy-stage.clientHeight/2;
                zoom=next;if(zoom===1){x=0;y=0;}render();
            };
            const reset=()=>{zoom=1;x=0;y=0;render();};
            const turn=()=>{angle=(angle+90)%360;zoom=1;x=0;y=0;render();};
            const stopClick=()=>{clearTimeout(timer);timer=0;};
            const local=p=>{const r=stage.getBoundingClientRect();return {x:p.clientX-r.left,y:p.clientY-r.top};};
            const open=()=>{
                if(this.hasAttribute('data-modal')||this.modal?.open||!this.isConnected||!img.naturalWidth)return;
                const dialog=document.createElement('dialog');dialog.className='fenton-lightbox';
                dialog.setAttribute('aria-label',img.alt);
                const close=document.createElement('button');close.type='button';close.className='btn fenton-lightbox-close';close.textContent='×';close.setAttribute('aria-label',this.dataset.closeLabel);
                const clone=this.cloneNode(true);clone.setAttribute('data-modal','');clone.dataset.rotation=String(angle);clone.removeAttribute('style');clone.querySelector('img').removeAttribute('style');
                const cloneOut=clone.querySelector('output'),cloneStage=clone.querySelector('.fenton-image-stage');
                if(cloneOut)cloneOut.textContent='100%';if(cloneStage)cloneStage.classList.remove('is-zoomed');
                dialog.append(close,clone);document.body.append(dialog);this.modal=dialog;
                close.addEventListener('click',()=>dialog.close());
                dialog.addEventListener('click',e=>{if(e.target===dialog||e.target===clone)dialog.close();});
                dialog.addEventListener('close',()=>{dialog.remove();this.modal=null;if(this.isConnected)stage.focus({preventScroll:true});},{once:true});
                dialog.showModal();close.focus({preventScroll:true});
            };
            listen(img,'load',measure);this.observer=new ResizeObserver(measure);this.observer.observe(this);
            listen(range,'input',()=>setZoom(Number(range.value)/100));
            if(rotate)listen(rotate,'click',turn);
            listen(stage,'wheel',e=>{e.preventDefault();stopClick();const p=local(e);setZoom(zoom*Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1),-250,250)*.0025),p.x,p.y);},{passive:false});
            listen(stage,'pointerdown',e=>{
                if(e.pointerType==='mouse'&&e.button!==0)return;
                const p={x:e.clientX,y:e.clientY};if(!points.size){dragged=false;pinch=null;origin=p;}points.set(e.pointerId,p);stage.setPointerCapture(e.pointerId);
                if(points.size>=2){dragged=true;stopClick();const [a,b]=points.values();pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),cx:(a.x+b.x)/2,cy:(a.y+b.y)/2};}
            });
            listen(stage,'pointermove',e=>{
                const old=points.get(e.pointerId);if(!old)return;const p={x:e.clientX,y:e.clientY};points.set(e.pointerId,p);
                if(points.size>=2){const [a,b]=points.values(),distance=Math.hypot(a.x-b.x,a.y-b.y),cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
                    if(pinch&&pinch.distance>0){const rect=stage.getBoundingClientRect();setZoom(zoom*distance/pinch.distance,pinch.cx-rect.left,pinch.cy-rect.top);x+=cx-pinch.cx;y+=cy-pinch.cy;render();}
                    pinch={distance,cx,cy};dragged=true;
                }else if(dragged||Math.hypot(p.x-origin.x,p.y-origin.y)>3){dragged=true;stopClick();x+=p.x-old.x;y+=p.y-old.y;render();}
            });
            const end=e=>{points.delete(e.pointerId);pinch=null;if(e.type!=='pointerup'){dragged=true;stopClick();}};
            listen(stage,'pointerup',end);listen(stage,'pointercancel',end);listen(stage,'lostpointercapture',e=>{if(points.has(e.pointerId))end(e);});
            listen(stage,'click',e=>{if(dragged){dragged=false;return;}if(e.detail>=2||timer){stopClick();reset();return;}timer=setTimeout(()=>{timer=0;if(!this.hasAttribute('data-modal'))open();},300);});
            listen(stage,'dblclick',e=>{e.preventDefault();stopClick();reset();});
            listen(stage,'keydown',e=>{if(!['Enter',' ','+','-','0','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
                e.preventDefault();if(e.key==='Enter'||e.key===' '){open();return;}if(e.key==='0'){reset();return;}
                if(e.key==='+')setZoom(zoom*1.2);else if(e.key==='-')setZoom(zoom/1.2);else{x+=e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0;y+=e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0;render();}
            });
            this.cleanup=stopClick;measure();
        }
        disconnectedCallback(){this.controller?.abort();this.controller=null;this.observer?.disconnect();this.cleanup?.();if(this.modal?.open)this.modal.close();}
    });
}

class WorkspaceApp {
    static version = '5.18.4';
    static resultIndicators(result) { return result?.applicableIndicators||ClinicalEngine.indicators; }
    static profileLabelKey(profile) {
        if(profile==='fenton-growth')return 'profileFentonGrowth';
        if(profile==='fenton-birthsize')return 'profileFentonBirthsize';
        if(profile==='intergrowth')return 'profileINTERGROWTH';
        if(profile==='us')return 'profileUS';
        return 'profileWHO';
    }
    static availableProfiles(){return ['who','us','intergrowth',...(FentonUI?.isEnabled?.()?['fenton-growth','fenton-birthsize']:[])];}
    // The UI groups Fenton; persistence and calculation still use the two exact profile IDs.
    static fentonProfileMode(profile){return profile==='fenton-birthsize'?'fenton-birthsize':'fenton-growth';}
    static profileChoices(profile){
        return [['who','profileWHO'],['us','profileUS'],['intergrowth','profileINTERGROWTH'],...(FentonUI?.isEnabled?.()?[[WorkspaceApp.fentonProfileMode(profile),'profileFentonOnline']]:[])];
    }
    // The engine accepts national PCIMA only with the explicit WHO profile.
    // A legacy incompatible choice remains visible until the user explicitly corrects it.
    static careChoices(profile,current){
        return [['','careWHO'],...([['niger2025','careNiger2025'],['niger2023','careNiger2023']].filter(([id])=>profile==='who'||id===current))];
    }
    static careConflict(profile,current){return profile!=='who'&&['niger2023','niger2025'].includes(current);}
    static showIntergrowthContextField(data,key){return data.growthProfile!=='intergrowth'||Boolean(data[key]);}
    // Only hide empty, demonstrably inapplicable observations. Unknown age/weight never implies a clinical branch.
    static inactiveEntryFields(raw){
        const inactive=new Set(),profile=raw?.growthProfile||'who';
        if(!['who','us'].includes(profile))return inactive;
        let days,months;
        try{
            const num=(v,min,max)=>ClinicalEngine.numeric(v,min,max,'ageInvalid');
            if(raw.ageMode==='days'){days=num(raw.ageDays,0,7305);months=days/30.4375;}
            else if(raw.ageMode==='dates'){days=ClinicalEngine.dateDays(raw.measurementDate)-ClinicalEngine.dateDays(raw.birthDate);months=days/30.4375;}
            else if(raw.ageMode==='months'){months=num(raw.ageYears,0,19)*12+num(raw.ageMonths,0,11);days=Math.floor(months*30.4375+.5);}
            else if(raw.ageMode==='totalMonths'){months=num(ClinicalEngine.decimal(raw.ageTotalMonths,'ageInvalid'),0,240);days=Math.floor(months*30.4375+.5);}
            if(!Number.isFinite(months)||!Number.isFinite(days)||months<0)return inactive;
        }catch(_){return inactive;}
        if(days<91||months>=60||days>1826){inactive.add('tricepsSkinfold');inactive.add('subscapularSkinfold');}
        if(months>=60||days>1826)inactive.add('headCircumference');
        if(months>=60){
            for(const k of NutritionUI.observationsFor(raw))inactive.add(k);
            inactive.add('muac');
        }else if(raw.careProtocol==='niger2025'||raw.careProtocol==='niger2023'){
            let infant=months<6;
            if(!infant){try{infant=ClinicalEngine.decimal(raw.weight,'weightInvalid')*(raw.weightUnit==='kg'?1000:1)<3000;}catch(_){return inactive;}}
            if(infant)for(const k of ['previousSevereWasting','moderateRelapse','notRecovering','comorbidity','highRiskContext'])inactive.add(k);
            else for(const k of ['breastfeeding','prematureOrLowBirthWeight','maternalRisk','maternalDanger'])inactive.add(k);
        }
        return inactive;
    }
    static entryEmpty(raw,key){return raw[key]===undefined||raw[key]===null||raw[key]==='';}
    static syncEntryScope(form,raw){
        const profile=raw?.growthProfile||'who';
        if(!['who','us'].includes(profile))return;
        const inactive=WorkspaceApp.inactiveEntryFields(raw);
        for(const node of form.querySelectorAll('[data-field]')){
            const key=node.dataset.field;
            if(!['headCircumference','tricepsSkinfold','subscapularSkinfold',...(NutritionUI?.inputFields||[])].includes(key)||key==='careProtocol')continue;
            node.hidden=inactive.has(key)&&WorkspaceApp.entryEmpty(raw,key);
        }
        const section=form.querySelector('.additional-fields, .other-fields-supplements');
        if(section){const fields=[...section.querySelectorAll('[data-field]')];if(fields.length)section.hidden=fields.every(f=>f.hidden);}
    }
    static errorKey(errorOrKey){
        const raw=typeof errorOrKey==='string'?errorOrKey:String(errorOrKey?.code||errorOrKey?.message||'error');
        return raw.split(':',1)[0]||'error';
    }
    compactFieldLabel(key,text){
        if(this.prefs?.language==='fr'){
            const breaks={measurementDate:['Date de','mesure'],headCircumference:['Périmètre','crânien (cm)']};
            if(breaks[key])return breaks[key].map(part=>'<span class="entry-label-line">'+this.esc(part)+'</span>').join(' ');
        }
        return this.esc(text);
    }
    static fentonModeChoices(){return [['fenton-growth','fentonModeGrowth'],['fenton-birthsize','fentonModeBirth']];}
    fentonModeHTML(prefix,profile){
        return `<div class="field fenton-mode-field"><div class="field-label"><label for="${prefix}-fentonMode">${this.t('fentonEvaluationType')}</label></div><select id="${prefix}-fentonMode">${WorkspaceApp.fentonModeChoices().map(([value,key])=>`<option value="${value}"${value===profile?' selected':''}>${this.esc(this.t(key))}</option>`).join('')}</select></div>`;
    }
    static draftForProfile(draft,profile) {
        if(FentonUI?.isFentonProfile(profile)&&FentonUI.isEnabled()){
            return {...draft,growthProfile:profile,ageMode:'pma',careProtocol:'',postmenstrualDays:draft.growthProfile===profile?draft.postmenstrualDays:'',gestationalAgeWeeks:draft.growthProfile===profile?draft.gestationalAgeWeeks:'',gestationalAgeDays:draft.growthProfile===profile?draft.gestationalAgeDays:'',birthGestationalDays:draft.growthProfile===profile?draft.birthGestationalDays:undefined};
        }
        ProfileUI.read({growthProfile:profile});
        if(FentonUI?.isFentonProfile(draft.growthProfile)){
            // PMA is never an interchangeable chronological age.
            return {...draft,growthProfile:profile,ageMode:profile==='intergrowth'?'days':'months',careProtocol:'',postmenstrualDays:'',gestationalAgeWeeks:'',gestationalAgeDays:'',ageDays:'',ageYears:'',ageMonths:'',ageTotalMonths:'',birthDate:'',birthGestationalDays:undefined,fentonAgeFormat:undefined};
        }
        return {...draft,growthProfile:profile,careProtocol:profile==='who'?draft.careProtocol:'',
            ageMode:profile==='intergrowth'&&['months','totalMonths'].includes(draft.ageMode)||profile!=='intergrowth'&&draft.ageMode==='pma'?'days':draft.ageMode};
    }
    static draftForAgeMode(draft,mode) {
        const next={...draft,ageMode:mode};
        if(next.growthProfile==='intergrowth'){
            if(mode==='pma')for(const key of ['ageDays','birthDate','gestationalAgeWeeks','gestationalAgeDays'])next[key]='';
            else next.postmenstrualDays='';
        }
        return next;
    }
    percentileHTML(value,result) {
        if (result?.schemaVersion!==4 || result.percentileVersion!==1 || !Number.isFinite(value?.zscore)) return '';
        const display=CentileUI.text(value,n=>this.number(n,1));
        const label=display===null?this.t('percentileExtreme'):this.t('percentileLabel')+' : '+display;
        return `<span class="centile" title="${this.esc(display===null?label:this.t('centileHelp'))}" aria-label="${this.esc(label)}"><bdi dir="ltr">P ${this.esc(display??'—')}</bdi></span>`;
    }
    constructor() {
        this.storage = new StorageManager(); this.history = new HistoryManager(this.storage);
        this.state = this.emptyWorkspace(); this.page = 'single'; this.historyPage = 0; this.search = '';
        this.batchPage = 0; this.singleEditing = false;
        this.sessions = []; this.preparedImport = null; this.saving = Promise.resolve();
        this.saveState = 'ready'; this.translations = null; this.engine = null; this.offlineState = 'offlineLoading';
        let prefs = {},legacy='';
        try { prefs = JSON.parse(localStorage.getItem('zscore-ui-v2') || '{}')||{}; } catch (_) { /* Keep work independent of optional settings. */ }
        try { legacy=localStorage.getItem('zscore-app-language'); } catch (_) { /* Keep work independent of optional settings. */ }
        this.prefs = { language: LanguageUI.preferredLanguage(prefs.language,legacy), theme: LanguageUI.preferredTheme(prefs.theme) };
        this.prefs.navCollapsed = prefs.navCollapsed === true;
        this.prefs.dateFormat=['auto','dmy','mdy','iso'].includes(prefs.dateFormat)?prefs.dateFormat:'auto';
        this.prefs.timeZone=DateUI.validTimeZone(prefs.timeZone)?prefs.timeZone:'system';
        this.prefs.growthProfile = WorkspaceApp.availableProfiles().includes(prefs.growthProfile)?prefs.growthProfile:'who';
        this.collabNavCollapsed=true;
        this.prefs.careProtocol=WorkspaceApp.defaultCareProtocol(this.prefs.growthProfile,prefs.careProtocol);
        this.state = this.emptyWorkspace();
    }
    static defaultCareProtocol(profile,protocol){return profile==='who'&&['niger2023','niger2025'].includes(protocol)?protocol:'';}
    emptyDraft(growthProfile=this.prefs?.growthProfile||'who') { return { caseId: '', name: '', ageMode: FentonUI?.isFentonProfile(growthProfile)?'pma':growthProfile==='intergrowth'?'days':'months', postmenstrualDays:'', gestationalAgeWeeks:'', gestationalAgeDays:'', ageYears: '', ageMonths: '', ageTotalMonths:'', weightUnit:'g',heightUnit:'cm', ageDays: '', birthDate: '', measurementDate: ClinicalEngine.today(), weight: '', height: '', gender: '', position: '', oedema: '', growthProfile, careProtocol:WorkspaceApp.defaultCareProtocol(growthProfile,this.prefs?.careProtocol) }; }
    emptyWorkspace() { return { version: 1, draft: this.emptyDraft(), batchDraft: this.emptyDraft(), single: null, batch: [], paste: '', mode: 'single', stale: false }; }
    t(key) { if(key==='collaboration')return ({fr:'Espace collaboratif',en:'Collaborative workspace',ar:'مساحة العمل التعاونية'})[this.prefs.language]||'Espace collaboratif';const own=table=>table&&Object.hasOwn(table,key)&&typeof table[key]==='string'?table[key]:'';return own(this.translations?.[this.prefs.language])||own(this.translations?.fr)||String(key??''); }
    esc(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    transfers(){return this.transfer||=new TransferManager(this.storage);}
    transferStatus(done=null){const target=document.getElementById('transfer-status');if(target)target.textContent=done===null?'':typeof done==='number'?this.t('transferProgress').replace('{done}',this.number(done,0)):this.t('transferPreparing');}
    stagesHTML(){
        const info=this.stageInfo,busy=this.stageBusy||this.transferBusy;
        return `<h2 id="stage-copies-title">${this.t('stageTitle')}</h2><p class="hint">${this.t('stageHelp')}</p><div class="toolbar"><button class="btn" data-action="stage-local-copy" ${busy?'disabled':''}>${this.t('stageCreate')}</button><button class="btn" data-action="stage-refresh" ${busy?'disabled':''}>${this.t('stageRefresh')}</button></div>${this.stageBusy?`<p role="status">${this.t('transferPreparing')}</p>`:''}${info?.incomplete?`<p class="notice warn">${this.t('stageDiscoveryPartial')}</p>`:''}${!info?`<p class="meta">${this.t('stageNotLoaded')}</p>`:info.items.length?info.items.map(s=>`<article class="history-item"><div><div class="item-title"><bdi dir="auto">${this.esc(s.fileName||this.t('stageUnnamed'))}</bdi></div><p class="item-sub">${this.t(s.source==='local'?'stageLocal':'stageFile')} · ${this.date(s.createdAt)}<br>${this.t(s.status)} · ${this.formatBytes(s.bytes)}<br><bdi dir="ltr">${this.esc(s.name.slice(-12))}</bdi></p></div><button class="btn" data-action="stage-review" data-name="${this.esc(s.name)}" ${s.available&&!busy?'':'disabled'}>${this.t('stageReview')}</button></article>`).join(''):`<p>${this.t('stageEmpty')}</p>`}${info?`<div class="pagination"><button class="btn" data-action="stage-previous" ${busy||info.page===0?'disabled':''}>${this.t('previous')}</button><span role="status">${this.t('page')} ${info.page+1}/${info.pages} · ${info.total} ${this.t('stageCopies')}</span><button class="btn" data-action="stage-next" ${busy||info.page>=info.pages-1?'disabled':''}>${this.t('next')}</button></div>`:''}`;
    }
    async refreshStages(){
        if(this.stageBusy)return;this.stageBusy=true;const epoch=this.renderEpoch;
        const focus=document.activeElement?.dataset?.action;
        const update=()=>{if(epoch!==this.renderEpoch||this.page!=='history')return;const target=document.getElementById('stage-copies');if(target)target.innerHTML=this.stagesHTML();};update();
        try{this.stageInfo=await this.transfers().listStages(this.stagePage||0);this.stagePage=this.stageInfo.page;}
        catch(_){if(epoch===this.renderEpoch)this.toast('stageListFailed',true);}
        finally{this.stageBusy=false;update();if(['stage-refresh','stage-previous','stage-next'].includes(focus)&&epoch===this.renderEpoch)document.querySelector(`[data-action="${focus}"]`)?.focus();}
    }
    async createLocalCopy(){
        if(this.transferBusy||this.stageBusy)return;this.transferBusy=true;this.transferStatus(true);
        document.querySelectorAll('[data-action="export-backup"],[data-action="password-export"],[data-action="stage-local-copy"]').forEach(b=>{b.disabled=true;});
        try{
            await this.saveImmediate('beforeExport');await this.transfers().createLocalCopy(this.prefs,n=>this.transferStatus(n));this.stagePage=0;
            if(this.page==='history'){this.sessions=await this.history.catalog();this.renderHistoryList();}
            this.toast('stageCreated');
        }catch(_){this.toast('stageCopyFailed',true);}
        finally{this.transferBusy=false;this.transferStatus();document.querySelectorAll('[data-action="export-backup"],[data-action="password-export"],[data-action="stage-local-copy"]').forEach(b=>{b.disabled=false;});if(this.page==='history'){await this.refreshStages();await this.refreshCapacity();}}
    }
    showImportPreview(prepared,name,duplicate){
        this.preparedImport=prepared;this.importOverview={name,duplicate};const r=prepared.counts;
        const previews=prepared.previews||[];
        this.dialog('importPreview',`<p class="lede">${this.t('importHelp')}</p>${duplicate?`<p class="notice warn">${this.t('importDuplicate')}</p>`:''}<p><bdi dir="auto">${this.esc(name)}</bdi></p><div class="preview-grid import-counts">${['sessions','children','results'].map(k=>`<div class="card"><div class="stat">${r[k]}</div><div>${this.t(k)}</div></div>`).join('')}</div><p class="hint">${this.t('importCountsHelp')}</p>${previews.length?`<h3>${this.t('stageRecentVersions')}</h3><p class="hint">${this.t('stagePreviewHelp')}</p>${previews.map(p=>`<article class="history-item"><div><div class="item-title"><bdi>${this.esc(p.name||this.t('draft'))}</bdi></div><p class="item-sub">${this.date(p.createdAt)} · ${p.count} ${this.t('count')}</p></div><button class="btn" data-action="stage-preview-session" data-seq="${p.seq}">${this.t('preview')}</button></article>`).join('')}`:''}`,`<button class="btn primary" data-action="commit-import">${this.t('confirmImport')}</button>`);
    }
    async reviewStage(name){
        const epoch=this.renderEpoch,request=this.importRequest=(this.importRequest||0)+1;
        if(this.preparedImport?.format==='stream')this.transfers().release(this.preparedImport);this.preparedImport=null;let prepared;
        try{
            this.transferStatus(true);prepared=await this.transfers().resume(name,n=>{if(epoch!==this.renderEpoch||request!==this.importRequest)throw new Error('stageCancelled');this.transferStatus(n);});
            const duplicate=await this.transfers().hasImported(prepared);
            if(epoch!==this.renderEpoch||request!==this.importRequest){this.transfers().release(prepared);return;}
            const item=this.stageInfo?.items.find(s=>s.name===name);this.showImportPreview(prepared,item?.fileName||this.t('stageUnnamed'),duplicate);
        }catch(error){if(prepared)this.transfers().release(prepared);if(epoch===this.renderEpoch&&request===this.importRequest)this.toast(error.message,true);}
        finally{if(request===this.importRequest)this.transferStatus();}
    }
    async previewStageVersion(seq){
        const prepared=this.preparedImport;if(prepared?.format!=='stream')return;
        try{
            this.stagePreviewSession=await this.transfers().readPreview(prepared,seq,n=>{if(this.preparedImport!==prepared)throw new Error('stageCancelled');this.transferStatus(n);});
            if(this.preparedImport!==prepared)return;this.stagePreviewPage=0;this.renderStagePreview();
        }catch(error){if(this.preparedImport===prepared)this.toast(error.message,true);}
        finally{this.transferStatus();}
    }
    renderStagePreview(){
        const s=this.stagePreviewSession,w=s?.metadata?.workspace;if(!w)return;const entries=[...(w.single?[w.single]:[]),...(w.batch||[])],pages=Math.max(1,Math.ceil(entries.length/50));
        this.stagePreviewPage=Math.min(pages-1,Math.max(0,this.stagePreviewPage||0));const rows=entries.slice(this.stagePreviewPage*50,(this.stagePreviewPage+1)*50),paste=w.paste||'';
        const draft=(value,mode)=>{const html=this.previewDraft(value,mode);return html?`<details><summary>${this.t('draft')} · ${this.t(mode)}</summary>${html}</details>`:'';};
        this.dialog('preview',`<p class="lede">${this.t('stageReadOnly')}</p><p class="meta">${this.date(s.createdAt)}</p>${draft(w.draft,'single')}${draft(w.batchDraft,'batch')}${paste?`<details><summary>CSV</summary><p class="hint">${this.t('stagePastePreview')}</p><pre>${this.esc(paste.slice(0,4000))}</pre></details>`:''}${rows.length?`<div class="table-scroll">${this.tableHTML(rows)}</div>`:''}${w.single?this.resultsHTML(w.single,w.stale,true):''}`,`${this.paginationHTML({current:this.stagePreviewPage,pages,total:entries.length,from:entries.length?this.stagePreviewPage*50+1:0,to:Math.min(entries.length,(this.stagePreviewPage+1)*50)},{action:'stage-detail-page',previousAction:'stage-detail-previous',nextAction:'stage-detail-next'})}<button class="btn primary" data-action="stage-back">${this.t('stageBack')}</button>`);
    }
    date(value) { const date = new Date(value); return Number.isFinite(date.getTime()) ? DateUI.exportTimestamp(date,this.prefs.language,this.prefs?.timeZone,this.prefs?.dateFormat) : this.t('unknown'); }
    calendarDate(value) { try { ClinicalEngine.dateDays(value); return DateUI.detailedDate(value,this.prefs.language,this.prefs.dateFormat); } catch (_) { return this.t('unknown'); } }
    // Only cache formatter metadata, never the values being formatted.
    static numberFormats=new Map();
    number(value, digits = 2) {
        if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))return '—';
        const language=this.prefs.language,options={minimumFractionDigits:digits,maximumFractionDigits:digits};
        if(!['fr','en','ar'].includes(language)||!Number.isInteger(digits)||digits<0||digits>6)return Number(value).toLocaleString(language,options);
        const key=language+':'+digits,formats=WorkspaceApp.numberFormats;
        if(!formats.has(key))formats.set(key,new Intl.NumberFormat(language,options));
        return formats.get(key).format(Number(value));
    }
    async init() {
        try {
            const paths=['data/interface-translations.json','data/who-manifest.json','data/who-official.json','data/who-2007-manifest.json','data/who-2007.json','data/who-additional-manifest.json','data/who-additional.json','data/cdc-growth-manifest.json','data/cdc-growth.json'];
            const responses=await Promise.all(paths.map(path=>fetch(path)));
            const {texts,hashes}=await ReleaseGuard.verifyData(paths,responses);
            this.translations=JSON.parse(texts[0]);
            const manifest=JSON.parse(texts[1]),text=texts[2];
            if(hashes[2]!==manifest.sha256)throw new Error('referenceInvalid');
            const olderManifest=JSON.parse(texts[3]);if(hashes[4]!==olderManifest.sha256)throw new Error('referenceInvalid');
            const additionalManifest=JSON.parse(texts[5]);if(hashes[6]!==additionalManifest.sha256)throw Error('referenceInvalid');
            const cdcManifest=JSON.parse(texts[7]);if(hashes[8]!==cdcManifest.sha256)throw Error('referenceInvalid');
            this.engine = new GrowthEngine(JSON.parse(text),JSON.parse(texts[4]),JSON.parse(texts[6]),JSON.parse(texts[8])); this.manifest = manifest;this.olderManifest=olderManifest;this.cdcManifest=cdcManifest;
            this.collaborationReferenceHashes=Object.freeze(Object.fromEntries(paths.map((path,i)=>[path,hashes[i]])));
            if(!ReleaseGuard.failed)void this.ensureCollaborationPanel()?.prepare(this.prefs.language);
            await this.storage.initialize(); this.sessions = await this.history.catalog();
            if(ReleaseGuard.failed)throw new Error('releaseInvalid');
            this.restorePendingUpdate();this.applyPreferences(); this.render(); this.events();
            void this.ensureCollaborationPanel()?.prepare(this.prefs.language).then(()=>this.syncCollaborationAvatar());
            window.addEventListener('online', () => this.updateConnection()); window.addEventListener('offline', () => this.updateConnection());
            window.addEventListener('zscore-install-ready',()=>this.updateInstallStatus());
            window.addEventListener('pagehide', () => this.checkpoint());
            document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.persistDraft(); });
            matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (this.prefs.theme === 'system') this.applyPreferences(); });
            this.offerContextTour();
            await this.registerOffline();this.startUpdateMonitoring();
        } catch (error) {
            if(!this.translations||error.message==='releaseInvalid'){ReleaseGuard.fail();console.error('Release verification failed',error);return;}
            const root = document.getElementById('app-root'); root.textContent = this.t(error.message) + ' — ' + this.t('error');
            root.setAttribute('role', 'alert'); console.error('Workspace initialization failed', error);
        }
    }
    applyPreferences() {
        document.documentElement.lang = this.prefs.language; document.documentElement.dir = this.prefs.language === 'ar' ? 'rtl' : 'ltr';
        document.documentElement.dataset.theme = this.prefs.theme === 'dark' || this.prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        document.documentElement.dataset.navCollapsed = String(!!this.prefs.navCollapsed);
        document.title = this.t('brand');
    }
    persistPreferences() {
        try { localStorage.setItem('zscore-ui-v2', JSON.stringify(this.prefs)); localStorage.setItem('zscore-app-language', this.prefs.language); }
        catch (error) { this.toast('unsaved', true); }
    }
    icon(name) {
        if (name === 'pdf' || name === 'csv') {
            const color = name === 'pdf' ? '#b42318' : '#176448';
            return `<svg class="ui-icon" data-format="${name}" viewBox="0 0 32 36" aria-hidden="true" focusable="false"><path d="M7 1h13l7 7v26H7Z" fill="#fff" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 1v8h7" fill="none" stroke="${color}" stroke-width="1.8"/><rect x="1" y="17" width="30" height="14" rx="2" fill="${color}"/><text x="16" y="27.5" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="10" fill="#fff">${name.toUpperCase()}</text></svg>`;
        }
        const paths = {
            collaboration: '<circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/>',
            settings: '<path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3Z"/><circle cx="12" cy="12" r="3"/>',
            export: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v6h16v-6"/>',
            language: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/>',
            light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
            dark: '<path d="M20.5 13.5A9 9 0 0 1 10.5 3a9 9 0 1 0 10 10.5Z"/>',
            system: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/><circle cx="12" cy="10.5" r="3"/><path d="M12 7.5v6"/>',
            menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
            check: '<path d="m5 12 4 4L19 6"/>',
            close: '<path d="m6 6 12 12M6 18 18 6"/>',
            edit: '<path d="m16 3 5 5-12 12-6 1 1-6L16 3Z"/><path d="m13 6 5 5"/>',
            save: '<path d="M5 3h12l4 4v14H3V3h2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',
            trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
            run: '<path d="m8 4 12 8-12 8V4Z"/>',
            plus: '<path d="M12 4v16M4 12h16"/>',
            new: '<path d="M14 3H5v18h14V8l-5-5Z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>',
            csv: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18M3 15h18"/>',
            pdf: '<path d="M14 3H5v18h14V8l-5-5Z"/><path d="M14 3v5h5M8 12h8M8 16h5"/>',
            compact: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20M8 9v11M15 9v11M8 14h14"/>',
            print: '<path d="M7 8V3h10v5M7 17H3V8h18v9h-4M7 13h10v8H7zM17 10h1"/>',
            info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
            single: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M14 11h2M8 15h2M14 15h2M8 18h2M14 18h2"/>',
            batch: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
            history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
            references: '<path d="M12 5C8 2 4 3 3 4v16c3-2 6-2 9 0 3-2 6-2 9 0V4c-3-2-6-2-9 1Zm0 0v15"/>',
            chart: '<path d="M4 3v18h17M8 17v-5M13 17V7M18 17v-8"/>',
            previous: '<path d="m15 5-7 7 7 7"/>',
            next: '<path d="m9 5 7 7-7 7"/>'
        };
        return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] || ''}</svg>`;
    }
    actionLabelHTML(key, desktopFormat = false) {
        const compactKey={resumeWork:'resumeCompact',newWork:'newWorkCompact',exportPDF:'exportPDFCompactLabel',exportCSV:'exportCSVCompactLabel',pdfShort:'exportPDFCompactLabel',csvShort:'exportCSVCompactLabel',editMeasures:'editCompact',showResults:'resultsTitle'}[key];
        const text=compactKey?`<span class="action-text-wide">${this.esc(this.t(key))}</span><span class="action-text-compact">${this.esc(this.t(compactKey))}</span>`:this.esc(this.t(key));
        if(!desktopFormat)return `<span class="action-label" aria-hidden="true">${text}</span>`;
        const desktopKey={exportPDF:'desktopExportFormat',exportCSV:'desktopExportFormat',importCSV:'desktopChooseFormat',csvTemplateShort:'desktopTemplateFormat',lotExport:'desktopSummaryFormat',lotExportOlder:'desktopSummaryOlderFormat'}[key];
        return `<span class="action-label format-action-label" aria-hidden="true"><span class="format-original-label">${text}</span><span class="format-desktop-label">${desktopKey?this.esc(this.t(desktopKey)):''}</span></span>`;
    }
    toolButton(label, icon, action = '', {disabled=false, primary=false, attrs='', submit=false, showLabel=false, labelKey=label} = {}) {
        const name=this.esc(this.t(label));
        const desktopFormat=showLabel&&['pdf','csv'].includes(icon)&&['exportPDF','exportCSV','pdfShort','csvShort','csvTemplateShort','lotExport','lotExportOlder'].includes(labelKey);
        return `<button type="${submit?'submit':'button'}" class="icon-button${primary?' primary':''}${showLabel?' action-with-label':''}${desktopFormat?' desktop-format-action':''}"${action?` data-action="${action}"`:''} title="${name}" aria-label="${name}" ${disabled?'disabled':''} ${attrs}>${this.icon(icon)}${showLabel?this.actionLabelHTML(labelKey,desktopFormat):''}</button>`;
    }
    infoButton(key, label, id = 'info-' + key) {
        return `<button type="button" id="${id}" class="field-info" data-action="show-info" data-info="${key}" aria-expanded="false" aria-controls="info-popup" aria-label="${this.esc(this.t('helpAbout')+' '+this.t(label))}">${this.icon('info')}</button>`;
    }
    showInfo(key, opener) {
        if(!['ageHint','weightHint','positionHint','intergrowthAgeHelp','intergrowthLengthRequired','usAgeHelp','csvHelp','bmiHelp','centileHelp','appInfo','scoreHelp','batchContext','growthProfileVisitHelp','clinicalHelp','pcimaHelp','pcima2025Help','intergrowthNoScreening','additionalMeasureHelp','referenceChartHelp','referenceChartHelpOlder','cdcChartHelp','cdcInterpretation','additionalResultHelp','intergrowthDescriptive','intergrowthUnsupportedMeasures','muacHelp','pcimaMuacHelp','pcima2025MuacHelp','qualityHelp','qualityExportHelp','analysisPreparationHelp','lotHelpWho','lotHelpOlder','lotHelpCdc','lotHelpIntergrowth','fentonGaHelp','fentonOnlineNotice'].includes(key))return;
        if(key!=='appInfo'){this.openInfo(key,opener);return;}
        this.closeInfo();this.closeChoice();
        const d=document.getElementById('header-dialog');d.dataset.opener=opener;
        d.classList.remove('mobile-actions-dialog','mobile-navigation-dialog');d.classList.add('app-info-dialog');
        const text=key==='appInfo'?`<p class="app-info-version"><strong>${this.esc(this.t('appVersionLabel'))} : v${this.esc(WorkspaceApp.version)}</strong></p>`+(this.releaseRevision()?`<p>${this.esc(this.t('releaseRevisionLabel'))} : <bdi>${this.esc(this.releaseRevision().slice(0,12))}</bdi></p>`:'')+['appUsageNotice','free','scopeText','privacyText'].map(k=>`<p>${this.esc(this.t(k))}</p>`).join(''):key==='scoreHelp'?['weightForAge','heightForAge','weightForHeight','bmiForAge','bmiHelp','resultsIntro'].map(k=>`<p>${this.esc(this.t(k))}</p>`).join(''):`<p>${this.esc(this.t(key))}</p>`;
        d.innerHTML=`<div class="dialog-top"><h2 id="header-dialog-title">${this.t('aboutShort')}</h2>${this.toolButton('close','close','close-header')}</div><div class="dialog-body">${text}</div>`;
        d.showModal();
    }
    closeInfo(focus=false) {
        const active=this.activeInfo;if(!active)return;this.activeInfo=null;
        const popup=document.getElementById('info-popup');if(popup){if(popup.hidePopover&&popup.matches(':popover-open'))popup.hidePopover();popup.hidden=true;}
        const button=document.getElementById(active.opener);
        if(button){button.setAttribute('aria-expanded','false');if(active.description)button.setAttribute('aria-describedby',active.description);else button.removeAttribute('aria-describedby');if(focus)button.focus({preventScroll:true});}
    }
    openInfo(key,opener) {
        if(this.activeInfo?.opener===opener){this.closeInfo(true);return;}
        this.closeInfo();this.closeChoice();const button=document.getElementById(opener);if(!button)return;
        let popup=document.getElementById('info-popup');
        if(!popup){popup=document.createElement('div');popup.id='info-popup';popup.className='info-popup';popup.hidden=true;popup.setAttribute('popover','manual');popup.setAttribute('role','region');popup.setAttribute('aria-labelledby','info-popup-title');document.body.append(popup);}
        const lotRules={lotHelpWho:'lotRules',lotHelpOlder:'lotRulesOlder',lotHelpCdc:'cdcLotRules',lotHelpIntergrowth:'intergrowthDescriptive'};
        const keys=key==='scoreHelp'?['weightForAge','heightForAge','weightForHeight','bmiForAge','bmiHelp','resultsIntro']:lotRules[key]?['lotScope','lotIdentifiers',lotRules[key]]:[key];
        const messages=key==='batchContext'?this.batchContextNotes().map(n=>this.t(n.label).replace('{count}',this.number(n.count,0))+' '+this.t(n.key)):keys.map(k=>this.t(k));
        popup.innerHTML=`<div class="info-popup-top"><strong id="info-popup-title">${this.esc(this.t('information'))}</strong>${this.toolButton('close','close','close-info')}</div><div id="info-popup-text">${messages.map(text=>`<p>${this.esc(text)}</p>`).join('')}</div>`;
        popup.dir=document.documentElement.dir||'ltr';this.activeInfo={opener,description:button.getAttribute('aria-describedby')};button.setAttribute('aria-expanded','true');button.setAttribute('aria-describedby','info-popup-text');
        const rect=button.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight,width=Math.min(360,Math.max(0,vw-16));
        popup.style.width=width+'px';popup.style.maxHeight=Math.max(40,vh-16)+'px';popup.style.left=Math.max(8,Math.min(popup.dir==='rtl'?rect.right-width:rect.left,vw-width-8))+'px';popup.style.top=Math.max(8,Math.min(rect.bottom+6,vh-48))+'px';
        popup.hidden=false;if(popup.showPopover)popup.showPopover();const height=popup.getBoundingClientRect().height;
        if(rect.bottom+height+14>vh){const above=rect.top-14,below=vh-rect.bottom-14;if(above>below){popup.style.maxHeight=Math.max(40,above)+'px';popup.style.top=Math.max(8,rect.top-Math.min(height,above)-6)+'px';}else popup.style.maxHeight=Math.max(40,below)+'px';}
    }
    batchView() {
        const size=8,total=this.state.batch.length,pages=Math.max(1,Math.ceil(total/size));
        const current=Math.min(pages-1,Math.max(0,Number.isInteger(this.batchPage)?this.batchPage:0));
        return {current,pages,total,start:current*size,from:total?current*size+1:0,to:Math.min(total,(current+1)*size),entries:this.state.batch.slice(current*size,(current+1)*size)};
    }
    batchContextNotes() {
        const batch=this.state.batch,imported=batch.filter(e=>e.result?.imported).length,estimated=batch.filter(e=>e.result?.warnings?.includes('estimatedAge')).length;
        return [{key:'importedResult',label:'importedEntries',count:imported},{key:'estimatedAge',label:'estimatedAgeEntries',count:estimated}].filter(n=>n.count);
    }
    batchPagination(view) {
        if(!view.total)return '';
        return this.paginationHTML(view,{action:'batch-page',label:'batchPages'});
    }
    paginationRange(view,short=false) { return this.t(short?'paginationRangeShort':'paginationRange').replace('{from}',this.number(view.from,0)).replace('{to}',this.number(view.to,0)).replace('{total}',this.number(view.total,0)); }
    paginationHTML(view,{action,label='pagination',previousAction=action,nextAction=action,busy=false,statusId=''}={}) {
        const windowHTML=compact=>{
            const candidates=compact==='mobile'?[view.current,view.current===view.pages-1?view.current-1:view.current+1]:(view.pages<=5&&!compact?Array.from({length:view.pages},(_,i)=>i):[0,...(compact?[]:[view.current-1]),view.current,...(compact?[]:[view.current+1]),view.pages-1]);
            const pages=[...new Set(candidates.filter(p=>p>=0&&p<view.pages))].sort((a,b)=>a-b);
            return pages.map((p,i)=>`${i&&p>pages[i-1]+1?'<span class="page-gap" aria-hidden="true">…</span>':''}<button type="button" class="page-number" data-action="${action}" data-page="${p}" ${p===view.current?'aria-current="page"':''} ${busy?'disabled':''} aria-label="${this.esc(this.t('page')+' '+this.number(p+1,0))}">${this.number(p+1,0)}</button>`).join('');
        };
        return `<nav class="list-pagination" aria-label="${this.esc(this.t(label))}"><span ${statusId?`id="${statusId}"`:''} role="status" aria-live="polite" aria-atomic="true"><span class="range-wide">${this.esc(this.paginationRange(view))}</span><span class="range-mobile">${this.esc(this.paginationRange(view,true))}</span></span><div class="page-buttons">${this.toolButton('previous','previous',previousAction,{disabled:busy||view.current===0,attrs:`data-page="${view.current-1}"`})}<div class="page-window pager-wide">${windowHTML(false)}</div><div class="page-window pager-compact">${windowHTML(true)}</div><div class="page-window pager-mobile">${windowHTML("mobile")}</div>${this.toolButton('next','next',nextAction,{disabled:busy||view.current===view.pages-1,attrs:`data-page="${view.current+1}"`})}</div></nav>`;
    }
    focusPagination(action) {
        const buttons=document.querySelectorAll?.(`[data-action="${action}"][aria-current="page"]`);
        if(buttons)Array.from(buttons).find(b=>b.getClientRects().length)?.focus({preventScroll:true});
    }
    mobileNavigationHTML(){
        const workPage=['single','batch'].includes(this.page);
        const workActions=workPage?this.toolButton('newWork','new','new',{showLabel:true})+this.toolButton('resumeWork','history','page',{showLabel:true,attrs:'data-page="history" data-history-pane="versions"'}):'';
        return `<div class="dialog-top"><h2 id="header-dialog-title" class="sr-only">${this.esc(this.t('menu'))}</h2><div class="mobile-menu-status">${workPage?'<span class="save-state" data-save-state aria-live="polite"></span>':''}<span id="menu-connection" class="connection-badge" role="status"></span></div><div class="mobile-menu-work-actions">${workActions}</div></div><div class="dialog-body header-options">${['single','batch','history','references','collaboration','settings'].map(value=>`<button type="button" class="header-choice" data-action="header-page" data-value="${value}" ${this.page===value?'aria-current="page"':''}>${this.icon(value)}<span class="choice-label">${this.esc(this.t(value))}</span>${this.page===value?this.icon('check'):''}</button>`+(value==='collaboration'?`<button type="button" class="header-choice collab-mobile-toggle" data-action="collaboration-mobile-toggle" aria-controls="collab-mobile-roots" aria-expanded="false">${this.esc(this.t('expandMenu')+' '+this.t('collaboration'))}</button><div id="collab-mobile-roots" class="collab-mobile-roots" hidden>${['orgs','inbox'].map(kind=>`<button type="button" class="header-choice" data-action="collaboration-root" data-kind="${kind}">${this.esc(globalThis.CollaborationAccountPanel?.navigationLabel(this.prefs.language,kind)||this.t('collaboration'))}</button>`).join('')}</div>`:'')).join('')}</div>`;
    }
    openHeaderPanel(kind) {
        if (!['language','theme','growthProfile','careProtocol','fentonMode','menu'].includes(kind)) return;
        if(kind!=='menu'){this.openChoice(kind+'-button',kind);return;}
        this.closeInfo();this.closeChoice();
        const d = document.getElementById('header-dialog');
        d.classList.remove('app-info-dialog','mobile-actions-dialog');
        d.classList.add('mobile-navigation-dialog');
        d.dataset.opener='menu-button';
        d.innerHTML=this.mobileNavigationHTML();
        this.updateConnection();this.updateSaveStatus();
        document.getElementById(d.dataset.opener)?.setAttribute('aria-expanded','true');
        d.showModal();
        this.positionFloatingMenu(d);
        d.querySelector('[aria-current="page"]')?.focus({preventScroll:true});
    }
    openMobileActions() {
        if(!['single','batch'].includes(this.page))return;
        this.closeInfo();this.closeChoice();
        const selector=this.page==='batch'?(document.getElementById('measure-card')?.hidden?'.batch-actions button':'.form-top-actions button'):this.state.single&&!this.singleEditing?'.result-toolbar button':'.form-top-actions button,.result-toolbar [data-action="show-results"]';
        const buttons=[...document.querySelectorAll('#page-content '+selector.split(',').join(',#page-content '))];
        const d=document.getElementById('header-dialog');d.classList.remove('app-info-dialog','mobile-navigation-dialog');d.classList.add('mobile-actions-dialog');d.dataset.opener='mobile-actions-button';
        d.innerHTML=`<div class="dialog-top"><h2 id="header-dialog-title">${this.t('mobileActions')}</h2>${this.toolButton('close','close','close-header')}</div><div class="mobile-actions-grid"></div>`;
        const grid=d.querySelector('.mobile-actions-grid');
        for(const button of buttons){const copy=button.cloneNode(true);copy.removeAttribute('id');grid.append(copy);}
        document.getElementById('mobile-actions-button')?.setAttribute('aria-expanded','true');d.showModal();
    }
    setPreference(kind, value) {
        const focusKind=kind;
        if(kind==='fentonMode'){
            if(!FentonUI?.isFentonProfile(this.prefs.growthProfile)||!WorkspaceApp.fentonModeChoices().some(([id])=>id===value))return;
            kind='growthProfile';
        }
        const allowed = {language:['fr','en','ar'],theme:['system','light','dark'],growthProfile:WorkspaceApp.availableProfiles(),careProtocol:['','niger2023','niger2025']};
        if (!Object.hasOwn(allowed,kind) || !allowed[kind].includes(value)) return;
        if(kind==='careProtocol'&&value&&this.prefs.growthProfile!=='who'){this.toast('pcimaProfileRequired',true);return;}
        this.readForms(); this.prefs[kind] = value;
        if(kind==='growthProfile'){this.invalidateFentonPending?.();this.prefs.careProtocol=WorkspaceApp.defaultCareProtocol(value,this.prefs.careProtocol);}
        this.persistPreferences(); this.applyPreferences();
        // Only blank drafts may inherit a preference. Existing visits and entered measurements are never changed.
        if(['growthProfile','careProtocol'].includes(kind))for(const key of ['draft','batchDraft']){
            const draft=this.state[key];if(!draft)continue;
            if(key==='draft'&&this.state.single)continue;
            const probe={...draft};
            // A preference alone is not a clinical observation; keep all other fields in the work check.
            delete probe.careProtocol;
            if(probe.growthProfile==='intergrowth'&&probe.ageMode==='days'||FentonUI?.isFentonProfile(probe.growthProfile)&&probe.ageMode==='pma'){probe.ageMode='months';delete probe.fentonAgeFormat;}
            if(!HistoryManager.hasWork({draft:probe})){
                if(kind==='growthProfile')this.state[key]=this.emptyDraft(value);
                else this.state[key]={...draft,careProtocol:WorkspaceApp.defaultCareProtocol(draft.growthProfile||'who',value)};
            }
        }
        document.getElementById('header-dialog').close(); this.render(focusKind + '-button');
    }
    choiceDisplay(select) {
        const value=select.selectedOptions[0]?.textContent||'';
        if(select.dataset?.choicePrefix)return select.dataset.choicePrefix+' ('+value+')';
        if(select.dataset?.choiceBirthLabel&&select.value==='dates')return select.dataset.choiceBirthLabel;
        return value;
    }
    choiceDisplayHTML(select){
        const value=this.choiceDisplay(select),lang=this.prefs?.language;
        if(/-fentonAgeFormat$/.test(select.id)){
            const parts=value.match(/^(.+?)\s*(\([^()]+\))$/);
            if(parts){
                const birth=parts[1].includes(' à la naissance')&&lang==='fr';
                const main=birth?this.t('fentonAgeCaption'):parts[1];
                const unit=parts[2];
                const lines=x=>x.split('\n').map(v=>'<span class="entry-label-line">'+this.esc(v)+'</span>').join(' ');
                return '<span class="entry-age-caption'+(birth?' entry-age-birth':'')+'"><span>'+lines(main)+'</span> <span>'+lines(unit)+'</span></span>';
            }
        }
        if(lang==='fr'&&/-heightUnit$/.test(select.id)){
            return '<span class="entry-label-line">Longueur /</span> <span class="entry-label-line">'+this.esc('taille ('+select.value+')')+'</span>';
        }
        return this.esc(value);
    }
    enhanceSelects(document=globalThis.document) {
        if(typeof document.querySelectorAll!=='function')return;
        for(const p of document.querySelectorAll('#single-form>p.hint,#batch-form>p.hint'))p.style.marginBlock='8px';
        for(const b of document.querySelectorAll('.additional-fields>[data-action="clear-unsupported-skinfolds"]'))b.style.marginBlockStart='10px';
        for(const select of document.querySelectorAll('#single-form select,#batch-form select')){
            if(select.hidden)continue;
            const label=select.labels?.[0],id=select.id+'-picker',valueId=id+'-value';
            if(label){label.id=select.id+'-label';label.htmlFor=id;}
            const button=document.createElement('button');button.type='button';button.id=id;button.className='choice-trigger'+(select.hasAttribute('data-title-choice')?' title-choice':'');
            button.dataset.action='open-select';button.dataset.select=select.id;button.setAttribute('role','combobox');
            button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-controls','choice-popup');button.setAttribute('aria-expanded','false');
            button.setAttribute('aria-labelledby',[label?.id,valueId].filter(Boolean).join(' '));
            if(select.hasAttribute('aria-describedby'))button.setAttribute('aria-describedby',select.getAttribute('aria-describedby'));
            button.innerHTML=`<span id="${valueId}" class="choice-value">${this.choiceDisplayHTML(select)}</span><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg>`;
            select.before(button);select.hidden=true;
        }
    }
    choicePopup() {
        let popup=document.getElementById('choice-popup');
        if(!popup){popup=document.createElement('div');popup.id='choice-popup';popup.className='choice-popup';popup.hidden=true;popup.setAttribute('role','listbox');popup.setAttribute('popover','manual');document.body.append(popup);}
        return popup;
    }
    closeChoice(focus=false) {
        const active=this.activeChoice;if(!active)return;
        this.activeChoice=null;
        const popup=document.getElementById('choice-popup');
        if(popup){if(popup.hidePopover&&popup.matches(':popover-open'))popup.hidePopover();popup.hidden=true;}
        const button=document.getElementById(active.buttonId);button?.setAttribute('aria-expanded','false');
        if(focus)button?.focus({preventScroll:true});
    }
    openChoice(buttonId,kind,selectId='') {
        this.closeInfo();
        if(this.activeChoice?.buttonId===buttonId){this.closeChoice(true);return;}
        this.closeChoice();
        const button=document.getElementById(buttonId);if(!button)return;
        const select=selectId?document.getElementById(selectId):null;
        if(!select&&!['language','theme','growthProfile','careProtocol','fentonMode'].includes(kind))return;
        const names={fr:'Français',en:'English',ar:'العربية'};
        const options=select?[...select.options].map(o=>({value:o.value,label:o.textContent,disabled:o.disabled})):kind==='growthProfile'?WorkspaceApp.profileChoices(this.prefs.growthProfile).map(([value,key])=>({value,label:this.t(key),disabled:false})):kind==='fentonMode'?WorkspaceApp.fentonModeChoices().map(([value,key])=>({value,label:this.t(key),disabled:false})):(kind==='language'?['fr','en','ar']:kind==='careProtocol'?(this.prefs.growthProfile==='who'?['','niger2025','niger2023']:['']):['system','light','dark']).map(value=>({value,label:kind==='language'?names[value]:this.t(kind==='careProtocol'?value==='niger2025'?'careNiger2025':value==='niger2023'?'careNiger2023':'careWHO':value),disabled:kind==='careProtocol'&&!!value&&this.prefs.growthProfile!=='who'}));
        // Inactive placeholder, without creating a second visible Fenton reference.
        if(select&&['single-growthProfile','batch-growthProfile'].includes(select.id)&&!FentonUI?.isEnabled?.()&&!options.some(o=>o.value==='fenton-unavailable')){
            options.push({value:'fenton-unavailable',label:this.t('profileFentonUnavailable'),disabled:false});
        }
        const current=select?select.value:kind==='fentonMode'?this.prefs.growthProfile:this.prefs[kind],popup=this.choicePopup();
        popup.dir=document.documentElement.dir||'ltr';popup.setAttribute('aria-label',select?(document.getElementById(select.id+'-label')?.textContent||''):this.t(kind==='careProtocol'?'careProtocolDefault':kind==='growthProfile'?'growthProfileDefault':kind==='fentonMode'?'fentonEvaluationType':kind));
        popup.innerHTML=options.map(o=>`<button type="button" role="option" aria-selected="${o.value===current}" tabindex="${o.value===current?'0':'-1'}" data-action="choice-value" data-value="${this.esc(o.value)}" ${o.disabled?'disabled':''}>${kind==='theme'?this.icon(o.value):''}<span${kind==='language'?` lang="${o.value}" dir="auto"`:''}>${this.esc(o.label)}</span>${o.value===current?this.icon('check'):''}</button>`).join('');
        this.activeChoice={buttonId,kind,selectId};button.setAttribute('aria-expanded','true');button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-controls','choice-popup');
        const rect=button.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight,width=Math.min(Math.max(rect.width,180),Math.max(0,vw-16));
        popup.style.width=width+'px';popup.style.maxHeight=Math.min(320,vh-16)+'px';
        popup.style.left=Math.max(8,Math.min(popup.dir==='rtl'?rect.right-width:rect.left,vw-width-8))+'px';
        popup.style.top=Math.max(8,Math.min(rect.bottom+4,vh-48))+'px';
        popup.hidden=false;if(popup.showPopover)popup.showPopover();
        const height=popup.getBoundingClientRect().height;
        if(rect.bottom+height+12>vh){
            const below=vh-rect.bottom-12,above=rect.top-12;
            if(above>below){popup.style.maxHeight=Math.max(36,Math.min(320,above))+'px';popup.style.top=Math.max(8,rect.top-Math.min(height,above)-4)+'px';}
            else popup.style.maxHeight=Math.max(36,below)+'px';
        }
        (popup.querySelector('[aria-selected="true"]:not(:disabled)')||popup.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});
    }
    chooseValue(value) {
        const active=this.activeChoice;if(!active)return;
        if(value==='fenton-unavailable'){if(['single-growthProfile','batch-growthProfile'].includes(active.selectId)){this.closeChoice(true);this.toast('fentonNotActivated');}return;}
        const select=active.selectId?document.getElementById(active.selectId):null;
        if(select){
            if(![...select.options].some(o=>o.value===value&&!o.disabled))return;
            if(select.value===value){this.closeChoice(true);return;}
            select.value=value;
            const display=document.getElementById(active.buttonId+'-value');if(display){const html=this.choiceDisplayHTML(select);if(html.includes('<'))display.innerHTML=html;else display.textContent=this.choiceDisplay(select);}
            this.closeChoice(true);
            select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));
        }else{this.closeChoice();this.setPreference(active.kind,value);}
    }
    choiceKey(event) {
        const popup=document.getElementById('choice-popup');
        if(this.activeChoice){
            if(event.key==='Escape'){event.preventDefault();this.closeChoice(true);return;}
            if(event.key==='Tab'){this.closeChoice(true);return;}
            if(!popup?.contains(event.target))return;
            const options=[...popup.querySelectorAll('button:not(:disabled)')],index=options.indexOf(document.activeElement);
            let target;
            if(event.key==='ArrowDown')target=options[(index+1)%options.length];
            else if(event.key==='ArrowUp')target=options[(index-1+options.length)%options.length];
            else if(event.key==='Home')target=options[0];else if(event.key==='End')target=options.at(-1);
            else if(event.key.length===1&&event.key!==' '&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
                const now=Date.now();this.choiceSearch=now-(this.choiceSearchTime||0)<700?(this.choiceSearch||'')+event.key:event.key;this.choiceSearchTime=now;
                target=options.find(o=>o.textContent.trim().toLocaleLowerCase().startsWith(this.choiceSearch.toLocaleLowerCase()));
            }
            if(target){event.preventDefault();options.forEach(o=>o.tabIndex=-1);target.tabIndex=0;target.focus();}
        }else if(['ArrowDown','ArrowUp'].includes(event.key)){
            const button=event.target.closest('[data-action="open-select"],[data-action="header-panel"]');
            if(button&&button.dataset.kind!=='menu'){event.preventDefault();this.openChoice(button.id,button.dataset.kind||'field',button.dataset.select||'');}
        }
    }
    accountButtonHTML(kind='toolbar') {
        const label=globalThis.CollaborationAccountPanel?.label(this.prefs.language);if(!label)return '';
        const person='<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/></svg>';
        return `<button type="button" class="${kind==='menu'?'header-choice':kind==='toolbar'?'icon-button collab-avatar':'btn'}" data-action="collaboration-account" title="${this.esc(label)}" aria-label="${this.esc(label)}">${person}${kind==='toolbar'?'':`<span>${this.esc(label)}</span>`}</button>`;
    }
    collaborationHTML(){
        const title=this.t('collaboration'),Panel=globalThis.CollaborationAccountPanel,copy=Panel?.entryCopy(this.prefs.language,this.accountPanel?.entryStatus||'signed_out')||{message:'',action:'',loading:false};
        return `<section id="collaboration-page" aria-label="${this.esc(title)}"${copy.loading?' aria-busy="true"':''}><div class="card collab-page-entry${copy.loading?' collab-session-loading':''}"><h2>${this.esc(title)}</h2><p role="status">${this.esc(copy.message)}</p><button type="button" class="btn primary" data-action="collaboration-account" id="collaboration-entry-button"${copy.loading||!Panel?' hidden disabled':''}>${this.esc(copy.action)}</button></div></section>`;
    }
    workspaceHTML() {
        return `
            <a class="skip" href="#main">${this.t('skip')}</a>
            <header class="topbar workspace-topbar"><div class="brand-group"><button id="sidebar-button" class="brand-mark brand-toggle" data-action="toggle-sidebar" aria-controls="main-nav" aria-expanded="${!this.prefs.navCollapsed}" title="${this.esc(this.t(this.prefs.navCollapsed?'expandMenu':'collapseMenu'))}" aria-label="${this.esc(this.t('brand')+' · '+this.t(this.prefs.navCollapsed?'expandMenu':'collapseMenu'))}"><span class="brand-icon" aria-hidden="true"></span></button><div class="workspace-context"><div class="page-title-group"><h1>${this.t(this.page)}</h1></div><div class="workspace-status-line">${['single','batch'].includes(this.page)?'<span class="save-state" data-save-state aria-live="polite"></span>':''}<span id="connection" class="connection-badge" role="status"></span></div></div></div>${this.page==='collaboration'?'<div id="collaboration-header-context" class="collab-header-context" hidden></div>':''}<div class="workspace-heading-actions">${this.page==='collaboration'?'<div id="collaboration-header-account" class="collab-header-account"></div>':this.accountButtonHTML()}${['single','batch'].includes(this.page)?`${this.toolButton('resumeWork','history','page',{showLabel:true,attrs:'data-page="history" data-history-pane="versions"'})}${this.toolButton('newWork','new','new',{showLabel:true})}`:''}</div></header>
            <button id="menu-button" class="brand-mark mobile-menu-button mobile-floating-menu" data-action="header-panel" data-kind="menu" aria-haspopup="dialog" aria-controls="header-dialog" aria-expanded="false" aria-label="${this.esc(this.t('brand')+' · '+this.t('menu'))}" title="${this.esc(this.t('floatingMenuHelp'))}"><span class="brand-icon" aria-hidden="true"></span></button>
            <div class="shell"><aside class="sidebar"><nav id="main-nav" class="nav" aria-label="${this.t('brand')}">${['single','batch','history','references','collaboration','settings'].map(p => {
                const active=this.page===p,nav=`<button data-action="page" data-page="${p}" title="${this.esc(this.t(p))}" aria-label="${this.esc(this.t(p))}" ${active?'aria-current="page"':''}>${this.icon(p)}<span class="nav-text">${this.t(p)}</span></button>`;
                if(p!=='collaboration')return nav;
                const expanded=this.collabNavCollapsed===false;
                return `<div class="collab-nav-row">${nav}<button type="button" class="collab-nav-toggle" data-action="collaboration-nav-toggle" aria-label="${this.esc(this.t(expanded?'collapseMenu':'expandMenu')+' '+this.t(p))}" aria-expanded="${expanded}" aria-controls="collab-global-subnav"><svg class="collab-global-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div><div class="collab-global-subnav" id="collab-global-subnav"${expanded?'':' hidden'}>${['orgs','inbox'].map(kind=>`<button type="button" data-action="collaboration-root" data-kind="${kind}">${this.esc(globalThis.CollaborationAccountPanel?.navigationLabel(this.prefs.language,kind)||this.t('collaboration'))}</button>`).join('')}</div>`;
            }).join('')}</nav></aside>
            <main id="main" tabindex="-1"><h1 class="mobile-page-heading sr-only">${this.esc(this.t(this.page))}</h1><div class="print-header"><h2>${this.t('brand')}</h2><p>${this.t('appUsageNotice')}</p></div>
              <div id="update-notice">${this.updateHTML()}</div>
              <div id="page-content">${this.page === 'single' ? this.singleHTML() : this.page === 'batch' ? this.batchHTML() : this.page === 'history' ? this.historyHTML() : this.page === 'settings' ? this.settingsHTML() : this.page === 'collaboration' ? this.collaborationHTML() : this.referencesHTML()}</div>
              ${this.history.recoveryErrors.length ? `<div class="notice warn" role="alert">${this.t('recoveryDamaged')}</div>` : ''}
              <footer class="compact-footer"><a class="feedback-footer-link" href="${this.prefs.language==='ar'?'https://tally.so/r/GeKzve':this.prefs.language==='en'?'https://tally.so/r/o9Dy6b':'https://tally.so/r/bZ9xb7'}" target="_blank" rel="noopener noreferrer" title="${this.esc(this.prefs.language==='ar'?'يتطلب الاتصال بالإنترنت':this.prefs.language==='en'?'External feedback form — internet required':'Formulaire externe — connexion Internet requise')}"><span class="mobile-label-wide">${this.esc(this.prefs.language==='ar'?'إرسال ملاحظة أو الإبلاغ عن مشكلة':this.prefs.language==='en'?'Send feedback or report a problem':'Donner un avis ou signaler un problème')}</span><span class="mobile-label-short">${this.esc(this.t('mobileFeedbackShort'))}</span></a><a class="github-footer-link" href="https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator" target="_blank" rel="noopener noreferrer" title="${this.esc(this.t('githubProjectHelp'))}">${this.t('githubProject')}</a><div class="footer-meta"><a class="legal-footer-link" href="${this.prefs.language==='ar'?'legal-ar.html':this.prefs.language==='en'?'legal-en.html':'legal.html'}" target="_blank" rel="noopener noreferrer"><span class="mobile-label-wide">${this.t('legalNoticeLink')}</span><span class="mobile-label-short">${this.t('mobileLegal')}</span></a><span class="footer-version">v${WorkspaceApp.version}</span></div><div class="footer-offline"><span class="mobile-label-wide" data-offline-status>${this.t(this.offlineState)}</span><span class="mobile-label-short" data-mobile-offline-status>${this.t(this.offlineState==='offlineFailed'?'mobileOfflineFailed':this.offlineState)}</span><span class="about-label">${this.t('aboutShort')}</span>${this.toolButton('information','info','show-info',{attrs:'id="app-info-button" data-info="appInfo"'})}</div></footer>
            </main></div>${['single','batch'].includes(this.page)?`<nav class="mobile-action-dock" aria-label="${this.esc(this.t('mobileActions'))}"><button id="mobile-actions-button" class="btn primary" data-action="mobile-actions" aria-haspopup="dialog" aria-controls="header-dialog" aria-expanded="false">${this.icon('batch')}<span>${this.t('mobileActions')}</span></button></nav>`:''}`;
    }
    render(focusId = '') {
        this.closeChoice();this.closeInfo();
        this.renderEpoch = (this.renderEpoch || 0) + 1;
        this.accountPanel?.parkPage();
        document.getElementById('app-root').innerHTML = this.workspaceHTML();
        if(this.page==='collaboration')this.accountPanel?.attachPage(document.getElementById('collaboration-page'),this.prefs.language);
        this.syncCollaborationAvatar();
        this.observeHeader();
        this.mountFloatingMenu();
        this.updateConnection(); this.updateSaveStatus(); this.updateToast(); this.syncImportNotice();
        if (this.page === 'history') this.renderHistoryList();
        if (this.page === 'history') this.refreshCapacity();
        if (this.page === 'single' && this.state.single?.result) this.renderFollowup().catch(error=>console.warn('Follow-up read failed',error));
        this.enhanceSelects();
        this.updateCSVControls();
        if(this.page==='batch')this.syncBatchSelection();
        if(focusId)document.getElementById(focusId)?.focus();
    }
    // The bubble is a device-local UI preference, never part of a clinical workspace.
    static floatingBounds(view, size=44, dock=0) {
        const left=view.left+8,top=view.top+8;
        return {left,top,right:Math.max(left,view.left+view.width-size-8),
            bottom:Math.max(top,view.top+view.height-size-8-dock)};
    }
    static floatingAnchor(bounds,position) {
        const ratio=Number.isFinite(position?.ratio)?Math.max(0,Math.min(1,position.ratio)):0;
        return {x:position?.side!=='left'?bounds.right:bounds.left,y:bounds.top+ratio*(bounds.bottom-bounds.top)};
    }
    static floatingClearPosition(bounds,desired,rects,size=44,gap=6){
        const clamp=y=>Math.max(bounds.top,Math.min(bounds.bottom,y));
        const candidates=[desired.y,bounds.top,bounds.bottom,...rects.flatMap(r=>[r.top-size-gap,r.bottom+gap])].map(clamp);
        const clear=(x,y)=>rects.every(r=>x+size+gap<=r.left||x>=r.right+gap||y+size+gap<=r.top||y>=r.bottom+gap);
        for(const x of [desired.x,desired.x===bounds.left?bounds.right:bounds.left]){
            const available=candidates.filter(y=>clear(x,y)).sort((a,b)=>Math.abs(a-desired.y)-Math.abs(b-desired.y));
            if(available.length)return {x,y:available[0]};
        }
        return desired; // No free anchor; draggable overlay remains available.
    }
    static floatingSnap(bounds,x,y) {
        return {side:x>(bounds.left+bounds.right)/2?'right':'left',
            ratio:bounds.bottom>bounds.top?Math.max(0,Math.min(1,(y-bounds.top)/(bounds.bottom-bounds.top))):0};
    }
    static floatingDialogLayout(view,anchor,width,height) {
        const margin=8,gap=6,left=view.left+margin,right=view.left+view.width-margin,
            top=view.top+margin,bottom=view.top+view.height-margin;
        const below=Math.max(0,bottom-anchor.bottom-gap),above=Math.max(0,anchor.top-top-gap);
        const down=height<=below||height>above&&below>=above;
        const available=down?below:above;
        const maxHeight=Math.max(1,available),actual=Math.min(height,maxHeight);
        const w=Math.max(1,Math.min(width,right-left));
        const x=anchor.left+anchor.width/2<view.left+view.width/2?anchor.left:anchor.right-w;
        return {x:Math.max(left,Math.min(right-w,x)),y:Math.max(top,Math.min(bottom-actual,down?anchor.bottom+gap:anchor.top-gap-actual)),maxHeight,direction:down?'down':'up'};
    }
    floatingViewport() {
        if(typeof window==='undefined')return null;
        const v=window.visualViewport;
        return {left:v?.offsetLeft||0,top:v?.offsetTop||0,width:v?.width||window.innerWidth,height:v?.height||window.innerHeight};
    }
    floatingPosition() {
        if(!this.floatingMenuPosition){
            let stored=null;try{stored=JSON.parse(localStorage.getItem('zscore-floating-menu-v1')||'null');}catch(_){}
            this.floatingMenuPosition=stored&&['left','right'].includes(stored.side)&&Number.isFinite(stored.ratio)?
                {side:stored.side,ratio:Math.max(0,Math.min(1,stored.ratio))}:{side:'right',ratio:0};
        }
        return this.floatingMenuPosition;
    }
    floatingMenuBounds() {
        const view=this.floatingViewport();if(!view)return null;
        const dock=document.querySelector?.('.mobile-action-dock');
        const bounds=WorkspaceApp.floatingBounds(view,44,dock?.getBoundingClientRect?.().height||0);
        const header=document.querySelector?.('.workspace-topbar')?.getBoundingClientRect?.();
        if(header&&header.bottom>bounds.top)bounds.top=Math.min(bounds.bottom,header.bottom+8);
        return bounds;
    }
    placeFloatingButton(button,x,y) {
        button.style.setProperty('--floating-z-x',Math.round(x)+'px');
        button.style.setProperty('--floating-z-y',Math.round(y)+'px');
    }
    layoutFloatingButton() {
        const button=document.querySelector?.('#menu-button'),bounds=this.floatingMenuBounds();
        if(!button||!bounds||button.classList.contains('is-dragging'))return;
        const desired=WorkspaceApp.floatingAnchor(bounds,this.floatingPosition());
        const obstacles=Array.from(document.querySelectorAll('.field-info, .form-top-actions button, .workspace-view-nav button, .dashboard-toolbar button, .batch-actions button, .footer-offline button')).filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
        const {x,y}=WorkspaceApp.floatingClearPosition(bounds,desired,obstacles);
        this.placeFloatingButton(button,x,y);
    }
    saveFloatingPosition(position) {
        this.floatingMenuPosition=position;
        try{localStorage.setItem('zscore-floating-menu-v1',JSON.stringify(position));}catch(_){}
    }
    mountFloatingMenu() {
        const button=document.querySelector?.('#menu-button');
        if(!button||typeof window==='undefined')return;
        this.layoutFloatingButton();
        let gesture=null,hold=null,suppress=false;
        const stopTimer=()=>{if(hold!==null){clearTimeout(hold);hold=null;}};
        const finish=(event,cancel=false)=>{
            if(!gesture||gesture.id!==event.pointerId)return;
            const g=gesture;gesture=null;stopTimer();
            button.classList.remove('is-dragging');
            if(g.dragging&&!cancel){
                const bounds=this.floatingMenuBounds();
                if(bounds){const rect=button.getBoundingClientRect();this.saveFloatingPosition(WorkspaceApp.floatingSnap(bounds,rect.left,rect.top));}
            }
            suppress=g.dragging||g.moved||cancel;
            this.layoutFloatingButton();
            if(button.hasPointerCapture?.(g.id))button.releasePointerCapture(g.id);
        };
        button.addEventListener('pointerdown',event=>{
            if(gesture||!event.isPrimary||event.button!==0)return;
            suppress=false;
            const rect=button.getBoundingClientRect();
            const g=gesture={id:event.pointerId,x:event.clientX,y:event.clientY,dx:event.clientX-rect.left,dy:event.clientY-rect.top,dragging:false,moved:false};
            button.setPointerCapture?.(g.id);
            hold=setTimeout(()=>{if(gesture===g&&!g.moved&&button.isConnected){g.dragging=true;button.classList.add('is-dragging');}},340);
        });
        button.addEventListener('pointermove',event=>{
            const g=gesture;if(!g||g.id!==event.pointerId)return;
            if(!g.dragging){if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>9){g.moved=true;stopTimer();}return;}
            const bounds=this.floatingMenuBounds();if(!bounds)return;
            const x=Math.max(bounds.left,Math.min(bounds.right,event.clientX-g.dx)),y=Math.max(bounds.top,Math.min(bounds.bottom,event.clientY-g.dy));
            this.placeFloatingButton(button,x,y);
        });
        button.addEventListener('pointerup',event=>finish(event));
        button.addEventListener('pointercancel',event=>finish(event,true));
        button.addEventListener('lostpointercapture',event=>finish(event,true));
        button.addEventListener('contextmenu',event=>event.preventDefault());
        button.addEventListener('click',event=>{
            if(suppress&&event.detail!==0){suppress=false;event.preventDefault();event.stopImmediatePropagation();}
        },true);
        button.addEventListener('keydown',event=>{
            if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
            event.preventDefault();
            const pos={...this.floatingPosition()};
            if(event.key==='ArrowLeft')pos.side='left';
            else if(event.key==='ArrowRight')pos.side='right';
            else pos.ratio=Math.max(0,Math.min(1,pos.ratio+(event.key==='ArrowDown'?0.1:-0.1)));
            this.saveFloatingPosition(pos);this.layoutFloatingButton();
        });
    }
    positionFloatingMenu(dialog) {
        const view=this.floatingViewport(),button=document.querySelector?.('#menu-button');
        if(!view||!button||!dialog?.style||!dialog.open)return;
        dialog.style.removeProperty('--floating-menu-max');
        const rect=button.getBoundingClientRect(),natural=dialog.getBoundingClientRect();
        const layout=WorkspaceApp.floatingDialogLayout(view,rect,natural.width,Math.max(natural.height,dialog.scrollHeight+2));
        dialog.style.setProperty('--floating-menu-x',Math.round(layout.x)+'px');
        dialog.style.setProperty('--floating-menu-y',Math.round(layout.y)+'px');
        dialog.style.setProperty('--floating-menu-max',Math.floor(layout.maxHeight)+'px');
    }
    observeHeader() {
        this.headerObserver?.disconnect();
        const header=document.querySelector('.workspace-topbar');
        if(!header)return;
        const measure=()=>document.documentElement.style.setProperty('--workspace-header-height',Math.ceil(header.getBoundingClientRect().height)+'px');
        measure();
        if(typeof ResizeObserver==='function'){this.headerObserver=new ResizeObserver(measure);this.headerObserver.observe(header);}
    }
    installHTML() {
        const ready=this.offlineState==='offlineReady',prompt=globalThis.ReleaseGuard?.installPrompt;
        return `<section class="card settings-install"><h2>${this.icon('system')}${this.t('installHelp')}</h2><p role="status">${this.t(ready?'installReady':'installPending')}</p>${prompt?`<button class="btn primary" data-action="install-app" ${ready?'':'disabled'}>${this.t('installApp')}</button>`:''}<details class="settings-install-guide"><summary>${this.t('installInstructionsTitle')}</summary><p>${this.t('installInstructions')}</p></details></section>`;
    }
    updateInstallStatus(){const section=document.getElementById('install-status');if(section)section.innerHTML=this.installHTML();}
    async installApp(){
        const prompt=globalThis.ReleaseGuard?.installPrompt;if(!prompt){this.toast('installUnavailable');return;}
        if(this.offlineState!=='offlineReady'){this.toast('installPending');return;}
        let prompted=false;try{await this.saveImmediate('beforeInstall',true);prompted=true;await prompt.prompt();await prompt.userChoice;}
        catch(_){this.toast('installUnavailable',true);}
        finally{if(prompted&&globalThis.ReleaseGuard?.installPrompt===prompt)globalThis.ReleaseGuard.installPrompt=null;this.updateInstallStatus();}
    }
    // Date-only fields follow application preferences. Keep valid values in ISO
    // and retain invalid/unfinished text for explicit validation and recovery.
    static calendarInputFormat(language,preference){
        return ['dmy','mdy','iso'].includes(preference)?preference:language==='fr'?'dmy':'iso';
    }
    static validCalendarInput(value){
        if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
        const instant=Date.parse(value+'T00:00:00Z');
        return Number.isFinite(instant)&&new Date(instant).toISOString().slice(0,10)===value;
    }
    static parseCalendarInput(value,format){
        const raw=String(value??'').trim();
        if(!raw)return '';
        const ascii=raw.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x06f0?0x06f0:0x0660)));
        if(WorkspaceApp.validCalendarInput(ascii))return ascii; // Unambiguous ISO paste.
        let match,year,month,day;
        if(format==='iso'){
            match=ascii.match(/^(\d{4})([-\/])(\d{1,2})\2(\d{1,2})$/)||ascii.match(/^(\d{4})()(\d{2})(\d{2})$/);
            if(match)[year,month,day]=[match[1],match[3],match[4]];
        }else if(format==='dmy'||format==='mdy'){
            match=ascii.match(/^(\d{1,2})([\/.-])(\d{1,2})\2(\d{4})$/)||ascii.match(/^(\d{2})()(\d{2})(\d{4})$/);
            if(match){year=match[4];[day,month]=format==='dmy'?[match[1],match[3]]:[match[3],match[1]];}
        }
        if(!year)return raw;
        const iso=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
        return WorkspaceApp.validCalendarInput(iso)?iso:raw;
    }
    static displayCalendarInput(value,format){
        const raw=String(value??'');
        if(!WorkspaceApp.validCalendarInput(raw))return raw;
        const [year,month,day]=raw.split('-');
        return format==='dmy'?day+'/'+month+'/'+year:format==='mdy'?month+'/'+day+'/'+year:raw;
    }
    calendarInputAttrs(value){
        const format=WorkspaceApp.calendarInputFormat(this.prefs.language,this.prefs.dateFormat);
        const placeholder=format==='dmy'?(this.prefs.language==='fr'?'JJ/MM/AAAA':'DD/MM/YYYY'):format==='mdy'?'MM/DD/YYYY':'YYYY-MM-DD';
        return 'type="text" data-calendar-date="'+format+'" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="'+placeholder+'" title="'+placeholder+'" value="'+this.esc(WorkspaceApp.displayCalendarInput(value,format))+'"';
    }
    calendarControl(input,label,disabled=false,max=''){
        const open={fr:'Ouvrir le calendrier',en:'Open calendar',ar:'فتح التقويم'}[this.prefs.language]||'Open calendar';
        const accessible=this.esc(open+' · '+label),locked=disabled?' disabled':'';
        return '<span class="calendar-control">'+input+'<button type="button" class="btn calendar-toggle" data-calendar-open aria-label="'+accessible+'" title="'+accessible+'"'+locked+'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg></button><input type="date" class="calendar-native" data-calendar-native tabindex="-1" aria-label="'+accessible+'"'+(max?' max="'+this.esc(max)+'"':'')+locked+'></span>';
    }
    openCalendar(button){
        const group=button.closest('.calendar-control'),native=group.querySelector('[data-calendar-native]'),text=group.querySelector('[data-calendar-date]');
        const value=WorkspaceApp.readCalendarInput(text);
        native.value=WorkspaceApp.validCalendarInput(value)?value:'';
        try{native.showPicker();}catch(_){group.classList.add('calendar-fallback');native.tabIndex=0;native.focus();}
    }
    static readCalendarInput(input){
        return input?.dataset?.calendarDate?WorkspaceApp.parseCalendarInput(input.value,input.dataset.calendarDate):input?.value??'';
    }
    static readFormFields(form){
        const fields=Object.fromEntries(new FormData(form));
        for(const field of form.querySelectorAll?.('[data-calendar-date][name]')||[]){
            if(!field.disabled)fields[field.name]=WorkspaceApp.readCalendarInput(field);
        }
        if(form.dataset?.entryProfile&&FentonUI?.isFentonProfile(form.dataset.entryProfile)){
            fields.ageMode='pma';
            if(fields.fentonAgeFormat==='weeks'){
                const w=fields.gestationalAgeWeeks,d=fields.gestationalAgeDays;
                fields.postmenstrualDays=w!==''&&w!==undefined&&/^\d+$/.test(w)&&/^\d+$/.test(d||'')&&Number(d)<=6?String(Number(w)*7+Number(d)):'';
            }else{fields.gestationalAgeWeeks='';fields.gestationalAgeDays='';}
        }
        return fields;
    }

    static syncFentonAgeFields(form){
        const mode=form?.elements?.namedItem('fentonAgeFormat')?.value;
        if(!['days','weeks'].includes(mode))return;
        const previous=form.querySelector('[data-fenton-format]:not([hidden])')?.dataset.fentonFormat;
        const get=n=>form.elements.namedItem(n);
        const pma=get('postmenstrualDays'),week=get('gestationalAgeWeeks'),day=get('gestationalAgeDays');
        if(previous&&previous!==mode&&pma&&week&&day){
            if(mode==='weeks'){
                const n=/^\d+$/.test(pma.value)?Number(pma.value):NaN;
                week.value=Number.isSafeInteger(n)?String(Math.floor(n/7)):'';
                day.value=Number.isSafeInteger(n)?String(n%7):'';
            }else{
                const w=/^\d+$/.test(week.value)?Number(week.value):NaN,d=/^\d+$/.test(day.value||'')?Number(day.value):NaN;
                pma.value=Number.isSafeInteger(w)&&Number.isSafeInteger(d)&&d<=6?String(w*7+d):'';
            }
        }
        for(const group of form.querySelectorAll('[data-fenton-format]')){
            group.hidden=group.dataset.fentonFormat!==mode;
            for(const input of group.querySelectorAll('input'))input.disabled=group.hidden;
        }
    }

    dateSettingsHTML() {
        const labels={fr:{zone:'Fuseau horaire',format:'Format des dates',system:'Automatique (appareil)',auto:'Automatique (langue)',help:'Ces préférences modifient l’affichage, jamais les dates de naissance ni les mesures enregistrées. Les champs de saisie des dates suivent le format sélectionné.'},en:{zone:'Time zone',format:'Date format',system:'Automatic (device)',auto:'Automatic (language)',help:'These preferences change display, never recorded birth dates or measurements. Date entry fields follow the selected format.'},ar:{zone:'المنطقة الزمنية',format:'تنسيق التاريخ',system:'تلقائي (الجهاز)',auto:'تلقائي (اللغة)',help:'تغيّر هذه الإعدادات العرض فقط دون تغيير تواريخ الميلاد أو القياسات المحفوظة. تتبع حقول إدخال التاريخ التنسيق المحدد.'}}[this.prefs.language];
        const zones=[...new Set(['UTC','Africa/Niamey',Intl.DateTimeFormat().resolvedOptions().timeZone,this.prefs.timeZone,...(Intl.supportedValuesOf?.('timeZone')||[])])].filter(v=>v&&v!=='system'&&DateUI.validTimeZone(v)).sort();
        const select=(key,label,choices)=>'<div class="setting-row"><label for="'+key+'-button">'+this.esc(label)+'</label><select class="choice-trigger" id="'+key+'-button" data-date-preference="'+key+'">'+choices.map(([v,name])=>'<option value="'+this.esc(v)+'"'+(this.prefs[key]===v?' selected':'')+'>'+this.esc(name)+'</option>').join('')+'</select></div>';
        return select('timeZone',labels.zone,[['system',labels.system],...zones.map(v=>[v,v])])+select('dateFormat',labels.format,[['auto',labels.auto],['dmy','JJ/MM/AAAA · DD/MM/YYYY'],['mdy','MM/DD/YYYY'],['iso','YYYY-MM-DD']])+'<p class="hint">'+this.esc(labels.help)+'</p>';
    }

    static contextTourKey='zscore-context-tour-v1';
    static contextTourSteps=[{"page":"single","view":"entry","mode":"welcome","target":"","key":"tour0","chapter":"Welcome"},{"page":"single","view":"entry","mode":"desktop","target":"#sidebar-button","key":"tour1","chapter":"Welcome"},{"page":"single","view":"entry","mode":"desktop","target":"#main-nav","key":"tour2","chapter":"Welcome"},{"page":"single","view":"entry","mode":"mobile","target":"#menu-button","key":"tour3","chapter":"Welcome"},{"page":"single","view":"entry","mode":"mobile-moved","target":"#menu-button","key":"tour62","chapter":"Welcome"},{"page":"single","view":"entry","mode":"mobile-menu","target":".header-options","key":"tour4","chapter":"Welcome"},{"page":"single","view":"entry","mode":"status","target":".workspace-status-line|.mobile-menu-status","key":"tour5","chapter":"Welcome"},{"page":"single","view":"entry","mode":"work","target":".workspace-heading-actions|.mobile-menu-work-actions","key":"tour6","chapter":"Welcome"},{"page":"single","view":"entry","mode":"","target":"#single-form [data-field=caseId]","key":"tour7","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form [data-field=name]","key":"tour8","chapter":"Single"},{"page":"single","view":"entry","mode":"choice","target":"#single-ageMode-picker","key":"tour9","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form .age-fields:not([hidden])","key":"tour10","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form [data-field=measurementDate]","key":"tour11","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-gender-picker","key":"tour12","chapter":"Single"},{"page":"single","view":"entry","mode":"choice","target":"#single-weightUnit-picker","key":"tour13","chapter":"Single"},{"page":"single","view":"entry","mode":"info","target":"#single-weight-info","key":"tour64","chapter":"Single"},{"page":"single","view":"entry","mode":"choice","target":"#single-heightUnit-picker","key":"tour14","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-position-picker","key":"tour15","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form [data-field=muac]","key":"tour16","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-oedema-picker","key":"tour17","chapter":"Single"},{"page":"single","view":"entry","mode":"choice","target":"#single-growthProfile-picker","key":"tour18","chapter":"Single"},{"page":"single","view":"entry","mode":"choice","target":"#single-careProtocol-picker","key":"tour19","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form .clinical-fields>summary","key":"tour20","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form .clinical-fields .form-grid","key":"tour21","chapter":"Single"},{"page":"single","view":"entry","mode":"","target":"#single-form .additional-fields","key":"tour22","chapter":"Single"},{"page":"single","view":"entry","mode":"mobile-dock","target":"#mobile-actions-button","key":"tour63","chapter":"Single"},{"page":"single","view":"entry","mode":"actions","target":".form-top-actions|.mobile-actions-grid","key":"tour23","chapter":"Single"},{"page":"single","view":"result","mode":"","target":".nutrition-result","key":"tour24","chapter":"Single"},{"page":"single","view":"result","mode":"","target":".indicator-grid","key":"tour25","chapter":"Single"},{"page":"single","view":"charts","mode":"","target":".workspace-view-nav","key":"tour26","chapter":"Single"},{"page":"single","view":"details","mode":"actions","target":".result-toolbar|.mobile-actions-grid","key":"tour27","chapter":"Single"},{"page":"batch","view":"entry","mode":"","target":".workspace-view-nav","key":"tour28","chapter":"Batch"},{"page":"batch","view":"entry","mode":"","target":"#batch-form .entry-core-grid","key":"tour29","chapter":"Batch"},{"page":"batch","view":"entry","mode":"actions","target":".form-top-actions|.mobile-actions-grid","key":"tour30","chapter":"Batch"},{"page":"batch","view":"entry","mode":"csv","target":".csv-tools","key":"tour31","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"#batch-search","key":"tour32","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":".batch-selection-bar","key":"tour33","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"#batch-mobile-filter|.batch-kpis","key":"tour34","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"[data-batch-select]","key":"tour35","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"#batch-delete-0","key":"tour36","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"#batch-correct-0","key":"tour37","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":".batch-record-body","key":"tour38","chapter":"Batch"},{"page":"batch","view":"results","mode":"","target":"#batch-browser-live .list-pagination","key":"tour39","chapter":"Batch"},{"page":"batch","view":"results","mode":"mobile-dock","target":"#mobile-actions-button","key":"tour65","chapter":"Batch"},{"page":"batch","view":"results","mode":"actions","target":".batch-actions|.mobile-actions-grid","key":"tour40","chapter":"Batch"},{"page":"batch","view":"quality","mode":"","target":"#quality-mobile-filter|.quality-heading-counts|.quality-review>summary","key":"tour41","chapter":"Batch"},{"page":"batch","view":"quality","mode":"","target":"#batch-view-quality .table-scroll","key":"tour42","chapter":"Batch"},{"page":"batch","view":"quality","mode":"","target":".quality-exports","key":"tour43","chapter":"Batch"},{"page":"batch","view":"statistics","mode":"","target":"#batch-view-statistics .compact-lot-summary > summary","key":"tour44","chapter":"Batch"},{"page":"batch","view":"statistics","mode":"","target":".lot-heading-actions","key":"tour45","chapter":"Batch"},{"page":"history","view":"backup","mode":"","target":".workspace-view-nav","key":"tour46","chapter":"History"},{"page":"history","view":"backup","mode":"","target":"#history-view-backup>.toolbar","key":"tour47","chapter":"History"},{"page":"history","view":"backup","mode":"","target":"#storage-capacity","key":"tour48","chapter":"History"},{"page":"history","view":"versions","mode":"","target":".history-filter-bar","key":"tour49","chapter":"History"},{"page":"history","view":"versions","mode":"","target":"#history-list","key":"tour50","chapter":"History"},{"page":"history","view":"versions","mode":"","target":"#history-pages","key":"tour51","chapter":"History"},{"page":"settings","view":"","mode":"","target":"#language-button","key":"tour52","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":"#theme-button","key":"tour53","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":"#timeZone-button","key":"tour54","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":"#dateFormat-button","key":"tour55","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":".settings-clinical","key":"tour56","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":".settings-update","key":"tour57","chapter":"Settings"},{"page":"settings","view":"","mode":"","target":"#install-status","key":"tour58","chapter":"Settings"},{"page":"references","view":"","mode":"","target":".quick-guide","key":"tour59","chapter":"References"},{"page":"references","view":"","mode":"","target":".compact-footer","key":"tour60","chapter":"References"},{"page":"single","view":"entry","mode":"end","target":"","key":"tour61","chapter":"Single"}];
    static contextTourRoute(mobile){
        return this.contextTourSteps.filter(s=>mobile?s.mode!=='desktop':!['mobile','mobile-menu','mobile-moved','mobile-dock'].includes(s.mode));
    }
    contextTourSeen(){
        if(this.contextTourDismissed)return true;
        try{return localStorage.getItem(WorkspaceApp.contextTourKey)==='1';}catch(_){return false;}
    }
    offerContextTour(){
        if(this.contextTourSeen())return;
        try{this.startContextTour();}catch(e){console.warn('Optional contextual tour unavailable',e);}
    }
    // The demo owns its own objects. The real workspace, storage manager and history manager
    // are never passed to it. Only the read-only growth engine/reference resources are shared.
    contextTourDemo(language){
        const demo=Object.create(WorkspaceApp.prototype);
        Object.assign(demo,{prefs:{...this.prefs,language,navCollapsed:false,growthProfile:'who',careProtocol:''},translations:this.translations,engine:this.engine,manifest:this.manifest,olderManifest:this.olderManifest,cdcManifest:this.cdcManifest,history:{recoveryErrors:[],catalogStats:{versions:10,backupBytes:16384}},offlineState:this.offlineState,saveState:'ready',page:'single',batchPage:0,qualityPage:0,historyPage:0,search:'',batchSearch:'',batchFilter:'all',historyFilter:'all'});
        demo.state=demo.emptyWorkspace();
        const sample=(i)=>({...demo.emptyDraft('who'),caseId:'DEMO-'+String(i+1).padStart(2,'0'),name:({fr:'Enfant fictif',en:'Fictitious child',ar:'طفل افتراضي'}[language])+' '+(i+1),ageMode:'months',ageYears:'2',ageMonths:String(i%6),weight:String(11500+i*180),height:String(86+i*.5),gender:i%2?'F':'M',position:'H',oedema:i===2?'':'n',muac:'130'});
        const entries=Array.from({length:10},(_,i)=>this.engine.calculate(sample(i)));
        demo.tourExample=entries[0];demo.state.batch=entries.map((e,i)=>i===1||i===2?{child:e.child,result:null}:e);
        demo.sessions=entries.map((e,i)=>({id:'demo-'+i,name:e.child.name,createdAt:new Date(2026,0,1,10,i).toISOString(),metadata:{reason:'manual',workspace:{mode:'single',single:e,batch:[]}}}));
        demo.capacityInfo={usage:24576,quota:104857600};
        return demo;
    }
    contextTourRender(demo,step,doc,mobile){
        demo.page=step.page;demo.batchPane=step.page==='batch'?step.view:'entry';demo.historyPane=step.view==='versions'?'versions':'backup';
        demo.singleEditing=step.view==='entry';
        demo.state.single=step.page==='single'&&step.view!=='entry'?demo.tourExample:null;
        demo.singleView=['charts','details'].includes(step.view)?step.view:'summary';
        const root=doc.getElementById('app-root');root.innerHTML=demo.workspaceHTML();
        demo.enhanceSelects(doc);
        if(step.page==='history')demo.renderHistoryList(doc);
        if(step.page==='single'&&step.view==='charts'){const charts=root.querySelector('[data-single-charts]');if(charts)charts.innerHTML=demo.chartsHTML([demo.tourExample]);}
        for(const el of root.querySelectorAll('.reference-profile,.clinical-fields,.additional-fields,.quality-review,.compact-lot-summary'))el.open=true;
        if(step.mode==='csv')for(const id of ['csv-tools-body','csv-heading-actions']){const el=doc.getElementById(id);if(el)el.hidden=false;}
        for(const el of root.querySelectorAll('[data-save-state]'))el.textContent=demo.t('ready');
        const setConnection=el=>{if(el){const online=navigator.onLine;el.dataset.connection=online?'online':'offline';el.innerHTML='<span class="dot" aria-hidden="true"></span>'+demo.esc(demo.t(online?'online':'offline'));}};
        setConnection(doc.getElementById('connection'));
        const menu=doc.getElementById('tour-demo-menu');menu.hidden=true;menu.innerHTML='';menu.className='tour-demo-menu';menu.removeAttribute('style');
        if(mobile&&['mobile-menu','status','work'].includes(step.mode)){
            menu.classList.add('mobile-navigation-dialog');menu.innerHTML=demo.mobileNavigationHTML();menu.hidden=false;
            setConnection(menu.querySelector('#menu-connection'));
            for(const el of menu.querySelectorAll('[data-save-state]'))el.textContent=demo.t('ready');
        }
        if(mobile&&step.mode==='actions'){
            menu.classList.add('mobile-actions-dialog');
            const selector=demo.page==='batch'?(step.view==='entry'?'.form-top-actions button':'.batch-actions button'):(step.view==='entry'?'.form-top-actions button':'.result-toolbar button');
            menu.innerHTML='<div class="dialog-top"><h2>'+demo.esc(demo.t('mobileActions'))+'</h2></div><div class="mobile-actions-grid"></div>';
            for(const el of root.querySelectorAll(selector)){const copy=el.cloneNode(true);copy.removeAttribute('id');menu.querySelector('.mobile-actions-grid').append(copy);}
            menu.hidden=false;
        }
        const choice=doc.getElementById('tour-demo-choice');choice.hidden=true;choice.innerHTML='';
        if(step.mode==='choice'){
            const trigger=root.querySelector(step.target),sel=trigger&&doc.getElementById(trigger.dataset.select);
            if(sel){trigger.setAttribute('aria-expanded','true');choice.innerHTML=[...sel.options].map(o=>'<button type="button" role="option" aria-selected="'+o.selected+'"'+(o.disabled?' disabled':'')+'><span>'+demo.esc(o.textContent)+'</span>'+(o.selected?demo.icon('check'):'')+'</button>').join('');}
        }
        // Place the same floating control within the isolated demo. Never store its demo position.
        const bubble=root.querySelector('#menu-button');
        if(mobile&&bubble){
            const view={left:0,top:0,width:doc.documentElement.clientWidth,height:doc.documentElement.clientHeight};
            const bounds=WorkspaceApp.floatingBounds(view,44,root.querySelector('.mobile-action-dock')?.getBoundingClientRect().height||0);
            const pos=WorkspaceApp.floatingAnchor(bounds,demo.tourBubblePosition||{side:'right',ratio:0});
            bubble.style.setProperty('--floating-z-x',pos.x+'px');bubble.style.setProperty('--floating-z-y',pos.y+'px');
            if(!menu.hidden&&menu.classList.contains('mobile-navigation-dialog')){
                const rect=menu.getBoundingClientRect(),layout=WorkspaceApp.floatingDialogLayout(view,bubble.getBoundingClientRect(),rect.width,Math.max(rect.height,menu.scrollHeight+2));
                Object.assign(menu.style,{left:layout.x+'px',right:'auto',top:layout.y+'px',bottom:'auto',maxHeight:layout.maxHeight+'px'});
            }
        }
        root.inert=true;menu.inert=true;choice.inert=true;
        const visible=el=>el&&el.getClientRects().length&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0;
        // Desktop status wrapper is display:contents and has no own rectangle.
        if(step.mode==='status')return WorkspaceApp.contextTourStatusTargets(doc,mobile).find(visible)||null;
        return step.target.split('|').filter(Boolean).map(s=>doc.querySelector(s)).find(visible)||null;
    }
    static contextTourStatusTargets(doc,mobile){
        const scope=mobile?'.mobile-menu-status':'.workspace-status-line';
        return [doc.querySelector(scope+' .connection-badge'),doc.querySelector(scope+' [data-save-state]')].filter(Boolean);
    }
    static contextTourHighlight(rects,w,h){
        return rects.filter(Boolean).map(r=>{
            const left=Math.max(0,r.left-3),top=Math.max(0,r.top-3),right=Math.min(w,r.right+3),bottom=Math.min(h,r.bottom+3);
            return {left,top,right,bottom,width:right-left,height:bottom-top};
        }).filter(r=>r.width>0&&r.height>0);
    }
    static contextTourBounds(rects){
        if(!rects.length)return null;
        const left=Math.min(...rects.map(r=>r.left)),right=Math.max(...rects.map(r=>r.right)),top=Math.min(...rects.map(r=>r.top)),bottom=Math.max(...rects.map(r=>r.bottom));
        return {left,right,top,bottom,width:right-left,height:bottom-top};
    }
    static contextTourChoicePlacement(rect,w,h,desiredHeight,rtl,tipHeight){
        const width=Math.min(Math.max(rect.width,180),Math.max(0,w-16));
        const left=Math.max(8,Math.min(rtl?rect.right-width:rect.left,w-width-8));
        const above=Math.max(0,rect.top-12),below=Math.max(0,h-rect.bottom-12);
        // Prefer the real dropdown direction; on narrow screens reserve room for the guide opposite it.
        const up=below<Math.min(desiredHeight,320)&&above>below;
        const room=up?above:below,other=up?below:above;
        const maxHeight=Math.max(0,Math.min(320,room,w<=680?Math.max(36,room-Math.max(0,Math.min(tipHeight,160)-other)):room));
        const height=Math.min(desiredHeight,maxHeight);
        return {left,width,maxHeight,top:up?rect.top-height-4:rect.bottom+4};
    }
    static contextTourPlacement(view,rect,w,h){
        const m=8,g=12,maxX=Math.max(m,view.width-w-m),maxY=Math.max(m,view.height-h-m);
        if(!rect)return {x:Math.max(m,(view.width-w)/2),y:Math.max(m,(view.height-h)/2),side:'none'};
        const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
        const candidates=[
            {side:'bottom',space:view.height-rect.bottom-m,x:rect.left+(rect.width-w)/2,y:rect.bottom+g,need:h+g},
            {side:'top',space:rect.top-m,x:rect.left+(rect.width-w)/2,y:rect.top-h-g,need:h+g},
            {side:'right',space:view.width-rect.right-m,x:rect.right+g,y:rect.top+(rect.height-h)/2,need:w+g},
            {side:'left',space:rect.left-m,x:rect.left-w-g,y:rect.top+(rect.height-h)/2,need:w+g}];
        const chosen=candidates.find(c=>c.space>=c.need)||candidates.sort((a,b)=>b.space-b.need-(a.space-a.need))[0];
        return {x:clamp(chosen.x,m,maxX),y:clamp(chosen.y,m,maxY),side:chosen.side};
    }
    startContextTour(){
        if(this.contextTourActive||document.querySelector('dialog[open]')||this.batchInlineEdit||this.batchDeleting||this.transferBusy||this.batchComputing)return;
        const host=this,opener=document.activeElement,dialog=document.createElement('dialog'),frame=document.createElement('iframe');
        dialog.className='context-tour-host';dialog.setAttribute('aria-label',this.t('tourLaunch'));
        frame.title=this.t('tourDemo');frame.setAttribute('sandbox','allow-same-origin');frame.referrerPolicy='no-referrer';
        const originalLanguage=LanguageUI.preferredLanguage(this.prefs.language),originalTheme=LanguageUI.preferredTheme(this.prefs.theme);
        let language=originalLanguage,theme=originalTheme,index=0,demo=null,route=[],finished=false,resize=null,doc=null,detachLayout=()=>{};
        let started=false,configurationOpen=false,startChapter='Welcome';
        const themeMedia=matchMedia('(prefers-color-scheme: dark)');
        // The iframe remains scriptless and contains only the fictitious workspace. All
        // interactive tour controls belong to the real dialog, not the sandboxed document.
        frame.tabIndex=-1;
        dialog.innerHTML='<div id="tour-shield" aria-hidden="true"></div><svg id="tour-mask" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><mask id="tour-cutouts" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="white"/><rect id="tour-hole" width="0" height="0" rx="7" fill="black"/><rect id="tour-hole-extra" width="0" height="0" rx="7" fill="black"/></mask></defs><rect width="100%" height="100%" mask="url(#tour-cutouts)"/></svg><div id="tour-spot" aria-hidden="true" hidden></div><div id="tour-spot-extra" aria-hidden="true" hidden></div><div id="tour-arrow" aria-hidden="true" hidden></div><section id="tour-tip" role="region" aria-labelledby="tour-heading"></section>';
        const tip=dialog.querySelector('#tour-tip'),spot=dialog.querySelector('#tour-spot'),arrow=dialog.querySelector('#tour-arrow'),shield=dialog.querySelector('#tour-shield');
        const spots=[spot,dialog.querySelector('#tour-spot-extra')],holes=[dialog.querySelector('#tour-hole'),dialog.querySelector('#tour-hole-extra')];
        this.contextTourActive=true;
        const finish=()=>{
            if(finished)return;finished=true;host.contextTourDismissed=true;host.contextTourActive=false;
            try{localStorage.setItem(WorkspaceApp.contextTourKey,'1');}catch(_){}
            if(resize)resize.disconnect();
            detachLayout();themeMedia.removeEventListener('change',systemThemeChanged);
            dialog.close();dialog.remove();
            // Only explicitly chosen interface preferences are persisted; no clinical action is dispatched.
            if(language!==originalLanguage||theme!==originalTheme){host.readForms();host.prefs.language=language;host.prefs.theme=theme;host.persistPreferences();host.applyPreferences();host.render();}
            else if(opener?.isConnected)opener.focus?.({preventScroll:true});
        };
        const mobile=()=>frame.clientWidth<=680;
        const label=k=>demo.esc(demo.t(k));
        const build=(focusSelector='#tour-heading')=>{
            if(finished||!doc)return;
            detachLayout();
            const key=route[index]?.key;
            route=WorkspaceApp.contextTourRoute(mobile());
            const same=route.findIndex(s=>s.key===key);index=same>=0?same:Math.min(index,route.length-1);
            const step=route[index];
            if(!demo||demo.prefs.language!==language)demo=host.contextTourDemo(language);
            doc.documentElement.lang=language;doc.documentElement.dir=language==='ar'?'rtl':'ltr';
            demo.prefs.theme=theme;
            const resolved=theme==='dark'||theme==='system'&&themeMedia.matches?'dark':'light';
            doc.documentElement.dataset.theme=resolved;dialog.dataset.theme=resolved;
            dialog.lang=language;dialog.dir=language==='ar'?'rtl':'ltr';
            doc.documentElement.dataset.navCollapsed='false';
            const target=demo.contextTourRender(demo,step,doc,mobile());
            const chapters=[...new Set(route.map(s=>s.chapter))];
            const chosenChapter=started?step.chapter:startChapter;
            const showConfiguration=!started||configurationOpen;
            const icon=name=>host.icon(name);
            const field=(name,title,aria,options,selected,symbol,wide=false)=>'<label class="tour-setting'+(wide?' tour-setting-wide':'')+'"><span>'+icon(symbol)+label(title)+'</span><select data-tour-'+name+' aria-label="'+label(aria)+'">'+options.map(([v,n])=>'<option value="'+v+'"'+(v===selected?' selected':'')+'>'+n+'</option>').join('')+'</select></label>';
            const settings='<section id="tour-configuration" class="tour-configuration" aria-label="'+label('tourConfiguration')+'"'+(showConfiguration?'':' hidden')+'>'+(started?'<div class="tour-config-heading"><strong>'+label('tourConfiguration')+'</strong><button type="button" class="btn tour-config-button" data-tour="configure" aria-label="'+label('close')+'" title="'+label('close')+'">'+icon('close')+'</button></div>':'')+'<div class="tour-selectors">'+field('language','language','tourLanguage',[['fr','Français'],['en','English'],['ar','العربية']],language,'language')+field('theme','tourTheme','tourTheme',['system','light','dark'].map(v=>[v,label(v)]),theme,theme)+field('chapter',started?'tourChapter':'tourStartChapter',started?'tourChapter':'tourStartChapter',chapters.map(v=>[v,label('tourCh'+v)]),chosenChapter,'references',true)+'</div></section>';
            tip.innerHTML='<div class="tour-topline"><span>'+label('tourDemo')+'</span><span>'+demo.number(index+1,0)+' / '+demo.number(route.length,0)+'</span></div><h2 id="tour-heading" tabindex="-1">'+label(step.key+'Title')+'</h2><p>'+label(step.key+'Text')+'</p>'+(!target&&step.target?'<p class="tour-missing">'+label('tourUnavailable')+'</p>':'')+settings+'<div class="tour-controls"><div class="tour-control-start"><button type="button" class="btn" data-tour="skip">'+label('tourSkip')+'</button>'+(started?'<button type="button" class="btn tour-config-button" data-tour="configure" data-tour-config-toggle aria-controls="tour-configuration" aria-expanded="'+configurationOpen+'" aria-label="'+label('tourConfiguration')+'" title="'+label('tourConfiguration')+'">'+icon('settings')+'</button>':'')+'</div><div class="tour-control-end">'+(index?'<button type="button" class="btn" data-tour="prev">'+label('previous')+'</button>':'')+'<button type="button" class="btn primary" data-tour="'+(started&&index===route.length-1?'finish':'next')+'">'+label(!started?'tourStart':index===route.length-1?'tourFinish':'next')+'</button></div></div>';
            const view=frame.contentWindow;
            const layout=()=>{
                if(finished)return;
                const w=doc.documentElement.clientWidth,h=doc.documentElement.clientHeight;
                const anchor=target?.getBoundingClientRect();
                let targets=anchor?[anchor]:[];
                const choice=doc.getElementById('tour-demo-choice');
                tip.style.maxHeight='';
                if(step.mode==='status'){
                    targets=WorkspaceApp.contextTourStatusTargets(doc,mobile()).filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
                }
                if(anchor&&step.mode==='choice'&&choice.innerHTML){
                    choice.hidden=false;
                    choice.style.width=Math.min(Math.max(anchor.width,180),Math.max(0,w-16))+'px';
                    choice.style.maxHeight='320px';
                    const desiredHeight=choice.scrollHeight+2;
                    const p=WorkspaceApp.contextTourChoicePlacement(anchor,w,h,desiredHeight,language==='ar',tip.offsetHeight);
                    Object.assign(choice.style,{left:p.left+'px',top:p.top+'px',width:p.width+'px',maxHeight:p.maxHeight+'px'});
                    const c=choice.getBoundingClientRect();
                    if(p.maxHeight>0&&c.width>0&&c.height>0)targets.push(c);else choice.hidden=true;
                }
                // The mask cuts out only the actual rectangles. Their bounding box is
                // used solely to position the explanation, never to reveal the background.
                const regions=WorkspaceApp.contextTourHighlight(targets,w,h);
                for(let i=0;i<spots.length;i++){
                    const r=regions[i],outline=spots[i],hole=holes[i];
                    outline.hidden=!r;
                    if(r)Object.assign(outline.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
                    for(const [k,v] of Object.entries(r?{x:r.left,y:r.top,width:r.width,height:r.height}:{width:0,height:0}))hole.setAttribute(k,String(v));
                }
                const rect=WorkspaceApp.contextTourBounds(regions);
                if(rect&&step.mode==='choice'&&w<=680){
                    const free=Math.max(rect.top-20,h-rect.bottom-20);
                    if(free>=96&&free<tip.offsetHeight)tip.style.maxHeight=free+'px';
                }
                tip.classList.toggle('tour-centered',!rect);
                const pos=WorkspaceApp.contextTourPlacement({width:w,height:h},rect,tip.offsetWidth,tip.offsetHeight);
                tip.style.left=pos.x+'px';tip.style.top=pos.y+'px';tip.dataset.side=pos.side;
                arrow.hidden=!rect||pos.side==='none';
                if(rect&&!arrow.hidden){
                    const point=step.mode==='status'?(regions[0]||rect):rect;
                    const ax=Math.max(pos.x+12,Math.min(pos.x+tip.offsetWidth-12,point.left+point.width/2));
                    const ay=Math.max(pos.y+12,Math.min(pos.y+tip.offsetHeight-12,point.top+point.height/2));
                    arrow.dataset.side=pos.side;
                    arrow.style.left=(pos.side==='left'?pos.x+tip.offsetWidth-6:pos.side==='right'?pos.x-6:ax-6)+'px';
                    arrow.style.top=(pos.side==='top'?pos.y+tip.offsetHeight-6:pos.side==='bottom'?pos.y-6:ay-6)+'px';
                }
            };
            // Permit the specific navigation gestures only inside the isolated tour.
            shield.onpointerdown=shield.onpointermove=shield.onpointerup=shield.onpointercancel=null;
            if(target&&['mobile','mobile-moved','mobile-dock'].includes(step.mode)){
                let gesture=null;
                const over=e=>{const r=target.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;};
                shield.onpointerdown=e=>{
                    if(!over(e))return;
                    const r=target.getBoundingClientRect();gesture={id:e.pointerId,start:performance.now(),dx:e.clientX-r.left,dy:e.clientY-r.top,drag:false};
                    shield.setPointerCapture?.(e.pointerId);
                };
                shield.onpointermove=e=>{
                    if(!gesture||gesture.id!==e.pointerId||step.mode==='mobile-dock'||performance.now()-gesture.start<340)return;
                    gesture.drag=true;
                    const bounds=WorkspaceApp.floatingBounds({left:0,top:0,width:doc.documentElement.clientWidth,height:doc.documentElement.clientHeight},44,doc.querySelector('.mobile-action-dock')?.getBoundingClientRect().height||0);
                    const x=Math.max(bounds.left,Math.min(bounds.right,e.clientX-gesture.dx)),y=Math.max(bounds.top,Math.min(bounds.bottom,e.clientY-gesture.dy));
                    target.style.setProperty('--floating-z-x',x+'px');target.style.setProperty('--floating-z-y',y+'px');layout();
                };
                shield.onpointerup=e=>{
                    if(!gesture||gesture.id!==e.pointerId)return;
                    const moved=gesture.drag;gesture=null;
                    if(moved){
                        const bounds=WorkspaceApp.floatingBounds({left:0,top:0,width:doc.documentElement.clientWidth,height:doc.documentElement.clientHeight},44,doc.querySelector('.mobile-action-dock')?.getBoundingClientRect().height||0),r=target.getBoundingClientRect();
                        demo.tourBubblePosition=WorkspaceApp.floatingSnap(bounds,r.left,r.top);
                        const pos=WorkspaceApp.floatingAnchor(bounds,demo.tourBubblePosition);
                        target.style.setProperty('--floating-z-x',pos.x+'px');target.style.setProperty('--floating-z-y',pos.y+'px');layout();
                    }else if(step.mode==='mobile-dock'||step.mode==='mobile-moved'){configurationOpen=false;index=Math.min(route.length-1,index+1);build();}
                };
                shield.onpointercancel=()=>{gesture=null;};
            }
            if(step.mode==='status')view.scrollTo(0,0);
            else if(target)target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});else view.scrollTo(0,0);
            layout();tip.querySelector(focusSelector)?.focus({preventScroll:true});
            view.addEventListener('resize',layout);view.addEventListener('scroll',layout,{passive:true});
            detachLayout=()=>{view.removeEventListener('resize',layout);view.removeEventListener('scroll',layout);};
        };
        const systemThemeChanged=()=>{if(theme==='system')build();};
        themeMedia.addEventListener('change',systemThemeChanged);
        dialog.addEventListener('click',e=>{
            const btn=e.target.closest?.('button[data-tour]');if(!btn||!tip.contains(btn))return;
            e.preventDefault();e.stopPropagation();const cmd=btn.dataset.tour;
            if(['skip','finish'].includes(cmd)){finish();return;}
            if(cmd==='configure'&&started){configurationOpen=!configurationOpen;build('[data-tour-config-toggle]');return;}
            if(!['prev','next'].includes(cmd)||!route.length)return;
            configurationOpen=false;
            if(!started&&cmd==='next'){
                started=true;
                const first=route.findIndex(s=>s.chapter===startChapter);
                index=Math.max(1,first);
            }else index=Math.max(0,Math.min(route.length-1,index+(cmd==='prev'?-1:1)));
            build();
        });
        dialog.addEventListener('change',e=>{
            if(!tip.contains(e.target)||started&&!configurationOpen)return;
            if(e.target.matches('[data-tour-language]')&&['fr','en','ar'].includes(e.target.value)){language=e.target.value;build('[data-tour-language]');}
            else if(e.target.matches('[data-tour-theme]')&&['system','light','dark'].includes(e.target.value)){theme=e.target.value;build('[data-tour-theme]');}
            else if(e.target.matches('[data-tour-chapter]')){
                const next=route.findIndex(s=>s.chapter===e.target.value);
                if(next<0)return;
                if(!started){startChapter=e.target.value;build('[data-tour-chapter]');}
                else{index=next;configurationOpen=false;build('[data-tour-config-toggle]');}
            }
        });
        frame.addEventListener('load',()=>{
            if(finished)return;
            try{
                doc=frame.contentDocument;
                build();
                if(typeof ResizeObserver==='function'){let width=frame.clientWidth;resize=new ResizeObserver(()=>{if(width!==frame.clientWidth){width=frame.clientWidth;build();}});resize.observe(frame);}
            }catch(e){console.warn('Context tour unavailable',e);finish();}
        },{once:true});
        dialog.addEventListener('cancel',e=>{e.preventDefault();finish();});
        frame.srcdoc='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="css/workspace.css"></head><body><div id="app-root"></div><div id="tour-demo-menu" hidden></div><div id="tour-demo-choice" class="choice-popup" hidden></div></body></html>';
        dialog.prepend(frame);document.body.append(dialog);
        try{dialog.showModal();}catch(e){themeMedia.removeEventListener('change',systemThemeChanged);dialog.remove();this.contextTourActive=false;throw e;}
    }

    settingsHTML() {
        const names={fr:'Français',en:'English',ar:'العربية'};
        const label=kind=>kind==='growthProfile'?'growthProfileDefault':kind==='careProtocol'?'careProtocolDefault':kind==='fentonMode'?'fentonEvaluationType':kind;
        const value=kind=>kind==='language'?names[this.prefs.language]:this.t(kind==='growthProfile'?(FentonUI?.isFentonProfile(this.prefs.growthProfile)?'profileFentonOnline':WorkspaceApp.profileLabelKey(this.prefs.growthProfile)):kind==='fentonMode'?(this.prefs.growthProfile==='fenton-birthsize'?'fentonModeBirth':'fentonModeGrowth'):kind==='careProtocol'?this.prefs.careProtocol==='niger2025'?'careNiger2025':this.prefs.careProtocol==='niger2023'?'careNiger2023':'careWHO':this.prefs.theme);
        const picker=kind=>`<div class="setting-row${kind==='fentonMode'?' fenton-mode-field':''}"><label id="${kind}-label" for="${kind}-button">${this.t(label(kind))}</label><button id="${kind}-button" class="choice-trigger" data-action="header-panel" data-kind="${kind}" aria-haspopup="listbox" aria-controls="choice-popup" aria-expanded="false" aria-labelledby="${kind}-label ${kind}-value">${this.icon(kind==='theme'?this.prefs.theme:kind==='careProtocol'?'references':'language')}<span class="choice-value" id="${kind}-value"${kind==='language'?' dir="auto"':''}>${this.esc(value(kind))}</span><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>`;
        return `<div class="settings-layout"><section class="card settings-card settings-preferences" aria-labelledby="settings-preferences-title"><h2 id="settings-preferences-title">${this.icon('settings')}${this.t('settingsPreferences')}</h2><p class="hint">${this.t('settingsHelp')}</p><div class="settings-grid">${picker('language')}${picker('theme')}${this.dateSettingsHTML()}</div></section><section class="card settings-card settings-clinical" aria-labelledby="settings-clinical-title"><h2 id="settings-clinical-title">${this.icon('references')}${this.t('settingsClinical')}</h2><div class="settings-grid">${picker('growthProfile')}${(FentonUI?.isFentonProfile(this.prefs.growthProfile)?picker('fentonMode'):this.prefs.growthProfile==='who'?picker('careProtocol'):'')}</div><p class="hint">${this.t('growthProfileDefaultHelp')}</p> ${FentonUI?.isFentonProfile(this.prefs.growthProfile)?'':`<p class="hint">${this.t('careProtocolDefaultHelp')}</p>`}</section><section class="card settings-update" aria-labelledby="settings-update-title"><h2 id="settings-update-title">${this.icon('history')}${this.t('settingsUpdates')}</h2><p class="settings-version">${this.t('updateCurrent').replace('{version}',WorkspaceApp.version)}</p><p class="hint">${this.t('settingsUpdateHelp')}</p><div id="settings-update-status">${this.updateSettingsHTML()}</div></section><div id="install-status">${this.installHTML()}</div><section class="card settings-tour"><h2>${this.icon('info')}${this.t('tourLaunch')}</h2><p class="hint">${this.t('tourReplayHelp')}</p><button class="btn" type="button" data-action="start-context-tour">${this.t('tourLaunch')}</button></section></div>`;
    }
    resultHeadingHTML(entry) {
        const child=entry?.child;
        return `<div class="results-heading-group"><h2 id="results-title" class="flow-focus" tabindex="-1">${this.t('resultsTitle')}</h2>${child?`<div class="result-status"><strong><bdi>${this.esc(child.name || child.caseId || this.t('unknown'))}</bdi></strong>${entry.result.status!=='complete'?`<span class="badge">${this.esc(this.t(entry.result.status))}</span>`:''}</div>${this.infoButton('centileHelp','percentileLabel')}`:''}</div>`;
    }
    profileDetailsHTML(child,result) {
        if(!child?.growthProfile&&!result?.profileContext)return '';
        const e=v=>this.esc(v),t=k=>e(this.t(k)),context=result?.profileContext;
        if(result?.referenceFamily==='FENTON2025'){
            const modeKey=result.fentonMode==='birthsize'?'profileFentonBirthsize':'profileFentonGrowth';
            const deltaZNote=(result.fentonMode||'growth')==='growth'&&result.profileContext?.birthGaSource!=='explicit'?`<p class="hint">${t('fentonDeltaZBaselineNote')}</p>`:'';
            return `<div class="profile-context"><p>${t(modeKey)}</p><p>${t(result.fentonMode==='birthsize'?'fentonBirthAgeDays':'postmenstrualDays')} : ${e(result.gaDays??child.postmenstrualDays??this.t('unknown'))}</p>${deltaZNote}<p>${t('fentonAttribution')}</p></div>`;
        }
        if(result?.intergrowthContext){const a=result.intergrowthContext.age;return `<div class="profile-context"><p>${t('profileINTERGROWTH')}</p><p>${t('postmenstrualDays')} : ${e(a.postmenstrualDays)}${Number.isFinite(a.chronologicalDays)?' · '+t('ageDays')+' : '+e(a.chronologicalDays):''}${Number.isFinite(a.birthGestationDays)?' · '+t('birthGestationDays')+' : '+e(a.birthGestationDays):''}</p><p>${t('intergrowthDescriptive')}</p></div>`;}
        const policy=child.growthProfile==='us'||context?.profile==='us'?'profileUS':'profileWHO';
        const ages=context?`<p>${t('reportedAgeMonths')} : ${e(this.number(context.reportedAgeInMonths,3))} · ${t('calculationAgeMonths')} : ${e(this.number(result.ageInMonths,3))} · ${t('agePrecision')} : ${t(context.agePrecision)}</p>`:'';
        const methods=result?.referenceFamily==='CDC2000'?`<p>${t('cdcInterpretation')}</p><p class="hint">${t('usCdcScreeningNote')}</p>${['weightForAge','heightForAge','bmiForAge'].filter(k=>result[k]?.method).map(k=>`<p>${t(k)} : ${e(result[k].method)} · ${t('modifiedZscore')} : ${e(this.number(result[k].modifiedZscore,3))}</p>`).join('')}${Number.isFinite(result.bmiForAge?.percentOfP95)?`<p>${t('percentOfP95')} : ${e(this.number(result.bmiForAge.percentOfP95,1))} %</p>`:''}`:child.growthProfile==='us'?`<p class="hint">${t('usCdcScreeningNote')}</p>`:'';
        return `<div class="profile-context"><p>${t('growthProfile')} : ${t(policy)}</p>${ages}${methods}</div>`;
    }
    resultActionsHTML(child) {
        const exports=()=>`${this.toolButton('exportPDF','pdf','export-pdf',{disabled:this.pdfBusy,showLabel:true})}${this.toolButton('exportCSV','csv','csv-results',{showLabel:true})}`;
        const editing=!!this.singleEditing;
        return `<div class="toolbar compact-toolbar result-toolbar">${this.toolButton('print','print','print',{showLabel:true})}${exports()}${child.caseId?this.toolButton('newVisit','plus','new-visit',{showLabel:true,labelKey:'newVisitShort'}):''}<button id="single-view-toggle" class="icon-button action-with-label" data-action="${editing?'show-results':'edit-measures'}" aria-controls="measure-card" aria-expanded="${editing}" title="${this.esc(this.t(editing?'showResults':'editMeasures'))}" aria-label="${this.esc(this.t(editing?'showResults':'editMeasures'))}">${this.icon(editing?'chart':'edit')}${this.actionLabelHTML(editing?'showResults':'editMeasures')}</button>${!editing?this.toolButton('saveNow','save','save',{showLabel:true,labelKey:'saveShort'}):''}</div>`;
    }
    // Preserve the current disclosure when a profile/protocol rebuilds the same mobile entry form.
    renderEntryProfile(prefix,focusId) {
        const mobile=typeof matchMedia==='function'&&matchMedia('(max-width: 680px)').matches;
        const section=()=>document.getElementById(prefix+'-form')?.querySelector?.('.clinical-fields');
        const previous=mobile?section()?.open:undefined;
        this.render(focusId);
        if(typeof previous==='boolean'){const next=section();if(next)next.open=previous;}
    }
    /** The postnatal model does not calculate skinfold Z-scores. Preserve existing values until explicitly cleared. */
    formSectionSummary(prefix,title,help,brief='') {
        return `<summary class="form-section-summary" data-section-title="${this.esc(title)}"><span class="form-section-title">${this.t(title)}</span>${brief?`<span class="form-section-brief">${this.esc(this.t(brief))}</span>`:''}</summary><span class="disclosure-help">${this.infoButton(help,title,`${prefix}-${help}-section-info`)}</span>`;
    }
    fentonAgeEntryHTML(prefix,data,field,compact){
        const mode=data.fentonAgeFormat==='weeks'||(!data.fentonAgeFormat&&!data.postmenstrualDays&&data.gestationalAgeWeeks!==''&&data.gestationalAgeWeeks!=null)?'weeks':'days';
        const dayAttrs='min="160" max="'+(data.growthProfile==='fenton-birthsize'?295:350)+'" step="1" inputmode="numeric"'+(mode==='weeks'?' disabled':'');
        const weekAttrs='min="22" max="'+(data.growthProfile==='fenton-birthsize'?42:50)+'" step="1" inputmode="numeric" placeholder="'+this.esc(this.t('fentonShortWeeks'))+'"'+(mode==='days'?' disabled':'');
        const remAttrs='min="0" max="6" step="1" inputmode="numeric" placeholder="'+this.esc(this.t('fentonShortDays'))+'"'+(mode==='days'?' disabled':'');
        return `<div class="field fenton-age-entry"><input type="hidden" name="ageMode" value="pma"><div class="field-label"><label class="sr-only" for="${prefix}-fentonAgeFormat">${this.t(data.growthProfile==='fenton-birthsize'?'fentonBirthAgeFormat':'fentonGrowthAgeFormat')}</label><select id="${prefix}-fentonAgeFormat" name="fentonAgeFormat" data-title-choice><option value="days"${mode==='days'?' selected':''}>${this.t(data.growthProfile==='fenton-birthsize'?'fentonBirthAgeDays':'fentonPmaDaysTitle')}</option><option value="weeks"${mode==='weeks'?' selected':''}>${this.t(data.growthProfile==='fenton-birthsize'?'fentonBirthWeeksTitle':'fentonPmaWeeksTitle')}</option></select>${this.infoButton('fentonGaHelp','fentonAgeFormat',prefix+'-fenton-age-info')}</div><div class="fenton-age-values" data-fenton-format="days"${mode==='days'?'':' hidden'}>${field('postmenstrualDays','number',dayAttrs)}</div><div class="fenton-age-values fenton-age-weeks" data-fenton-format="weeks"${mode==='weeks'?'':' hidden'}>${field('gestationalAgeWeeks','number',weekAttrs)}${field('gestationalAgeDays','number',remAttrs)}</div></div>`;
    }
    static compactEntryForm(prefix){return prefix==='single'||prefix==='batch';}
    static desktopSingleSections(prefix){return prefix==='single'&&typeof matchMedia==='function'&&matchMedia('(min-width: 681px)').matches;}
    additionalFormHTML(prefix,data,ig,field) {
        const skinfolds=['tricepsSkinfold','subscapularSkinfold'];
        const hasSkinfolds=skinfolds.some(key=>SupplementaryUI.present(data[key]));
        if(ig&&!hasSkinfolds)return '';
        const open=WorkspaceApp.desktopSingleSections(prefix)||(ig?hasSkinfolds:SupplementaryUI.fields.some(key=>SupplementaryUI.present(data[key])));
        const inactive=WorkspaceApp.inactiveEntryFields(data);
        const hidden=!ig&&['headCircumference',...skinfolds].every(k=>inactive.has(k)&&WorkspaceApp.entryEmpty(data,k));
        const summaryKey=!ig&&data.growthProfile==='us'?'additionalMeasuresWho':'additionalMeasures';
        const numeric='min="1.8" max="40" step="0.1" inputmode="decimal"';
        const fields=(ig?'':field('headCircumference','number','min="25" max="64" step="0.1" inputmode="decimal"'))
            +field('tricepsSkinfold','number',numeric)+field('subscapularSkinfold','number',numeric);
        const clear=ig?`<button type="button" class="btn" data-action="clear-unsupported-skinfolds" data-prefix="${prefix}">${this.t('clearUnsupportedSkinfolds')}</button>`:'';
        return `<details class="additional-fields"${open?' open':''}${hidden?' hidden':''}>${WorkspaceApp.compactEntryForm(prefix)?this.formSectionSummary(prefix,summaryKey,ig?'intergrowthUnsupportedMeasures':'additionalMeasureHelp',ig?'intergrowthUnsupportedMeasures':''):`<summary>${this.t(summaryKey)}</summary><p class="hint">${this.t(ig?'intergrowthUnsupportedMeasures':'additionalMeasureHelp')}</p>`}${ig?'':`<p class="hint">${this.esc(this.t('additionalAgeScope'))}</p>`}<div class="form-grid">${fields}</div>${clear}</details>`;
    }
    // This bridge receives only markup from the existing clinical renderers. Parse into an
    // inert template, then reconstruct allowed nodes; never attach the parsed tree itself.
    static collaborationFragment(markup,doc=document){
        const template=doc.createElement('template');
        template.innerHTML=markup;
        return WorkspaceApp.copyClinicalNodes(template.content,doc);
    }
    static copyClinicalNodes(source,doc){
        const html='http://www.w3.org/1999/xhtml',svg='http://www.w3.org/2000/svg';
        const tags=new Set('form div label small input select option p h2 h3 h4 details summary button strong span section bdi b em i ul ol li dl dt dd a'.split(' '));
        const icons=new Set('svg path circle rect line polyline polygon g'.split(' '));
        const common=new Set('class id title role dir lang tabindex hidden'.split(' '));
        const attributes={form:['novalidate'],label:['for'],input:['type','name','value','inputmode','autocomplete','maxlength','min','max','step','placeholder','disabled','required'],select:['name','disabled','required'],option:['value','selected','disabled'],details:['open'],button:['type','disabled'],a:['href','target','rel']};
        const svgAttrs=new Set('viewBox fill stroke stroke-width stroke-linecap stroke-linejoin focusable d cx cy r x y width height rx ry x1 x2 y1 y2 points'.split(' '));
        const dataAttrs=new Set(['data-field','data-calendar-date','data-calendar-open','data-calendar-native','data-age','data-gestation','data-action','data-info','data-prefix','data-title-choice','data-choice-prefix','data-choice-birth-label','data-stale-notice','data-entry-profile','data-fenton-format','data-fenton-notice','data-section-title']);
        const links=new Set(['https://www.who.int/publications/i/item/9789240082830','https://www.who.int/publications/i/item/9789240122840','https://reliefweb.int/report/niger/protocole-national-de-prise-en-charge-integree-de-la-malnutrition-aigue-janvier-2023','https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator/blob/main/docs/references/PCIMA_NIGER_2025.md']);
        const fail=()=>{throw Error('invalid_response');};
        let count=0;
        const copy=(node,depth)=>{
            if(++count>12000||depth>48)fail();
            if(node.nodeType===3)return doc.createTextNode(node.textContent);
            if(node.nodeType!==1)fail();
            const tag=node.localName,isSvg=node.namespaceURI===svg;
            if(isSvg?!icons.has(tag):node.namespaceURI!==html||!tags.has(tag))fail();
            const out=isSvg?doc.createElementNS(svg,tag):doc.createElement(tag);
            for(const a of Array.from(node.attributes)){
                const key=a.name,value=a.value;
                if(a.namespaceURI||!(common.has(key)||/^aria-[a-z-]+$/.test(key)||(isSvg?svgAttrs.has(key):dataAttrs.has(key)||(attributes[tag]||[]).includes(key))))fail();
                if(key==='href'&&(!links.has(value)||tag!=='a'))fail();
                if(key==='target'&&value!=='_blank')fail();
                if(key==='rel'&&value!=='noopener noreferrer')fail();
                if(key==='type'&&(tag==='input'?!['text','number','date'].includes(value)&&!(value==='hidden'&&node.getAttribute('name')==='ageMode'&&node.getAttribute('value')==='pma'):tag==='button'?value!=='button':true))fail();
                if(key==='data-action'&&!['show-info','clear-unsupported-skinfolds'].includes(value))fail();
                if(key==='data-prefix'&&value!=='collab-entry')fail();
                if(key==='data-entry-profile'&&(tag!=='form'||!WorkspaceApp.availableProfiles().includes(value)))fail();
                if(key==='data-fenton-format'&&(tag!=='div'||!['days','weeks'].includes(value)))fail();
                if(key==='data-fenton-notice'&&(tag!=='p'||value!==''))fail();
                if(key==='data-section-title'&&tag!=='summary')fail();
                if(key==='data-calendar-open'&&tag!=='button')fail();
                if(key==='data-calendar-native'&&(tag!=='input'||node.getAttribute('type')!=='date'||node.hasAttribute('name')))fail();
                if(isSvg&&['fill','stroke'].includes(key)&&! /^(none|currentColor|#[0-9a-fA-F]{3,8})$/.test(value))fail();
                out.setAttribute(key,value);
            }
            if(tag==='a'){out.setAttribute('target','_blank');out.setAttribute('rel','noopener noreferrer');}
            if(tag==='button')out.setAttribute('type','button');
            for(const child of Array.from(node.childNodes))out.append(copy(child,depth+1));
            return out;
        };
        const fragment=doc.createDocumentFragment();
        for(const node of Array.from(source.childNodes))fragment.append(copy(node,0));
        return fragment;
    }
    formHTML(prefix, data, batch = false) {
        const shared=prefix==='collab-entry';
        const fenton=Boolean(FentonUI?.isFentonProfile(data.growthProfile));
        const ig=data.growthProfile==='intergrowth',compact=WorkspaceApp.compactEntryForm(prefix);
        const contextField=key=>WorkspaceApp.showIntergrowthContextField(data,key);
        const inactive=WorkspaceApp.inactiveEntryFields(data);
        const scopeHidden=key=>inactive.has(key)&&WorkspaceApp.entryEmpty(data,key)?' hidden':'';
        const clinicalHelp=fenton?'fentonNoScreening':data.careProtocol==='niger2025'?'pcima2025Help':data.careProtocol==='niger2023'?'pcimaHelp':ig?'intergrowthNoScreening':'clinicalHelp';
        const clinicalBrief=ig||fenton?'uiClinicalPretermBrief':data.careProtocol==='niger2023'||data.careProtocol==='niger2025'?'uiClinicalPcimaBrief':'uiClinicalWhoBrief';
        const ageHelp=fenton?'fentonGaHelp':ig?'intergrowthAgeHelp':data.growthProfile==='us'?'usAgeHelp':'ageHint',positionHelp=ig?'intergrowthLengthRequired':'positionHint';
        const profileOptions=shared?WorkspaceApp.availableProfiles().map(id=>[id,WorkspaceApp.profileLabelKey(id)]):WorkspaceApp.profileChoices(data.growthProfile);
        const labelKey=key=>({...(ig?{gestationalAgeWeeks:'fentonShortWeeks',gestationalAgeDays:'fentonShortDays'}:{}),caseId:'caseShort',name:'nameShort',oedema:'oedemaShort',ageMode:'ageShort',...(compact?{ageMonths:'uiMonthsShort'}:{}),growthProfile:'growthProfileVisit',...(fenton?{gestationalAgeWeeks:'fentonWeeksLabel',gestationalAgeDays:'fentonDaysLabel',postmenstrualDays:data.growthProfile==='fenton-birthsize'?'fentonBirthAgeDays':'postmenstrualDays'}:{})}[key]||key);
        const label=(key,hint='')=>`<div class="field-label"><label for="${prefix}-${key}">${compact?this.compactFieldLabel(key,this.t(labelKey(key))):this.t(labelKey(key))}${['caseId','name'].includes(key)?` <small>(${this.t('optional')})</small>`:''}</label>${hint?this.infoButton(hint,key,`${prefix}-${key}-info`):''}</div>`;
        const field = (key, type = 'text', attrs = '', hint = '') => {
            if(type==='number'&&/inputmode="decimal"/.test(attrs))type='text';
            const input=`<input id="${prefix}-${key}" name="${key}" ${type==='date'?this.calendarInputAttrs(data[key]):`type="${type}" value="${this.esc(data[key])}" ${attrs}`}${compact&&['ageYears','ageMonths'].includes(key)?` placeholder="${this.esc(this.t(labelKey(key)))}"`:''}${hint?` aria-describedby="${prefix}-${key}-hint"`:''}>`;
            return `<div class="field" data-field="${key}"${scopeHidden(key)}>${label(key,hint)}${type==='date'?this.calendarControl(input,this.t(labelKey(key)),false,ClinicalEngine.today()):input}${hint?`<p id="${prefix}-${key}-hint" class="sr-only">${this.t(hint)}</p>`:''}</div>`;
        };
        const select = (key, options, hint = '') => `<div class="field" data-field="${key}"${scopeHidden(key)}>${label(key,hint)}<select id="${prefix}-${key}" name="${key}"${hint ? ` aria-describedby="${prefix}-${key}-hint"` : ''}>${options.map(([value,text,disabled]) => `<option value="${value}" ${data[key] === value || key==='careProtocol'&&value===''&&data[key]==='who2023' ? 'selected' : ''}${disabled?' disabled':''}>${this.t(text)}</option>`).join('')}</select>${hint ? `<p id="${prefix}-${key}-hint" class="sr-only">${this.t(hint)}</p>` : ''}</div>`;
        const measurement=(key,base,alternative,labelKey)=>{
            const unit=data[key+'Unit']||base;
            const input=`<input id="${prefix}-${key}" name="${key}" type="text" inputmode="decimal" autocomplete="off" value="${this.esc(data[key])}">`;
            const units=`<label class="sr-only" for="${prefix}-${key}Unit">${this.t(key+'Unit')}</label><select id="${prefix}-${key}Unit" name="${key}Unit" aria-label="${this.t(key+'Unit')}"${compact?` data-title-choice data-choice-prefix="${this.esc(this.t(labelKey))}"`:''}>${[base,alternative].map(u=>`<option value="${u}" ${unit===u?'selected':''}>${u}</option>`).join('')}</select>`;
            const info=key==='weight'?this.infoButton('weightHint',labelKey,`${prefix}-${key}-info`):'';
            return compact?`<div class="field title-measurement" data-field="${key}"><div class="field-label"><label class="sr-only" for="${prefix}-${key}">${this.t(labelKey)}</label>${units}${info}</div>${input}</div>`:`<div class="field" data-field="${key}"><div class="field-label"><label for="${prefix}-${key}">${this.t(labelKey)}</label>${info}</div><div class="measurement-entry">${input}${units}</div></div>`;
        };
        return `<form id="${prefix}-form" data-entry-profile="${this.esc(data.growthProfile)}" class="clinical-entry-form${compact?' individual-compact-form':''}" novalidate><div class="form-grid entry-core-grid${compact?' entry-flow-grid':''}${compact&&(ig||fenton)?' entry-flow-preterm':''}${compact&&fenton?' entry-flow-fenton':''}">${compact||shared?'':`<h3 class="entry-group-title">${this.t('uiIdentity')}</h3>`}${compact&&!ig&&!fenton?'<div class="entry-primary-row">':''}
            ${shared?'':field('caseId', 'text', 'maxlength="100" autocomplete="off"')+field('name', 'text', `maxlength="100" autocomplete="off" placeholder="${this.t('namePlaceholder')}"`)}
            ${fenton?this.fentonAgeEntryHTML(prefix,data,field,compact):`            ${compact?'':`<h3 class="entry-group-title">${this.t('uiAgeSex')}</h3>`}<div class="field${compact?' title-age':''}" data-field="ageMode">${compact?`<div class="field-label"><label class="sr-only" for="${prefix}-ageMode">${this.t('ageShort')}</label>`:label('ageMode',ageHelp)}<select id="${prefix}-ageMode" name="ageMode" aria-describedby="${prefix}-ageMode-hint"${compact?` data-title-choice data-choice-birth-label="${this.esc(this.t('birthDate'))}"`:''}>${(ig?['days','dates','pma']:['days','totalMonths','months','dates']).map(mode => `<option value="${mode}" ${data.ageMode === mode ? 'selected' : ''}>${this.t(mode)}</option>`).join('')}</select>${compact?this.infoButton(ageHelp,'ageMode',`${prefix}-ageMode-info`)+'</div>':''}<p id="${prefix}-ageMode-hint" class="sr-only">${this.t(ageHelp)}</p>${compact?'':'</div>'}
            <div class="age-fields" data-age="months" ${data.ageMode !== 'months' ? 'hidden' : ''}>${field('ageYears','number','min="0" max="19" step="1" inputmode="numeric"')}${field('ageMonths','number','min="0" max="11" step="1" inputmode="numeric"')}</div>
            <div class="age-fields" data-age="totalMonths" ${data.ageMode!=='totalMonths'?'hidden':''}>${field('ageTotalMonths','text','inputmode="decimal" autocomplete="off"')}</div>
            <div class="age-fields" data-age="dates" ${data.ageMode !== 'dates' ? 'hidden' : ''}>${field('birthDate','date',`max="${ClinicalEngine.today()}"`)}</div>
            <div class="age-fields" data-age="days" ${data.ageMode !== 'days' ? 'hidden' : ''}>${field('ageDays','number',`min="0" max="${ig?448:data.growthProfile==='us'?7304:6970}" step="1" inputmode="numeric"`)}</div>
            ${ig?`<div class="age-fields" data-age="pma" ${data.ageMode!=='pma'?'hidden':''}>${field('postmenstrualDays','number','min="189" max="448" step="1" inputmode="numeric"')}</div>${compact?'</div>':''}<div class="age-fields gestation-group" data-gestation ${data.ageMode==='pma'?'hidden':''}><div class="gestation-heading">${this.esc(this.t('gestationGroupTitle'))}<span>${this.esc(this.t('gestationGroupUnits'))}</span></div>${field('gestationalAgeWeeks','number','min="0" max="36" step="1" inputmode="numeric"')}${field('gestationalAgeDays','number','min="0" max="6" step="1" inputmode="numeric"')}</div>${compact?'':`</div><p class="hint">${this.t('intergrowthAgeHelp')}</p><div class="form-grid">`}`:compact?'</div>':''}
`}
            ${field('measurementDate','date',`max="${ClinicalEngine.today()}"`)}
            ${select('gender',[['','choose'],['M','male'],['F','female']])}${compact&&!ig&&!fenton?'</div><div class="entry-measure-row">':''}${compact?'':`<h3 class="entry-group-title">${this.t('uiAnthropometry')}</h3>`}${measurement('weight','g','kg','weightMeasure')}${measurement('height','cm','m','heightMeasure')}${ig||fenton?field('headCircumference','number','min="0" step="any" inputmode="decimal"'):''}
            ${ig||fenton?'':`${field('muac','number','min="50" max="400" step="0.1" inputmode="decimal"',data.careProtocol==='niger2025'?'pcima2025MuacHelp':data.careProtocol==='niger2023'?'pcimaMuacHelp':'muacHelp')}`}${fenton?'':select('oedema',[['','unknown'],['n','no'],['y','yes']])}${fenton?'':select('position',(ig?[['','choose'],['L','lying']]:[['','choose'],['L','lying'],['H','standing']]),positionHelp)}${compact&&!ig&&!fenton?'</div>':''}
            </div>${fenton?`<p class="notice warn fenton-online-notice" data-fenton-notice role="status"${typeof navigator!=='undefined'&&navigator.onLine===false?'':' hidden'}>${this.esc(this.t('fentonOfflineNotice'))}</p>`:''}<details class="reference-profile" open>${this.formSectionSummary(prefix,'settingsClinical','growthProfileVisitHelp')}<div class="form-grid">${select('growthProfile',profileOptions,fenton?'fentonOnlineNotice':'')}${fenton?(shared?'':this.fentonModeHTML(prefix,data.growthProfile)):(data.growthProfile==='who'||WorkspaceApp.careConflict(data.growthProfile,data.careProtocol)?select('careProtocol',WorkspaceApp.careChoices(data.growthProfile,data.careProtocol)):'<input type="hidden" name="careProtocol" value="">')}</div>${!fenton&&WorkspaceApp.careConflict(data.growthProfile,data.careProtocol)?`<p class="notice warn" role="status">${this.esc(this.t('pcimaProfileRequired'))}</p>`:''}${!fenton&&data.growthProfile!=='who'?`<p class="hint">${this.esc(this.t('careProfileLimited'))}</p>`:''}${fenton?`<p class="hint">${this.esc(this.t(data.growthProfile==='fenton-birthsize'?'fentonBirthDomain':'fentonGrowthDomain'))}</p>`:''}${compact?'':`<p class="hint">${this.t('growthProfileVisitHelp')}</p>`}</details>${fenton?'':`<details class="clinical-fields"${(WorkspaceApp.desktopSingleSections(prefix)||NutritionUI.inputFields.some(k=>!['careProtocol','muac'].includes(k)&&data[k]!==undefined&&data[k]!==''))?' open':''}>${compact?this.formSectionSummary(prefix,'clinicalSection',clinicalHelp,clinicalBrief):`<summary>${this.t('clinicalSection')}</summary><p class="hint">${this.t(clinicalHelp)}</p>`}<p class="hint">${this.esc(this.t(ig?'intergrowthContextOnly':'screeningAgeScope'))}</p><div class="form-grid">${ig?`${field('muac','number','min="50" max="400" step="0.1" inputmode="decimal"',data.careProtocol==='niger2025'?'pcima2025MuacHelp':data.careProtocol==='niger2023'?'pcimaMuacHelp':'muacHelp')}`:''}${contextField('oedemaGrade')?select('oedemaGrade',[['','unknown'],['1','grade1'],['2','grade2'],['3','grade3']]):''}${NutritionUI.dangerFields.map(key=>select(key,[['','unknown'],['n','no'],['y','yes']])).join('')}${contextField('acuteProblem')?select('acuteProblem',[['','unknown'],['n','no'],['y','yes']]):''}${contextField('appetite')?select('appetite',[['','unknown'],['good',data.careProtocol==='niger2025'?'pcima2025AppetitePassed':data.careProtocol==='niger2023'?'pcimaAppetitePassed':'appetiteGood'],['poor','appetitePoor']]):''}${contextField('furtherAssessment')?select('furtherAssessment',[['','unknown'],['n','assessmentNone'],['y','assessmentNeeded'],['cleared','assessmentCleared']]):''}${NutritionUI.observationsFor(data).map(key=>select(key,[['','unknown'],['n','no'],['y','yes']])).join('')}</div></details>${this.additionalFormHTML(prefix,data,ig,field)}`}<div id="${prefix}-error" class="notice error" role="alert" tabindex="-1" hidden></div></form>`;
    }
    viewNav(scope,items,active){
        return `<nav class="workspace-view-nav" aria-label="${this.esc(this.t(scope==='single'?'resultsTitle':scope==='history'?'history':'batch'))}">${items.map(([key,label,icon])=>`<button type="button" data-action="workspace-view" data-scope="${scope}" data-view="${key}" aria-controls="${scope==='batch'&&key==='entry'?'measure-card':scope+'-view-'+key}" aria-pressed="${key===active}">${this.icon(icon)}<span>${this.esc(this.t(label))}</span></button>`).join('')}</nav>`;
    }
    selectWorkspaceView(scope,view){
        const allowed=scope==='single'?['summary','charts','details']:scope==='batch'?['entry','results','quality','statistics']:scope==='history'?['backup','versions']:[];
        if(scope!==this.page||!allowed.includes(view))return;
        if(scope==='single')this.singleView=view;else if(scope==='history')this.historyPane=view;else {this.batchPane=view;const card=document.getElementById('batch-results-card');if(card)card.hidden=view==='entry';}
        for(const panel of document.querySelectorAll('[data-workspace-panel="'+scope+'"]'))panel.hidden=panel.dataset.view!==view;
        if(scope==='batch'&&view==='quality'&&typeof window!=='undefined'&&window.innerWidth<=680){const review=document.querySelector('#batch-view-quality .quality-review');if(review)review.open=true;}
        for(const button of document.querySelectorAll('[data-action="workspace-view"][data-scope="'+scope+'"]'))button.setAttribute('aria-pressed',String(button.dataset.view===view));
        const active=document.querySelector?.('#'+scope+'-view-'+view);
        const header=document.querySelector?.('.workspace-topbar'),nav=document.querySelector?.('.workspace-view-nav');
        if(active?.getBoundingClientRect&&header?.getBoundingClientRect&&nav?.getBoundingClientRect){
            const top=Math.max(header.getBoundingClientRect().bottom,nav.getBoundingClientRect().bottom);
            if(active.getBoundingClientRect().top<top-4){
                const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
                active.scrollIntoView?.({block:'start',behavior:reduced?'instant':'smooth'});
            }
        }
    }
    singleHTML() {
        const hasResult=!!this.state.single?.result, dashboard=hasResult&&!this.singleEditing;
        return `<div class="workspace-grid single-workspace clinical-workspace${dashboard?' results-view':' entry-view'}"><section class="card" id="measure-card"${dashboard?' hidden':''}><div class="card-top"><h2>${this.t('formTitle')}</h2><div class="toolbar compact-toolbar form-top-actions">${this.toolButton('calculate','run','',{primary:true,submit:true,attrs:'form="single-form"',showLabel:true,labelKey:'calculateShort'})}${this.toolButton('saveNow','save','save',{showLabel:true,labelKey:'saveShort'})}</div></div>${this.formHTML('single', this.state.draft)}</section>
            <section class="card${!hasResult?' entry-preview-card':''}" id="results-card"><div id="single-results">${this.resultsHTML(this.state.single, this.state.stale)}</div></section></div>`;
    }
    resultsHTML(entry, stale = false, preview = false) {
        if (!entry?.result) return `${this.resultHeadingHTML()}<div class="empty"><div class="empty-symbol" aria-hidden="true">${this.icon('chart')}</div><h3>${this.t('blank')}</h3><p>${this.t('resultsIntro')}</p></div>`;
        const { child, result } = entry;
        const status=`<div class="result-status"><strong>${this.esc(child.name || child.caseId || this.t('unknown'))}</strong><span class="badge">${this.esc(this.t(result.status))}</span></div>`;
        const notices=`${stale ? `<p class="notice warn" data-stale-notice role="status">${this.t('stale')}</p>` : ''}${result.imported ? `<p class="notice warn${preview?'':' import-print-notice'}">${this.t('importedResult')}</p>` : ''}`;
        const indicators=WorkspaceApp.resultIndicators(result).map(key => {
            const v = result[key], hasValue = v && typeof v.zscore === 'number' && Number.isFinite(v.zscore);
            const category = v?.classification;
            const severe = /Severe|severe|obesity|Obesity|bmiBelow3|bmiAbove3/.test(category || '');
            return `<div class="indicator ${severe ? 'severe' : result.referenceFamily!=='INTERGROWTH2015'&&!['withinReference','bmiWithin','cdcHealthyWeight','cdcBetween3And97'].includes(category) ? 'caution' : ''}"><div><div class="label">${this.t(key)}${key==='bmiForAge'?this.infoButton(result.referenceFamily==='CDC2000'?'cdcInterpretation':'bmiHelp','bmiForAge',preview?'preview-bmi-info':'result-bmi-info'):''}</div><div class="category">${this.esc(hasValue ? this.t(category||'intergrowthDescriptive') : this.t('notCalculated'))}</div></div><div class="indicator-values"><div class="score" aria-label="${this.esc(this.t('zscoreLabel')+' : '+(hasValue?this.number(v.zscore):this.t('notCalculated')))}" title="${this.esc(this.t('zscoreHelp'))}"><span class="score-prefix" aria-hidden="true">Z</span> ${hasValue ? this.number(v.zscore) : '—'}</div>${this.percentileHTML(v,result)}</div>${v?.flagged ? `<div class="flag">${this.t('flagged')}</div>` : ''}${v?.error ? `<div class="flag">${this.esc(this.t(v.error))}</div>` : ''}</div>`;
          }).join('');
        const warnings=`${(result.warnings || []).map(w => `<p class="notice warn">${this.esc(this.t(w))}</p>`).join('')}${['WHO2007','CDC2000'].includes(result.referenceFamily)?`<p class="hint">${this.t(result.referenceFamily==='CDC2000'?'cdcCoverage':'coverage2007')}</p>`:''}`;
        const measures=result.referenceFamily==='FENTON2025'?`<div class="meta result-measures">${this.profileDetailsHTML(child,result)}${['weight','height','headCircumference'].filter(k=>Number.isFinite(child[k])).map(k=>`<p>${this.t(k)} : ${this.number(child[k],k==='weight'?0:1)}</p>`).join('')}<p>${this.t('measurementDate')} : ${this.calendarDate(child.measurementDate)}</p></div>`:`<div class="meta result-measures"><p>${this.t('caseId')} : ${this.esc(child.caseId || this.t('unknown'))} · ${this.t('measurementDate')} : ${this.calendarDate(child.measurementDate)}</p><p>${this.t('ageDays')} : ${this.esc(child.ageDays ?? this.t('unknown'))} · ${this.t('weight')} : ${this.number(child.weight,0)} · ${this.t('height')} : ${this.number(child.height,1)}${result.schemaVersion===4&&Number.isFinite(result.bmi)?` · ${this.t('bmi')} : ${this.number(result.bmi,2)} kg/m²`:''}</p><p>${this.t('gender')} : ${this.t(child.gender === 'M' ? 'male' : child.gender === 'F' ? 'female' : 'unknown')} · ${this.t('position')} : ${this.t(child.position === 'L' ? 'lying' : child.position === 'H' ? 'standing' : 'unknown')} · ${this.t('oedema')} : ${this.t(child.oedema === 'y' ? 'yes' : child.oedema === 'n' ? 'no' : 'unknown')}</p>${result.correctedHeight ? `<p>${this.t('adjustedHeight')} : ${this.number(result.correctedHeight,1)} ${this.t('unitCm')}</p>` : ''}<p>${this.t('calculatedAt')} : ${this.date(result.calculatedAt)}</p><p>${this.t('referenceVersion')} : ${this.esc(result.referenceVersion || 'unknown')} · ${this.t('engineVersion')} : ${this.esc(result.engineVersion || this.t('unknown'))}</p>${this.profileDetailsHTML(child,result)}</div>`;
        if(preview)return `<div class="record-preview">${status}${notices}${this.nutritionHTML(child,result,true)}${warnings}<h3 class="growth-heading">${this.t(result.referenceFamily==='CDC2000'?'growthResultsCdc':'growthResults')}</h3><div class="indicator-grid">${indicators}</div>${this.additionalResultsHTML(result,true)}<details class="result-record" open><summary>${this.t('calculationDetails')}</summary>${measures}</details></div>`;
        const value=v=>this.esc(v??this.t('unknown'));
        const fentonResult=result.referenceFamily==='FENTON2025';
        const pairs=fentonResult?[['measurementDate',this.calendarDate(child.measurementDate)],[result.fentonMode==='birthsize'?'fentonBirthAgeDays':'postmenstrualDays',result.gaDays??child.postmenstrualDays],['gender',this.t(child.gender==='M'?'male':child.gender==='F'?'female':'unknown')],...['weight','height','headCircumference'].filter(k=>Number.isFinite(child[k])).map(k=>[k,this.number(child[k],k==='weight'?0:1)])]:[['measurementDate',this.calendarDate(child.measurementDate)],...(result.intergrowthContext?[['postmenstrualDays',result.intergrowthContext.age.postmenstrualDays]]:[['ageDays',child.ageDays]]),['gender',this.t(child.gender==='M'?'male':child.gender==='F'?'female':'unknown')],['weight',this.number(child.weight,0)],['height',this.number(child.height,1)],...(result.referenceFamily==='INTERGROWTH2015'&&result.nutrition?.muacMm==null?[]:[['muac',result.nutrition?.muacMm==null?this.t('unknown'):this.number(result.nutrition.muacMm,1)+' mm']]),...(Number.isFinite(result.bmi)?[['bmi',this.number(result.bmi,2)+' kg/m²']]:[]),['oedemaShort',this.t(child.oedema==='y'?'yes':child.oedema==='n'?'no':'unknown')],['position',this.t(child.position==='L'?'lying':child.position==='H'?'standing':'unknown')]];
        const detailMeasures=[['caseId',child.caseId||this.t('unknown')],...pairs,...(result.correctedHeight?[['adjustedHeight',this.number(result.correctedHeight,1)+' '+this.t('unitCm')]]:[])];
        const detailReferences=[['calculatedAt',this.date(result.calculatedAt)],['referenceVersion',result.referenceVersion],...(result.additionalGrowth&&result.referenceFamily!=='INTERGROWTH2015'?[['additionalReferenceVersion',result.additionalGrowth.referenceVersion]]:[]),['engineVersion',result.engineVersion]];
        const detailRow=(items,kind)=>`<dl class="measurement-snapshot detail-snapshot detail-${kind}">${items.map(([key,v])=>`<div><dt>${this.t(key)}</dt><dd><bdi>${value(v)}</bdi></dd></div>`).join('')}</dl>`;
        const detailGrid=detailRow(detailMeasures,'measures')+detailRow(detailReferences,'references');
        const active=['summary','charts','details'].includes(this.singleView)?this.singleView:'summary';
        const panel=(key,content)=>`<section id="single-view-${key}" class="result-view-panel" data-workspace-panel="single" data-view="${key}"${active===key?'':' hidden'}>${content}</section>`;
        const summary=result.referenceFamily==='FENTON2025'&&FentonUI
            ?`${this.nutritionHTML(child,result,true)}${warnings}${FentonUI.renderSummaryHTML(result,k=>this.t(k),v=>this.esc(v))}${result.status!=='complete'?`<div class="toolbar"><button type="button" class="btn primary" data-action="fenton-retry">${this.esc(this.t('fentonRetry'))}</button></div>`:''}`
            :`${this.nutritionHTML(child,result,true)}${warnings}<section class="result-clinical" aria-label="${this.esc(this.t('growthResults'))}"><h3 class="growth-heading">${this.t(result.referenceFamily==='CDC2000'?'growthResultsCdc':'growthResults')}</h3><div class="indicator-grid">${indicators}</div>${this.additionalResultsHTML(result,true,false)}</section>`;
        const history=`<section class="result-record"><div class="record-heading"><h3>${this.t('followup')}</h3>${child.caseId?`<button class="btn" data-action="view-case" data-case-id="${value(child.caseId)}" title="${this.esc(this.t('viewCaseVersions'))}">${this.icon('history')}<span>${this.t('viewVersionsShort')}</span></button>`:''}</div><p class="hint">${this.t('followupHelp')}</p><div data-single-history></div></section>`;
        return `<div class="dashboard-toolbar">${this.resultHeadingHTML(entry)}${this.resultActionsHTML(child)}</div>${this.viewNav('single',[['summary','uiSummary','single'],['charts','chartsDashboard','chart'],['details','calculationDetails','info']],active)}${notices}<div data-single-visits>${child.caseId?'':`<p class="hint">${this.t('caseWithoutId')}</p>`}</div>${panel('summary',summary)}${panel('charts',`<section class="dashboard-charts" aria-label="${this.esc(this.t('chartsDashboard'))}"><div data-single-charts></div></section>`)}${panel('details',`<section class="result-record compact-record detail-record"><h3>${this.t('calculationDetails')}</h3>${detailGrid}${this.profileDetailsHTML(child,result)}</section>${history}`)}`;
    }
    additionalResultsHTML(result,expanded=false,showReference=true) {
        const extra=result?.additionalGrowth;if(!extra)return '';
        const e=v=>this.esc(v),t=k=>e(this.t(k));
        const titleKey=result.referenceFamily==='CDC2000'?'additionalResultsWho':'additionalResults',helpKey=result.referenceFamily==='INTERGROWTH2015'?'intergrowthDescriptive':'additionalResultHelp';
        return `<details class="additional-results"${expanded?' open':''}><summary>${t(titleKey)}</summary>${showReference?'':`<span class="disclosure-help">${this.infoButton(helpKey,titleKey,'summary-additional-info')}</span>`}<p class="hint${showReference?'':' summary-print-help'}">${t(helpKey)}</p><dl class="measurement-snapshot">${Object.entries(extra.indicators).map(([key,v])=>`<div><dt>${t(key)}</dt><dd>${e(this.number(v.measure,1))} ${e(v.unit)} · ${Number.isFinite(v.zscore)?'Z '+e(this.number(v.zscore)):'—'}${this.percentileHTML(v,result)}</dd><p>${t(v.error||v.classification||'intergrowthDescriptive')}${v.flagged?' · '+t('flagged'):''}</p></div>`).join('')}</dl>${showReference?`<p class="meta">${t('referenceVersion')} : ${e(extra.referenceVersion)}</p>`:''} </details>`;
    }
    nutritionHTML(child,result,compact=false) {
        if(result?.referenceFamily==='FENTON2025')return `<section class="nutrition-result" data-reference="FENTON2025"><h3>${this.t(result.fentonMode==='birthsize'?'profileFentonBirthsize':'profileFentonGrowth')}</h3><p>${this.t('fentonNoScreening')}</p></section>`;
        if(result?.referenceFamily==='INTERGROWTH2015')return `<section class="nutrition-result"><h3>${this.t('profileINTERGROWTH')}</h3><p>${this.t('intergrowthNoScreening')}</p>${result.nutrition?.reasons.includes('dangerPresent')?`<p class="notice warn">${this.t('orientationUrgent')}</p>`:''}</section>`;
        const n=result?.nutrition;if(!n)return '';const label=key=>this.esc(this.t(key));
        const national=NutritionUI.isNational(n),help=national?NutritionUI.helpKey(n):'clinicalHelp';
        const titleKey=NutritionUI.is2025(n)?'screeningTitlePcima2025':national?'screeningTitlePcima':result.referenceFamily==='CDC2000'?'screeningTitleWho':'screeningTitle';
        // A threshold is not the measured MUAC. Display both together only when the stored criterion matches the stored classification.
        const pbCriterion=({muacSevere:'criterionMuacSevere',muacModerate:'criterionMuacModerate',pcimaInfantMuacLow:'pcimaInfantMuacCriterion'})[n.muac];
        const mergePb=compact&&Number.isFinite(n.muacMm)&&!!pbCriterion&&n.criteria?.includes(pbCriterion);
        const criteria=(n.criteria||[]).map(key=>label(key)+(mergePb&&key===pbCriterion?' ('+this.esc(this.number(n.muacMm,1))+' mm)':'')).join(' · ');
        const pbDetails=mergePb?'':`<p>${label('muac')} : ${n.muacMm===null?this.t('unknown'):this.number(n.muacMm,1)+' mm'} · ${label(n.muac)}</p>`;
        const sources=national?`<a href="${NutritionUI.sourceFor(n)}" target="_blank" rel="noopener noreferrer">PCIMA Niger · ${NutritionUI.is2025(n)?'2025':'2023'}</a>`:`<a href="https://www.who.int/publications/i/item/9789240082830" target="_blank" rel="noopener noreferrer">OMS 2023</a> · <a href="https://www.who.int/publications/i/item/9789240122840" target="_blank" rel="noopener noreferrer">OMS / UNICEF 2026</a>`;
        const observations=national?`<dl class="clinical-observation-grid">${NutritionUI.inputFields.filter(k=>!['muac','careProtocol'].includes(k)&&child[k]).map(k=>`<div><dt>${label(k)}</dt><dd>${label(NutritionUI.observationLabel(k,child[k],NutritionUI.is2025(n)?'2025':true))}</dd></div>`).join('')}</dl>`:'';
        return `<section class="nutrition-result ${n.category==='nutritionSevere'||['orientationUrgent','orientationInpatient'].includes(n.orientation)?'clinical-urgent':''}" aria-label="${label('clinicalSection')}"><h3>${label(titleKey)}${compact?this.infoButton(help,titleKey,'summary-screening-info'):''}</h3><strong>${label(n.category)}</strong>${criteria?`<p>${criteria}</p>`:''}<p><b>${label('orientationTitle')}</b> — ${label(n.orientation)}</p>${n.reasons.length?`<p>${n.reasons.map(k=>label(k)).join(' · ')}</p>`:''}<details class="screening-details"><summary title="${label('assessmentDetails')}">${label('detailsShort')}</summary>${pbDetails}<p class="clinical-method-note${compact?' summary-print-help':''}">${label(help)}</p>${n.missing.length?`<div class="clinical-missing"><strong>${label('assessmentMissing')}</strong><ul>${n.missing.map(k=>`<li>${label(k)}</li>`).join('')}</ul></div>`:''}<p>${label('clinicalReference')} : ${this.esc(n.reference)} · v${n.version}</p>${observations}${sources}</details></section>`;
    }
    lotModels(){
        if(!this.engine?.older)return [LotAnalysis.build(this.state.batch,this.engine?.data.referenceVersion)];
        const families=[['WHO2006',this.engine.data.referenceVersion],['WHO2007',this.engine.older.data.referenceVersion],...(this.engine.cdc?[['CDC2000',this.engine.cdc.data.referenceVersion]]:[]),['INTERGROWTH2015','INTERGROWTH2015-postnatal-gigs-fb58fe6596d4']];
        const groups=new Map(families.map(([key])=>[key,[]]));
        for(const entry of this.state.batch){if(entry.result?.referenceFamily==='FENTON2025'||FentonUI?.isFentonProfile(entry.child?.growthProfile))continue;groups.get(entry.result?.referenceFamily||ProfileUI.family(entry.child))?.push(entry);}
        return families.flatMap(([key,reference])=>{const entries=groups.get(key);return entries.length?[LotAnalysis.build(entries,reference,{family:key,additionalReference:this.engine.additional?.data.referenceVersion})]:[];});
    }
    lotSummaryHTML(options={}){return this.lotModels().map(model=>LotAnalysis.html(model,this,options)).join('');}
    batchDisplayView(){
        const query=this.historySearchKey(this.batchSearch||''),filter=this.batchFilter||'all',size=8,batch=this.state.batch;
        const signalled=filter==='quality'?new Set(this.qualityReport().rows.filter(r=>r.codes.length).map(r=>r.index-1)):null;
        // The unfiltered table only needs its visible page. For filters, retain indices
        // instead of allocating a wrapper for every clinical entry; reject categories first.
        const matching=filter==='all'&&!query?null:[];
        if(matching)for(let index=0;index<batch.length;index++){
            const {child,result}=batch[index];
            if(!(filter==='all'||(filter==='quality'?signalled.has(index):filter==='pending'?!result:filter==='fentonSummary'?result?.referenceFamily==='FENTON2025':filter==='unclassified'?!!result&&!result.nutrition?.category&&result.referenceFamily!=='FENTON2025':result?.nutrition?.category===filter)))continue;
            if(query&&!this.historySearchKey([child.name,child.caseId,child.measurementDate].filter(Boolean).join(' ')).includes(query))continue;
            matching.push(index);
        }
        const total=matching?matching.length:batch.length,pages=Math.max(1,Math.ceil(total/size)),current=Math.min(pages-1,Math.max(0,this.batchPage||0)),start=current*size;
        const indices=matching?matching.slice(start,start+size):Array.from({length:Math.max(0,Math.min(total,Math.trunc(start+size))-Math.trunc(start))},(_,i)=>Math.trunc(start)+i);
        return {total,pages,current,start,from:total?start+1:0,to:Math.min(total,start+size),entries:indices.map(index=>batch[index]),indices};
    }
    batchUnit(key,child){
        const chosen=child&&this.batchUnitsByVisit?.get(child.visitId||child.id)?.[key];
        return key==='weight'?((chosen||this.batchWeightUnit)==='kg'?'kg':'g'):((chosen||this.batchHeightUnit)==='m'?'m':'cm');
    }
    static batchDisplayMeasure(value,key,unit){
        if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))return null;
        return ClinicalEngine.shiftDecimal(Number(value),key==='weight'&&unit==='kg'?-3:key==='height'&&unit==='m'?-2:0);
    }
    batchUnitPicker(key,scope='table'){
        const label=this.t(key==='weight'?'pdfWeightShort':'pdfHeightShort'),unit=this.batchUnit(key);
        return '<label class="batch-unit-picker">'+this.esc(label)+' <select id="batch-unit-'+scope+'-'+key+'" data-batch-unit="'+key+'" aria-label="'+this.esc(label+' · '+this.t('batchDisplayUnit'))+'">'+(key==='weight'?['g','kg']:['cm','m']).map(u=>'<option value="'+u+'"'+(u===unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label>';
    }
    static inlineBatchFields=['weight','height','muac','headCircumference','tricepsSkinfold','subscapularSkinfold','name','caseId','birthDate','measurementDate','gender','position','oedema','ageDays','ageTotalMonths','ageYears','ageMonths','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays'];
    static sameBatchField(key,original,edited){
        if(String(original??'')===String(edited??''))return true;
        if(!['weight','height','muac',...SupplementaryUI.fields,'ageTotalMonths'].includes(key))return false;
        try{return ClinicalEngine.decimal(original)===ClinicalEngine.decimal(edited);}
        catch(_){return false;}
    }
    static inlineCorrectedBatch(workspace,index,key,value,unit,engine){
        const entry=workspace?.batch?.[index];
        if(!Number.isInteger(index)||index<0||!entry||!this.inlineBatchFields.includes(key))throw Error('batchCorrectionChanged');
        const patch={[key]:value};
        if(['weight','height'].includes(key)){
            if(!(key==='weight'?['g','kg']:['cm','m']).includes(unit))throw Error('measureUnitInvalid');
            patch[key+'Unit']=unit;
        }else if(['muac',...SupplementaryUI.fields,'ageTotalMonths'].includes(key)&&value!=='')patch[key]=ClinicalEngine.decimal(value,key==='ageTotalMonths'?'ageInvalid':'additionalMeasureInvalid');
        if(entry.result)return this.correctedBatch(workspace,index,patch,engine);
        const raw={...entry.child,...patch};delete raw.id;
        const child=engine.constructor.normalize(raw);HistoryManager.checkChild(child);
        const next=HistoryManager.clone(workspace);next.batch[index]={child,result:null};return next;
    }
    batchEditable(child,index,key,label,display,unit=''){
        const ctx=this.batchInlineEdit,active=!!ctx&&ctx.workspace===this.state&&ctx.index===index&&ctx.entry===this.state?.batch?.[index]&&ctx.key===key,id='batch-inline-'+index+'-'+key,name=this.esc(label);
        if(!active)return '<button type="button" class="batch-inline-value" id="'+id+'" data-action="batch-inline-open" data-index="'+index+'" data-field="'+key+'" title="'+this.esc(this.t('batchInlineEdit')+' · '+label)+'" aria-label="'+this.esc(this.t('batchInlineEdit')+' · '+label+' : '+display)+'"><bdi dir="auto">'+this.esc(display)+'</bdi></button>';
        const choices={gender:[['M','male'],['F','female']],position:[['','unknown'],['L','lying'],['H','standing']],oedema:[['','unknown'],['n','no'],['y','yes']]},disabled=ctx.busy?' disabled':'';
        const control=choices[key]?'<select id="'+id+'" data-inline-input aria-label="'+name+'"'+disabled+'>'+choices[key].map(([v,k])=>'<option value="'+v+'"'+(ctx.value===v?' selected':'')+'>'+this.esc(this.t(k))+'</option>').join('')+'</select>':'<input id="'+id+'" data-inline-input aria-label="'+name+'" '+(['birthDate','measurementDate'].includes(key)?this.calendarInputAttrs(ctx.value):'type="text"'+(!['name','caseId'].includes(key)?' inputmode="decimal"':'')+' value="'+this.esc(ctx.value)+'"')+disabled+'>';
        const editor=['birthDate','measurementDate'].includes(key)?this.calendarControl(control,label,ctx.busy,ClinicalEngine.today()):control;
        return '<span class="batch-inline-editor">'+editor+(ctx.unit?'<small>'+ctx.unit+'</small>':'')+'<span class="batch-inline-actions"><button type="button" class="btn primary" data-action="batch-inline-save"'+disabled+' title="'+this.esc(this.t(ctx.entry.result?'batchCorrectionApply':'batchInlineSave'))+'" aria-label="'+this.esc(this.t(ctx.entry.result?'batchCorrectionApply':'batchInlineSave'))+'">'+this.icon('check')+'</button><button type="button" class="btn" data-action="batch-inline-cancel"'+disabled+' title="'+this.esc(this.t('cancel'))+'" aria-label="'+this.esc(this.t('cancel'))+'">'+this.icon('close')+'</button></span>'+(ctx.error?'<span class="batch-inline-error" role="alert">'+this.esc(this.t(ctx.error))+'</span>':'')+'</span>';
    }
    batchMeasureHTML(child,index,key){
        const unit=this.batchUnit(key,child),value=WorkspaceApp.batchDisplayMeasure(child[key],key,unit);
        const display=value===null?'—':value.toLocaleString(this.prefs.language,{minimumFractionDigits:unit==='cm'?1:0,maximumFractionDigits:6});
        return this.batchEditable(child,index,key,this.t(key==='weight'?'pdfWeightShort':'pdfHeightShort')+' ('+unit+')',display,unit);
    }
    openBatchInline(index,key){
        if(this.batchComputing||this.csvBusy||this.csvReading||this.batchCorrection?.busy||this.batchInlineEdit?.busy)return;
        if(this.batchInlineEdit&&this.batchInlineEdit.workspace===this.state&&this.batchInlineEdit.entry===this.state.batch[this.batchInlineEdit.index]){this.toast('batchInlineFinish',true);return;}
        const entry=this.state.batch[index];if(!Number.isInteger(index)||index<0||!entry||!WorkspaceApp.inlineBatchFields.includes(key))return;
        const unit=['weight','height'].includes(key)?this.batchUnit(key,entry.child):'',raw=unit?WorkspaceApp.batchDisplayMeasure(entry.child[key],key,unit):key==='ageTotalMonths'?entry.child.ageTotalMonths??entry.child.totalAgeMonths:entry.child[key];
        this.batchInlineEdit={workspace:this.state,index,entry,key,unit,value:String(raw??''),initial:String(raw??''),busy:false};
        this.refreshBatchBrowser();const field=document.getElementById('batch-inline-'+index+'-'+key);field?.focus();field?.select?.();
    }
    cancelBatchInline(){
        const ctx=this.batchInlineEdit;if(!ctx||ctx.busy)return;this.batchInlineEdit=null;this.refreshBatchBrowser();document.getElementById('batch-inline-'+ctx.index+'-'+ctx.key)?.focus();
    }
    async saveBatchInline(){
        const ctx=this.batchInlineEdit;if(!ctx||ctx.busy)return;
        const current=()=>this.batchInlineEdit===ctx&&this.state===ctx.workspace&&this.state.batch[ctx.index]===ctx.entry&&this.page==='batch';
        if(!current()){this.batchInlineEdit=null;this.toast('batchCorrectionChanged',true);return;}
        if(WorkspaceApp.sameBatchField(ctx.key,ctx.initial,ctx.value)){this.cancelBatchInline();return;}
        ctx.busy=true;ctx.error='';this.refreshBatchBrowser();
        try{
            const next=WorkspaceApp.inlineCorrectedBatch(ctx.workspace,ctx.index,ctx.key,ctx.value,ctx.unit,this.engine);
            await this.saveImmediate('beforeBatchCorrection',true);if(!current())throw Error('batchCorrectionChanged');
            await this.history.save(next,'correctedBatch',true);if(!current())throw Error('batchCorrectionChanged');
            this.batchInlineEdit=null;this.state=next;this.saveState='saved';this.checkpoint(false);this.render('batch-inline-'+ctx.index+'-'+ctx.key);this.toast(ctx.entry.result?'batchCorrectionSaved':'batchInlineSaved');
        }catch(error){if(current()){ctx.error=error.message;ctx.busy=false;this.refreshBatchBrowser();document.getElementById('batch-inline-'+ctx.index+'-'+ctx.key)?.focus();}else{this.batchInlineEdit=null;this.toast(error.message,true);}}
        finally{ctx.busy=false;}
    }
    batchRecordsHTML(entries,indices){
        const t=k=>this.esc(this.t(k)),num=(v,d=0)=>this.number(v,d),known=v=>v!==null&&v!==undefined&&v!=='';
        const short={weightForAge:'shortWFA',heightForAge:'shortHFA',weightForHeight:'shortWFH',bmiForAge:'shortBFA'};
        const field=(label,body)=>'<div class="batch-record-field"><span class="batch-record-label">'+this.esc(label)+'</span><div class="batch-record-value">'+body+'</div></div>';
        const splitLabel=(key)=>this.prefs.language==='fr'?({oedemaShort:'Œdèmes bilatéraux\nau godet',headCircumference:'Périmètre\ncrânien (cm)'}[key]||this.t(key)):this.t(key);
        return '<div class="batch-record-list" role="list">'+entries.map(({child,result},i)=>{
            const index=indices[i],edit=(key,display,label=key)=>this.batchEditable(child,index,key,this.t(label),String(display??'—')),date=v=>known(v)?this.calendarDate(v):'—',f=(key,value)=>field(splitLabel(key),value);
            const fenton=FentonUI?.isFentonProfile(child.growthProfile),inactive=WorkspaceApp.inactiveEntryFields(child);
            const age=child.ageMode==='dates'?f('birthDate',edit('birthDate',date(child.birthDate)))+f('ageDays',this.esc(num(child.ageDays))):child.ageMode==='pma'?f(child.growthProfile==='fenton-birthsize'?'fentonBirthAgeDays':'postmenstrualDays',edit('postmenstrualDays',num(child.postmenstrualDays))):child.ageMode==='months'?f('ageYears',edit('ageYears',num(child.ageYears)))+f('ageMonths',edit('ageMonths',num(child.ageMonths))):child.ageMode==='totalMonths'?f('ageTotalMonths',edit('ageTotalMonths',num(child.ageTotalMonths??child.totalAgeMonths,2))):f('ageDays',edit('ageDays',num(child.ageDays)));
            const birth=child.ageMode==='dates'||fenton||!known(child.birthDate)?'':f('birthDate',this.esc(date(child.birthDate)));
            const gest=child.growthProfile==='intergrowth'&&child.ageMode!=='pma'?f('gestationalAgeWeeks',edit('gestationalAgeWeeks',num(child.gestationalAgeWeeks)))+f('gestationalAgeDays',edit('gestationalAgeDays',num(child.gestationalAgeDays))):'';
            const extras=SupplementaryUI.fields.filter(k=>known(child[k])&&(!fenton||k==='headCircumference')&&!inactive.has(k)).map(k=>f(k,edit(k,num(child[k],1)))).join('');
            const scores=fenton||result?.referenceFamily==='FENTON2025'?['weightForAge','heightForAge','headCircumferenceForAge'].filter(k=>Number.isFinite(child[{weightForAge:'weight',heightForAge:'height',headCircumferenceForAge:'headCircumference'}[k]])):result?WorkspaceApp.resultIndicators(result):child.growthProfile==='intergrowth'?['weightForAge','heightForAge']:ClinicalEngine.indicators;
            const score=(key,v,additional=false)=>{
                if(result?.referenceFamily==='FENTON2025'){
                    const zDisplay=v?.zText??v?.marker??'—';
                    const pDisplay=v?.percentileText?`<span class="centile"><bdi dir="ltr">P ${this.esc(v.percentileText)}</bdi></span>`:'';
                    const dz=v?.deltaZ?` · ΔZ ${this.esc(v.deltaZ)}`:'';
                    return '<div class="batch-record-field batch-record-score"><span class="batch-record-label" title="'+t(key)+'">'+t(short[key]||key)+'</span><div class="batch-record-score-content"><div class="batch-record-score-value"><strong><bdi dir="ltr">'+this.esc(zDisplay)+'</bdi></strong>'+pDisplay+'</div><small>'+t(v?.zText?'fentonDescriptive':(v?.error||'notCalculated'))+dz+'</small></div></div>';
                }
                const valid=Number.isFinite(v?.zscore),category=v?.classification;
                return '<div class="batch-record-field batch-record-score'+(v?.flagged?' score-flagged':'')+'"><span class="batch-record-label" title="'+t(key)+'">'+t(short[key]||key)+'</span><div class="batch-record-score-content"><div class="batch-record-score-value"><strong><bdi dir="ltr">'+(valid?this.esc(num(v.zscore,2)):'—')+'</bdi></strong>'+(additional?'':this.percentileHTML(v,result))+'</div>'+(result?'<small>'+t(valid?category||'intergrowthDescriptive':(v?.error==='oedemaWarning'?'pdfOedemaSuspended':v?.error)||(v?.notApplicable?'pdfScreeningNA':'measureMissing'))+'</small>':'<span class="sr-only">'+t('notCalculated')+'</span>')+(v?.flagged?'<small class="flag">'+t('flagged')+'</small>':'')+(valid&&v?.error?'<small class="flag">'+t(v.error)+'</small>':'')+'</div></div>';
            };
            const n=result?.nutrition,urgent=n&&(n.category==='nutritionSevere'||['orientationUrgent','orientationInpatient'].includes(n.orientation));
            const screening=n?'<div class="batch-record-screening'+(urgent?' clinical-urgent':'')+'"><strong>'+t(n.category+'Short')+'</strong><span>'+t(n.orientation+'Short')+'</span>'+((n.criteria||[]).length?'<small>'+n.criteria.map(t).join(' · ')+'</small>':'')+'</div>':'<div class="batch-record-screening"><strong>'+t(result?(['INTERGROWTH2015','FENTON2025'].includes(result.referenceFamily)?'pdfScreeningNA':'unknown'):'notCalculated')+'</strong></div>';
            const extraScores=Object.entries(result?.additionalGrowth?.indicators||{}).map(([key,v])=>score(key,v,true)).join('');
            const notes=[...(result?.status==='incomplete'?['calculationPartial']:[]),...(result?.imported?['importedResult']:[]),...(result?.warnings||[])];
            if(result&&[...scores.map(k=>result[k]),...Object.values(result.additionalGrowth?.indicators||{})].some(v=>!Number.isFinite(v?.zscore)&&v?.error==='oedemaWarning'))notes.push('oedemaWarning');
            const noteHTML=notes.length?'<div class="batch-record-notes">'+[...new Set(notes)].map(k=>'<p>'+t(k)+'</p>').join('')+'</div>':'';

            const heightLabel=this.prefs.language==='fr'?'Longueur /\ntaille ('+this.batchUnit('height',child)+')':this.t('pdfHeightShort')+' ('+this.batchUnit('height',child)+')';
            return '<article class="batch-record" role="listitem"><div class="batch-record-delete">'+this.toolButton('batchDeleteRow','trash','batch-delete-row',{attrs:'data-index="'+index+'" id="batch-delete-'+index+'"'})+'</div><div class="batch-record-identity"><div class="batch-record-select"><input type="checkbox" data-batch-select="'+index+'" aria-label="'+t('batchSelectRow')+' '+this.esc(num(index+1))+'"'+(this.batchSelectionSet().has(index)?' checked':'')+'><span class="batch-record-index">'+this.esc(num(index+1))+'</span></div><div class="batch-record-person">'+edit('name',child.name||this.t('unknown'))+'<div class="batch-record-id-date">'+edit('caseId',child.caseId||this.t('unknown'))+'<span aria-hidden="true">·</span>'+edit('measurementDate',date(child.measurementDate))+'</div></div><div class="batch-record-tools"><button type="button" class="btn row-correction" id="batch-correct-'+index+'" data-action="batch-correct" data-index="'+index+'" title="'+t('batchOtherFields')+'" aria-label="'+t('batchOtherFields')+'">'+t('batchOtherFields')+'</button>'+(result?'<button type="button" class="btn" data-action="batch-chart" data-index="'+index+'">'+t('viewBatchChart')+'</button>':'')+'</div>'+noteHTML+'</div><div class="batch-record-body"><div class="batch-record-measures">'+age+birth+gest+f('gender',edit('gender',this.t(child.gender==='M'?'male':child.gender==='F'?'female':'unknown')))+field(this.t('pdfWeightShort')+' ('+this.batchUnit('weight',child)+')',this.batchMeasureHTML(child,index,'weight'))+field(heightLabel,this.batchMeasureHTML(child,index,'height'))+(!fenton&&!inactive.has('muac')&&(child.growthProfile!=='intergrowth'||known(child.muac))?f('muac',edit('muac',num(child.muac,1))):'')+(!fenton?f('position',edit('position',this.t(child.position==='L'?'lying':child.position==='H'?'standing':'unknown')))+f('oedemaShort',edit('oedema',this.t(child.oedema==='y'?'yes':child.oedema==='n'?'no':'unknown'))):'')+(Number.isFinite(result?.bmi)?f('bmi',this.esc(num(result.bmi,2))+' kg/m²'):'')+extras+scores.map(k=>score(k,result?.[k])).join('')+extraScores+(result&&!fenton?field(this.t('uiScreening'),screening):'')+'</div></div></article>';
        }).join('')+'</div>';
    }
    batchBrowserHTML(){
        const view=this.batchDisplayView();
        return view.total?this.batchRecordsHTML(view.entries,view.indices)+this.batchPagination(view):'<div class="empty">'+this.t(this.state.batch.length?'uiNoMatch':'emptyBatch')+'</div>';
    }
    refreshBatchBrowser(){const target=document.getElementById('batch-browser-live');if(target)target.innerHTML=this.batchBrowserHTML();this.syncBatchKpis();this.syncBatchSelection();}
    batchSelectionSet(){
        const batch=this.state.batch;
        if(this.batchSelectionSource!==batch){this.batchSelectionSource=batch;this.batchSelected=new Set();}
        return this.batchSelected;
    }
    batchSelectionHTML(){
        const selected=this.batchSelectionSet(),total=this.state.batch.length,all=total>0&&selected.size===total;
        const label=this.esc(this.t('batchSelectAll'));
        return '<div class="batch-selection-bar" role="group" aria-label="'+label+'"><label class="batch-select-all" title="'+label+'"><input type="checkbox" id="batch-select-all" aria-label="'+label+'"'+(all?' checked':'')+(!total?' disabled':'')+'></label><span id="batch-selected-count" aria-live="polite" aria-label="'+this.esc(this.t('batchSelectedCount').replace('{count}',this.number(selected.size,0)))+'">'+this.esc(this.number(selected.size,0))+'</span>'+this.toolButton('batchDeleteSelected','trash','batch-delete-selected',{disabled:!selected.size})+'</div>';
    }
    syncBatchSelection(){
        const selected=this.batchSelectionSet(),total=this.state.batch.length,page=document.getElementById('batch-select-all'),count=document.getElementById('batch-selected-count'),remove=document.querySelector?.('[data-action="batch-delete-selected"]');
        if(page){page.checked=total>0&&selected.size===total;page.indeterminate=selected.size>0&&!page.checked;page.disabled=!total||!!this.batchDeleting;}
        if(count){count.textContent=this.number(selected.size,0);count.setAttribute('aria-label',this.t('batchSelectedCount').replace('{count}',this.number(selected.size,0)));}
        if(remove)remove.disabled=!selected.size||!!this.batchDeleting;
        for(const input of document.querySelectorAll?.('[data-batch-select]')||[]) {input.checked=selected.has(Number(input.dataset.batchSelect));input.disabled=!!this.batchDeleting;}
    }
    toggleBatchSelection(input){
        if(this.batchDeleting||this.batchComputing||this.batchInlineEdit){this.syncBatchSelection();return;}
        const selected=this.batchSelectionSet(),indices=input.id==='batch-select-all'?Array.from({length:this.state.batch.length},(_,i)=>i):[Number(input.dataset.batchSelect)];
        for(const i of indices)if(Number.isInteger(i)&&i>=0&&i<this.state.batch.length){if(input.checked)selected.add(i);else selected.delete(i);}
        this.syncBatchSelection();
    }
    static batchWithoutRows(workspace,indices){
        const selected=new Set(indices);
        if(!selected.size||[...selected].some(i=>!Number.isInteger(i)||i<0||i>=workspace.batch.length))throw Error('batchCorrectionChanged');
        const next=HistoryManager.clone(workspace);next.batch=next.batch.filter((_,i)=>!selected.has(i));HistoryManager.checkWorkspace(next);return next;
    }
    async confirmAction(message,options={}){return globalThis.ZScoreConfirm?await globalThis.ZScoreConfirm.ask({language:this.prefs.language,message,...options})===true:false;}
    async deleteBatchRows(indices){
        if(this.batchDeleting||this.batchComputing||this.csvBusy||this.csvReading||this.batchCorrection?.busy||this.batchInlineEdit)return;
        const source=this.state,batch=source.batch,selected=[...new Set(indices)].sort((a,b)=>a-b);
        if(!selected.length||selected.some(i=>!Number.isInteger(i)||i<0||i>=batch.length))return;
        if(!await this.confirmAction(this.t('batchDeleteConfirm').replace('{count}',this.number(selected.length,0)),{severity:'danger',keyword:'delete',countdown:3,isCurrent:()=>this.state===source&&source.batch===batch&&this.page==='batch'&&!this.batchDeleting&&!this.batchComputing&&!this.csvBusy&&!this.csvReading&&!this.batchCorrection?.busy&&!this.batchInlineEdit}))return;
        if(this.state!==source||source.batch!==batch||this.page!=='batch'||this.batchDeleting||this.batchComputing||this.csvBusy||this.csvReading||this.batchCorrection?.busy||this.batchInlineEdit)return;
        this.batchDeleting=true;this.syncBatchSelection();
        try{
            const next=WorkspaceApp.batchWithoutRows(source,selected);
            await this.saveImmediate('beforeBatchDelete',true);
            if(this.state!==source||source.batch!==batch||this.page!=='batch')throw Error('batchCorrectionChanged');
            await this.history.save(next,'batchDeleted',true);
            if(this.state!==source||source.batch!==batch||this.page!=='batch')throw Error('batchCorrectionChanged');
            this.state=next;this.batchSelectionSource=null;this.batchSelected=new Set();this.batchPane='results';this.batchPage=Math.min(this.batchPage||0,this.batchDisplayView().pages-1);this.saveState=HistoryManager.hasWork(next)?'saved':'ready';this.checkpoint(false);
            this.batchDeleting=false;this.render('batch-results-title');this.toast('batchDeleteDone');
        }finally{this.batchDeleting=false;this.syncBatchSelection();}
    }
    batchKpiOptions(){
        const entries=this.state.batch,keys=['pending','nutritionModerateCriteria','nutritionSevere','nutritionNoCriteria','nutritionIncomplete','nutritionAgeUnsupported','intergrowthNoScreening'];
        const counts=new Map(keys.map(k=>[k,0]));let assessed=0;
        for(const {result} of entries){
            const key=!result?'pending':result.referenceFamily==='FENTON2025'?'fentonSummary':result.nutrition?.category||'unclassified';
            if(result?.nutrition?.category)assessed++;
            counts.set(key,(counts.get(key)||0)+1);
        }
        return [...counts].map(([key,count])=>({key,count,disabled:!entries.length||(key!=='pending'&&key!=='unclassified'&&key!=='fentonSummary'&&!assessed),label:key==='pending'?'notCalculated':key==='unclassified'?'unknown':this.t(key+'Short')===key+'Short'?key:key+'Short'}));
    }
    batchMobileFilterHTML(){
        const active=this.batchFilter||'all',opts=[{key:'all',count:this.state.batch.length,label:'uiAll',disabled:false},...this.batchKpiOptions()];
        if(active==='quality')opts.push({key:'quality',count:this.qualityReport().rows.filter(r=>r.codes.length).length,label:'qualityTitle',disabled:false});
        return '<select id="batch-mobile-filter" class="batch-mobile-filter" aria-label="'+this.esc(this.t('uiScreeningFilter'))+'">'+opts.map(({key,count,label,disabled})=>'<option value="'+this.esc(key)+'"'+(active===key?' selected':'')+(disabled?' disabled':'')+'>'+this.esc(this.t(label)+' · '+(disabled?'—':this.number(count,0)))+'</option>').join('')+'</select>';
    }
    batchKpisHTML(){
        const active=this.batchFilter||'all';
        return '<div class="batch-kpis" role="group" aria-label="'+this.esc(this.t('uiScreeningFilter'))+'">'+this.batchSelectionHTML()+this.batchMobileFilterHTML()+this.batchKpiOptions().map(({key,count,disabled,label})=>'<button type="button" class="batch-kpi" data-action="batch-kpi-filter" data-value="'+this.esc(key)+'" aria-pressed="'+(active===key)+'"'+(disabled?' disabled':'')+'><span>'+this.esc(this.t(label))+'</span><strong>'+ (disabled&&key!=='pending'?'—':this.number(count,0))+'</strong></button>').join('')+'</div>';
    }
    syncBatchKpis(){
        const mobile=document.getElementById?.('batch-mobile-filter');if(mobile)mobile.value=this.batchFilter||'all';
        for(const button of document.querySelectorAll?.('[data-action="batch-kpi-filter"]')||[])button.setAttribute('aria-pressed',String(button.dataset.value===(this.batchFilter||'all')));
    }
    setBatchKpiFilter(value,toggle=true){
        if(value!=='all'&&!this.batchKpiOptions().some(k=>k.key===value&&!k.disabled))return;
        this.batchFilter=toggle&&(this.batchFilter||'all')===value?'all':value;
        this.batchPage=0;
        this.refreshBatchBrowser();
    }
    batchHTML() {
        const previous=this.batchRenderQuality;this.batchRenderQuality=null;
        try{return this.batchHTMLContent();}
        finally{this.batchRenderQuality=previous;}
    }
    qualityReport(){
        if(this.batchRenderQuality===undefined)return QualityUI.build(this.state.batch);
        return this.batchRenderQuality??=QualityUI.build(this.state.batch);
    }
    batchHTMLContent() {
        const view=this.batchView(),disabled=!view.total;
        const active=['entry','results','quality','statistics'].includes(this.batchPane)?this.batchPane:(view.total?'results':'entry');
        const hide=key=>active===key?'':' hidden';
        const overview=this.batchKpisHTML();
        const nav=this.viewNav('batch',[['entry','uiEntry','plus'],['results','batchList','batch'],['quality','qualityTitle','check'],['statistics','uiStatistics','chart']],active);
        return `<div class="workspace-grid batch-workspace clinical-workspace">${nav}<section class="card" id="measure-card" data-workspace-panel="batch" data-view="entry"${hide('entry')}><div class="card-top"><h2>${this.t('formTitle')}</h2><div class="toolbar compact-toolbar form-top-actions">${this.toolButton('addBatch','plus','',{primary:true,submit:true,showLabel:true,attrs:'form="batch-form"'})}</div></div>${this.formHTML('batch',this.state.batchDraft,true)}<section class="csv-tools" aria-labelledby="csv-tools-toggle"><div class="csv-tools-heading"><div class="csv-heading-label"><button type="button" class="csv-tools-toggle" id="csv-tools-toggle" data-action="toggle-csv" aria-expanded="${!!this.state.paste}" aria-controls="csv-tools-body csv-heading-actions"><span>${this.t('csvTools')}</span></button>${this.infoButton('csvHelp','csvTools','csv-help-button')}</div><div id="csv-heading-actions" class="toolbar compact-toolbar csv-heading-actions"${this.state.paste?'':' hidden'}><label class="icon-button action-with-label file-label desktop-format-action" title="${this.esc(this.t('importCSV'))}">${this.icon('csv')}${this.actionLabelHTML('importCSV',true)}<input class="file-input" type="file" id="csv-file" aria-label="${this.esc(this.t('importCSV'))}" accept=".csv,text/csv"></label>${this.toolButton('csvTemplate','csv','csv-template',{showLabel:true,labelKey:'csvTemplateShort'})}<button id="csv-parse-button" class="btn" data-action="parse-csv">${this.t('parseCSV')}</button><button class="btn" data-action="mass-csv">${this.t('massCsvTitle')}</button></div></div><div id="csv-tools-body" class="csv-tools-body"${this.state.paste?'':' hidden'}><div class="field"><label for="paste-data">${this.t('pasteLabel')}</label><textarea id="paste-data" rows="3">${this.esc(this.state.paste)}</textarea></div><p id="csv-progress" role="status" aria-live="polite"></p></div></section></section>
          <section class="card batch-results-card" id="batch-results-card"${active==='entry'?' hidden':''}><div class="card-top"><div class="batch-heading"><h2 id="batch-results-title" class="flow-focus" tabindex="-1">${this.t('batchList')} <span class="batch-count">(${this.number(view.total,0)})</span></h2>${this.batchContextNotes().length?this.infoButton('batchContext','batchList','batch-context-info'):''}</div><div class="batch-filter-bar batch-header-filters" data-workspace-panel="batch" data-view="results"${hide('results')}><label><span class="sr-only">${this.t('uiSearchLot')}</span><input placeholder="${this.esc(this.t('uiSearchLot'))}" id="batch-search" type="search" value="${this.esc(this.batchSearch||'')}" autocomplete="off"></label></div><div class="toolbar compact-toolbar batch-actions">${this.toolButton('computeBatch','run','calculate-batch',{primary:true,disabled,showLabel:true,labelKey:'calculateShort'})}${this.toolButton('exportCSV','csv','csv-results',{disabled,showLabel:true,labelKey:'csvShort'})}${this.toolButton('exportPDF','pdf','export-pdf',{disabled:disabled||this.pdfBusy,showLabel:true,labelKey:'pdfShort'})}${this.toolButton('exportPDFCompact','compact','export-pdf',{disabled:disabled||this.pdfBusy,attrs:'data-layout="compact"',showLabel:true,labelKey:'pdfCompactShort'})}${this.toolButton('exportBatchCharts','chart','batch-chart-export',{disabled:disabled||this.pdfBusy,showLabel:true})}${this.toolButton('print','print','print',{disabled,showLabel:true})}${this.toolButton('saveNow','save','save',{showLabel:true,labelKey:'saveShort'})}</div></div><div id="batch-view-results" data-workspace-panel="batch" data-view="results"${hide('results')}>${overview}<div class="batch-browser" id="batch-browser-live">${this.batchBrowserHTML()}</div></div><div id="batch-view-quality" data-workspace-panel="batch" data-view="quality"${hide('quality')}><div data-lot-quality>${view.total?this.qualityHTML({open:true}):`<p class="hint">${this.t('emptyBatch')}</p>`}</div></div><div id="batch-view-statistics" data-workspace-panel="batch" data-view="statistics"${hide('statistics')}>${view.total?this.lotSummaryHTML({compactHelp:true}):`<p class="hint">${this.t('emptyBatch')}</p>`}</div></section></div><div id="batch-print" class="print-only"></div>`;
    }
    qualityHTML({open=false}={}) {
        if(this.qualityWorkspace!==this.state||this.qualityBatch!==this.state.batch){this.qualityWorkspace=this.state;this.qualityBatch=this.state.batch;this.qualityPage=0;this.qualityFilter='';}
        const report=this.qualityReport(),rows=report.rows.filter(r=>r.codes.length&&(!this.qualityFilter||r.codes.includes(this.qualityFilter))),pages=Math.max(1,Math.ceil(rows.length/8));
        this.qualityPage=Math.min(Math.max(0,this.qualityPage||0),pages-1);
        const start=this.qualityPage*8,shown=rows.slice(start,start+8),e=v=>this.esc(v),t=k=>e(this.t(k));
        const mobile='<div class="quality-mobile-bar"><span class="quality-mobile-total">'+e(this.number(report.signalledRows,0))+' / '+e(this.number(report.total,0))+' '+this.infoButton('qualityHelp','qualityTitle','quality-mobile-info')+'</span><select id="quality-mobile-filter" aria-label="'+t('qualityTitle')+'"><option value=""'+(!this.qualityFilter?' selected':'')+'>'+t('mobileAllSignals')+' · '+e(this.number(report.signalledRows,0))+'</option>'+QualityUI.codes.filter(k=>report.counts[k]).map(k=>'<option value="'+e(k)+'"'+(this.qualityFilter===k?' selected':'')+'>'+t(k)+' · '+e(this.number(report.counts[k],0))+'</option>').join('')+'</select></div>';
        const counts=QualityUI.codes.filter(k=>report.counts[k]).map(k=>`<div><dt><button type="button" class="quality-filter-button" data-action="quality-filter" data-value="${e(k)}" aria-pressed="${this.qualityFilter===k}"><span>${t(k)}</span><strong>${e(this.number(report.counts[k],0))}</strong></button></dt></div>`).join('');
        const table=shown.length?`<div class="table-scroll"><table><caption class="sr-only">${t('qualityRows')}</caption><thead><tr><th scope="col">${t('qualityRecord')}</th><th scope="col">${t('qualitySignals')}</th><th scope="col">${t('preview')}</th></tr></thead><tbody>${shown.map(r=>`<tr><th scope="row">${e(this.number(r.index,0))}</th><td>${r.codes.map(t).join(' · ')}</td><td><button class="btn" data-action="quality-view" data-index="${r.index-1}" aria-label="${t('preview')} · ${t('qualityRecord')} ${e(this.number(r.index,0))}">${t('preview')}</button></td></tr>`).join('')}</tbody></table></div>${this.paginationHTML({current:this.qualityPage,pages,total:rows.length,from:start+1,to:start+shown.length},{action:'quality-page',previousAction:'quality-previous',nextAction:'quality-next'})}`:`<p>${t('qualityNoSignals')}</p>`;
        return `<details class="lot-analysis quality-review"${open?' open':''}><summary><span class="quality-heading-layout"><span class="quality-heading-title">${t('qualityTitle')} · ${e(this.number(report.signalledRows,0))} / ${e(this.number(report.total,0))}</span></span></summary><span class="disclosure-help quality-desktop-help">${this.infoButton('qualityHelp','qualityTitle','quality-review-info')}</span>${mobile}${counts?`<dl class="lot-overview quality-heading-counts quality-filter-row">${counts}</dl>`:''}<p class="batch-print-help">${t('qualityHelp')}</p>${table}<p class="hint batch-print-help">${t('analysisPreparationHelp')}</p><div class="toolbar quality-exports"><div class="quality-export-action"><button class="btn" data-action="quality-csv" aria-label="${t('qualityExport')}"><span class="mobile-label-wide">${t('qualityExport')}</span><span class="mobile-label-short">${t('mobileReview')}</span></button>${this.infoButton('qualityExportHelp','qualityExport','quality-export-info')}</div><div class="quality-export-action"><button class="btn" data-action="analysis-csv" aria-label="${t('analysisPreparationExport')}"><span class="mobile-label-wide">${t('analysisPreparationExport')}</span><span class="mobile-label-short">${t('mobileAnalysis')}</span></button>${this.infoButton('analysisPreparationHelp','analysisPreparationExport','quality-analysis-info')}</div></div></details>`;
    }
    renderQuality() {
        const target=document.querySelector('[data-lot-quality]');if(!target)return;
        target.innerHTML=this.qualityHTML({open:true});this.focusPagination('quality-page');
    }
    downloadQuality(analysis=false) {
        const rows=analysis?QualityUI.analysisRows(this.state.batch):QualityUI.reviewRows(this.state.batch);
        const csv='\uFEFF'+rows.map(row=>row.map(CSVManager.cell).join(',')).join('\r\n');
        this.download(csv,(analysis?'zscore-preparation-analyse':'zscore-controle-qualite')+'-'+DateUI.exportFileStamp(new Date(),this.prefs?.timeZone)+'.csv','text/csv');
    }
    static correctedBatch(workspace,index,draft,engine) {
        if(!Number.isInteger(index)||index<0||!workspace?.batch?.[index])throw Error('batchCorrectionChanged');
        const original=workspace.batch[index].child,raw={...original,...draft,growthProfile:draft.growthProfile||original.growthProfile||'who',visitId:original.visitId};
        delete raw.id;
        if(FentonUI?.isFentonProfile(raw.growthProfile))return WorkspaceApp.pendingBatchCorrection(workspace,index,draft,engine);
        const entry=engine.calculate(raw);
        HistoryManager.checkChild(entry.child);HistoryManager.checkResult(entry.result,new Set([entry.child.id]));HistoryManager.checkPair(entry.child,entry.result);
        const next=HistoryManager.clone(workspace);next.batch[index]=entry;
        return next;
    }
    static pendingBatchCorrection(workspace,index,draft,engine) {
        const original=workspace?.batch?.[index]?.child;
        if(!Number.isInteger(index)||index<0||!original)throw Error('batchCorrectionChanged');
        const raw={...original,...draft,visitId:original.visitId,growthProfile:draft.growthProfile||original.growthProfile||'who'};
        delete raw.id;
        // These selectors affect the presentation only. Stored inputs remain grams and centimetres.
        delete raw.displayWeightUnit;delete raw.displayHeightUnit;
        for(const key of ['weightUnit','heightUnit'])delete raw[key];
        if(FentonUI?.isFentonProfile(raw.growthProfile)){
            const child=FentonUI.normalizeChild(raw);
            HistoryManager.checkChild(child);
            const next=HistoryManager.clone(workspace);next.batch[index]={child,result:null};HistoryManager.checkWorkspace(next);
            return next;
        }
        for(const key of ['muac',...SupplementaryUI.fields])if(raw[key]!==''&&raw[key]!=null)raw[key]=ClinicalEngine.decimal(raw[key],'additionalMeasureInvalid');
        const child=engine.constructor.normalize(raw);
        HistoryManager.checkChild(child);
        const next=HistoryManager.clone(workspace);next.batch[index]={child,result:null};HistoryManager.checkWorkspace(next);
        return next;
    }
    static correctionAgeFields(mode){
        return ({dates:['birthDate'],days:['ageDays'],months:['ageYears','ageMonths'],totalMonths:['ageTotalMonths'],pma:['postmenstrualDays']})[mode]||[];
    }
    static correctionAgeChange(draft,mode,original){
        const next=WorkspaceApp.draftForAgeMode(draft,mode);
        for(const key of ['birthDate','ageDays','ageYears','ageMonths','ageTotalMonths','postmenstrualDays'])next[key]='';
        if(mode===original.ageMode)for(const key of ['birthDate','ageDays','ageYears','ageMonths','ageTotalMonths','postmenstrualDays'])next[key]=original[key]??(key==='ageTotalMonths'&&mode==='totalMonths'?original.totalAgeMonths:'')??'';
        if(next.growthProfile==='intergrowth'&&mode!=='pma'&&original.growthProfile==='intergrowth'&&original.ageMode!=='pma'){
            next.gestationalAgeWeeks=draft.gestationalAgeWeeks??original.gestationalAgeWeeks;
            next.gestationalAgeDays=draft.gestationalAgeDays??original.gestationalAgeDays;
        }
        return next;
    }
    static otherFieldsChanged(context){
        if(!context.initialDraft)return true;
        const keys=new Set([...Object.keys(context.initialDraft),...Object.keys(context.draft)]);
        return [...keys].some(key=>!this.sameBatchField(key,context.initialDraft[key],context.draft[key]));
    }
    openBatchCorrection(index) {
        if(this.batchComputing||this.csvBusy||this.csvReading||this.batchCorrection?.busy)return;
        const entry=this.state.batch[index];if(!Number.isInteger(index)||index<0||!entry)return;
        const draft={...this.emptyDraft('who'),careProtocol:'',...HistoryManager.clone(entry.child),growthProfile:entry.child.growthProfile||'who'};
        if(draft.ageMode==='totalMonths')draft.ageTotalMonths=entry.child.ageTotalMonths??entry.child.totalAgeMonths;
        this.batchCorrection={workspace:this.state,index,entry,draft,initialDraft:HistoryManager.clone(draft),
            units:{weight:this.batchUnit('weight',entry.child),height:this.batchUnit('height',entry.child)}};
        this.renderBatchCorrection();
    }
    readBatchCorrection() {
        const context=this.batchCorrection,form=document.getElementById('correction-form');if(!context||!form)return;
        const {displayWeightUnit,displayHeightUnit,...fields}=WorkspaceApp.readFormFields(form);
        if(fields.careProtocol===''&&context.draft.careProtocol==='who2023')fields.careProtocol='who2023';
        context.draft={...context.draft,...fields};
        if(['g','kg'].includes(displayWeightUnit))context.units.weight=displayWeightUnit;
        if(['cm','m'].includes(displayHeightUnit))context.units.height=displayHeightUnit;
    }
    batchOtherFieldsHTML(context){
        const d=context.draft,original=context.entry.child,ig=d.growthProfile==='intergrowth',fenton=Boolean(FentonUI?.isFentonProfile(d.growthProfile)),t=k=>this.esc(this.t(k));
        const inactive=fenton?new Set():WorkspaceApp.inactiveEntryFields(d);
        const scopeHidden=key=>['headCircumference','tricepsSkinfold','subscapularSkinfold',...(NutritionUI?.inputFields||[])].includes(key)&&key!=='careProtocol'&&inactive.has(key)&&WorkspaceApp.entryEmpty(d,key)?' hidden':'';
        const group=(key,content,kind,hidden=false)=>'<section class="other-fields-group other-fields-'+kind+'"'+(hidden?' hidden':'')+'><h3>'+t(key)+'</h3><div class="other-fields-grid">'+content+'</div></section>';
        const field=(key,type='text',attrs='')=>{
            if(type==='number'&&['headCircumference','muac','tricepsSkinfold','subscapularSkinfold'].includes(key)){type='text';attrs+=' inputmode="decimal"';}
            const input='<input id="correction-'+key+'" name="'+key+'" '+(type==='date'?this.calendarInputAttrs(d[key]):'type="'+type+'" value="'+this.esc(d[key])+'" '+attrs)+'>';
            return '<div class="field" data-field="'+key+'"'+scopeHidden(key)+'><label for="correction-'+key+'">'+t(key)+'</label>'+(type==='date'?this.calendarControl(input,this.t(key),false,ClinicalEngine.today()):input)+'</div>';
        };
        const select=(key,options,current=d[key],label=key)=>'<div class="field" data-field="'+key+'"'+scopeHidden(key)+'><label for="correction-'+key+'">'+t(label)+'</label><select id="correction-'+key+'" name="'+key+'">'+options.map(([value,text,disabled])=>'<option value="'+this.esc(value)+'"'+(String(current??'')===value?' selected':'')+(disabled?' disabled':'')+'>'+this.esc(this.t(text))+'</option>').join('')+'</select></div>';
        const tri=[['','unknown'],['n','no'],['y','yes']],profile=select('growthProfile',fenton?[[d.growthProfile,'profileFentonOnline']]:['who','us','intergrowth'].map(p=>[p,WorkspaceApp.profileLabelKey(p)]),d.growthProfile,'growthProfileVisit');
        if(fenton){
            const ageField=(key,type,attrs)=>field(key,type,attrs).replace(t(key),t(key==='gestationalAgeWeeks'?'fentonWeeksLabel':key==='gestationalAgeDays'?'fentonDaysLabel':d.growthProfile==='fenton-birthsize'?'fentonBirthAgeDays':'postmenstrualDays'));
            return '<form id="correction-form" data-entry-profile="'+this.esc(d.growthProfile)+'" class="clinical-entry-form batch-other-fields" novalidate>'+group('settingsClinical',profile+this.fentonModeHTML('correction',d.growthProfile),'references')+group('ageMode',this.fentonAgeEntryHTML('correction',d,ageField,false),'age')+group('batchDisplayUnit',select('displayWeightUnit',[['g','g'],['kg','kg']],context.units?.weight||this.batchUnit('weight',original),'weightUnit')+select('displayHeightUnit',[['cm','cm'],['m','m']],context.units?.height||this.batchUnit('height',original),'heightUnit'),'units')+group('additionalMeasures',field('headCircumference','text','inputmode="decimal"'),'supplements')+'<div id="correction-error" class="notice error" role="alert" tabindex="-1" hidden></div></form>';
        }
        const protocol=(d.growthProfile==='who'||WorkspaceApp.careConflict(d.growthProfile,d.careProtocol)?select('careProtocol',WorkspaceApp.careChoices(d.growthProfile,d.careProtocol),d.careProtocol==='who2023'?'':d.careProtocol):'<input type="hidden" name="careProtocol" value="">')+(WorkspaceApp.careConflict(d.growthProfile,d.careProtocol)?'<p class="notice warn" role="status">'+t('pcimaProfileRequired')+'</p>':'');
        const modes=(ig?['days','dates','pma']:['days','totalMonths','months','dates']).map(k=>[k,k]);
        const ageMode=select('ageMode',modes,d.ageMode).replace('<label for="correction-ageMode">','<label class="sr-only" for="correction-ageMode">');
        const ageOldKeys=WorkspaceApp.correctionAgeFields(original.ageMode);
        const oldAge=ageOldKeys.map(k=>t(k)+' : '+this.esc(k==='birthDate'&&original[k]?this.calendarDate(original[k]):original[k]??(k==='ageTotalMonths'?original.totalAgeMonths:null)??this.t('unknown'))).join(' · ');
        const oldAgeHTML='<p class="hint other-age-original">'+t('batchPreviousAge')+' : '+t(original.ageMode)+' · '+oldAge+'</p>';
        const ageChanged=d.ageMode!==original.ageMode;
        const ageInputs=(ageChanged||ig&&d.ageMode==='pma')?WorkspaceApp.correctionAgeFields(d.ageMode).map(k=>field(k,k==='birthDate'?'date':'text',k==='birthDate'?'max="'+ClinicalEngine.today()+'"':'inputmode="decimal"')).join(''):'';
        const gestation=ig&&d.ageMode!=='pma'?field('gestationalAgeWeeks','number','min="0" max="36" step="1"')+field('gestationalAgeDays','number','min="0" max="6" step="1"'):'';
        const unit=(key,units,label)=>select('display'+(key==='weight'?'Weight':'Height')+'Unit',units.map(u=>{
            const value=WorkspaceApp.batchDisplayMeasure(original[key],key,u);
            return [u,(value===null?'—':value.toLocaleString(this.prefs.language,{maximumFractionDigits:6}))+' '+u];
        }),context.units?.[key]||this.batchUnit(key,original),label);
        const clinical=(WorkspaceApp.showIntergrowthContextField(d,'oedemaGrade')?select('oedemaGrade',[['','unknown'],['1','grade1'],['2','grade2'],['3','grade3']]):'')+NutritionUI.dangerFields.map(k=>select(k,tri)).join('')+(WorkspaceApp.showIntergrowthContextField(d,'acuteProblem')?select('acuteProblem',tri):'')+(WorkspaceApp.showIntergrowthContextField(d,'appetite')?select('appetite',[['','unknown'],['good',d.careProtocol==='niger2025'?'pcima2025AppetitePassed':d.careProtocol==='niger2023'?'pcimaAppetitePassed':'appetiteGood'],['poor','appetitePoor']]):'')+(WorkspaceApp.showIntergrowthContextField(d,'furtherAssessment')?select('furtherAssessment',[['','unknown'],['n','assessmentNone'],['y','assessmentNeeded'],['cleared','assessmentCleared']]):'')+NutritionUI.observationsFor(d).map(k=>select(k,tri)).join('');
        const supplements=field('headCircumference','text','inputmode="decimal"')+(!ig||SupplementaryUI.present(d.tricepsSkinfold)||SupplementaryUI.present(d.subscapularSkinfold)?field('tricepsSkinfold','text','inputmode="decimal"')+field('subscapularSkinfold','text','inputmode="decimal"'):'');
        const position=ig&&d.position==='H'?select('position',[['','unknown'],['L','lying'],['H','standing']]):'';
        return '<form id="correction-form" class="clinical-entry-form batch-other-fields" novalidate>'+group('settingsClinical',profile+protocol,'references')+group('ageMode',ageMode+oldAgeHTML+ageInputs+gestation,'age')+group('batchDisplayUnit',unit('weight',['g','kg'],'weightUnit')+unit('height',['cm','m'],'heightUnit'),'units')+group('additionalMeasures',supplements+position,'supplements')+(ig&&(SupplementaryUI.present(d.tricepsSkinfold)||SupplementaryUI.present(d.subscapularSkinfold))?'<p class="notice warn">'+t('intergrowthUnsupportedMeasures')+'</p>':'')+group('clinicalSection',clinical,'clinical')+'<div id="correction-error" class="notice error" role="alert" tabindex="-1" hidden></div></form>';
    }
    batchCorrectionDialogHTML(context){
        const t=k=>this.esc(this.t(k)),child=context.entry.child;
        const info='<details class="other-fields-help"><summary title="'+t('batchOtherFieldsHelp')+'" aria-label="'+this.esc(this.t('helpAbout')+' '+this.t('batchOtherFields'))+'">'+this.icon('info')+'</summary><p>'+t('batchOtherFieldsHelp')+'</p></details>';
        const identity='<span class="other-fields-identity"><bdi>'+this.esc(child.name||this.t('unknown'))+'</bdi>'+(child.caseId?' <span aria-hidden="true">·</span> <bdi>'+this.esc(child.caseId)+'</bdi>':'')+'</span>';
        const actions='<div class="other-fields-actions">'+this.toolButton('batchSaveChanges','save','save-batch-correction',{primary:true})+this.toolButton('close','close','close-dialog')+'</div>';
        return '<div class="dialog-top other-fields-heading">'+info+'<h2 id="dialog-title">'+t('batchOtherFields')+'</h2>'+identity+actions+'</div><div class="dialog-body" role="region" aria-labelledby="dialog-title" tabindex="0"><p id="correction-progress" role="status" aria-live="polite"></p>'+this.batchOtherFieldsHTML(context)+'</div>';
    }
    renderBatchCorrection(focus='correction-growthProfile') {
        const context=this.batchCorrection;if(!context)return;
        const previousMode=context.draft.ageMode,previousProfile=context.draft.growthProfile;
        const dialog=document.getElementById('workspace-dialog');
        dialog.classList.remove('csv-mapping-dialog');dialog.classList.add('batch-other-fields-dialog');
        dialog.innerHTML=this.batchCorrectionDialogHTML(context);
        if(!dialog.open)dialog.showModal();
        const form=document.getElementById('correction-form');
        WorkspaceApp.syncEntryScope(form,context.draft);
        form.addEventListener('submit',event=>{event.preventDefault();this.saveBatchCorrection();});
        form.addEventListener('input',()=>{this.readBatchCorrection();WorkspaceApp.syncEntryScope(form,context.draft);});
        form.addEventListener('change',event=>{
            if(event.target.name==='fentonAgeFormat'){WorkspaceApp.syncFentonAgeFields(form);this.readBatchCorrection();return;}
            if(event.target.id==='correction-fentonMode'){
                if(!FentonUI?.isFentonProfile(previousProfile)||!WorkspaceApp.fentonModeChoices().some(([id])=>id===event.target.value))return;
                this.readBatchCorrection();
                context.draft=WorkspaceApp.draftForProfile({...context.draft,growthProfile:previousProfile},event.target.value);
                this.renderBatchCorrection('correction-fentonMode');return;
            }
            if(!['ageMode','growthProfile','careProtocol'].includes(event.target.name)){this.readBatchCorrection();WorkspaceApp.syncEntryScope(form,context.draft);return;}
            this.readBatchCorrection();
            if(event.target.name==='growthProfile'){
                const next=WorkspaceApp.draftForProfile({...context.draft,growthProfile:previousProfile},event.target.value);
                context.draft=next.ageMode!==previousMode?WorkspaceApp.correctionAgeChange(next,next.ageMode,context.entry.child):next;
                // A national screening protocol is not valid for the US or preterm profile.
                // Keep the explicit choice visible; validation requires the user to select a valid protocol.
                if(previousProfile!==next.growthProfile&&next.growthProfile!=='intergrowth'&&!FentonUI?.isFentonProfile(next.growthProfile))for(const key of ['postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays'])context.draft[key]='';
            }else if(event.target.name==='ageMode')context.draft=WorkspaceApp.correctionAgeChange(context.draft,event.target.value,context.entry.child);
            this.renderBatchCorrection('correction-'+event.target.name);
        });
        document.getElementById(focus)?.focus();
    }
    async saveBatchCorrection() {
        const context=this.batchCorrection;if(!context||context.busy)return;
        const current=()=>this.batchCorrection===context&&this.state===context.workspace&&this.state.batch[context.index]===context.entry;
        this.readBatchCorrection();context.busy=true;
        const dialog=document.getElementById('workspace-dialog'),form=document.getElementById('correction-form');
        const buttons=[...dialog.querySelectorAll('button')];buttons.forEach(b=>{b.disabled=true;});if(form)form.inert=true;
        dialog.setAttribute('aria-busy','true');document.getElementById('correction-progress').textContent=this.t('saving');
        try{
            const changed=WorkspaceApp.otherFieldsChanged(context);
            const next=changed?WorkspaceApp.pendingBatchCorrection(context.workspace,context.index,context.draft,this.engine):context.workspace;
            if(changed){
                await this.saveImmediate('beforeBatchCorrection',true);
                if(!current())throw Error('batchCorrectionChanged');
                await this.history.save(next,'correctedBatch',true);
                if(!current())throw Error('batchCorrectionChanged');
            }
            if(context.units){this.batchUnitsByVisit||=new Map();this.batchUnitsByVisit.set(context.entry.child.visitId||context.entry.child.id,{...context.units});}
            this.batchCorrection=null;this.state=next;
            if(changed){this.batchPane='results';this.batchSearch='';this.batchFilter='all';this.batchPage=Math.floor(context.index/8);this.saveState='saved';this.checkpoint(false);}
            dialog.close();this.render('batch-correct-'+context.index);
            this.toast(changed?'batchOtherFieldsSaved':'batchDisplaySaved');
        }catch(error){if(form)form.inert=false;if(current())this.formError('correction',error);else this.toast(error.message,true);}
        finally{context.busy=false;dialog.removeAttribute('aria-busy');buttons.forEach(b=>{b.disabled=false;});if(form)form.inert=false;const progress=document.getElementById('correction-progress');if(progress)progress.textContent='';}
    }
    preparePrint() {
        const target=document.getElementById('batch-print');
        if(target)target.innerHTML=this.page==='batch'?this.lotSummaryHTML({open:true,exportButton:false})+this.tableHTML(this.state.batch):'';
    }
    tableHTML(entries, {compact=false,editable=false,offset=0,indices=null} = {}) {
        const indicators = ClinicalEngine.indicators.filter(key=>entries.some(e=>WorkspaceApp.resultIndicators(e.result).includes(key)));
        const visual=compact&&editable,clinicalColumns=visual&&entries.some(e=>!FentonUI?.isFentonProfile(e.child.growthProfile));const columns = ['name','weight','height',...(clinicalColumns?['muac','uiScreening']:[]),...indicators];
        const number = (value,digits=2) => `<bdi class="score-number" dir="ltr">${this.number(value,digits)}</bdi>`;
        const note = key => `<div class="${compact&&key==='withinReference'?'sr-only':'item-sub'}">${this.esc(this.t(key))}</div>`;
        const cell = (key,value) => `<td role="cell"${indicators.includes(key)?' class="score"':''}><span class="cell-label" aria-hidden="true">${this.esc(visual&&['weight','height'].includes(key)?this.t(key==='weight'?'pdfWeightShort':'pdfHeightShort')+' ('+this.batchUnit(key)+')':this.t(key))}</span><div class="cell-value">${value}</div></td>`;
        return `<table class="results-table" role="table" aria-label="${this.esc(this.t('resultsTitle'))}"><thead role="rowgroup"><tr role="row">${columns.map(key=>`<th role="columnheader" scope="col">${visual&&['weight','height'].includes(key)?this.batchUnitPicker(key):`<abbr title="${this.esc(this.t(key))}">${this.esc(this.t(compact?({weightForAge:'shortWFA',heightForAge:'shortHFA',weightForHeight:'shortWFH',bmiForAge:'shortBFA',weight:'weightShort',height:'heightShort'}[key]||key):key))}</abbr>`}</th>`).join('')}</tr></thead><tbody role="rowgroup">${entries.map(({child,result},i)=>{
            const index=indices?.[i]??offset+i;
            const identity=`<bdi dir="auto" class="item-title">${this.esc(child.name||child.caseId||this.t('unknown'))}</bdi><div class="item-sub"><bdi dir="auto">${this.esc(child.name?child.caseId||'':'')}</bdi></div>${child.measurementDate?`<div class="${compact?'sr-only':'item-sub'}">${this.esc(this.t('measurementDate'))} : <bdi>${this.esc(this.calendarDate(child.measurementDate))}</bdi></div>`:''}${result?.nutrition?`<div class="item-sub">${this.t('muac')} : ${result.nutrition.muacMm==null?this.t('unknown'):this.esc(this.number(result.nutrition.muacMm,1))+' mm'}</div>${compact?`<details class="row-assessment ${result.nutrition.category==='nutritionSevere'||['orientationUrgent','orientationInpatient'].includes(result.nutrition.orientation)?'clinical-urgent':''}"><summary>${this.esc(this.t(result.nutrition.category+'Short'))} · ${this.esc(this.t(result.nutrition.orientation+'Short'))}</summary><p>${this.esc(this.t(result.nutrition.category))}</p><p>${this.esc(this.t(result.nutrition.orientation))}</p><p>${(result.nutrition.criteria||[]).map(k=>this.esc(this.t(k))).join(' · ')}</p>${result.referenceFamily==='INTERGROWTH2015'?(result.warnings||[]).map(note).join(''):''}</details>`:`<div class="item-sub">${this.esc(this.t(result.nutrition.category))} · ${this.esc(this.t(result.nutrition.orientation))}</div>`}`:''}${this.additionalResultsHTML(result)}${!result?note('notCalculated'):''}${result?.imported&&!compact?note('importedResult'):''}${(result?.warnings||[]).filter(key=>!compact||result?.referenceFamily!=='INTERGROWTH2015'&&key!=='estimatedAge').map(note).join('')}`;
            const displayIdentity=visual?`<bdi dir="auto" class="item-title">${this.esc(child.name||child.caseId||this.t('unknown'))}</bdi><div class="item-sub"><bdi>${this.esc(child.name?child.caseId||'':'')}</bdi> · ${this.esc(this.calendarDate(child.measurementDate))}</div>${result?.imported?note('importedResult'):''}${(result?.warnings||[]).filter(k=>k!=='estimatedAge').map(note).join('')}`:identity;
            const n=result?.nutrition,screening=n?`<div class="batch-screening ${n.category==='nutritionSevere'||['orientationUrgent','orientationInpatient'].includes(n.orientation)?'clinical-urgent':''}"><strong>${this.esc(this.t(n.category+'Short'))}</strong><div>${this.esc(this.t(n.orientation+'Short'))}</div>${(n.criteria||[]).map(k=>`<div class="item-sub">${this.esc(this.t(k))}</div>`).join('')}</div>`:note(result?(result.referenceFamily==='INTERGROWTH2015'?'pdfScreeningNA':'unknown'):'notCalculated');
            return `<tr role="row"${visual&&!result?' class="pending-batch-row"':''}>${cell('name',displayIdentity+(visual?`<button class="btn row-preview" data-action="quality-view" data-index="${index}">${this.icon('info')}${this.t('preview')}</button>`:'')+(editable?`<button type="button" id="batch-correct-${index}" class="btn row-correction" data-action="batch-correct" data-index="${index}" aria-label="${this.esc(this.t('batchCorrectionEdit')+' · '+this.t('qualityRecord')+' '+this.number(index+1,0)+' · '+(child.name||child.caseId||this.t('unknown')))}">${this.icon('edit')}<span>${this.t('batchCorrectionEdit')}</span></button>`:''))}${cell('weight',visual?this.batchMeasureHTML(child,index,'weight'):number(child.weight,0))}${cell('height',visual?this.batchMeasureHTML(child,index,'height'):number(child.height,1))}${clinicalColumns?(FentonUI?.isFentonProfile(child.growthProfile)?cell('muac','—')+cell('uiScreening','—'):cell('muac',this.batchEditable(child,index,'muac',this.t('muac'),this.number(child.muac,1)))+cell('uiScreening',screening)):''}${indicators.map(key=>{
                if(visual&&!result)return cell(key,`<span class="pending-score" title="${this.esc(this.t('notCalculated'))}"><span aria-hidden="true">—</span><span class="sr-only">${this.esc(this.t('notCalculated'))}</span></span>`);
                const value=key==='bmiForAge'&&result?.schemaVersion!==4?null:result?.[key],hasValue=typeof value?.zscore==='number'&&Number.isFinite(value.zscore);
                const category=value?.classification;
                if(result?.referenceFamily==='FENTON2025'){
                    const zDisplay=value?.zText??value?.marker??'—';
                    const pDisplay=value?.percentileText?`<span class="centile"><bdi dir="ltr">P ${this.esc(value.percentileText)}</bdi></span>`:'';
                    const dz=value?.deltaZ?`<div class="item-sub">ΔZ ${this.esc(value.deltaZ)}</div>`:'';
                    return cell(key,`<bdi class="score-number" dir="ltr">${this.esc(zDisplay)}</bdi>${pDisplay}${dz}${note(value?.zText?'fentonDescriptive':(value?.error||'notCalculated'))}`);
                }
                return cell(key,`${hasValue?number(value.zscore):'<span class="score-number">—</span>'}${this.percentileHTML(value,result)}${note(hasValue?(category||(result?.referenceFamily==='INTERGROWTH2015'?'intergrowthDescriptive':'unknown')):key==='bmiForAge'&&result&&!result.schemaVersion===4?'indicatorNotStored':'notCalculated')}${value?.flagged?note('flagged'):''}${value?.error?note(value.error):''}`);
            }).join('')}</tr>`;
        }).join('')}</tbody></table>`;
    }
    static historyClassification(session){
        const w=session.metadata?.workspace,summary=session.summary;
        const mode=summary?.mode||w?.mode,records=summary?.records??((w?.single?1:0)+(w?.batch?.length||0)),calculated=summary?.calculated??((w?.single?.result?1:0)+(w?.batch||[]).reduce((n,e)=>n+Number(!!e.result),0));
        return {mode,records,calculated,imported:!!session.metadata?.importedAt};
    }
    static historyClassMatches({mode,records,calculated,imported},filter){
        return filter==='all'||filter===mode||filter==='imported'&&imported||filter==='draft'&&!records||filter==='pending'&&records>0&&!calculated||filter==='complete'&&records>0&&calculated===records||filter==='mixed'&&calculated>0&&calculated<records;
    }
    static historyMatches(session,filter){return WorkspaceApp.historyClassMatches(WorkspaceApp.historyClassification(session),filter);}
    static historyCounts(sessions,keys){
        const counts=Object.fromEntries(keys.map(key=>[key,0]));
        for(const session of sessions){const classified=WorkspaceApp.historyClassification(session);for(const key of keys)if(WorkspaceApp.historyClassMatches(classified,key))counts[key]++;}
        return counts;
    }
    historyKpisHTML(){
        const active=this.historyFilter||'all',labels={all:'historyAll',draft:'historyDrafts',imported:'imported',batch:'batch',single:'single',complete:'historyComplete',pending:'notCalculated',mixed:'historyMixed'};
        const sessions=this.sessions||[],counts=WorkspaceApp.historyCounts(sessions,Object.keys(labels));
        return Object.entries(labels).map(([key,label])=>'<button type="button" class="history-kpi" data-action="history-kpi" data-value="'+key+'" aria-pressed="'+(active===key)+'"><span>'+this.esc(this.t(label))+'</span><strong>'+this.esc(this.number(counts[key],0))+'</strong></button>').join('');
    }
    historyHTML() {
        const active=this.historyPane==='versions'?'versions':'backup';
        return `${this.viewNav('history',[['backup','historyBackupTab','save'],['versions','historyVersionsTab','history']],active)}<div id="history-view-backup" data-workspace-panel="history" data-view="backup"${active==='backup'?'':' hidden'}><div class="toolbar"><button class="btn primary" data-action="export-backup" aria-label="${this.esc(this.t('exportAll'))}"><span class="mobile-label-wide">${this.t('exportAll')}</span><span class="mobile-label-short">${this.t('mobileExportAll')}</span></button><button class="btn" data-action="password-export" aria-label="${this.esc(this.t('exportEncrypted'))}"><span class="mobile-label-wide">${this.t('exportEncrypted')}</span><span class="mobile-label-short">${this.t('mobileExportEncrypted')}</span></button><label class="btn file-label"><span class="mobile-label-wide">${this.t('importBackup')}</span><span class="mobile-label-short">${this.t('mobileImportBackup')}</span><input aria-label="${this.esc(this.t('importBackup'))}" class="file-input" type="file" id="backup-file" accept=".zscore,.enc,application/x-ndjson,application/octet-stream"></label></div><p class="hint">${this.t('exportSensitive')}</p><p class="hint">${this.t('transferHelp')}</p><p id="transfer-status" role="status" aria-live="polite"></p><section id="storage-capacity" class="card capacity" aria-labelledby="storage-capacity-title" aria-live="polite">${this.capacityHTML()}</section></div><div id="history-view-versions" data-workspace-panel="history" data-view="versions"${active==='versions'?'':' hidden'}><div class="history-filter-bar"><div class="field search"><label for="history-search">${this.t('search')}</label><input type="search" id="history-search" placeholder="${this.esc(this.t('search'))}" value="${this.esc(this.search)}"></div><div class="field history-mobile-filter"><label for="history-filter">${this.t('historyFilter')}</label><select id="history-filter">${['all','single','batch','imported','draft','pending','complete','mixed'].map(k=>`<option value="${k}"${(this.historyFilter||'all')===k?' selected':''}>${this.t(({all:'historyAll',pending:'notCalculated',complete:'historyComplete',mixed:'historyMixed'}[k]||k))}</option>`).join('')}</select></div><div id="history-kpis" class="history-kpis">${this.historyKpisHTML()}</div></div><div id="history-list" class="list"></div><div id="history-pages"></div><p class="meta">${this.t('allPreserved')}</p></div>`;
    }
    formatBytes(value) {
        if(!Number.isSafeInteger(value)||value<0)return this.t('storageUnknown');
        const large=value>=1024**3;return `<bdi dir="ltr">${this.number(value/(large?1024**3:1024**2),1)}</bdi> ${this.t(large?'unitGiB':'unitMiB')}`;
    }
    static storageEstimate(value) {
        const valid=number=>Number.isSafeInteger(number)&&number>=0;
        return {usage:valid(value?.usage)?value.usage:null,quota:valid(value?.quota)&&value.quota>0?value.quota:null};
    }
    capacityHTML() {
        const stats=this.history?.catalogStats,estimate=this.capacityInfo||{usage:null,quota:null},size=stats?.backupBytes;
        const near=estimate.quota&&estimate.usage!==null&&estimate.usage>=estimate.quota*.8;
        return `<h2 id="storage-capacity-title">${this.t('storageTitle')}</h2><dl class="capacity-data"><dt>${this.t('versions')}</dt><dd>${stats?this.number(stats.versions,0):this.t('storageUnknown')}</dd><dt>${this.t('storageBackupEstimate')}</dt><dd>${this.formatBytes(size)}</dd><dt>${this.t('storageOriginEstimate')}</dt><dd>${this.formatBytes(estimate.usage)}</dd><dt>${this.t('storageQuotaEstimate')}</dt><dd>${this.formatBytes(estimate.quota)}</dd><dt>${this.t('encryptedLimit')}</dt><dd><bdi dir="ltr">1</bdi> GiB</dd></dl>${near?`<p class="notice warn">${this.t('storageNearFull')}</p>`:''}<p class="hint">${this.t('storageCapacityNote')}</p><div class="toolbar"><button class="btn" data-action="capacity-refresh" ${this.capacityBusy?'disabled':''}>${this.t(this.capacityBusy?'storageCapacityLoading':'storageCapacityRefresh')}</button></div>`;
    }
    async refreshCapacity(provider=()=>navigator.storage?.estimate?.()) {
        if(this.capacityBusy)return;this.capacityBusy=true;
        const restoreFocus=document.activeElement?.dataset?.action==='capacity-refresh';
        const update=()=>{const target=document.getElementById('storage-capacity');if(target)target.innerHTML=this.capacityHTML();};update();
        try{this.capacityInfo=WorkspaceApp.storageEstimate(await provider());}catch(_){this.capacityInfo={usage:null,quota:null};}
        finally{this.capacityBusy=false;update();if(restoreFocus)document.querySelector?.('#storage-capacity [data-action="capacity-refresh"]')?.focus();}
    }
    historyName(session) {
        const w=session.metadata?.workspace;
        return session.name || w?.draft?.name || w?.draft?.caseId || w?.batchDraft?.name || w?.batchDraft?.caseId || w?.single?.child?.caseId || this.t('draft');
    }
    historySearchKey(text) { return String(text??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase(this.prefs.language).trim().replace(/\s+/gu,' '); }
    historySearchText(session) {
        // Saved versions are immutable. A WeakMap avoids retaining discarded catalogs.
        this.historySearchIndex ||= new WeakMap();
        if (!session.summary && !this.historySearchIndex.has(session)) {
            const w = session.metadata?.workspace;
            const people = [w?.draft, w?.batchDraft, w?.single?.child, ...(w?.batch || []).map(e => e.child)];
            this.historySearchIndex.set(session, `${session.name || ''} ${people.map(c => `${c?.name || ''} ${c?.caseId || ''}`).join(' ')} ${session.createdAt || ''}`.toLocaleLowerCase());
        }
        const name=this.historyName(session),aliases=name===this.t('draft')?this.t('draftSearchAliases'):'',language=this.prefs.language;
        const raw=session.summary?.searchText||this.historySearchIndex.get(session)||'';
        this.historyNormalizedSearch||=new WeakMap();const cached=this.historyNormalizedSearch.get(session);
        if(cached?.language===language&&cached.name===name&&cached.aliases===aliases&&cached.raw===raw)return cached.value;
        const value=this.historySearchKey(`${raw} ${name} ${aliases}`);this.historyNormalizedSearch.set(session,{language,name,aliases,raw,value});return value;
    }
    loadingSkeletonHTML(kind='list'){
        const shape=kind==='chart'?'<div class="zs-skeleton-chart" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>':kind==='table'?'<div class="zs-skeleton-table-grid zs-skeleton-table-local" aria-hidden="true">'+ '<span></span>'.repeat(18)+'</div>':'<div class="zs-skeleton-lines" aria-hidden="true"><span></span><span></span><span></span></div>';
        return `<div class="zs-operation-skeleton" role="status"><span class="zs-loading-label">${this.t('uiLoadingSection')}</span>${shape}</div>`;
    }
    pendingHistoryCatalog(){
        const history=this.history,saving=this.saving,previous=this.historyCatalogFlight;
        if(previous?.history===history&&previous.saving===saving)return previous.promise;
        const work={history,saving,promise:null};
        work.promise=Promise.resolve(history.catalog()).finally(()=>{if(this.historyCatalogFlight===work)this.historyCatalogFlight=null;});
        this.historyCatalogFlight=work;return work.promise;
    }
    async openHistoryPage(pane='backup',focus='main'){
        this.invalidateFentonPending();
        const request=this.historyCatalogRequest=(this.historyCatalogRequest||0)+1;
        const history=this.history;this.page='history';this.historyPane=pane;this.historyCatalogLoading=true;this.historyCatalogError=false;this.render(focus);
        try{const sessions=await this.pendingHistoryCatalog();if(request!==this.historyCatalogRequest||this.page!=='history'||this.history!==history)return;this.sessions=sessions;}
        catch(_){if(request===this.historyCatalogRequest&&this.page==='history'&&this.history===history){this.historyCatalogError=true;this.toast('historyReadFailed',true);}}
        finally{if(request===this.historyCatalogRequest){this.historyCatalogLoading=false;if(this.page==='history'&&this.history===history)this.renderHistoryList();}}
    }
    renderHistoryList(document=globalThis.document) {
        if(this.historyCatalogLoading){const list=document.getElementById('history-list'),pages=document.getElementById('history-pages');if(list){list.setAttribute('aria-busy','true');list.innerHTML=this.loadingSkeletonHTML();}if(pages)pages.innerHTML='';return;}
        document.getElementById('history-list')?.removeAttribute?.('aria-busy');
        if(this.historyCatalogError){const list=document.getElementById('history-list'),pages=document.getElementById('history-pages');if(list)list.innerHTML='<p class="notice warn">'+this.esc(this.t('historyReadFailed'))+'</p><button class="btn" data-action="history-retry">'+this.esc(this.t('updateRetry'))+'</button>';if(pages)pages.innerHTML='';return;}
        const query = this.historySearchKey(this.search);
        const filter=this.historyFilter||'all';
        const filtered=this.sessions.filter(s=>(filter==='all'||WorkspaceApp.historyMatches(s,filter))&&(!query||this.historySearchText(s).includes(query)));
        const kpis=document.getElementById('history-kpis');if(kpis)kpis.innerHTML=this.historyKpisHTML();
        const mobile=document.getElementById('history-filter');if(mobile)mobile.value=filter;
        const pages = Math.max(1, Math.ceil(filtered.length / 8)); this.historyPage = Math.max(0, Math.min(Number.isFinite(this.historyPage) ? this.historyPage : 0,pages-1));
        const rows = filtered.slice(this.historyPage*8,(this.historyPage+1)*8);
        document.getElementById('history-list').innerHTML = rows.length ? rows.map(s => {
            const w = s.metadata.workspace, count = s.summary?s.summary.count:new Set([...(w?.batch || []).map(e => e.child.id), ...(w?.single ? [w.single.child.id] : [])]).size;
            const reason = s.metadata.importedAt ? 'imported' : s.metadata.reason || 'automatic';
            const name = this.historyName(s);
            const detail = `${this.date(s.createdAt)} · ${this.t(reason)} · ${count} ${this.t('count')}`;
            const mode=s.summary?.mode||w?.mode,records=s.summary?.records??((w?.single?1:0)+(w?.batch?.length||0)),calculated=s.summary?.calculated??((w?.single?.result?1:0)+(w?.batch||[]).filter(e=>!!e.result).length);
            const state=!records?'draft':!calculated?'notCalculated':calculated===records?'historyComplete':'historyMixed';
            return `<article class="history-item"><div><div class="item-title">${this.esc(name)}</div><div class="item-sub">${this.esc(detail)}</div><div class="history-tags"><span>${this.t(mode==='batch'?'batch':'single')}</span><span>${this.t(state)}${records?' · '+this.number(calculated,0)+' / '+this.number(records,0):''}</span></div></div><button class="btn" data-action="preview" data-id="${this.esc(s.id)}" aria-label="${this.esc(`${this.t('preview')} · ${name} · ${detail}`)}">${this.t('preview')}</button></article>`;
        }).join('') : `<div class="card empty">${this.t('emptyHistory')}</div>`;
        const view={current:this.historyPage,pages,total:filtered.length,from:filtered.length?this.historyPage*8+1:0,to:Math.min(filtered.length,(this.historyPage+1)*8)};
        document.getElementById('history-pages').innerHTML=this.paginationHTML(view,{action:'history-page',previousAction:'history-previous',nextAction:'history-next',statusId:'history-pagination'});
        document.querySelector('[data-action="history-previous"]').disabled = this.historyPage === 0;
        document.querySelector('[data-action="history-next"]').disabled = this.historyPage >= pages-1;
    }
    quickGuideHTML() {
        return `<section class="card full quick-guide" aria-labelledby="quick-guide-title"><h2 id="quick-guide-title">${this.t('quickGuideTitle')}</h2><button type="button" class="btn" data-action="start-context-tour">${this.t('tourLaunch')}</button><div class="quick-guide-grid">${['Measure','Resume','Transfer','Offline','Reports'].map(topic=>`<details><summary>${this.t('quickGuide'+topic)}</summary><p>${this.t('quickGuide'+topic+'Text')}</p></details>`).join('')}</div></section>`;
    }
    referencesHTML() {
        const links = [['sourceClinical2023','https://www.who.int/publications/i/item/9789240082830'],['sourceClinical2026','https://www.who.int/publications/i/item/9789240122840'],['sourceWHO','https://www.who.int/tools/child-growth-standards/standards'],['sourceAnthro','https://www.who.int/toolkits/child-growth-standards/software'],['sourceClassification','https://www.who.int/data/nutrition/nlis/info/malnutrition-in-children/'],['sourceCode','https://github.com/WorldHealthOrganization/anthro/tree/'+this.engine.data.sourceCommit+'/data-raw/growthstandards'],['sourceLicense','data/LICENSE-anthro.txt'],['sourceWHO2007','https://www.who.int/tools/growth-reference-data-for-5to19-years'],['sourceLicense2007','data/LICENSE-anthroplus.txt'],['sourceCDC','https://www.cdc.gov/growthcharts/cdc-data-files.htm'],['sourceCDC2022','https://www.cdc.gov/growthcharts/extended-bmi-data-files.htm'],['sourceIntergrowth','https://intergrowth21.com/tools-resources/postnatal-growth-preterm-infants'],['sourceIntergrowthUse','https://globalhealthtrainingcentre.tghn.org/preterm-infant-feeding-and-growth-monitoring-implementation-intergrowth-21st-protocol/faqs/'],['sourceIntergrowthCode','https://github.com/ropensci/gigs/blob/fb58fe6596d4b289d5362c5efe00f882984d3186/R/ig_png.R']];
        const sourceGroups=[[['referenceCare',links.slice(0,2)],['referencePreterm',links.slice(11)],['referenceCDC',links.slice(9,11)]],[['referenceWHO',links.slice(2,9)]]];
        const helpCard=([title,text])=>`<section class="card"><h2>${this.t(title)}</h2><p>${this.t(text)}</p></section>`;
        return `<div class="reference-grid">${this.quickGuideHTML()}<section class="card full"><span class="eyebrow">OMS / WHO · 2006 / 2007 · CDC 2000 / 2022 · INTERGROWTH</span><h2>${this.t('references')}</h2><div class="source-groups">${sourceGroups.map(column=>`<div class="source-column">${column.map(([title,items])=>`<section class="source-group"><h3>${this.t(title)}</h3><ul class="source-links">${items.map(([k,url])=>`<li><a href="${url}" target="_blank" rel="noopener noreferrer">${this.t(k)} <span aria-hidden="true">↗</span></a></li>`).join('')}</ul></section>`).join('')}</div>`).join('')}</div><details class="reference-integrity"><summary>${this.t('referenceBoth')}</summary><p class="meta">${this.esc(this.manifest.referenceVersion)}<br>SHA-256 : ${this.manifest.sha256}</p>${this.olderManifest?`<p class="meta">${this.esc(this.olderManifest.referenceVersion)}<br>SHA-256 : ${this.olderManifest.sha256}</p>`:''}${this.cdcManifest?`<p class="meta">${this.esc(this.cdcManifest.referenceVersion)}<br>SHA-256 : ${this.cdcManifest.sha256}</p>`:''}<p class="meta">${this.esc(PretermUI.reference)} · ${this.esc(PretermUI.version)}</p></details></section><div class="reference-help-column">${[['scope','scopeText'],['measurementHelp','measurementHelpText'],['validationTitle','validationText']].map(helpCard).join('')}</div><div class="reference-help-column">${[['method','methodText'],['privacyTitle','privacyText']].map(helpCard).join('')}<section class="card"><h2>${this.t('updateCurrent').replace('{version}',WorkspaceApp.version)}</h2><button class="btn" data-action="check-update" ${this.offlineRegistration?'':'disabled'}>${this.t('updateCheck')}</button></section></div></div>`;
    }
    events() {
        this.choicePopup();
        document.addEventListener('keydown',event=>{if(event.key==='Escape'){const menu=document.querySelector('.export-menu[open]');if(menu){event.preventDefault();menu.removeAttribute('open');menu.querySelector('summary')?.focus();return;}}if(this.activeInfo&&event.key==='Escape'){event.preventDefault();this.closeInfo(true);return;}this.choiceKey(event);});
        document.addEventListener('pointerdown',event=>{const menu=document.querySelector('.export-menu[open]');if(menu&&!menu.contains(event.target))menu.removeAttribute('open');if(this.activeChoice&&!document.getElementById('choice-popup')?.contains(event.target)&&!document.getElementById(this.activeChoice.buttonId)?.contains(event.target))this.closeChoice();if(this.activeInfo&&!document.getElementById('info-popup')?.contains(event.target)&&!document.getElementById(this.activeInfo.opener)?.contains(event.target))this.closeInfo();});
        window.addEventListener('resize',()=>{this.closeChoice();this.closeInfo();if(window.innerWidth<=680){const review=document.querySelector('#batch-view-quality .quality-review');if(review)review.open=true;}});
        window.addEventListener('scroll',event=>{if(this.activeChoice&&!document.getElementById('choice-popup')?.contains(event.target))this.closeChoice();if(this.activeInfo&&!document.getElementById('info-popup')?.contains(event.target))this.closeInfo();},true);
        window.addEventListener('beforeprint',()=>this.preparePrint());
        window.addEventListener('afterprint',()=>{const target=document.getElementById('batch-print');if(target)target.textContent='';});
        const header = document.getElementById('header-dialog');
        header.addEventListener('close', () => {
            if (header.open) return;
            const opener = document.getElementById(header.dataset.opener);
            opener?.setAttribute('aria-expanded','false'); opener?.focus({preventScroll:true});
        });
        header.addEventListener('keydown', event => {
            if (event.key !== 'Tab') return;
            const buttons = [...header.querySelectorAll('button:not(:disabled)')];
            const first = buttons[0], last = buttons.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        });
        header.addEventListener('click', event => {
            if (event.target !== header) return;
            const r = header.getBoundingClientRect();
            if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) header.close();
        });
        const floatingViewportChanged=()=>{
            if(innerWidth>680&&header.open&&(header.classList.contains('mobile-actions-dialog')||header.classList.contains('mobile-navigation-dialog')))header.close();
            this.layoutFloatingButton();
            if(header.open&&header.classList.contains('mobile-navigation-dialog'))this.positionFloatingMenu(header);
        };
        window.addEventListener('resize',floatingViewportChanged);
        window.visualViewport?.addEventListener('resize',floatingViewportChanged);
        window.visualViewport?.addEventListener('scroll',floatingViewportChanged);
        document.getElementById('workspace-dialog').addEventListener('cancel',event=>{if(this.batchCorrection?.busy)event.preventDefault();});
        document.getElementById('workspace-dialog').addEventListener('keydown',event=>this.workspaceDialogKey(event));
        document.getElementById('workspace-dialog').addEventListener('close',()=>this.workspaceDialogClosed());
        document.getElementById('app-root').addEventListener('submit', async event => {
            if(event.target.closest?.('#collaboration-dialog'))return;
            if(header.open&&header.classList.contains('mobile-actions-dialog'))header.close();
            event.preventDefault(); this.readForms();
            try {
                if (event.target.id === 'single-form') {
                    if(FentonUI?.isFentonProfile(this.state.draft.growthProfile)){await this.submitFentonSingle();return;}
                    this.invalidateFentonPending();
                    this.state.single = WorkspaceApp.retainCalculation(this.state.single,this.engine.calculate(this.state.draft)); this.state.draft.visitId = this.state.single.child.visitId; this.state.stale = false; await this.saveImmediate('calculated'); this.singleEditing=false;this.singleView='summary'; this.render('results-title');
                }
                else if (event.target.id === 'batch-form') {
                    if(this.csvBusy||this.csvReading||this.batchComputing)return;
                    const child = FentonUI?.isFentonProfile(this.state.batchDraft.growthProfile) ? FentonUI.normalizeChild(this.state.batchDraft) : GrowthEngine.normalize(this.state.batchDraft);
                    if (this.state.batch.length >= CSVManager.batchSize) throw new Error('batchLimit');
                    if(child.growthProfile==='intergrowth'&&((child.weight!==''&&child.weight!=null&&child.oedema!=='n')||(child.height!==''&&child.height!=null&&child.position!=='L')))this.toast('intergrowthPartialWarning',true);
                    this.state.batch.push({ child, result: null }); this.batchPage=Math.floor((this.state.batch.length-1)/8);this.batchPane='entry';this.batchSearch='';this.batchFilter='all';this.state.batchDraft = this.emptyDraft(); await this.saveImmediate('automatic'); this.render('batch-caseId');
                }
            } catch (error) { this.formError(event.target.id.startsWith('batch') ? 'batch' : 'single',error); }
        });
        document.getElementById('app-root').addEventListener('keydown',event=>{
            if(!event.target.matches?.('[data-inline-input]')||event.isComposing)return;
            if(event.key==='Enter'){event.preventDefault();this.saveBatchInline();}
            else if(event.key==='Escape'){event.preventDefault();this.cancelBatchInline();}
        });
        document.getElementById('app-root').addEventListener('input', event => {
            if(event.target.closest?.('#collaboration-dialog'))return;
            if(event.target.matches?.('[data-inline-input]')){if(this.batchInlineEdit&&!this.batchInlineEdit.busy)this.batchInlineEdit.value=WorkspaceApp.readCalendarInput(event.target);return;}
            if(event.target.id==='batch-search'){if(this.batchInlineEdit&&this.batchInlineEdit.workspace===this.state){event.target.value=this.batchSearch||'';return;}this.batchSearch=event.target.value;this.batchPage=0;this.refreshBatchBrowser();return;}
            if (event.target.id === 'history-search') { this.search = event.target.value; this.historyPage = 0; this.renderHistoryList(); return; }
            const displayOnly=['weightUnit','heightUnit'].includes(event.target.name)&&this.changeMeasureUnit(event.target);
            if (event.target.closest('#single-form,#batch-form') || event.target.id === 'paste-data') {
                const fForm=event.target.closest('#single-form,#batch-form');
                if(fForm&&FentonUI?.isFentonProfile(fForm.elements.namedItem('growthProfile')?.value)){
                    if(['gestationalAgeWeeks','gestationalAgeDays'].includes(event.target.name)){
                        const pmaEl=fForm.elements.namedItem('postmenstrualDays');if(pmaEl)pmaEl.value='';
                    }else if(event.target.name==='postmenstrualDays'){
                        const wEl=fForm.elements.namedItem('gestationalAgeWeeks'),dEl=fForm.elements.namedItem('gestationalAgeDays');
                        if(wEl)wEl.value='';if(dEl)dEl.value='';
                    }
                }
                this.readForms();
                if(!displayOnly&&event.target.closest('#single-form')&&this.state.single)this.updateDraftStaleness();
                this.scheduleSave();
            }
        });
        document.addEventListener('change', event => {
            if(!event.target.matches?.('[data-calendar-native]')||!WorkspaceApp.validCalendarInput(event.target.value))return;
            const text=event.target.closest('.calendar-control').querySelector('[data-calendar-date]');
            text.value=WorkspaceApp.displayCalendarInput(event.target.value,text.dataset.calendarDate);
            text.dispatchEvent(new Event('input',{bubbles:true}));
            text.dispatchEvent(new Event('change',{bubbles:true}));
        });
        document.getElementById('app-root').addEventListener('change', async event => {
            if(event.target.closest?.('#collaboration-dialog'))return;
            if(event.target.dataset?.datePreference){const key=event.target.dataset.datePreference,value=event.target.value;if((key==='dateFormat'&&['auto','dmy','mdy','iso'].includes(value))||(key==='timeZone'&&DateUI.validTimeZone(value))){this.readForms();this.prefs[key]=value;this.persistPreferences();this.render(key+'-button');}return;}
            if(event.target.id==='batch-select-all'||event.target.dataset?.batchSelect!==undefined){this.toggleBatchSelection(event.target);return;}
            if(event.target.matches?.('[data-inline-input]')){if(this.batchInlineEdit&&!this.batchInlineEdit.busy)this.batchInlineEdit.value=WorkspaceApp.readCalendarInput(event.target);return;}
            if(event.target.dataset?.batchUnit){
                const key=event.target.dataset.batchUnit,unit=event.target.value,id=event.target.id;
                if(this.batchInlineEdit&&this.batchInlineEdit.workspace===this.state){event.target.value=this.batchUnit(key);this.toast('batchInlineFinish',true);return;}
                if(key==='weight'&&['g','kg'].includes(unit))this.batchWeightUnit=unit;
                if(key==='height'&&['cm','m'].includes(unit))this.batchHeightUnit=unit;
                this.refreshBatchBrowser();document.getElementById(id)?.focus();return;
            }
            if(event.target.id==='batch-mobile-filter'){
                if(this.batchInlineEdit&&this.batchInlineEdit.workspace===this.state){this.syncBatchKpis();return;}
                this.setBatchKpiFilter(event.target.value,false);return;
            }
            if(event.target.id==='quality-mobile-filter'){
                const value=event.target.value;if(value&&!QualityUI.codes.includes(value))return;
                this.qualityFilter=value;this.qualityPage=0;this.renderQuality();document.getElementById('quality-mobile-filter')?.focus({preventScroll:true});return;
            }
            if(event.target.id==='history-filter'){this.historyFilter=event.target.value;this.historyPage=0;this.renderHistoryList();return;}

            if(event.target.name==='fentonAgeFormat'){WorkspaceApp.syncFentonAgeFields(event.target.closest('form'));this.invalidateFentonPending();this.readForms();this.scheduleSave();}
            else if (event.target.name === 'ageMode') {
                const form = event.target.closest('form'); form.querySelectorAll('[data-age]').forEach(div => { div.hidden = div.dataset.age !== event.target.value; });
                const prefix=form.id==='single-form'?'single':'batch';this.readForms();const draft=prefix==='single'?this.state.draft:this.state.batchDraft;
                if(draft.growthProfile==='intergrowth'){this.state[prefix==='single'?'draft':'batchDraft']=WorkspaceApp.draftForAgeMode(draft,draft.ageMode);this.render(prefix+'-ageMode');}
                this.scheduleSave();
            } else if (['single-fentonMode','batch-fentonMode'].includes(event.target.id)) {
                const form=event.target.closest('form'),prefix=form.id==='single-form'?'single':'batch',key=prefix==='single'?'draft':'batchDraft';
                if(!FentonUI?.isFentonProfile(form.dataset.entryProfile)||!WorkspaceApp.fentonModeChoices().some(([id])=>id===event.target.value))return;
                this.invalidateFentonPending();this.readForms();
                this.state[key]=WorkspaceApp.draftForProfile({...this.state[key],growthProfile:form.dataset.entryProfile},event.target.value);
                if(prefix==='single'&&this.state.single)this.updateDraftStaleness();
                this.renderEntryProfile(prefix,prefix+'-fentonMode-picker');this.scheduleSave();
            } else if (event.target.name === 'growthProfile') {
                this.invalidateFentonPending();
                this.readForms();const form=event.target.closest('form'),prefix=form.id==='single-form'?'single':'batch';
                const key=prefix==='single'?'draft':'batchDraft';
                this.state[key]=WorkspaceApp.draftForProfile({...this.state[key],growthProfile:form.dataset.entryProfile},event.target.value);
                this.renderEntryProfile(prefix,prefix+'-growthProfile-picker');this.scheduleSave();
            } else if (event.target.name === 'careProtocol') {
                this.readForms();const prefix=event.target.closest('form').id==='single-form'?'single':'batch';
                const draft=prefix==='single'?this.state.draft:this.state.batchDraft;
                if(WorkspaceApp.careConflict(draft.growthProfile,draft.careProtocol)){this.toast('pcimaProfileRequired',true);}
                this.renderEntryProfile(prefix,prefix+'-careProtocol-picker');this.scheduleSave();
            } else if (event.target.id === 'backup-file') {
                const file = event.target.files[0]; if (file) await this.previewImport(file); event.target.value = '';
            } else if (event.target.id === 'csv-file') {
                const file = event.target.files[0]; if (file) await this.readCSVFile(file); event.target.value = '';
            }
        });
        document.addEventListener('click', event => {
            const calendar=event.target.closest('[data-calendar-open]');
            if(calendar){this.openCalendar(calendar);return;}
            const button = event.target.closest('[data-action]'); if (!button) return;
            event.preventDefault(); this.actionWithFeedback(button.dataset.action,button).catch(error => this.toast(error.message,true));
        });
    }
    workspaceDialogKey(event) {
        const dialog=document.getElementById('workspace-dialog');
        if(event.key!=='Tab'||event.defaultPrevented||!dialog.open)return;
        const controls=[...dialog.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex]')].filter(e=>e.tabIndex>=0&&!e.disabled&&e.getClientRects().length&&!e.closest('[inert]'));
        if(!controls.length){event.preventDefault();return;}
        const first=controls[0],last=controls.at(-1),active=document.activeElement;
        if(event.shiftKey&&active===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&active===last){event.preventDefault();first.focus();}
    }
    workspaceDialogClosed() {
        // Native close events are queued: a dialog may already have been reopened.
        if(document.getElementById('workspace-dialog').open)return;
        this.batchCorrection=null;
        document.querySelectorAll('#workspace-dialog input[type="password"]').forEach(input=>{input.value='';});
        this.encryptedPending=null;this.previewRequest=(this.previewRequest||0)+1;this.importRequest=(this.importRequest||0)+1;
        this.previewedVersion=null;this.stagePreviewSession=null;
        if(this.preparedImport?.format==='stream'){this.transfers().release(this.preparedImport);this.preparedImport=null;}
    }
    changeMeasureUnit(select) {
        const form=select.closest('form');if(!form)return;
        const draft=form.id==='correction-form'?this.batchCorrection?.draft:this.state[form.id==='single-form'?'draft':'batchDraft'];
        if(!draft)return;const key=select.name==='weightUnit'?'weight':'height',old=draft[select.name]||(key==='weight'?'g':'cm'),next=select.value;
        const input=form.querySelector('[name="'+key+'"]');if(!input)return false;
        const allowed=key==='weight'?['g','kg']:['cm','m'];
        if(!allowed.includes(old)||!allowed.includes(next))return false;
        if(old===next||!input.value.trim())return true;
        try{
            const places=u=>u==='kg'?3:u==='m'?2:0,amount=ClinicalEngine.decimal(input.value,'measureUnitInvalid');
            const converted=ClinicalEngine.shiftDecimal(amount,places(old)-places(next));
            if(!Number.isFinite(converted)||ClinicalEngine.shiftDecimal(amount,places(old))!==ClinicalEngine.shiftDecimal(converted,places(next)))return false;
            input.value=String(converted);
            return true;
        }catch(_){return false;/* Keep invalid text for explicit validation. */}
    }
    readForms() {
        for (const prefix of ['single','batch']) {
            const form = document.getElementById(prefix+'-form'); if (!form || form.closest?.('[hidden]')) continue;
            const key = prefix === 'single' ? 'draft' : 'batchDraft';
            this.state[key] = {...this.state[key],...WorkspaceApp.readFormFields(form)};
            if(this.state[key].growthProfile==='intergrowth'&&this.state[key].ageMode!=='pma')this.state[key].postmenstrualDays='';
            WorkspaceApp.syncEntryScope(form,this.state[key]);
        }
        const paste = document.getElementById('paste-data'); if (paste && !this.csvBusy && !this.csvReading) this.state.paste = paste.value;
        this.state.mode = this.page === 'batch' ? 'batch' : this.page === 'single' ? 'single' : this.state.mode;
    }
    updateDraftStaleness(){
        const baseline=this.singleEditBaseline;
        this.state.stale=baseline?.entry!==this.state.single||baseline.signature!==DraftHistoryUI.signature({draft:this.state.draft});
        const target=document.getElementById('single-results'),existing=target?.querySelector('[data-stale-notice]');
        if(!this.state.stale){existing?.remove();return;}
        if(target&&!existing){
            const notice=document.createElement('p');notice.className='notice warn';notice.setAttribute('role','status');notice.setAttribute('data-stale-notice','');notice.textContent=this.t('stale');
            target.querySelector('.dashboard-toolbar')?.after(notice);
        }
    }
    checkpoint(captureForm = true) {
        if (captureForm) this.readForms();
        try { this.history.checkpoint(this.state); return true; } catch (error) { this.saveState = 'unsaved'; this.updateSaveStatus(); return false; }
    }
    persistDraft(){
        if(!this.checkpoint())return this.queueSave();
        this.saveState=HistoryManager.hasWork(this.state)?'saved':'ready';
        this.updateSaveStatus();
    }
    scheduleSave() {
        this.saveRevision=(this.saveRevision||0)+1;
        clearTimeout(this.saveTimer);
        if(this.checkpoint()){this.saveState=HistoryManager.hasWork(this.state)?'saved':'ready';this.updateSaveStatus();}
        else this.saveTimer=setTimeout(()=>this.persistDraft(),800);
    }
    static retainCalculation(previous,calculated){
        if(!previous?.result||previous.result.imported||previous.child.visitId!==calculated.child.visitId)return calculated;
        const comparable=entry=>{
            const {id,createdAt,...draft}=entry.child;
            const {id:resultId,childId,calculatedAt,...result}=entry.result;
            return DraftHistoryUI.signature({draft,result});
        };
        return comparable(previous)===comparable(calculated)?previous:calculated;
    }
    queueSave(reason='automatic',force=false) {
        const source=this.state,revision=this.saveRevision||0,request=this.saveRequest=(this.saveRequest||0)+1;
        const workspace = HistoryManager.clone(this.state),history=this.history;
        const current=()=>this.history===history&&this.state===source&&this.saveRequest===request&&(this.saveRevision||0)===revision;
        this.saveState='saving';this.updateSaveStatus();
        this.saving = this.saving.catch(()=>{}).then(async()=>{
            try { const snapshot=await history.save(workspace,reason,force); if(current()){this.saveState=HistoryManager.hasWork(workspace)?'saved':'ready';this.updateSaveStatus();} return snapshot; }
            catch (error) { if(current()){this.saveState='unsaved';this.updateSaveStatus();}throw error; }
        });
        // The caller can await a durable save; background failures are visible and handled.
        this.saving.catch(error=>console.warn('Local save failed',error));
        return this.saving;
    }
    async saveImmediate(reason='automatic',force=false) { clearTimeout(this.saveTimer); this.checkpoint(false); return this.queueSave(reason,force); }
    updateSaveStatus() { document.querySelectorAll('[data-save-state]').forEach(el=>{ el.textContent=this.t(this.saveState==='saved'?'savedShort':this.saveState);el.title=this.t(this.saveState);el.setAttribute('aria-label',this.t(this.saveState)); el.classList.toggle('error',this.saveState==='unsaved'); }); }
    formError(prefix,error) {
        const el=document.getElementById(prefix+'-error');if(el){el.hidden=true;el.textContent='';}
        const key=WorkspaceApp.errorKey(error);
        const field={fentonWeightInvalid:'weight',weightInvalid:'weight',fentonHeadInvalid:'headCircumference',fentonHeightInvalid:'height',heightInvalid:'height',fentonSexInvalid:'gender',fentonDaysRequired:'gestationalAgeDays',intergrowthBirthAgeInvalid:'gestationalAgeDays',fentonGaMissing:'postmenstrualDays',fentonBirthDomain:'postmenstrualDays',fentonGrowthDomain:'postmenstrualDays'}[key];
        if(typeof field==='string'){
            const form=document.getElementById(prefix+'-form');
            const candidates=[field,...(field==='postmenstrualDays'?['gestationalAgeWeeks']:field==='gestationalAgeDays'?['gestationalAgeWeeks']:[])];
            const inputs=candidates.map(k=>form?.querySelector?.('#'+prefix+'-'+k+'-picker')||form?.elements?.namedItem?.(k)).filter(e=>e&&!e.disabled&&e.getClientRects?.().length);
            const target=inputs.find(e=>!e.value)||inputs[0];
            if(target){target.setAttribute('aria-invalid','true');target.focus();const clear=()=>{target.removeAttribute('aria-invalid');globalThis.ZScoreNotices?.clear?.('validation-'+prefix);};target.addEventListener('input',clear,{once:true});target.addEventListener('change',clear,{once:true});}
        }
        this.toast(error,true,'validation-'+prefix);
    }
    syncImportNotice() {
        const result=this.page==='single'?this.state.single?.result:null;
        if(!result?.imported){clearTimeout(this.importNoticeTimer);this.importNoticeResult=null;this.importNoticeOpen=false;}
        else if(this.importNoticeResult!==result){
            clearTimeout(this.importNoticeTimer);this.importNoticeResult=result;this.importNoticeOpen=true;
            this.importNoticeTimer=setTimeout(()=>this.dismissImportNotice(),7000);
        }
        this.updateImportNotice();
    }
    updateImportNotice() {
        const notice=document.getElementById('import-toast');if(!notice)return;
        notice.hidden=!this.importNoticeOpen;
        notice.querySelector('[data-import-notice-text]').textContent=this.t('importedResult');
        notice.querySelector('button').title=this.t('close');
    }
    dismissImportNotice() {
        clearTimeout(this.importNoticeTimer);this.importNoticeOpen=false;
        const notice=document.getElementById('import-toast');
        if(notice?.contains(document.activeElement))document.getElementById('results-title')?.focus({preventScroll:true});
        this.updateImportNotice();
    }
    updateToast(){globalThis.ZScoreNotices?.refresh();}
    toast(errorOrKey,error=false,scope='app') {
        // FentonWire errors carry a stable code plus a diagnostic suffix; never expose raw diagnostics.
        const key=WorkspaceApp.errorKey(errorOrKey),message=this.t(key);
        const center=globalThis.ZScoreNotices;
        if(key==='pdfReady'||key==='pdfUnavailable'||key==='pdfInvalid'||key==='batchChartPartial'||key==='fentonNoChart')center?.clear?.('pdf-progress');
        center?.push(message===key||key==='error'?this.t('operationFailed'):message,{kind:error?'error':'info',scope:key==='pdfPreparing'?'pdf-progress':scope});
    }
    ensureCollaborationPanel(){
        if(!globalThis.CollaborationAccountPanel||!globalThis.supabase?.createClient||!globalThis.CollaborationClient)return;
        const dialog=document.getElementById('collaboration-dialog');if(!dialog)return;
            this.accountPanel??=new globalThis.CollaborationAccountPanel(dialog,Object.freeze({
                empty:()=>({...this.emptyDraft('who'),careProtocol:''}),
                form:d=>WorkspaceApp.collaborationFragment(this.formHTML('collab-entry',d)),
                read:f=>WorkspaceApp.readFormFields(f),
                syncEntryScope:(f,d)=>WorkspaceApp.syncEntryScope(f,d),
                errorKey:e=>WorkspaceApp.errorKey(e),
                syncFentonAgeFields:f=>WorkspaceApp.syncFentonAgeFields(f),
                openCalendar:b=>this.openCalendar(b),
                calendarValue:(value,format)=>WorkspaceApp.validCalendarInput(value)?WorkspaceApp.displayCalendarInput(value,format):null,
                profile:(d,p)=>WorkspaceApp.draftForProfile(d,p),
                age:(d,m)=>WorkspaceApp.draftForAgeMode(d,m),
                decimal:v=>ClinicalEngine.decimal(v,'measureUnitInvalid'),
                convert:(v,places)=>ClinicalEngine.shiftDecimal(v,places),
                project:d=>window.CollaborationObservation.project(d,ClinicalEngine),
                personalSelection:offset=>{
                    const state=this.state,storage=this.storage,includeSingle=!this.singleEditing&&!state.stale;
                    if(!this.engine||ReleaseGuard.failed||storage.scope?.kind!=='personal')throw Error('referenceInvalid');
                    return window.CollaborationObservation.personalTransferSelection(storage.scope,state,offset,()=>this.state===state&&this.storage===storage&&storage.scope.kind==='personal'&&!ReleaseGuard.failed,ClinicalEngine,includeSingle);
                },
                calculate:o=>{if(!this.engine||ReleaseGuard.failed)throw Error('referenceInvalid');return this.engine.calculate(o);},
                calculateFenton:async(raw,obs)=>{
                    if(!FentonUI?.isEnabled()||!window.CollaborationObservation?.COLLAB_FENTON_ENABLED)throw Error('fenton_shared_unsupported');
                    const child=FentonUI.normalizeChild({...obs,weightUnit:'g',heightUnit:'cm',id:raw?.id||'collab',visitId:raw?.visitId||'collab'});
                    const rec=await FentonUI.calculateSingle(child,{language:this.prefs.language,explicit:true});
                    const projected=window.CollaborationObservation.projectFenton(obs,rec,ClinicalEngine);
                    return Object.freeze({entry:{child,result:FentonUI.toEntryResult(child,rec)},provenance:projected.provenance});
                },
                fentonResultEntry:(obs,stored)=>{
                    if(!FentonUI||!stored?.result_payload)throw Error('invalid_response');
                    const child=FentonUI.normalizeChild({...obs,weightUnit:'g',heightUnit:'cm',id:stored.contribution_id||'collab',visitId:stored.contribution_id||'collab'},{legacyRead:true});
                    const rec={...stored.result_payload,referenceFamily:'FENTON2025',referenceVersion:stored.reference_version||'Fenton 2025',fentonMode:stored.fenton_mode,apiVersion:stored.api_version,source:stored.source||'fenton-official-api',status:stored.status,gaDays:stored.ga_days,observationId:stored.contribution_id,visitId:stored.contribution_id,recalculateLocally:false,nutrition:null};
                    return {child,result:FentonUI.toEntryResult(child,rec)};
                },
                proof:async(o,entry)=>{
                    if(!this.engine||ReleaseGuard.failed)throw Error('referenceInvalid');
                    const evidence=window.CollaborationObservation;
                    const data=Object.fromEntries(evidence.evidenceData.map(path=>[path,this.collaborationReferenceHashes?.[path]]));
                    const scripts=Object.fromEntries(evidence.evidenceScripts.map(path=>{
                        const nodes=Array.from(document.querySelectorAll('script[src]')).filter(node=>node.getAttribute('src')===path);
                        if(nodes.length!==1||!ReleaseGuard.isReleaseResource(nodes[0]))throw Error('releaseInvalid');
                        return [path,nodes[0].getAttribute('integrity')];
                    }));
                    const serialized=evidence.snapshot(o,entry.result,{appVersion:WorkspaceApp.version,data,scripts});
                    return Object.freeze({serialized,digest:await evidence.digest(serialized)});
                },
                result:e=>WorkspaceApp.collaborationFragment(this.resultsHTML(e,false,true)),
                label:k=>this.t(k)
            }));
        return this.accountPanel;
    }
    syncCollaborationAvatar(){
        const phase=this.accountPanel?.sessionStatus||'signed_out';
        for(const button of document.querySelectorAll?.('.collab-avatar')||[])button.dataset.session=phase;
    }
    openCollaborationPage(button){
        this.invalidateFentonPending();
        if(!this.ensureCollaborationPanel())return;
        button?.closest?.('dialog')?.close();
        if(this.page==='collaboration'&&(button?.dataset.page==='collaboration'||button?.dataset.value==='collaboration')&&this.accountPanel.reopenOrganizationList())return;
        if(this.page!=='collaboration'){this.page='collaboration';this.render('main');}
        const host=document.getElementById('collaboration-page');
        this.accountPanel.open(this.prefs.language,document.getElementById('collaboration-entry-button'),host);
    }
    async actionWithFeedback(action,button){
        // Do not disable or replace inputs: individual operations own their write guards.
        // A short delay avoids a loading flash on synchronous/local pagination.
        const previous=button.getAttribute('aria-busy'),token={};this.actionFeedback??=new WeakMap();this.actionFeedback.set(button,token);
        const timer=setTimeout(()=>{if(button.isConnected&&this.actionFeedback.get(button)===token){button.setAttribute('aria-busy','true');button.classList.add('zs-action-pending');}},120);
        try{return await this.action(action,button);}
        finally{clearTimeout(timer);if(this.actionFeedback.get(button)===token){this.actionFeedback.delete(button);button.classList.remove('zs-action-pending');if(previous===null)button.removeAttribute('aria-busy');else button.setAttribute('aria-busy',previous);}}
    }
    async action(action,button) {
        if(action==='mass-csv-export'){await this.massCSVExport(button);return;}
        if(action==='mass-csv-backup-save'){await this.massCSVBackupSave(button);return;}
        if(action.startsWith('mass-csv')){await this.massCSVAction(action,button);return;}
        if(action==='start-context-tour'){this.startContextTour();return;}
        if(this.batchDeleting||this.batchInlineEdit?.busy)return;
        if(action==='batch-inline-open'){this.openBatchInline(Number(button.dataset.index),button.dataset.field);return;}
        if(action==='batch-inline-save'){await this.saveBatchInline();return;}
        if(action==='batch-inline-cancel'){this.cancelBatchInline();return;}
        if(this.batchInlineEdit&&this.batchInlineEdit.workspace===this.state&&this.batchInlineEdit.entry===this.state.batch[this.batchInlineEdit.index]){this.toast('batchInlineFinish',true);return;}
        if(action==='batch-kpi-filter'){if(!button.disabled)this.setBatchKpiFilter(button.dataset.value);return;}
        this.readForms();
        if(action==='collaboration-root'){const kind=button.dataset.kind;if(this.page!=='collaboration')this.openCollaborationPage(button);if(this.page==='collaboration'&&this.ensureCollaborationPanel()&&await this.accountPanel.selectNavigationRoot(kind))button.closest('dialog')?.close();return;}
        if(action==='collaboration-mobile-toggle'){const sub=document.getElementById('collab-mobile-roots');if(sub){sub.hidden=!sub.hidden;button.setAttribute('aria-expanded',String(!sub.hidden));button.textContent=this.t(sub.hidden?'expandMenu':'collapseMenu')+' '+this.t('collaboration');}return;}
        if(action==='collaboration-nav-toggle'){if(this.prefs.navCollapsed)return;const sub=document.getElementById('collab-global-subnav');if(sub){this.collabNavCollapsed=!sub.hidden;sub.hidden=this.collabNavCollapsed;button.setAttribute('aria-expanded',String(!sub.hidden));button.setAttribute('aria-label',this.t(sub.hidden?'expandMenu':'collapseMenu')+' '+this.t('collaboration'));}return;}
        if(action==='collaboration-account'||action==='page'&&button.dataset.page==='collaboration'||action==='header-page'&&button.dataset.value==='collaboration'){
            this.openCollaborationPage(button);return;
        }
        if(this.page==='collaboration'&&['page','header-page'].includes(action)){if(this.accountPanel&&!await this.accountPanel.leavePage())return;this.collabNavCollapsed=true;}
        if(action==='batch-delete-row'||action==='batch-delete-selected'){await this.deleteBatchRows(action==='batch-delete-row'?[Number(button.dataset.index)]:[...this.batchSelectionSet()]);return;}
        button.closest?.('.mobile-actions-dialog')?.close();
        if(['new','page'].includes(action))button.closest?.('.mobile-navigation-dialog')?.close();
        if(action==='workspace-view')this.selectWorkspaceView(button.dataset.scope,button.dataset.view);
        else if(action==='dismiss-import-notice')this.dismissImportNotice();
        else if(action==='dismiss-update'){this.dismissedUpdateKey=this.updateNoticeState().key;this.updateUpdateStatus();}
        else if(action==='toggle-sidebar'){this.prefs.navCollapsed=!this.prefs.navCollapsed;this.persistPreferences();this.applyPreferences();this.render('sidebar-button');}
        else if(action==='open-select')this.openChoice(button.id,'field',button.dataset.select);
        else if(action==='choice-value')this.chooseValue(button.dataset.value);
        else if(action==='clear-unsupported-skinfolds'){
            const prefix=button.dataset.prefix;
            if(!['single','batch'].includes(prefix))return;
            const key=prefix==='single'?'draft':'batchDraft';
            if(this.state[key]?.growthProfile!=='intergrowth')return;
            for(const field of ['tricepsSkinfold','subscapularSkinfold'])this.state[key][field]='';
            this.render(prefix+'-growthProfile-picker');this.scheduleSave();
        }
        else if(action==='show-info')this.showInfo(button.dataset.info,button.id);
        else if(action==='close-info')this.closeInfo(true);
        else if(action==='toggle-csv'){
            const open=button.getAttribute('aria-expanded')!=='true';
            button.setAttribute('aria-expanded',String(open));
            for(const id of ['csv-tools-body','csv-heading-actions'])document.getElementById(id).hidden=!open;
        }
        else if(action==='batch-page'){const page=Number(button.dataset.page);if(Number.isInteger(page)){this.batchPage=page;if(document.getElementById('batch-browser-live')){this.refreshBatchBrowser();this.focusPagination('batch-page');}else this.render('batch-results-title');}}
        else if(action==='mobile-actions')this.openMobileActions();
        else if(action==='header-panel')this.openHeaderPanel(button.dataset.kind);
        else if(action==='close-header')document.getElementById('header-dialog').close();
        else if(action==='set-preference')this.setPreference(button.dataset.kind,button.dataset.value);
        else if(action==='header-page'){
            if(!['single','batch','history','references','collaboration','settings'].includes(button.dataset.value))return;
            this.invalidateFentonPending();
            const d=document.getElementById('header-dialog');d.dataset.opener='';d.close();
            if(button.dataset.value==='history'){await this.openHistoryPage('backup');return;}this.page=button.dataset.value;this.render('main');
        }
        else if(action==='apply-update')await this.applyUpdate();
        else if(action==='install-app')await this.installApp();
        else if(action==='check-update')await this.checkUpdate();
        else if(action==='capacity-refresh')await this.refreshCapacity();
        else if(action==='stage-refresh')await this.refreshStages();
        else if(action==='stage-previous'||action==='stage-next'){this.stagePage=(this.stagePage||0)+(action==='stage-next'?1:-1);await this.refreshStages();}
        else if(action==='stage-local-copy')await this.createLocalCopy();
        else if(action==='stage-review')await this.reviewStage(button.dataset.name);
        else if(action==='stage-preview-session')await this.previewStageVersion(Number(button.dataset.seq));
        else if(action==='stage-detail-previous'||action==='stage-detail-next'){this.stagePreviewPage+=(action==='stage-detail-next'?1:-1);this.renderStagePreview();this.focusPagination('stage-detail-page');}
        else if(action==='stage-detail-page'){const page=Number(button.dataset.page);if(Number.isInteger(page)&&page>=0){this.stagePreviewPage=page;this.renderStagePreview();this.focusPagination('stage-detail-page');}}
        else if(action==='stage-back'&&this.preparedImport)this.showImportPreview(this.preparedImport,this.importOverview.name,this.importOverview.duplicate);
        else if(action==='page'){ if(button.dataset.page==='history'){await this.openHistoryPage(button.dataset.historyPane==='versions'?'versions':'backup');return;}this.invalidateFentonPending();this.page=button.dataset.page;this.render();document.getElementById('main').focus({preventScroll:true}); }
        else if(action==='edit-measures'||action==='show-results'){
            this.singleEditing=action==='edit-measures';
            if(this.singleEditing&&!this.state.stale&&this.state.single)this.singleEditBaseline={entry:this.state.single,signature:DraftHistoryUI.signature({draft:this.state.draft})};
            this.render(this.singleEditing?'single-caseId':'results-title');
        }
        else if(action==='save'){ const hasWork=HistoryManager.hasWork(this.state),snapshot=await this.saveImmediate('manual',true); this.toast(!hasWork?'manualEmpty':snapshot?'manualSaved':'manualUnchanged'); if(this.page==='history'){this.sessions=await this.history.catalog();this.renderHistoryList();await this.refreshCapacity();} }
        else if(action==='new'){ this.invalidateFentonPending(); await this.saveImmediate('beforeNew'); this.state=this.emptyWorkspace();this.singleEditing=false;this.singleView='summary';this.batchPane='entry';this.batchSearch='';this.batchFilter='all';this.state.mode=this.page==='batch'?'batch':'single';this.batchPage=0; this.saveState='ready'; this.render(this.page==='batch'?'batch-caseId':'single-caseId'); }
        else if(action==='new-visit'){
            const child = this.state.single?.child;if(!child?.caseId)return;
            this.invalidateFentonPending();
            await this.saveImmediate('beforeNew');this.state=this.emptyWorkspace();this.singleEditing=false;this.singleView='summary';
            Object.assign(this.state.draft,{caseId:child.caseId,name:child.name,gender:child.gender,birthDate:child.birthDate || '',ageMode:child.birthDate?'dates':child.ageMode || 'months',growthProfile:child.growthProfile||'who',careProtocol:child.careProtocol||''});
            if(child.growthProfile==='intergrowth')Object.assign(this.state.draft,{gestationalAgeWeeks:child.gestationalAgeWeeks,gestationalAgeDays:child.gestationalAgeDays,postmenstrualDays:'',ageDays:''});
            if(FentonUI?.isFentonProfile(child.growthProfile))Object.assign(this.state.draft,{ageMode:'pma',birthGestationalDays:child.birthGestationalDays??child.postmenstrualDays,gestationalAgeWeeks:'',gestationalAgeDays:'',postmenstrualDays:'',ageDays:''});
            this.page='single';await this.saveImmediate('automatic');this.render('single-caseId');
        }
        else if(action==='view-case'){this.historyFilter='all';this.search=button.dataset.caseId;this.historyPage=0;await this.openHistoryPage('versions','history-search');}
        else if(action==='fenton-cancel'){this.fentonAbortController?.abort();this.toast('fentonCancelledNotice');}
        else if(action==='fenton-retry'){await this.submitFentonSingle();}
        else if(action==='fenton-chart'){await this.handleFentonChart('jpg',button);}
        else if(action==='batch-chart'){await this.openBatchChart(Number(button.dataset.index));}
        else if(action==='batch-chart-export'){this.batchReportDialog(false,true);}
        else if(action==='batch-report-confirm'){await this.confirmBatchReport();}
        else if(action==='calculate-batch'){
            if(this.batchComputing||this.csvBusy||this.csvReading)return;
            if(this.state.batch.some(e=>FentonUI?.isFentonProfile(e.child?.growthProfile))){await this.calculateMixedBatch(this.state,button);return;}
            button.disabled=true;const workspace=this.state,entries=[];this.batchComputing=true;
            try { for(let i=0;i<workspace.batch.length;i++){if(this.state!==workspace||this.page!=='batch')return;const entry=workspace.batch[i];entries.push(WorkspaceApp.retainCalculation(entry,this.engine.calculate(entry.child)));if(i%100===99)await new Promise(resolve=>setTimeout(resolve,0));}if(this.state!==workspace||this.page!=='batch')return;workspace.batch=entries;this.batchPane='results';await this.saveImmediate('calculated');this.render('batch-results-title');this.notifyBatchCalculation(entries); }
            finally {this.batchComputing=false;button.disabled=false;}
        }
        else if(action==='parse-csv') await this.addCSV(this.state.paste);
        else if(action==='csv-confirm'){
            const pending=this.pendingCSV;if(!pending||pending.workspace!==this.state||pending.epoch!==this.renderEpoch||this.page!=='batch'){this.pendingCSV=null;this.toast('csvCancelled');return;}
            const mapping={};for(const field of CSVManager.fields){const value=document.getElementById('csv-map-'+field)?.value;if(value)mapping[field]=value;}
            const options={mapping};for(const key of ['weightUnit','heightUnit','muacUnit','dateFormat','oedemaCodes'])options[key]=document.getElementById('csv-'+key).value;
            try{CSVManager.options(pending.text,options);}catch(_){this.toast('csvMappingInvalid',true);return;}
            if(pending.mass){
                if(this.massCSVOpening||this.massCSVRun)return;
                this.massCSVOpening=true;const source=pending.mass;let store;
                try{store=await PersonalCSVStage.open();if(this.pendingCSV!==pending||!document.getElementById('workspace-dialog').open)return;await this.massCSVStage(store,source.file,source.profile,source.jobId,options);}catch(e){this.massCSVError(e);}finally{store?.close();this.massCSVOpening=false;}
                return;
            }
            await this.addCSV(pending.text,options);
        }
        else if(action==='csv-template'&&FentonUI?.isFentonProfile(this.state.batchDraft.growthProfile))this.download('name,caseId,growthProfile,gestationalAgeWeeks,gestationalAgeDays,weight,height,headCircumference,gender\r\nExemple fictif,FEN-001,'+this.state.batchDraft.growthProfile+',30,3,1350,39,27,F\r\n','zscore-fenton-modele.csv','text/csv');
        else if(action==='csv-template'&&this.state.batchDraft.growthProfile==='intergrowth')this.download('name,caseId,growthProfile,ageMode,postmenstrualDays,weight,height,headCircumference,gender,position,oedema\r\nExemple fictif,PRETERM-001,intergrowth,pma,224,1600,42,29,M,L,n\r\n','zscore-intergrowth-modele.csv','text/csv');
        else if(action==='csv-template')this.download('name,caseId,ageYears,ageMonths,weight,height,gender,position,oedema,muac\r\nExemple fictif,TEST-001,1,0,8500,75,M,L,n,130\r\n','zscore-modele.csv','text/csv');
        else if(action==='quality-filter'){
            if(!QualityUI.codes.includes(button.dataset.value))return;
            this.qualityFilter=this.qualityFilter===button.dataset.value?'':button.dataset.value;this.qualityPage=0;this.renderQuality();
            document.querySelector?.('[data-action="quality-filter"][data-value="'+button.dataset.value+'"]')?.focus({preventScroll:true});
        }
        else if(action==='quality-page'||action==='quality-previous'||action==='quality-next'){
            const page=action==='quality-page'?Number(button.dataset.page):(this.qualityPage||0)+(action==='quality-next'?1:-1);
            if(Number.isInteger(page)&&page>=0){this.qualityPage=page;this.renderQuality();}
        }
        else if(action==='batch-correct')this.openBatchCorrection(Number(button.dataset.index));
        else if(action==='save-batch-correction')await this.saveBatchCorrection();
        else if(action==='quality-view'){
            const index=Number(button.dataset.index),entry=this.state.batch[index];
            if(Number.isInteger(index)&&index>=0&&entry)this.dialog('qualityRecord',`<p>${this.t('qualityRecord')} ${this.number(index+1,0)} · ${this.t('qualityReadOnly')}</p>${entry.result?this.resultsHTML(entry,false,true):this.previewDraft({...entry.child,ageTotalMonths:entry.child.ageTotalMonths??entry.child.totalAgeMonths,weightUnit:'g',heightUnit:'cm'},'batch','measurementSummary')+`<p class="notice">${this.t('pdfUncalculated')}</p>`}`,`<button class="btn" data-action="batch-correct" data-index="${index}">${this.icon('edit')}${this.t('batchCorrectionEdit')}</button>`);
        }
        else if(action==='quality-csv'||action==='analysis-csv')this.downloadQuality(action==='analysis-csv');
        else if(action==='reporting')this.reportingDialog();
        else if(action==='download-report')this.downloadReport(false);
        else if(action==='download-dhis2')this.downloadReport(true);
        else if(action==='export-summary'){const models=this.lotModels(),model=models.find(m=>m.family===(button.dataset.family||'WHO2006'))||models[0];if(model)this.download(CSVManager.summary(model),'zscore-resume-lot-'+model.family+'-'+DateUI.exportFileStamp(new Date(),this.prefs?.timeZone)+'.csv','text/csv');}
        else if(action==='csv-results'){
            const entries=this.page==='batch'?this.state.batch:this.state.single?[this.state.single]:[];
            const stamp=DateUI.exportFileStamp(new Date(),this.prefs?.timeZone);
            if(entries.some(e=>e?.result?.referenceFamily==='FENTON2025')){
                const split=CSVManager.resultsWithFenton(entries,this.prefs.language,k=>this.t(k));
                if(split.localCsv)this.download(split.localCsv,'zscore-resultats-'+stamp+'.csv','text/csv');
                if(split.fentonCsv)this.download('\uFEFF'+split.fentonCsv,'zscore-fenton-resultats-'+stamp+'.csv','text/csv');
            }else this.download(CSVManager.results(entries),'zscore-resultats-'+stamp+'.csv','text/csv');
        }
        else if(action==='print'){
            if(this.page==='single')await this.individualReportDialog(true);
            else if(this.page==='batch'&&this.state.batch.length&&!this.pdfBusy){
                this.batchReportDialog(true,false);
            }else if(this.page!=='batch')window.print();
        }
        else if(action==='export-pdf'){if(this.page==='single')await this.individualReportDialog(false);else if(button.dataset.layout==='compact')await this.exportPDF('compact');else this.batchReportDialog(false,false);}
        else if(action==='individual-report-confirm')await this.confirmIndividualReport();
        else if(action==='password-export')this.passwordDialog();
        else if(action==='confirm-encrypted-export')await this.passwordOperation(false,button);
        else if(action==='unlock-backup')await this.passwordOperation(true,button);
        else if(action==='export-backup')await this.exportBackup();
        else if(action==='history-kpi'){
            if(!['all','single','batch','imported','draft','pending','complete','mixed'].includes(button.dataset.value))return;
            this.historyFilter=(this.historyFilter||'all')===button.dataset.value?'all':button.dataset.value;this.historyPage=0;this.renderHistoryList();
            document.querySelector?.('[data-action="history-kpi"][data-value="'+button.dataset.value+'"]')?.focus({preventScroll:true});
        }
        else if(action==='history-retry')await this.openHistoryPage(this.historyPane||'versions','main');
        else if(action==='history-previous'||action==='history-next'){this.historyPage+=action==='history-next'?1:-1;this.renderHistoryList();this.focusPagination('history-page');}
        else if(action==='history-page'){const page=Number(button.dataset.page);if(Number.isInteger(page)&&page>=0){this.historyPage=page;this.renderHistoryList();this.focusPagination('history-page');}}
        else if(action==='preview')await this.previewSession(this.sessions.find(s=>s.id===button.dataset.id));
        else if(action==='preview-page'){
            const page=Number(button.dataset.page);
            if(this.previewedVersion&&Number.isInteger(page)&&page>=0){this.previewPage=page;this.renderVersionPreview(true);}
        }
        else if(action==='close-dialog'){if(this.batchCorrection?.busy)return;document.querySelectorAll('#workspace-dialog input[type="password"]').forEach(input=>{input.value='';});this.encryptedPending=null;this.pendingCSV=null;if(this.massCSVRun)this.massCSVRun.stop=true;document.getElementById('workspace-dialog').close();}
        else if(action==='restore'){const selected=this.previewedVersion||this.sessions.find(s=>s.id===button.dataset.id);if(selected?.id===button.dataset.id&&selected.metadata?.workspace)await this.restore(selected);else this.toast('historyReadFailed',true);}
        else if(action==='commit-import'){
            if(!this.preparedImport)return;button.disabled=true;
            try{await this.transfers().commit(this.preparedImport);this.preparedImport=null;document.getElementById('workspace-dialog').close();this.sessions=await this.history.catalog();this.page='history';this.historyPane='versions';this.render('main');this.toast('importDone');}
            finally{button.disabled=false;}
        }
    }
    download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type:type==='application/pdf'?type:type+';charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
    reportingDialog() {
        this.reportingEntries=HistoryManager.clone(this.state.batch);
        const period=(this.state.batch.find(e=>e.child.measurementDate)?.child.measurementDate||ClinicalEngine.today()).slice(0,7);
        this.dialog('reportTitle',`<p>${this.t('reportHelp')}</p><div class="field"><label for="report-period">${this.t('reportPeriod')}</label><input id="report-period" type="month" value="${this.esc(period)}"></div><details><summary>${this.t('reportMapping')}</summary><p>${this.t('reportMappingHelp')}</p><div class="field"><label for="report-profile">${this.t('reportMapping')}</label><textarea id="report-profile" rows="6" maxlength="20000" spellcheck="false" dir="ltr"></textarea></div></details>`,`<button class="btn" data-action="download-report">${this.t('reportGeneric')}</button><button class="btn" data-action="download-dhis2">${this.t('reportDhis2')}</button>`);
    }
    downloadReport(dhis2) {
        const period=document.getElementById('report-period').value.replace('-','');
        const report=ReportingUI.aggregate(this.reportingEntries,period);
        let output=report;
        if(dhis2){let profile;try{profile=JSON.parse(document.getElementById('report-profile').value);}catch(_){throw new Error('reportMappingInvalid');}output=ReportingUI.dhis2(report,profile);}
        this.download(JSON.stringify(output,null,2),'zscore-'+(dhis2?'dhis2-':'aggregate-')+period+'-'+DateUI.exportFileStamp(new Date(),this.prefs?.timeZone)+'.json','application/json');
        this.toast('reportExported');
    }
    passwordDialog(file=null) {
        if(this.transferBusy||this.cryptoBusy){this.toast('transferPreparing');return;}
        this.encryptedPending=file;
        this.dialog(file?'unlockBackup':'exportEncrypted',`<p>${this.t('encryptedHelp')}</p><div class="field"><label for="backup-password">${this.t('backupPassword')}</label><input id="backup-password" type="password" minlength="12" maxlength="1024" autocomplete="${file?'current-password':'new-password'}"></div>${file?'':`<div class="field"><label for="backup-password-confirm">${this.t('backupPasswordConfirm')}</label><input id="backup-password-confirm" type="password" minlength="12" maxlength="1024" autocomplete="new-password"></div>`}`,`<button class="btn primary" data-action="${file?'unlock-backup':'confirm-encrypted-export'}">${this.t(file?'unlockBackup':'exportEncrypted')}</button>`);
        document.getElementById('backup-password').focus();
    }
    async passwordOperation(unlock,button) {
        if(this.cryptoBusy||this.transferBusy)return;
        const input=document.getElementById('backup-password'),confirm=document.getElementById('backup-password-confirm');
        let password=input.value;
        if(password.length<12||new TextEncoder().encode(password).length>1024){this.toast('backupPasswordInvalid',true);input.focus();return;}
        if(!unlock&&password!==confirm.value){this.toast('backupPasswordMismatch',true);confirm.focus();return;}
        const file=this.encryptedPending,epoch=this.renderEpoch;this.cryptoBusy=true;
        input.value='';if(confirm)confirm.value='';this.encryptedPending=null;button.disabled=true;
        document.getElementById('workspace-dialog').close();
        try{
            if(unlock){
                const blob=await SecureBackup.decrypt(file,password);
                if(epoch!==this.renderEpoch)return;
                await this.previewImport(new File([blob],(file.name||'backup.zscore.enc').replace(/\.enc$/i,''),{type:'application/x-ndjson'}),{decrypted:true});
            }else await this.exportBackup(password);
        }catch(error){this.toast(error.message,true);}
        finally{password='';this.cryptoBusy=false;button.disabled=false;}
    }
    async exportBackup(password=null){
        if(this.transferBusy)return;this.transferBusy=true;this.transferStatus(true);this.toast('transferPreparing');
        document.querySelectorAll('[data-action="export-backup"],[data-action="password-export"]').forEach(b=>{b.disabled=true;});
        try{
            this.readForms();
            const snapshot=HistoryManager.hasWork(this.state)?this.history.makeSnapshot(this.state,'beforeExport'):null;
            let unsaved=null;
            try{await this.saveImmediate('beforeExport');}
            catch(error){if(!snapshot)throw error;unsaved=snapshot;}
            let content=await this.transfers().export(this.prefs,n=>this.transferStatus(n),unsaved);
            if(password!==null)content=await SecureBackup.encrypt(content,password);
            this.download(content,'zscore-sauvegarde-'+DateUI.exportFileStamp(new Date(),this.prefs?.timeZone)+(password!==null?'.zscore.enc':'.zscore'),password!==null?'application/octet-stream':'application/x-ndjson');this.toast(unsaved?'exportUnsaved':password!==null?'encryptedReady':'exportSensitive',!!unsaved);
            if(this.page==='history'){this.sessions=await this.history.catalog();this.renderHistoryList();await this.refreshCapacity();}
        }finally{this.transferBusy=false;this.transferStatus();document.querySelectorAll('[data-action="export-backup"],[data-action="password-export"]').forEach(b=>{b.disabled=false;});}
    }
    async individualReportDialog(print){
        const entry=this.state.single;
        if(!entry?.result||this.pdfBusy)return;
        const refresh=async()=>{
            const child=entry.child;
            const history=child.caseId?await this.history.caseVisits(child.caseId,child.gender,child.birthDate):{entries:[]};
            if(this.state.single!==entry||this.page!=='single')return;
            // Use the visible result for its visit, even before an autosave completes.
            const visitKey=HistoryManager.visitKey(entry);
            const birthDates=new Set([child.birthDate,...history.entries.map(visit=>visit.child.birthDate)].filter(Boolean));
            const identityConflict=history.identityConflict||birthDates.size>1;
            const saved=identityConflict?[]:history.entries.filter(visit=>HistoryManager.visitKey(visit)!==visitKey);
            const visits=[...saved,entry];
            const engines=[...this.chartEngines(visits),this.engine.additional].filter(Boolean);
            const context={entry,visits,engines,print};
            this.individualReport=context;
            this.dialog('pdfReportOptions',`${identityConflict?`<p class="notice warn">${this.t('followupIdentityWarning')}</p>`:''}
                <div class="report-period">
                    <div><label for="report-from">${this.t('pdfPeriodFrom')}</label>${this.calendarControl(`<input id="report-from" ${this.calendarInputAttrs('')}>`,this.t('pdfPeriodFrom'))}</div>
                    <div><label for="report-to">${this.t('pdfPeriodTo')}</label>${this.calendarControl(`<input id="report-to" ${this.calendarInputAttrs('')}>`,this.t('pdfPeriodTo'))}</div>
                </div>
                <fieldset class="report-choices"><legend>${this.t('pdfContent')}</legend><div id="report-sections"></div></fieldset>
                <p id="report-status" role="status"></p>`,`<button class="btn primary" data-action="individual-report-confirm">${this.t(print?'print':'exportPDF')}</button>`);
            const dialog=document.getElementById('workspace-dialog');
            const update=()=>{
                const from=WorkspaceApp.readCalendarInput(dialog.querySelector('#report-from')),to=WorkspaceApp.readCalendarInput(dialog.querySelector('#report-to'));
                const previous=dialog.querySelector('#report-sections');
                const choices=new Map([...previous.querySelectorAll('input')].map(input=>[input.value,input.checked]));
                const malformed=[from,to].some(v=>v&&!WorkspaceApp.validCalendarInput(v)),invalid=malformed||!!(from&&to&&from>to);context.periodInvalid=invalid;
                context.fentonChartEligible=!invalid&&!this.state.stale&&entry.result.referenceFamily==='FENTON2025'&&entry.result.status==='complete'&&(!from||entry.child.measurementDate>=from)&&(!to||entry.child.measurementDate<=to);context.charts=PDFManager.reportCharts(invalid?[]:visits.filter(e=>(!from||e.child.measurementDate>=from)&&(!to||e.child.measurementDate<=to)),engines);
                previous.innerHTML=PDFManager.reportSections.map((key,index)=>{
                    if(index>1&&entry.result.referenceFamily==='FENTON2025')return '';
                    const official=key==='pdfGrowthReport'&&context.fentonChartEligible;
                    const available=!index||official||context.charts.sections[key].length;
                    const hint=available?'':this.t(index===2||index===4?'pdfTrendUnavailable':'pdfGrowthUnavailable');
                    return `<div><label><input type="checkbox" value="${key}" ${available?'':`disabled aria-describedby="report-hint-${index}"`} ${available&&(choices.get(key)??(!index||official))?'checked':''}> ${this.t(!index&&(entry.result.referenceFamily==='FENTON2025'||child.growthProfile==='intergrowth')?'pdfGrowthIndicators':key)}</label>${hint?` <small id="report-hint-${index}">${hint}</small>`:''}</div>`;
                }).join('');
                dialog.querySelector('#report-status').textContent=malformed?this.t('dateInvalid'):invalid?this.t('pdfPeriodInvalid'):'';
                dialog.querySelector('[data-action="individual-report-confirm"]').disabled=!!invalid;
            };
            dialog.querySelectorAll('[data-calendar-date]').forEach(input=>{input.addEventListener('input',update);input.addEventListener('change',update);});
            update();
        };
        try{await refresh();}catch(_){this.toast('pdfUnavailable',true);}
    }
    async confirmIndividualReport(){
        const report=this.individualReport;
        if(!report||report.periodInvalid||this.state.single!==report.entry||this.page!=='single'||this.pdfBusy)return;
        const sections=[...document.querySelectorAll('#report-sections input:checked:not(:disabled)')].map(input=>input.value);
        const status=document.getElementById('report-status');
        if(!sections.length){status.textContent=this.t('pdfSelectSection');return;}
        const printWindow=report.print?window.open('about:blank','_blank'):null;
        if(report.print&&!printWindow){this.toast('pdfPrintPopup',true);return;}
        if(printWindow){printWindow.opener=null;printWindow.document.body.textContent=this.t('pdfPreparing');}
        document.getElementById('workspace-dialog').close();
        await this.exportPDF('detailed',{sections,charts:report.charts,fentonChartEligible:report.fentonChartEligible,printWindow});
    }
    async openBatchChart(index){
        const entry=this.state.batch[index],workspace=this.state;
        if(!entry?.result||this.batchComputing)return;
        const current=()=>this.state===workspace&&this.state.batch[index]===entry&&this.page==='batch';
        let html='';
        if(entry.result.referenceFamily==='FENTON2025'){
            try{
                if(!this.cachedFentonChart(entry)&&!this.fentonCharts?.get(WorkspaceApp.fentonChartIdentity(entry,this.prefs.language))?.pending){
                    if(!await this.confirmAction(this.t('fentonConfirmOnline'))||!current())return;
                }
                await this.requestFentonChart(entry,[entry.child],{confirmed:true});
                html=this.fentonPreviewHTML(entry);
            }catch(error){this.toast(error,true);return;}
        }else html=this.chartsHTML([entry]);
        if(current())this.dialog('viewBatchChart',`<p><strong>${this.esc(entry.child.name||this.t('unknown'))}</strong> · #${index+1} · ${this.esc(entry.child.caseId||'')} · ${this.esc(entry.child.measurementDate)}</p>${html||'<p>'+this.esc(this.t('pdfGrowthUnavailable'))+'</p>'}`);
    }
    batchReportDialog(print=false,chartsOnly=false){
        if(this.pdfBusy||!this.state.batch.length)return;
        this.batchReport={workspace:this.state,batch:this.state.batch,print,chartsOnly};
        this.dialog(chartsOnly?'exportBatchCharts':'pdfReportOptions',`<label>${this.t('batchReportScope')}<select id="batch-report-scope"><option value="all">${this.t('batchReportAll')}</option><option value="selected"${this.batchSelectionSet().size?' selected':' disabled'}>${this.t('batchReportSelected')}</option><option value="visible">${this.t('batchReportVisible')}</option></select></label><fieldset class="report-choices"><legend>${this.t('pdfContent')}</legend>${chartsOnly?'':`<label><input type="checkbox" checked disabled> ${this.t('pdfSingleReport')}</label><label><input type="checkbox" id="batch-report-charts"> ${this.t('pdfGrowthReport')}</label>`}${this.state.batch.some(e=>e.child?.growthProfile!=='intergrowth'&&!FentonUI?.isFentonProfile(e.child?.growthProfile))?`<label><input type="checkbox" id="batch-report-extra"> ${this.t('pdfAdditionalGrowth')}</label>`:''}</fieldset><p class="hint">${this.t('batchChartScopeNote')}</p>`,`<button class="btn primary" data-action="batch-report-confirm">${this.t(print?'print':'exportPDF')}</button>`);
    }
    async confirmBatchReport(){
        const report=this.batchReport,dialog=document.getElementById('workspace-dialog');
        if(!report||report.workspace!==this.state||report.batch!==this.state.batch||this.pdfBusy)return;
        const scope=dialog.querySelector('#batch-report-scope').value;
        const indices=scope==='selected'?[...this.batchSelectionSet()].sort((a,b)=>a-b):scope==='visible'?this.batchDisplayView().indices:this.state.batch.map((_,i)=>i);
        const growth=!!(report.chartsOnly||dialog.querySelector('#batch-report-charts')?.checked);
        const includeCharts=growth||dialog.querySelector('#batch-report-extra')?.checked;
        const extra=dialog.querySelector('#batch-report-extra')?.checked;
        if(!indices.length){this.toast('pdfInvalid',true);return;}
        if(includeCharts&&indices.length>50){this.toast('batchChartLimit',true);return;}
        const printWindow=report.print?window.open('about:blank','_blank'):null;
        if(report.print&&!printWindow){this.toast('pdfPrintPopup',true);return;}
        if(printWindow){printWindow.opener=null;printWindow.document.body.textContent=this.t('pdfPreparing');}
        dialog.close();
        await this.exportPDF('detailed',{indices,includeCharts,growth,extra,chartsOnly:report.chartsOnly,printWindow});
    }
    async exportPDF(layout='detailed',report={}){
        if(this.pdfBusy)return;
        const mode=this.page==='batch'?'batch':'single',workspace=this.state;
        const indices=mode==='batch'?(report.indices||this.state.batch.map((_,i)=>i)):[0];
        const original=mode==='batch'?indices.map(i=>this.state.batch[i]):this.state.single?[this.state.single]:[];
        const entries=HistoryManager.clone(original);
        const options={mode,layout,language:this.prefs.language,translations:this.translations,dateFormat:this.prefs.dateFormat,timeZone:this.prefs.timeZone,stale:mode==='single'&&this.state.stale,
            sections:report.sections,charts:report.charts,print:!!report.printWindow,fentonChartJpg:null};
        if(!entries.length)throw new Error('pdfInvalid');
        this.pdfBusy=true;this.toast('pdfPreparing');
        document.querySelectorAll('[data-action="export-pdf"]').forEach(button=>{button.disabled=true;});
        try{
            if(mode==='single'&&!options.stale&&report.fentonChartEligible&&report.sections?.includes('pdfGrowthReport')&&entries[0]?.result?.referenceFamily==='FENTON2025'){
                const key=WorkspaceApp.fentonChartIdentity(entries[0],options.language),record=this.fentonCharts?.get(key);
                if(record?.pending)try{await record.pending;}catch(_){}
                options.fentonChartJpg=this.cachedFentonChart(entries[0],options.language);
                if(!options.fentonChartJpg&&this.state===workspace&&this.prefs.language===options.language&&await this.confirmAction(this.t('fentonConfirmOnline'))){
                    if(this.state!==workspace||this.prefs.language!==options.language)throw Error('pdfInvalid');
                    try{options.fentonChartJpg=await this.requestFentonChart(entries[0],[entries[0].child],{confirmed:true});}catch(error){this.toast(error,true);}
                }
                if(!options.fentonChartJpg){
                    if(report.sections.includes('pdfSingleReport'))this.toast('fentonChartUnavailableReport',true);
                    if(!report.sections.includes('pdfSingleReport')){report.printWindow?.close();this.toast('fentonNoChart',true);return;}
                    options.sections=report.sections.filter(key=>key!=='pdfGrowthReport');
                }
            }
            if(mode==='batch'&&report.includeCharts){
                const pending=entries.filter(e=>report.growth&&e.result?.referenceFamily==='FENTON2025'&&e.result.status==='complete'&&!this.cachedFentonChart(e,options.language)&&!this.fentonCharts?.get(WorkspaceApp.fentonChartIdentity(e,options.language))?.pending);
                const consent=!pending.length||await this.confirmAction(this.t('fentonConfirmOnline'));
                options.chartOnly=!!report.chartsOnly;
                options.chartAnnexes=[];
                let stopped=false;
                for(let i=0;i<entries.length;i++){
                    if(this.state!==workspace||this.page!=='batch'||this.prefs.language!==options.language)throw Error('pdfInvalid');
                    const entry=entries[i],a={index:i,lotIndex:indices[i]+1,panels:[],image:null};
                    if(entry.result?.referenceFamily==='FENTON2025'){
                        if(!report.growth)continue;
                        const inFlight=this.fentonCharts?.get(WorkspaceApp.fentonChartIdentity(entry,options.language))?.pending;
                        if(inFlight)try{a.image=await inFlight;}catch(error){a.error=WorkspaceApp.errorKey(error);stopped=true;}
                        a.image=a.image||this.cachedFentonChart(entry,options.language);
                        if(!a.image&&consent&&!stopped&&entry.result.status==='complete'){
                            try{a.image=await this.requestFentonChart(entry,[entry.child],{confirmed:true});}
                            catch(error){const code=WorkspaceApp.errorKey(error);a.error=code;stopped=true;}
                        }
                        if(!a.image)a.error=a.error||'pdfGrowthUnavailable';
                    }else if(entry.result){
                        const charts=PDFManager.reportCharts([entry],[...this.chartEngines([entry]),this.engine.additional].filter(Boolean));
                        a.panels=[...(report.growth?charts.sections.pdfGrowthReport||[]:[]),...(report.extra?charts.sections.pdfAdditionalGrowth||[]:[])];
                        if(!a.panels.length&&!report.growth)continue;
                        if(!a.panels.length)a.error='pdfGrowthUnavailable';
                    }else a.error='notCalculated';
                    options.chartAnnexes.push(a);
                }
                if(!options.chartAnnexes.some(a=>a.image||a.panels.length)){
                    this.toast('fentonNoChart',true);
                    if(report.chartsOnly){report.printWindow?.close();return;}
                }else if(options.chartAnnexes.some(a=>a.error))this.toast('batchChartPartial',true);
            }
            const fonts=this.pdfFonts||await PDFManager.loadFonts();this.pdfFonts=fonts;
            const now=new Date();
            const result=PDFManager.build(entries,options,{jsPDF:window.jspdf?.jsPDF,autoTable:window.autoTable,fonts,now});
            if(report.printWindow){
                const url=URL.createObjectURL(new Blob([result.bytes],{type:'application/pdf'}));
                report.printWindow.location.replace(url);
                setTimeout(()=>URL.revokeObjectURL(url),60000);
            }else this.download(result.bytes,'zscore-'+mode+(report.chartsOnly?'-charts':mode==='batch'&&layout==='compact'?'-compact':'')+'-'+options.language+'-'+DateUI.exportFileStamp(now,this.prefs?.timeZone)+'.pdf','application/pdf');
            if(!options.chartAnnexes?.some(a=>a.error)&&!(options.chartAnnexes&&!options.chartAnnexes.length))this.toast('pdfReady');
        }catch(error){report.printWindow?.close();this.toast(error.message==='pdfInvalid'?'pdfInvalid':'pdfUnavailable',true);}
        finally{this.pdfBusy=false;document.querySelectorAll('[data-action="export-pdf"]').forEach(button=>{button.disabled=this.page==='batch'&&!this.state.batch.length;});}
    }
    // A separate pilot workspace keeps old work/backup formats untouched.
    // It is deliberately marked synthetic-only until archive integration.
    async massCSVAction(action,button){
        if(this.storage.scope?.kind!=='personal'||this.csvBusy||this.csvReading||this.batchComputing||this.batchDeleting||this.batchInlineEdit||this.pdfBusy)return;
        if(action==='mass-csv-stop'){if(this.massCSVRun)this.massCSVRun.stop=true;return;}
        if(this.massCSVRun||this.massCSVOpening)return;
        this.massCSVOpening=true;
        const originalDialog=button.closest?.('dialog'),active=()=>button.isConnected!==false&&(!originalDialog||originalDialog.open);
        let store;
        try{
            store=await PersonalCSVStage.open();if(!active())return;
            if(action==='mass-csv'||action==='mass-csv-list'||action==='mass-csv-next'){
                await this.massCSVList(store,action==='mass-csv-next'?button.dataset.after:null);return;
            }
            if(action==='mass-csv-backup-open'||action==='mass-csv-restore-open'){
                const restoring=action==='mass-csv-restore-open';
                const job=restoring?null:await store.job(button.dataset.job);
                if(!restoring&&job?.status!=='verified')throw Error('csvStageConflict');
                if(!active())return;
                const field=(id,k)=>'<div class="field"><label for="'+id+'">'+this.esc(this.t(k))+'</label><input id="'+id+'" type="password" minlength="12" maxlength="1024" autocomplete="'+(restoring?'off':'new-password')+'"></div>';
                const file=restoring?'<div class="field"><label for="mass-archive-file">'+this.esc(this.t('massCsvArchiveFile'))+'</label><input id="mass-archive-file" type="file" accept=".enc"></div>':'';
                this.dialog('massCsvTitle','<p class="notice">'+this.esc(this.t('massCsvArchiveHelp'))+'</p>'+file+field('mass-archive-password','backupPassword')+(restoring?'':field('mass-archive-confirm','backupPasswordConfirm'))+'<p id="mass-csv-status" role="status"></p>','<button class="btn primary" data-action="'+(restoring?'mass-csv-restore-run':'mass-csv-backup-save')+'"'+(job?' data-job="'+this.esc(job.jobId)+'"':'')+'>'+this.esc(this.t(restoring?'massCsvArchiveRestore':'massCsvArchiveSave'))+'</button>');
                return;
            }
            if(action==='mass-csv-restore-run'){
                const file=document.getElementById('mass-archive-file')?.files?.[0],input=document.getElementById('mass-archive-password');
                const password=input?.value||'';if(input)input.value='';
                if(!file)throw Error('encryptedInvalid');
                await this.massCSVTask((cancelled,progress)=>MassCSVArchive.restore(store,file,password,{cancelled,progress}));
                await this.massCSVList(store);return;
            }
            if(action==='mass-csv-abandon'){
                const job=await store.job(button.dataset.job);
                if(!job||!['staging','restoring'].includes(job.status)||!active())throw Error('csvStageConflict');
                if(!await this.confirmAction(this.t('massCsvAbandonConfirm').replace('{count}',this.number(job.rows,0)),{severity:'danger',keyword:'delete',countdown:3,isCurrent:active})||!active())return;
                await store.abandon(job.jobId,job);this.toast('massCsvAbandoned');
                await this.massCSVList(store);return;
            }
            if(action==='mass-csv-new'||action==='mass-csv-resume'){
                const job=action==='mass-csv-resume'?await store.job(button.dataset.job):null;
                if(action==='mass-csv-resume'&&job?.status!=='staging')throw Error('csvStageConflict');
                if(!active())return;
                this.massCSVJob=job?.jobId||crypto.randomUUID();this.massCSVResumeConfig=job?.configuration||null;
                const options=[['who','profileWHO'],['us','profileUS'],['intergrowth','profileINTERGROWTH']].map(([v,k])=>'<option value="'+v+'"'+(v===(this.massCSVResumeConfig?.growthProfile||this.state.batchDraft.growthProfile||'who')?' selected':'')+'>'+this.esc(this.t(k))+'</option>').join('');
                this.dialog('massCsvTitle','<p class="notice">'+this.esc(this.t('massCsvHelp'))+'</p><p><bdi>'+this.esc(this.massCSVJob)+'</bdi></p><div class="field"><label for="mass-csv-source">'+this.esc(this.t('massCsvChoose'))+'</label><input id="mass-csv-source" type="file" accept=".csv,text/csv"></div><div class="field"><label for="mass-csv-profile">'+this.esc(this.t('massCsvProfile'))+'</label><select id="mass-csv-profile"'+(this.massCSVResumeConfig?' disabled':'')+'>'+options+'</select></div><p id="mass-csv-status" role="status"></p>','<button class="btn primary" data-action="mass-csv-stage">'+this.esc(this.t('massCsvStage'))+'</button>');
                return;
            }
            if(action==='mass-csv-stage'){
                const file=document.getElementById('mass-csv-source')?.files?.[0],profile=document.getElementById('mass-csv-profile')?.value,jobId=this.massCSVJob;
                if(!file||!['who','us','intergrowth'].includes(profile))throw Error('csvInvalid');
                const resume=this.massCSVResumeConfig;
                if(resume){if(profile!==resume.growthProfile||resume.extended!==!!this.engine?.older)throw Error('csvStageConflict');await this.massCSVStage(store,file,profile,jobId,resume);return;}
                const {text,info}=await CSVManager.inspectFile(file);
                if(!active())return;
                if(info.needsMapping){this.csvMappingDialog(text,info,{file,profile,jobId});return;}
                await this.massCSVStage(store,file,profile,jobId,{});return;
            }
            if(action==='mass-csv-search'||action==='mass-csv-search-next'){
                const jobId=button.dataset.job;
                const field=action==='mass-csv-search-next'?this.massCSVSearch?.field:document.getElementById('mass-csv-search-field')?.value;
                const query=action==='mass-csv-search-next'?this.massCSVSearch?.query:document.getElementById('mass-csv-search-query')?.value;
                const after=action==='mass-csv-search-next'?this.massCSVSearch?.after:null;
                if(action==='mass-csv-search-next'&&this.massCSVSearch?.jobId!==jobId)throw Error('csvStageConflict');
                await this.massCSVFind(store,jobId,field,query,after);return;
            }
            if(action==='mass-csv-view'||action==='mass-csv-page'){
                await this.massCSVView(store,button.dataset.job,Number(button.dataset.block||0),Number(button.dataset.page||0));return;
            }
            if(action==='mass-csv-compute'){
                if(!this.engine||ReleaseGuard.failed)throw Error('referenceInvalid');
                const jobId=button.dataset.job,provenance=this.massCSVProvenance();
                await this.massCSVTask(async(cancelled,progress)=>CSVManager.calculateStage(store,jobId,provenance,o=>this.engine.calculate(o),{cancelled,progress}));
                await this.massCSVList(store);return;
            }
            if(action==='mass-csv-export'){
                // File picker must be invoked by the direct click handler below.
                return;
            }
        }catch(e){this.massCSVError(e);}
        finally{store?.close();this.massCSVOpening=false;}
    }
    massCSVError(e){
        const key=e?.name==='QuotaExceededError'||e?.code==='QuotaExceededError'?'massCsvQuota':e?.message==='csvStageIdentityCollision'?'massCsvIdentityCollision':e?.message==='csvStageStorage'?'massCsvDisk':e?.message==='csvStageConflict'?'massCsvConflict':e?.message==='csvCancelled'?'csvCancelled':['encryptedInvalid','encryptedAuthenticationFailed','backupPasswordInvalid','backupPasswordMismatch','segmentTooLarge'].includes(e?.message)?e.message:'massCsvInvalid';
        this.toast(key,true);
        const status=document.getElementById('mass-csv-status');if(status)status.textContent=(e?.csvLine||Number.isSafeInteger(e?.csvCheckpoint)?this.t(key):'')+(e?.csvLine?' — '+this.t('massCsvSourceLine').replace('{line}',e.csvLine):'')+(Number.isSafeInteger(e?.csvCheckpoint)?' — '+this.t('massCsvCheckpoint').replace('{count}',this.number(e.csvCheckpoint,0)):'');
    }
    async massCSVTask(work){
        const dialog=document.getElementById('workspace-dialog'),run={stop:false},page=this.page,workspace=this.state;
        this.massCSVRun=run;
        const cancelled=()=>run.stop||!dialog.open||this.page!==page||this.state!==workspace||ReleaseGuard.failed;
        this.dialog('massCsvTitle','<p>'+this.esc(this.t('massCsvBusy'))+'</p><p id="mass-csv-status" role="status" aria-live="polite"></p>','<button class="btn" data-action="mass-csv-stop">'+this.esc(this.t('massCsvStop'))+'</button>');
        try{
            const result=await work(cancelled,n=>{const e=document.getElementById('mass-csv-status');if(e)e.textContent=this.number(n,0);});
            if(cancelled())throw Error('csvCancelled');
            this.toast('massCsvDone');return result;
        }finally{this.massCSVRun=null;}
    }
    async massCSVStage(store,file,profile,jobId,options){
        await this.massCSVTask((cancelled,progress)=>CSVManager.stageFile(file,jobId,store,{...options,growthProfile:profile,extended:!!this.engine?.older,requireExisting:!!this.massCSVResumeConfig,cancelled,progress}));
        this.pendingCSV=null;
        await this.massCSVList(store);
    }
    massCSVProvenance(){
        const data=Object.entries(this.collaborationReferenceHashes||{}).filter(([k])=>k!=='data/interface-translations.json').sort();
        if(data.length!==8||data.some(([,v])=>!/^[a-f0-9]{64}$/.test(v)))throw Error('referenceInvalid');
        const names=['pcima-niger','pcima-niger-2025','nutrition-assessment','supplementary-growth','growth-profile','clinical-engine','reference-2007','reference-cdc','reference-intergrowth','intergrowth-visit','intergrowth-result','growth-engine'];
        const scripts=names.map(name=>{
            const path='js/services/'+name+'.js',nodes=[...document.querySelectorAll('script[src]')].filter(n=>n.getAttribute('src')===path);
            if(nodes.length!==1||!ReleaseGuard.isReleaseResource(nodes[0]))throw Error('referenceInvalid');
            return [path,nodes[0].getAttribute('integrity')];
        });
        return JSON.stringify({engine:GrowthEngine.version,data,scripts});
    }
    async massCSVList(store,after=null){
        const {jobs,next}=await store.listJobs(after);
        let capacity='—';
        try{const estimate=await navigator.storage.estimate();if(Number.isFinite(estimate.quota)&&Number.isFinite(estimate.usage))capacity=this.formatBytes(Math.max(0,estimate.quota-estimate.usage));}catch(_){}
        const nativeSave=typeof window.showSaveFilePicker==='function';
        const btn=(action,job,label)=>'<button class="btn" data-action="'+action+'" data-job="'+this.esc(job.jobId)+'"'+(!nativeSave&&['mass-csv-export','mass-csv-backup-open'].includes(action)?' disabled':'')+'>'+this.esc(this.t(label))+'</button>';
        const html=jobs.map(job=>'<section class="card"><p><bdi dir="ltr">'+this.esc(job.jobId)+'</bdi></p><p>'+this.esc(this.t(job.status==='verified'?'massCsvVerified':'massCsvIncomplete'))+' · '+this.number(job.rows,0)+' · '+this.esc(this.t('massCsvComputed'))+' : '+this.number(job.calculatedRows||0,0)+'</p><div class="toolbar">'+(job.status==='verified'?btn('mass-csv-view',job,'massCsvBrowse')+(job.calculatedRows===job.rows?btn('mass-csv-export',job,'massCsvExport'):btn('mass-csv-compute',job,'massCsvCompute'))+btn('mass-csv-backup-open',job,'massCsvArchiveSave'):(job.status==='restoring'?btn('mass-csv-restore-open',job,'massCsvArchiveRestore'):btn('mass-csv-resume',job,'massCsvResume'))+btn('mass-csv-abandon',job,'massCsvAbandon'))+'</div></section>').join('');
        this.dialog('massCsvTitle','<p class="notice">'+this.esc(this.t('massCsvHelp'))+'</p><p>'+this.esc(this.t('massCsvCapacity'))+' : '+capacity+'</p><p class="hint">'+this.esc(this.t('massCsvExportHelp'))+'</p>'+(!nativeSave?'<p class="notice">'+this.esc(this.t('massCsvUnsupported'))+'</p>':'')+'<h3>'+this.esc(this.t('massCsvJobs'))+'</h3>'+html,'<button class="btn primary" data-action="mass-csv-new">'+this.esc(this.t('massCsvNew'))+'</button><button class="btn" data-action="mass-csv-restore-open">'+this.esc(this.t('massCsvArchiveRestore'))+'</button>'+(after?'<button class="btn" data-action="mass-csv-list">'+this.esc(this.t('massCsvBack'))+'</button>':'')+(next?'<button class="btn" data-action="mass-csv-next" data-after="'+this.esc(next)+'">'+this.esc(this.t('massCsvNext'))+'</button>':''));
    }
    massCSVSearchHTML(jobId,field='caseId',query=''){
        const option=(v,k)=>'<option value="'+v+'"'+(v===field?' selected':'')+'>'+this.esc(this.t(k))+'</option>';
        return '<div class="form-grid"><div class="field"><label for="mass-csv-search-field">'+this.esc(this.t('massCsvSearch'))+'</label><select id="mass-csv-search-field">'+option('caseId','caseId')+option('name','name')+'</select></div><div class="field"><label for="mass-csv-search-query">'+this.esc(this.t('massCsvPrefix'))+'</label><input id="mass-csv-search-query" type="search" maxlength="200" value="'+this.esc(query)+'" autocomplete="off"></div></div><button class="btn" data-action="mass-csv-search" data-job="'+this.esc(jobId)+'">'+this.esc(this.t('massCsvSearch'))+'</button>';
    }
    async massCSVFind(store,jobId,field,query,after=null){
        const found=await store.search(jobId,field,query,after);
        this.massCSVSearch={jobId,field,query,after:found.next};
        const rows=found.entries.map(x=>({child:x.child,result:x.result}));
        const html=rows.length?'<div class="table-scroll">'+this.tableHTML(rows)+'</div>':'<p>'+this.esc(this.t('massCsvNoMatches'))+'</p>';
        const nav='<button class="btn" data-action="mass-csv-view" data-job="'+this.esc(jobId)+'">'+this.esc(this.t('massCsvBrowse'))+'</button>'+(found.next?'<button class="btn" data-action="mass-csv-search-next" data-job="'+this.esc(jobId)+'">'+this.esc(this.t('massCsvNextMatches'))+'</button>':'')+'<button class="btn" data-action="mass-csv-list">'+this.esc(this.t('massCsvBack'))+'</button>';
        this.dialog('massCsvTitle',this.massCSVSearchHTML(jobId,field,query)+html,nav);
    }
    async massCSVView(store,jobId,ordinal,page){
        const job=await store.job(jobId),block=await store.readBlock(jobId,ordinal);
        const pages=Math.ceil(block.entries.length/8);
        if(!Number.isSafeInteger(page)||page<0||page>=pages)throw Error('csvStageConflict');
        const entries=block.entries.slice(page*8,page*8+8).map((child,i)=>({child,result:block.results?.[page*8+i]||null}));
        const nav=(o,p,label)=>'<button class="btn" data-action="mass-csv-page" data-job="'+this.esc(jobId)+'" data-block="'+o+'" data-page="'+p+'">'+this.esc(label)+'</button>';
        let previous=page?nav(ordinal,page-1,'‹'):ordinal?nav(ordinal-1,0,'‹ '+this.t('massCsvBlock')):'';
        const next=page+1<pages?nav(ordinal,page+1,'›'):ordinal+1<job.blocks?nav(ordinal+1,0,this.t('massCsvBlock')+' ›'):'';
        this.dialog('massCsvTitle',this.massCSVSearchHTML(jobId)+'<p>'+this.number(job.rows,0)+' · '+this.esc(this.t('massCsvBlock'))+' '+this.number(ordinal+1,0)+' / '+this.number(job.blocks,0)+'</p><p>'+this.number(block.first+page*8,0)+'–'+this.number(block.first+page*8+entries.length-1,0)+'</p><div class="table-scroll">'+this.tableHTML(entries,{offset:block.first+page*8-1})+'</div>',previous+next+'<button class="btn" data-action="mass-csv-list">'+this.esc(this.t('massCsvBack'))+'</button>');
    }
    async massCSVBackupSave(button){
        if(this.massCSVRun||this.massCSVOpening||this.storage.scope?.kind!=='personal')return;
        if(typeof window.showSaveFilePicker!=='function'){this.toast('massCsvUnsupported',true);return;}
        const input=document.getElementById('mass-archive-password'),confirm=document.getElementById('mass-archive-confirm');
        const password=input?.value||'';
        if(password!==confirm?.value){this.massCSVError(Error('backupPasswordMismatch'));return;}
        if(password.length<12||new TextEncoder().encode(password).length>1024){this.massCSVError(Error('backupPasswordInvalid'));return;}
        input.value='';confirm.value='';
        this.massCSVOpening=true;let store,sink;
        try{
            const jobId=button.dataset.job;
            const handle=await window.showSaveFilePicker({suggestedName:'zscore-'+jobId+'.zscore-large.enc',types:[{description:'Z-Score large archive',accept:{'application/octet-stream':['.enc']}}]});
            store=await PersonalCSVStage.open();sink=await handle.createWritable();
            await this.massCSVTask(async(cancelled,progress)=>{
                const meta=await MassCSVArchive.write(store,jobId,sink,password,{cancelled,progress});
                if(cancelled())throw Error('csvCancelled');
                await sink.close();sink=null;return meta;
            });
            await this.massCSVList(store);
        }catch(e){try{await sink?.abort();}catch(_){}if(e?.name!=='AbortError')this.massCSVError(e);}
        finally{store?.close();this.massCSVOpening=false;}
    }
    async massCSVExport(button){
        if(this.massCSVRun||this.massCSVOpening||this.storage.scope?.kind!=='personal')return;
        if(typeof window.showSaveFilePicker!=='function'){this.toast('massCsvUnsupported',true);return;}
        this.massCSVOpening=true;let store,sink;
        try{
            const jobId=button.dataset.job;
            const handle=await window.showSaveFilePicker({suggestedName:'zscore-'+jobId+'.csv',types:[{description:'CSV',accept:{'text/csv':['.csv']}}]});
            store=await PersonalCSVStage.open();sink=await handle.createWritable();
            await this.massCSVTask(async(cancelled,progress)=>{
                const rows=await CSVManager.writeStageCSV(store,jobId,sink,{cancelled,progress});
                if(cancelled())throw Error('csvCancelled');
                await sink.close();sink=null;return rows;
            });
            await this.massCSVList(store);
        }catch(e){try{await sink?.abort();}catch(_){}if(e?.name!=='AbortError')this.massCSVError(e);}
        finally{store?.close();this.massCSVOpening=false;}
    }
    updateCSVControls(){
        for(const id of ['csv-file','paste-data','csv-parse-button']){
            const control=document.getElementById(id);if(control)control.disabled=!!(this.csvBusy||this.csvReading);
        }
    }
    csvMappingDialog(text,info,mass=null){
        this.pendingCSV={text,workspace:this.state,epoch:this.renderEpoch,mass};
        const select=(id,label,values,selected)=>`<div class="field"><label for="${id}">${this.esc(label)}</label><select id="${id}">${values.map(([v,label])=>`<option value="${this.esc(v)}"${v===selected?' selected':''}>${this.esc(label)}</option>`).join('')}</select></div>`;
        const mappedFields=list=>list.map(field=>select('csv-map-'+field,this.t(field),[['',this.t('csvIgnore')],...info.headers.map(h=>[h,h])],info.mapping[field]||'')).join('');
        const fields=mappedFields(CSVManager.fields.filter(field=>!NutritionUI.inputFields.includes(field)||field==='muac'));
        const clinical=NutritionUI.inputFields.filter(field=>field!=='muac');
        const unit=(key,label,values,selected)=>select('csv-'+key,this.t(label),values,selected);
        const sample=`<div class="table-scroll"><table><caption>${this.t('csvSample')}</caption><thead><tr>${info.headers.map(h=>`<th scope="col">${this.esc(h)}</th>`).join('')}</tr></thead><tbody>${info.sample.map(row=>`<tr>${row.map(v=>`<td>${this.esc(v.length>200?v.slice(0,200)+'…':v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        const units=unit('weightUnit','csvWeightUnit',[['',this.t('csvChooseUnit')],['g','g'],['kg','kg']],info.weightUnit)+unit('heightUnit','csvHeightUnit',[['cm','cm'],['m','m'],['mm','mm']],'cm')+unit('muacUnit','csvMuacUnit',[['mm','mm'],['cm','cm']],info.muacUnit)+unit('dateFormat','csvDateFormat',[['iso','YYYY-MM-DD'],['dmy','DD/MM/YYYY'],['mdy','MM/DD/YYYY']],'iso')+unit('oedemaCodes','oedema',[['text',this.t('csvOedemaText')],['who12','1 = '+this.t('yes')+' ; 2 = '+this.t('no')],['zeroone','0 = '+this.t('no')+' ; 1 = '+this.t('yes')]],'text');
        this.dialog('csvMapping',`<p>${this.t('csvMappingHelp')}</p><p>${this.t('growthProfile')} : ${this.t(WorkspaceApp.profileLabelKey(this.state.batchDraft.growthProfile))}</p>${sample}<div class="form-grid">${units}${fields}</div><details${clinical.some(field=>info.mapping[field])?' open':''}><summary>${this.t('clinicalSection')}</summary><div class="form-grid">${mappedFields(clinical)}</div></details><p id="csv-dialog-status" role="alert"></p>`,`<button class="btn primary" data-action="csv-confirm">${this.t('parseCSV')}</button>`);
        document.getElementById('workspace-dialog').classList.add('csv-mapping-dialog');
    }
    async readCSVFile(file){
        if(this.csvBusy||this.csvReading||this.batchComputing)return;
        if(file.size>CSVManager.maxBytes){this.toast('csvTooLarge',true);return;}
        const workspace=this.state,epoch=this.renderEpoch;
        this.csvReading=true;this.updateCSVControls();let text;
        try{text=await file.text();}
        catch(error){if(this.state===workspace&&this.page==='batch')this.toast('csvReadFailed',true);return;}
        finally{this.csvReading=false;this.updateCSVControls();}
        if(this.state!==workspace||this.page!=='batch'||this.renderEpoch!==epoch){this.toast('csvCancelled');return;}
        await this.addCSV(text);
    }
    async addCSV(text,options=null){
        if(this.csvBusy||this.csvReading||this.batchComputing)return;
        this.readForms();
        const workspace=this.state,epoch=this.renderEpoch;
        const current=()=>this.state===workspace&&this.renderEpoch===epoch&&this.page==='batch';
        try{const info=CSVManager.inspect(text);if(!options&&info.needsMapping){this.csvMappingDialog(text,info);return;}}
        catch(error){this.toast(error.message==='csvTooLarge'?'csvTooLarge':'csvInvalid',true);return;}
        this.csvBusy=true;this.updateCSVControls();
        let children;
        try{
            const growthProfile=this.state.batchDraft.growthProfile||'who';
            children=!options&&text.length<100000?CSVManager.parse(text,{extended:!!this.engine?.older,growthProfile}):await CSVManager.parseAsync(text,{...options,extended:!!this.engine?.older,growthProfile,cancelled:()=>!current(),progress:count=>{const target=document.getElementById('csv-progress');if(target)target.textContent=this.t('csvChecking')+' '+this.number(count,0);}});
        }catch(error){this.csvBusy=false;this.updateCSVControls();if(current()){const code=WorkspaceApp.errorKey(error);this.toast(['csvTooLarge','csvRowsLimit','csvMappingInvalid','csvCancelled','fentonGrowthDomain','fentonBirthDomain','fentonAgeOutOfRange','dateInvalid','dateFuture','pcimaProfileRequired'].includes(code)?code:'csvInvalid',true);const target=globalThis.document?.getElementById('csv-dialog-status')||globalThis.document?.getElementById('csv-progress');if(target&&error.csvLine)target.textContent=this.t('csvErrorLine').replace('{line}',error.csvLine)+' · '+(this.t(code)===code?this.t('csvInvalid'):this.t(code));}return;}
        try{
            if(options)document.getElementById('workspace-dialog')?.close();
            const entries=children.map(child=>({child,result:null}));
            if(workspace.batch.length+entries.length<=CSVManager.batchSize){workspace.batch.push(...entries);this.state.paste='';this.batchPage=Math.floor((workspace.batch.length-1)/8);await this.saveImmediate('imported');}
            else{
                // One durable transaction: no partially-created series on quota/collision failure.
                const all=[...workspace.batch,...entries],records=HistoryManager.emptyArchive();let first;
                for(let start=0;start<all.length;start+=CSVManager.batchSize){const next=HistoryManager.clone({...workspace,batch:all.slice(start,start+CSVManager.batchSize),paste:'',mode:'batch'});if(start)next.single=null;const snapshot=this.history.makeSnapshot(next,'imported');snapshot.name=`CSV ${ClinicalEngine.today()} · ${start+1}–${Math.min(start+CSVManager.batchSize,all.length)}`;HistoryManager.checkWorkspace(next);records.sessions.push(snapshot);if(!first)first=next;}
                await this.history.storage.addArchive(records);
                if(current()){this.state=first;this.history.lastSaved=HistoryManager.signature(first);this.batchPage=0;this.saveState='saved';this.pendingCSV=null;this.csvBusy=false;this.render('batch-results-title');this.toast('csvSplit');return;}
            }
            this.pendingCSV=null;if(current()){this.render('batch-results-title');this.toast('added');}
        }
        catch(error){if(current()){this.render('batch-results-title');this.toast('unsaved',true);}}
        finally{this.csvBusy=false;this.updateCSVControls();}
    }
    dialog(title,html,buttons='') {const d=document.getElementById('workspace-dialog');d.classList?.remove('batch-other-fields-dialog');d.classList?.toggle('csv-mapping-dialog',title==='csvMapping');d.innerHTML=`<div class="dialog-top"><h2 id="dialog-title">${this.t(title)}</h2><button class="btn" data-action="close-dialog" aria-label="${this.t('close')}">×</button></div><div class="dialog-body" role="region" aria-labelledby="dialog-title" tabindex="0">${html}</div><div class="toolbar">${buttons}<button class="btn" data-action="close-dialog">${this.t('close')}</button></div>`;if(!d.open)d.showModal();}
    async previewSession(row){
        const epoch=this.renderEpoch,request=this.previewRequest=(this.previewRequest||0)+1;let session;
        try{session=await this.history.version(row);}catch(_){if(request===this.previewRequest)this.toast('historyReadFailed',true);return;}
        if(epoch!==this.renderEpoch||request!==this.previewRequest)return;
        if(!session){this.toast('historyReadFailed',true);return;}
        this.previewedVersion=session;
        if(!session?.metadata?.workspace)return;
        this.previewPage=0;this.renderVersionPreview();
    }
    versionPreviewView() {
        const w=this.previewedVersion?.metadata?.workspace;
        const entries=w?[...(w.single?[w.single]:[]),...(w.batch||[])]:[],total=entries.length,size=8,pages=Math.max(1,Math.ceil(total/size));
        const current=Math.min(pages-1,Math.max(0,Number.isInteger(this.previewPage)?this.previewPage:0));
        return {current,pages,total,start:current*size,from:total?current*size+1:0,to:Math.min(total,(current+1)*size),entries:entries.slice(current*size,(current+1)*size)};
    }
    renderVersionPreview(focus=false) {
        const session=this.previewedVersion;if(!session?.metadata?.workspace)return;
        const w=session.metadata.workspace;
        const view=this.versionPreviewView();
        this.dialog('preview',`<p class="lede">${this.t('previewHelp')}</p><p class="meta">${this.date(session.createdAt)}</p><p class="meta">${this.t(w.mode === 'batch' ? 'batch' : 'single')}</p>${this.previewDraft(w.draft,'single')}${this.previewDraft(w.batchDraft,'batch')}${w.paste?`<p class="hint">CSV</p><pre>${this.esc(w.paste)}</pre>`:''}${view.total?`<div class="table-scroll">${this.tableHTML(view.entries)}</div>${this.paginationHTML(view,{action:'preview-page',label:'previewPages'})}`:''}${w.single?this.resultsHTML(w.single,w.stale,true):''}`,`<button class="btn primary" data-action="restore" data-id="${this.esc(session.id)}">${this.t('restore')}</button>`);
        if(focus)this.focusPagination('preview-page');
    }
    previewDraft(draft, mode, titleKey='draft') {
        if (!draft || !HistoryManager.hasWork({[mode === 'batch' ? 'batchDraft' : 'draft']:draft})) return '';
        const ageFields = draft.ageMode === 'dates' ? ['birthDate'] : draft.ageMode === 'days' ? ['ageDays'] : draft.ageMode==='totalMonths'?['ageTotalMonths']:['ageYears','ageMonths'];
        const fields=['caseId','name','ageMode',...ageFields,'measurementDate','weight','weightUnit','height','heightUnit','gender','position','oedema','growthProfile','postmenstrualDays','gestationalAgeWeeks','gestationalAgeDays',...NutritionUI.inputFields,...SupplementaryUI.fields];
        const labels = { gender:{M:'male',F:'female'}, position:{L:'lying',H:'standing'}, oedema:{n:'no',y:'yes'} };
        const value = key => {
            if(['birthDate','measurementDate'].includes(key))return this.calendarDate(draft[key]);
            if(key==='careProtocol')return draft[key]==='niger2025'?this.t('careNiger2025'):draft[key]==='niger2023'?this.t('careNiger2023'):draft[key]==='who2023'?this.t('careWHO'):draft[key];
            if(NutritionUI.inputFields.includes(key)&&key!=='muac'){
                const label=NutritionUI.observationLabel(key,draft[key],draft.careProtocol==='niger2025'?'2025':draft.careProtocol==='niger2023');
                return label==='unknown'?draft[key]:this.t(label);
            }
            return key === 'growthProfile' ? this.t(WorkspaceApp.profileLabelKey(draft[key])) : key === 'ageMode' ? this.t(draft[key]) : labels[key]?.[draft[key]] ? this.t(labels[key][draft[key]]) : draft[key];
        };
        return `<h3>${this.t(titleKey)}${titleKey==='draft'?' · '+this.t(mode):''}</h3><div class="preview-grid">${fields.filter(k=>draft[k]!==''&&draft[k]!==undefined&&draft[k]!==null).map(k=>`<dl><dt>${this.t(k==='weight'&&draft.weightUnit?'weightMeasure':k==='height'&&draft.heightUnit?'heightMeasure':k)}</dt><dd>${this.esc(value(k))}</dd></dl>`).join('')}</div>`;
    }
    async restore(session){
        if(!session?.metadata?.workspace)return;
        this.invalidateFentonPending();
        HistoryManager.checkWorkspace(session.metadata.workspace);
        await this.saveImmediate('beforeRestore');
        const workspace=HistoryManager.clone(session.metadata.workspace), map=new Map();
        for(const entry of [...workspace.batch,...(workspace.single?[workspace.single]:[])]){
            const id=entry.child.id;if(!map.has(id))map.set(id,'child_'+crypto.randomUUID());entry.child.id=map.get(id);
            if(entry.result){entry.result.id='result_'+crypto.randomUUID();entry.result.childId=entry.child.id;}
        }
        if(workspace.single && !Object.keys(workspace.draft||{}).length)workspace.draft={...workspace.single.child};
        workspace.draft={...this.emptyDraft('who'),careProtocol:'',...workspace.draft};workspace.batchDraft={...this.emptyDraft('who'),careProtocol:'',...workspace.batchDraft};
        if(workspace.single?.child?.visitId && !workspace.draft.visitId)workspace.draft.visitId=workspace.single.child.visitId;
        delete workspace.draft.id;delete workspace.batchDraft.id;
        // A stored source is already durable; resuming it alone is not a new version.
        // A journal-only recovery must still be durably saved before exposing the copy.
        const origin=this.sessions?.find(row=>row.id===session.id)?.origin;
        if(['stored','memory'].includes(origin?.kind)&&typeof this.history.resumeSaved==='function')await this.history.resumeSaved(workspace);
        else await this.history.save(workspace,'restoreCopy',true);
        this.invalidateFentonPending();
        this.state=workspace;this.singleEditing=!!workspace.stale;this.singleView='summary';this.batchPane=workspace.batch.length?'results':'entry';this.batchSearch='';this.batchFilter='all';this.batchPage=0;this.checkpoint(false);this.page=workspace.mode==='batch'?'batch':'single';document.getElementById('workspace-dialog').close();this.render('main');this.toast('restored');
    }
    async previewImport(file,{decrypted=false}={}){
        if(this.transferBusy||this.cryptoBusy&&!decrypted){this.toast('transferPreparing');return;}
        const encryptedEpoch=this.renderEpoch;
        if(await SecureBackup.isEncrypted(file)){
            if(encryptedEpoch===this.renderEpoch)this.passwordDialog(file);
            return;
        }
        const epoch=this.renderEpoch,request=this.importRequest=(this.importRequest||0)+1;
        if(this.preparedImport?.format==='stream')this.transfers().release(this.preparedImport);this.preparedImport=null;
        let prepared;
        try{
            this.toast('transferPreparing');this.transferStatus(true);
            prepared=await this.transfers().prepare(file,n=>{if(request===this.importRequest)this.transferStatus(n);});
            const duplicate=await this.transfers().hasImported(prepared);
            if(epoch!==this.renderEpoch||request!==this.importRequest){this.transfers().release(prepared);return;}
            this.showImportPreview(prepared,file.name,duplicate);
        }catch(error){if(prepared?.format==='stream')this.transfers().release(prepared);if(request!==this.importRequest)return;this.preparedImport=null;this.toast(error instanceof SyntaxError||error instanceof TypeError?'importInvalid':error.message,true);}
        finally{if(request===this.importRequest)this.transferStatus();}
    }
    chartEngines(entries){
        const engines=this.engine.older?[this.engine.young,this.engine.older,this.engine.cdc].filter(Boolean)
            .filter(engine=>entries.some(e=>e.result?.referenceVersion===engine.data.referenceVersion)):[this.engine];
        const intergrowth=entries.find(e=>e.result?.referenceFamily==='INTERGROWTH2015');
        if(intergrowth)engines.push({data:{referenceVersion:intergrowth.result.referenceVersion}});
        return engines.length?engines:[this.engine.young||this.engine];
    }
    chartsHTML(entries){
        const fentonEntries=entries.filter(e=>e.result?.referenceFamily==='FENTON2025');
        const localEntries=entries.filter(e=>e.result?.referenceFamily!=='FENTON2025');
        const fentonHtml=fentonEntries.length&&FentonUI?FentonUI.renderChartSectionHTML(fentonEntries[fentonEntries.length-1].result,k=>this.t(k),v=>this.esc(v)).replace('<div data-fenton-chart-preview class="fenton-chart-preview" aria-live="polite"></div>','<div data-fenton-chart-preview class="fenton-chart-preview" aria-live="polite">'+this.fentonPreviewHTML(fentonEntries[fentonEntries.length-1])+'</div>'):'';
        if(!localEntries.length)return fentonHtml;
        const additional=localEntries.filter(e=>e.result?.additionalGrowth?.referenceVersion.startsWith('WHO-child-additional-'));
        return fentonHtml+this.chartEngines(localEntries).map(engine=>GrowthChart.referenceHTML(localEntries.filter(e=>e.result?.referenceVersion===engine.data.referenceVersion),engine,this,{compactHelp:true})+GrowthChart.html(localEntries,engine.data.referenceVersion,this)).join('')
            +(this.engine.additional&&additional.length?GrowthChart.referenceHTML(additional,this.engine.additional,this,{compactHelp:true})+GrowthChart.html(additional,this.engine.additional.data.referenceVersion,this):'');
    }
    pendingFollowupRead(entry){
        const child=entry.child,history=this.history,saving=this.saving;
        const previous=this.followupRead;
        if(previous?.entry===entry&&previous.history===history&&previous.saving===saving)return previous.promise;
        const work={entry,history,saving,promise:null};
        work.promise=Promise.resolve().then(()=>history.caseVisits(child.caseId,child.gender,child.birthDate)).finally(()=>{if(this.followupRead===work)this.followupRead=null;});
        this.followupRead=work;return work.promise;
    }
    async renderFollowup(){
        const entry=this.state.single,child=entry?.child,epoch=this.renderEpoch;if(!entry?.result)return;
        const generation=this.followupGeneration=(this.followupGeneration||0)+1;
        const current=()=>generation===this.followupGeneration&&epoch===this.renderEpoch&&this.page==='single'&&this.state.single===entry;
        const placeholders=Array.from(document.querySelectorAll('#single-results [data-single-charts],#single-results [data-single-history]'));
        for(const node of placeholders){node.setAttribute('aria-busy','true');node.innerHTML=this.loadingSkeletonHTML(node.hasAttribute('data-single-charts')?'chart':'table');}
        let result;
        try{result=child.caseId?await this.pendingFollowupRead(entry):{entries:[entry],identityConflict:false};}
        catch(error){if(current())for(const node of placeholders){node.removeAttribute('aria-busy');node.innerHTML='<p class="notice warn">'+this.esc(this.t('historyReadFailed'))+'</p>';}throw error;}
        finally{if(current())for(const node of placeholders)node.removeAttribute('aria-busy');}
        const {entries,identityConflict}=result;
        if(!current())return;
        const target=document.getElementById('single-results');if(!target)return;
        const visits=target.querySelector('[data-single-visits]'),charts=target.querySelector('[data-single-charts]');
        if(visits&&child.caseId)visits.innerHTML=identityConflict?`<p class="notice warn">${this.t('followupIdentityWarning')}</p>`:'';
        if(charts)charts.innerHTML=this.chartsHTML(entry.result.referenceFamily==='FENTON2025'?[entry]:(entries.length?entries:[entry]));
        const history=target.querySelector('[data-single-history]');
        if(history){
            const rows=entries.length?entries:[entry],e=v=>this.esc(v);
            const ageKey=row=>row.result?.fentonMode==='birthsize'?'fentonBirthAgeDays':row.result?.intergrowthContext||row.result?.referenceFamily==='FENTON2025'?'postmenstrualDays':'ageDays';
            const types=new Set(rows.map(ageKey)),singleType=types.size===1,showPb=rows.some(row=>!FentonUI?.isFentonProfile(row.child.growthProfile)&&Number.isFinite(row.result?.nutrition?.muacMm));
            const rowAge=(c,r)=>{const key=ageKey({child:c,result:r});const value=key==='ageDays'?c.ageDays:r?.gaDays??r?.intergrowthContext?.age.postmenstrualDays??c.postmenstrualDays;return (singleType?'':this.t(key)+' : ')+(value??this.t('unknown'));};
            history.innerHTML=`<div class="table-scroll"><table class="visit-history-table"><thead><tr>${['measurementDate',singleType?[...types][0]:'ageShort','weight','height',...(showPb?['muac']:[]),'referenceVersion'].map(k=>`<th scope="col">${e(this.t(k))}</th>`).join('')}</tr></thead><tbody>${rows.map(({child:c,result:r})=>`<tr><td>${e(this.calendarDate(c.measurementDate))}</td><td>${e(rowAge(c,r))}</td><td>${e(this.number(c.weight,0))}</td><td>${e(this.number(c.height,1))}</td>${showPb?`<td>${e(r?.nutrition?.muacMm==null?'—':this.number(r.nutrition.muacMm,1)+' mm')}</td>`:''}<td>${e(r?.referenceVersion||this.t('unknown'))}</td></tr>`).join('')}</tbody></table></div>`;
        }
    }
    updateConnection(){
        const online=navigator.onLine;
        for(const id of ['connection','menu-connection']){const badge=document.getElementById(id);if(badge){badge.dataset.connection=online?'online':'offline';badge.innerHTML=`<span class="dot" aria-hidden="true"></span>${this.t(online?'online':'offline')}`;}}
        for(const el of document.querySelectorAll('[data-fenton-notice]')){
            el.hidden=online;
            el.textContent=this.t('fentonOfflineNotice');
        }
    }
    invalidateFentonPending() {
        this.fentonSingleSeq=(this.fentonSingleSeq||0)+1;
        this.fentonBatchSeq=(this.fentonBatchSeq||0)+1;
        this.fentonChartSeq=(this.fentonChartSeq||0)+1;
        this.fentonAbortController?.abort();
        this.fentonAbortController=null;
        this.fentonChartAbortController?.abort();
        this.fentonChartAbortController=null;
        this.setFentonBusy('single',false);
    }
    static collectFentonSeries(child, entries, { includeCurrent = false } = {}) {
        const caseId=String(child?.caseId||'').trim();
        if(!caseId)return includeCurrent?[child]:[];
        const currentVisitId=child.visitId||child.id;
        const currentObsId=child.observationId||currentVisitId;
        const byVisit=new Map();
        for(const e of entries||[]){
            if(!e?.child||e.result?.referenceFamily!=='FENTON2025')continue;
            const c=e.child;
            if(String(c.caseId||'').trim()!==caseId)continue;
            if(c.gender!==child.gender||c.growthProfile!==child.growthProfile)continue;
            if(String(c.name||'').trim()!==String(child.name||'').trim()||String(c.birthDate||'')!==String(child.birthDate||''))continue;
            const vid=c.visitId||c.id;
            const oid=c.observationId||vid;
            if(!vid)continue;
            // Exclude ONLY the same visit identity; preserve distinct legitimate visits at the same PMA.
            if(!includeCurrent&&(vid===currentVisitId||oid===currentObsId))continue;
            if(!byVisit.has(vid))byVisit.set(vid,c);
        }
        if(includeCurrent)byVisit.set(currentVisitId,child);
        return [...byVisit.values()];
    }
    setFentonBusy(prefix,busy,controller=this.fentonAbortController) {
        const center=globalThis.ZScoreNotices;
        if(!busy){center?.clear('fenton-progress');return;}
        if(!controller||controller.signal.aborted)return;
        center?.clear('fenton-progress');
        center?.push(this.t('fentonLoading'),{kind:'info',scope:'fenton-progress',actionLabel:this.t('cancel'),onAction:()=>{
            if(this.fentonAbortController!==controller||controller.signal.aborted)return;
            controller.abort();
            center.clear('fenton-progress');
            this.toast('fentonCancelledNotice');
        }});
    }
    async submitFentonSingle() {
        if(!FentonUI?.isEnabled()){this.toast('fentonNotActivated',true);return;}
        if(typeof navigator!=='undefined'&&navigator.onLine===false){this.formError('single','fentonOfflineNotice');return;}
        const workspace=this.state;
        let child;try{child=FentonUI.normalizeChild(workspace.draft);}catch(error){this.formError('single',error);return;}
        this.fentonAbortController?.abort();
        this.setFentonBusy('single',false);
        const controller=new AbortController();
        this.fentonAbortController=controller;
        const seq=this.fentonSingleSeq=(this.fentonSingleSeq||0)+1;
        const isCurrent=()=>this.fentonSingleSeq===seq&&!controller.signal.aborted&&this.state===workspace&&this.page==='single'&&this.state.draft?.growthProfile===child.growthProfile;
        const confirmed=await this.confirmAction(this.t('fentonConfirmOnline'));
        if(!isCurrent())return;
        if(!confirmed){this.toast('fentonCancelledNotice');return;}
        let visits=[child];
        if(child.caseId){
            try{
                const hist=await this.history.caseVisits(child.caseId,child.gender,child.birthDate||'');
                if(!isCurrent())return;
                const prior=WorkspaceApp.collectFentonSeries(child,hist.entries,{includeCurrent:false});
                if(prior.length)visits=[...prior,child];
            }catch(_){/* Keep current visit independent if history read fails. */}
        }
        if(!isCurrent())return;
        this.setFentonBusy('single',true,controller);
        try{
            const rec=visits.length>1
                ?await FentonUI.calculateLongitudinal(visits,{targetVisitId:child.visitId,language:this.prefs.language,explicit:true,signal:controller.signal})
                :await FentonUI.calculateSingle(child,{language:this.prefs.language,explicit:true,signal:controller.signal});
            if(!isCurrent())return;
            const result=FentonUI.toEntryResult(child,rec);
            this.state.single={child,result};
            this.state.draft.visitId=child.visitId;
            this.state.stale=false;
            
            await this.saveImmediate('calculated');
            if(!isCurrent())return;
            this.singleEditing=false;this.singleView='summary';
            this.render('results-title');
            const entry=this.state.single;
            if(result.status==='complete'&&!workspace.stale)void this.requestFentonChart(entry,[entry.child],{confirmed:true,signal:controller.signal}).then(()=>{
                if(this.state===workspace&&this.state.single===entry&&!workspace.stale&&this.page==='single'){
                    const target=document.querySelector('[data-fenton-chart-preview]');
                    if(target)target.innerHTML=this.fentonPreviewHTML(entry);
                }
            }).catch(error=>{if(this.state===workspace&&this.state.single===entry&&!workspace.stale)this.toast(error,true);});
        }catch(error){
            if(!isCurrent())return;
            this.formError('single',error);
        }finally{
            if(this.fentonAbortController===controller)this.fentonAbortController=null;
            if(this.fentonSingleSeq===seq&&(!this.fentonAbortController||this.fentonAbortController===controller))this.setFentonBusy('single',false);
        }
    }
    async calculateMixedBatch(workspace, button) {
        button.disabled=true;this.batchComputing=true;
        this.fentonAbortController?.abort();
        this.setFentonBusy('single',false);
        const controller=new AbortController();
        this.fentonAbortController=controller;
        const seq=this.fentonBatchSeq=(this.fentonBatchSeq||0)+1;
        const isCurrent=()=>this.fentonBatchSeq===seq&&!controller.signal.aborted&&this.state===workspace&&this.page==='batch';
        try{
            const hasFenton=workspace.batch.some(e=>FentonUI?.isFentonProfile(e.child?.growthProfile));
            let explicit=false;
            if(hasFenton&&FentonUI?.isEnabled()&&(typeof navigator==='undefined'||navigator.onLine!==false)){
                explicit=await this.confirmAction(this.t('fentonConfirmOnline'));
                if(!isCurrent())return;
            }
            if(explicit)this.setFentonBusy('batch',true,controller);
            const res=await FentonUI.processMixedBatch(workspace.batch,{
                localCalculator:entry=>WorkspaceApp.retainCalculation(entry,this.engine.calculate(entry.child)),
                language:this.prefs.language,
                explicit,
                signal:controller.signal
            });
            if(!isCurrent())return;
            workspace.batch=res.entries.map((item,idx)=>{
                if(item.kind==='local')return item.output;
                const orig=workspace.batch[idx];
                return {child:orig.child,result:FentonUI.toEntryResult(orig.child,item.output)};
            });
            this.batchPane='results';
            await this.saveImmediate('calculated');
            if(!isCurrent())return;
            this.render('batch-results-title');
            if(res.summary.fentonStatus==='partial')this.toast('fentonPartialNotice',true);
            else if(res.summary.fentonStatus==='failed'&&res.summary.fentonRequested>0)this.toast(typeof navigator!=='undefined'&&navigator.onLine===false?'fentonOfflineNotice':'fentonUpstreamFailed',true);
            this.notifyBatchCalculation(workspace.batch);
        }finally{
            if(this.fentonAbortController===controller)this.fentonAbortController=null;
            if(this.fentonBatchSeq===seq){this.batchComputing=false;button.disabled=false;if(!this.fentonAbortController||this.fentonAbortController===controller)this.setFentonBusy('batch',false);}
        }
    }
    notifyBatchCalculation(entries) {
        const partial=entries.filter(e=>e.result?.status==='incomplete').length;
        if(partial)this.toast('batchPartialResults',true);
    }
    static fentonChartIdentity(entry, language) {
        const c=entry?.child,r=entry?.result;
        if(!c||r?.referenceFamily!=='FENTON2025'||!r.id||!(c.visitId||c.id))return null;
        return JSON.stringify([r.id,r.referenceVersion,r.apiVersion,r.fentonMode,c.visitId||c.id,c.observationId||'',c.id,c.measurementDate,c.birthGestationalDaysSource,c.gender,c.growthProfile,c.postmenstrualDays,c.birthGestationalDays,c.weight,c.height,c.headCircumference,language]);
    }
    cachedFentonChart(entry, language=this.prefs.language) {
        return this.fentonCharts?.get(WorkspaceApp.fentonChartIdentity(entry,language))?.image||null;
    }
    async requestFentonChart(entry, visits, {confirmed=false, signal}={}) {
        const language=this.prefs.language,key=WorkspaceApp.fentonChartIdentity(entry,language);
        if(!key||!confirmed||!FentonUI?.isEnabled())return null;
        // An individual chart is always scoped to this exact calculated visit.
        visits=[entry.child];
        this.fentonCharts??=new Map();
        const cached=this.fentonCharts.get(key);
        if(cached?.image)return cached.image;
        if(cached?.pending)return cached.pending;
        const record={pending:null,image:null};
        // Limit retained image bytes and never evict an in-flight request.
        for(const [old,item] of this.fentonCharts){if(this.fentonCharts.size<12)break;if(!item.pending)this.fentonCharts.delete(old);}
        if(this.fentonCharts.size>=12)throw Error('fentonChartBusy');
        this.fentonCharts.set(key,record);
        record.pending=(async()=>{
            const chart=await FentonUI.fetchOfficialChart(visits,{format:'jpg',language,explicit:true,signal});
            if(typeof chart.dataBase64!=='string'||!chart.dataBase64||chart.dataBase64.length>4*1024*1024)throw Error('fentonChartFailed');
            record.image=chart.dataBase64;return record.image;
        })();
        try{return await record.pending;}catch(error){if(this.fentonCharts.get(key)===record)this.fentonCharts.delete(key);throw error;}
        finally{record.pending=null;}
    }
    fentonPreviewHTML(entry) {
        const image=this.cachedFentonChart(entry);
        if(!image)return '';
        return `<fenton-image-viewer data-close-label="${this.esc(this.t('close'))}" class="fenton-image-viewer"><div class="fenton-image-controls"><output aria-hidden="true">100%</output><input type="range" min="100" max="500" step="1" value="100" aria-label="${this.esc(this.t('chartViewerZoom'))}"><button type="button" class="btn fenton-image-rotate" data-fenton-rotate aria-label="${this.esc(this.t('chartViewerRotate'))}" title="${this.esc(this.t('chartViewerRotate'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10a9 9 0 1 1 3 8M3 4v6h6"/></svg></button></div><div class="fenton-image-stage" tabindex="0" role="group" aria-label="${this.esc(this.t('chartViewerHelp'))}"><img class="fenton-chart-img" src="data:image/jpeg;base64,${this.esc(image)}" alt="${this.esc(this.t('fentonChartJpg'))}" draggable="false"></div></fenton-image-viewer>`;
    }
    async handleFentonChart(format, button) {
        const workspace=this.state,entry=workspace.single;
        if(!entry||entry.result?.referenceFamily!=='FENTON2025'||workspace.stale)return;
        const current=()=>this.state===workspace&&this.state.single===entry&&!workspace.stale&&this.page==='single';
        if(!this.cachedFentonChart(entry)&&!this.fentonCharts?.get(WorkspaceApp.fentonChartIdentity(entry,this.prefs.language))?.pending){
            if(!await this.confirmAction(this.t('fentonConfirmOnline'))||!current())return;
        }
        button.disabled=true;
        try{
            const cached=this.cachedFentonChart(entry);
            const image=cached||await this.requestFentonChart(entry,[entry.child],{confirmed:true});
            if(current()&&image){const target=document.querySelector('[data-fenton-chart-preview]');if(target)target.innerHTML=this.fentonPreviewHTML(entry);}
        }catch(error){if(current())this.toast(error,true);}
        finally{button.disabled=false;}
    }
    updateOfflineStatus(){document.querySelectorAll('[data-offline-status]').forEach(el=>{el.textContent=this.t(this.offlineState);});document.querySelectorAll('[data-mobile-offline-status]').forEach(el=>{el.textContent=this.t(this.offlineState==='offlineFailed'?'mobileOfflineFailed':this.offlineState);});this.updateInstallStatus();}
    releaseRevision(){const value=globalThis.document?.querySelector?.('meta[name="zscore-release-revision"]')?.content;return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:null;}
    restorePendingUpdate(){
        const from=this.releaseRevision();if(!from)return;
        try{const value=JSON.parse(localStorage.getItem('zscore-pending-release-v1')||'null');
            if(!value||!(/^[a-f0-9]{64}$/.test(value.from))||!(value.target===null||/^[a-f0-9]{64}$/.test(value.target))||!['normal','important','critical'].includes(value.severity))return;
            if(value.target===from||value.target===null&&value.from!==from){localStorage.removeItem('zscore-pending-release-v1');return;}
            this.pendingUpdate={from,target:value.target,version:/^\d+\.\d+\.\d+$/.test(value.version||'')?value.version:null,severity:value.severity};
        }catch(_){}
    }
    rememberPendingUpdate(meta=null){
        const from=this.releaseRevision(),prior=this.pendingUpdate;
        this.pendingUpdate={from,target:meta?.revision??prior?.target??null,version:meta?.version??prior?.version??null,severity:meta?.updateSeverity??prior?.severity??'normal'};
        if(from)try{localStorage.setItem('zscore-pending-release-v1',JSON.stringify(this.pendingUpdate));}catch(_){}
    }
    clearPendingUpdate(){this.pendingUpdate=null;try{localStorage.removeItem('zscore-pending-release-v1');}catch(_){}}
    async inspectPublishedRelease(){
        const current=this.releaseRevision();if(!current)return;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
        try{
            const response=await fetch(new URL('release-manifest.json',document.baseURI),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});
            if(!response.ok)throw Error('updateFailed');
            const meta=await response.json();
            if(meta?.format!==1||typeof meta.revision!=='string'||! /^[a-f0-9]{64}$/.test(meta.revision)||typeof meta.id!=='string'||! /^[a-f0-9]{64}$/.test(meta.id)||! /^\d+\.\d+\.\d+$/.test(meta.version)||!['normal','important','critical'].includes(meta.updateSeverity))return;
            if(meta.revision!==current){this.rememberPendingUpdate(meta);if(!('serviceWorker' in navigator))this.reloadAvailable=true;}
            else if(!this.offlineRegistration?.waiting&&!this.offlineRegistration?.installing&&!this.reloadAvailable)this.clearPendingUpdate();
            this.updateUpdateStatus();
        }finally{clearTimeout(timer);}
    }
    acceptReleaseProgress(event){
        const worker=this.offlineRegistration?.installing, data=event.data;
        if(!worker||event.source!==worker||data?.type!=='RELEASE_INSTALL_PROGRESS'||! /^[a-f0-9]{64}$/.test(data.revision||'')||!['downloading','committing'].includes(data.phase)||!Number.isSafeInteger(data.total)||data.total<1||data.total>10000||!Number.isSafeInteger(data.done)||data.done<0||data.done>data.total||data.phase==='committing'&&data.done!==data.total)return false;
        const prior=this.updateProgress;
        if(prior?.worker===worker&&(prior.revision!==data.revision||prior.total!==data.total||prior.done>data.done||prior.phase==='committing'&&data.phase!=='committing'))return false;
        this.updateProgress={worker,revision:data.revision,phase:data.phase,done:data.done,total:data.total};
        this.paintUpdateProgress();return true;
    }
    updateProgressState(){
        const worker=this.offlineRegistration?.installing,p=this.updateProgress;
        if(worker&&p?.worker===worker){
            if(p.phase==='committing')return {label:this.t('updateFinalizing'),total:null,done:null};
            return {label:this.t('updateVerifiedFiles').replace('{done}',this.number(p.done,0)).replace('{total}',this.number(p.total,0)),total:p.total,done:p.done};
        }
        return {label:this.t('updatePreparing'),total:null,done:null};
    }
    updateProgressHTML(){
        const p=this.updateProgressState();
        return `<div class="release-progress" data-release-progress data-indeterminate="${p.total===null}"><div class="release-progress-track"><progress aria-label="${this.esc(this.t('updateDownloading'))}" ${p.total===null?'':`max="${p.total}" value="${p.done}"`}></progress></div><span class="release-progress-label" aria-live="off">${this.esc(p.label)}</span></div>`;
    }
    paintUpdateProgress(){
        const p=this.updateProgressState();
        for(const host of document.querySelectorAll('[data-release-progress]')){
            host.dataset.indeterminate=String(p.total===null);const bar=host.querySelector('progress'),label=host.querySelector('.release-progress-label');
            if(bar){if(p.total===null){bar.removeAttribute('value');bar.removeAttribute('max');}else{bar.max=p.total;bar.value=p.done;}}
            if(label&&label.textContent!==p.label)label.textContent=p.label;
        }
    }
    cancelUpdateRetry(){if(this.updateRetryTimer!=null)clearTimeout(this.updateRetryTimer);this.updateRetryTimer=null;}
    scheduleDetectedUpdate(){
        if(this.updateRetryTimer!=null||!this.pendingUpdate||this.reloadAvailable||this.offlineRegistration?.waiting||this.offlineRegistration?.installing||this.updateApplying||this.updateError||navigator.onLine===false||!('serviceWorker' in navigator))return;
        const target=this.pendingUpdate.target??'unknown';if(this.updateRetryTarget!==target){this.updateRetryTarget=target;this.updateRetryCount=0;}
        const count=this.updateRetryCount||0;
        if(count>=2){this.updateError='updateFailedHelp';return;}
        this.updateRetryCount=count+1;
        this.updateRetryTimer=setTimeout(()=>{this.updateRetryTimer=null;if(this.pendingUpdate&&!this.reloadAvailable&&!this.offlineRegistration?.waiting&&!this.offlineRegistration?.installing&&navigator.onLine!==false)void this.checkUpdate(false);else this.updateUpdateStatus();},count===0?4000:12000);
    }
    updateNoticeState(){
        const available=!!this.offlineRegistration?.waiting||!!this.reloadAvailable,installing=!!this.offlineRegistration?.active&&this.offlineRegistration?.installing?.state==='installing';
        const detected=!!this.pendingUpdate||installing||available,error=this.updateError||'';
        const stage=this.updateApplying?'applying':detected&&!available&&globalThis.navigator?.onLine===false?'offline':error?'failed':available?'ready':installing||detected&&(this.updateChecking||this.updateRetryTimer!=null)?'downloading':detected?'detected':'';
        const title={applying:'updateSaving',failed:'updateFailed',ready:'updateReady',offline:'updateWaitingConnection',downloading:'updateDownloading',detected:'updateDetected'}[stage];
        const help={applying:'updateHelp',failed:'updateFailedHelp',ready:'updateHelp',offline:'updateWaitingHelp',downloading:'updateDownloadingHelp',detected:'updateDetectedHelp'}[stage];
        return {available,error,stage,title,help,severity:this.pendingUpdate?.severity??'normal',busy:!!this.updateApplying||!!this.updateChecking||installing||this.updateRetryTimer!=null,key:stage?JSON.stringify([stage,error,this.pendingUpdate?.target,this.updateAssetError||'']):''};
    }
    updateHTML(){
        const {available,error,stage,title,help,severity,busy,key}=this.updateNoticeState();if(!stage||this.dismissedUpdateKey===key)return '';
        const warning=error||stage==='offline'||severity!=='normal',action=available?'apply-update':'check-update';
        const button=this.updateApplying?'updateSaving':available?'updateApply':stage==='downloading'?'updateDownloading':'updateRetry';
        return `<div class="notice update-toast ${warning?'warn':'recovery'}" role="${error||severity==='critical'?'alert':'status'}"><div class="update-toast-heading"><strong>${this.t(title)}</strong></div><p>${this.t(help)}</p>${stage==='downloading'?this.updateProgressHTML():''}${severity!=='normal'?`<p>${this.t(severity==='critical'?'updateCriticalNotice':'updateImportantNotice')}</p>`:''}${error&&error!=='updateFailedHelp'?`<p>${this.esc(this.t(error))}</p>`:''}<button class="btn" data-action="${action}" ${busy?'disabled':''}>${this.t(button)}</button><button class="btn" data-action="dismiss-update">${this.t('updateLater')}</button></div>`;
    }
    updateSettingsHTML(){
        const {available,error,stage,title,help,severity,busy}=this.updateNoticeState();
        return `${stage?`<div class="settings-update-state ${error||severity!=='normal'?'update-state-warning':''}" role="status"><strong>${this.t(title)}</strong>${stage==='downloading'?this.updateProgressHTML():''}<details><summary>${this.t('updateDetailsTitle')}</summary><p>${this.t(help)}</p>${severity!=='normal'?`<p>${this.t(severity==='critical'?'updateCriticalNotice':'updateImportantNotice')}</p>`:''}${error&&error!=='updateFailedHelp'?`<p>${this.esc(this.t(error))}</p>`:''}${error&&this.updateAssetError?`<p><bdi>${this.esc(this.updateAssetError)}</bdi></p>`:''}</details></div>`:''}<div class="toolbar settings-update-actions"><button class="btn" data-action="check-update" ${busy?'disabled':''}>${this.t(this.updateChecking?'settingsChecking':'updateCheck')}</button>${available?`<button class="btn primary" data-action="apply-update" ${busy?'disabled':''}>${this.t(this.updateApplying?'updateSaving':'updateApply')}</button>`:''}</div>`;
    }
    updateUpdateStatus(){
        // Retain the open update-details disclosure and avoid replacing identical controls.
        this.updateSurfaceMarkup||=new WeakMap();
        const paint=(el,html)=>{if(!el||this.updateSurfaceMarkup.get(el)===html)return;const open=el.querySelector('details')?.open;el.innerHTML=html;const details=el.querySelector('details');if(open&&details)details.open=true;this.updateSurfaceMarkup.set(el,html);};
        paint(document.getElementById('update-notice'),this.updateHTML());
        paint(document.getElementById('settings-update-status'),this.updateSettingsHTML());
    }
    startUpdateMonitoring(){
        if(this.updateMonitoring)return;this.updateMonitoring=true;
        const check=(force=false)=>{if(document.visibilityState==='hidden'||navigator.onLine===false)return;if(!force&&Date.now()-(this.lastUpdateCheck||0)<30000)return;void this.checkUpdate(false);};
        window.addEventListener('online',()=>{this.cancelUpdateRetry();this.updateRetryCount=0;this.updateUpdateStatus();check(true);});
        window.addEventListener('offline',()=>{this.cancelUpdateRetry();this.updateUpdateStatus();});
        window.addEventListener('focus',()=>check());window.addEventListener('pageshow',()=>check());
        document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check();});
        window.addEventListener('storage',event=>{if(event.key==='zscore-pending-release-v1'){if(event.newValue)this.restorePendingUpdate();check(true);this.updateUpdateStatus();}});
        this.updateMonitorTimer=setInterval(()=>check(),900000);check(true);
    }
    async checkUpdate(manual=true){
        if(this.updateChecking||this.updateApplying)return;
        if(navigator.onLine===false){this.updateUpdateStatus();if(manual&&!this.pendingUpdate)this.toast('settingsUpdateOffline',true);return;}
        this.cancelUpdateRetry();if(manual)this.updateRetryCount=0;
        this.lastUpdateCheck=Date.now();this.updateChecking=true;
        if(manual||this.pendingUpdate){this.updateError=null;this.updateAssetError='';}this.updateUpdateStatus();
        let failed=false;
        try{await this.inspectPublishedRelease();}catch(_){failed=true;}
        try{
            if(!this.offlineRegistration&&'serviceWorker' in navigator)await this.registerOffline();
            if(this.offlineRegistration&&!this.offlineRegistration.installing&&!this.offlineRegistration.waiting)await this.offlineRegistration.update();
        }catch(_){failed=true;}
        finally{
            if(failed&&(manual||this.pendingUpdate)&&!this.offlineRegistration?.waiting&&!this.offlineRegistration?.installing)this.updateError='updateFailedHelp';
            this.updateChecking=false;if(!failed)this.scheduleDetectedUpdate();this.updateUpdateStatus();
            if(manual&&!failed&&!this.updateError&&!this.pendingUpdate&&!this.offlineRegistration?.waiting)this.toast('updateChecked');
        }
    }
    activateWaitingWorker(worker){
        return new Promise((resolve,reject)=>{
            const channel=new MessageChannel(),sw=navigator.serviceWorker;
            const cleanup=()=>{clearTimeout(timer);sw.removeEventListener('controllerchange',changed);channel.port1.close();};
            const changed=()=>{cleanup();resolve();};
            const timer=setTimeout(()=>{cleanup();reject(new Error('updateFailed'));},10000);
            sw.addEventListener('controllerchange',changed);
            channel.port1.onmessage=event=>{if(event.data?.error){cleanup();reject(new Error(event.data.error));}};
            try{worker.postMessage({type:'ACTIVATE_UPDATE'},[channel.port2]);}catch(_){cleanup();reject(new Error('updateFailed'));}
        });
    }
    async applyUpdate(){
        if(this.updateApplying)return;
        const worker=this.offlineRegistration?.waiting;
        if(!worker&&!this.reloadAvailable)return;
        // Never reload an unfinished collaborative operation, an open modal or an active local edit.
        if(this.accountPanel?.canApplyReleaseUpdate?.()===false||this.batchInlineEdit||this.batchComputing||this.batchDeleting||this.csvBusy||this.csvReading||this.transferBusy||this.cryptoBusy||this.stageBusy||this.pdfBusy||this.batchCorrection?.busy||document.querySelector?.('dialog[open]:not(.collab-page-mode)')){this.updateError='updateFinishWork';this.updateUpdateStatus();return;}
        this.readForms();this.updateApplying=true;this.updateError=null;
        const root=document.getElementById('app-root');root.inert=true;this.updateUpdateStatus();
        try{
            try{await this.saveImmediate('beforeUpdate',true);}catch(_){throw new Error('updateSaveFailed');}
            if(worker)await this.activateWaitingWorker(worker);
            location.reload();
        }catch(error){this.updateError=error.message;this.toast(error.message,true);}
        finally{root.inert=false;this.updateApplying=false;this.updateUpdateStatus();}
    }
    registerOffline(){
        if(this.offlineRegistration)return Promise.resolve();
        if(this.offlineRegisterFlight)return this.offlineRegisterFlight;
        const flight=Promise.resolve().then(()=>this.setupOffline()).finally(()=>{if(this.offlineRegisterFlight===flight)this.offlineRegisterFlight=null;});
        this.offlineRegisterFlight=flight;return flight;
    }
    async setupOffline(){
        if(!('serviceWorker' in navigator)){this.offlineState='offlineFailed';this.updateOfflineStatus();return;}
        try{
            const registration=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});
            this.offlineRegistration=registration;
            const controlled=!!navigator.serviceWorker.controller;
            if(!this.offlineListeners){
                this.offlineListeners=true;
                navigator.serviceWorker.addEventListener('message',event=>{
                    if(event.data?.type==='RELEASE_INSTALL_PROGRESS'){this.acceptReleaseProgress(event);return;}
                    if(event.data?.type!=='RELEASE_INSTALL_FAILED')return;
                    this.cancelUpdateRetry();const asset=String(event.data.asset||'');
                    this.updateAssetError=/^[a-zA-Z0-9_./-]{1,200}$/.test(asset)?asset:'';
                    this.updateError='updateFailedHelp';this.updateUpdateStatus();
                });
                navigator.serviceWorker.addEventListener('controllerchange',()=>{this.offlineState='offlineReady';this.updateAssetError='';this.updateError=null;this.reloadAvailable=true;this.updateOfflineStatus();this.updateUpdateStatus();});
            }
            const inspect=()=>{
                if(registration.active){this.offlineState='offlineReady';this.updateOfflineStatus();}
                this.updateUpdateStatus();
            };
            const watchedWorkers=new WeakSet();
            const watch=worker=>{
                if(!worker||watchedWorkers.has(worker))return;watchedWorkers.add(worker);
                const isUpdate=!!registration.active;
                if(isUpdate){this.cancelUpdateRetry();this.updateProgress=null;this.rememberPendingUpdate();this.updateError=null;this.updateUpdateStatus();try{worker.postMessage({type:'RELEASE_PROGRESS_REQUEST'});}catch(_){}}
                let installed=['installed','activating','activated'].includes(worker.state);
                worker.addEventListener('statechange',()=>{
                    // A successfully installed worker becoming obsolete is normal replacement,
                    // not a failed download. An uncontrolled first-load tab may see an update
                    // activate immediately, so it must still offer the saved-work reload.
                    if(['installed','activating','activated'].includes(worker.state)){installed=true;this.cancelUpdateRetry();this.updateProgress=null;this.updateError=null;this.updateAssetError='';}
                    if(worker.state==='redundant'&&!installed){this.cancelUpdateRetry();this.updateProgress=null;if(!registration.active)this.offlineState='offlineFailed';this.updateError='updateFailedHelp';this.updateOfflineStatus();}
                    if(worker.state==='activated'){
                        if(isUpdate)this.reloadAvailable=true;
                        else if(!controlled)this.reloadAvailable=false;
                    }
                    inspect();
                });
            };
            registration.addEventListener('updatefound',()=>watch(registration.installing));
            watch(registration.installing);if(registration.waiting)this.rememberPendingUpdate();inspect();
        }catch(error){this.offlineState=navigator.serviceWorker.controller?'offlineReady':'offlineFailed';this.updateError='updateFailedHelp';this.updateOfflineStatus();this.updateUpdateStatus();console.warn('Offline setup failed',error);}
    }
}
if (typeof module !== 'undefined' && module.exports) module.exports = { WorkspaceApp };
else {
    defineFentonImageViewer();
    if(typeof ReleaseGuard==='undefined'){
        const root=document.getElementById('app-root');root.textContent='Fichiers indisponibles. Aucun calcul ouvert. Réessayez. / Files unavailable. No calculator opened. Try again. / الملفات غير متاحة. لم تُفتح أداة الحساب. أعد المحاولة.';root.setAttribute('role','alert');root.className='startup';
        const retry=document.createElement('button');retry.className='btn';retry.textContent='Réessayer / Try again / أعد المحاولة';retry.addEventListener('click',()=>location.reload());root.append(retry);
    }else try{if(ReleaseGuard.failed)throw new Error('releaseInvalid');const workspaceApp=new WorkspaceApp();workspaceApp.init();}catch(_){ReleaseGuard.fail();}
}
