/** Loaded before the application; errors never authorize calculations or erase local work. */
class ReleaseGuard {
    static failed = false;
    static installPrompt = null;
    static captureInstallOffer(event,notify) {
        // Do not cancel the browser's native installation promotion.
        // Keep the optional in-app route while this offer is available.
        this.installPrompt=event;
        notify();
        if(event.userChoice&&typeof event.userChoice.then==='function'){
            const clear=()=>{if(this.installPrompt===event){this.installPrompt=null;notify();}};
            event.userChoice.then(clear,clear);
        }
    }
    static preferredLanguage(saved,legacy) {
        const supported=['fr','en','ar'];
        for(const choice of [saved,legacy])if(supported.includes(choice))return choice;
        return 'en';
    }
    static preferredTheme(saved) {
        return ['light','dark','system'].includes(saved)?saved:'light';
    }
    static isReleaseResource(target,baseURI=document.baseURI) {
        const script=target?.tagName==='SCRIPT',style=target?.tagName==='LINK'&&target.getAttribute('rel')==='stylesheet';
        if((!script&&!style)||!/^sha256-[A-Za-z0-9+/]{43}=$/.test(target.getAttribute('integrity')||''))return false;
        try{const base=new URL(baseURI),url=new URL(target.getAttribute(script?'src':'href'),base);return url.protocol===base.protocol&&url.origin===base.origin&&url.pathname.startsWith(new URL('.',base).pathname);}catch(_){return false;}
    }
    static waitWorker(worker,states) {
        if(states.includes(worker.state))return Promise.resolve();
        return new Promise((resolve,reject)=>{
            const finish=error=>{clearTimeout(timer);worker.removeEventListener('statechange',inspect);error?reject(error):resolve();};
            const inspect=()=>{if(states.includes(worker.state))finish();else if(worker.state==='redundant')finish(Error('repairFailed'));};
            const timer=setTimeout(()=>finish(Error('repairFailed')),120000);worker.addEventListener('statechange',inspect);inspect();
        });
    }
    static async repair() {
        if(this.repairing)return;this.repairing=true;
        const lang=document.documentElement.lang,copy={fr:['Réparation des fichiers… Les dossiers et sauvegardes ne sont pas effacés.','Réparation impossible pour le moment. Vérifiez Internet et fermez les autres onglets de cette application, puis réessayez. Ne supprimez pas les données du site.'],en:['Repairing application files… Records and backups are not erased.','Repair is unavailable now. Check your connection and close other tabs of this app, then retry. Do not clear site data.'],ar:['جارٍ إصلاح ملفات التطبيق… لا تُحذف الملفات أو النسخ الاحتياطية.','تعذر الإصلاح حاليًا. تحقق من الإنترنت وأغلق علامات تبويب التطبيق الأخرى ثم أعد المحاولة. لا تمسح بيانات الموقع.']}[lang]||null;
        const messages=copy||['Repairing application files…','Repair failed. Do not clear site data.'],status=document.getElementById('release-repair-status');
        if(status)status.textContent=messages[0];
        try{
            if(!('serviceWorker' in navigator))throw Error('repairFailed');
            const registration=await navigator.serviceWorker.register(new URL('sw.js',document.baseURI).href,{updateViaCache:'none'});
            await registration.update();
            let worker=registration.waiting||registration.installing;
            if(worker){await this.waitWorker(worker,['installed','activating','activated']);worker=registration.waiting||worker;
                if(worker.state==='installed')await new Promise((resolve,reject)=>{
                    const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('repairFailed'));},15000);
                    channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();event.data?.error?reject(Error(event.data.error)):resolve();};
                    worker.postMessage({type:'ACTIVATE_UPDATE'},[channel.port2]);
                });
                await this.waitWorker(worker,['activated']);
            }else if(!registration.active)throw Error('repairFailed');
            location.reload();
        }catch(_){if(status)status.textContent=messages[1];}
        finally{this.repairing=false;}
    }
    static async digest(bytes) {
        const hash=await crypto.subtle.digest('SHA-256',bytes);
        return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    }
    static async verifyData(paths,responses) {
        if(this.failed||paths.length!==responses.length||responses.some(r=>!r.ok))throw new Error('releaseInvalid');
        if([...document.querySelectorAll('link[rel="stylesheet"][integrity]')].some(link=>!link.sheet))throw new Error('releaseInvalid');
        let pins;try{pins=JSON.parse(document.querySelector('meta[name="zscore-data-integrity"]')?.content||'{}');}catch(_){throw new Error('releaseInvalid');}
        const bytes=await Promise.all(responses.map(r=>r.arrayBuffer())),hashes=await Promise.all(bytes.map(b=>this.digest(b)));
        if(this.failed||paths.some((path,i)=>!Object.hasOwn(pins,path)||!/^[a-f0-9]{64}$/.test(pins[path])||hashes[i]!==pins[path]))throw new Error('releaseInvalid');
        return {texts:bytes.map(b=>new TextDecoder('utf-8',{fatal:true}).decode(b)),hashes};
    }
    static fail() {
        this.failed=true;
        const root=document.getElementById('app-root');if(!root)return;
        const lang=document.documentElement.lang;
        const messages={fr:['Les fichiers de cette version sont incomplets ou incohérents. Aucun calcul n’a été ouvert. Vos sauvegardes locales restent conservées. Réessayez lorsque la version complète est disponible.','Réessayer'],
            en:['This version has incomplete or inconsistent files. No calculator was opened. Your local backups are kept. Try again when the complete version is available.','Try again'],
            ar:['ملفات هذا الإصدار غير مكتملة أو غير متوافقة. لم تُفتح أداة الحساب. تبقى نسخك المحلية محفوظة. أعد المحاولة عندما يتوفر الإصدار الكامل.','أعد المحاولة']};
        const [message,label]=messages[lang]||messages.fr;
        root.textContent='';root.setAttribute('role','alert');root.className='startup';
        const p=document.createElement('p');p.textContent=message;
        const button=document.createElement('button');button.className='btn';button.textContent=label;button.addEventListener('click',()=>location.reload());
        const repair=document.createElement('button');repair.className='btn primary';repair.textContent=({fr:'Réparer les fichiers sans effacer mes données',en:'Repair files without erasing my data',ar:'إصلاح الملفات دون مسح بياناتي'})[lang]||'Repair files without erasing my data';repair.addEventListener('click',()=>this.repair());
        const status=document.createElement('p');status.id='release-repair-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
        root.append(p,repair,button,status);
    }
}
/** One bounded, in-memory queue for transient user feedback. No application data or credentials are persisted. */
class NoticeQueue {
    constructor(clock=Date.now){this.clock=clock;this.items=[];this.sequence=0;}
    live(){const now=this.clock();this.items=this.items.filter(n=>n.until>now);return this.items.slice();}
    push(message,{kind='info',duration,scope='app',actionLabel,onAction}={}){
        if(typeof message!=='string'||!message.trim())return;
        if(!['success','info','warning','error'].includes(kind))kind='info';
        const ttl=Number.isFinite(duration)?Math.max(1500,Math.min(20000,duration)):({success:5000,info:6500,warning:8000,error:9000})[kind];
        this.live();
        this.items=this.items.filter(n=>!(n.message===message&&n.scope===scope));
        const action=typeof onAction==='function'&&typeof actionLabel==='string'&&actionLabel.trim();
        const item={id:++this.sequence,message,kind,scope,until:action?Infinity:this.clock()+ttl,...(action?{actionLabel,onAction}:{})};
        this.items.push(item);
        while(this.items.length>3){const index=this.items.findIndex(n=>!n.onAction);this.items.splice(index<0?0:index,1);}return item.id;
    }
    dismiss(id){this.items=this.items.filter(n=>n.id!==id);}
    clear(scope){this.items=scope?this.items.filter(n=>n.scope!==scope):[];}
}
class NoticeCenter {
    constructor(doc,clock=Date.now){this.doc=doc;this.queue=new NoticeQueue(clock);this.host=null;this.timer=null;this.parent=null;this.signature='';
        // Rehost above the currently active modal, including when it opens or its content is rebuilt.
        if(typeof MutationObserver==='function'){this.observer=new MutationObserver(()=>{if(this.queue.items.length&&(!this.host?.isConnected||this.parent!==this.target()||this.host.hidden))this.refresh();});this.observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});}
        doc.addEventListener('close',()=>this.refresh(),true);
    }
    target(){
        const dialogs=Array.from(this.doc.querySelectorAll('dialog[open]'));
        let modal;try{modal=dialogs.filter(d=>d.matches(':modal')).at(-1);}catch{modal=dialogs.filter(d=>!d.classList.contains('collab-page-mode')).at(-1);}
        return modal||this.doc.body;
    }
    push(message,options){const id=this.queue.push(message,options);this.refresh();return id;}
    clear(scope){this.queue.clear(scope);this.refresh();}
    dismiss(id){this.queue.dismiss(id);this.refresh();}
    refresh(){
        clearTimeout(this.timer);this.timer=null;
        const items=this.queue.live();if(!items.length){this.host?.remove();this.host=null;this.parent=null;this.signature='';return;}
        const target=this.target(),lang=this.doc.documentElement.lang,closeLabel=({fr:'Fermer la notification',ar:'إغلاق الإشعار',en:'Dismiss notification'})[lang]||'Dismiss notification';
        const signature=items.map(n=>n.id).join(',')+'|'+lang;
        if(!this.host?.isConnected||this.parent!==target){
            this.host?.remove();this.host=this.doc.createElement('div');this.host.className='zscore-notice-stack';this.host.setAttribute('aria-label',({fr:'Notifications',ar:'الإشعارات',en:'Notifications'})[lang]||'Notifications');
            this.parent=target;target.append(this.host);this.signature='';
            if(typeof this.host.showPopover==='function'){
                this.host.setAttribute('popover','manual');
                try{this.host.showPopover();}catch{this.host.removeAttribute('popover');}
            }
        }
        if(signature!==this.signature){
            this.signature=signature;this.host.replaceChildren();
            for(const item of items){
                const card=this.doc.createElement('div');card.className='zscore-notice zscore-notice-'+item.kind;
                const icon=this.doc.createElement('span');icon.className='zscore-notice-icon';icon.setAttribute('aria-hidden','true');icon.textContent=({success:'✓',info:'i',warning:'!',error:'!'})[item.kind];
                const message=this.doc.createElement('span');message.className='zscore-notice-text';message.textContent=item.message;message.setAttribute('role',item.kind==='error'?'alert':'status');message.setAttribute('aria-atomic','true');
                card.append(icon,message);
                if(item.onAction){
                    const action=this.doc.createElement('button');action.type='button';action.className='btn zscore-notice-action';action.textContent=item.actionLabel;
                    action.addEventListener('click',()=>{if(!this.queue.live().some(n=>n.id===item.id))return;this.dismiss(item.id);item.onAction();});
                    card.append(action);
                }else{
                    card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label',item.message+' — '+closeLabel);
                    card.addEventListener('click',()=>this.dismiss(item.id));
                    card.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();this.dismiss(item.id);}});
                }
                this.host.append(card);
            }
        }
        const deadline=Math.min(...items.map(n=>n.until));
        if(Number.isFinite(deadline))this.timer=setTimeout(()=>this.refresh(),Math.max(1,deadline-this.queue.clock()));
    }
}

