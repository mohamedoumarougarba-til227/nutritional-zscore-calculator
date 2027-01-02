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


test('ownership acceptance email addresses the actual recipient role in all three languages',async()=>{const {ownershipMessage}=await import('../../supabase/functions/collaboration-ownership-email/message.mjs');const expected={fr:['Vous êtes désormais administrateur','Vous êtes désormais propriétaire'],en:['You are now an administrator','You are now the owner'],ar:['أنت الآن مشرف','أنت الآن مالك']};for(const language of Object.keys(expected)){const data={language,event:'accepted',organization:'Synthetic organization',expires_at:'2026-12-12T00:00:00Z'};const from=ownershipMessage({...data,audience:'from'}),to=ownershipMessage({...data,audience:'to'});assert.notEqual(from.subject,to.subject);assert.ok(from.textContent.includes(expected[language][0]));assert.ok(to.textContent.includes(expected[language][1]));assert.ok(to.htmlContent.includes('Synthetic organization'));assert.ok(!to.textContent.includes(expected[language][0]));}});
test('transfer confirmation toasts belong to the current actor and do not repeat creation feedback at acceptance',()=>{const s=fs.readFileSync(path.resolve(__dirname,'../../src/js/components/collaboration-account.js'),'utf8');const block=s.slice(s.indexOf('    async #sendOwnershipNotice('),s.indexOf('    #ownershipSection('));assert.ok(block.includes("this.#client.state.accountId!==account"));assert.ok(block.includes("if(event==='offered')this.#notify(status==='sent'?'ownerMailSent'"));assert.ok(block.includes("else if(status!=='sent')this.#notify('ownerMailCheck'"));assert.ok(s.includes("ownerAccepted:'Vous êtes désormais propriétaire de cette organisation.'"));const auth=s.slice(s.indexOf('    async #afterAuth(){'),s.indexOf('    async #loadOrgs('));assert.ok(auth.includes("ZScoreNotices?.clear('collaboration')"));assert.ok(auth.includes('this.#clearInviteNotices()'));});

test('official first-party email logo is identical across the 13 native and two collaborative templates',async()=>{
 const fixed='https://zscore.tilniger.com/assets/icons/email-logo-v1.png';
 const dir=path.resolve(__dirname,'../../docs/maintenance/auth-email-templates');
 const files=fs.readdirSync(dir).filter(f=>f.endsWith('.html'));assert.equal(files.length,13);
 for(const f of files){const html=fs.readFileSync(path.join(dir,f),'utf8');assert.equal(html.split(fixed).length-1,3);assert.ok(!/>Z<\/td>/.test(html));assert.equal((html.match(/<img\b/g)||[]).length,3);assert.ok(html.includes('zscore@tilniger.com'));}
 const {invitationMessage}=await import('../../supabase/functions/collaboration-invitation-email/message.mjs');
 const {ownershipMessage}=await import('../../supabase/functions/collaboration-ownership-email/message.mjs');
 for(const language of ['fr','en','ar']){
   for(const msg of [invitationMessage({language,organization:'Synthetic',expires_at:'2026-12-11T18:00:00Z'},'TEST-CODE'),ownershipMessage({language,event:'offered',audience:'to',organization:'Synthetic',expires_at:'2026-12-12T00:00:00Z'})]){
     assert.equal(msg.htmlContent.split(fixed).length-1,1);assert.equal((msg.htmlContent.match(/<img\b/g)||[]).length,1);assert.ok(!/>Z<\/td>/.test(msg.htmlContent));
   }
 }
 const asset=path.resolve(__dirname,'../../src/assets/icons/email-logo-v1.png');
 assert.deepEqual(fs.readFileSync(asset),fs.readFileSync(path.resolve(__dirname,'../../src/assets/icons/icon-128.png')));
});
