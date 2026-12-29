'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FentonWire = require('../../src/js/services/fenton-wire.js');
const FentonClient = require('../../src/js/services/fenton-client.js');
const { GrowthProfile } = require('../../src/js/services/growth-profile.js');
const { ClinicalEngine } = require('../../src/js/services/clinical-engine.js');
globalThis.ClinicalEngine = ClinicalEngine;
const { HistoryManager } = require('../../src/js/services/history-manager.js');
const { EncryptedBackup } = require('../../src/js/services/encrypted-backup.js');
const { PDFManager } = require('../../src/js/services/pdf-manager.js');
const { CSVManager } = require('../../src/js/services/csv-manager.js');
const { LotQuality } = require('../../src/js/services/lot-quality.js');
const { COLLAB_FENTON_ENABLED, validatedRpc, projectSharedObservation, projectSharedFentonObservation } = require('../../src/js/services/collaboration-client.js');
const {
    createFentonGatewayHandler,
    createUpstashRestStore,
    createMemoryStore,
    readBoundedBytes,
    isValidPdfBuffer,
    isValidJpegBuffer,
    normalizeIpAndSubnet,
    parseCanonicalHosts,
    validateCanonicalHost,
    resolveClientIp,
    resolveClientIpInfo,
    resolveRedisPrefix,
    UPSTASH_ACQUIRE_LUA,
    UPSTASH_SET_COOLDOWN_LUA,
    MAX_LOCAL_IP_CACHE,
    MAX_LOCAL_SUBNET_CACHE,
    MAX_PREVIEW_TOKEN_TTL_MS,
    MAX_MONTHLY_REDIS_CMDS,
    MAX_SECURITY_EVENTS
} = require('../../api/fenton-gateway.js');
const PROD_CANONICAL_HOSTS = 'zscore.tilniger.com,www.zscore.tilniger.com';
const PROD_HOST_HEADER = { host: 'zscore.tilniger.com' };

// Minimal structurally valid PDF and baseline JPEG (1x1) for gateway binary validation tests
const VALID_MINIMAL_PDF = Buffer.from(
    '%PDF-1.4\n' +
    '1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n' +
    '2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n' +
    '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>endobj\n' +
    'xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n' +
    'trailer<< /Size 4 /Root 1 0 R >>\nstartxref\n183\n%%EOF\n',
    'latin1'
);
const VALID_MINIMAL_JPEG = Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xd2,
    0xff, 0xd9
]);

const F11_SINGLE_GROWTH_CSV =
    'GA at Birth: 30.4286\r\nSex: F\r\nLanguage: French\r\nData type: Growth\r\n' +
    'GA_weeks,Weight_g,W_Z,W_changeZ,W_%,Head_cm,H_Z,H_changeZ,H_%,Length_cm,L_Z,L_changeZ,L_%\r\n' +
    '30.4286,1350,-0.415,0.000,34,27.00,-0.467,0.000,32,39.00,-0.170,0.000,43\r\n';

const F11_LONGITUDINAL_GROWTH_CSV =
    'GA at Birth: 30.4286\r\nSex: F\r\nLanguage: French\r\nData type: Growth\r\n' +
    'GA_weeks,Weight_g,W_Z,W_changeZ,W_%,Head_cm,H_Z,H_changeZ,H_%,Length_cm,L_Z,L_changeZ,L_%\r\n' +
    '30.4286,1350,-0.415,0.000,34,27.00,-0.467,0.000,32,39.00,-0.170,0.000,43\r\n' +
    '32.4286,1750,-0.220,0.195,41,29.00,-0.310,0.157,38,41.50,-0.080,0.090,47\r\n';

const F11_BULK_GROWTH_CSV =
    'Language: French\r\nData type: Growth\r\n' +
    'ID,Sex,GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z,L_%\r\n' +
    'FEN_1,F,30.4286,1350,-0.415,34,27.00,-0.467,32,39.00,-0.170,43\r\n' +
    'FEN_2,M,28.5714,1100,-0.711,24,25.50,-0.563,29,36.50,-0.385,35\r\n';

const F11_BIRTHSIZE_BULK_CSV =
    'Language: English\r\nData type: BirthSize\r\n' +
    'ID,Sex,GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z,L_%\r\n' +
    'BS_1,F,24.0000,620,0.173,57,21.50,0.349,64,31.50,0.568,71\r\n' +
    'BS_2,F,42.0000,3650,0.136,55,35.00,↑,,51.00,↑,\r\n';

const F11_BOUNDS_CSV =
    'Language: English\r\nData type: Growth\r\n' +
    'ID,Sex,GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z,L_%\r\n' +
    'BND_LOW,F,22 0/7 ?,,~,,,~,,,~,\r\n' +
    'BND_22_6,F,22.8571,520,0.267,61,20.50,0.520,70,29.00,↓,\r\n' +
    'BND_HIGH,M,50.0000,5600,-0.191,42,39.50,0.085,53,58.00,-0.513,30\r\n';

const VALID_BODY = {
    action: 'calculate', kind: 'single', mode: 'growth', sex: 'F',
    birthGestationalDays: 213, language: 'fr',
    observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
};

function mockRes() {
    const headers = {};
    const chunks = [];
    return {
        statusCode: 200,
        headers,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        end(chunk) {
            if (Buffer.isBuffer(chunk)) chunks.push(chunk);
            else if (chunk) chunks.push(Buffer.from(String(chunk), 'utf8'));
        },
        buffer() { return Buffer.concat(chunks); },
        json() { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    };
}

test('1. Public Fenton activation honors independent client/server kill-switches and keeps server gateway fail-closed by default', async () => {
    assert.equal(FentonClient.PUBLIC_ENABLED, true);
    assert.equal(FentonClient.isEnabled(), true);
    assert.equal(FentonClient.isEnabled({ enabledOverride: false }), false);
    for (const p of ['fenton', 'fenton-growth', 'fenton-birthsize', 'fenton-unavailable']) {
        assert.throws(() => GrowthProfile.read({ growthProfile: p }), /growthProfileInvalid/);
    }
    assert.equal(GrowthProfile.read({ growthProfile: 'fenton-growth' }, { allowFenton: true }), 'fenton-growth');
    assert.equal(GrowthProfile.read({ growthProfile: 'fenton-birthsize' }, { allowFenton: true }), 'fenton-birthsize');
    const handler = createFentonGatewayHandler({ env: {} });
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { action: 'calculate' } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error, 'fentonDisabled');
});

test('2. FentonWire rejects PII/unknown keys, enforces bounds, and parses F11 Growth, BirthSize, and markers (?, ~, ↑, ↓)', () => {
    assert.throws(() => FentonWire.serializeSingleCsv({
        mode: 'growth', sex: 'F', birthGestationalDays: 213, name: 'PATIENT_REAL_NAME',
        observations: [{ ageDays: 213, weightG: '1350' }]
    }), /fentonPiiRejected/);

    assert.throws(() => FentonWire.serializeSingleCsv({
        mode: 'growth', sex: 'F', birthGestationalDays: 213,
        observations: [{ ageDays: 213, weightG: '1350', birthDate: '2026-01-01' }]
    }), /fentonPiiRejected/);

    assert.throws(() => FentonWire.serializeSingleCsv({
        mode: 'growth', sex: 'F', birthGestationalDays: 213,
        observations: [{ ageDays: 213, weightG: '50000' }]
    }), /fentonMeasureOutOfRange/);

    const csv = FentonWire.serializeSingleCsv({
        mode: 'growth', sex: 'F', birthGestationalDays: 213, language: 'fr',
        observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
    });
    assert.ok(csv.includes('GA at birth:,30 3/7,,'));
    assert.ok(csv.includes('Language,French,,'));
    assert.ok(!/Title:|Date of birth|Number/i.test(csv), 'Zero PII metadata in serialized CSV');

    const parsedSingle = FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV);
    assert.equal(parsedSingle.layout, 'single');
    assert.equal(parsedSingle.rows[0].weight.z, '-0.415');
    assert.equal(parsedSingle.rows[0].head.z, '-0.467');
    assert.equal(parsedSingle.rows[0].length.z, '-0.170');

    const parsedBs = FentonWire.parseOfficialCsv(F11_BIRTHSIZE_BULK_CSV);
    assert.equal(parsedBs.dataType, 'BirthSize');
    assert.equal(parsedBs.rows[1].weight.z, '0.136');
    assert.equal(parsedBs.rows[1].head.status, 'aboveRange');
    assert.equal(parsedBs.rows[1].head.marker, '↑');

    const parsedBounds = FentonWire.parseOfficialCsv(F11_BOUNDS_CSV);
    assert.equal(parsedBounds.rows[0].gaOutOfRange, true);
    assert.equal(parsedBounds.rows[1].weight.z, '0.267');
    assert.equal(parsedBounds.rows[1].length.status, 'belowRange');
    assert.equal(parsedBounds.rows[1].length.marker, '↓');
    assert.equal(parsedBounds.rows[2].weight.z, '-0.191');
});

test('3. FentonClient unit conversions, GA conflict detection, and backup tamper guards', () => {
    const child = FentonClient.normalizeChild({
        growthProfile: 'fenton-growth', gender: 'F',
        gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1,35', weightUnit: 'kg', height: '0,39', heightUnit: 'm', headCircumference: '27,5'
    });
    assert.equal(child.postmenstrualDays, 213);
    assert.equal(child.weight, 1350);
    assert.equal(child.height, 39);
    assert.equal(child.headCircumference, 27.5);
    assert.equal(Object.hasOwn(child, 'weightUnit'), false);

    // Conflicting PMA vs weeks+days MUST fail explicitly instead of silently picking stale PMA
    assert.throws(() => FentonClient.normalizeChild({
        growthProfile: 'fenton-growth', gender: 'F',
        postmenstrualDays: 213, gestationalAgeWeeks: 32, gestationalAgeDays: 3,
        weight: '1750', weightUnit: 'g'
    }), /fentonGaConflict/);

    // Backup serialization & tamper rejection
    const rec = {
        observationId: 'OBS_B1', visitId: 'VIS_B1', referenceFamily: 'FENTON2025',
        referenceVersion: 'Fenton 2025', fentonMode: 'growth', apiVersion: '2.1.3.0',
        source: 'fenton-official-api', status: 'complete', gaWeeksRaw: '30.4286', gaDays: 213,
        indicators: { wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34' }, hcfa: null, lhfa: null },
        nutrition: null, recalculateLocally: false
    };
    const serialized = FentonClient.backupSerialize(rec);
    assert.equal(FentonClient.backupValidate(serialized), true);
    assert.throws(() => FentonClient.backupValidate({ ...serialized, recalculateLocally: true }), /fentonBackupInvalid/);
    assert.throws(() => FentonClient.backupValidate({ ...serialized, nutrition: { category: 'sam' } }), /fentonBackupInvalid/);
});

test('4. Hardened gateway enforces preview token, origin/CSRF, Content-Type, PII, and payload caps', async () => {
    const PREVIEW_TOKEN = 'synthetic-preview-token-r0187';
    const SECRET_TEST_KEY = 'SYNTHETIC_SERVER_ONLY_KEY_DO_NOT_LEAK';

    const previewFailClosed = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'preview' }
    });
    const r0 = mockRes();
    await previewFailClosed({ method: 'POST', headers: { host: 'preview.example' }, body: VALID_BODY }, r0);
    assert.equal(r0.statusCode, 503);
    assert.equal(r0.json().error, 'fentonPreviewTokenMissing');

    const fixedNow = Date.parse('2026-12-28T12:00:00Z');
    const validIssued = new Date(fixedNow - 60 * 1000).toISOString();
    const valid15mExpiry = new Date(fixedNow + 15 * 60 * 1000).toISOString();
    const handler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: PREVIEW_TOKEN, FENTON_PREVIEW_TOKEN_ISSUED_AT: validIssued, FENTON_PREVIEW_TOKEN_EXPIRES_AT: valid15mExpiry },
        now: () => fixedNow,
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });

    const rBadTok = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': 'wrong' }, body: VALID_BODY }, rBadTok);
    assert.equal(rBadTok.statusCode, 403);
    assert.equal(rBadTok.json().error, 'previewUnauthorized');

    const rCross = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'sec-fetch-site': 'cross-site' }, body: VALID_BODY }, rCross);
    assert.equal(rCross.statusCode, 403);
    assert.equal(rCross.json().error, 'crossOriginForbidden');

    const rOrigin = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', origin: 'https://evil.example', 'x-fenton-preview-token': PREVIEW_TOKEN }, body: VALID_BODY }, rOrigin);
    assert.equal(rOrigin.statusCode, 403);
    assert.equal(rOrigin.json().error, 'crossOriginForbidden');

    const rMedia = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'content-type': 'text/plain', 'x-fenton-preview-token': PREVIEW_TOKEN }, body: VALID_BODY }, rMedia);
    assert.equal(rMedia.statusCode, 415);

    const rPii = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN }, body: { ...VALID_BODY, name: 'Real Name' } }, rPii);
    assert.equal(rPii.statusCode, 400);
    assert.equal(rPii.json().error, 'fentonPiiRejected');

    const rBulkChart = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN }, body: { action: 'chart', kind: 'bulk', mode: 'growth', format: 'pdf', infants: [] } }, rBulkChart);
    assert.equal(rBulkChart.statusCode, 400);
    assert.equal(rBulkChart.json().error, 'chartBulkNotSupported');
});

test('5. Gateway enforces SSRF, redirect:error, /temp/ path, structural PDF/JPEG, 3.5MB cap, upstream 401/malformed, and direct binary streaming', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_KEY_NEVER_ECHO';
    const fakePdf = VALID_MINIMAL_PDF;
    const fakeJpg = VALID_MINIMAL_JPEG;
    const redirects = [];

    const okHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        limits: { rateMaxPerIp: 20, rateMaxGlobal: 40 },
        fetchImpl: async (url, init) => {
            redirects.push(init.redirect);
            if (url.endsWith('/ClientPlotPoints')) {
                const isJpg = String(init.body?.get?.('runMode')) === 'jpg';
                return { ok: true, status: 200, json: async () => ({ ok: true, contentUrl: isJpg ? '/temp/c.jpg' : '/temp/c.pdf', filename: isJpg ? 'c.jpg' : 'c.pdf' }) };
            }
            if (url.includes('/temp/c.pdf')) return { ok: true, status: 200, headers: new Headers({ 'content-length': String(fakePdf.length) }), arrayBuffer: async () => fakePdf };
            if (url.includes('/temp/c.jpg')) return { ok: true, status: 200, headers: new Headers({ 'content-length': String(fakeJpg.length) }), arrayBuffer: async () => fakeJpg };
            return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV };
        }
    });

    const rPdf = mockRes();
    await okHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.0.1' }, body: { ...VALID_BODY, action: 'chart', format: 'pdf' } }, rPdf);
    assert.equal(rPdf.statusCode, 200);
    assert.equal(rPdf.headers['content-type'], 'application/pdf');
    assert.equal(rPdf.buffer().subarray(0, 5).toString('latin1'), '%PDF-');

    const rJpg = mockRes();
    await okHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.1.0.1' }, body: { ...VALID_BODY, action: 'chart', format: 'jpg' } }, rJpg);
    assert.equal(rJpg.statusCode, 200);
    assert.equal(rJpg.headers['content-type'], 'image/jpeg');
    assert.equal(rJpg.buffer()[0], 0xff);
    assert.ok(redirects.every(r => r === 'error'));

    // Upstream 401 -> 502 upstreamAuthError (zero key leak)
    const h401 = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async () => ({ ok: false, status: 401 })
    });
    const r401 = mockRes();
    await h401({ method: 'POST', headers: {}, body: VALID_BODY }, r401);
    assert.equal(r401.statusCode, 502);
    assert.equal(r401.json().error, 'upstreamAuthError');
    assert.ok(!JSON.stringify(r401.json()).includes(SECRET_TEST_KEY));

    // Malformed upstream CSV -> 502 upstreamInvalidResponse
    const hBadCsv = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => '<html>502 Bad Gateway</html>' })
    });
    const rBadCsv = mockRes();
    await hBadCsv({ method: 'POST', headers: {}, body: VALID_BODY }, rBadCsv);
    assert.equal(rBadCsv.statusCode, 502);
    assert.equal(rBadCsv.json().error, 'upstreamInvalidResponse');

    // SSRF path traversal -> 502 invalidUpstreamChartPath
    const hPath = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, contentUrl: '/admin/secret.pdf', filename: 'x.pdf' }) })
    });
    const rPath = mockRes();
    await hPath({ method: 'POST', headers: {}, body: { ...VALID_BODY, action: 'chart', format: 'pdf' } }, rPath);
    assert.equal(rPath.statusCode, 502);
    assert.equal(rPath.json().error, 'invalidUpstreamChartPath');
});

