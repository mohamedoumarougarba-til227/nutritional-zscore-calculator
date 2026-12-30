'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.crypto ??= require('node:crypto').webcrypto;

const ROOT = path.resolve(__dirname, '../..');
const svc = name => require(path.join(ROOT, 'src/js/services', name + '.js'));
const { ClinicalEngine } = svc('clinical-engine');
const { GrowthProfile } = svc('growth-profile');
const { GrowthEngine } = svc('growth-engine');
const { NutritionAssessment } = svc('nutrition-assessment');
const { SupplementaryGrowth } = svc('supplementary-growth');
const { IntergrowthResult } = svc('intergrowth-result');
const { PDFManager } = svc('pdf-manager');
const { CSVManager } = svc('csv-manager');
const { LotQuality } = svc('lot-quality');
const { ReportingExport } = svc('reporting-export');
const { HistoryManager } = svc('history-manager');
const FentonClient = svc('fenton-client');
const FentonWire = svc('fenton-wire');
const { NoticeQueue } = require(path.join(ROOT, 'src/js/workspace-bootstrap.js'));
const { createFentonGatewayHandler } = require(path.join(ROOT, 'api/fenton-gateway.js'));

const translations = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/interface-translations.json'), 'utf8'));
const who2006 = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/who-official.json'), 'utf8'));
const who2007 = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/who-2007.json'), 'utf8'));
const whoAdditional = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/who-additional.json'), 'utf8'));
const cdcData = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/cdc-growth.json'), 'utf8'));
const engine = new GrowthEngine(who2006, who2007, whoAdditional, cdcData);

function loadWorkspaceApp(notices = [], inlineMap = {}) {
    const src = fs.readFileSync(path.join(ROOT, 'src/js/workspace-app.js'), 'utf8')
        .split("if (typeof module !== 'undefined' && module.exports) module.exports = { WorkspaceApp };")[0];
    const ctx = vm.createContext({
        FentonClient,
        FentonWire,
        ClinicalEngine,
        GrowthProfile,
        GrowthEngine,
        NutritionAssessment,
        SupplementaryGrowth,
        IntergrowthResult,
        CSVManager,
        PDFManager,
        LotQuality,
        HistoryManager,
        document: { getElementById: id => inlineMap[id] || null },
        ZScoreNotices: { push: (msg, opts) => notices.push({ msg, opts }), refresh: () => {} },
        navigator: { onLine: true },
        AbortController,
        setTimeout,
        clearTimeout,
        URL,
    });
    const WorkspaceApp = vm.runInContext(src + '\nWorkspaceApp', ctx);
    return WorkspaceApp;
}

function mockRes() {
    const out = { statusCode: 200, headers: {}, body: '' };
    out.setHeader = (k, v) => { out.headers[k.toLowerCase()] = v; };
    out.status = code => { out.statusCode = code; return out; };
    out.json = obj => { out.body = JSON.stringify(obj); return out; };
    out.end = chunk => { if (chunk) out.body += String(chunk); return out; };
    out.parsed = () => JSON.parse(out.body || '{}');
    return out;
}

