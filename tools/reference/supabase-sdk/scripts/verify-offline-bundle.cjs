'use strict';
// Offline verification of the vendored Supabase UMD bundle and real CollaborationClient adapter.
// Zero real network calls, zero persistent storage writes, synthetic test fixtures only.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const REF_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(REF_DIR, '../../..');
const VENDOR_DIR = path.join(REPO_ROOT, 'src/vendor/supabase');
const BUNDLE_PATH = path.join(VENDOR_DIR, 'supabase-2.120.0.umd.js');
const PROVENANCE_PATH = path.join(VENDOR_DIR, 'provenance.json');
const REPORT_PATH = path.join(REF_DIR, 'offline-verification-report.json');
const ADAPTER_PATH = path.join(REPO_ROOT, 'src/js/services/collaboration-client.js');

const { CollaborationClient } = require(ADAPTER_PATH);

function makeSyntheticJwt(claims) {
    const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(claims)}.${Buffer.from('synthetic').toString('base64url')}`;
}

function scanTree(dir, baseDir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'tarballs' || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            scanTree(full, baseDir, out);
            continue;
        }
        if (!/\.(?:js|mjs|cjs|ts|json|txt|md)$/i.test(entry.name)) continue;
        const text = fs.readFileSync(full, 'utf8');
        const hits = [];
        // Exclude script's own literal regex patterns when scanning itself.
        if (full !== __filename) {
            if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) hits.push('sb_secret');
            if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) hits.push('private_key');
            if (/\bgh[pousr]_[A-Za-z0-9]{30,}|\bAKIA[A-Z0-9]{16}\b/.test(text)) hits.push('token_key');
            if (/[A-Za-z]:\\Users\\|D:\\Projets\\|\/Users\//.test(text)) hits.push('local_personal_path');
        }
        if (hits.length) out.push({ file: path.relative(baseDir, full), hits });
    }
    return out;
}

function runStaticAudit() {
    const code = fs.readFileSync(BUNDLE_PATH, 'utf8');
    const urls = [...new Set((code.match(/https?:\/\/[^\s"'`)\\<>]+/g) || []))].sort();
    const cdnMatches = urls.filter(u => /unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare\.com|esm\.sh|skypack\.dev/i.test(u));
    const scriptInjectionMatches = [];
    for (const pat of [/createElement\s*\(\s*['"]script['"]/g, /\bimportScripts\b/g, /\bdocument\.write\b/g]) {
        if (pat.test(code)) scriptInjectionMatches.push(pat.source);
    }
    const sourceMapLines = (code.match(/\/\/# sourceMappingURL=.*$/gm) || []);
    const secretHits = [
        ...scanTree(VENDOR_DIR, REPO_ROOT),
        ...scanTree(REF_DIR, REPO_ROOT)
    ];

    assert.equal(cdnMatches.length, 0, 'Unexpected CDN URLs in bundle: ' + cdnMatches.join(', '));
    assert.equal(scriptInjectionMatches.length, 0, 'Dynamic script injection found');
    assert.equal(secretHits.length, 0, 'Secrets or personal paths detected: ' + JSON.stringify(secretHits));

    return {
        bundleBytes: Buffer.byteLength(code, 'utf8'),
        bundleSha256: crypto.createHash('sha256').update(code, 'utf8').digest('hex'),
        urlsFoundInBundle: urls,
        cdnUrlCount: cdnMatches.length,
        dynamicScriptInjectionCount: scriptInjectionMatches.length,
        sourceMappingUrls: sourceMapLines,
        secretScanHits: secretHits.length
    };
}

async function runBrowserSandboxAndAdapterTest() {
    const bundleCode = fs.readFileSync(BUNDLE_PATH, 'utf8');
    const storageOps = [];
    const createElementCalls = [];
    const cookieOps = [];
    const fetchCalls = [];
    const wsConnections = [];
    class FakeWebSocket {
        constructor(url) { wsConnections.push(url); throw new Error('WebSocket disabled in offline test'); }
    }
    let currentFetchImpl = async url => {
        throw new Error(`Unexpected network call during offline load: ${url}`);
    };

    const makeStorageSpy = name => ({
        getItem: k => { storageOps.push(`${name}.get:${k}`); return null; },
        setItem: k => { storageOps.push(`${name}.set:${k}`); },
        removeItem: k => { storageOps.push(`${name}.remove:${k}`); },
        clear: () => { storageOps.push(`${name}.clear`); }
    });

    const documentSpy = {
        createElement: tag => { createElementCalls.push(String(tag)); return {}; },
        get cookie() { return ''; },
        set cookie(v) { cookieOps.push(String(v)); }
    };

    const sandbox = {
        console,
        crypto: crypto.webcrypto,
        TextEncoder,
        TextDecoder,
        URL,
        URLSearchParams,
        Headers,
        Request,
        Response,
        AbortController,
        AbortSignal,
        Event,
        CustomEvent,
        EventTarget,
        WebSocket: FakeWebSocket,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        queueMicrotask,
        atob: s => Buffer.from(s, 'base64').toString('binary'),
        btoa: s => Buffer.from(s, 'binary').toString('base64'),
        localStorage: makeStorageSpy('localStorage'),
        sessionStorage: makeStorageSpy('sessionStorage'),
        indexedDB: { open: name => { storageOps.push(`indexedDB.open:${name}`); throw new Error('indexedDB disabled'); } },
        document: documentSpy,
        navigator: { userAgent: 'ZScoreOfflineCheck/1.0' },
        location: { origin: 'https://zscore.tilniger.com', href: 'https://zscore.tilniger.com/' },
        fetch: async (input, init) => {
            const url = typeof input === 'string' ? input : input.url;
            const method = (init?.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
            const mergedHeaders = new Headers(typeof input === 'object' && input?.headers ? input.headers : undefined);
            if (init?.headers) new Headers(init.headers).forEach((v, k) => mergedHeaders.set(k, v));
            const headersObj = Object.fromEntries(mergedHeaders.entries());
            fetchCalls.push({ method, url, hasApikey: mergedHeaders.has('apikey'), hasAuth: mergedHeaders.has('authorization') });
            return currentFetchImpl(url, method, headersObj, init?.body);
        }
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;

    vm.createContext(sandbox);
    vm.runInContext(bundleCode, sandbox, { filename: 'supabase-2.120.0.umd.js' });

    assert.equal(typeof sandbox.supabase?.createClient, 'function', 'window.supabase.createClient must be a function');
    assert.equal(fetchCalls.length, 0, 'Loading the SDK bundle must perform 0 network requests');
    assert.equal(cookieOps.length, 0, 'Loading the SDK bundle must not write cookies');
    const loadStorageOps = storageOps.splice(0, storageOps.length);
    for (const op of loadStorageOps) {
        assert.ok(
            /^localStorage\.(?:set|remove):lswt-/.test(op) || op === 'localStorage.get:supabase.gotrue-js.locks.debug',
            'Unexpected storage op on bundle load: ' + op
        );
    }

    const accountId = '81000000-0000-4000-8000-000000000001';
    const factorId = '81000000-0000-4000-8000-000000000002';
    const challengeId = '81000000-0000-4000-8000-000000000003';
    const syntheticKey = 'sb_publishable_synthetic_only_1234567890';
    let currentAal = 'aal1';

    const client = new CollaborationClient({
        createClient: sandbox.supabase.createClient,
        publishableKey: syntheticKey
    });
    assert.equal(fetchCalls.length, 0, 'Constructor must initialize SDK lazily (0 fetch calls)');

    const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });
    const makeSessionPayload = aal => {
        const now = Math.floor(Date.now() / 1000);
        return {
            access_token: makeSyntheticJwt({ sub: accountId, aal, role: 'authenticated', exp: now + 3600, iat: now }),
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: now + 3600,
            refresh_token: 'synthetic-refresh-token',
            user: {
                id: accountId,
                aud: 'authenticated',
                role: 'authenticated',
                email: 'test@example.invalid',
                email_confirmed_at: '2026-11-30T10:00:00Z',
                is_anonymous: false,
                app_metadata: { provider: 'email', providers: ['email'] },
                user_metadata: { language: 'fr' },
                factors: [{ id: factorId, factor_type: 'totp', status: 'verified', friendly_name: 'Z-Score Niger' }]
            }
        };
    };

    currentFetchImpl = async (url, method, headersObj) => {
        const u = new URL(url);
        assert.equal(u.origin, 'https://gvzblriartwetmjbrmid.supabase.co', 'Only dedicated Supabase origin allowed');
        assert.equal(headersObj.apikey || headersObj.Apikey, syntheticKey, 'Synthetic publishable key must be forwarded');

        if (u.pathname === '/auth/v1/token' && method === 'POST') {
            currentAal = 'aal1';
            return jsonRes(makeSessionPayload('aal1'));
        }
        if (u.pathname === '/auth/v1/user' && method === 'GET') {
            return jsonRes(makeSessionPayload(currentAal).user);
        }
        if (u.pathname === '/auth/v1/factors' && method === 'GET') {
            return jsonRes([{ id: factorId, factor_type: 'totp', status: 'verified', friendly_name: 'Z-Score Niger' }]);
        }
        if (u.pathname === `/auth/v1/factors/${factorId}/challenge` && method === 'POST') {
            return jsonRes({ id: challengeId, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
        }
        if (u.pathname === `/auth/v1/factors/${factorId}/verify` && method === 'POST') {
            currentAal = 'aal2';
            return jsonRes(makeSessionPayload('aal2'));
        }
        if (u.pathname === '/rest/v1/rpc/collab_platform_is_admin' && method === 'POST') {
            return jsonRes({ is_admin: false, synthetic: true });
        }
        if (u.pathname === '/auth/v1/logout' && method === 'POST') {
            return new Response(null, { status: 204 });
        }
        throw new Error(`Unhandled mock endpoint: ${method} ${u.pathname}${u.search}`);
    };

    const s1 = await client.signIn('test@example.invalid', 'SyntheticTestPass1234!');
    assert.deepEqual(s1, { phase: 'mfa_required', accountId, aal: 'aal1' });

    await assert.rejects(client.rpc('collab_platform_is_admin'), { code: 'mfa_required' });

    const s2 = await client.verifyTotp(factorId, '123456');
    assert.deepEqual(s2, { phase: 'ready', accountId, aal: 'aal2' });

    const rpcResult = await client.rpc('collab_platform_is_admin');
    assert.deepEqual(JSON.parse(JSON.stringify(rpcResult)), { is_admin: false, synthetic: true });

    const s3 = await client.signOut();
    assert.deepEqual(s3, { phase: 'signed_out' });
    assert.deepEqual(client.state, { phase: 'signed_out', accountId: null, aal: null });

    currentFetchImpl = async () => {
        throw new TypeError('fetch failed');
    };
    await assert.rejects(client.signIn('test@example.invalid', 'SyntheticTestPass1234!'), { code: 'network_unavailable' });
    assert.equal(client.state.phase, 'signed_out');

    assert.equal(storageOps.filter(op => !op.includes('.get:')).length, 0, 'No persistent storage writes permitted');
    assert.equal(cookieOps.length, 0, 'No cookie writes permitted');
    assert.equal(createElementCalls.filter(t => t.toLowerCase() === 'script').length, 0, 'No script element creation permitted');
    assert.equal(wsConnections.length, 0, 'No WebSocket connections permitted');

    return {
        sdkExported: true,
        lazyInitVerified: true,
        signInAal1Verified: true,
        aal1RpcBlocked: true,
        totpUpgradeAal2Verified: true,
        aal2RpcVerified: true,
        signOutVerified: true,
        offlineFailureHandled: true,
        loadStorageProbes: loadStorageOps,
        runtimeStorageWrites: 0,
        cookieWrites: 0,
        scriptElementsCreated: 0,
        capturedRequests: fetchCalls.map(c => `${c.method} ${c.url}`)
    };
}

async function main() {
    const provenance = JSON.parse(fs.readFileSync(PROVENANCE_PATH, 'utf8'));
    const staticAudit = runStaticAudit();
    const runtimeCheck = await runBrowserSandboxAndAdapterTest();

    assert.equal(staticAudit.bundleSha256, provenance.selected[0].sha256, 'Bundle SHA-256 must match provenance.json');

    const report = {
        ok: true,
        package: `${provenance.upstream}@${provenance.version}`,
        staticAudit,
        runtimeCheck
    };
    if (process.argv.includes('--write-report')) {
        fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify(report, null, 2));
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