/** Shared application confirmation. A rejected/cancelled/stale decision never grants permission.
 * This UI adds friction, not authorization; callers retain every server-side and local data guard.
 */
const confirmationCopy={
 fr:{title:'Confirmer l’action',danger:'Action sensible',yes:'Oui, confirmer',no:'Non, annuler',type:'Saisissez exactement le mot suivant pour confirmer :',wait:'Confirmation disponible dans {n} s',yesWord:'OUI',deleteWord:'SUPPRIMER'},
 en:{title:'Confirm action',danger:'Sensitive action',yes:'Yes, confirm',no:'No, cancel',type:'Type the following word exactly to confirm:',wait:'Confirmation available in {n} s',yesWord:'YES',deleteWord:'DELETE'},
 ar:{title:'تأكيد الإجراء',danger:'إجراء حساس',yes:'نعم، تأكيد',no:'لا، إلغاء',type:'اكتب الكلمة التالية للتأكيد:',wait:'التأكيد متاح خلال {n} ث',yesWord:'نعم',deleteWord:'حذف'}
};
function confirmationRequirements(language,{keyword=null,countdown=0}={}){
 const lang=Object.hasOwn(confirmationCopy,language)?language:'en',copy=confirmationCopy[lang];
 if(keyword!==null&&!['yes','delete'].includes(keyword))throw Error('invalid confirmation keyword');
 if(!Number.isInteger(countdown)||countdown<0||countdown>30)throw Error('invalid confirmation delay');
 return {lang,copy,word:keyword==='yes'?copy.yesWord:keyword==='delete'?copy.deleteWord:'',countdown};
}
function confirmationReady(word,value,now,deadline){
 return Number.isFinite(now)&&Number.isFinite(deadline)&&now>=deadline&&(!word||typeof value==='string'&&value.trim().normalize('NFC')===word.normalize('NFC'));
}
class ConfirmationDialog {
 constructor(doc){this.doc=doc;this.active=null;}
 ask(options={}){
  if(this.active||typeof options.message!=='string'||!options.message.trim())return Promise.resolve(false);
  const doc=this.doc,view=doc.defaultView;
  let rule;try{rule=confirmationRequirements(options.language||doc.documentElement.lang,options);}catch{return Promise.resolve(false);}
  const {lang,copy,word,countdown}=rule;
  const el=(tag,text='',cls='')=>{const n=doc.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const d=el('dialog','','zscore-confirm-dialog'),form=el('form','','zscore-confirm-form'),head=el('div','','zscore-confirm-head'),body=el('div','','zscore-confirm-body'),actions=el('div','','zscore-confirm-actions');
  const sensitive=options.severity==='danger';d.lang=lang;d.dir=lang==='ar'?'rtl':'ltr';d.dataset.severity=sensitive?'danger':'normal';
  d.setAttribute('aria-labelledby','zscore-confirm-title');d.setAttribute('aria-describedby','zscore-confirm-message');
  const icon=el('span',sensitive?'!':'?','zscore-confirm-icon');icon.setAttribute('aria-hidden','true');
  const title=el('h2',options.title||(sensitive?copy.danger:copy.title));title.id='zscore-confirm-title';
  head.append(icon,title);const message=el('p',options.message,'zscore-confirm-message');message.id='zscore-confirm-message';body.append(message);
  let input=null;
  if(word){const label=el('label',copy.type,'zscore-confirm-label'),token=el('strong',word,'zscore-confirm-word');label.htmlFor='zscore-confirm-input';token.dir='auto';input=el('input');input.id=label.htmlFor;input.type='text';input.autocomplete='off';input.spellcheck=false;input.maxLength=40;input.dir='auto';input.setAttribute('aria-describedby','zscore-confirm-word');token.id='zscore-confirm-word';body.append(label,token,input);}
  const status=el('p','','zscore-confirm-countdown');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.hidden=!countdown;body.append(status);
  const no=el('button',options.cancelLabel||copy.no,'btn'),yes=el('button',options.confirmLabel||copy.yes,'btn primary');no.type='button';yes.type='submit';no.dataset.confirmCancel='';yes.dataset.confirmAccept='';yes.disabled=true;
  actions.append(no,yes);form.append(head,body,actions);d.append(form);
  const opener=doc.activeElement,source=Array.from(doc.querySelectorAll('dialog[open]')).filter(x=>{try{return x.matches(':modal');}catch{return !x.classList.contains('collab-page-mode');}}).at(-1);
  const clock=()=>view.performance.now();let deadline=Infinity,timer=null,observer=null,done=false;
  const current=()=>{try{return (!source||source.open&&source.isConnected)&&(!options.isCurrent||options.isCurrent()===true);}catch{return false;}};
  return new Promise(resolve=>{
   this.active=d;
   const finish=ok=>{if(done)return;done=true;clearInterval(timer);observer?.disconnect();view.removeEventListener('pagehide',abort);if(d.open)d.close();d.remove();if(this.active===d)this.active=null;if(opener?.isConnected&&!opener.disabled)opener.focus({preventScroll:true});resolve(ok===true);};
   const abort=()=>finish(false);
   const update=()=>{if(!current()){abort();return;}const remaining=Math.max(0,Math.ceil((deadline-clock())/1000));const next=remaining?copy.wait.replace('{n}',remaining.toLocaleString(lang)):'';if(status.textContent!==next)status.textContent=next;status.hidden=!remaining;yes.disabled=!confirmationReady(word,input?.value||'',clock(),deadline);};
   no.addEventListener('click',abort);d.addEventListener('cancel',e=>{e.preventDefault();abort();});d.addEventListener('close',abort);
   form.addEventListener('submit',e=>{e.preventDefault();if(current()&&confirmationReady(word,input?.value||'',clock(),deadline))finish(true);});
   input?.addEventListener('input',update);view.addEventListener('pagehide',abort,{once:true});
   try{doc.body.append(d);d.showModal();deadline=clock()+countdown*1000;update();if(done)return;no.focus({preventScroll:true});timer=setInterval(update,100);if(typeof view.MutationObserver==='function'){observer=new view.MutationObserver(()=>{if(!d.isConnected||!d.open||!current())abort();});observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});}}catch{abort();}
  });
 }
}

