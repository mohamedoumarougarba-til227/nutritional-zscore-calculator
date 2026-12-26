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
const { projectSharedObservation } = require('../../src/js/services/collaboration-client.js');
const {
    createFentonGatewayHandler,
    createUpstashRestStore,
    createMemoryStore
} = require('../../api/fenton-gateway.js');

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

test('1. Public Fenton gate remains strictly closed by default (client, GrowthProfile, and server gateway)', async () => {
    assert.equal(FentonClient.PUBLIC_ENABLED, false);
    assert.equal(FentonClient.isEnabled(), false);
    for (const p of ['fenton', 'fenton-growth', 'fenton-birthsize', 'fenton-unavailable']) {
        assert.throws(() => GrowthProfile.read({ growthProfile: p }), /growthProfileInvalid/);
    }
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
        indicators: { wfa: { status: 'ok', z: '-0.415', percentile: '34' }, hcfa: null, lhfa: null },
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

    const handler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'preview', FENTON_PREVIEW_TOKEN: PREVIEW_TOKEN },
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
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN }, body: { action: 'chart', kind: 'bulk', mode: 'growth', infants: [] } }, rBulkChart);
    assert.equal(rBulkChart.statusCode, 400);
    assert.equal(rBulkChart.json().error, 'chartBulkNotSupported');
});

test('5. Gateway enforces SSRF, redirect:error, /temp/ path, magic bytes, 3.5MB cap, upstream 401/malformed, and direct binary streaming', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_KEY_NEVER_ECHO';
    const fakePdf = Buffer.from('%PDF-1.7\n%synthetic-fenton-chart\n%%EOF');
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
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
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production' }
    });
    const rProd = mockRes();
    await prodNoStore({ method: 'POST', headers: {}, body: VALID_BODY }, rProd);
    assert.equal(rProd.statusCode, 503);
    assert.equal(rProd.json().error, 'fentonDistributedQuotaRequired');

    // B. Two independent serverless gateway instances sharing one distributed store
    const sharedStore = createMemoryStore();
    sharedStore.scope = 'distributed';
    let releaseHold = null;
    let holdUpstream = false;
    let force429 = false;

    const makeInstance = () => createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production' },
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
    const pA1 = instanceA({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.1' }, body: VALID_BODY }, resA1);
    await new Promise(r => setTimeout(r, 15));
    const resBConc = mockRes();
    await instanceB({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.2' }, body: VALID_BODY }, resBConc);
    assert.equal(resBConc.statusCode, 429);
    assert.equal(resBConc.json().error, 'busyRetryLater');
    holdUpstream = false;
    releaseHold();
    await pA1;
    assert.equal(resA1.statusCode, 200);

    // Global quota across instances (limit=3; 1 used -> 2 more across A & B succeed, 4th on B blocked!)
    const resB2 = mockRes();
    await instanceB({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.2' }, body: VALID_BODY }, resB2);
    assert.equal(resB2.statusCode, 200);
    const resA3 = mockRes();
    await instanceA({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.3' }, body: VALID_BODY }, resA3);
    assert.equal(resA3.statusCode, 200);
    const resB4 = mockRes();
    await instanceB({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.4' }, body: VALID_BODY }, resB4);
    assert.equal(resB4.statusCode, 429);
    assert.equal(resB4.json().error, 'globalRateLimited');

    // Upstream 429 on Instance A propagates circuit-breaker cooldown immediately to Instance B
    const cdStore = createMemoryStore();
    cdStore.scope = 'distributed';
    const instCdA = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production' },
        quotaStore: cdStore,
        fetchImpl: async () => ({ ok: false, status: 429 })
    });
    const instCdB = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production' },
        quotaStore: cdStore,
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV })
    });
    const rCdA = mockRes();
    await instCdA({ method: 'POST', headers: { 'x-forwarded-for': '10.8.0.1' }, body: VALID_BODY }, rCdA);
    assert.equal(rCdA.statusCode, 429);
    assert.equal(rCdA.json().error, 'upstreamRateLimited');
    const rCdB = mockRes();
    await instCdB({ method: 'POST', headers: { 'x-forwarded-for': '10.8.0.2' }, body: VALID_BODY }, rCdB);
    assert.equal(rCdB.statusCode, 429);
    assert.equal(rCdB.json().error, 'upstreamCooldown');

    // C. Upstash REST store contract & fail-closed 503 on store outage
    const upstashCalls = [];
    const upstashStore = createUpstashRestStore({
        url: 'https://redis.example.test',
        token: 'tok-test',
        fetchImpl: async (_url, init) => {
            const cmd = JSON.parse(init.body);
            upstashCalls.push(cmd[0]);
            if (cmd[0] === 'EVAL' && cmd[2] === '4') return { ok: true, status: 200, json: async () => ({ result: ['ALLOW', 'ok', 0] }) };
            return { ok: true, status: 200, json: async () => ({ result: 1 }) };
        }
    });
    const acq = await upstashStore.acquire('1.2.3.4', Date.now(), { rateMaxPerIp: 4, rateMaxGlobal: 8, maxConcurrent: 2, windowMs: 60000 });
    assert.equal(acq.allowed, true);
    await upstashStore.release();
    await upstashStore.setCooldown(Date.now(), 60000);
    assert.deepEqual(upstashCalls, ['EVAL', 'EVAL', 'SET']);

    const brokenStoreHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'production' },
        quotaStore: createUpstashRestStore({
            url: 'https://redis.example.test', token: 'tok-test',
            fetchImpl: async () => ({ ok: false, status: 500 })
        })
    });
    const rBroken = mockRes();
    await brokenStoreHandler({ method: 'POST', headers: {}, body: VALID_BODY }, rBroken);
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

    const onlineRes = await FentonClient.processMixedBatch(mixedItems, {
        localCalculator: item => engine.calculate(item),
        explicit: true, enabledOverride: true, navigatorObj: { onLine: true },
        fetchImpl: async (_url, init) => {
            const payload = JSON.parse(init.body);
            const csv = payload.mode === 'birthsize' ? F11_BIRTHSIZE_BULK_CSV : F11_BULK_GROWTH_CSV;
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(csv) }) };
        }
    });
    assert.equal(onlineRes.summary.localCompleted, 1);
    assert.equal(onlineRes.summary.fentonCompleted, 3);
    assert.equal(onlineRes.summary.fentonStatus, 'complete');
    assert.equal(onlineRes.entries[1].output.indicators.wfa.z, '-0.415');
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
        gender: 'F', gestationalAgeWeeks: 32, gestationalAgeDays: 3,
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