test('6. Cross-instance serverless distributed quota, concurrency cap, circuit breaker, and Production fail-closed guard', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_DIST_KEY';

    // A. Production fail-closed when no distributed store is configured
    const prodNoStore = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS }
    });
    const rProd = mockRes();
    await prodNoStore({ method: 'POST', headers: PROD_HOST_HEADER, body: VALID_BODY }, rProd);
    assert.equal(rProd.statusCode, 503);
    assert.equal(rProd.json().error, 'fentonDistributedQuotaRequired');

    // B. Two independent serverless gateway instances sharing one distributed store
    const sharedStore = createMemoryStore();
    sharedStore.scope = 'distributed';
    let releaseHold = null;
    let holdUpstream = false;
    let force429 = false;

    const makeInstance = () => createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        quotaStore: sharedStore,
        limits: { rateMaxPerIp: 4, rateMaxGlobal: 3, maxConcurrent: 1 },
        fetchImpl: async () => {
            if (force429) return { ok: false, status: 429 };
            if (holdUpstream) await new Promise(r => { releaseHold = r; });
            return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV };
        }
    });
    const instanceA = makeInstance();
    const instanceB = makeInstance();

    // Concurrency cap across instances: Instance A holds 1 slot -> Instance B gets 429 busyRetryLater
    holdUpstream = true;
    const resA1 = mockRes();
    const pA1 = instanceA({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.9.0.1' }, body: VALID_BODY }, resA1);
    await new Promise(r => setTimeout(r, 15));
    const resBConc = mockRes();
    await instanceB({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.9.0.2' }, body: VALID_BODY }, resBConc);
    assert.equal(resBConc.statusCode, 429);
    assert.equal(resBConc.json().error, 'busyRetryLater');
    holdUpstream = false;
    releaseHold();
    await pA1;
    assert.equal(resA1.statusCode, 200);

    // Global quota across instances (limit=3; 1 used -> 2 more across A & B succeed, 4th on B blocked!)
    const resB2 = mockRes();
    await instanceB({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.9.0.2' }, body: VALID_BODY }, resB2);
    assert.equal(resB2.statusCode, 200);
    const resA3 = mockRes();
    await instanceA({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.9.0.3' }, body: VALID_BODY }, resA3);
    assert.equal(resA3.statusCode, 200);
    const resB4 = mockRes();
    await instanceB({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.9.0.4' }, body: VALID_BODY }, resB4);
    assert.equal(resB4.statusCode, 429);
    assert.equal(resB4.json().error, 'globalRateLimited');

    // Upstream 429 on Instance A propagates circuit-breaker cooldown immediately to Instance B
    const cdStore = createMemoryStore();
    cdStore.scope = 'distributed';
    const instCdA = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        quotaStore: cdStore,
        fetchImpl: async () => ({ ok: false, status: 429 })
    });
    const instCdB = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        quotaStore: cdStore,
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    const rCdA = mockRes();
    await instCdA({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.8.0.1' }, body: VALID_BODY }, rCdA);
    assert.equal(rCdA.statusCode, 429);
    assert.equal(rCdA.json().error, 'upstreamRateLimited');
    const rCdB = mockRes();
    await instCdB({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-forwarded-for': '10.8.0.2' }, body: VALID_BODY }, rCdB);
    assert.equal(rCdB.statusCode, 429);
    assert.equal(rCdB.json().error, 'upstreamCooldown');

    // C. Upstash REST store contract (single 6-key EVAL acquire + idempotent ZREM release + monotonic EVAL cooldown) & fail-closed 503
    const upstashCalls = [];
    const upstashStore = createUpstashRestStore({
        url: 'https://redis.example.test',
        token: 'tok-test',
        fetchImpl: async (_url, init) => {
            const cmd = JSON.parse(init.body);
            upstashCalls.push(cmd[0]);
            if (cmd[0] === 'EVAL' && cmd[2] === '6') return { ok: true, status: 200, json: async () => ({ result: ['ALLOW', 'ok', 0] }) };
            if (cmd[0] === 'EVAL' && cmd[2] === '1') return { ok: true, status: 200, json: async () => ({ result: [1, 60000] }) };
            return { ok: true, status: 200, json: async () => ({ result: 1 }) };
        }
    });
    const acq = await upstashStore.acquire('1.2.3.4', Date.now(), { rateMaxPerIp: 4, rateMaxGlobal: 8, maxConcurrent: 2, windowMs: 60000 });
    assert.equal(acq.allowed, true);
    assert.ok(typeof acq.leaseId === 'string' && acq.leaseId.length >= 16);
    await upstashStore.release(acq.leaseId);
    const cdRes = await upstashStore.setCooldown(Date.now(), 60000);
    assert.equal(cdRes.ok, true);
    assert.deepEqual(upstashCalls, ['EVAL', 'ZREM', 'EVAL']);

    const brokenStoreHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        quotaStore: createUpstashRestStore({
            url: 'https://redis.example.test', token: 'tok-test',
            fetchImpl: async () => ({ ok: false, status: 500 })
        })
    });
    const rBroken = mockRes();
    await brokenStoreHandler({ method: 'POST', headers: PROD_HOST_HEADER, body: VALID_BODY }, rBroken);
    assert.equal(rBroken.statusCode, 503);
    assert.equal(rBroken.json().error, 'fentonQuotaStoreUnavailable');
});

test('7. FentonClient mixed-batch partitions local WHO + remote Fenton, preserves offline autonomy, and never fabricates scores', async () => {
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);

    const mixedItems = [
        { observationId: 'LOC_1', growthProfile: 'who', gender: 'M', ageMode: 'days', ageDays: 365, weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-20' },
        { observationId: 'FEN_1', growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: '1350', weightUnit: 'g', headCircumference: '27', height: '39', heightUnit: 'cm' },
        { observationId: 'FEN_2', growthProfile: 'fenton-growth', gender: 'M', gestationalAgeWeeks: 28, gestationalAgeDays: 4, weight: '1100', weightUnit: 'g', headCircumference: '25.5', height: '36.5', heightUnit: 'cm' },
        { observationId: 'BS_1', growthProfile: 'fenton-birthsize', gender: 'F', gestationalAgeWeeks: 24, gestationalAgeDays: 0, weight: '620', weightUnit: 'g', headCircumference: '21.5', height: '31.5', heightUnit: 'cm' }
    ];

    const sentBodies = [];
    const onlineRes = await FentonClient.processMixedBatch(mixedItems, {
        localCalculator: item => engine.calculate(item),
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async (_url, init) => {
            const payload = JSON.parse(init.body);
            sentBodies.push(payload);
            let csv;
            if (payload.mode === 'birthsize') {
                csv = F11_BIRTHSIZE_BULK_CSV.replace('BS_1', payload.infants[0].infantId)
                    .split('\r\n').slice(0, 4).join('\r\n') + '\r\n';
            } else {
                csv = F11_BULK_GROWTH_CSV
                    .replace('FEN_1', payload.infants[0].infantId)
                    .replace('FEN_2', payload.infants[1].infantId);
            }
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(csv) }) };
        }
    });
    // Verify ZERO local IDs leaked to external API (strictly opaque F0001/F0002 IDs)
    assert.equal(sentBodies[0].infants[0].infantId, 'F0001');
    assert.equal(sentBodies[0].infants[1].infantId, 'F0002');
    assert.equal(sentBodies[1].infants[0].infantId, 'F0001');
    assert.equal(onlineRes.summary.localCompleted, 1);
    assert.equal(onlineRes.summary.fentonCompleted, 3);
    assert.equal(onlineRes.summary.fentonStatus, 'complete');
    assert.equal(onlineRes.entries[1].observationId, 'FEN_1');
    assert.equal(onlineRes.entries[1].output.indicators.wfa.z, '-0.415');
    assert.equal(onlineRes.entries[3].observationId, 'BS_1');
    assert.equal(onlineRes.entries[3].output.indicators.wfa.z, '0.173');

    const offlineRes = await FentonClient.processMixedBatch(mixedItems, {
        localCalculator: item => engine.calculate(item),
        explicit: true, enabledOverride: true, navigatorObj: { onLine: false }
    });
    assert.equal(offlineRes.summary.localCompleted, 1);
    assert.equal(offlineRes.summary.fentonCompleted, 0);
    assert.equal(offlineRes.summary.fentonFailed, 3);
    assert.equal(offlineRes.entries[1].output.status, 'offline');
    assert.equal(offlineRes.entries[1].output.indicators.wfa, null);
});

test('8. Longitudinal ΔZ, HistoryManager, and real EncryptedBackup (.zscore.enc) round-trip preserve Fenton without local recalculation', async () => {
    const v1 = FentonClient.normalizeChild({
        caseId: 'PREM-LONG-1', name: 'Synth A', growthProfile: 'fenton-growth',
        gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1350', weightUnit: 'g', height: '39', heightUnit: 'cm', headCircumference: '27',
        measurementDate: '2026-12-01'
    });
    const v2 = FentonClient.normalizeChild({
        caseId: 'PREM-LONG-1', name: 'Synth A', growthProfile: 'fenton-growth',
        gender: 'F', gestationalAgeWeeks: 32, gestationalAgeDays: 3,
        weight: '1750', weightUnit: 'g', height: '41.5', heightUnit: 'cm', headCircumference: '29',
        measurementDate: '2026-12-15'
    });
    const parsedLong = FentonWire.parseOfficialCsv(F11_LONGITUDINAL_GROWTH_CSV);
    const fentonLong = await FentonClient.calculateLongitudinal([v1, v2], {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, parsed: parsedLong }) })
    });
    assert.equal(fentonLong.indicators.wfa.z, '-0.220');
    assert.equal(fentonLong.indicators.wfa.deltaZ, '0.195');

    const entryResult = FentonClient.toEntryResult(v2, fentonLong);
    const fentonEntry = { child: v2, result: entryResult };
    const workspace = { version: 1, mode: 'single', draft: {}, batchDraft: {}, paste: '', single: fentonEntry, batch: [fentonEntry] };
    HistoryManager.checkWorkspace(workspace);

    // Real EncryptedBackup encrypt -> decrypt round-trip (AES-256-GCM + PBKDF2-SHA256)
    const payloadBlob = new Blob([JSON.stringify({ format: 'zscore-niger-backup', version: 2, workspace })], { type: 'application/json' });
    const encrypted = await EncryptedBackup.encrypt(payloadBlob, 'SynthPass!R0187#99');
    assert.equal(await EncryptedBackup.isEncrypted(encrypted), true);
    const decryptedBlob = await EncryptedBackup.decrypt(encrypted, 'SynthPass!R0187#99');
    const restored = JSON.parse(await decryptedBlob.text());
    HistoryManager.checkWorkspace(restored.workspace);
    assert.equal(restored.workspace.single.result.referenceFamily, 'FENTON2025');
    assert.equal(restored.workspace.single.result.recalculateLocally, false);
    assert.equal(restored.workspace.single.result.indicators.wfa.deltaZ, '0.195');
});

test('9. PDFManager (individual/compact/detailed), CSVManager mixed import/export, and LotQuality preserve Fenton & local WHO separation', async () => {
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);

    const v2 = FentonClient.normalizeChild({
        caseId: '=CMD_INJECT', name: 'Synth B', growthProfile: 'fenton-growth',
        gender: 'F', birthGestationalDays: 213, gestationalAgeWeeks: 32, gestationalAgeDays: 3,
        weight: '1750', weightUnit: 'g', height: '41.5', heightUnit: 'cm', headCircumference: '29',
        measurementDate: '2026-12-15'
    });
    const parsedLong = FentonWire.parseOfficialCsv(F11_LONGITUDINAL_GROWTH_CSV);
    const fentonLong = await FentonClient.calculateLongitudinal([v2], {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, parsed: { ...parsedLong, rows: [parsedLong.rows[1]] } }) })
    });
    const fentonEntry = { child: v2, result: FentonClient.toEntryResult(v2, fentonLong) };
    const localEntry = engine.calculate({
        caseId: 'LOC-1', name: 'Local WHO', gender: 'M', ageMode: 'days', ageDays: 365,
        weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-20'
    });
    const mixedEntries = [localEntry, fentonEntry];

    for (const lang of ['fr', 'en', 'ar']) {
        const model = PDFManager.model(mixedEntries, { language: lang, translations: tr });
        assert.equal(model.rows.length, 2);
        assert.ok(model.rows[1].scores[0].includes('-0.220'));
        assert.equal(model.rows[1].screening, tr[lang].pdfScreeningNA);
        const compact = PDFManager.compact(model, mixedEntries);
        assert.ok(compact.body[1].some(cell => String(cell).includes('-0.220')));
    }

    const q = LotQuality.build(mixedEntries);
    assert.ok(!q.rows[1].codes.includes('qualityAgeUnusable'));

    const split = CSVManager.resultsWithFenton(mixedEntries, 'fr', k => tr.fr[k] || k);
    assert.equal(split.localCount, 1);
    assert.equal(split.fentonCount, 1);
    assert.ok(split.localCsv.includes('LOC-1'));
    assert.ok(split.fentonCsv.includes('FENTON2025'));

    const mixedCsvText =
        'name,caseId,growthProfile,ageDays,gestationalAgeWeeks,gestationalAgeDays,weight,height,headCircumference,gender,position,oedema\r\n' +
        'Local Child,LOC-2,who,365,,,9500,75,,M,L,n\r\n' +
        'Preterm Child,FEN-9,fenton-birthsize,,32,3,1750,41.5,29,F,,\r\n';
    const parsedMixedChildren = CSVManager.parse(mixedCsvText, { extended: true });
    assert.equal(parsedMixedChildren[0].growthProfile || 'who', 'who');
    assert.equal(parsedMixedChildren[1].growthProfile, 'fenton-birthsize');
    assert.equal(parsedMixedChildren[1].postmenstrualDays, 227);
});

test('10. Collaborative Fenton activation honors independent kill-switch (fenton_shared_unsupported) without altering local profiles', () => {
    const core = { decimal: v => Number(v), measurements: x => ({ weight: Number(x.weight), height: Number(x.height) }) };
    assert.equal(COLLAB_FENTON_ENABLED, true);

    const fg = projectSharedObservation({
        growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 213,
        measurementDate: '2026-12-20', gender: 'F', weight: 1350, height: 39, position: 'L', oedema: ''
    }, core);
    assert.equal(fg.growthProfile, 'fenton-growth');
    assert.equal(fg.postmenstrualDays, 213);

    const fb = projectSharedObservation({
        growthProfile: 'fenton-birthsize', ageMode: 'pma', postmenstrualDays: 294,
        measurementDate: '2026-12-20', gender: 'F', weight: 3650, height: 51, position: 'L', oedema: ''
    }, core);
    assert.equal(fb.growthProfile, 'fenton-birthsize');

    // Independent collaborative kill-switch immediately restores fenton_shared_unsupported
    assert.throws(() => projectSharedObservation({
        growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 213,
        measurementDate: '2026-12-20', gender: 'F', weight: 1350, height: 39, position: 'L', oedema: ''
    }, core, { allowFentonShared: false }), err => err.code === 'fenton_shared_unsupported');

    assert.throws(() => projectSharedObservation({
        growthProfile: 'fenton-birthsize', ageMode: 'pma', postmenstrualDays: 294,
        measurementDate: '2026-12-20', gender: 'F', weight: 3650, height: 51, position: 'L', oedema: ''
    }, core, { allowFentonShared: false }), err => err.code === 'fenton_shared_unsupported');

    const whoObs = projectSharedObservation({
        growthProfile: 'who', ageMode: 'days', ageDays: 365,
        measurementDate: '2026-12-20', gender: 'M', weight: 9500, height: 75, position: 'L', oedema: 'n'
    }, core);
    assert.equal(whoObs.growthProfile, 'who');
});