test('R0.201 TEST-ZS-013: restore INTERGROWTH visit -> switch to Fenton Growth -> invalid 45d emits localized FR/EN/AR toast, zero confirm/network, keeps IG result; valid 252d succeeds', async () => {
    const notices = [];
    const inlineEl = { hidden: false, textContent: 'stale inline error' };
    const WorkspaceApp = loadWorkspaceApp(notices, { 'single-error': inlineEl });

    // 1. Real INTERGROWTH visit calculated & stored
    const igEntry = engine.calculate({
        growthProfile: 'intergrowth',
        ageMode: 'pma',
        postmenstrualDays: 224,
        measurementDate: '2026-12-20',
        gender: 'F',
        weight: 1650,
        height: 41.5,
        headCircumference: 29.0,
        position: 'L',
        oedema: 'n',
        caseId: 'TEST-ZS-013'
    });
    assert.equal(igEntry.result.referenceFamily, 'INTERGROWTH2015');

    // 2. Switch draft from INTERGROWTH to Fenton Growth with invalid 45 days
    let confirmCalls = 0;
    let fetchCalls = 0;
    const switchedDraft = WorkspaceApp.draftForProfile({ ...igEntry.child, weight: '1350', height: '39', headCircumference: '27' }, 'fenton-growth');
    assert.equal(switchedDraft.growthProfile, 'fenton-growth');
    assert.equal(switchedDraft.careProtocol, '');
    assert.equal(switchedDraft.postmenstrualDays, '');

    const app = Object.assign(Object.create(WorkspaceApp.prototype), {
        translations,
        prefs: { language: 'fr', theme: 'light', dateFormat: 'iso' },
        page: 'single',
        state: { draft: { ...switchedDraft, postmenstrualDays: '45', measurementDate: '2026-12-20' }, single: igEntry, stale: true },
        confirmAction: async () => { confirmCalls++; return true; },
        history: { caseVisits: async () => ({ entries: [] }) },
        saveImmediate: async () => {},
        render: () => {},
        setFentonBusy: () => {},
    });

    for (const lang of ['fr', 'en', 'ar']) {
        app.prefs.language = lang;
        inlineEl.hidden = false;
        inlineEl.textContent = 'old';
        await app.submitFentonSingle();
        assert.equal(confirmCalls, 0, 'Must never prompt confirmation on invalid 45d');
        assert.equal(fetchCalls, 0, 'Must never call remote API on invalid 45d');
        assert.equal(app.state.single, igEntry, 'Previous INTERGROWTH result must stay intact');
        assert.equal(app.state.stale, true);
        assert.equal(inlineEl.hidden, true, 'Old inline red block must remain hidden');
        assert.equal(inlineEl.textContent, '');
        const last = notices.at(-1);
        assert.equal(last.msg, translations[lang].fentonGrowthDomain);
        assert.equal(last.opts.kind, 'error');
        assert.ok(!last.msg.includes('fentonGrowthDomain'), 'Never leak raw code string');
        assert.ok(!last.msg.includes(': 45'), 'Never leak diagnostic detail suffix');
    }

    // 3. Return to valid 252 days (36w+0d) -> confirms and invokes calculation cleanly
    app.prefs.language = 'fr';
    app.state.draft = { ...switchedDraft, postmenstrualDays: '252', measurementDate: '2026-12-20' };
    const origCalcSingle = FentonClient.calculateSingle;
    try {
        FentonClient.calculateSingle = async (child) => {
            fetchCalls++;
            assert.equal(child.postmenstrualDays, 252);
            return {
                referenceFamily: 'FENTON2025',
                referenceVersion: 'Fenton 2025',
                apiVersion: '2.1.3.0',
                fentonMode: 'growth',
                status: 'complete',
                gaDays: 252,
                gaWeeksRaw: '36 0/7',
                observationId: child.observationId,
                indicators: {
                    wfa: { status: 'ok', value: '1350', z: '-3.012', percentile: '0.1', deltaZ: '0.000', marker: null },
                    hcfa: { status: 'ok', value: '27', z: '-4.120', percentile: '0.0', deltaZ: '0.000', marker: null },
                    lhfa: { status: 'ok', value: '39', z: '-3.450', percentile: '0.0', deltaZ: '0.000', marker: null }
                }
            };
        };
        await app.submitFentonSingle();
        assert.equal(confirmCalls, 1);
        assert.equal(fetchCalls, 1);
        assert.equal(app.state.single.result.referenceFamily, 'FENTON2025');
        assert.equal(app.state.single.result.gaDays, 252);
        assert.equal(app.state.stale, false);
    } finally {
        FentonClient.calculateSingle = origCalcSingle;
    }
});

