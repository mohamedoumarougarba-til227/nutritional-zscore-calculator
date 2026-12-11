'use strict';
const {PDFManager}=require('../../src/js/services/pdf-manager.js');
const {model}=require('./result-view.cjs'),{fail}=require('./contract.cjs');
const L={
fr:{title:'Rapport de croissance',compact:'Synthèse du lot',local:'Référentiels locaux',external:'Fenton 2025 — calcul externe',simulation:'SIMULATION — NON CLINIQUE',visit:'Visite',measure:'Mesure',age:'Âge post-menstruel (sem. + j)',birthAge:'Âge gestationnel à la naissance (sem. + j)',value:'Valeur',weightG:'Poids (g)',lengthCm:'Longueur (cm)',headCm:'Périmètre crânien (cm)',mode:'Mode',growth:'Suivi de croissance',birthsize:'Mesures à la naissance',reference:'Référence',api:'API',app:'Application',unknown:'Non renseignée',note:'Résultats numériques externes conservés sans recalcul. Dépistage non applicable à Fenton. Courbes officielles séparées.'},
en:{title:'Growth report',compact:'Batch summary',local:'Local references',external:'Fenton 2025 — external calculation',simulation:'SIMULATION — NOT CLINICAL',visit:'Visit',measure:'Measurement',age:'Postmenstrual age (weeks + days)',birthAge:'Gestational age at birth (weeks + days)',value:'Value',weightG:'Weight (g)',lengthCm:'Length (cm)',headCm:'Head circumference (cm)',mode:'Mode',growth:'Growth monitoring',birthsize:'Birthsize',reference:'Reference',api:'API',app:'Application',unknown:'Not provided',note:'External numerical results retained without recalculation. Screening not applicable to Fenton. Official charts are separate.'},
ar:{title:'تقرير النمو',compact:'ملخص الدفعة',local:'المراجع المحلية',external:'Fenton 2025 — حساب خارجي',simulation:'محاكاة — ليست للاستخدام السريري',visit:'زيارة',measure:'القياس',age:'العمر التالي للحيض (أسابيع + أيام)',birthAge:'العمر الحملي عند الولادة (أسابيع + أيام)',value:'القيمة',weightG:'الوزن (غ)',lengthCm:'الطول (سم)',headCm:'محيط الرأس (سم)',mode:'الوضع',growth:'متابعة النمو',birthsize:'القياسات عند الولادة',reference:'المرجع',api:'الواجهة',app:'التطبيق',unknown:'غير متوفر',note:'النتائج الرقمية الخارجية دون إعادة حساب. التحري غير منطبق على Fenton. الرسوم الرسمية منفصلة.'}};
function projection(entries,options={}){
 const {language='fr',layout='detailed',testOnly=false,verify}=options;
 if(!Object.hasOwn(L,language)||!['detailed','compact'].includes(layout)||!Array.isArray(entries)||!entries.length||entries.length>5000)fail('mixedPdf');
 const l=L[language],sections=[];let total=0;
 entries.forEach((e,index)=>{
  if(e.kind==='local'){
   if(!e.entry?.child||e.entry.child.growthProfile==='fenton'||e.entry.result?.referenceFamily==='FENTON2025')fail('mixedPdf');
   const m=PDFManager.model([e.entry],options),r=m.rows[0];
   sections.push({kind:'local',index:index+1,heading:l.local,head:[m.t('pdfIdentity'),m.t('pdfMeasures'),m.t('growthResults'),m.t('pdfNotes')],body:[[r.identity.join('\n'),(layout==='compact'?r.briefMeasures:r.measures).join('\n'),m.indicators.map((k,i)=>m.t(k)+': '+r.scores[i]+(r.percentiles[i]?'\n'+r.percentiles[i]:'')).join('\n'),[r.screening,...r.notes,...m.provenances.flat()].join('\n')]]});
   total++;return;
  }
  if(e.kind!=='fenton')fail('mixedPdf');
  const m=model(e.input,e.result),p=m.provenance;
  if(!testOnly&&(p.source!=='official'||typeof verify!=='function'||verify(e.input,e.result)!==true))fail('exportUnverified');
  if(m.rows.length>15000-total)fail('mixedPdfSize');total+=m.rows.length;
  sections.push({kind:'fenton',index:index+1,heading:l.external,provenance:[l.mode+': '+l[m.mode],l.reference+': '+(p.referenceVersion??l.unknown),l.api+': '+(p.apiVersion??l.unknown),l.app+': '+p.appVersion],head:[l.visit,m.mode==='birthsize'?l.birthAge:l.age,l.measure,l.value,'Z','P','ΔZ'],body:m.rows.map(r=>[r.infant+'/'+r.observation,Math.floor(r.ageDays/7)+' + '+r.ageDays%7,l[r.measure],r.value,r.z,r.percentile,r.delta??'—']),note:l.note});
 });
 return {language,layout,simulation:testOnly===true,sections,title:layout==='compact'?l.compact:l.title};
}
// Actual PDF bytes using the project's existing pinned jsPDF, AutoTable, Amiri fonts.
// Separate candidate builder, not yet the public PDFManager dispatch or chart integration.
function build(entries,options,{jsPDF,autoTable,fonts,now=new Date()}={}){
 if(options?.testOnly!==true)fail('mixedPdfDisabled');
 if(typeof jsPDF!=='function'||typeof autoTable!=='function'||!fonts?.[0]||!fonts?.[1])fail('pdfUnavailable');
 const m=projection(entries,options),l=L[m.language],rtl=m.language==='ar';
 const doc=new jsPDF({orientation:entries.length>1||m.layout==='compact'?'landscape':'portrait',unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true});
 for(const [i,style] of ['normal','bold'].entries()){const name='Amiri-'+style+'.ttf';doc.addFileToVFS(name,fonts[i]);doc.addFont(name,'Amiri',style);}
 doc.setFont('Amiri','normal');doc.setLanguage(m.language);doc.setCreationDate(now);
 const bidi=new jsPDF.__bidiEngine__({isInputVisual:false,isOutputVisual:true,isOutputRtl:false,isSymmetricSwapping:true}),draw=doc.text.bind(doc);
 const visual=v=>{const s=PDFManager.clean(v);return /^-?\d+(?:\.\d+)?$/.test(s)?s:bidi.doBidiReorder(doc.processArabic(s));};
 doc.text=(v,x,y,o={})=>draw(Array.isArray(v)?v.map(visual):visual(v),x,y,{...o,isInputVisual:true,isOutputVisual:true,isOutputRtl:false});
 const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight(),margin=12,lead=rtl?width-margin:margin;
 const align=rtl?'right':'left';let y=30;const headed=new Set();
 function header(){const p=doc.internal.getCurrentPageInfo().pageNumber;if(headed.has(p))return;headed.add(p);doc.setFont('Amiri','bold');doc.setFontSize(14);doc.setTextColor(23,99,72);doc.text('Z-Score Niger — '+m.title,lead,10,{align});doc.setFontSize(10);doc.setTextColor(145,40,30);doc.text(l.simulation,lead,17,{align});doc.setDrawColor(205,216,210);doc.line(margin,22,width-margin,22);}
 function text(v,size=10,bold=false){doc.setFont('Amiri',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(35,50,45);const lines=doc.splitTextToSize(PDFManager.clean(v),width-2*margin);if(y+lines.length*5>height-18){doc.addPage();header();y=30;}doc.text(lines,lead,y,{align});y+=lines.length*5+2;}
 header();
 for(const s of m.sections){
  if(y>height-55){doc.addPage();header();y=30;}
  text(s.index+' · '+s.heading,12,true);
  if(s.provenance)for(const p of s.provenance)text(p,9);
  const reorder=row=>rtl?[...row].reverse():row;
  autoTable(doc,{startY:y,head:[reorder(s.head)],body:s.body.map(reorder),theme:'grid',margin:{top:28,bottom:16,left:margin,right:margin},styles:{font:'Amiri',fontSize:9,halign:align,overflow:'linebreak',cellPadding:2},headStyles:{fontStyle:'bold',fillColor:[23,99,72],textColor:255},rowPageBreak:'avoid',showHead:'everyPage',willDrawPage:header});
  y=doc.lastAutoTable.finalY+5;if(s.note)text(s.note,9);y+=5;
 }
 const bytes=new Uint8Array(doc.output('arraybuffer'));return {bytes,pages:doc.getNumberOfPages(),simulation:true};
}
module.exports={projection,build};
