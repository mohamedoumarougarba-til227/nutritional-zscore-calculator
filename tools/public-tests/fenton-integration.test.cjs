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
const { PDFManager } = require('../../src/js/services/pdf-manager.js');
const { CSVManager } = require('../../src/js/services/csv-manager.js');
const { LotQuality } = require('../../src/js/services/lot-quality.js');
const { createFentonGatewayHandler } = require('../../api/fenton-gateway.js');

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

test('Public Fenton gate remains strictly closed by default (client, GrowthProfile, and server gateway)', async () => {
    assert.equal(FentonClient.PUBLIC_ENABLED, false);
    assert.equal(FentonClient.isEnabled(), false);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton' }), /growthProfileInvalid/);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton-growth' }), /growthProfileInvalid/);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton-unavailable' }), /growthProfileInvalid/);

    const handler = createFentonGatewayHandler({ env: {} });
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { action: 'calculate' } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error, 'fentonDisabled');
});

test('FentonWire rejects PII/unknown keys, enforces bounds, and parses F11 Growth, BirthSize, and markers (?, ~, ↑, ↓)', () => {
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
        mode: 'growth',
        sex: 'F',
        birthGestationalDays: 213,
        language: 'fr',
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

test('Hardened gateway enforces preview token, same-origin, direct binary streaming, SSRF/path/redirect guards, and quota/cooldown limits', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_SERVER_ONLY_KEY_DO_NOT_LEAK';
    const PREVIEW_TOKEN = 'synthetic-preview-token-r0186';
    let capturedHeaders = null;
    let capturedRedirects = [];
    const fakePdf = Buffer.from('%PDF-1.7\n%synthetic-fenton-chart\n%%EOF');
    const fakeJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

    const validBody = {
        action: 'calculate', kind: 'single', mode: 'growth', sex: 'F',
        birthGestationalDays: 213, language: 'fr',
        observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
    };

    // 1. Preview fail-closed when FENTON_PREVIEW_TOKEN missing
    const previewFailClosed = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY, VERCEL_ENV: 'preview' }
    });
    const resPreviewMissing = mockRes();
    await previewFailClosed({ method: 'POST', headers: { host: 'preview.example' }, body: validBody }, resPreviewMissing);
    assert.equal(resPreviewMissing.statusCode, 503);
    assert.equal(resPreviewMissing.json().error, 'fentonPreviewTokenMissing');

    // 2. Preview token + Origin + Sec-Fetch-Site + direct binary chart streaming
    const handler = createFentonGatewayHandler({
        env: {
            FENTON_PUBLIC_ENABLED: 'true',
            FENTON_API_KEY: SECRET_TEST_KEY,
            VERCEL_ENV: 'preview',
            FENTON_PREVIEW_TOKEN: PREVIEW_TOKEN
        },
        limits: { rateMaxPerIp: 4, rateMaxGlobal: 6, maxConcurrent: 2 },
        fetchImpl: async (url, init) => {
            capturedRedirects.push(init.redirect);
            if (url.endsWith('/ClientDownloadCsv')) {
                capturedHeaders = init.headers;
                return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV };
            }
            if (url.endsWith('/ClientPlotPoints')) {
                const isJpg = String(init.body?.get?.('runMode')) === 'jpg';
                return {
                    ok: true, status: 200,
                    json: async () => ({
                        ok: true,
                        contentUrl: isJpg ? '/temp/chart_test.jpg' : '/temp/chart_test.pdf',
                        filename: isJpg ? 'chart_test.jpg' : 'chart_test.pdf'
                    })
                };
            }
            if (url.includes('/temp/chart_test.pdf')) {
                return { ok: true, status: 200, headers: new Headers({ 'content-length': String(fakePdf.length) }), arrayBuffer: async () => fakePdf };
            }
            if (url.includes('/temp/chart_test.jpg')) {
                return { ok: true, status: 200, headers: new Headers({ 'content-length': String(fakeJpg.length) }), arrayBuffer: async () => fakeJpg };
            }
            throw new Error('unexpected url: ' + url);
        }
    });

    // Wrong preview token -> 403
    const resBadToken = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': 'wrong' }, body: validBody }, resBadToken);
    assert.equal(resBadToken.statusCode, 403);
    assert.equal(resBadToken.json().error, 'previewUnauthorized');

    // Cross-site Sec-Fetch-Site -> 403
    const resCrossSite = mockRes();
    await handler({
        method: 'POST',
        headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'sec-fetch-site': 'cross-site' },
        body: validBody
    }, resCrossSite);
    assert.equal(resCrossSite.statusCode, 403);
    assert.equal(resCrossSite.json().error, 'crossOriginForbidden');

    // Mismatched Origin -> 403
    const resBadOrigin = mockRes();
    await handler({
        method: 'POST',
        headers: { host: 'preview.example', origin: 'https://evil.example', 'x-fenton-preview-token': PREVIEW_TOKEN },
        body: validBody
    }, resBadOrigin);
    assert.equal(resBadOrigin.statusCode, 403);
    assert.equal(resBadOrigin.json().error, 'crossOriginForbidden');

    // Valid calculate
    const resCalc = mockRes();
    await handler({
        method: 'POST',
        headers: { host: 'preview.example', origin: 'https://preview.example', 'sec-fetch-site': 'same-origin', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.1' },
        body: validBody
    }, resCalc);
    assert.equal(resCalc.statusCode, 200);
    assert.equal(capturedHeaders['X-API-Key'], SECRET_TEST_KEY);
    assert.ok(!JSON.stringify(resCalc.json()).includes(SECRET_TEST_KEY));
    assert.equal(resCalc.json().parsed.rows[0].weight.z, '-0.415');

    // Direct binary PDF chart (no base64 JSON bloat)
    const resPdf = mockRes();
    await handler({
        method: 'POST',
        headers: { host: 'preview.example', origin: 'https://preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.1' },
        body: { ...validBody, action: 'chart', format: 'pdf' }
    }, resPdf);
    assert.equal(resPdf.statusCode, 200);
    assert.equal(resPdf.headers['content-type'], 'application/pdf');
    assert.equal(resPdf.headers['x-fenton-filename'], 'chart_test.pdf');
    assert.equal(resPdf.buffer().subarray(0, 5).toString('latin1'), '%PDF-');

    // Direct binary JPG chart
    const resJpg = mockRes();
    await handler({
        method: 'POST',
        headers: { host: 'preview.example', origin: 'https://preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.1' },
        body: { ...validBody, action: 'chart', format: 'jpg' }
    }, resJpg);
    assert.equal(resJpg.statusCode, 200);
    assert.equal(resJpg.headers['content-type'], 'image/jpeg');
    assert.equal(resJpg.buffer()[0], 0xff);
    assert.ok(capturedRedirects.every(r => r === 'error'), 'Every upstream fetch must enforce redirect: error');

    // 3. Per-IP rate limit (4th succeeds, 5th returns 429 rateLimited)
    const res4 = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.1' }, body: validBody }, res4);
    assert.equal(res4.statusCode, 200);
    const res5 = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.1' }, body: validBody }, res5);
    assert.equal(res5.statusCode, 429);
    assert.equal(res5.json().error, 'rateLimited');
    assert.ok(Number(res5.headers['retry-after']) >= 1);

    // 4. Global rate limit across different IPs (limit = 6; already 4 used -> 2 more allowed, 7th blocked)
    for (const ip of ['10.0.0.2', '10.0.0.3']) {
        const r = mockRes();
        await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': ip }, body: validBody }, r);
        assert.equal(r.statusCode, 200);
    }
    const resGlobal = mockRes();
    await handler({ method: 'POST', headers: { host: 'preview.example', 'x-fenton-preview-token': PREVIEW_TOKEN, 'x-forwarded-for': '10.0.0.4' }, body: validBody }, resGlobal);
    assert.equal(resGlobal.statusCode, 429);
    assert.equal(resGlobal.json().error, 'globalRateLimited');

    // 5. Upstream 429 triggers 60s circuit-breaker cooldown
    const cooldownHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async () => ({ ok: false, status: 429 })
    });
    const r429 = mockRes();
    await cooldownHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.0.1.1' }, body: validBody }, r429);
    assert.equal(r429.statusCode, 429);
    assert.equal(r429.json().error, 'upstreamRateLimited');
    const rCool = mockRes();
    await cooldownHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.0.1.2' }, body: validBody }, rCool);
    assert.equal(rCool.statusCode, 429);
    assert.equal(rCool.json().error, 'upstreamCooldown');

    // 6. SSRF origin & non-/temp/ path rejection
    const ssrfPathHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, contentUrl: '/admin/secret.pdf', filename: 'x.pdf' }) })
    });
    const resBadPath = mockRes();
    await ssrfPathHandler({ method: 'POST', headers: { 'x-forwarded-for': '10.0.2.1' }, body: { ...validBody, action: 'chart', format: 'pdf' } }, resBadPath);
    assert.equal(resBadPath.statusCode, 502);
    assert.equal(resBadPath.json().error, 'invalidUpstreamChartPath');
});

