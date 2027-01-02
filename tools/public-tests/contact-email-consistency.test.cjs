'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const {legalPages}=require('../scripts/build-legal.cjs');

// Explicit, file-by-file motivated exceptions where historical contact@tilniger.com is preserved verbatim.
// Whole-directory exclusions are forbidden here.
const HISTORICAL_CONTACT_EXCEPTIONS=new Map([
    ['docs/references/AUDIT_DROITS_DISTRIBUTION.md','Dated historical rights audit (20 Oct / 15 Nov 2026); preserved as immutable historical record.'],
    ['docs/maintenance/PREPARATION_PUBLICATION.md','Dated historical publication log (20 Oct / 15 Nov 2026); preserved as immutable historical record.'],
    ['tools/public-tests/contact-email-consistency.test.cjs','Self-reference to the retired address string inside this consistency check.']
]);

const REQUIRED_ZSCORE_CONTACT_FILES=[
    'README.md',
    'SECURITY.md',
    'CONTRIBUTING.md',
    'NOTICE.md',
    'docs/README.md',
    'docs/guides/CONFIDENTIALITE_ET_PREJUDICES.md',
    'docs/guides/OVERVIEW_EN.md',
    'docs/references/DISTRIBUTION_GPL.md',
    'tools/scripts/build-source-archive.cjs',
    'tools/scripts/legal-content.cjs',
    'supabase/functions/collaboration-invitation-email/index.ts',
    'supabase/functions/collaboration-invitation-email/message.mjs',
    'supabase/functions/collaboration-ownership-email/index.ts',
    'supabase/functions/collaboration-ownership-email/message.mjs',
    'docs/maintenance/auth-email-templates/01-confirm-signup.html',
    'docs/maintenance/auth-email-templates/02-reset-password.html',
    'docs/maintenance/auth-email-templates/03-reauthentication.html',
    'docs/maintenance/auth-email-templates/04-invite-user.html',
    'docs/maintenance/auth-email-templates/05-change-email.html',
    'docs/maintenance/auth-email-templates/06-magic-link.html',
    'docs/maintenance/auth-email-templates/07-password-changed.html',
    'docs/maintenance/auth-email-templates/08-email-changed.html',
    'docs/maintenance/auth-email-templates/09-mfa-added.html',
    'docs/maintenance/auth-email-templates/10-mfa-removed.html',
    'docs/maintenance/auth-email-templates/11-phone-changed.html',
    'docs/maintenance/auth-email-templates/12-identity-linked.html',
    'docs/maintenance/auth-email-templates/13-identity-unlinked.html'
];

const BINARY_EXT=new Set(['.png','.jpg','.jpeg','.gif','.ico','.zip','.ttf','.woff','.woff2','.pdf','.pb']);
const decodeEmailForms=text=>text.replace(/&#64;|&#x40;/gi,'@').replace(/%40/gi,'@');

test('all public Z-score contact surfaces use zscore@tilniger.com with explicit file-level exceptions only',()=>{
    const allowlist=JSON.parse(fs.readFileSync(path.join(root,'tools/git-sync-allowlist.json'),'utf8')).files;
    for(const rel of REQUIRED_ZSCORE_CONTACT_FILES){
        const full=path.join(root,rel);
        assert(fs.existsSync(full),'Expected file missing: '+rel);
        const text=decodeEmailForms(fs.readFileSync(full,'utf8'));
        assert(text.includes('zscore@tilniger.com'),rel+' must contain zscore@tilniger.com');
        assert(!/contact@tilniger\.com/i.test(text),rel+' must not contain obsolete contact@tilniger.com');
    }

    const unexpected=[];
    for(const rel of allowlist){
        if(BINARY_EXT.has(path.extname(rel).toLowerCase()))continue;
        const full=path.join(root,rel);
        if(!fs.existsSync(full))continue;
        const text=decodeEmailForms(fs.readFileSync(full,'utf8'));
        if(/contact@tilniger\.com/i.test(text)&&!HISTORICAL_CONTACT_EXCEPTIONS.has(rel)){
            unexpected.push(rel);
        }
        // Decoded mailto check: no obsolete contact@tilniger.com mailto link outside explicit historical exceptions
        const mailtos=[...text.matchAll(/mailto:([^\s"'<>?]+)/gi)].map(m=>m[1].toLowerCase());
        for(const addr of mailtos){
            if(addr==='contact@tilniger.com'&&!HISTORICAL_CONTACT_EXCEPTIONS.has(rel)){
                unexpected.push(rel+' (mailto:'+addr+')');
            }
        }
    }
    assert.deepEqual(unexpected,[],'Unexpected obsolete contact@tilniger.com occurrences found');
});

test('generated legal pages (FR/EN/AR) and public reference files contain zscore@tilniger.com and zero internal work notes',()=>{
    const pages=legalPages();
    const forbiddenPublicPhrases=[
        'confirmer les textes consolidés',
        'confirm consolidated texts',
        'التحقق من النصوص الموحّدة',
        'contact@tilniger.com'
    ];
    for(const [file,html]of Object.entries(pages)){
        const decoded=decodeEmailForms(html);
        assert(decoded.includes('mailto:zscore@tilniger.com'),file+' missing mailto:zscore@tilniger.com');
        assert(decoded.includes('OVERVIEW_EN.md'),file+' missing link to OVERVIEW_EN.md');
        for(const phrase of forbiddenPublicPhrases){
            assert(!decoded.toLowerCase().includes(phrase.toLowerCase()),file+' contains forbidden phrase: '+phrase);
        }
    }

    const pcimaSources=JSON.parse(fs.readFileSync(path.join(root,'docs/references/PCIMA_SOURCES.json'),'utf8'));
    const pcimaRaw=JSON.stringify(pcimaSources);
    assert(!/confirmation pending/i.test(pcimaRaw),'PCIMA_SOURCES.json must not contain internal pending work marker');
    assert(!/\.local\/references\/pcima/i.test(pcimaRaw),'PCIMA_SOURCES.json must not expose maintainer .local path');
    const doc2025=pcimaSources.documents.find(d=>d.edition==='2025-03');
    assert(doc2025,'PCIMA 2025 entry must exist');
    assert.equal(doc2025.pdfRedistributed,false);
    assert.equal(doc2025.pdfRedistributionLicenseEstablished,false);
    assert.equal(doc2025.gplCoversSourcePdf,false);
    assert.equal(doc2025.clinicalValidation,false);
    assert.equal(doc2025.independentNationalConfirmation,false);

    const pcima2025Md=fs.readFileSync(path.join(root,'docs/references/PCIMA_NIGER_2025.md'),'utf8');
    assert(!pcima2025Md.includes('La page 2 est blanche'),'PCIMA_NIGER_2025.md must not contain sequential reading scratch note');
    assert(!pcima2025Md.includes('.local/references/pcima/'),'PCIMA_NIGER_2025.md must not expose maintainer .local path');
});
