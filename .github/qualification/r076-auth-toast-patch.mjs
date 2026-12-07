import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const panel='src/js/components/collaboration-account.js',css='src/css/workspace.css',test='tools/public-tests/collaboration-account.test.cjs';
let s=readFileSync(panel,'utf8');
function once(from,to){assert.equal(s.split(from).length,2,'anchor '+from.slice(0,100));s=s.replace(from,()=>to);}
once("#message='';#factors=[];","#message='';#toastTimer=null;#factors=[];");
once("if(dialog.open)return;this.#sessionRecovery.clear();","if(dialog.open)return;this.#clearToastTimer();this.#sessionRecovery.clear();");
once("    #t(key){return labels[this.#lang][key]??labels.en[key]??key;}","    #t(key){return labels[this.#lang][key]??labels.en[key]??key;}\n    #clearToastTimer(){clearTimeout(this.#toastTimer);this.#toastTimer=null;}\n    #dismissToast(status){if(this.#busy||!status?.isConnected)return;this.#clearToastTimer();this.#message='';status.textContent='';}");
once("this.#busy=true;clearInterval(this.#resendTimer);","this.#busy=true;this.#clearToastTimer();clearInterval(this.#resendTimer);");
once("if(status)status.textContent=this.#t('busy');","if(status){status.classList.remove('is-error');status.textContent=this.#t('busy');}");
once("if(this.#message&&status){status.tabIndex=-1;status.focus({preventScroll:true});}","if(this.#message&&status&&!this.#dialog.classList.contains('collab-auth-compact')){status.tabIndex=-1;status.focus({preventScroll:true});}");
once("const d=this.#dialog;clearInterval(this.#resendTimer);","const d=this.#dialog;this.#clearToastTimer();clearInterval(this.#resendTimer);");
const oldWarning="        const warning=this.#el('details','','collab-pilot');warning.append(this.#el('summary',this.#t('pilotShort')),this.#el('p',this.#t('warning')));body.append(warning);\n";
once(oldWarning,"");
const statusLine=s.split('\n').find(l=>l.includes("const status=this.#p(body,this.#message?"));
assert(statusLine);
const newStatus=statusLine.replace("this.#p(body,this.#message?this.#t(this.#message):'','collab-status')","this.#el('p','','collab-status collab-toast')").replace("if(this.#message&&!","if(!this.#busy&&this.#message&&!");
once(statusLine,"");
const end="        }\n    }\n}\nif(typeof module";
once(end,"        }\n"+newStatus+"\n"+[
"        const compact=d.classList.contains('collab-auth-compact');",
"        const submit=compact?body.querySelector('.collab-submit'):null;",
"        if(submit){const anchor=this.#el('div','','collab-toast-anchor');submit.before(anchor);anchor.append(submit,status);}",
"        else{status.classList.add('collab-toast-floating');d.append(status);}",
"        status.textContent=this.#busy?this.#t('busy'):this.#message?this.#t(this.#message):'';",
"        if(compact){",
"            body.addEventListener('input',()=>this.#dismissToast(status));",
"            if(this.#message&&!this.#busy)this.#toastTimer=setTimeout(()=>this.#dismissToast(status),9000);",
"        }",
"    }","}","if(typeof module"
].join('\n'));
writeFileSync(panel,s);
let c=readFileSync(css,'utf8');
const anchor=".collab-status:empty{display:none}";
assert.equal(c.split(anchor).length,2);
c=c.replace(anchor,()=>[
"/* Account notices overlay the primary submit area and never participate in layout. */",
"#collaboration-dialog .collab-toast-anchor{position:relative;min-width:0;display:grid}",
"#collaboration-dialog .collab-toast{position:absolute;z-index:5;inset-inline:0;bottom:calc(100% + 8px);margin:0;pointer-events:none;overflow-wrap:anywhere;max-width:100%;box-shadow:var(--shadow);border:1px solid var(--control-line);background:var(--surface);color:var(--ink);border-inline-start:3px solid var(--accent);font-size:13px;line-height:1.4}",
"#collaboration-dialog .collab-toast.is-error{border-color:var(--danger);color:var(--danger);background:var(--surface)}",
"#collaboration-dialog .collab-toast-floating{inset-inline:24px;bottom:64px;max-height:35%;overflow:auto;pointer-events:auto}",
"@media(max-width:680px){#collaboration-dialog .collab-toast-floating{inset-inline:16px}}",
"#collaboration-dialog .collab-toast:empty{display:none}",
anchor
].join('\n'));
writeFileSync(css,c);
const testText="\ntest('account results use a non-flow anchored toast and do not render the obsolete confidentiality block',()=>{const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'../../'+p),'utf8'),s=read('src/js/components/collaboration-account.js'),c=read('src/css/workspace.css');assert.doesNotMatch(s,/const warning=this\\.#el\\('details','','collab-pilot'\\)/);assert.match(s,/anchor\\.append\\(submit,status\\)/);assert.match(s,/status\\.setAttribute\\('aria-live','polite'\\)/);assert.match(c,/\\.collab-toast\\{position:absolute/);assert.match(c,/bottom:calc\\(100% \\+ 8px\\)/);});\n";
writeFileSync(test,readFileSync(test,'utf8')+testText);
console.log('Patched account UI, styles and targeted public regression test');