if(typeof module!=='undefined'&&module.exports)module.exports={ReleaseGuard,NoticeQueue,NoticeCenter,ConfirmationDialog,confirmationRequirements,confirmationReady};
else {window.ReleaseGuard=ReleaseGuard;window.ZScoreConfirm=new ConfirmationDialog(document);
const noticeCenter=()=>window.ZScoreNotices??=new NoticeCenter(document);
document.addEventListener('DOMContentLoaded',noticeCenter,{once:true});
(() => {
    let prefs = {},legacy='';
    try { prefs = JSON.parse(localStorage.getItem('zscore-ui-v2') || '{}')||{}; } catch (_) { /* Settings are optional. */ }
    try { legacy=localStorage.getItem('zscore-app-language'); } catch (_) { /* Settings are optional. */ }
    const theme=ReleaseGuard.preferredTheme(prefs.theme);
    const dark = theme === 'dark' || theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.lang = ReleaseGuard.preferredLanguage(prefs.language,legacy);
    document.documentElement.dir = document.documentElement.lang === 'ar' ? 'rtl' : 'ltr';
    window.addEventListener('beforeinstallprompt',event=>ReleaseGuard.captureInstallOffer(event,()=>window.dispatchEvent(new Event('zscore-install-ready'))));
    window.addEventListener('appinstalled',()=>{ReleaseGuard.installPrompt=null;window.dispatchEvent(new Event('zscore-install-ready'));});
    window.addEventListener('error',event=>{
        if(ReleaseGuard.isReleaseResource(event.target))ReleaseGuard.fail();
    },true);
    document.addEventListener('DOMContentLoaded',()=>{if(ReleaseGuard.failed)ReleaseGuard.fail();});
})();
}