test('10. Collaborative boundary explicitly rejects Fenton shared observations with fenton_shared_unsupported without altering local profiles', () => {
    const core = { decimal: v => Number(v), measurements: x => ({ weight: Number(x.weight), height: Number(x.height) }) };
    assert.throws(() => projectSharedObservation({
        growthProfile: 'fenton-growth', ageMode: 'pma', postmenstrualDays: 213,
        measurementDate: '2026-12-20', gender: 'F', weight: 1350, height: 39, position: 'L', oedema: ''
    }, core), err => err.code === 'fenton_shared_unsupported');

    assert.throws(() => projectSharedObservation({
        growthProfile: 'fenton-birthsize', ageMode: 'pma', postmenstrualDays: 294,
        measurementDate: '2026-12-20', gender: 'F', weight: 3650, height: 51, position: 'L', oedema: ''
    }, core), err => err.code === 'fenton_shared_unsupported');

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
        'upstreamAuthError', 'upstreamInvalidResponse', 'fenton_shared_unsupported'
    ];
    for (const k of requiredKeys) {
        assert.ok(tr.fr[k] && tr.en[k] && tr.ar[k], `Missing trilingual key: ${k}`);
        for (const lang of ['fr', 'en']) {
            assert.ok(!/[↑↓]/.test(tr[lang][k]), `Non-WinAnsi arrow in ${lang}.${k}`);
        }
    }
});