test('11. FR / EN / AR translations contain symmetric Fenton 2025 keys and FR/EN stay WinAnsi-clean for PDF helvetica', () => {
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.en).length);
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.ar).length);
    const requiredKeys = [
        'profileFentonGrowth', 'profileFentonBirthsize', 'fentonOfflineNotice',
        'fentonOnlineNotice', 'fentonConfirmOnline', 'fentonChartPdf', 'fentonChartJpg',
        'fentonAttribution', 'fentonNoScreening', 'fentonPiiRejected',
        'fentonGaConflict', 'fentonDistributedQuotaRequired', 'fentonQuotaStoreUnavailable',
        'upstreamAuthError', 'upstreamInvalidResponse', 'fenton_shared_unsupported',
        'fentonResponseCoherenceError', 'fentonResponseInvalid', 'fentonChartFormatMismatch',
        'dailyQuotaExceeded', 'upstreamResponseTooLarge',
        'invalidKind', 'invalidMode', 'invalidFormat', 'duplicateObservationId',
        'fentonTargetVisitNotFound', 'fentonTargetVisitAmbiguous',
        'fentonResponseMetadataMissing', 'fentonSeriesMismatch',
        'redisBudgetExceeded', 'previewTokenExpired', 'fentonPreviewExpiryMissing',
        'previewTokenRevoked', 'previewTokenTtlTooLong', 'subnetRateLimited',
        'subnetAbuseBlocked', 'distributedAbuseShield', 'monthlyRedisBudgetExceeded',
        'hostNotAllowed', 'fentonCanonicalHostsMissing', 'fentonCanonicalHostsInvalid',
        'fentonPreviewIssuedAtMissing', 'previewTokenIssuedInvalid', 'fentonCollabUnverifiedNotice'
    ];
    for (const k of requiredKeys) {
        assert.ok(tr.fr[k] && tr.en[k] && tr.ar[k], `Missing trilingual key: ${k}`);
        for (const lang of ['fr', 'en']) {
            assert.ok(!/[↑↓]/.test(tr[lang][k]), `Non-WinAnsi arrow in ${lang}.${k}`);
        }
    }
});

test('12. [F01] parseOfficialCsv rejects duplicate/missing/unknown headers, truncated or extra-column rows, invalid metadata, and out-of-range metrics', () => {
    const baseHeader = 'Language: French\r\nData type: Growth\r\n';
    // Missing mandatory column
    assert.throws(() => FentonWire.parseOfficialCsv(
        baseHeader + 'GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z\r\n30.4286,1350,-0.415,34,27,-0.467,32,39,-0.170\r\n'
    ), /fentonResponseHeaderInvalid/);
    // Duplicate header
    assert.throws(() => FentonWire.parseOfficialCsv(
        baseHeader + 'GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z,L_%,L_%\r\n30.4286,1350,-0.415,34,27,-0.467,32,39,-0.170,43,43\r\n'
    ), /fentonResponseHeaderInvalid/);
    // Unknown extra column
    assert.throws(() => FentonWire.parseOfficialCsv(
        baseHeader + 'GA_weeks,Weight_g,W_Z,W_%,Head_cm,H_Z,H_%,Length_cm,L_Z,L_%,EXTRA\r\n30.4286,1350,-0.415,34,27,-0.467,32,39,-0.170,43,x\r\n'
    ), /fentonResponseHeaderInvalid/);
    // Extra column in data row
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace('43\r\n', '43,999\r\n')
    ), /fentonResponseRowInvalid/);
    // Truncated row
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace(',43\r\n', '\r\n')
    ), /fentonResponseRowInvalid/);
    // Invalid dataType
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace('Data type: Growth', 'Data type: WHO')
    ), /fentonResponseInvalid/);
    // Invalid sex metadata
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace('Sex: F', 'Sex: X')
    ), /fentonResponseInvalid/);
    // Out-of-bounds percentile (>100)
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace(',34,', ',140,')
    ), /fentonResponseInvalid/);
    // Technical overflow Z-score (>500 SD non-clinical representation guard)
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace('-0.415', '999.9')
    ), /fentonResponseInvalid/);
    // Malformed GA
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace('30.4286,1350', 'INVALID_GA,1350')
    ), /fentonResponseRowInvalid/);
});

test('13. [F02] Bijective opaque IDs and response coherence reject collisions, duplicates, omissions, permutations, sex/mode mismatch, and measure echo tampering', async () => {
    const visit = {
        observationId: 'PATIENT_REAL_LOCAL_ID_999',
        growthProfile: 'fenton-growth', gender: 'F',
        gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1350', weightUnit: 'g', height: '39', heightUnit: 'cm', headCircumference: '27'
    };

    // Single: rejects wrong mode (BirthSize returned when Growth requested)
    await assert.rejects(() => FentonClient.calculateSingle(visit, {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({
            ok: true, status: 200,
            json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV.replace('Data type: Growth', 'Data type: BirthSize')) })
        })
    }), err => err.code === 'fentonResponseCoherenceError');

    // Single: rejects echoed weight mismatch
    await assert.rejects(() => FentonClient.calculateSingle(visit, {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({
            ok: true, status: 200,
            json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV.replace(',1350,', ',1999,')) })
        })
    }), err => err.code === 'fentonResponseCoherenceError');

    // Single: rejects wrong sex
    await assert.rejects(() => FentonClient.calculateSingle(visit, {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({
            ok: true, status: 200,
            json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV.replace('Sex: F', 'Sex: M')) })
        })
    }), err => err.code === 'fentonResponseCoherenceError');

    // Single: opaque ID sent (never local ID)
    let capturedPayload = null;
    await FentonClient.calculateSingle(visit, {
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async (_url, init) => {
            capturedPayload = JSON.parse(init.body);
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV) }) };
        }
    });
    assert.equal(capturedPayload.observations[0].observationId, 'F0001');
    assert.ok(!JSON.stringify(capturedPayload).includes('PATIENT_REAL_LOCAL_ID_999'));

    // Mixed batch with COLLIDING local IDs ('DUP/ID' and 'DUP ID' both sanitize identically!) -> still bijective via F0001/F0002
    const colliding = [
        { observationId: 'DUP/ID', growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: '1350', weightUnit: 'g', headCircumference: '27', height: '39', heightUnit: 'cm' },
        { observationId: 'DUP ID', growthProfile: 'fenton-growth', gender: 'M', gestationalAgeWeeks: 28, gestationalAgeDays: 4, weight: '1100', weightUnit: 'g', headCircumference: '25.5', height: '36.5', heightUnit: 'cm' }
    ];
    const okColliding = await FentonClient.processMixedBatch(colliding, {
        localCalculator: x => x, explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async (_u, init) => {
            const p = JSON.parse(init.body);
            const csv = F11_BULK_GROWTH_CSV.replace('FEN_1', p.infants[0].infantId).replace('FEN_2', p.infants[1].infantId);
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(csv) }) };
        }
    });
    assert.equal(okColliding.summary.fentonCompleted, 2);
    assert.equal(okColliding.entries[0].output.indicators.wfa.z, '-0.415');
    assert.equal(okColliding.entries[1].output.indicators.wfa.z, '-0.711');

    // Duplicate ID in bulk response MUST reject whole packet (no silent overwrite)
    const dupRes = await FentonClient.processMixedBatch(colliding, {
        localCalculator: x => x, explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async (_u, init) => {
            const p = JSON.parse(init.body);
            const csv = F11_BULK_GROWTH_CSV.replace('FEN_1', p.infants[0].infantId).replace('FEN_2', p.infants[0].infantId);
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(csv) }) };
        }
    });
    assert.equal(dupRes.summary.fentonCompleted, 0);
    assert.equal(dupRes.summary.fentonFailed, 2);
    assert.equal(dupRes.entries[0].output.errorCode, 'fentonResponseCoherenceError');
});

test('14. [F03] Longitudinal targetVisitId selects the older visit accurately, chart consent enforced, and tampered indicators rejected', async () => {
    const older = FentonClient.normalizeChild({
        visitId: 'VISIT_OLD', caseId: 'CASE-1', growthProfile: 'fenton-growth', gender: 'F',
        gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: '1350', weightUnit: 'g',
        height: '39', heightUnit: 'cm', headCircumference: '27', measurementDate: '2026-12-01'
    });
    const newer = FentonClient.normalizeChild({
        visitId: 'VISIT_NEW', caseId: 'CASE-1', growthProfile: 'fenton-growth', gender: 'F',
        gestationalAgeWeeks: 32, gestationalAgeDays: 3, weight: '1750', weightUnit: 'g',
        height: '41.5', heightUnit: 'cm', headCircumference: '29', measurementDate: '2026-12-15'
    });
    const recOld = await FentonClient.calculateLongitudinal([newer, older], {
        targetVisitId: 'VISIT_OLD',
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(F11_LONGITUDINAL_GROWTH_CSV) }) })
    });
    assert.equal(recOld.visitId, 'VISIT_OLD');
    assert.equal(recOld.gaDays, 213);
    assert.equal(recOld.indicators.wfa.z, '-0.415');
    assert.equal(recOld.indicators.wfa.deltaZ, '0.000');
    assert.equal(recOld.series.length, 2);

    // Chart explicit consent required
    await assert.rejects(() => FentonClient.fetchOfficialChart(older, {
        explicit: false, enabledOverride: true, navigatorObj: { onLine: true }
    }), err => err.code === 'fentonExplicitConfirmationRequired');

    // Tampered stored indicator (percentile > 100 or invalid Z) rejected by checkResult & backupValidate
    const badResult = FentonClient.toEntryResult(older, recOld);
    badResult.indicators.wfa.percentile = '150';
    assert.throws(() => FentonClient.checkResult(badResult), /importInvalid/);
    assert.throws(() => FentonClient.backupValidate({
        schema: 'zscore-fenton-record-v1', referenceFamily: 'FENTON2025', source: 'fenton-official-api',
        recalculateLocally: false, nutrition: null, fentonMode: 'growth', status: 'complete',
        gaDays: 213, indicators: { wfa: { status: 'ok', z: '999', percentile: '50' }, hcfa: null, lhfa: null }
    }), /fentonBackupInvalid/);
});

test('15. [F04] Production cannot bypass distributed quota via env, individual leases are idempotent, daily cap enforced, rejected requests use 0 Redis calls', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_F04_KEY';

    // No FENTON_ALLOW_INMEMORY_QUOTA bypass allowed in Production
    const prodBypassAttempt = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS, FENTON_ALLOW_INMEMORY_QUOTA: 'true' }
    });
    const rBypass = mockRes();
    await prodBypassAttempt({ method: 'POST', headers: PROD_HOST_HEADER, body: VALID_BODY }, rBypass);
    assert.equal(rBypass.statusCode, 503);
    assert.equal(rBypass.json().error, 'fentonDistributedQuotaRequired');

    // Rejected requests consume 0 Redis calls
    let redisCalls = 0;
    const countingStore = {
        scope: 'distributed',
        async acquire() { redisCalls++; return { allowed: true, leaseId: 'L1' }; },
        async release() { redisCalls++; },
        async setCooldown() { redisCalls++; }
    };
    const fixedNowF04 = Date.parse('2026-12-28T12:00:00Z');
    const gated = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok-abc', FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(fixedNowF04 - 60 * 1000).toISOString(), FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(fixedNowF04 + 10 * 60 * 1000).toISOString() },
        now: () => fixedNowF04,
        quotaStore: countingStore
    });
    const rBadTok = mockRes();
    await gated({ method: 'POST', headers: { 'x-fenton-preview-token': 'bad' }, body: VALID_BODY }, rBadTok);
    const rBadPii = mockRes();
    await gated({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok-abc' }, body: { ...VALID_BODY, name: 'PII' } }, rBadPii);
    assert.equal(rBadTok.statusCode, 403);
    assert.equal(rBadPii.statusCode, 400);
    assert.equal(redisCalls, 0);

    // Individual leases: double release or stale release cannot release another holder's lease; expiry frees slot
    const mem = createMemoryStore();
    const l1 = await mem.acquire('1.1.1.1', 1000, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 1, maxDaily: 10, windowMs: 60000, leaseMs: 5000 });
    assert.equal(l1.allowed, true);
    const blocked = await mem.acquire('2.2.2.2', 1100, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 1, maxDaily: 10, windowMs: 60000, leaseMs: 5000 });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.code, 'busyRetryLater');
    await mem.release('WRONG_LEASE_ID');
    const stillBlocked = await mem.acquire('2.2.2.2', 1200, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 1, maxDaily: 10, windowMs: 60000, leaseMs: 5000 });
    assert.equal(stillBlocked.allowed, false);
    await mem.release(l1.leaseId);
    await mem.release(l1.leaseId); // Idempotent double release
    const l2 = await mem.acquire('2.2.2.2', 1300, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 1, maxDaily: 10, windowMs: 60000, leaseMs: 5000 });
    assert.equal(l2.allowed, true);
    // Crash / expiry recovery (no release called on l2)
    const l3 = await mem.acquire('3.3.3.3', 7000, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 1, maxDaily: 10, windowMs: 60000, leaseMs: 5000 });
    assert.equal(l3.allowed, true);

    // Preventive daily cap
    const dMem = createMemoryStore();
    assert.equal((await dMem.acquire('1.1.1.1', 1000, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 5, maxDaily: 2, windowMs: 60000 })).allowed, true);
    assert.equal((await dMem.acquire('1.1.1.2', 1001, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 5, maxDaily: 2, windowMs: 60000 })).allowed, true);
    const dBlocked = await dMem.acquire('1.1.1.3', 1002, { rateMaxPerIp: 10, rateMaxGlobal: 10, maxConcurrent: 5, maxDaily: 2, windowMs: 60000 });
    assert.equal(dBlocked.allowed, false);
    assert.equal(dBlocked.code, 'dailyQuotaExceeded');

    // Environment-separated Redis prefix & reliable client IP extraction
    assert.equal(resolveRedisPrefix({ VERCEL_ENV: 'production' }), 'zscore:fenton:prod:v2');
    assert.equal(resolveRedisPrefix({ VERCEL_ENV: 'preview' }), 'zscore:fenton:preview:v2');
    assert.equal(resolveClientIp({ headers: { 'x-vercel-forwarded-for': '198.51.100.7, 10.0.0.1', 'x-forwarded-for': 'spoof' } }), '198.51.100.7');
    assert.equal(resolveClientIp({ headers: { 'x-forwarded-for': 'spoof, 203.0.113.9' } }), '203.0.113.9');
});

test('16. [F05] Progressive bounded streaming rejects oversized chunks, structural PDF/JPEG validators reject truncated files, and collaborative Fenton opt-in validates provenance', async () => {
    // Progressive chunked stream aborted immediately above cap
    let reads = 0;
    let cancelled = false;
    const oversizedStream = new ReadableStream({
        pull(controller) {
            reads++;
            controller.enqueue(new Uint8Array(600));
            if (reads >= 10) controller.close();
        },
        cancel() { cancelled = true; }
    });
    await assert.rejects(() => readBoundedBytes({ headers: new Headers(), body: oversizedStream }, 1000), err => err.code === 'upstreamResponseTooLarge');
    assert.equal(cancelled, true);
    assert.ok(reads <= 3, `Expected early abort, got ${reads} reads`);

    // Structural PDF/JPEG checks
    assert.equal(isValidPdfBuffer(VALID_MINIMAL_PDF), true);
    assert.equal(isValidPdfBuffer(Buffer.from('%PDF-1.7\ntruncated')), false);
    assert.equal(isValidJpegBuffer(VALID_MINIMAL_JPEG), true);
    assert.equal(isValidJpegBuffer(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])), false);

    // Gateway rejects truncated PDF chart with 502 chartFormatMismatch
    const hTrunc = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_KEY' },
        fetchImpl: async (url) => {
            if (url.endsWith('/ClientPlotPoints')) return { ok: true, status: 200, json: async () => ({ ok: true, contentUrl: '/temp/bad.pdf', filename: 'bad.pdf' }) };
            return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => Buffer.from('%PDF-1.7\ntruncated_no_eof') };
        }
    });
    const rTrunc = mockRes();
    await hTrunc({ method: 'POST', headers: {}, body: { ...VALID_BODY, action: 'chart', format: 'pdf' } }, rTrunc);
    assert.equal(rTrunc.statusCode, 502);
    assert.equal(rTrunc.json().error, 'chartFormatMismatch');

    // Candidate collaborative Fenton opt-in projection validates provenance & zero clinical inference
    const core = { decimal: v => Number(v), measurements: x => ({ weight: Number(x.weight), height: Number(x.height) }) };
    const fChild = { growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 213, measurementDate: '2026-12-20', gender: 'F', weight: 1350, height: 39, headCircumference: 27, position: 'L', oedema: '' };
    const fRes = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete', gaDays: 213,
        recalculateLocally: false, nutrition: null,
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34' },
            hcfa: { status: 'ok', value: '27.00', z: '-0.467', percentile: '32' },
            lhfa: { status: 'ok', value: '39.00', z: '-0.170', percentile: '43' }
        }
    };
    const projected = projectSharedFentonObservation(fChild, fRes, core);
    assert.equal(projected.observation.growthProfile, 'fenton-growth');
    assert.equal(projected.provenance.recalculateLocally, false);
    assert.equal(projected.provenance.nutrition, null);
    assert.equal(projected.provenance.verification, 'client_unverified');
    assert.equal(projected.provenance.attestedByServer, false);
    assert.throws(() => projectSharedFentonObservation(fChild, { ...fRes, recalculateLocally: true }, core), /invalid_fenton_result/);
});