test('R0.201 Fenton mode domains (159/160/295/296/350/351), invalid weeks+days, dates, and gateway 400 before Redis/upstream; legacy 154..350 archive intact', async () => {
    // Client new calculations
    for (const [profile, code, badAges, okAges] of [
        ['fenton-growth', 'fentonGrowthDomain', [45, 154, 159, 351], [160, 228, 252, 350]],
        ['fenton-birthsize', 'fentonBirthDomain', [45, 154, 159, 296, 350, 351], [160, 213, 295]]
    ]) {
        for (const age of badAges) {
            assert.throws(() => FentonClient.normalizeChild({
                growthProfile: profile, gender: 'M', postmenstrualDays: age, weight: 1350, measurementDate: '2026-12-20'
            }), e => e.code === code, `${profile} bad age ${age}`);
        }
        for (const age of okAges) {
            const c = FentonClient.normalizeChild({
                growthProfile: profile, gender: 'M', postmenstrualDays: age, weight: 1350, measurementDate: '2026-12-20'
            });
            assert.equal(c.postmenstrualDays, age);
            assert.equal(c.birthGestationalDaysSource, 'first_measurement_fallback');
        }
    }

    // Weeks+days invalid remainders & exact conversions 228=32+4, 213=30+3
    assert.throws(() => FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 7, weight: 1350, measurementDate: '2026-12-20' }), e => e.code === 'fentonAgeOutOfRange');
    assert.throws(() => FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 22, gestationalAgeDays: 5, weight: 1350, measurementDate: '2026-12-20' }), e => e.code === 'fentonGrowthDomain');
    const c228 = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', gestationalAgeWeeks: 32, gestationalAgeDays: 4, weight: 1350, measurementDate: '2026-12-20' });
    assert.equal(c228.postmenstrualDays, 228);
    const c213 = FentonClient.normalizeChild({ growthProfile: 'fenton-birthsize', gender: 'F', gestationalAgeWeeks: 30, gestationalAgeDays: 3, weight: 1350, measurementDate: '2026-12-20' });
    assert.equal(c213.postmenstrualDays, 213);

    // Explicit invalid/future dates rejected; omitted date keeps default today
    for (const d of ['2026-02-30', '2026-13-01', '2026-00-10', 'not-a-date']) {
        assert.throws(() => FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', postmenstrualDays: 228, weight: 1350, measurementDate: d }), e => e.code === 'dateInvalid');
    }
    assert.throws(() => FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', postmenstrualDays: 228, weight: 1350, measurementDate: '9999-01-01' }), e => e.code === 'dateFuture');
    const omittedDate = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', postmenstrualDays: 228, weight: 1350 });
    assert.match(omittedDate.measurementDate, /^\d{4}-\d{2}-\d{2}$/);

    // Legacy 154..350 stored archive remains valid on checkChild/checkResult/checkPair/backupValidate/legacyRead
    const legacyChild = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', postmenstrualDays: 155, weight: 550, measurementDate: '2026-12-20' }, { legacyRead: true });
    assert.equal(legacyChild.postmenstrualDays, 155);
    assert.equal(FentonClient.checkChild(legacyChild), true);
    const legacyResult = FentonClient.toEntryResult(legacyChild, {
        fentonMode: 'growth', status: 'out_of_range', gaDays: 155, gaWeeksRaw: '22 1/7 ?', gaOutOfRange: true,
        referenceVersion: 'Fenton 2025', apiVersion: '2.1.3.0',
        indicators: {
            wfa: { status: 'unavailable', value: '550', z: null, percentile: null, deltaZ: null, marker: '~' },
            hcfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null },
            lhfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null }
        }
    });
    assert.equal(FentonClient.checkPair(legacyChild, legacyResult), true);
    assert.equal(FentonClient.backupValidate(FentonClient.backupSerialize(legacyResult)), true);

    // Gateway rejects mode-specific out-of-domain NEW requests with HTTP 400 BEFORE touching Redis or upstream
    let upstreamTouched = 0;
    const gw = createFentonGatewayHandler({
        env: { FENTON_PUBLIC_ENABLED: 'true', FENTON_API_KEY: 'SYNTH_R0201_KEY' },
        fetchImpl: async () => { upstreamTouched++; throw new Error('must not touch upstream/redis'); }
    });
    for (const [mode, ageDays, expectedErr] of [
        ['growth', 45, 'fentonGrowthDomain'],
        ['growth', 159, 'fentonGrowthDomain'],
        ['growth', 351, 'fentonGrowthDomain'],
        ['birthsize', 159, 'fentonBirthDomain'],
        ['birthsize', 296, 'fentonBirthDomain'],
        ['birthsize', 350, 'fentonBirthDomain']
    ]) {
        const resSingle = mockRes();
        await gw({ method: 'POST', headers: {}, body: { action: 'calculate', kind: 'single', mode, language: 'fr', sex: 'F', observations: [{ ageDays, weightG: '1350' }] } }, resSingle);
        assert.equal(resSingle.statusCode, 400);
        assert.equal(resSingle.parsed().error, expectedErr);

        const resBulk = mockRes();
        await gw({ method: 'POST', headers: {}, body: { action: 'calculate', kind: 'bulk', mode, language: 'fr', infants: [{ infantId: 'I1', sex: 'F', observations: [{ observationId: 'O1', ageDays, weightG: '1350' }] }] } }, resBulk);
        assert.equal(resBulk.statusCode, 400);
        assert.equal(resBulk.parsed().error, expectedErr);
    }
    assert.equal(upstreamTouched, 0);
});

