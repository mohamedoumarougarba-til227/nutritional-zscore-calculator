'use strict';
const {copy}=require('./visit-selection.cjs'),{fail}=require('./contract.cjs');
// Isolated DOM connector for the actual existing formHTML output. It is never loaded
// into the public app. Hooks are explicit and do not override WorkspaceApp state or events.
function decorate(form,{lang='fr',confirm,changed=()=>{},testOnly=false}={}){
 if(testOnly!==true)fail('fentonDisabled');
 if(!form||!['single-form','batch-form'].includes(form.id)||typeof confirm!=='function'||typeof changed!=='function')fail('formMount');
 const doc=form.ownerDocument,l=copy(lang),select=form.querySelector('[name=growthProfile]');
 if(!select||select.querySelector('[value=fenton]'))fail('formMount');
 const previous=new Map(),option=doc.createElement('option');option.value='fenton';option.textContent='Fenton 2025';select.append(option);
 const panel=doc.createElement('div');panel.className='form-grid';panel.hidden=true;panel.dataset.fentonFields='';
 const labels={fr:['Mode Fenton','Suivi de croissance','Mesures à la naissance','Âge postmenstruel (jours)','Âge gestationnel (semaines)','Jours supplémentaires','Périmètre crânien (cm)'],en:['Fenton mode','Growth monitoring','Birthsize','Postmenstrual age (days)','Gestational age (weeks)','Additional days','Head circumference (cm)'],ar:['وضع Fenton','متابعة النمو','القياسات عند الولادة','العمر التالي للحيض (أيام)','عمر الحمل (أسابيع)','الأيام الإضافية','محيط الرأس (سم)']}[lang];
 const prefix=form.id.slice(0,-5);
 function field(name,label,control){const wrap=doc.createElement('div');wrap.className='field';const lab=doc.createElement('label');lab.htmlFor=control.id=prefix+'-fenton-'+name;lab.textContent=label;control.name=name;wrap.append(lab,control);panel.append(wrap);return control;}
 const mode=doc.createElement('select');for(const [v,label] of [['growth',labels[1]],['birthsize',labels[2]]]){let o=doc.createElement('option');o.value=v;o.textContent=label;mode.append(o);}
 field('fentonMode',labels[0],mode);
 const numeric=(name,label)=>{const x=doc.createElement('input');x.type='text';x.inputMode='numeric';x.autocomplete='off';return field(name,label,x);};
 const pma=numeric('postmenstrualDays',labels[3]),weeks=numeric('gestationalAgeWeeks',labels[4]),days=numeric('gestationalAgeDays',labels[5]),head=numeric('headCircumference',labels[6]);head.inputMode='decimal';
 const age=form.querySelector('[name=ageMode]'),ageOptions=[];
 const modes={fr:'Âge postmenstruel',en:'Postmenstrual age',ar:'العمر التالي للحيض'};
 const pmaOption=doc.createElement('option');pmaOption.value='pma';pmaOption.textContent=modes[lang];
 let selected=false,waiting=false,disposed=false,generation=0,originalAge=null;
 const screening=form.querySelector('[data-field=careProtocol]'),clinical=form.querySelector('.clinical-fields'),additional=form.querySelector('.additional-fields');
 const notice=doc.createElement('p');notice.className='hint';notice.textContent=l.unsupported;notice.hidden=true;
 const target=form.querySelector('.reference-profile .form-grid');if(!target||!age)fail('formMount');target.after(panel,notice);
 // Keep original controls/values; hide and disable unsupported UI only while selected.
 function alter(node,hide){if(!node)return;if(hide){if(!previous.has(node))previous.set(node,{hidden:node.hidden,controls:[...node.querySelectorAll('input,select,button')].map(el=>[el,el.disabled])});node.hidden=true;for(const [el] of previous.get(node).controls)el.disabled=true;}else if(previous.has(node)){const s=previous.get(node);node.hidden=s.hidden;for(const [el,disabled] of s.controls)el.disabled=disabled;previous.delete(node);}}
 function ages(){
   const birth=mode.value==='birthsize',isPma=age.value==='pma';
   age.disabled=birth;
   pma.parentElement.hidden=birth||!isPma;pma.disabled=birth||!isPma;
   weeks.parentElement.hidden=!birth&&isPma;days.parentElement.hidden=!birth&&isPma;
   weeks.disabled=days.disabled=!birth&&isPma;
   for(const node of form.querySelectorAll('[data-age]')){if(!previous.has(node))previous.set(node,{hidden:node.hidden,controls:[...node.querySelectorAll('input,select,button')].map(el=>[el,el.disabled])});const show=!birth&&node.dataset.age===age.value;node.hidden=!show;for(const [el,disabled] of previous.get(node).controls)el.disabled=!show||disabled;}
 }
 function apply(on){
   const wasSelected=selected;selected=on;panel.hidden=notice.hidden=!on;
   for(const e of panel.querySelectorAll('input,select'))e.disabled=!on;
   if(on){
     if(!wasSelected)originalAge={value:age.value,disabled:age.disabled};
     if(!age.querySelector('[value=pma]'))age.append(pmaOption);
     for(const o of age.options)if(['months','totalMonths'].includes(o.value)){ageOptions.push([o,o.disabled,o.hidden]);o.disabled=o.hidden=true;}
     if(!['days','dates','pma'].includes(age.value))age.value='pma';
     for(const node of [screening,clinical,additional,form.querySelector('[data-field=muac]'),form.querySelector('[data-field=oedema]'),form.querySelector('[data-field=position]')])alter(node,true);
     ages();
   }else{
     for(const node of [...previous.keys()])alter(node,false);
     for(const [o,disabled,hidden] of ageOptions.splice(0)){o.disabled=disabled;o.hidden=hidden;}
     if(wasSelected&&originalAge){age.value=originalAge.value;age.disabled=originalAge.disabled;originalAge=null;}
     pmaOption.remove();
   }
   changed({profile:on?'fenton':select.value,confirmed:on});
 }
 async function selection(e){
   if(disposed)return;
   if(select.value!=='fenton'){generation++;waiting=false;select.disabled=false;apply(false);return;}
   e.stopImmediatePropagation();
   if(waiting||selected)return;waiting=true;select.disabled=true;const epoch=++generation;
   let yes=false;try{yes=await confirm(l)===true;}catch(_){}
   if(disposed||epoch!==generation)return;
   waiting=false;select.disabled=false;select.value=yes?'fenton':'who';apply(yes);select.focus();
 }
 function changeAge(e){if(selected){e.stopImmediatePropagation();ages();}}
 function changeMode(){if(selected)ages();}
 select.addEventListener('change',selection);age.addEventListener('change',changeAge);mode.addEventListener('change',changeMode);apply(false);
 return {selected:()=>selected,dispose(){disposed=true;generation++;select.removeEventListener('change',selection);age.removeEventListener('change',changeAge);mode.removeEventListener('change',changeMode);select.disabled=false;if(select.value==='fenton')select.value='who';apply(false);option.remove();panel.remove();notice.remove();}};
}
module.exports={decorate};