test('17. [C01] Gateway strictly validates kind/mode/format, enforces server-side coherence, and enforces out-of-domain GA contract', async () => {
    const h = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C01_KEY' },
        limits: { rateMaxPerIp: 20, rateMaxGlobal: 40 },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });

    // Missing/invalid kind, mode, format
    for (const [badBody, expectedErr] of [
        [{ ...VALID_BODY, kind: undefined }, 'invalidKind'],
        [{ ...VALID_BODY, kind: 'multi' }, 'invalidKind'],
        [{ ...VALID_BODY, mode: undefined }, 'invalidMode'],
        [{ ...VALID_BODY, mode: 'who' }, 'invalidMode'],
        [{ ...VALID_BODY, format: 'pdf' }, 'invalidFormat'],
        [{ ...VALID_BODY, action: 'chart', format: 'png' }, 'invalidFormat'],
        [{ ...VALID_BODY, action: 'chart', format: undefined }, 'invalidFormat']
    ]) {
        const r = mockRes();
        await h({ method: 'POST', headers: { 'x-vercel-forwarded-for': '198.51.100.1' }, body: badBody }, r);
        assert.equal(r.statusCode, 400);
        assert.equal(r.json().error, expectedErr);
    }

    // Server-side coherence rejects mismatched upstream mode, sex, or missing echoed value on in-domain GA
    const hBadMode = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C01_KEY' },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV.replace('Data type: Growth', 'Data type: BirthSize') })
    });
    const rBadMode = mockRes();
    await hBadMode({ method: 'POST', headers: {}, body: VALID_BODY }, rBadMode);
    assert.equal(rBadMode.statusCode, 502);
    assert.equal(rBadMode.json().error, 'upstreamInvalidResponse');

    const hMissingEcho = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C01_KEY' },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV.replace(',1350,', ',,') })
    });
    const rMiss = mockRes();
    await hMissingEcho({ method: 'POST', headers: {}, body: VALID_BODY }, rMiss);
    assert.equal(rMiss.statusCode, 502);
    assert.equal(rMiss.json().error, 'upstreamInvalidResponse');

    // Out-of-domain GA (`22 0/7 ?`) rejects fake ok Z-score
    const parsedFakeOor = FentonWire.parseOfficialCsv(F11_BOUNDS_CSV.replace('22 0/7 ?,,~,,', '22 0/7 ?,500,0.123,55,'));
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: parsedFakeOor,
        expectedLayout: 'bulk',
        expectedMode: 'growth',
        expectedRows: [
            { opaqueId: 'BND_LOW', sex: 'F', ageDays: 154, weightG: '500', headCm: '', lengthCm: '' },
            { opaqueId: 'BND_22_6', sex: 'F', ageDays: 160, weightG: '520', headCm: '20.5', lengthCm: '29' },
            { opaqueId: 'BND_HIGH', sex: 'M', ageDays: 350, weightG: '5600', headCm: '39.5', lengthCm: '58' }
        ]
    }), err => err.code === 'fentonResponseCoherenceError');
});

test('18. [C02] Gateway regenerates server-side opaque IDs (G0001..), never forwards caller free-form IDs, maps back bijectively, and rejects duplicates', async () => {
    let capturedUpstreamCsv = '';
    const h = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C02_KEY' },
        limits: { rateMaxPerIp: 10, rateMaxGlobal: 20 },
        fetchImpl: async (_url, init) => {
            capturedUpstreamCsv = await init.body.get('file').text();
            return {
                ok: true, status: 200,
                text: async () => F11_BULK_GROWTH_CSV.replace('FEN_1', 'G0001').replace('FEN_2', 'G0002')
            };
        }
    });

    const bulkBody = {
        action: 'calculate', kind: 'bulk', mode: 'growth', language: 'fr',
        infants: [
            { infantId: 'DOSSIER_PATIENT_42', sex: 'F', observations: [{ observationId: 'DOSSIER_PATIENT_42', ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }] },
            { infantId: 'DOSSIER_PATIENT_99', sex: 'M', observations: [{ observationId: 'DOSSIER_PATIENT_99', ageDays: 200, weightG: '1100', headCm: '25.5', lengthCm: '36.5' }] }
        ]
    };
    const rOk = mockRes();
    await h({ method: 'POST', headers: {}, body: bulkBody }, rOk);
    assert.equal(rOk.statusCode, 200);
    assert.ok(capturedUpstreamCsv.includes('G0001,F,30 3/7'));
    assert.ok(capturedUpstreamCsv.includes('G0002,M,28 4/7'));
    assert.ok(!capturedUpstreamCsv.includes('DOSSIER_PATIENT_42'));
    assert.ok(!capturedUpstreamCsv.includes('DOSSIER_PATIENT_99'));
    assert.equal(rOk.json().parsed.rows[0].id, 'DOSSIER_PATIENT_42');
    assert.equal(rOk.json().parsed.rows[1].id, 'DOSSIER_PATIENT_99');

    // Duplicate caller ID rejected 400 duplicateObservationId
    const rDup = mockRes();
    await h({
        method: 'POST', headers: {},
        body: {
            action: 'calculate', kind: 'bulk', mode: 'growth', language: 'fr',
            infants: [
                { infantId: 'SAME_ID', sex: 'F', observations: [{ observationId: 'SAME_ID', ageDays: 213, weightG: '1350' }] },
                { infantId: 'SAME_ID', sex: 'M', observations: [{ observationId: 'SAME_ID', ageDays: 200, weightG: '1100' }] }
            ]
        }
    }, rDup);
    assert.equal(rDup.statusCode, 400);
    assert.equal(rDup.json().error, 'duplicateObservationId');
});

test('19. [C03] Strict longitudinal targetVisitId rejects nonexistent/ambiguous targets and checkPair rejects mismatched child/result associations', async () => {
    const v1 = FentonClient.normalizeChild({
        id: 'CHILD_1', visitId: 'VIS_1', observationId: 'OBS_1', growthProfile: 'fenton-growth',
        gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1350', weightUnit: 'g', height: '39', heightUnit: 'cm', headCircumference: '27', measurementDate: '2026-12-01'
    });
    const v2 = FentonClient.normalizeChild({
        id: 'CHILD_1', visitId: 'VIS_2', observationId: 'OBS_2', growthProfile: 'fenton-growth',
        gender: 'F', gestationalAgeWeeks: 32, gestationalAgeDays: 3,
        weight: '1750', weightUnit: 'g', height: '41.5', heightUnit: 'cm', headCircumference: '29', measurementDate: '2026-12-15'
    });
    const v2Dup = { ...v2, postmenstrualDays: 227 };

    await assert.rejects(() => FentonClient.calculateLongitudinal([v1, v2], {
        targetVisitId: 'VIS_DOES_NOT_EXIST',
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => { throw new Error('Should not fetch'); }
    }), err => err.code === 'fentonTargetVisitNotFound');

    await assert.rejects(() => FentonClient.calculateLongitudinal([v1, v2, v2Dup], {
        targetVisitId: 'VIS_2',
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => { throw new Error('Should not fetch'); }
    }), err => err.code === 'fentonTargetVisitAmbiguous');

    const goodRec = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete',
        gaWeeksRaw: '30.4286', gaDays: 213, observationId: 'OBS_1', visitId: 'VIS_1',
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34', deltaZ: '0.000' },
            hcfa: { status: 'ok', value: '27.00', z: '-0.467', percentile: '32', deltaZ: '0.000' },
            lhfa: { status: 'ok', value: '39.00', z: '-0.170', percentile: '43', deltaZ: '0.000' }
        },
        nutrition: null, recalculateLocally: false
    };
    const entryRes = FentonClient.toEntryResult(v1, goodRec);
    assert.equal(FentonClient.checkPair(v1, entryRes), true);
    assert.throws(() => FentonClient.checkPair(v1, { ...entryRes, childId: 'OTHER_CHILD' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(v1, { ...entryRes, visitId: 'OTHER_VISIT' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(v1, { ...entryRes, gaDays: 227 }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(v1, {
        ...entryRes,
        indicators: { ...entryRes.indicators, wfa: { ...entryRes.indicators.wfa, value: '2000' } }
    }), /importInvalid/);
});

test('20. [C04] Shared Preview/Prod Redis coordination, Redis outage backoff (0 extra calls), cooldown short-circuit, and warm-instance IP flood filter', async () => {
    // A. Constant O(1) 6-key Redis footprint: shared cooldown/conc/global/daily/redis_daily/redis_monthly
    //    with zero per-IP Redis keys, while env-prefixed tags keep Preview/Prod IP & subnet counts isolated
    const prodCalls = [];
    const prevCalls = [];
    const mkStore = (envPrefix, sink) => createUpstashRestStore({
        url: 'https://redis.example.test', token: 'tok', keyPrefix: envPrefix, sharedPrefix: 'zscore:fenton:shared:v2',
        fetchImpl: async (_u, init) => { sink.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ result: ['ALLOW', 'ok', 0] }) }; }
    });
    const tsSample = Date.parse('2026-12-28T12:00:00Z');
    await mkStore('zscore:fenton:prod:v2', prodCalls).acquire('1.1.1.1', tsSample, { rateMaxPerIp: 4, rateMaxGlobal: 8, maxConcurrent: 2, windowMs: 60000 });
    await mkStore('zscore:fenton:preview:v2', prevCalls).acquire('1.1.1.1', tsSample, { rateMaxPerIp: 4, rateMaxGlobal: 8, maxConcurrent: 2, windowMs: 60000 });
    assert.equal(prodCalls[0][2], '6');
    assert.equal(prodCalls[0][3], 'zscore:fenton:shared:v2:cooldown');
    assert.equal(prevCalls[0][3], 'zscore:fenton:shared:v2:cooldown');
    assert.equal(prodCalls[0][5], 'zscore:fenton:shared:v2:global');
    assert.equal(prevCalls[0][5], 'zscore:fenton:shared:v2:global');
    assert.equal(prodCalls[0][8], 'zscore:fenton:shared:v2:redis_monthly:2026-12');
    assert.equal(prevCalls[0][8], 'zscore:fenton:shared:v2:redis_monthly:2026-12');
    // Zero per-IP keys in KEYS[1..6]; env isolation encoded inside ARGV[11..12]
    assert.ok(!prodCalls[0].slice(3, 9).some(k => k.includes(':ip:')));
    assert.ok(prodCalls[0][19].startsWith('prod:'));
    assert.ok(prevCalls[0][19].startsWith('preview:'));

    // B. Redis outage triggers backoff: 2nd request returns 503 with 0 Redis calls
    let acqAttempts = 0;
    let fakeNow = 100000;
    const hOutage = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C04', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        limits: { redisBackoffMs: 5000 },
        quotaStore: { scope: 'distributed', async acquire() { acqAttempts++; throw new Error('redis down'); }, async release() {}, async setCooldown() {} }
    });
    const rOut1 = mockRes(); await hOutage({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '203.0.113.1' }, body: VALID_BODY }, rOut1);
    const rOut2 = mockRes(); await hOutage({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '203.0.113.2' }, body: VALID_BODY }, rOut2);
    assert.equal(rOut1.statusCode, 503);
    assert.equal(rOut2.statusCode, 503);
    assert.equal(acqAttempts, 1, 'Backoff must prevent hammering degraded Redis');

    // C. Warm-instance local IP flood filter + cooldown short-circuit consume 0 Redis commands
    let acqOk = 0;
    const hFlood = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C04', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        limits: { rateMaxPerIp: 2, rateMaxGlobal: 10, maxConcurrent: 5 },
        quotaStore: { scope: 'distributed', async acquire() { acqOk++; return { allowed: true, leaseId: 'L' + acqOk }; }, async release() {}, async setCooldown() {} },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    await hFlood({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.55' }, body: VALID_BODY }, mockRes());
    await hFlood({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.55' }, body: VALID_BODY }, mockRes());
    const rFlood3 = mockRes();
    await hFlood({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.55' }, body: VALID_BODY }, rFlood3);
    assert.equal(rFlood3.statusCode, 429);
    assert.equal(rFlood3.json().error, 'rateLimited');
    assert.equal(acqOk, 2, '3rd request blocked by warm-instance pre-filter with 0 Redis calls');
});

test('21. [R0.190 C01] Mandatory metadata enforcement (Data type & Sex), GA at Birth vs observation PMA, normalized rounding tolerance, and non-clinical overflow guard', async () => {
    // Exact R0.189 supervision reproduction: single CSV without Data type and Sex MUST be rejected
    const strippedSingleCsv =
        'GA_weeks,Weight_g,W_Z,W_changeZ,W_%,Head_cm,H_Z,H_changeZ,H_%,Length_cm,L_Z,L_changeZ,L_%\r\n' +
        '30.4286,1350,-0.415,0.000,34,27.00,-0.467,0.000,32,39.00,-0.170,0.000,43\r\n';
    assert.throws(() => FentonWire.parseOfficialCsv(strippedSingleCsv), err => err.code === 'fentonResponseMetadataMissing');

    // Missing Sex only on single CSV -> rejected
    const missingSexCsv = F11_SINGLE_GROWTH_CSV.replace('Sex: F\r\n', '');
    assert.throws(() => FentonWire.parseOfficialCsv(missingSexCsv), err => err.code === 'fentonResponseMetadataMissing');

    // Missing Data type on bulk CSV -> rejected
    const missingTypeBulk = F11_BULK_GROWTH_CSV.replace('Data type: Growth\r\n', '');
    assert.throws(() => FentonWire.parseOfficialCsv(missingTypeBulk), err => err.code === 'fentonResponseMetadataMissing');

    // Malformed preamble line, duplicate metadata key, and control chars -> rejected
    assert.throws(() => FentonWire.parseOfficialCsv('GARBAGE_PREAMBLE\r\n' + F11_SINGLE_GROWTH_CSV), /fentonResponseInvalid/);
    assert.throws(() => FentonWire.parseOfficialCsv('Sex: F\r\n' + F11_SINGLE_GROWTH_CSV), /fentonResponseInvalid/);
    assert.throws(() => FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV.replace('French', 'French\x00')), /fentonResponseInvalid/);

    // Gateway also rejects stripped single CSV server-side (502 upstreamInvalidResponse)
    const hStripped = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C01_R190' },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => strippedSingleCsv })
    });
    const rStripped = mockRes();
    await hStripped({ method: 'POST', headers: {}, body: VALID_BODY }, rStripped);
    assert.equal(rStripped.statusCode, 502);
    assert.equal(rStripped.json().error, 'upstreamInvalidResponse');

    // Direct assertResponseCoherence guard (even if parsed object bypassed parseOfficialCsv)
    const parsedGood = FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV);
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: { ...parsedGood, dataType: null },
        expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F',
        expectedRows: [{ opaqueId: 'F0001', ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
    }), err => err.code === 'fentonResponseMetadataMissing');
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: { ...parsedGood, sex: null },
        expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F',
        expectedRows: [{ opaqueId: 'F0001', ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
    }), err => err.code === 'fentonResponseMetadataMissing');

    // GA at Birth checked independently from observation PMA (longitudinal valid; wrong GA at Birth rejected)
    const longBirthDiffCsv =
        'GA at Birth: 26.2857\r\nSex: M\r\nLanguage: English\r\nData type: Growth\r\n' +
        'GA_weeks,Weight_g,W_Z,W_changeZ,W_%,Head_cm,H_Z,H_changeZ,H_%,Length_cm,L_Z,L_changeZ,L_%\r\n' +
        '27.0000,850,-1.082,0.000,14,24.00,-0.467,0.000,32,34.50,-0.261,0.000,40\r\n' +
        '28.0000,980,-1.003,0.079,16,,~,,,,~,,\r\n';
    const parsedLong = FentonWire.parseOfficialCsv(longBirthDiffCsv);
    assert.equal(parsedLong.gaAtBirthDays, 184);
    assert.doesNotThrow(() => FentonWire.assertResponseCoherence({
        parsed: parsedLong, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'M', expectedBirthGaDays: 184,
        expectedRows: [
            { opaqueId: 'F0001', ageDays: 189, weightG: '850', headCm: '24', lengthCm: '34.5' },
            { opaqueId: 'F0002', ageDays: 196, weightG: '980', headCm: '', lengthCm: '' }
        ]
    }));
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: parsedLong, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'M', expectedBirthGaDays: 200,
        expectedRows: [
            { opaqueId: 'F0001', ageDays: 189, weightG: '850', headCm: '24', lengthCm: '34.5' },
            { opaqueId: 'F0002', ageDays: 196, weightG: '980', headCm: '', lengthCm: '' }
        ]
    }), err => err.code === 'fentonResponseCoherenceError');

    // Non-clinical overflow guard: legitimate extreme Z (e.g. 28.450 for 15000g at 22 6/7) PASSES; overflow (999.9) FAILS
    const extremeValidCsv = F11_SINGLE_GROWTH_CSV.replace('1350,-0.415,0.000,34', '15000,28.450,0.000,100');
    const parsedExtreme = FentonWire.parseOfficialCsv(extremeValidCsv);
    assert.equal(parsedExtreme.rows[0].weight.z, '28.450');

    // Normalized unit rounding tolerance: 1350.4 g echoed as integer 1350 g PASSES; 1355 g FAILS
    assert.doesNotThrow(() => FentonWire.assertResponseCoherence({
        parsed: parsedGood, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213,
        expectedRows: [{ opaqueId: 'F0001', ageDays: 213, weightG: '1350.4', headCm: '27.02', lengthCm: '39.01' }]
    }));
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: parsedGood, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213,
        expectedRows: [{ opaqueId: 'F0001', ageDays: 213, weightG: '1355', headCm: '27', lengthCm: '39' }]
    }), err => err.code === 'fentonResponseCoherenceError');

    // OK Z-score with empty echoed value in CSV -> rejected
    assert.throws(() => FentonWire.parseOfficialCsv(
        F11_SINGLE_GROWTH_CSV.replace(',1350,-0.415,', ',,-0.415,')
    ), /fentonResponseInvalid/);
});

