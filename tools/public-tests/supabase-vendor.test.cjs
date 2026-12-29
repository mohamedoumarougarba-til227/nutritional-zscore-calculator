'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function run(script,args=[]){
    const r=spawnSync(process.execPath,[path.join(root,'tools/reference/supabase-sdk/scripts',script),...args],{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
    assert.equal(r.status,0,r.stderr||r.error?.message||'SDK verification failed');
    return JSON.parse(r.stdout);
}
test('official Supabase SDK is rebuilt and verified from all nine original packages offline',()=>{
    const r=run('rebuild-and-verify.cjs',['--check']);
    assert.equal(r.ok,true);assert.equal(r.verifiedTarballs,9);assert.equal(r.verifiedSourceFiles,552);
});
test('real vendored SDK and adapter use no persistent auth storage or remote scripts with synthetic HTTP',()=>{
    const r=run('verify-offline-bundle.cjs');
    assert.equal(r.ok,true);assert.equal(r.runtimeCheck.aal1RpcBlocked,true);assert.equal(r.runtimeCheck.totpUpgradeAal2Verified,true);
    assert.equal(r.runtimeCheck.runtimeStorageWrites,0);assert.equal(r.runtimeCheck.cookieWrites,0);
});
test('SDK is integrity-pinned and CSP only adds the dedicated origin; API responses are outside the static cache',()=>{
    const index=read('src/index.html'),release=JSON.parse(read('src/release-manifest.json')),config=JSON.parse(read('tools/reference/vercel-config.json')),headers=read('tools/scripts/public-headers.txt');
    const sdk='vendor/supabase/supabase-2.120.0.umd.js';
    assert.equal(release.assets[sdk],'41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474');
    assert.match(index,/supabase-2\.120\.0\.umd\.js" crossorigin="anonymous" integrity="sha256-Qdi7c0qBLEG4dqVb60EP6Be185EO\/6LAyuUZnv3R5HQ="/);
    const csp="connect-src 'self' https://gvzblriartwetmjbrmid.supabase.co https://challenges.cloudflare.com;";
    assert.ok(index.includes(csp));assert.ok(headers.includes(csp));assert.ok(config.headers[0].headers.find(h=>h.key==='Content-Security-Policy').value.includes(csp));
    assert.ok(Object.keys(release.assets).every(a=>!a.includes('supabase.co')&&!a.includes('/auth/v1/')));
    assert.match(read('tools/scripts/service-worker.template.js'),/request\.method!=='GET'\|\|url\.origin!==self\.location\.origin/);
});
