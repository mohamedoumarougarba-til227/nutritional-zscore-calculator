'use strict';
// Read-only HTTPS/TLS connectivity check against npm registry and dedicated Supabase project.
// Sends NO API keys, NO tokens, NO credentials, and creates NO accounts.
const fs = require('node:fs');
const path = require('node:path');
const tls = require('node:tls');

const REF_DIR = path.resolve(__dirname, '..');
const OUT_PATH = path.join(REF_DIR, 'connectivity-check.json');
const SUPABASE_HOST = 'gvzblriartwetmjbrmid.supabase.co';
const NPM_HOST = 'registry.npmjs.org';

function inspectTls(host) {
    return new Promise((resolve, reject) => {
        const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: true }, () => {
            const cert = socket.getPeerCertificate(false);
            const protocol = socket.getProtocol();
            const cipher = socket.getCipher();
            const info = {
                host,
                authorized: socket.authorized,
                protocol,
                cipher: cipher?.name || null,
                subjectCN: cert?.subject?.CN || null,
                issuerO: cert?.issuer?.O || null,
                issuerCN: cert?.issuer?.CN || null,
                validFrom: cert?.valid_from || null,
                validTo: cert?.valid_to || null
            };
            socket.end();
            resolve(info);
        });
        socket.setTimeout(15000, () => {
            socket.destroy(new Error(`TLS timeout for ${host}`));
        });
        socket.on('error', reject);
    });
}

async function probeHttp(url, options = {}) {
    const res = await fetch(url, {
        method: options.method || 'GET',
        headers: options.headers || {},
        signal: AbortSignal.timeout(15000)
    });
    await res.arrayBuffer().catch(() => null);
    const interestingHeaders = {};
    for (const h of [
        'content-type',
        'server',
        'strict-transport-security',
        'access-control-allow-origin',
        'access-control-allow-methods',
        'access-control-allow-headers',
        'cache-control'
    ]) {
        const val = res.headers.get(h);
        if (val !== null) interestingHeaders[h] = val;
    }
    return {
        url,
        method: options.method || 'GET',
        status: res.status,
        headers: interestingHeaders
    };
}

async function main() {
    const npmTls = await inspectTls(NPM_HOST);
    const supabaseTls = await inspectTls(SUPABASE_HOST);

    const npmPkg = await probeHttp(`https://${NPM_HOST}/@supabase/supabase-js/2.120.0`, { method: 'HEAD' });
    const npmSlsa = await probeHttp(`https://${NPM_HOST}/-/npm/v1/attestations/@supabase%2fsupabase-js@2.120.0`, { method: 'GET' });

    const supabaseAuthHealth = await probeHttp(`https://${SUPABASE_HOST}/auth/v1/health`, { method: 'GET' });
    const supabaseCorsPreflight = await probeHttp(`https://${SUPABASE_HOST}/auth/v1/token`, {
        method: 'OPTIONS',
        headers: {
            Origin: 'https://zscore.tilniger.com',
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'apikey,authorization,content-type,x-client-info'
        }
    });
    const supabaseRestRoot = await probeHttp(`https://${SUPABASE_HOST}/rest/v1/`, { method: 'GET' });

    const report = {
        checkedAt: new Date().toISOString(),
        tls: { npm: npmTls, supabase: supabaseTls },
        endpoints: {
            npmPkg,
            npmSlsa,
            supabaseAuthHealth,
            supabaseCorsPreflight,
            supabaseRestRoot
        }
    };
    if (process.argv.includes('--write-report')) {
        fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify(report, null, 2));
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