test('R0.201 Reserve E: Fenton ΔZ baseline note surfaced when birth GA unknown (manual p.5) across summary, charts, details, and PDF; omitted when explicit or BirthSize', () => {
    const WorkspaceApp = loadWorkspaceApp();
    const childFallback = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'M', postmenstrualDays: 228, weight: 1350, height: 39, headCircumference: 27, measurementDate: '2026-12-20' });
    const resFallback = FentonClient.toEntryResult(childFallback, {
        fentonMode: 'growth', status: 'complete', gaDays: 228, gaWeeksRaw: '32 4/7', referenceVersion: 'Fenton 2025', apiVersion: '2.1.3.0',
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-2.457', percentile: '1', deltaZ: '0.000', marker: null },
            hcfa: { status: 'ok', value: '27', z: '-2.095', percentile: '2', deltaZ: '0.000', marker: null },
            lhfa: { status: 'ok', value: '39', z: '-1.630', percentile: '5', deltaZ: '0.000', marker: null }
        }
    });
    const childExplicit = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'M', birthGestationalDays: 213, postmenstrualDays: 228, weight: 1350, measurementDate: '2026-12-20' });
    assert.equal(childExplicit.birthGestationalDaysSource, 'explicit');
    const resExplicit = FentonClient.toEntryResult(childExplicit, {
        fentonMode: 'growth', status: 'complete', gaDays: 228, gaWeeksRaw: '32 4/7', referenceVersion: 'Fenton 2025', apiVersion: '2.1.3.0',
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-2.457', percentile: '1', deltaZ: '-0.120', marker: null },
            hcfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null },
            lhfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null }
        }
    });

    for (const lang of ['fr', 'en', 'ar']) {
        const t = k => translations[lang][k] || k;
        const note = translations[lang].fentonDeltaZBaselineNote;
        assert.ok(note && note.length > 20);
        assert.ok(FentonClient.renderSummaryHTML({ ...resFallback, language: lang }, t).includes(note));
        assert.ok(FentonClient.renderChartSectionHTML({ ...resFallback, language: lang }, t).includes(note));
        assert.ok(!FentonClient.renderSummaryHTML({ ...resExplicit, language: lang }, t).includes(note));
        const app = Object.assign(Object.create(WorkspaceApp.prototype), { translations, prefs: { language: lang, theme: 'light', dateFormat: 'iso' } });
        assert.ok(app.profileDetailsHTML(childFallback, resFallback).includes(note));
        assert.ok(!app.profileDetailsHTML(childExplicit, resExplicit).includes(note));
        const pdfModel = PDFManager.model([{ child: childFallback, result: resFallback }], { language: lang, translations });
        assert.ok(pdfModel.rows[0].notes.includes(note));
        const compactFenton = PDFManager.compact(pdfModel, [{ child: childFallback, result: resFallback }]);
        assert.ok(compactFenton.body[0][2].includes('1') && compactFenton.body[0][2].includes('39'), 'Compact PDF must show Fenton weight & length');
        assert.ok(!compactFenton.body[0][2].includes(translations[lang].pdfMuacShort + ':'), 'Compact PDF must omit MUAC on Fenton row');
        const pdfExplicit = PDFManager.model([{ child: childExplicit, result: resExplicit }], { language: lang, translations });
        assert.ok(!pdfExplicit.rows[0].notes.includes(note));
    }
});

