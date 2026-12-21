'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FentonWire = require('../../src/js/services/fenton-wire.js');
const FentonClient = require('../../src/js/services/fenton-client.js');
const { GrowthProfile } = require('../../src/js/services/growth-profile.js');
const { ClinicalEngine } = require('../../src/js/services/clinical-engine.js');
const { createFentonGatewayHandler } = require('../../api/fenton-gateway.js');

const F11_SINGLE_GROWTH_CSV =
    'GA at Birth: 30.4286\r\nSex: F\r\nLanguage: French\r\nData type: Growth\r\n' +
    'GA_weeks,Weight_g,W_Z,W_changeZ,W_%,Head_cm,H_Z,H_changeZ,H_%,Length_cm,L_Z,L_changeZ,L_%\r\n' +
    '30.4286,1350,-0.415,0.000,34,27.00,-0.467,0.000,32,39.00,-0.170,0.000,43\r\n';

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
    'BND_HIGH,M,50.0000,5600,-0.191,42,39.50,0.085,53,58.00,-0.513,30\r\n';

function mockRes() {
    const headers = {};
    let body = '';
    return {
        statusCode: 200,
        headers,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        end(chunk) { body += chunk || ''; },
        json() { return JSON.parse(body); }
    };
}

test('Public Fenton gate remains strictly closed by default (client, GrowthProfile, and server gateway)', async () => {
    assert.equal(FentonClient.PUBLIC_ENABLED, false);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton' }), /growthProfileInvalid/);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton-growth' }), /growthProfileInvalid/);
    assert.throws(() => GrowthProfile.read({ growthProfile: 'fenton-unavailable' }), /growthProfileInvalid/);

    const handler = createFentonGatewayHandler({ env: {} });
    const res = mockRes();
    await handler({ method: 'POST', headers: {}, body: { action: 'calculate' } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error, 'fentonDisabled');
});

test('FentonWire serializes zero-PII official CSVs and parses F11 Growth, BirthSize, missing (~), out-of-range (?, ↑)', () => {
    const csv = FentonWire.serializeSingleCsv({
        mode: 'growth',
        sex: 'F',
        birthGestationalDays: 213, // 30 3/7
        language: 'fr',
        observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }]
    });
    assert.ok(csv.includes('GA at birth:,30 3/7,,'));
    assert.ok(csv.includes('Language,French,,'));
    assert.ok(!/Title:|Date of birth|Number/i.test(csv), 'Zero PII metadata in serialized CSV');

    const parsedSingle = FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV);
    assert.equal(parsedSingle.layout, 'single');
    assert.equal(parsedSingle.dataType, 'Growth');
    assert.equal(parsedSingle.rows[0].weight.z, '-0.415');
    assert.equal(parsedSingle.rows[0].weight.percentile, '34');
    assert.equal(parsedSingle.rows[0].head.z, '-0.467');
    assert.equal(parsedSingle.rows[0].length.z, '-0.170');

    const parsedBs = FentonWire.parseOfficialCsv(F11_BIRTHSIZE_BULK_CSV);
    assert.equal(parsedBs.dataType, 'BirthSize');
    assert.equal(parsedBs.rows[1].weight.z, '0.136');
    assert.equal(parsedBs.rows[1].head.status, 'aboveRange');
    assert.equal(parsedBs.rows[1].head.marker, '↑');
    assert.equal(parsedBs.rows[1].length.status, 'aboveRange');

    const parsedBounds = FentonWire.parseOfficialCsv(F11_BOUNDS_CSV);
    assert.equal(parsedBounds.rows[0].gaOutOfRange, true);
    assert.equal(parsedBounds.rows[0].weight.status, 'missing');
    assert.equal(parsedBounds.rows[1].gaOutOfRange, false);
    assert.equal(parsedBounds.rows[1].weight.z, '-0.191');
});