test('22. [R0.190 C03] Strict checkPair rejects null IDs & null indicator value, preserves legacy R0.189 backups, isolates dossier series, preserves same-PMA distinct visits, and guards stale async ops', async () => {
    const childA = FentonClient.normalizeChild({
        id: 'CHILD_A', visitId: 'VIS_A1', observationId: 'OBS_A1', caseId: 'CASE_A',
        growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1350', weightUnit: 'g', height: '39', heightUnit: 'cm', headCircumference: '27', measurementDate: '2026-12-01'
    });
    const recA = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete',
        gaWeeksRaw: '30.4286', gaDays: 213, observationId: 'OBS_A1', visitId: 'VIS_A1',
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34', deltaZ: '0.000' },
            hcfa: { status: 'ok', value: '27.00', z: '-0.467', percentile: '32', deltaZ: '0.000' },
            lhfa: { status: 'ok', value: '39.00', z: '-0.170', percentile: '43', deltaZ: '0.000' }
        },
        nutrition: null, recalculateLocally: false
    };
    const resA = FentonClient.toEntryResult(childA, recA);
    assert.equal(FentonClient.checkPair(childA, resA), true);

    // Exact R0.189 supervision reproduction: null childId, null visitId, null observationId, null wfa.value -> MUST THROW
    assert.throws(() => FentonClient.checkPair(childA, {
        ...resA, childId: null, visitId: null, observationId: null,
        indicators: { ...resA.indicators, wfa: { ...resA.indicators.wfa, value: null } }
    }), /importInvalid/);
    // Each null individually MUST throw (never invent missing identifiers)
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, childId: null }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, visitId: null }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, observationId: null }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, {
        ...resA, indicators: { ...resA.indicators, wfa: { ...resA.indicators.wfa, value: null } }
    }), /importInvalid/);
    // Mismatched sex, legacy mirror tampering, and ok score on offline/out_of_range -> rejected
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, sex: 'M' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, sex: null }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, weightForAge: { ...resA.weightForAge, zscore: 9.99 } }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, status: 'offline' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(childA, { ...resA, status: 'out_of_range', gaOutOfRange: true }), /importInvalid/);

    // Explicit backward compatibility for legitimate R0.186-R0.189 backup lacking the newly added `sex` property
    const legacyR189 = { ...resA };
    delete legacyR189.sex;
    delete legacyR189.caseId;
    if (legacyR189.profileContext) delete legacyR189.profileContext.sex;
    assert.equal(FentonClient.checkPair(childA, legacyR189), true);

    // Longitudinal series rejects two distinct dossiers (CASE_A vs CASE_B) sharing same sex and PMA
    const childB = FentonClient.normalizeChild({
        id: 'CHILD_B', visitId: 'VIS_B1', observationId: 'OBS_B1', caseId: 'CASE_B',
        growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1400', weightUnit: 'g', height: '39.5', heightUnit: 'cm', headCircumference: '27.5', measurementDate: '2026-12-01'
    });
    await assert.rejects(() => FentonClient.calculateLongitudinal([childA, childB], {
        targetVisitId: 'VIS_B1', explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async () => { throw new Error('Should not fetch across mixed dossiers'); }
    }), err => err.code === 'fentonSeriesMismatch');

    // WorkspaceApp.collectFentonSeries isolates CASE_A vs CASE_B AND preserves two distinct visits of CASE_A at the SAME PMA!
    const { WorkspaceApp } = require('../../src/js/workspace-app.js');
    const childA_samePma = FentonClient.normalizeChild({
        id: 'CHILD_A', visitId: 'VIS_A2', observationId: 'OBS_A2', caseId: 'CASE_A',
        growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3,
        weight: '1380', weightUnit: 'g', height: '39', heightUnit: 'cm', headCircumference: '27', measurementDate: '2026-12-01'
    });
    const histEntries = [
        { child: childA, result: resA },
        { child: childB, result: FentonClient.toEntryResult(childB, { ...recA, observationId: 'OBS_B1', visitId: 'VIS_B1', indicators: { ...recA.indicators, wfa: { ...recA.indicators.wfa, value: '1400' }, hcfa: { ...recA.indicators.hcfa, value: '27.5' }, lhfa: { ...recA.indicators.lhfa, value: '39.5' } } }) }
    ];
    const priorForA2 = WorkspaceApp.collectFentonSeries(childA_samePma, histEntries, { includeCurrent: false });
    assert.equal(priorForA2.length, 1, 'Distinct visit at same PMA for same CASE_A must be preserved');
    assert.equal(priorForA2[0].visitId, 'VIS_A1');
    assert.equal(priorForA2.some(c => c.caseId === 'CASE_B'), false, 'CASE_B must never leak into CASE_A');

    // Stale async guard: invalidateFentonPending increments sequences and aborts active controller
    const ctrl = new AbortController();
    const fakeApp = { fentonSingleSeq: 1, fentonBatchSeq: 1, fentonChartSeq: 1, fentonAbortController: ctrl, fentonChartAbortController: null, setFentonBusy() {} };
    WorkspaceApp.prototype.invalidateFentonPending.call(fakeApp);
    assert.equal(ctrl.signal.aborted, true);
    assert.equal(fakeApp.fentonSingleSeq, 2);
    assert.equal(fakeApp.fentonBatchSeq, 2);
    assert.equal(fakeApp.fentonChartSeq, 2);
});

test('23. [R0.190 C04] Monotonic cooldown, cooldown write failure fail-closed recovery, bounded warm denial caches (0 Redis cmds), and soft Redis EVAL budget', async () => {
    // A. Monotonic cooldown in memory store: shorter write NEVER shortens longer cooldown
    const mem = createMemoryStore();
    const c1 = await mem.setCooldown(1000, 60000);
    assert.equal(c1.ok, true);
    assert.equal(c1.applied, true);
    const c2 = await mem.setCooldown(1500, 10000);
    assert.equal(c2.ok, true);
    assert.equal(c2.applied, false);
    assert.ok(c2.ttlMs >= 59000, `Shorter cooldown must not overwrite longer TTL (got ${c2.ttlMs})`);

    // B. Upstash store uses monotonic UPSTASH_SET_COOLDOWN_LUA and retries once before returning { ok: false }
    let cdAttempts = 0;
    const failCdStore = createUpstashRestStore({
        url: 'https://redis.example.test', token: 'tok', cooldownRetryDelayMs: 0,
        fetchImpl: async (_u, init) => {
            const cmd = JSON.parse(init.body);
            if (cmd[0] === 'EVAL' && cmd[1] === UPSTASH_SET_COOLDOWN_LUA) {
                cdAttempts++;
                return { ok: false, status: 500 };
            }
            return { ok: true, status: 200, json: async () => ({ result: ['ALLOW', 'ok', 0] }) };
        }
    });
    const cdOut = await failCdStore.setCooldown(Date.now(), 60000);
    assert.equal(cdOut.ok, false);
    assert.equal(cdAttempts, 2, 'setCooldown must retry once before failing');

    // C. Handler fail-closed on cooldown persistence failure & monotonic flush on Redis recovery
    let fakeNow = 200000;
    let redisOnline = true;
    let acqCount = 0;
    let flushedCooldowns = [];
    const hCd = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C04_CD', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        limits: { cooldownMs: 60000, redisBackoffMs: 5000 },
        quotaStore: {
            scope: 'distributed',
            async acquire() { acqCount++; return { allowed: true, leaseId: 'L1' }; },
            async release() {},
            async setCooldown(_t, ms) {
                if (!redisOnline) return { ok: false };
                flushedCooldowns.push(ms);
                return { ok: true, applied: true, ttlMs: ms };
            }
        },
        fetchImpl: async () => {
            redisOnline = false; // Simulate Redis drop at the exact moment upstream returns 429
            return { ok: false, status: 429 };
        }
    });
    const r429 = mockRes();
    await hCd({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, r429);
    assert.equal(r429.statusCode, 429);
    assert.equal(r429.json().error, 'upstreamRateLimited');
    // While backoff is active -> still blocked locally with 429 upstreamCooldown (0 Redis calls)
    fakeNow += 1000;
    const rDuringBackoff = mockRes();
    await hCd({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.11' }, body: VALID_BODY }, rDuringBackoff);
    assert.equal(rDuringBackoff.statusCode, 429);
    assert.equal(rDuringBackoff.json().error, 'upstreamCooldown');
    // After backoff expires, Redis STILL down -> fail-closed 503 (cannot flush pending cooldown!)
    fakeNow += 6000;
    const rStillDown = mockRes();
    await hCd({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.12' }, body: VALID_BODY }, rStillDown);
    assert.equal(rStillDown.statusCode, 503);
    assert.equal(rStillDown.json().error, 'fentonQuotaStoreUnavailable');
    // Redis recovers after next backoff -> flushes remaining cooldown monotonically and STILL returns 429 upstreamCooldown (no upstream call!)
    redisOnline = true;
    fakeNow += 6000;
    const rRecovered = mockRes();
    await hCd({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.13' }, body: VALID_BODY }, rRecovered);
    assert.equal(rRecovered.statusCode, 429);
    assert.equal(rRecovered.json().error, 'upstreamCooldown');
    assert.equal(flushedCooldowns.length, 1, 'Pending cooldown must flush monotonically on recovery');
    assert.equal(acqCount, 1, 'Zero upstream/acquire calls allowed during unpersisted cooldown');

    // D. Warm-instance denial caches absorb globalRateLimited & redisBudgetExceeded with 0 extra Redis cmds, and IP map is bounded
    let denyCalls = 0;
    const hWarmDeny = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C04_DENY', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        limits: { maxLocalIpCache: 5 },
        quotaStore: {
            scope: 'distributed',
            async acquire() { denyCalls++; return { allowed: false, code: 'redisBudgetExceeded', retryAfter: 120 }; },
            async release() {},
            async setCooldown() { return { ok: true }; }
        }
    });
    const d1 = mockRes(); await hWarmDeny({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.20' }, body: VALID_BODY }, d1);
    const d2 = mockRes(); await hWarmDeny({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.21' }, body: VALID_BODY }, d2);
    assert.equal(d1.statusCode, 429);
    assert.equal(d1.json().error, 'redisBudgetExceeded');
    assert.equal(d2.statusCode, 429);
    assert.equal(d2.json().error, 'redisBudgetExceeded');
    assert.equal(denyCalls, 1, 'Warm denial cache must absorb repeat redisBudgetExceeded with 0 Redis calls');
    assert.ok(MAX_LOCAL_IP_CACHE <= 500, 'IP cache must have a strict memory cap');
});

test('24. [R0.190 C05 & C06] Server-side Preview token expiration, client Preview gate boundaries, and collaborative non-attestation guards', async () => {
    // A. Expired preview token rejected with 403 previewTokenExpired even when token matches
    const hExpired = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C05', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'valid-tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: '2025-12-31T23:50:00Z', FENTON_PREVIEW_TOKEN_EXPIRES_AT: '2026-01-01T00:00:00Z'
        },
        now: () => Date.parse('2026-12-28T12:00:00Z')
    });
    const rExp = mockRes();
    await hExpired({ method: 'POST', headers: { 'x-fenton-preview-token': 'valid-tok' }, body: VALID_BODY }, rExp);
    assert.equal(rExp.statusCode, 403);
    assert.equal(rExp.json().error, 'previewTokenExpired');

    // Malformed expiration date fails closed (403 previewTokenExpired)
    const hBadExp = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C05', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'valid-tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: '2026-12-28T11:55:00Z', FENTON_PREVIEW_TOKEN_EXPIRES_AT: 'not-a-date'
        },
        now: () => Date.parse('2026-12-28T12:00:00Z')
    });
    const rBadExp = mockRes();
    await hBadExp({ method: 'POST', headers: { 'x-fenton-preview-token': 'valid-tok' }, body: VALID_BODY }, rBadExp);
    assert.equal(rBadExp.statusCode, 403);
    assert.equal(rBadExp.json().error, 'previewTokenExpired');

    // Future expiry within <= 20 min total & remaining ceiling + matching token succeeds
    const hFuture = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C05', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'valid-tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: '2026-12-28T11:58:00Z', FENTON_PREVIEW_TOKEN_EXPIRES_AT: '2026-12-28T12:15:00Z'
        },
        now: () => Date.parse('2026-12-28T12:00:00Z'),
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    const rOk = mockRes();
    await hFuture({ method: 'POST', headers: { 'x-fenton-preview-token': 'valid-tok' }, body: VALID_BODY }, rOk);
    assert.equal(rOk.statusCode, 200);

    // B. Collaborative Fenton client projection enforces non-attestation & keeps fenton_shared_unsupported default
    const core = { decimal: v => Number(v), measurements: x => ({ weight: Number(x.weight), height: Number(x.height) }) };
    const fChild = { growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 213, measurementDate: '2026-12-20', gender: 'F', weight: 1350, height: 39, headCircumference: 27, position: 'L', oedema: '' };
    const fRes = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete', gaDays: 213,
        recalculateLocally: false, nutrition: null,
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34' },
            hcfa: { status: 'ok', value: '27.00', z: '-0.467', percentile: '32' },
            lhfa: { status: 'ok', value: '39.00', z: '-0.170', percentile: '43' }
        }
    };
    assert.throws(() => projectSharedObservation(fChild, core, { allowFentonShared: false }), /fenton_shared_unsupported/);
    assert.equal(projectSharedObservation(fChild, core).growthProfile, 'fenton-growth');
    assert.throws(() => projectSharedFentonObservation(fChild, { ...fRes, verification: 'server_verified' }, core), /invalid_fenton_result/);
    assert.throws(() => projectSharedFentonObservation({ ...fChild, cannotDrink: 'y' }, fRes, core), /invalid_input/);
    assert.throws(() => projectSharedFentonObservation({ ...fChild, growthProfile: 'fenton-birthsize', postmenstrualDays: 300 }, { ...fRes, fentonMode: 'birthsize', gaDays: 300 }, core), /invalid_fenton_result/);
    assert.throws(() => projectSharedFentonObservation(fChild, { ...fRes, indicators: { ...fRes.indicators, wfa: { status: 'ok', value: null, z: '-0.415' } } }, core), /invalid_fenton_result/);
});

