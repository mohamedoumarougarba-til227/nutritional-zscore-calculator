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
