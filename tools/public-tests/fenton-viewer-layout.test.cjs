const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=require('node:test'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../../src/js/workspace-app.js'),'utf8');
const code=source.slice(source.indexOf('function defineFentonImageViewer()'),source.indexOf('\nclass WorkspaceApp'));
class Node {
 constructor(){this.listeners=new Map();this.style={};this.classList={toggle(){}};this.attrs={};}
 addEventListener(k,f){this.listeners.set(k,f)}
 fire(k,e={}){this.listeners.get(k)?.({preventDefault(){},...e})}
 setAttribute(k,v){this.attrs[k]=v}
 setPointerCapture(){}
}
for(const [available,height] of [[1650,620],[950,525],[310,420],[750,200]])test(`Fenton viewer geometry ${available}×${height}`,()=>{
 const stage=Object.assign(new Node(),{clientWidth:Math.min(400,available),clientHeight:height,getBoundingClientRect:()=>({left:0,top:0})});
 const img=Object.assign(new Node(),{naturalWidth:1200,naturalHeight:1500});
 const range=Object.assign(new Node(),{value:'100'}),label=new Node(),controls={offsetWidth:44},rotate=new Node();
 let Viewer;const context={customElements:{get:()=>undefined,define:(k,c)=>Viewer=c},HTMLElement:class{},AbortController,ResizeObserver:class{observe(){} disconnect(){}},getComputedStyle:()=>({columnGap:'8px'}),clearTimeout,setTimeout};vm.createContext(context);vm.runInContext(code+'\ndefineFentonImageViewer();',context);
 const viewer=new Viewer();viewer.clientWidth=available+52;viewer.style={setProperty:(k,v)=>{stage.clientWidth=parseFloat(v)-2}};viewer.querySelector=k=>({'img':img,'.fenton-image-stage':stage,'input':range,'output':label,'.fenton-image-controls':controls,'[data-fenton-rotate]':rotate}[k]);viewer.hasAttribute=()=>true;viewer.connectedCallback();
 const fit=()=>{assert.equal(label.textContent,'100%');assert.ok(parseFloat(img.style.width)<=available||img.style.transform.includes('90deg'));};
 const initial=stage.clientWidth;fit();
 range.value='500';range.fire('input');assert.equal(label.textContent,'500%');assert.ok(stage.clientWidth<=available);assert.ok(stage.clientWidth>=initial);if(available>500)assert.ok(stage.clientWidth>initial);
 stage.fire('pointerdown',{pointerId:1,pointerType:'mouse',button:0,clientX:100,clientY:100});stage.fire('pointermove',{pointerId:1,clientX:10000,clientY:10000});stage.fire('pointerup',{pointerId:1});
 assert.ok(!img.style.transform.includes('NaN'));
 stage.fire('dblclick');fit();rotate.fire('click');fit();assert.match(img.style.transform,/rotate\(90deg\)/);rotate.fire('click');assert.match(img.style.transform,/rotate\(180deg\)/);rotate.fire('click');rotate.fire('click');assert.match(img.style.transform,/rotate\(0deg\)/);
 stage.fire('wheel',{deltaY:-100,deltaMode:0,clientX:240,clientY:310});assert.ok(Number(range.value)>100);
 stage.fire('keydown',{key:'0'});assert.equal(label.textContent,'100%');stage.fire('pointerdown',{pointerId:2,pointerType:'touch',clientX:100,clientY:100});stage.fire('pointerdown',{pointerId:3,pointerType:'touch',clientX:200,clientY:100});stage.fire('pointermove',{pointerId:3,clientX:300,clientY:100});assert.equal(label.textContent,'200%');stage.fire('pointerup',{pointerId:2});stage.fire('pointerup',{pointerId:3});viewer.disconnectedCallback();
});