test('R0.201 Clinical & anthropometric exact boundaries (41/42d, 90/91d, 6m/3000g, 23/24m US, 59/60m, 120/121m, 228/229m, 239/240m) and danger signs never hidden', () => {
    const base = { ageMode: 'days', measurementDate: '2026-12-20', gender: 'M', position: 'L', oedema: 'n', weight: 4500, height: 55, muac: 108 };

    // PCIMA 2025 infant PB < 110 mm: 41d unsupported vs 42d exact active vs estimated months suspended
    const d41 = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageDays: 41 });
    assert.equal(d41.result.nutrition.muac, 'muacAgeUnsupported');
    const d42 = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageDays: 42 });
    assert.equal(d42.result.nutrition.muac, 'pcimaInfantMuacLow');
    assert.ok(d42.result.nutrition.criteria.includes('pcimaInfantMuacCriterion'));
    const est3m = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageMode: 'months', ageDays: '', ageYears: 0, ageMonths: 3 });
    assert.equal(est3m.result.nutrition.muac, 'muacAgeUnsupported');
    assert.ok(est3m.result.nutrition.reasons.includes('pcimaInfantMuacAgeUncertain'));

    // Skinfolds domain 90d vs 91d
    const sf90 = engine.calculate({ ...base, growthProfile: 'who', ageDays: 90, tricepsSkinfold: 7.5 });
    assert.equal(sf90.result.additionalGrowth.indicators.tricepsForAge.error, 'additionalAgeDomain');
    const sf91 = engine.calculate({ ...base, growthProfile: 'who', ageDays: 91, tricepsSkinfold: 7.5 });
    assert.ok(Number.isFinite(sf91.result.additionalGrowth.indicators.tricepsForAge.zscore));

    // Weight < 3000g circuit switch at >= 6 months (2999g infant vs 3000g child)
    const w2999 = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageDays: 200, weight: 2999, height: 62, muac: 120 });
    assert.ok(w2999.result.nutrition.reasons.includes('pcima2025WeightBelow3kg'));
    const w3000 = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageDays: 200, weight: 3000, height: 62, muac: 120 });
    assert.ok(!w3000.result.nutrition.reasons.includes('pcima2025WeightBelow3kg'));

    // US switch 23m WHO -> 24m CDC (no WHZ CDC; never nutritionNoCriteria without WHZ)
    const us23 = engine.calculate({ ...base, growthProfile: 'us', ageMode: 'months', ageDays: '', ageYears: 1, ageMonths: 11, weight: 11500, height: 85, muac: 145 });
    assert.equal(us23.result.referenceFamily, 'WHO2006');
    const us24 = engine.calculate({ ...base, growthProfile: 'us', ageMode: 'months', ageDays: '', ageYears: 2, ageMonths: 0, position: 'H', weight: 12500, height: 88, muac: 145 });
    assert.equal(us24.result.referenceFamily, 'CDC2000');
    assert.equal(us24.result.weightForHeight.zscore, null);
    assert.equal(us24.result.nutrition.category, 'nutritionIncomplete');

    // WHO 59m -> 60m switch & PCIMA outside scope + danger sign preserved urgent
    const who60Danger = engine.calculate({ ...base, growthProfile: 'who', careProtocol: 'niger2025', ageMode: 'months', ageDays: '', ageYears: 5, ageMonths: 0, position: 'H', weight: 18000, height: 110, muac: 155, convulsions: 'y' });
    assert.equal(who60Danger.result.referenceFamily, 'WHO2007');
    assert.equal(who60Danger.result.nutrition.category, 'pcimaOutsideScope');
    assert.equal(who60Danger.result.nutrition.orientation, 'orientationUrgent');

    // WHO 2007 WFA 120m present vs 121m notApplicable; upper limit 228m ok vs 229m rejected; CDC 239m ok vs 240m rejected
    const who120 = engine.calculate({ ...base, growthProfile: 'who', ageMode: 'months', ageDays: '', ageYears: 10, ageMonths: 0, position: 'H', weight: 31000, height: 138, muac: '' });
    assert.ok(Number.isFinite(who120.result.weightForAge.zscore));
    const who121 = engine.calculate({ ...base, growthProfile: 'who', ageMode: 'totalMonths', ageDays: '', ageTotalMonths: '121', position: 'H', weight: 32000, height: 139, muac: '' });
    assert.equal(who121.result.weightForAge.notApplicable, true);
    const who228 = engine.calculate({ ...base, growthProfile: 'who', ageMode: 'totalMonths', ageDays: '', ageTotalMonths: '228', position: 'H', weight: 62000, height: 174, muac: '' });
    assert.equal(who228.result.referenceFamily, 'WHO2007');
    assert.throws(() => engine.calculate({ ...base, growthProfile: 'who', ageMode: 'totalMonths', ageDays: '', ageTotalMonths: '229', position: 'H', weight: 62000, height: 174, muac: '' }), /ageInvalid/);
    const cdc239 = engine.calculate({ ...base, growthProfile: 'us', ageMode: 'totalMonths', ageDays: '', ageTotalMonths: '239', position: 'H', weight: 65000, height: 175, muac: '' });
    assert.equal(cdc239.result.referenceFamily, 'CDC2000');
    assert.throws(() => engine.calculate({ ...base, growthProfile: 'us', ageMode: 'totalMonths', ageDays: '', ageTotalMonths: '240', position: 'H', weight: 65000, height: 175, muac: '' }), /ageInvalid/);
});