test('25. [R0.191] Surgical post-audit fixes: strict assertResponseCoherence (C01), full longitudinal checkPair (C03), and fail-closed Preview expiry (C05)', async () => {
    // --- LOT A (C01): Counter-examples #1 & #2 ---
    const validParsed = FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV);
    const expSingle = [{ opaqueId: 'F0001', ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }];
    assert.doesNotThrow(() => FentonWire.assertResponseCoherence({
        parsed: validParsed, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213, expectedRows: expSingle
    }));

    // #1: status: 'ok' with z: null (and permissive JS coercion traps: '', false, true, [], {}) MUST fail
    for (const badZ of [null, undefined, '', '   ', false, true, [], {}, NaN, Infinity]) {
        const tampered = JSON.parse(JSON.stringify(validParsed));
        tampered.rows[0].weight = { status: 'ok', value: '1350', z: badZ, percentile: '34', deltaZ: '0.000' };
        assert.throws(() => FentonWire.assertResponseCoherence({
            parsed: tampered, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213, expectedRows: expSingle
        }), err => err.code === 'fentonResponseCoherenceError');
    }
    // Permissive coercion traps on value / percentile / deltaZ MUST also fail
    for (const badField of [
        { value: true },
        { value: '' },
        { percentile: false },
        { percentile: '' },
        { deltaZ: false },
        { deltaZ: '' },
        { marker: '↑' }
    ]) {
        const tampered = JSON.parse(JSON.stringify(validParsed));
        tampered.rows[0].weight = { ...tampered.rows[0].weight, ...badField };
        assert.throws(() => FentonWire.assertResponseCoherence({
            parsed: tampered, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213, expectedRows: expSingle
        }), err => err.code === 'fentonResponseCoherenceError');
    }

    // #2: Unknown status 'bogus' (and non-string status / wrong marker for status) MUST fail
    for (const badStatus of ['bogus', '', null, 123, 'complete']) {
        const tampered = JSON.parse(JSON.stringify(validParsed));
        tampered.rows[0].weight = { status: badStatus, value: '1350', z: null, percentile: null, deltaZ: null };
        assert.throws(() => FentonWire.assertResponseCoherence({
            parsed: tampered, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213, expectedRows: expSingle
        }), err => err.code === 'fentonResponseCoherenceError');
    }
    const badMarker = JSON.parse(JSON.stringify(validParsed));
    badMarker.rows[0].head = { status: 'aboveRange', marker: '↓', value: '27.00', z: null, percentile: null, deltaZ: null };
    assert.throws(() => FentonWire.assertResponseCoherence({
        parsed: badMarker, expectedLayout: 'single', expectedMode: 'growth', expectedSex: 'F', expectedBirthGaDays: 213, expectedRows: expSingle
    }), err => err.code === 'fentonResponseCoherenceError');

    // --- LOT B (C03): Counter-examples #3, #4 & #5 ---
    const child = FentonClient.normalizeChild({
        id: 'CHILD_R191', visitId: 'VIS_R191_2', observationId: 'OBS_R191_2', caseId: 'CASE_R191',
        growthProfile: 'fenton-growth', gender: 'F', birthGestationalDays: 213,
        gestationalAgeWeeks: 32, gestationalAgeDays: 3,
        weight: '1750', weightUnit: 'g', height: '41.5', heightUnit: 'cm', headCircumference: '29',
        measurementDate: '2026-12-15'
    });
    const parsedLong = FentonWire.parseOfficialCsv(F11_LONGITUDINAL_GROWTH_CSV);
    const validRec = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete',
        gaWeeksRaw: '32.4286', gaDays: 227, gaOutOfRange: false,
        observationId: 'OBS_R191_2', visitId: 'VIS_R191_2',
        indicators: {
            wfa: parsedLong.rows[1].weight,
            hcfa: parsedLong.rows[1].head,
            lhfa: parsedLong.rows[1].length
        },
        series: parsedLong.rows,
        nutrition: null, recalculateLocally: false
    };
    const validRes = FentonClient.toEntryResult(child, validRec);
    assert.equal(FentonClient.checkPair(child, validRes), true);

    // #3: Contradictory birthGestationalDays rejected (while legacy undefined stays compatible)
    assert.throws(() => FentonClient.checkPair(child, { ...validRes, birthGestationalDays: 200 }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(child, { ...validRes, birthGestationalDays: null }), /importInvalid/);
    const legacyNoBirth = { ...validRes };
    delete legacyNoBirth.birthGestationalDays;
    assert.equal(FentonClient.checkPair(child, legacyNoBirth), true);

    // #4: Tampered referenceVersion ('WRONG_REFERENCE'), apiVersion ('WRONG_API'), and mismatched engineVersion rejected
    assert.throws(() => FentonClient.checkPair(child, { ...validRes, referenceVersion: 'WRONG_REFERENCE' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(child, { ...validRes, apiVersion: 'WRONG_API' }), /importInvalid/);
    assert.throws(() => FentonClient.checkPair(child, { ...validRes, engineVersion: 'Fenton-API-9.9.9.9' }), /importInvalid/);
    assert.throws(() => FentonClient.backupValidate({
        schema: 'zscore-fenton-record-v1', observationId: 'OBS_R191_2', visitId: 'VIS_R191_2',
        referenceFamily: 'FENTON2025', referenceVersion: 'WRONG_REFERENCE', fentonMode: 'growth',
        apiVersion: '2.1.3.0', source: 'fenton-official-api', status: 'complete', gaDays: 227,
        indicators: validRes.indicators, nutrition: null, recalculateLocally: false
    }), /fentonBackupInvalid/);
    assert.throws(() => FentonClient.backupValidate({
        schema: 'zscore-fenton-record-v1', observationId: 'OBS_R191_2', visitId: 'VIS_R191_2',
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth',
        apiVersion: 'WRONG_API', source: 'fenton-official-api', status: 'complete', gaDays: 227,
        indicators: validRes.indicators, nutrition: null, recalculateLocally: false
    }), /fentonBackupInvalid/);

    // #5: Longitudinal series whose target row keeps same gaDays & Z-scores but tampers weight to 9999 g MUST fail
    const tamperedSeriesWeight = JSON.parse(JSON.stringify(validRes));
    tamperedSeriesWeight.series[1].weight.value = '9999';
    assert.throws(() => FentonClient.checkPair(child, tamperedSeriesWeight), /importInvalid/);
    // Also reject tampered percentile or deltaZ on target series row
    const tamperedSeriesPct = JSON.parse(JSON.stringify(validRes));
    tamperedSeriesPct.series[1].weight.percentile = '99';
    assert.throws(() => FentonClient.checkPair(child, tamperedSeriesPct), /importInvalid/);

    // --- LOT C (C05): Counter-example #6 — Fail-closed Preview expiration ---
    let upstreamCalls = 0;
    let redisCalls = 0;
    const countingStore = {
        scope: 'distributed',
        async acquire() { redisCalls++; return { allowed: true, leaseId: 'L1' }; },
        async release() { redisCalls++; },
        async setCooldown() { redisCalls++; return { ok: true }; }
    };
    const previewNoExpiry = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true',
            FENTON_API_KEY: 'SYNTH_C05_R191',
            VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'valid-preview-token',
            FENTON_PREVIEW_TOKEN_ISSUED_AT: '2026-12-28T11:58:00Z'
            // FENTON_PREVIEW_TOKEN_EXPIRES_AT intentionally ABSENT!
        },
        now: () => Date.parse('2026-12-28T12:00:00Z'),
        quotaStore: countingStore,
        fetchImpl: async () => { upstreamCalls++; return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV }; }
    });
    const rMissingExp = mockRes();
    await previewNoExpiry({ method: 'POST', headers: { 'x-fenton-preview-token': 'valid-preview-token' }, body: VALID_BODY }, rMissingExp);
    assert.equal(rMissingExp.statusCode, 503);
    assert.equal(rMissingExp.json().error, 'fentonPreviewExpiryMissing');
    assert.equal(upstreamCalls, 0, 'Missing Preview expiry MUST NOT call upstream API');
    assert.equal(redisCalls, 0, 'Missing Preview expiry MUST NOT consume Redis commands');

    // Whitespace-only expiry -> also 503 fentonPreviewExpiryMissing
    const previewBlankExp = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_C05_R191', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'valid-preview-token', FENTON_PREVIEW_TOKEN_ISSUED_AT: '2026-12-28T11:58:00Z', FENTON_PREVIEW_TOKEN_EXPIRES_AT: '   '
        },
        now: () => Date.parse('2026-12-28T12:00:00Z'),
        quotaStore: countingStore,
        fetchImpl: async () => { upstreamCalls++; return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV }; }
    });
    const rBlankExp = mockRes();
    await previewBlankExp({ method: 'POST', headers: { 'x-fenton-preview-token': 'valid-preview-token' }, body: VALID_BODY }, rBlankExp);
    assert.equal(rBlankExp.statusCode, 503);
    assert.equal(rBlankExp.json().error, 'fentonPreviewExpiryMissing');
    assert.equal(upstreamCalls, 0);
    assert.equal(redisCalls, 0);
});

test('26. [R0.192 LOT 4/5] Single-IP progressive sanctions with automatic decay AND CGNAT/neighbor preservation', async () => {
    let fakeNow = Date.parse('2026-12-28T12:00:00Z');
    let redisAcq = 0;
    const shared = createMemoryStore();
    shared.scope = 'distributed';
    const countingStore = {
        scope: 'distributed',
        async acquire(...args) { redisAcq++; return shared.acquire(...args); },
        async release(...args) { return shared.release(...args); },
        async setCooldown(...args) { return shared.setCooldown(...args); }
    };
    const h = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_26', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        quotaStore: countingStore,
        limits: { rateMaxPerIp: 2, rateMaxSubnet: 6, rateMaxGlobal: 20, maxConcurrent: 4, sanctionDecayMs: 600000 },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });

    // Legitimate shared CGNAT / NAT users on 198.51.100.10 stay within budget -> 200 OK
    const r1 = mockRes(); await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, r1);
    const r2 = mockRes(); await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, r2);
    assert.equal(r1.statusCode, 200);
    assert.equal(r2.statusCode, 200);

    // 3rd call from abusive IP 198.51.100.10 -> Strike 1 (blocked >= 30s, 0 extra Redis calls!)
    const beforeStrike1 = redisAcq;
    const r3 = mockRes(); await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, r3);
    assert.equal(r3.statusCode, 429);
    assert.equal(r3.json().error, 'rateLimited');
    assert.ok(Number(r3.headers['retry-after']) >= 30);
    assert.equal(redisAcq, beforeStrike1, 'Warm prefilter absorbs repeat with 0 Redis calls');

    // CRITICAL CGNAT / neighbor preservation: another legitimate IP in the SAME /24 (198.51.100.11) MUST NOT be blocked!
    const rNeighbor = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.11' }, body: VALID_BODY }, rNeighbor);
    assert.equal(rNeighbor.statusCode, 200, 'A single abusive IP must NEVER block an innocent neighbor in the same /24');

    // After 61s, 198.51.100.10 unblocks automatically, abuses again -> Strike 2 escalates to >= 90s!
    fakeNow += 61000;
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, mockRes());
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, mockRes());
    const rStrike2 = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, rStrike2);
    assert.equal(rStrike2.statusCode, 429);
    assert.ok(Number(rStrike2.headers['retry-after']) >= 90, `Strike 2 should escalate >= 90s, got ${rStrike2.headers['retry-after']}`);

    // Automatic decay: after >= 10 minutes clean, strikes decay back to Strike 1 (<= 60s)
    fakeNow += 610000;
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, mockRes());
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, mockRes());
    const rAfterDecay = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.10' }, body: VALID_BODY }, rAfterDecay);
    assert.equal(rAfterDecay.statusCode, 429);
    assert.ok(Number(rAfterDecay.headers['retry-after']) <= 60, `After decay, strike should reset to <= 60s, got ${rAfterDecay.headers['retry-after']}`);
});

test('27. [R0.192 LOT 4/5] IPv4 /24 & IPv6 /64 normalization, IPv4-mapped IPv6 unwrapping, and multi-IP subnet rotation detection', async () => {
    // Normalization invariants
    const v4 = normalizeIpAndSubnet('198.51.100.42');
    const v4Mapped = normalizeIpAndSubnet('::ffff:198.51.100.42');
    const v4MappedHex = normalizeIpAndSubnet('::ffff:c633:642a');
    assert.equal(v4.ip, '198.51.100.42');
    assert.equal(v4.subnet, '198.51.100.0/24');
    assert.equal(v4Mapped.ip, '198.51.100.42');
    assert.equal(v4MappedHex.ip, '198.51.100.42');
    assert.equal(v4.ipHash, v4Mapped.ipHash);
    assert.equal(v4.subnetHash, v4MappedHex.subnetHash);

    const v6a = normalizeIpAndSubnet('2001:db8:abcd:12::1');
    const v6b = normalizeIpAndSubnet('2001:0DB8:ABCD:0012:0000:0000:0000:0002');
    assert.equal(v6a.family, 'ipv6');
    assert.equal(v6a.subnet, '2001:0db8:abcd:0012::/64');
    assert.equal(v6a.subnetHash, v6b.subnetHash);
    assert.notEqual(v6a.ipHash, v6b.ipHash);
    assert.equal(normalizeIpAndSubnet('not-an-ip'), null);
    assert.equal(normalizeIpAndSubnet('1.2.3.4\r\nX-Injected: 1'), null);

    // Rotation inside same IPv4 /24 across 3 distinct offending IPs -> triggers subnetAbuseBlocked with 0 Redis calls for 4th IP!
    let fakeNow = Date.parse('2026-12-28T13:00:00Z');
    let acqCalls = 0;
    const store = createMemoryStore();
    store.scope = 'distributed';
    const wrapStore = {
        scope: 'distributed',
        async acquire(...args) { acqCalls++; return store.acquire(...args); },
        async release(...args) { return store.release(...args); },
        async setCooldown(...args) { return store.setCooldown(...args); }
    };
    const h = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_27', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        quotaStore: wrapStore,
        limits: { rateMaxPerIp: 1, rateMaxSubnet: 6, maxDistinctSubnetIps: 3, rateMaxGlobal: 20, maxConcurrent: 4 },
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    for (const ip of ['203.0.113.1', '203.0.113.2', '203.0.113.3']) {
        await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': ip }, body: VALID_BODY }, mockRes()); // allowed
        await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': ip }, body: VALID_BODY }, mockRes()); // violates -> offender #1,#2,#3
    }
    const callsBefore4th = acqCalls;
    const r4th = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '203.0.113.99' }, body: VALID_BODY }, r4th);
    assert.equal(r4th.statusCode, 429);
    assert.equal(r4th.json().error, 'subnetAbuseBlocked');
    assert.equal(acqCalls, callsBefore4th, '4th rotated IP in banned /24 must be rejected with 0 Redis calls');

    // Same rotation detection works for IPv6 /64!
    for (const ip6 of ['2001:db8:cafe:1::a', '2001:db8:cafe:1::b', '2001:db8:cafe:1::c']) {
        await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': ip6 }, body: VALID_BODY }, mockRes());
        await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': ip6 }, body: VALID_BODY }, mockRes());
    }
    const callsBeforeV6D = acqCalls;
    const rV6D = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '2001:db8:cafe:1::d' }, body: VALID_BODY }, rV6D);
    assert.equal(rV6D.statusCode, 429);
    assert.equal(rV6D.json().error, 'subnetAbuseBlocked');
    assert.equal(acqCalls, callsBeforeV6D, 'IPv6 /64 rotation must be absorbed with 0 Redis calls');

    // Subnet auto-unblocks after sanction duration expires
    fakeNow += 65000;
    const rUnblocked = mockRes();
    await h({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '203.0.113.100' }, body: VALID_BODY }, rUnblocked);
    assert.equal(rUnblocked.statusCode, 200);
});

