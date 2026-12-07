import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
function replaceOnce(s,from,to){assert.equal(s.split(from).length,2,'candidate source anchor mismatch');return s.replace(from,to);}
const c='src/js/services/collaboration-client.js',p='src/js/components/collaboration-account.js';
let s=readFileSync(c,'utf8');
s=replaceOnce(s,"const otpValue=v=>typeof v==='string'&&/^\\d{6}$/.test(v);","const otpValue=v=>typeof v==='string'&&/^\\d{6}$/.test(v);\nconst emailOtpValue=v=>typeof v==='string'&&/^(?:\\d{6}|\\d{8})$/.test(v);");
s=replaceOnce(s,"emailValue(email)&&otpValue(code)&&['signup','recovery'].includes(purpose)","emailValue(email)&&emailOtpValue(code)&&['signup','recovery'].includes(purpose)");
writeFileSync(c,s);
s=readFileSync(p,'utf8');
s=replaceOnce(s,"input.pattern=key==='nonce'?'(?:[0-9]{6}|[0-9]{8})':'[0-9]{6}'","input.pattern=key==='totp'?'[0-9]{6}':'(?:[0-9]{6}|[0-9]{8})'");
s=replaceOnce(s,"['code','text','',true,6,'one-time-code']","['code','text','',true,8,'one-time-code']");
writeFileSync(p,s);
console.log('Candidate applied only in isolated checkout: email 6/8, TOTP unchanged');