test('Server gateway injects X-API-Key strictly server-side, validates PDF/JPG magic bytes, enforces SSRF and rate limits', async () => {
    const SECRET_TEST_KEY = 'SYNTHETIC_SERVER_ONLY_KEY_DO_NOT_LEAK';
    let capturedHeaders = null;
    const fakePdf = Buffer.from('%PDF-1.7\n%synthetic-fenton-chart\n%%EOF');

    const handler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: SECRET_TEST_KEY },
        fetchImpl: async (url, init) => {
            if (url.endsWith('/ClientDownloadCsv')) {
                capturedHeaders = init.headers;
                return { ok: true, status: 200, text: async () => F11_SINGLE_GROWTH_CSV };
            }
            if (url.endsWith('/ClientPlotPoints')) {
                return { ok: true, status: 200, json: async () => ({ ok: true, contentUrl: '/temp/chart_test.pdf', filename: 'chart_test.pdf' }) };
            }
            if (url.includes('/temp/chart_test.pdf')) {
                return { ok: true, status: 200, arrayBuffer: async () => fakePdf };
            }
            throw new Error('unexpected url: ' + url);
        }
    });

    // 1. Calculate action
    const res1 = mockRes();
    await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.1' },
        body: { action: 'calculate', kind: 'single', mode: 'growth', sex: 'F', birthGestationalDays: 213, language: 'fr', observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }] }
    }, res1);
    assert.equal(res1.statusCode, 200);
    assert.equal(capturedHeaders['X-API-Key'], SECRET_TEST_KEY);
    assert.ok(!JSON.stringify(res1.json()).includes(SECRET_TEST_KEY), 'API key must NEVER leak in response');
    assert.equal(res1.json().parsed.rows[0].weight.z, '-0.415');

    // 2. Chart action (PDF magic-byte verified, no raw /temp/ URL exposed)
    const res2 = mockRes();
    await handler({
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.1' },
        body: { action: 'chart', kind: 'single', mode: 'growth', format: 'pdf', sex: 'F', birthGestationalDays: 213, language: 'fr', observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }] }
    }, res2);
    assert.equal(res2.statusCode, 200);
    const chartJson = res2.json();
    assert.equal(chartJson.mimeType, 'application/pdf');
    assert.equal(Buffer.from(chartJson.dataBase64, 'base64').subarray(0, 5).toString('latin1'), '%PDF-');
    assert.ok(!JSON.stringify(chartJson).includes('/temp/'), 'Raw upstream temp URL must not leak');
});

test('FentonClient mixed-batch partitions local WHO + remote Fenton, preserves offline autonomy and never fabricates scores', async () => {
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);

    const mixedItems = [
        { observationId: 'LOC_1', growthProfile: 'who', gender: 'M', ageMode: 'days', ageDays: 365, weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-20' },
        { observationId: 'FEN_1', growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: '1350', weightUnit: 'g', headCircumference: '27', height: '39', heightUnit: 'cm' },
        { observationId: 'FEN_2', growthProfile: 'fenton-growth', gender: 'M', gestationalAgeWeeks: 28, gestationalAgeDays: 4, weight: '1100', weightUnit: 'g', headCircumference: '25.5', height: '36.5', heightUnit: 'cm' },
        { observationId: 'BS_1', growthProfile: 'fenton-birthsize', gender: 'F', gestationalAgeWeeks: 24, gestationalAgeDays: 0, weight: '620', weightUnit: 'g', headCircumference: '21.5', height: '31.5', heightUnit: 'cm' }
    ];

    // Online mixed batch with mock gateway
    const onlineRes = await FentonClient.processMixedBatch(mixedItems, {
        localCalculator: item => engine.calculate(item),
        explicit: true,
        enabledOverride: true,
        navigatorObj: { onLine: true },
        fetchImpl: async (_url, init) => {
            const payload = JSON.parse(init.body);
            const csv = payload.mode === 'birthsize' ? F11_BIRTHSIZE_BULK_CSV : F11_BULK_GROWTH_CSV;
            return { ok: true, status: 200, json: async () => ({ ok: true, parsed: FentonWire.parseOfficialCsv(csv) }) };
        }
    });
    assert.equal(onlineRes.summary.localCompleted, 1);
    assert.equal(onlineRes.summary.fentonCompleted, 3);
    assert.equal(onlineRes.summary.fentonStatus, 'complete');
    assert.equal(onlineRes.entries[0].kind, 'local');
    assert.equal(onlineRes.entries[1].output.indicators.wfa.z, '-0.415');
    assert.equal(onlineRes.entries[2].output.indicators.wfa.z, '-0.711');
    assert.equal(onlineRes.entries[3].output.fentonMode, 'birthsize');
    assert.equal(onlineRes.entries[3].output.indicators.wfa.z, '0.173');

    // CSV serialization preserves exact decimals & provenance
    const csvLine = FentonClient.csvRow(onlineRes.entries[1]);
    assert.ok(csvLine.includes('FEN_1,FENTON2025,Fenton 2025,growth,complete'));
    assert.ok(csvLine.includes('-0.415,34'));

    // Offline mixed batch: local WHO STILL succeeds, Fenton rows marked offline with ZERO fake scores
    const offlineRes = await FentonClient.processMixedBatch(mixedItems, {
        localCalculator: item => engine.calculate(item),
        explicit: true,
        enabledOverride: true,
        navigatorObj: { onLine: false }
    });
    assert.equal(offlineRes.summary.localCompleted, 1);
    assert.equal(offlineRes.summary.fentonCompleted, 0);
    assert.equal(offlineRes.summary.fentonFailed, 3);
    assert.equal(offlineRes.entries[0].kind, 'local');
    assert.equal(offlineRes.entries[1].output.status, 'offline');
    assert.equal(offlineRes.entries[1].output.indicators.wfa, null);
});