test('R0.201 Dynamic scoping propagated to correction-form and collab-entry-form; LotQuality, ReportingExport & CSV handle Fenton cleanly', () => {
    const WorkspaceApp = loadWorkspaceApp();
    const app = Object.assign(Object.create(WorkspaceApp.prototype), { translations, prefs: { language: 'fr', theme: 'light', dateFormat: 'iso' } });

    // Collab-entry hides empty ineligible fields (e.g. tricepsSkinfold at 70d, highRiskContext for infant) but preserves entered value
    const infantDraft = { growthProfile: 'who', careProtocol: 'niger2025', ageMode: 'days', ageDays: 70, weight: 4500, measurementDate: '2026-12-20', gender: 'F' };
    const collabHtml = app.formHTML('collab-entry', { ...infantDraft, highRiskContext: 'y' });
    assert.ok(collabHtml.includes('data-field="tricepsSkinfold" hidden'));
    assert.ok(collabHtml.includes('data-field="highRiskContext">') && !collabHtml.includes('data-field="highRiskContext" hidden'));

    // Batch correction dialog hides empty ineligible fields while retaining entered values
    const entry70 = engine.calculate({ ...infantDraft, height: 55, position: 'L', oedema: 'n', highRiskContext: 'y' });
    const corrHtml = app.batchOtherFieldsHTML({ entry: entry70, draft: { ...entry70.child }, units: { weight: 'g', height: 'cm' } });
    assert.ok(corrHtml.includes('data-field="tricepsSkinfold" hidden'));
    assert.ok(corrHtml.includes('data-field="highRiskContext">') && !corrHtml.includes('data-field="highRiskContext" hidden'));

    // LotQuality: no false qualityUnknownOedema or optional-measure qualityUnavailableScore on Fenton
    const fChild = FentonClient.normalizeChild({ growthProfile: 'fenton-growth', gender: 'F', postmenstrualDays: 228, weight: 1350, caseId: 'F-01', measurementDate: '2026-12-20' });
    const fRes = FentonClient.toEntryResult(fChild, {
        fentonMode: 'growth', status: 'complete', gaDays: 228, gaWeeksRaw: '32 4/7', referenceVersion: 'Fenton 2025', apiVersion: '2.1.3.0',
        indicators: {
            wfa: { status: 'ok', value: '1350', z: '-2.100', percentile: '2', deltaZ: '0.000', marker: null },
            hcfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null },
            lhfa: { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null }
        }
    });
    const q = LotQuality.build([{ child: fChild, result: fRes }]);
    assert.equal(q.counts.qualityUnknownOedema, 0);
    assert.equal(q.counts.qualityUnavailableScore, 0);
    assert.equal(q.counts.qualityAgeUnusable, 0);
    const analysis = LotQuality.analysisRows([{ child: fChild, result: fRes }]);
    const posIdx = analysis[0].indexOf('position'), oedIdx = analysis[0].indexOf('oedema');
    assert.equal(analysis[1][posIdx], '');
    assert.equal(analysis[1][oedIdx], '');

    // ReportingExport: Fenton never enters eligible6to59
    const agg = ReportingExport.aggregate([{ child: { ...fChild, totalAgeMonths: 12 }, result: fRes }], '202612');
    assert.equal(agg.counts.rows, 1);
    assert.equal(agg.counts.eligible6to59, 0);
    assert.equal(agg.unassessed, 1);

    // CSV error code resolution & NoticeQueue cap/dedup
    assert.equal(WorkspaceApp.errorKey(Object.assign(new Error('fentonBirthDomain: 300'), { code: 'fentonBirthDomain' })), 'fentonBirthDomain');
    assert.equal(WorkspaceApp.errorKey('fentonGrowthDomain: 45'), 'fentonGrowthDomain');
    let now = 1000;
    const nq = new NoticeQueue(() => now);
    nq.push('A', { kind: 'error', scope: 'app' });
    nq.push('A', { kind: 'error', scope: 'app' });
    assert.equal(nq.live().length, 1, 'Duplicate toast must deduplicate');
    nq.push('B', { kind: 'info', scope: 'app' });
    nq.push('C', { kind: 'warning', scope: 'app' });
    nq.push('D', { kind: 'success', scope: 'app' });
    assert.equal(nq.live().length, 3, 'Toast queue capped at 3');
});