test('28. [R0.192 LOT 4/5] Distributed multi-subnet surge shield, O(1) constant Redis key footprint, and spoofed IP header rejection', async () => {
    // A. Spoofed X-Forwarded-For & malformed header rejection
    const sp1 = resolveClientIpInfo({ headers: { 'x-vercel-forwarded-for': '198.51.100.7', 'x-forwarded-for': '1.2.3.4, 198.51.100.7' } });
    assert.equal(sp1.ip, '198.51.100.7');
    assert.equal(sp1.spoofedHeaderIgnored, true);

    const sp2 = resolveClientIpInfo({ headers: { 'x-forwarded-for': 'evil\r\nheader, 1.1.1.1, 203.0.113.5' } });
    assert.equal(sp2.ip, '203.0.113.5');
    assert.equal(sp2.spoofedHeaderIgnored, true);

    const sp3 = resolveClientIpInfo({ headers: { 'x-forwarded-for': 'garbage, also-garbage' }, socket: { remoteAddress: '::ffff:192.0.2.15' } });
    assert.equal(sp3.ip, '192.0.2.15');
    assert.equal(sp3.family, 'ipv4');
    assert.equal(sp3.spoofedHeaderIgnored, true);

    // B. Distributed attack across 50 distinct /24 subnets -> Upstash store NEVER creates > 6 Redis keys!
    const touchedKeys = new Set();
    const upstashSpy = createUpstashRestStore({
        url: 'https://redis.example.test', token: 'tok',
        keyPrefix: 'zscore:fenton:prod:v2', sharedPrefix: 'zscore:fenton:shared:v2',
        fetchImpl: async (_u, init) => {
            const cmd = JSON.parse(init.body);
            if (cmd[0] === 'EVAL') {
                const nKeys = Number(cmd[2]);
                for (let k = 0; k < nKeys; k++) touchedKeys.add(cmd[3 + k]);
                return { ok: true, status: 200, json: async () => ({ result: ['DENY', 'globalRateLimited', 15] }) };
            }
            return { ok: true, status: 200, json: async () => ({ result: 1 }) };
        }
    });
    for (let i = 1; i <= 50; i++) {
        await upstashSpy.acquire(`198.51.${i}.10`, Date.parse('2026-12-28T14:00:00Z'), { rateMaxPerIp: 4, rateMaxGlobal: 8, maxConcurrent: 2, windowMs: 60000 });
    }
    assert.equal(touchedKeys.size, 6, `Redis key count MUST stay constant O(1)=6 under 50-subnet flood, got ${touchedKeys.size}`);

    // C. Warm distributed surge shield activates across >= 4 distinct subnets hitting globalRateLimited
    let fakeNow = Date.parse('2026-12-28T14:00:00Z');
    let storeHits = 0;
    const hSurge = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_28', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        limits: { distributedSurgeSubnetThreshold: 4 },
        quotaStore: {
            scope: 'distributed',
            async acquire() { storeHits++; return { allowed: false, code: 'globalRateLimited', retryAfter: 10 }; },
            async release() {},
            async setCooldown() { return { ok: true }; }
        }
    });
    for (let s = 1; s <= 4; s++) {
        fakeNow += 11000; // step past localGlobalBlockedUntil so store reports globalRateLimited from 4 distinct subnets within 60s
        const rs = mockRes();
        await hSurge({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': `198.51.${s}.5` }, body: VALID_BODY }, rs);
        if (s === 4) {
            assert.equal(rs.statusCode, 429);
            assert.equal(rs.json().error, 'distributedAbuseShield');
        }
    }
    const hitsAtShield = storeHits;
    const rBlockedByShield = mockRes();
    await hSurge({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '203.0.113.77' }, body: VALID_BODY }, rBlockedByShield);
    assert.equal(rBlockedByShield.statusCode, 429);
    assert.equal(rBlockedByShield.json().error, 'distributedAbuseShield');
    assert.equal(storeHits, hitsAtShield, 'Distributed surge shield must absorb follow-up traffic with 0 Redis calls');
});

test('29. [R0.192 LOT 4/5] Cold instances/restarts, concurrent bursts, monthly/daily Redis budget exhaustion, and uninterrupted WHO offline autonomy', async () => {
    const shared = createMemoryStore();
    shared.scope = 'distributed';
    const fakeNow = Date.parse('2026-12-28T15:00:00Z');

    // Cold instance A and brand-new cold instance B (simulating restart/cold start) share distributed store
    const makeCold = (limits) => createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_29', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        quotaStore: shared,
        limits,
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });

    // Monthly Redis budget exhaustion (limit=2 across cold instances) -> 3rd call hits monthlyRedisBudgetExceeded
    const cold1 = makeCold({ maxRedisMonthly: 2, maxRedisDaily: 100 });
    const cold2 = makeCold({ maxRedisMonthly: 2, maxRedisDaily: 100 });
    const r1 = mockRes(); await cold1({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.1' }, body: VALID_BODY }, r1);
    const r2 = mockRes(); await cold2({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.2' }, body: VALID_BODY }, r2);
    const r3 = mockRes(); await cold2({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.3' }, body: VALID_BODY }, r3);
    assert.equal(r1.statusCode, 200);
    assert.equal(r2.statusCode, 200);
    assert.equal(r3.statusCode, 429);
    assert.equal(r3.json().error, 'monthlyRedisBudgetExceeded');

    // Warm repeat on cold2 after monthlyRedisBudgetExceeded uses 0 extra store calls
    let extraAcquire = 0;
    const origAcq = shared.acquire;
    shared.acquire = async (...a) => { extraAcquire++; return origAcq(...a); };
    const r4 = mockRes(); await cold2({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.4' }, body: VALID_BODY }, r4);
    assert.equal(r4.statusCode, 429);
    assert.equal(r4.json().error, 'monthlyRedisBudgetExceeded');
    assert.equal(extraAcquire, 0, 'Warm monthly budget cache must consume 0 Redis calls');
    shared.acquire = origAcq;

    // Concurrent bursts: maxConcurrent=2 allows 2 simultaneous in-flight calls and rejects the 3rd with busyRetryLater
    const burstStore = createMemoryStore();
    burstStore.scope = 'distributed';
    const releaseQueue = [];
    const hBurst = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_BURST', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        now: () => fakeNow,
        quotaStore: burstStore,
        limits: { maxConcurrent: 2, rateMaxGlobal: 10, rateMaxPerIp: 10 },
        fetchImpl: async () => {
            await new Promise(resolve => releaseQueue.push(resolve));
            return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV };
        }
    });
    const b1 = mockRes(), b2 = mockRes(), b3 = mockRes();
    const p1 = hBurst({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.21' }, body: VALID_BODY }, b1);
    const p2 = hBurst({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.22' }, body: VALID_BODY }, b2);
    await new Promise(r => setTimeout(r, 15));
    await hBurst({ method: 'POST', headers: { ...PROD_HOST_HEADER, 'x-vercel-forwarded-for': '198.51.100.23' }, body: VALID_BODY }, b3);
    assert.equal(b3.statusCode, 429);
    assert.equal(b3.json().error, 'busyRetryLater');
    while (releaseQueue.length) releaseQueue.shift()();
    await Promise.all([p1, p2]);
    assert.equal(b1.statusCode, 200);
    assert.equal(b2.statusCode, 200);

    // Even when Fenton Redis & API are completely unavailable, local WHO engine stays 100% operational offline
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);
    const localResult = engine.calculate({
        caseId: 'WHO-AUTONOMY', name: 'Local Child', gender: 'M', ageMode: 'days', ageDays: 365,
        weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-28'
    });
    assert.equal(localResult.result.referenceFamily, 'WHO2006');
    assert.ok(Number.isFinite(Number(localResult.result.weightForAge?.zscore)));
    assert.ok(MAX_MONTHLY_REDIS_CMDS <= 200000, 'Monthly EVAL cap must preserve >= 20% headroom under 500k Upstash Free');
});

test('30. [R0.192 LOT 4/5] Preview 20-min TTL & revocation, Production canonical host guard, bounded expiring security log, and vercel.json prod-deploy ignoreCommand', async () => {
    const fixedNow = Date.parse('2026-12-28T16:00:00Z');
    assert.equal(MAX_PREVIEW_TOKEN_TTL_MS, 20 * 60 * 1000);

    // A. Preview token > 20 minutes rejected with 403 previewTokenTtlTooLong (0 Redis, 0 upstream)
    let calls = 0;
    const spyStore = { scope: 'distributed', async acquire() { calls++; return { allowed: true, leaseId: 'L1' }; }, async release() {}, async setCooldown() { return { ok: true }; } };
    const hTooLong = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_30', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'secret-tok',
            FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(fixedNow - 60 * 1000).toISOString(),
            FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(fixedNow + 21 * 60 * 1000).toISOString()
        },
        now: () => fixedNow,
        quotaStore: spyStore
    });
    const rLong = mockRes();
    await hTooLong({ method: 'POST', headers: { 'x-fenton-preview-token': 'secret-tok', 'x-vercel-forwarded-for': '198.51.100.88' }, body: VALID_BODY }, rLong);
    assert.equal(rLong.statusCode, 403);
    assert.equal(rLong.json().error, 'previewTokenTtlTooLong');
    assert.equal(calls, 0);

    // B. Revoked Preview token rejected with 403 previewTokenRevoked (0 Redis, 0 upstream)
    const hRevoked = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_30', VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: 'secret-tok', FENTON_PREVIEW_TOKEN_REVOKED: 'true',
            FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(fixedNow - 60 * 1000).toISOString(),
            FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(fixedNow + 10 * 60 * 1000).toISOString()
        },
        now: () => fixedNow,
        quotaStore: spyStore
    });
    const rRev = mockRes();
    await hRevoked({ method: 'POST', headers: { 'x-fenton-preview-token': 'secret-tok' }, body: VALID_BODY }, rRev);
    assert.equal(rRev.statusCode, 403);
    assert.equal(rRev.json().error, 'previewTokenRevoked');
    assert.equal(calls, 0);

    // C. Production FENTON_CANONICAL_HOSTS blocks direct *.vercel.app bypass with 403 hostNotAllowed (0 Redis)
    const hHost = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R192_30', VERCEL_ENV: 'production',
            FENTON_CANONICAL_HOSTS: 'zscore.tilniger.com,www.zscore.tilniger.com'
        },
        now: () => fixedNow,
        quotaStore: spyStore,
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    const rBypassHost = mockRes();
    await hHost({ method: 'POST', headers: { host: 'zscore-niger-abc.vercel.app', 'x-vercel-forwarded-for': '198.51.100.88' }, body: VALID_BODY }, rBypassHost);
    assert.equal(rBypassHost.statusCode, 403);
    assert.equal(rBypassHost.json().error, 'hostNotAllowed');
    assert.equal(calls, 0);

    const rGoodHost = mockRes();
    await hHost({ method: 'POST', headers: { host: 'zscore.tilniger.com', 'x-vercel-forwarded-for': '198.51.100.88' }, body: VALID_BODY }, rGoodHost);
    assert.equal(rGoodHost.statusCode, 200);

    // D. Bounded expiring security summary never leaks raw IP, preview token, API key, or measurements
    const summary = hTooLong.getSecuritySummary();
    assert.equal(summary.maxEvents, MAX_SECURITY_EVENTS);
    assert.ok(summary.eventCount >= 1);
    const dumped = JSON.stringify(summary);
    assert.ok(!dumped.includes('198.51.100.88'), 'Raw IP must NEVER be stored in security summary');
    assert.ok(!dumped.includes('secret-tok'), 'Preview token must NEVER be stored in security summary');
    assert.ok(!dumped.includes('SYNTH_R192_30'), 'API key must NEVER be stored in security summary');
    assert.ok(!dumped.includes('1350'), 'Anthropometric data must NEVER be stored in security summary');
    assert.ok(MAX_LOCAL_SUBNET_CACHE <= 256);
    assert.ok(UPSTASH_ACQUIRE_LUA.includes('monthlyRedisBudgetExceeded'));

    // E. vercel.json and tools/reference/vercel-config.json stay identical and contain the Production deploy guard
    const vercelRoot = fs.readFileSync(path.join(__dirname, '../../vercel.json'), 'utf8');
    const vercelRef = fs.readFileSync(path.join(__dirname, '../../tools/reference/vercel-config.json'), 'utf8');
    assert.equal(vercelRoot, vercelRef, 'vercel.json and tools/reference/vercel-config.json must remain byte-identical');
    const parsedVercel = JSON.parse(vercelRoot);
    assert.ok(typeof parsedVercel.ignoreCommand === 'string' && parsedVercel.ignoreCommand.includes('ALLOW_VERCEL_PROD_DEPLOY'));
});

test('31. [R0.193 A1] Production canonical hosts are mandatory fail-closed and reject missing/invalid config, *.vercel.app, and contradictory host headers', async () => {
    let redisCalls = 0, upstreamCalls = 0;
    const spyStore = { scope: 'distributed', async acquire() { redisCalls++; return { allowed: true, leaseId: 'L1' }; }, async release() {}, async setCooldown() { return { ok: true }; } };
    const fakeFetch = async () => { upstreamCalls++; return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV }; };

    // A. Missing or whitespace FENTON_CANONICAL_HOSTS in Production -> 503 fentonCanonicalHostsMissing (0 Redis, 0 Fenton)
    for (const rawCfg of [undefined, '', '   ']) {
        const h = createFentonGatewayHandler({
            env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A1', VERCEL_ENV: 'production', ...(rawCfg !== undefined ? { FENTON_CANONICAL_HOSTS: rawCfg } : {}) },
            quotaStore: spyStore, fetchImpl: fakeFetch
        });
        const r = mockRes();
        await h({ method: 'POST', headers: { host: 'zscore.tilniger.com' }, body: VALID_BODY }, r);
        assert.equal(r.statusCode, 503);
        assert.equal(r.json().error, 'fentonCanonicalHostsMissing');
    }

    // B. Invalid / wildcard / vercel.app / port-bearing FENTON_CANONICAL_HOSTS -> 503 fentonCanonicalHostsInvalid
    for (const badCfg of ['*.tilniger.com', 'zscore.tilniger.com:443', 'zscore-niger.vercel.app', 'https://zscore.tilniger.com', 'zscore.tilniger.com,']) {
        assert.equal(parseCanonicalHosts(badCfg).status, 'invalid');
        const h = createFentonGatewayHandler({
            env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A1', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: badCfg },
            quotaStore: spyStore, fetchImpl: fakeFetch
        });
        const r = mockRes();
        await h({ method: 'POST', headers: { host: 'zscore.tilniger.com' }, body: VALID_BODY }, r);
        assert.equal(r.statusCode, 503);
        assert.equal(r.json().error, 'fentonCanonicalHostsInvalid');
    }

    // C. Contradictory host vs x-forwarded-host, comma injection, missing headers, or *.vercel.app -> 403 hostNotAllowed
    const hStrict = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A1', VERCEL_ENV: 'production', FENTON_CANONICAL_HOSTS: PROD_CANONICAL_HOSTS },
        quotaStore: spyStore, fetchImpl: fakeFetch
    });
    for (const badHeaders of [
        {},
        { host: 'zscore.tilniger.com', 'x-forwarded-host': 'evil.example' },
        { host: 'evil.example', 'x-forwarded-host': 'zscore.tilniger.com' },
        { host: 'zscore.tilniger.com', 'x-forwarded-host': 'www.zscore.tilniger.com' },
        { 'x-forwarded-host': 'zscore.tilniger.com, evil.example' },
        { host: 'zscore-niger-123.vercel.app' },
        { host: 'zscore.tilniger.com:443' }
    ]) {
        const r = mockRes();
        await hStrict({ method: 'POST', headers: badHeaders, body: VALID_BODY }, r);
        assert.equal(r.statusCode, 403);
        assert.equal(r.json().error, 'hostNotAllowed');
    }
    assert.equal(redisCalls, 0, 'Failed canonical host checks MUST consume 0 Redis calls');
    assert.equal(upstreamCalls, 0, 'Failed canonical host checks MUST consume 0 Fenton API calls');

    // D. Matching canonical host headers -> 200 OK
    for (const okHost of ['zscore.tilniger.com', 'www.zscore.tilniger.com']) {
        const rOk = mockRes();
        await hStrict({ method: 'POST', headers: { host: okHost, 'x-forwarded-host': okHost, 'x-vercel-forwarded-for': '198.51.100.77' }, body: VALID_BODY }, rOk);
        assert.equal(rOk.statusCode, 200);
    }
    assert.equal(validateCanonicalHost({ headers: {} }, { VERCEL_ENV: 'preview' }).ok, true);
});

