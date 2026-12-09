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


test('ownership mail has localized branded notices for each event and audience, without consent links',async()=>{const {ownershipMessage}=await import('../../supabase/functions/collaboration-ownership-email/message.mjs');for(const language of ['fr','en','ar'])for(const event of ['offered','accepted','cancelled'])for(const audience of ['from','to']){const m=ownershipMessage({language,event,audience,organization:'<img src=x> & test',expires_at:'2026-12-12T00:00:00Z'});assert.ok(m.htmlContent.includes('width="44"'));assert.ok(m.htmlContent.includes('lang="'+language+'"'));assert.ok(m.htmlContent.includes('&lt;img'));assert.ok(!m.htmlContent.includes('<img src=x>'));assert.ok(!/href="[^"]*[?]|<script|onclick=/i.test(m.htmlContent));assert.ok(m.subject.startsWith('Z-Score Niger | '));}});
test('ownership mail is separated from ownership mutations and has narrow per-recipient claims',()=>{const read=p=>fs.readFileSync(path.resolve(__dirname,'../../'+p),'utf8'),e=read('supabase/functions/collaboration-ownership-email/index.ts'),s=read('src/js/components/collaboration-account.js'),m=read('supabase/migrations/20261209215139_collaboration_ownership_email_delivery.sql');assert.ok(e.includes('collab_claim_ownership_email'));assert.ok(e.includes('to:[{email:data.recipient}]'));assert.ok(e.includes('collab_finish_ownership_email'));assert.ok(!e.includes('collab_resolve_ownership'));assert.ok(m.includes('primary key(offer_id,event,audience)'));assert.ok(m.includes('actor:=auth.uid()')||m.includes('actor uuid:=auth.uid()'));assert.ok(m.includes('session_ok(true)'));assert.ok(m.includes('to service_role'));assert.ok(s.includes("await this.#sendOwnershipNotice(offer,'offered')"));assert.ok(s.includes("await this.#sendOwnershipNotice(offer.id,decision==='accept'?'accepted':'cancelled')"));});