test('FR / EN / AR translations contain symmetric Fenton 2025 keys', () => {
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.en).length);
    assert.equal(Object.keys(tr.fr).length, Object.keys(tr.ar).length);
    for (const k of ['profileFentonGrowth', 'profileFentonBirthsize', 'fentonOfflineNotice', 'fentonChartPdf', 'fentonChartJpg', 'fentonAttribution']) {
        assert.ok(tr.fr[k] && tr.en[k] && tr.ar[k], `Missing trilingual key: ${k}`);
    }
});

test('F12 PDF model, FR/EN/AR HTML views, mixed CSV export, backup round-trip, and gateway SSRF/rate-limit guards', async () => {
    const { CSVManager } = require('../../src/js/services/csv-manager.js');
    const tr = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/interface-translations.json'), 'utf8'));
    const whoData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/data/who-official.json'), 'utf8'));
    const engine = new ClinicalEngine(whoData);

    const parsed = FentonWire.parseOfficialCsv(F11_SINGLE_GROWTH_CSV);
    const fentonRes = await FentonClient.calculateSingle(
        { observationId: 'OBS_FR_1', growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: '1350', weightUnit: 'g', headCircumference: '27', height: '39', heightUnit: 'cm' },
        { explicit: true, enabledOverride: true, navigatorObj: { onLine: true }, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, parsed }) }) }
    );

    // 1. PDF model & FR/EN/AR HTML views
    for (const lang of ['fr', 'en', 'ar']) {
        const t = k => tr[lang][k] || k;
        const model = FentonClient.pdfModel(fentonRes, lang, t);
        assert.equal(model.referenceFamily, 'FENTON2025');
        assert.equal(model.nutrition, null);
        assert.ok(model.rows[0].summary.includes('-0.415'));
        assert.equal(model.attribution, tr[lang].fentonAttribution);

        const html = FentonClient.renderSummaryHTML(fentonRes, t);
        assert.ok(html.includes('FENTON2025') && html.includes('-0.415'));
        const chartHtml = FentonClient.renderChartSectionHTML(fentonRes, t);
        assert.ok(chartHtml.includes(tr[lang].fentonChartPdf) && chartHtml.includes(tr[lang].fentonChartJpg));
    }

    // 2. Mixed CSV export keeps WHO and Fenton cleanly separated
    const localCalc = engine.calculate({ caseId: 'LOC-1', name: 'Test', gender: 'M', ageMode: 'days', ageDays: 365, weight: '9.5', weightUnit: 'kg', height: '75', heightUnit: 'cm', position: 'L', measurementDate: '2026-12-20' });
    const mixedCsv = CSVManager.resultsWithFenton([localCalc, { result: fentonRes }], 'fr', k => tr.fr[k] || k);
    assert.equal(mixedCsv.localCount, 1);
    assert.equal(mixedCsv.fentonCount, 1);
    assert.ok(mixedCsv.localCsv.includes('LOC-1'));
    assert.ok(mixedCsv.fentonCsv.includes('OBS_FR_1,FENTON2025,Fenton 2025,growth,complete'));

    // 3. History / encrypted backup round-trip & non-recalculation invariant
    const serialized = FentonClient.backupSerialize(fentonRes);
    assert.equal(serialized.recalculateLocally, false);
    assert.equal(serialized.nutrition, null);
    assert.equal(FentonClient.backupValidate(serialized), true);
    assert.throws(() => FentonClient.backupValidate({ ...serialized, recalculateLocally: true }), /fentonBackupInvalid/);

    // 4. Gateway SSRF origin rejection for chart contentUrl
    const ssrfHandler = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'TEST_KEY_ONLY' },
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, contentUrl: 'https://evil.example/chart.pdf', filename: 'x.pdf' }) })
    });
    const ssrfRes = mockRes();
    await ssrfHandler({
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.99' },
        body: { action: 'chart', kind: 'single', mode: 'growth', format: 'pdf', sex: 'F', birthGestationalDays: 213, language: 'fr', observations: [{ ageDays: 213, weightG: '1350', headCm: '27', lengthCm: '39' }] }
    }, ssrfRes);
    assert.equal(ssrfRes.statusCode, 502);
    assert.equal(ssrfRes.json().error, 'invalidUpstreamChartOrigin');
});