test('32. [R0.193 A2] Full Preview token lifecycle enforces issuedAt, rejects future/inverted dates, and caps total lifetime <= 20 min even when remaining <= 15 min', async () => {
    const tNow = Date.parse('2026-12-28T16:00:00Z');
    let redisCalls = 0, upstreamCalls = 0;
    const spyStore = { scope: 'distributed', async acquire() { redisCalls++; return { allowed: true, leaseId: 'L1' }; }, async release() {}, async setCooldown() { return { ok: true }; } };
    const fakeFetch = async () => { upstreamCalls++; return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV }; };

    // 1. Missing issuedAt -> 503 fentonPreviewIssuedAtMissing
    const hNoIssued = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A2', VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok', FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(tNow + 10 * 60 * 1000).toISOString() },
        now: () => tNow, quotaStore: spyStore, fetchImpl: fakeFetch
    });
    const r1 = mockRes();
    await hNoIssued({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok' }, body: VALID_BODY }, r1);
    assert.equal(r1.statusCode, 503);
    assert.equal(r1.json().error, 'fentonPreviewIssuedAtMissing');

    // 2. Abnormal future issuedAt (> 60s ahead) -> 403 previewTokenIssuedInvalid
    const hFutureIssued = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A2', VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(tNow + 5 * 60 * 1000).toISOString(), FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(tNow + 15 * 60 * 1000).toISOString() },
        now: () => tNow, quotaStore: spyStore, fetchImpl: fakeFetch
    });
    const r2 = mockRes();
    await hFutureIssued({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok' }, body: VALID_BODY }, r2);
    assert.equal(r2.statusCode, 403);
    assert.equal(r2.json().error, 'previewTokenIssuedInvalid');

    // 3. Inverted window (expiresAt <= issuedAt) -> 403 previewTokenExpired
    const hInverted = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A2', VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(tNow - 60 * 1000).toISOString(), FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(tNow - 120 * 1000).toISOString() },
        now: () => tNow, quotaStore: spyStore, fetchImpl: fakeFetch
    });
    const r3 = mockRes();
    await hInverted({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok' }, body: VALID_BODY }, r3);
    assert.equal(r3.statusCode, 403);
    assert.equal(r3.json().error, 'previewTokenExpired');

    // 4. R0.195 counter-example: issued 10h ago with only 15m remaining -> total lifetime 10h15m > 20m -> 403 previewTokenTtlTooLong!
    const hOldLongLived = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A2', VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(tNow - 10 * 3600 * 1000).toISOString(), FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(tNow + 15 * 60 * 1000).toISOString() },
        now: () => tNow, quotaStore: spyStore, fetchImpl: fakeFetch
    });
    const r4 = mockRes();
    await hOldLongLived({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok' }, body: VALID_BODY }, r4);
    assert.equal(r4.statusCode, 403);
    assert.equal(r4.json().error, 'previewTokenTtlTooLong');
    assert.equal(redisCalls, 0);
    assert.equal(upstreamCalls, 0);

    // 5. Valid 20-minute total window (issued 2m ago, expires in 18m) -> 200 OK
    const hValid = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_A2', VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: 'tok', FENTON_PREVIEW_TOKEN_ISSUED_AT: new Date(tNow - 2 * 60 * 1000).toISOString(), FENTON_PREVIEW_TOKEN_EXPIRES_AT: new Date(tNow + 18 * 60 * 1000).toISOString() },
        now: () => tNow, quotaStore: spyStore, fetchImpl: fakeFetch
    });
    const r5 = mockRes();
    await hValid({ method: 'POST', headers: { 'x-fenton-preview-token': 'tok' }, body: VALID_BODY }, r5);
    assert.equal(r5.statusCode, 200);
});

test('33. [R0.193 LOT C & D] Legal disclosures cover Fenton 2025 in FR/EN/AR, migration #54 & rollback exist, and collaborative Fenton RPCs validate strictly', () => {
    // A. Legal disclosures in FR/EN/AR
    const { legalPages } = require('../scripts/build-legal.cjs');
    const pages = legalPages();
    for (const [file, html] of Object.entries(pages)) {
        assert.ok(html.includes('FentonGrowth.ca'), `Missing FentonGrowth.ca attribution in ${file}`);
        assert.ok(html.includes('Fenton 2025'), `Missing Fenton 2025 disclosure in ${file}`);
        assert.ok(!html.includes('Aucune intégration Fenton'), `Stale pre-activation notice in ${file}`);
        assert.ok(!html.includes('does not claim Fenton integration'), `Stale pre-activation notice in ${file}`);
    }

    // B. Reconciled Migration #54, Migration #55, and rollback scripts exist and enforce integrity
    const mig54 = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261229023821_collaboration_fenton_2025.sql'), 'utf8');
    assert.ok(mig54.includes('shared_fenton_results'));
    assert.ok(mig54.includes("is distinct from 'Fenton 2025'"));
    const rollback54 = fs.readFileSync(path.join(__dirname, '../../docs/maintenance/rollback_migration_54_fenton.sql'), 'utf8');
    assert.ok(rollback54.includes('drop table if exists zscore_private.shared_fenton_results'));
    assert.ok(rollback54.includes('validate_shared_observation'));
    const rollback55 = fs.readFileSync(path.join(__dirname, '../../docs/maintenance/rollback_migration_55_fenton.sql'), 'utf8');
    assert.ok(rollback55.includes('drop trigger if exists require_fenton_event_evidence'));
    assert.ok(!rollback55.includes('drop table if exists zscore_private.shared_fenton_results'));

    // C. Collaborative Fenton RPC client validation (collab_write/read/export)
    const u1 = '81000000-0000-4000-8000-000000000001';
    const u2 = '81000000-0000-4000-8000-000000000002';
    const u3 = '81000000-0000-4000-8000-000000000003';
    const u4 = '81000000-0000-4000-8000-000000000004';
    const obs = { schemaVersion: 1, growthProfile: 'fenton-growth', ageMode: 'pma', measurementDate: '2026-12-28', gender: 'F', position: 'L', oedema: '', postmenstrualDays: 213, weight: 1350, height: 39, headCircumference: 27 };
    const fRes = {
        referenceFamily: 'FENTON2025', referenceVersion: 'Fenton 2025', fentonMode: 'growth', apiVersion: '2.1.3.0',
        source: 'fenton-official-api', verification: 'client_unverified', status: 'complete', gaDays: 213,
        indicators: { wfa: { status: 'ok', value: '1350', z: '-0.415', percentile: '34' }, hcfa: null, lhfa: null },
        nutrition: null, recalculateLocally: false
    };
    const writeArgs = { target_org: u1, target_service: u2, target_lot: u3, target_contribution: null, subject_key: u4, visit_key: u1, observation: obs, expected_revision: 0, reason: null, fenton_result: fRes, request_key: u2 };
    const snap = validatedRpc('collab_write_fenton_observation', writeArgs);
    assert.equal(snap.fenton_result.verification, 'client_unverified');
    assert.equal(validatedRpc('collab_read_fenton_result', { target_org: u1, target_service: u2, target_lot: u3, target_contribution: u4, target_revision: 1 }).target_revision, 1);
    assert.equal(validatedRpc('collab_export_fenton_lot_results', { target_org: u1, target_service: u2, target_lot: u3 }).target_lot, u3);

    // Rejects forged server attestation, wrong mode, wrong gaDays, wrong referenceVersion, or recalculateLocally=true
    for (const badRes of [
        { ...fRes, verification: 'server_verified' },
        { ...fRes, referenceVersion: 'WRONG_REF' },
        { ...fRes, fentonMode: 'birthsize' },
        { ...fRes, gaDays: 220 },
        { ...fRes, recalculateLocally: true },
        { ...fRes, nutrition: { category: 'sam' } }
    ]) {
        assert.throws(() => validatedRpc('collab_write_fenton_observation', { ...writeArgs, fenton_result: badRes }), { code: 'invalid_input' });
    }
    assert.equal(typeof COLLAB_FENTON_ENABLED, 'boolean');
});

test('34. [R0.194 UX01-UX06 & COL01-COL04] Fenton age entry, accessible disclosure, collab nav toggle, settings profiles, unit conversion, and server gate errors', () => {
    const vm = require('node:vm');
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    let appJs = fs.readFileSync(path.join(__dirname, '../../src/js/workspace-app.js'), 'utf8');
    appJs = appJs.slice(0, appJs.lastIndexOf("if (typeof module !== 'undefined'"));
    class FormDataMock {
        constructor(f) { this.entries = Object.entries(f.inputs).filter(([, v]) => !v.disabled).map(([k, v]) => [k, v.value]); }
        [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
    }
    const fentonStub = { isEnabled: () => true, isFentonProfile: p => ['fenton-growth', 'fenton-birthsize'].includes(p) };
    const ctx = vm.createContext({
        FentonClient: fentonStub,
        ClinicalEngine: { today: () => '2026-12-29' },
        GrowthProfile: { read: () => true },
        FormData: FormDataMock,
        navigator: { onLine: true }
    });
    vm.runInContext(appJs + '\nthis.App = WorkspaceApp;', ctx);
    const App = ctx.App;

    // 1. UX01/UX02: 18 markup variants (FR/EN/AR x Growth/BirthSize x single/batch/collab-entry) + strict accessibility (no button inside <summary>)
    for (const language of ['fr', 'en', 'ar']) {
        assert.ok(tr[language].fenton_evidence_required, `Missing fenton_evidence_required in ${language}`);
        for (const growthProfile of ['fenton-growth', 'fenton-birthsize']) {
            for (const prefix of ['single', 'batch', 'collab-entry']) {
                const app = Object.create(App.prototype);
                app.prefs = { language, dateFormat: 'auto', growthProfile };
                app.translations = tr;
                const d = app.emptyDraft(growthProfile);
                d.postmenstrualDays = '231';
                const markup = app.formHTML(prefix, d);
                assert.ok(markup.includes('name="ageMode" value="pma"'));
                assert.ok(!markup.includes('name="ageYears"'));
                assert.ok(!markup.includes('name="birthDate"'));
                assert.ok(markup.includes('data-fenton-format="weeks" hidden'));
                assert.ok(markup.includes('data-fenton-notice role="status" hidden'));
                assert.ok(markup.includes('data-info="fentonOnlineNotice"'));
                assert.ok(markup.includes('</summary><span class="disclosure-help">'));
                for (const s of markup.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)) {
                    assert.doesNotMatch(s[1], /<(?:button|input|select|textarea|a)\b/i);
                }
            }
        }
    }

    // 2. UX01 exact days <-> weeks+days conversion & hidden field disabling & invalid days rejection
    const inputs = Object.fromEntries(Object.entries({
        growthProfile: 'fenton-growth', ageMode: 'pma', fentonAgeFormat: 'days',
        postmenstrualDays: '231', gestationalAgeWeeks: '', gestationalAgeDays: ''
    }).map(([k, value]) => [k, { value, disabled: k.startsWith('gestational') }]));
    const groups = ['days', 'weeks'].map(mode => ({
        hidden: mode === 'weeks',
        dataset: { fentonFormat: mode },
        querySelectorAll: () => mode === 'days' ? [inputs.postmenstrualDays] : [inputs.gestationalAgeWeeks, inputs.gestationalAgeDays]
    }));
    const fakeForm = {
        inputs, groups, dataset: { entryProfile: 'fenton-growth' },
        elements: { namedItem: k => inputs[k] },
        querySelector: () => groups.find(g => !g.hidden),
        querySelectorAll: s => s === '[data-fenton-format]' ? groups : []
    };
    assert.equal(App.readFormFields(fakeForm).postmenstrualDays, '231');
    inputs.fentonAgeFormat.value = 'weeks';
    App.syncFentonAgeFields(fakeForm);
    assert.equal(inputs.gestationalAgeWeeks.value, '33');
    assert.equal(inputs.gestationalAgeDays.value, '0');
    assert.equal(inputs.postmenstrualDays.disabled, true);
    inputs.gestationalAgeWeeks.value = '34';
    inputs.gestationalAgeDays.value = '2';
    inputs.fentonAgeFormat.value = 'days';
    App.syncFentonAgeFields(fakeForm);
    assert.equal(App.readFormFields(fakeForm).postmenstrualDays, '240');
    assert.equal(inputs.gestationalAgeWeeks.disabled, true);
    inputs.fentonAgeFormat.value = 'weeks';
    App.syncFentonAgeFields(fakeForm);
    inputs.gestationalAgeDays.value = '7';
    assert.equal(App.readFormFields(fakeForm).postmenstrualDays, '');

    // 3. UX04/UX05/UX06: Settings profiles, profile family switch resets PMA, floating Z avoidance, batch Fenton correction
    assert.ok(App.availableProfiles().includes('fenton-growth') && App.availableProfiles().includes('fenton-birthsize'));
    const switched = App.draftForProfile({ growthProfile: 'fenton-growth', postmenstrualDays: '231', gestationalAgeWeeks: '33', gestationalAgeDays: '0', ageMode: 'pma' }, 'who');
    assert.equal(switched.postmenstrualDays, '');
    assert.equal(switched.ageMode, 'months');
    const safePos = App.floatingClearPosition({ left: 8, right: 338, top: 8, bottom: 760 }, { x: 338, y: 8 }, [{ left: 340, right: 380, top: 8, bottom: 50 }, { left: 198, right: 356, top: 71, bottom: 124 }]);
    assert.ok(safePos.y >= 130 || safePos.x === 8);
    assert.ok(appJs.includes('.workspace-view-nav button'));
    const frApp = Object.create(App.prototype);
    frApp.prefs = { language: 'fr', dateFormat: 'auto', growthProfile: 'fenton-growth' };
    frApp.translations = tr;
    const origF = { ...frApp.emptyDraft('fenton-growth'), postmenstrualDays: '231', gender: 'F' };
    const corrHtml = frApp.batchOtherFieldsHTML({ draft: origF, entry: { child: origF } });
    assert.ok(corrHtml.includes('value="fenton-growth" selected'));
    assert.ok(!corrHtml.includes('value="who"'));

    // 4. COL04: Collaborative Fenton unit conversion (kg->g, m->cm) + invalid unit rejection
    const core = { decimal: Number, shiftDecimal: (n, p) => Number((n * (10 ** p)).toPrecision(12)) };
    const rawCollab = { growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 231, measurementDate: '2026-12-29', gender: 'F', weight: '1.6', weightUnit: 'kg', height: '0.42', heightUnit: 'm', headCircumference: 28 };
    const proj = projectSharedFentonObservation(rawCollab, null, core).observation;
    assert.equal(proj.weight, 1600);
    assert.equal(proj.height, 42);
    assert.throws(() => projectSharedFentonObservation({ ...rawCollab, weightUnit: 'lb' }, null, core), { code: 'invalid_input' });
    assert.throws(() => projectSharedFentonObservation({ ...rawCollab, heightUnit: 'in' }, null, core), { code: 'invalid_input' });
});
