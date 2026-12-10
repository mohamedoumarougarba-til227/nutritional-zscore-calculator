'use strict';
const {fail}=require('./contract.cjs');
const TEXT={
fr:{title:'Référentiel Fenton 2025',body:'Ce référentiel utilise un service de calcul externe. Une connexion Internet est nécessaire pour calculer et récupérer les documents. Les résultats déjà enregistrés pourront être consultés hors ligne. Les mesures nécessaires seront transmises uniquement lors d’un calcul demandé. Continuer ?',yes:'Oui, continuer',no:'Non, utiliser OMS',calculating:'Calcul Fenton en cours…',documents:'Résultats disponibles. Récupération des documents…',offline:'Connexion requise pour un nouveau calcul Fenton.',unsupported:'Dépistage nutritionnel non applicable à cette référence. Les autres mesures ne sont pas utilisées pour le calcul Fenton.'},
en:{title:'Fenton 2025 reference',body:'This reference uses an external calculation service. Internet access is required to calculate and retrieve documents. Previously saved results may be viewed offline. Required measurements are transmitted only when a calculation is requested. Continue?',yes:'Yes, continue',no:'No, use WHO',calculating:'Fenton calculation in progress…',documents:'Results available. Retrieving documents…',offline:'Internet access is required for a new Fenton calculation.',unsupported:'Nutrition screening is not applicable to this reference. Other measurements are not used for the Fenton calculation.'},
ar:{title:'مرجع Fenton 2025',body:'يستخدم هذا المرجع خدمة حساب خارجية. يلزم الاتصال بالإنترنت لإجراء الحساب واسترجاع المستندات. يمكن الاطلاع على النتائج المحفوظة سابقًا دون اتصال. تُرسل القياسات اللازمة فقط عند طلب الحساب. هل تريد المتابعة؟',yes:'نعم، متابعة',no:'لا، استخدام مرجع منظمة الصحة العالمية',calculating:'جارٍ إجراء حساب Fenton…',documents:'النتائج متاحة. جارٍ استرجاع المستندات…',offline:'يلزم الاتصال بالإنترنت لإجراء حساب Fenton جديد.',unsupported:'التحري التغذوي غير منطبق على هذا المرجع. لا تُستخدم القياسات الأخرى في حساب Fenton.'}};
function copy(lang){if(!Object.hasOwn(TEXT,lang))fail('language');return {...TEXT[lang],dir:lang==='ar'?'rtl':'ltr'};}
// Pure selection plan; confirmation is per visit, NOT a global preference or privacy authorization.
function choose(profile,decision){
  if(!['who','us','intergrowth','fenton'].includes(profile))fail('profile');
  if(profile!=='fenton')return {profile,requiresConfirmation:false};
  if(decision===undefined)return {profile:null,requiresConfirmation:true};
  if(decision!==true&&decision!==false)fail('confirmation');
  return {profile:decision?'fenton':'who',requiresConfirmation:false};
}
function fields(profile,mode='growth'){
  if(!['who','us','intergrowth','fenton'].includes(profile))fail('profile');
  if(profile!=='fenton')return {kind:'existing'};
  if(!['growth','birthsize'].includes(mode))fail('mode');
  return {kind:'fenton',local:['caseId','name','measurementDate','birthDate'],sent:['sex','ageDays','weightG','lengthCm','headCm'],ageModes:mode==='birthsize'?['birth']:['pma','elapsed','dates'],screening:'notApplicable',supplementary:'localOnly',unsupportedForFenton:['muac','oedema','position','tricepsSkinfold','subscapularSkinfold']};
}
module.exports={copy,choose,fields};