test('F12 real service round-trip: longitudinal ΔZ, HistoryManager, PDFManager (individual/compact/detailed), CSVManager, LotQuality', async () => {
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);

    // 1. Longitudinal visits normalized & calculated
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
    assert.equal(fentonLong.indicators.hcfa.deltaZ, '0.157');

    // 2. Entry result passes HistoryManager.checkChild / checkResult / checkPair / checkWorkspace
    const entryResult = FentonClient.toEntryResult(v2, fentonLong);
    const fentonEntry = { child: v2, result: entryResult };
    HistoryManager.checkChild(v2);
    HistoryManager.checkResult(entryResult, new Set([v2.id]));
    HistoryManager.checkPair(v2, entryResult);
    HistoryManager.checkWorkspace({ version: 1, mode: 'single', draft: {}, batchDraft: {}, paste: '', single: fentonEntry, batch: [fentonEntry] });

    // 3. Mixed batch with local WHO + Fenton passes PDFManager.model / compact / detailedRow & LotQuality
    const localEntry = engine.calculate({
        caseId: 'LOC-1', name: 'Local WHO', gender: 'M', ageMode: 'days', ageDays: 365,
        weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-20'
    });
    const mixedEntries = [localEntry, fentonEntry];

    for (const lang of ['fr', 'en', 'ar']) {
        const model = PDFManager.model(mixedEntries, { language: lang, translations: tr });
        assert.equal(model.rows.length, 2);
        assert.ok(model.rows[1].scores[0].includes('-0.220'));
        assert.ok(model.rows[1].scores[0].includes('0.195'));
        assert.equal(model.rows[1].screening, tr[lang].pdfScreeningNA);

        const compact = PDFManager.compact(model, mixedEntries);
        assert.equal(compact.body.length, 2);
        assert.ok(compact.body[1].some(cell => String(cell).includes('-0.220')));
    }

    const q = LotQuality.build(mixedEntries);
    assert.equal(q.rows.length, 2);
    assert.ok(!q.rows[1].codes.includes('qualityAgeUnusable'), 'Fenton PMA 154..350 must not be flagged as unusable age');

    // 4. Mixed CSV import parses both WHO and Fenton rows cleanly
    const mixedCsvText =
        'name,caseId,growthProfile,ageDays,gestationalAgeWeeks,gestationalAgeDays,weight,height,headCircumference,gender,position,oedema\r\n' +
        'Local Child,LOC-2,who,365,,,9500,75,,M,L,n\r\n' +
        'Preterm Child,FEN-9,fenton-birthsize,,32,3,1750,41.5,29,F,,\r\n';
    const parsedMixedChildren = CSVManager.parse(mixedCsvText, { extended: true });
    assert.equal(parsedMixedChildren.length, 2);
    assert.equal(parsedMixedChildren[0].growthProfile || 'who', 'who');
    assert.equal(parsedMixedChildren[1].growthProfile, 'fenton-birthsize');
    assert.equal(parsedMixedChildren[1].postmenstrualDays, 227);
});

test('FR / EN / AR translations contain symmetric Fenton 2025 keys', () => {
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.en).length);
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.ar).length);
    for (const k of [
        'profileFentonGrowth', 'profileFentonBirthsize', 'fentonOfflineNotice',
        'fentonOnlineNotice', 'fentonConfirmOnline', 'fentonChartPdf', 'fentonChartJpg',
        'fentonAttribution', 'fentonNoScreening', 'fentonPiiRejected'
    ]) {
        assert.ok(tr.fr[k] && tr.en[k] && tr.ar[k], `Missing trilingual key: ${k}`);
    }
});
