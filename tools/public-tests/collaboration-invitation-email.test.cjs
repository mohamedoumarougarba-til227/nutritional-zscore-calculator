'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
test('business invitation email is localized, escapes HTML and keeps the code out of the subject',async()=>{
 const {invitationMessage}=await import('../../supabase/functions/collaboration-invitation-email/message.mjs');
 const secret='test-code';
 for(const language of ['fr','en','ar']){
  const mail=invitationMessage({language,organization:'<script>alert(1)</script>',service:'Nutrition & suivi',expires_at:'2026-12-10T12:00:00Z'},secret);
  assert.ok(mail.textContent.includes(secret));assert.ok(mail.htmlContent.includes(secret));assert.ok(!mail.subject.includes(secret));
  assert.ok(!mail.htmlContent.includes('<script>'));assert.ok(mail.htmlContent.includes('&amp;'));assert.ok(mail.htmlContent.includes('lang="'+language+'"'));
 }
});
test('business invitation delivery has a server-derived recipient and does not retry uncertain sends',()=>{
 const s=fs.readFileSync(path.resolve(__dirname,'../../supabase/functions/collaboration-invitation-email/index.ts'),'utf8');
 assert.ok(s.includes('collab_claim_invitation_email'));assert.ok(s.includes('to:[{email:claim.recipient}]'));assert.ok(s.includes('collab_finish_invitation_email'));
 assert.ok(s.includes('Deno.env.get("BREVO_API_KEY")'));assert.ok(!s.includes('console.log'));
});


test('business invitation uses the established email design and sender-selected language without code-bearing links',async()=>{const {invitationMessage}=await import('../../supabase/functions/collaboration-invitation-email/message.mjs');const code='SYNTHETIC-CONFIDENTIAL';for(const lang of ['fr','en','ar']){const m=invitationMessage({language:lang,organization:'Example & org',expires_at:'2026-12-11T18:00:00Z'},code);assert.ok(m.htmlContent.includes('width="44"'));assert.ok(m.htmlContent.includes('max-width:560px'));assert.ok(m.htmlContent.includes('#12523b'));assert.ok(m.htmlContent.includes('Tout Informatique Lazaret'));assert.ok(m.htmlContent.includes('dir="'+(lang==='ar'?'rtl':'ltr')+'"'));assert.equal(m.htmlContent.split(code).length,2);assert.ok(!/href="[^"]*SYNTHETIC|<script|onclick=/i.test(m.htmlContent));}const s=fs.readFileSync(path.resolve(__dirname,'../../supabase/functions/collaboration-invitation-email/index.ts'),'utf8');assert.ok(s.includes('invitationMessage({...claim,language:body.preferred_language}'));});
