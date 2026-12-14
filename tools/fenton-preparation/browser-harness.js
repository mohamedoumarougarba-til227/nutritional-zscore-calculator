
const form=document.querySelector('form'),lang=document.documentElement.lang,results=document.querySelector('#fixture-results');
let pending=null,confirmed=false,remote=0,local=0,sendResolve=null,runner=null;
window.fixture={counts:()=>({remote,local}),release:()=>{if(sendResolve){const f=sendResolve;sendResolve=null;f();}},isConfirmed:()=>confirmed};
const connector=FentonFixture.dom.decorate(form,{lang,testOnly:true,confirm:copy=>new Promise(resolve=>{
  const d=document.querySelector('#fixture-consent');d.querySelector('h2').textContent=copy.title;d.querySelector('p').textContent=copy.body;d.querySelector('[value=yes]').textContent=copy.yes;d.querySelector('[value=no]').textContent=copy.no;pending=resolve;d.showModal();
}),changed:s=>{confirmed=s.confirmed;}});
document.querySelector('#fixture-consent').addEventListener('close',e=>{const f=pending;pending=null;f?.(e.target.returnValue==='yes');e.target.returnValue='';});
function response(r){return {version:1,requestId:r.requestId,rows:r.infants.flatMap(i=>i.observations.map(o=>({infantId:i.infantId,observationId:o.observationId,metrics:Object.fromEntries(Object.keys(o.measures).map(k=>[k,{z:'-0.415',percentile:'34'}]))})))};}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(!connector.selected()||runner)return;
 const button=document.querySelector('#fixture-calculate');button.disabled=true;
 const draft=Object.fromEntries(new FormData(form));draft.fentonConfirmed=confirmed;draft.growthProfile='fenton';
 const entries=form.id==='batch-form'?[{child:{growthProfile:'who'}},{child:draft}]:[{child:draft}];
 let n=0;
 runner=FentonFixture.controller.createController({testOnly:true,localCalculate:()=>{local++;return {fixture:true};},send:r=>{remote++;return new Promise(resolve=>{sendResolve=()=>resolve(response(r));});},serialize:JSON.stringify,maxBytes:100000,tokenFactory:()=> (++n).toString(16).padStart(32,'0'),schedule:(f,ms)=>{const t=setTimeout(f,ms);return ()=>clearTimeout(t);}});
 try{
 const out=await runner.run(entries,{explicit:true,online:true,onProgress:p=>{results.innerHTML=FentonFixture.progress.render({lang,rows:p.rows,busy:true});}});
 results.innerHTML=FentonFixture.progress.render({lang,rows:out.rows,busy:false});window.fixture.last=out;
 }catch(e){results.textContent='Fixture error: '+e.message;window.fixture.error=e.message;}finally{runner=null;button.disabled=false;}
});
