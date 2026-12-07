import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const path='src/js/workspace-app.js';let s=readFileSync(path,'utf8');
function once(a,b){assert.equal(s.split(a).length,2,'candidate anchor mismatch');s=s.replace(a,()=>b);}
const launcher='data-action="start-context-tour"';
assert.equal(s.split(launcher).length,3,'expected two distinct per-page launchers');
s=s.replaceAll(launcher,'id="context-tour-launch" '+launcher);
once("    render(focusId = '') {\n        this.closeChoice();", "    render(focusId = '') {\n        // Retain keyboard focus on the logical guide launcher across a host re-render.\n        if(!focusId&&document.activeElement?.id==='context-tour-launch')focusId='context-tour-launch';\n        this.closeChoice();");
once("const host=this,opener=document.activeElement,dialog=document.createElement('dialog'),frame=document.createElement('iframe');","const host=this,opener=openerHint||document.activeElement,openerPage=this.page,openerId=opener?.id==='context-tour-launch'?'context-tour-launch':'',dialog=document.createElement('dialog'),frame=document.createElement('iframe');");
once("if(language!==originalLanguage||theme!==originalTheme){host.readForms();host.prefs.language=language;host.prefs.theme=theme;host.persistPreferences();host.applyPreferences();host.render();}\n            else if(opener?.isConnected)opener.focus?.({preventScroll:true});","if(language!==originalLanguage||theme!==originalTheme){host.readForms();host.prefs.language=language;host.prefs.theme=theme;host.persistPreferences();host.applyPreferences();host.render(host.page===openerPage?openerId:'');}\n            const restore=()=>{\n                if(host.page!==openerPage||document.querySelector('dialog[open]'))return;\n                const target=openerId?document.getElementById(openerId):opener?.isConnected?opener:null;\n                if(target?.focus&&!target.disabled&&(!target.getClientRects||target.getClientRects().length))target.focus({preventScroll:true});\n            };\n            restore();\n            // Host layout and native modal focus restoration can complete after close.\n            if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement===document.documentElement||document.activeElement===opener)restore();});");
once("    startContextTour(){","    startContextTour(openerHint=null){");
once("if(action==='start-context-tour'){this.startContextTour();return;}","if(action==='start-context-tour'){this.startContextTour(button);return;}");
writeFileSync(path,s);
console.log('Candidate: logical focus restoration across render, no clinical or scientific change');
