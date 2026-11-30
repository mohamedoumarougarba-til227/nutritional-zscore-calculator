'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {CollaborationAccountPanel,RequestKeys,safeRows,boundedFetch}=require('../../src/js/components/collaboration-account.js');
const id='81000000-0000-4000-8000-000000000001';
test('account panel has distinct FR EN AR labels without a client or network initialization',()=>{
    assert.equal(CollaborationAccountPanel.label('fr'),'Compte collaboratif');assert.equal(CollaborationAccountPanel.label('en'),'Collaborative account');assert.equal(CollaborationAccountPanel.label('ar'),'الحساب التعاوني');
});
test('uncertain mutations keep their original request key and reject a changed payload',()=>{
    const keys=new RequestKeys(),a={name:'one'},b={name:'two'};
    const first=keys.get('org',a);assert.equal(keys.get('org',a),first);assert.throws(()=>keys.get('org',b),{code:'pending_request'});
    assert.notEqual(keys.get('other',b),first);keys.complete('org');assert.notEqual(keys.get('org',b),first);
});
test('bounded response shape rejects cross-schema or oversized listing payloads',()=>{
    assert.deepEqual(safeRows([{id,name:'<img src=x>',role:'owner',verification_status:'unverified'}],'org'),[{id,name:'<img src=x>',role:'owner',verification:'unverified'}]);
    assert.throws(()=>safeRows([{id,name:'a',role:'superadmin',verification_status:'verified'}],'org'),{code:'invalid_response'});
    assert.throws(()=>safeRows(Array(26).fill({id,name:'a',role:'reader'}),'service'),{code:'invalid_response'});
});
test('transport accepts only the pinned Auth/RPC origin and forbids caching, cookies and redirects',async()=>{
    let init;const send=boundedFetch(async(url,o)=>{init=o;return 'ok';});
    assert.equal(await send('https://gvzblriartwetmjbrmid.supabase.co/auth/v1/token',{method:'POST'}),'ok');
    assert.equal(init.cache,'no-store');assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    await assert.rejects(send('https://elsewhere.invalid/auth/v1/token'),{code:'forbidden_endpoint'});
    await assert.rejects(send('https://gvzblriartwetmjbrmid.supabase.co/storage/v1/object'),{code:'forbidden_endpoint'});
});

test('auth UI retains branded mark, compact inline recovery and resend, password confirmation and no secret persistence',()=>{
 const fs=require('node:fs'),path=require('node:path');const src=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');
 assert.match(src,/#inline\(form,'password','forgot'/);assert.match(src,/#inline\(form,'code','resend'/);assert.match(src,/confirm\.setCustomValidity/);assert.match(src,/delete data\.confirmPassword/);assert.match(src,/brand-mark collab-mark/);assert.match(src,/Date\.now\(\)\+60000/);assert.doesNotMatch(src,/localStorage\.setItem|sessionStorage\.setItem|\.innerHTML\s*=/);
});

test('recovery must load verified factors before rendering password reset, resend retains deadline and the visibility control is accessible',()=>{const fs=require('node:fs'),path=require('node:path'),s=fs.readFileSync(path.join(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');assert.match(s,/if\(!this\.#factorsLoaded\)/);assert.match(s,/this\.#resendUntil=cooldown/);assert.match(s,/toggle\.setAttribute\('aria-label'/);assert.match(s,/createElementNS/);});
