'use strict';
/**
 * Z-Score Niger — Fenton 2025 Client Orchestrator (F12 — R0.186).
 *
 * Governance & safety invariants:
 * - PUBLIC_ENABLED = true after R0.193 owner authorization & full qualification (independent client kill-switch;
 *   server gateway /api/fenton-gateway ALSO enforces FENTON_PUBLIC_ENABLED === 'true' + FENTON_CANONICAL_HOSTS).
 * - Zero API key in client code, storage, logs, or URLs. Calls only same-origin /api/fenton-gateway.
 * - Offline / network error NEVER simulates Fenton scores or silently substitutes WHO.
 * - Uncertain outcomes block blind automatic replay.
 * - Mixed batches partition per observation: local engines (WHO/CDC/INTERGROWTH) remain 100% independent.
 * - Chart binaries (PDF/JPG) are consumed directly as raw binary (no base64 bloat, fits Vercel Free 4.5 MB).
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        const wire = require('./fenton-wire.js');
        module.exports = factory(wire);
    } else {
        root.FentonClient = factory(root.FentonWire);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (FentonWire) {
    const PUBLIC_ENABLED = true;
    const GATEWAY_PATH = '/api/fenton-gateway';
    const PROFILES = Object.freeze(['fenton-growth', 'fenton-birthsize']);

    function fail(code, detail) {
        const err = new Error(detail ? `${code}: ${detail}` : code);
        err.code = code;
        throw err;
    }

    function isFentonProfile(profile) {
        return PROFILES.includes(profile);
    }

    function modeFromProfile(profile) {
        if (profile === 'fenton-birthsize') return 'birthsize';
        if (profile === 'fenton-growth') return 'growth';
        fail('fentonProfileInvalid', String(profile));
    }

    function isLoopbackOrNode() {
        if (typeof window === 'undefined') return true;
        const host = window.location?.hostname || '';
        return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
    }

    // Client-side Preview UI presentation check ONLY (NEVER an authorization boundary;
    // server enforces Vercel SSO + VERCEL_ENV === 'preview' + time-limited FENTON_PREVIEW_TOKEN).
    function isAuthorizedPreviewHost() {
        if (typeof window === 'undefined') return false;
        const host = String(window.location?.hostname || '').toLowerCase();
        return /^zscore-niger-[a-z0-9-]+-mohameds-projects-0af41c6a\.vercel\.app$/.test(host);
    }

    function isNonEmptyId(value) {
        return typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
    }

    function isOnline(navigatorObj) {
        const nav = navigatorObj || (typeof navigator !== 'undefined' ? navigator : null);
        return !nav || nav.onLine !== false;
    }

    function measurementNumber(value, error) {
        const Parser=typeof module!=='undefined'&&module.exports?require('./clinical-engine.js').ClinicalEngine:ClinicalEngine;
        try{return Parser.decimal(value,error);}catch(_){fail(error);}
    }

    function toWeightGrams(weight, weightUnit = 'kg') {
        if (weight === undefined || weight === null || weight === '') return '';
        const n = measurementNumber(weight, 'fentonWeightInvalid');
        if (!Number.isFinite(n) || n <= 0) fail('fentonWeightInvalid', String(weight));
        return weightUnit === 'g' ? String(Math.round(n * 100) / 100) : String(Math.round(n * 1000 * 100) / 100);
    }

    function toLengthCm(height, heightUnit = 'cm') {
        if (height === undefined || height === null || height === '') return '';
        const n = measurementNumber(height, 'fentonHeightInvalid');
        if (!Number.isFinite(n) || n <= 0) fail('fentonHeightInvalid', String(height));
        return heightUnit === 'm' ? String(Math.round(n * 100 * 100) / 100) : String(n);
    }

    function toHeadCm(head) {
        if (head === undefined || head === null || head === '') return '';
        const n = measurementNumber(head, 'fentonHeadInvalid');
        if (!Number.isFinite(n) || n <= 0) fail('fentonHeadInvalid', String(head));
        return String(n);
    }

    function defaultWeightUnit(visit) {
        if (visit?.weightUnit) return visit.weightUnit;
        return visit?.ageDomainVersion === 4 ? 'g' : 'kg';
    }

    function computeGaDays(visit) {
        const hasPma = visit?.postmenstrualDays !== undefined && visit?.postmenstrualDays !== null && visit?.postmenstrualDays !== '';
        const hasWeeks = visit?.gestationalAgeWeeks !== undefined && visit?.gestationalAgeWeeks !== null && visit?.gestationalAgeWeeks !== '';
        let pmaDays = null;
        let weeksDays = null;
        if (hasPma) {
            const pma = Number(visit.postmenstrualDays);
            if (!Number.isSafeInteger(pma)) fail('fentonAgeOutOfRange', String(visit.postmenstrualDays));
            pmaDays = pma;
        }
        if (hasWeeks) {
            const w = Number(visit.gestationalAgeWeeks);
            const d = visit?.gestationalAgeDays === '' || visit?.gestationalAgeDays === undefined || visit?.gestationalAgeDays === null ? 0 : Number(visit.gestationalAgeDays);
            if (!Number.isInteger(w) || !Number.isInteger(d) || d < 0 || d > 6) fail('fentonAgeOutOfRange', `${visit.gestationalAgeWeeks} ${visit.gestationalAgeDays}`);
            weeksDays = w * 7 + d;
        }
        if (pmaDays !== null && weeksDays !== null) {
            if (pmaDays !== weeksDays) fail('fentonGaConflict', `${pmaDays} vs ${weeksDays}`);
            return pmaDays;
        }
        if (weeksDays !== null) return weeksDays;
        if (pmaDays !== null) return pmaDays;
        if (Number.isSafeInteger(visit?.fentonGaDays)) return visit.fentonGaDays;
        fail('fentonGaMissing');
    }

    function uuid() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        return 'fen_' + Math.random().toString(36).slice(2, 12) + '_' + Date.now().toString(36);
    }

    function makeOpaqueId(index) {
        return `F${String(index + 1).padStart(4, '0')}`;
    }

    function assertResponseCoherence(args) {
        return FentonWire.assertResponseCoherence(args);
    }

    const AUTHENTIC_REFERENCE_VERSION = 'Fenton 2025';
    const API_VERSION_RE = /^\d{1,3}(?:\.\d{1,4}){1,4}$/;
    const STRICT_DECIMAL_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

    function parseStrictStoredNumber(raw, { min = -Infinity, max = Infinity, requirePositive = false } = {}) {
        let num;
        if (typeof raw === 'number') {
            if (!Number.isFinite(raw)) return null;
            num = raw;
        } else if (typeof raw === 'string') {
            const s = raw.trim();
            if (!s || s.length > 16 || !STRICT_DECIMAL_RE.test(s)) return null;
            num = Number(s);
            if (!Number.isFinite(num)) return null;
        } else {
            return null;
        }
        if (requirePositive && !(num > 0)) return null;
        if (num < min || num > max) return null;
        return num;
    }

    function validateStoredIndicator(metric) {
        if (metric === null || metric === undefined) return true;
        if (typeof metric !== 'object' || Array.isArray(metric)) return false;
        if (!['ok', 'missing', 'aboveRange', 'belowRange', 'unavailable'].includes(metric.status)) return false;
        const zGuard = FentonWire.TECHNICAL_Z_OVERFLOW_GUARD || 500;
        const dzGuard = FentonWire.TECHNICAL_DELTA_Z_OVERFLOW_GUARD || 1000;
        if (metric.status === 'ok') {
            if (parseStrictStoredNumber(metric.value, { requirePositive: true }) === null) return false;
            if (parseStrictStoredNumber(metric.z, { min: -zGuard, max: zGuard }) === null) return false;
            if (metric.percentile !== null && metric.percentile !== undefined) {
                if (parseStrictStoredNumber(metric.percentile, { min: 0, max: 100 }) === null) return false;
            }
            if (metric.deltaZ !== null && metric.deltaZ !== undefined) {
                if (parseStrictStoredNumber(metric.deltaZ, { min: -dzGuard, max: dzGuard }) === null) return false;
            }
            if (metric.marker !== null && metric.marker !== undefined) return false;
            return true;
        }
        if (metric.z !== null && metric.z !== undefined) return false;
        if (metric.percentile !== null && metric.percentile !== undefined) return false;
        if (metric.deltaZ !== null && metric.deltaZ !== undefined) return false;
        if (metric.status === 'missing') {
            if (metric.value !== null && metric.value !== undefined) return false;
            if (metric.marker !== null && metric.marker !== undefined) return false;
            return true;
        }
        if (metric.value !== null && metric.value !== undefined) {
            if (parseStrictStoredNumber(metric.value, { requirePositive: true }) === null) return false;
        }
        if (metric.marker !== null && metric.marker !== undefined) {
            if (!['~', '↑', '↓'].includes(metric.marker)) return false;
            if (metric.status === 'aboveRange' && metric.marker !== '↑') return false;
            if (metric.status === 'belowRange' && metric.marker !== '↓') return false;
        }
        return true;
    }

    function sameStoredIndicator(a, b) {
        const norm = (m) => {
            if (!m) return { status: 'missing', value: null, z: null, percentile: null, deltaZ: null, marker: null };
            return {
                status: m.status || 'missing',
                value: m.value === undefined || m.value === '' ? null : String(m.value),
                z: m.z === undefined || m.z === '' ? null : String(m.z),
                percentile: m.percentile === undefined || m.percentile === '' ? null : String(m.percentile),
                deltaZ: m.deltaZ === undefined || m.deltaZ === '' ? null : String(m.deltaZ),
                marker: m.marker === undefined || m.marker === '' ? null : String(m.marker)
            };
        };
        const na = norm(a);
        const nb = norm(b);
        return na.status === nb.status
            && na.value === nb.value
            && na.z === nb.z
            && na.percentile === nb.percentile
            && na.deltaZ === nb.deltaZ
            && na.marker === nb.marker;
    }

    function checkLegacyMirrorCoherence(metric, legacy, referenceVersion) {
        if (legacy === undefined || legacy === null) return true;
        if (typeof legacy !== 'object' || Array.isArray(legacy)) return false;
        if (legacy.reference !== undefined && referenceVersion !== undefined && legacy.reference !== referenceVersion) return false;
        if (!metric || metric.status === 'missing') {
            return legacy.status === 'missing' && legacy.zscore === null && legacy.zscoreRaw === null;
        }
        if (metric.status === 'ok') {
            const raw = parseStrictStoredNumber(metric.z);
            if (raw === null) return false;
            const rounded = Math.round(raw * 100) / 100;
            return legacy.status === 'ok'
                && legacy.zText === metric.z
                && typeof legacy.zscoreRaw === 'number' && Math.abs(legacy.zscoreRaw - raw) < 1e-9
                && typeof legacy.zscore === 'number' && Math.abs(legacy.zscore - rounded) < 1e-9;
        }
        return legacy.status === metric.status && legacy.zscore === null && legacy.zscoreRaw === null;
    }

    function visitIdentity(v) {
        return v?.visitId || v?.id || v?.observationId || null;
    }

    function todayIso() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function buildHeaders(previewToken) {
        const headers = { 'Content-Type': 'application/json' };
        const token = typeof previewToken === 'string' && previewToken.trim()
            ? previewToken.trim()
            : (typeof globalThis.__ZSCORE_FENTON_PREVIEW_TOKEN__ === 'string' ? globalThis.__ZSCORE_FENTON_PREVIEW_TOKEN__.trim() : '');
        if (token) headers['X-Fenton-Preview-Token'] = token;
        return headers;
    }

    function bytesToBase64(uint8) {
        if (typeof Buffer !== 'undefined') return Buffer.from(uint8).toString('base64');
        let bin = '';
        for (let i = 0; i < uint8.length; i += 8192) {
            bin += String.fromCharCode(...uint8.subarray(i, i + 8192));
        }
        return btoa(bin);
    }

    function mapIndicatorToLegacy(metric, referenceVersion) {
        if (!metric || metric.status === 'missing') {
            return { zscore: null, zscoreRaw: null, zText: null, percentile: null, percentileText: null, deltaZ: null, status: 'missing', marker: null, classification: null, flagged: false, error: 'measureMissing', reference: referenceVersion };
        }
        if (metric.status === 'ok' && metric.z !== null) {
            const raw = Number(metric.z);
            const rounded = Math.round(raw * 100) / 100;
            const pNum = metric.percentile !== null && metric.percentile !== '' ? Number(metric.percentile) : null;
            return {
                zscore: rounded,
                zscoreRaw: raw,
                zText: metric.z,
                percentile: Number.isFinite(pNum) ? pNum : null,
                percentileText: metric.percentile ?? null,
                percentileStatus: Number.isFinite(pNum) ? 'ok' : 'percentileUnavailable',
                deltaZ: metric.deltaZ ?? null,
                status: 'ok',
                marker: null,
                classification: 'fentonDescriptive',
                flagged: Math.abs(raw) > 5,
                error: null,
                reference: referenceVersion
            };
        }
        return {
            zscore: null,
            zscoreRaw: null,
            zText: null,
            percentile: null,
            percentileText: null,
            percentileStatus: 'percentileUnavailable',
            deltaZ: null,
            status: metric.status || 'unavailable',
            marker: metric.marker || '~',
            classification: null,
            flagged: false,
            error: metric.status === 'aboveRange' ? 'fentonAboveRange' : metric.status === 'belowRange' ? 'fentonBelowRange' : 'fentonUnavailable',
            reference: referenceVersion
        };
    }

    function buildResultRecord(visit, parsedRow, { mode, appVersion = '5.18.2', apiVersion = '2.1.3.0', language = 'fr', series = null }) {
        const status = parsedRow.gaOutOfRange ? 'out_of_range' : 'complete';
        return Object.freeze({
            referenceFamily: 'FENTON2025',
            referenceVersion: 'Fenton 2025',
            fentonMode: mode,
            apiVersion,
            appVersion,
            source: 'fenton-official-api',
            language,
            status,
            gaWeeksRaw: parsedRow.gaWeeksRaw,
            gaDays: parsedRow.gaDays,
            gaOutOfRange: parsedRow.gaOutOfRange,
            observationId: visit.observationId || visit.id || null,
            visitId: visit.visitId || visit.id || null,
            profileContext: {
                version: 1,
                profile: mode === 'birthsize' ? 'fenton-birthsize' : 'fenton-growth',
                gaDays: computeGaDays(visit)
            },
            indicators: {
                wfa: parsedRow.weight,
                hcfa: parsedRow.head,
                lhfa: parsedRow.length
            },
            series: Array.isArray(series) ? series : null,
            nutrition: null, // Fenton never infers MUAC/PCIMA clinical diagnoses
            recalculateLocally: false
        });
    }

    function formatExternalError(err, mode, visit) {
        const code = err?.code || 'fentonUnavailable';
        const status = code === 'fentonOffline' ? 'offline'
            : code === 'fentonUncertain' || code === 'upstreamTimeout' ? 'uncertain'
                : 'failed';
        return Object.freeze({
            referenceFamily: 'FENTON2025',
            referenceVersion: 'Fenton 2025',
            fentonMode: mode,
            source: 'fenton-official-api',
            status,
            errorCode: code,
            observationId: visit?.observationId || visit?.id || null,
            visitId: visit?.visitId || visit?.id || null,
            indicators: { wfa: null, hcfa: null, lhfa: null },
            nutrition: null,
            recalculateLocally: false
        });
    }

    class FentonClient {
        static get PUBLIC_ENABLED() { return PUBLIC_ENABLED; }
        static get PROFILES() { return PROFILES; }
        static get VALIDATION_REVISION() { return 'fenton-validation-r0202-v1'; }
        static isFentonProfile(profile) { return isFentonProfile(profile); }
        static modeFromProfile(profile) { return modeFromProfile(profile); }

        static isEnabled({ enabledOverride } = {}) {
            if (typeof enabledOverride === 'boolean') return enabledOverride;
            if (PUBLIC_ENABLED === true) return true;
            if (globalThis.__ZSCORE_FENTON_TEST_ENABLED__ === true && isLoopbackOrNode()) return true;
            if (globalThis.__ZSCORE_FENTON_PREVIEW_UI_ENABLED__ === true && isAuthorizedPreviewHost()) return true;
            return false;
        }

        /**
         * Normalize a Fenton draft/row into a canonical stored child record compatible with
         * HistoryManager, TransferManager, EncryptedBackup, PDFManager, and CSVManager.
         * Never stores weightUnit/heightUnit (canonical grams & cm).
         */
        static normalizeChild(raw, { legacyRead = false } = {}) {
            if (!raw || typeof raw !== 'object') fail('importInvalid');
            const profile = raw.growthProfile;
            if (!isFentonProfile(profile)) fail('fentonProfileInvalid', String(profile));
            if (!['M', 'F'].includes(raw.gender)) fail('fentonSexInvalid', String(raw.gender));

            if(!legacyRead && raw.gestationalAgeWeeks!==undefined && raw.gestationalAgeWeeks!==null && raw.gestationalAgeWeeks!=='' &&
                (raw.gestationalAgeDays===undefined||raw.gestationalAgeDays===null||raw.gestationalAgeDays===''))fail('fentonDaysRequired');
            const gaDays = computeGaDays(raw);
            // New calculations: use the mode-specific F11-qualified API domain.
            // The wire codec and stored-entry validator retain their wider legacy domain.
            if (!legacyRead && (gaDays < 160 || gaDays > (profile === 'fenton-birthsize' ? 295 : 350))) {
                fail(profile === 'fenton-birthsize' ? 'fentonBirthDomain' : 'fentonGrowthDomain');
            }
            FentonWire.formatGaWeeksDays(gaDays);

            const weightG = raw.weight !== undefined && raw.weight !== null && raw.weight !== ''
                ? Number(toWeightGrams(raw.weight, raw.weightUnit || 'g'))
                : null;
            const lengthCm = raw.height !== undefined && raw.height !== null && raw.height !== ''
                ? Number(toLengthCm(raw.height, raw.heightUnit || 'cm'))
                : null;
            const headCm = raw.headCircumference !== undefined && raw.headCircumference !== null && raw.headCircumference !== ''
                ? Number(toHeadCm(raw.headCircumference))
                : null;

            if (weightG === null && lengthCm === null && headCm === null) {
                fail('fentonMeasuresMissing');
            }
            if (weightG !== null && (weightG < 100 || weightG > 15000)) fail('fentonMeasureOutOfRange', 'weight');
            if (lengthCm !== null && (lengthCm < 15 || lengthCm > 100)) fail('fentonMeasureOutOfRange', 'height');
            if (headCm !== null && (headCm < 10 || headCm > 70)) fail('fentonMeasureOutOfRange', 'headCircumference');

            const birthGaExplicit = Number.isSafeInteger(raw.birthGestationalDays) && raw.birthGestationalDaysSource !== 'first_measurement_fallback';
            const birthGa = Number.isSafeInteger(raw.birthGestationalDays) ? raw.birthGestationalDays : gaDays;
            const birthGaSource = raw.birthGestationalDaysSource === 'explicit' || raw.birthGestationalDaysSource === 'first_measurement_fallback'
                ? raw.birthGestationalDaysSource
                : (birthGaExplicit ? 'explicit' : 'first_measurement_fallback');
            const gaWeeks = Math.floor(gaDays / 7);
            const gaRemDays = gaDays % 7;
            const date = raw.measurementDate == null || raw.measurementDate === '' ? todayIso() : String(raw.measurementDate);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('dateInvalid');
            const timestamp=Date.parse(date+'T00:00:00Z');
            if (!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date) fail('dateInvalid');
            if (!legacyRead && date>todayIso()) fail('dateFuture');
            const id = typeof raw.id === 'string' && raw.id ? raw.id : 'child_' + uuid();
            const visitId = typeof raw.visitId === 'string' && raw.visitId ? raw.visitId : 'visit_' + uuid();

            return {
                id,
                visitId,
                observationId: typeof raw.observationId === 'string' && raw.observationId ? raw.observationId : visitId,
                name: String(raw.name || '').trim().slice(0, 100),
                caseId: String(raw.caseId || '').trim().slice(0, 100),
                measurementDate: date,
                gender: raw.gender,
                growthProfile: profile,
                ageMode: 'pma',
                ageDomainVersion: 4,
                postmenstrualDays: gaDays,
                gestationalAgeWeeks: gaWeeks,
                gestationalAgeDays: gaRemDays,
                birthGestationalDays: birthGa,
                birthGestationalDaysSource: birthGaSource,
                ageDays: gaDays,
                weight: weightG,
                height: lengthCm,
                headCircumference: headCm,
                position: 'L',
                oedema: ''
            };
        }

        /**
         * Convert a Fenton API result record into a full schemaVersion 4 workspace result
         * compatible with HistoryManager, PDFManager, CSVManager, and WorkspaceApp.
         */
        static toEntryResult(child, fentonRec) {
            const refVer = fentonRec.referenceVersion || 'Fenton 2025';
            const apiVer = fentonRec.apiVersion || '2.1.3.0';
            const ind = fentonRec.indicators || {};
            const wfa = mapIndicatorToLegacy(ind.wfa, refVer);
            const lhfa = mapIndicatorToLegacy(ind.lhfa, refVer);
            const hcfa = mapIndicatorToLegacy(ind.hcfa, refVer);
            const warnings = [];
            if (fentonRec.gaOutOfRange) warnings.push('fentonGaOutOfRange');
            if (fentonRec.status === 'offline') warnings.push('fentonOfflineNotice');
            else if (fentonRec.status === 'uncertain') warnings.push('fentonUncertainNotice');
            else if (fentonRec.status === 'failed' && fentonRec.errorCode) warnings.push(fentonRec.errorCode);

            return {
                id: 'result_' + uuid(),
                childId: child.id,
                visitId: child.visitId || child.id,
                observationId: fentonRec.observationId || child.observationId || child.visitId || child.id,
                calculatedAt: new Date().toISOString(),
                schemaVersion: 4,
                percentileVersion: 1,
                referenceFamily: 'FENTON2025',
                referenceVersion: refVer,
                engineVersion: 'Fenton-API-' + apiVer,
                apiVersion: apiVer,
                fentonMode: fentonRec.fentonMode || modeFromProfile(child.growthProfile),
                source: 'fenton-official-api',
                recalculateLocally: false,
                language: fentonRec.language || 'fr',
                status: fentonRec.status || 'complete',
                errorCode: fentonRec.errorCode || null,
                sex: child.gender,
                caseId: typeof child.caseId === 'string' ? child.caseId : '',
                birthGestationalDays: Number.isSafeInteger(child.birthGestationalDays) ? child.birthGestationalDays : computeGaDays(child),
                gaWeeksRaw: fentonRec.gaWeeksRaw || FentonWire.formatGaWeeksDays(computeGaDays(child)),
                gaDays: fentonRec.gaDays ?? computeGaDays(child),
                gaOutOfRange: Boolean(fentonRec.gaOutOfRange),
                applicableIndicators: ['weightForAge', 'heightForAge'],
                weightForAge: wfa,
                heightForAge: lhfa,
                headCircumferenceForAge: hcfa,
                indicators: {
                    wfa: ind.wfa || null,
                    hcfa: ind.hcfa || null,
                    lhfa: ind.lhfa || null
                },
                series: fentonRec.series || null,
                profileContext: fentonRec.profileContext || {
                    version: 1,
                    profile: child.growthProfile,
                    gaDays: computeGaDays(child),
                    sex: child.gender,
                    birthGaSource: child.birthGestationalDaysSource || 'first_measurement_fallback'
                },
                nutrition: null,
                bmi: null,
                warnings
            };
        }

        /**
         * Validate stored Fenton child / result / pair for HistoryManager & EncryptedBackup.
         * Never invents missing identifiers. Explicit legacy R0.186-R0.189 compatibility applies
         * ONLY when optional newly added fields (`result.sex`, `result.caseId`) are `undefined`.
         */
        static checkChild(child) {
            if (!child || typeof child !== 'object') fail('importInvalid');
            if (!isNonEmptyId(child.id)) fail('importInvalid');
            if (!isNonEmptyId(child.visitId)) fail('importInvalid');
            if (child.observationId !== undefined && !isNonEmptyId(child.observationId)) fail('importInvalid');
            if (!isFentonProfile(child.growthProfile)) fail('importInvalid');
            if (!['M', 'F'].includes(child.gender)) fail('importInvalid');
            if (Object.hasOwn(child, 'weightUnit') || Object.hasOwn(child, 'heightUnit')) fail('importInvalid');
            const ga = computeGaDays(child);
            if (!Number.isSafeInteger(ga) || ga < 154 || ga > 350) fail('importInvalid');
            if (child.birthGestationalDays !== undefined && child.birthGestationalDays !== null) {
                if (!Number.isSafeInteger(child.birthGestationalDays) || child.birthGestationalDays < 154 || child.birthGestationalDays > 350) fail('importInvalid');
            }
            const checkBound = (val, min, max) => {
                if (val === null || val === undefined || val === '') return false;
                if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max) fail('importInvalid');
                return true;
            };
            const hasW = checkBound(child.weight, 100, 15000);
            const hasH = checkBound(child.height, 15, 100);
            const hasHc = checkBound(child.headCircumference, 10, 70);
            if (!hasW && !hasH && !hasHc) fail('importInvalid');
            return true;
        }

        static checkResult(result) {
            if (!result || typeof result !== 'object') fail('importInvalid');
            if (result.schemaVersion !== 4) fail('importVersion');
            if (!isNonEmptyId(result.id) || !isNonEmptyId(result.childId) || !isNonEmptyId(result.visitId) || !isNonEmptyId(result.observationId)) {
                fail('importInvalid');
            }
            if (result.referenceFamily !== 'FENTON2025' || result.source !== 'fenton-official-api' || result.recalculateLocally !== false || result.nutrition !== null) {
                fail('importInvalid');
            }
            if (result.referenceVersion !== AUTHENTIC_REFERENCE_VERSION) fail('importInvalid');
            if (typeof result.apiVersion !== 'string' || !API_VERSION_RE.test(result.apiVersion)) fail('importInvalid');
            if (result.engineVersion !== undefined && result.engineVersion !== `Fenton-API-${result.apiVersion}`) fail('importInvalid');
            if (!['growth', 'birthsize'].includes(result.fentonMode)) fail('importInvalid');
            if (!['complete', 'out_of_range', 'offline', 'uncertain', 'failed'].includes(result.status)) fail('importInvalid');
            if (result.sex !== undefined && !['M', 'F'].includes(result.sex)) fail('importInvalid');
            if (result.birthGestationalDays !== undefined && (!Number.isSafeInteger(result.birthGestationalDays) || result.birthGestationalDays < 154 || result.birthGestationalDays > 350)) {
                fail('importInvalid');
            }
            if (!Number.isSafeInteger(result.gaDays) || result.gaDays < 154 || result.gaDays > 350) fail('importInvalid');
            if (!result.indicators || typeof result.indicators !== 'object' || Array.isArray(result.indicators)) fail('importInvalid');
            for (const k of ['wfa', 'hcfa', 'lhfa']) {
                if (!validateStoredIndicator(result.indicators[k])) fail('importInvalid');
            }
            if (result.status === 'complete') {
                if (result.gaOutOfRange === true) fail('importInvalid');
                const anyResolved = ['wfa', 'hcfa', 'lhfa'].some(k => {
                    const m = result.indicators[k];
                    return m && ['ok', 'aboveRange', 'belowRange'].includes(m.status);
                });
                if (!anyResolved) fail('importInvalid');
            } else {
                for (const k of ['wfa', 'hcfa', 'lhfa']) {
                    const m = result.indicators[k];
                    if (m && (m.status === 'ok' || (m.z !== null && m.z !== undefined))) fail('importInvalid');
                }
                if (result.status === 'out_of_range' && result.gaOutOfRange === false) fail('importInvalid');
            }
            if (!checkLegacyMirrorCoherence(result.indicators.wfa, result.weightForAge, result.referenceVersion)) fail('importInvalid');
            if (!checkLegacyMirrorCoherence(result.indicators.hcfa, result.headCircumferenceForAge, result.referenceVersion)) fail('importInvalid');
            if (!checkLegacyMirrorCoherence(result.indicators.lhfa, result.heightForAge, result.referenceVersion)) fail('importInvalid');
            return true;
        }

        static checkPair(child, result) {
            this.checkChild(child);
            if (!result) return true;
            this.checkResult(result);
            if (result.fentonMode !== modeFromProfile(child.growthProfile)) fail('importInvalid');
            if (result.childId !== child.id) fail('importInvalid');
            if (result.visitId !== child.visitId) fail('importInvalid');
            const expectedObsId = child.observationId || child.visitId;
            if (!isNonEmptyId(expectedObsId) || result.observationId !== expectedObsId) fail('importInvalid');
            // Explicit R0.186-R0.189 legacy compatibility ONLY when optional fields are `undefined` (never null/wrong)
            if (result.sex !== undefined && result.sex !== child.gender) fail('importInvalid');
            if (result.caseId !== undefined && result.caseId !== '' && child.caseId && result.caseId !== child.caseId) fail('importInvalid');
            const gaDays = computeGaDays(child);
            if (result.gaDays !== gaDays) fail('importInvalid');
            const expectedBirthGa = Number.isSafeInteger(child.birthGestationalDays) ? child.birthGestationalDays : gaDays;
            if (result.birthGestationalDays !== undefined && result.birthGestationalDays !== expectedBirthGa) fail('importInvalid');
            if (result.profileContext) {
                if (result.profileContext.profile !== child.growthProfile) fail('importInvalid');
                if (result.profileContext.gaDays !== gaDays) fail('importInvalid');
                if (result.profileContext.sex !== undefined && result.profileContext.sex !== child.gender) fail('importInvalid');
            }
            if (result.status === 'complete') {
                const pairs = [
                    [child.weight, result.indicators.wfa, FentonWire.WEIGHT_ECHO_TOLERANCE_G || 0.51],
                    [child.headCircumference, result.indicators.hcfa, FentonWire.LENGTH_HEAD_ECHO_TOLERANCE_CM || 0.051],
                    [child.height, result.indicators.lhfa, FentonWire.LENGTH_HEAD_ECHO_TOLERANCE_CM || 0.051]
                ];
                for (const [val, metric, tol] of pairs) {
                    const hasVal = val !== null && val !== undefined && val !== '';
                    if (hasVal) {
                        if (!metric || metric.status === 'missing') fail('importInvalid');
                        const actual = parseStrictStoredNumber(metric.value, { requirePositive: true });
                        if (actual === null || Math.abs(actual - Number(val)) > tol) fail('importInvalid');
                    } else if (metric && (metric.status !== 'missing' || metric.value !== null || metric.z !== null)) {
                        fail('importInvalid');
                    }
                }
            } else {
                for (const legacy of [result.weightForAge, result.headCircumferenceForAge, result.heightForAge]) {
                    if (legacy && (legacy.status === 'ok' || legacy.zscore !== null)) fail('importInvalid');
                }
            }
            if (result.series !== null && result.series !== undefined) {
                if (!Array.isArray(result.series) || !result.series.length) fail('importInvalid');
                let matchedTarget = false;
                for (const row of result.series) {
                    if (!row || typeof row !== 'object' || Array.isArray(row)) fail('importInvalid');
                    if (row.sex !== null && row.sex !== undefined && row.sex !== child.gender) fail('importInvalid');
                    if (row.gaOutOfRange !== undefined && typeof row.gaOutOfRange !== 'boolean') fail('importInvalid');
                    if (row.gaDays !== null && (!Number.isSafeInteger(row.gaDays) || row.gaDays < 154 || row.gaDays > 350)) fail('importInvalid');
                    if (!validateStoredIndicator(row.weight) || !validateStoredIndicator(row.head) || !validateStoredIndicator(row.length)) fail('importInvalid');
                    if (row.gaDays === gaDays
                        && Boolean(row.gaOutOfRange) === Boolean(result.gaOutOfRange)
                        && sameStoredIndicator(row.weight, result.indicators.wfa)
                        && sameStoredIndicator(row.head, result.indicators.hcfa)
                        && sameStoredIndicator(row.length, result.indicators.lhfa)) {
                        matchedTarget = true;
                    }
                }
                if (result.status === 'complete' && !matchedTarget) fail('importInvalid');
            }
            return true;
        }

        /**
         * Partition a mixed batch into local rows (WHO/CDC/INTERGROWTH) and Fenton rows (Growth / BirthSize).
         * Preserves original index and stable observationId for deterministic reassembly.
         */
        static partitionBatch(items) {
            const local = [];
            const fentonGrowth = [];
            const fentonBirthsize = [];
            items.forEach((item, index) => {
                const profile = item?.growthProfile || item?.child?.growthProfile || 'who';
                const wrapped = { index, item, observationId: item?.observationId || item?.child?.observationId || item?.id || item?.child?.id || `ROW_${index + 1}` };
                if (profile === 'fenton-growth') fentonGrowth.push(wrapped);
                else if (profile === 'fenton-birthsize') fentonBirthsize.push(wrapped);
                else local.push(wrapped);
            });
            return { local, fentonGrowth, fentonBirthsize };
        }

        static async calculateSingle(visit, {
            language = 'fr',
            explicit = false,
            fetchImpl = globalThis.fetch,
            navigatorObj,
            gatewayUrl = GATEWAY_PATH,
            enabledOverride,
            previewToken,
            signal,
            appVersion = '5.18.2'
        } = {}) {
            if (!this.isEnabled({ enabledOverride })) fail('fentonDisabled');
            if (explicit !== true) fail('fentonExplicitConfirmationRequired');
            const mode = modeFromProfile(visit?.growthProfile || 'fenton-growth');
            if (!isOnline(navigatorObj)) fail('fentonOffline');

            const gaDays = computeGaDays(visit);
            const expectedRow = {
                opaqueId: makeOpaqueId(0),
                ageDays: gaDays,
                weightG: toWeightGrams(visit.weight, defaultWeightUnit(visit)),
                headCm: toHeadCm(visit.headCircumference),
                lengthCm: toLengthCm(visit.height, visit.heightUnit || 'cm')
            };
            const birthGa = Number.isSafeInteger(visit.birthGestationalDays) ? visit.birthGestationalDays : gaDays;
            const payload = {
                action: 'calculate',
                kind: 'single',
                mode,
                language,
                sex: visit.gender,
                birthGestationalDays: birthGa,
                observations: [{
                    observationId: expectedRow.opaqueId,
                    ageDays: expectedRow.ageDays,
                    weightG: expectedRow.weightG,
                    headCm: expectedRow.headCm,
                    lengthCm: expectedRow.lengthCm
                }]
            };

            let res;
            try {
                res = await fetchImpl(gatewayUrl, {
                    method: 'POST',
                    headers: buildHeaders(previewToken),
                    body: JSON.stringify(payload),
                    signal
                });
            } catch (err) {
                if (err?.name === 'AbortError') fail('fentonUncertain');
                fail('fentonNetworkError');
            }
            let data;
            try { data = await res.json(); } catch (_) { fail('fentonUncertain'); }
            if (!res.ok || !data?.ok || !Array.isArray(data.parsed?.rows) || !data.parsed.rows.length) {
                fail(data?.error || (res.status === 429 ? 'rateLimited' : 'fentonUpstreamFailed'));
            }
            assertResponseCoherence({
                parsed: data.parsed,
                expectedLayout: 'single',
                expectedMode: mode,
                expectedSex: visit.gender,
                expectedBirthGaDays: birthGa,
                expectedRows: [expectedRow]
            });
            return buildResultRecord(visit, data.parsed.rows[0], { mode, appVersion, language });
        }

        /**
         * Longitudinal calculation for a single infant (2+ visits ordered by GA) so the official
         * Fenton API computes exact W_changeZ, H_changeZ, and L_changeZ.
         * Supports recalculating an older visit via `targetVisitId` (defaults to caller's last visit).
         */
        static async calculateLongitudinal(visits, {
            targetVisitId = null,
            language = 'fr',
            explicit = false,
            fetchImpl = globalThis.fetch,
            navigatorObj,
            gatewayUrl = GATEWAY_PATH,
            enabledOverride,
            previewToken,
            signal,
            appVersion = '5.18.2'
        } = {}) {
            if (!this.isEnabled({ enabledOverride })) fail('fentonDisabled');
            if (explicit !== true) fail('fentonExplicitConfirmationRequired');
            if (!Array.isArray(visits) || !visits.length) fail('fentonObservationsEmpty');
            if (visits.length === 1) {
                return this.calculateSingle(visits[0], { language, explicit, fetchImpl, navigatorObj, gatewayUrl, enabledOverride, previewToken, signal, appVersion });
            }
            if (!isOnline(navigatorObj)) fail('fentonOffline');

            const explicitTarget = targetVisitId !== null && targetVisitId !== undefined && targetVisitId !== '';
            const requestedTarget = explicitTarget ? String(targetVisitId) : visitIdentity(visits[visits.length - 1]);
            const ordered = visits
                .map((visit, origIdx) => ({ visit, origIdx, gaDays: computeGaDays(visit) }))
                .sort((a, b) => a.gaDays - b.gaDays || a.origIdx - b.origIdx);
            const firstVisit = ordered[0].visit;
            const mode = modeFromProfile(firstVisit.growthProfile || 'fenton-growth');
            const sex = firstVisit.gender;
            const caseIds = new Set(ordered.map(item => String(item.visit.caseId || '').trim()).filter(Boolean));
            if (caseIds.size > 1) fail('fentonSeriesMismatch', 'caseId');
            if (caseIds.size === 1 && ordered.some(item => !String(item.visit.caseId || '').trim())) {
                fail('fentonSeriesMismatch', 'caseIdMissing');
            }
            for (const item of ordered) {
                if (item.visit.gender !== sex) fail('fentonSexInvalid', 'longitudinalMismatch');
                if (modeFromProfile(item.visit.growthProfile || 'fenton-growth') !== mode) fail('fentonModeInvalid', 'longitudinalMismatch');
            }
            let targetOrderedIdx = -1;
            if (requestedTarget) {
                const matches = [];
                ordered.forEach((item, idx) => {
                    if (visitIdentity(item.visit) === requestedTarget) matches.push(idx);
                });
                if (explicitTarget) {
                    if (matches.length === 0) fail('fentonTargetVisitNotFound', requestedTarget);
                    if (matches.length > 1) fail('fentonTargetVisitAmbiguous', requestedTarget);
                }
                if (matches.length > 1) fail('fentonTargetVisitAmbiguous', requestedTarget);
                if (matches.length === 1) targetOrderedIdx = matches[0];
            }
            const seenVisitIds = new Set();
            for (const item of ordered) {
                const vid = visitIdentity(item.visit);
                if (vid) {
                    if (seenVisitIds.has(vid)) fail('fentonTargetVisitAmbiguous', vid);
                    seenVisitIds.add(vid);
                }
            }
            if (targetOrderedIdx < 0) targetOrderedIdx = ordered.length - 1;
            const targetVisit = ordered[targetOrderedIdx].visit;
            const birthGa = Number.isSafeInteger(firstVisit.birthGestationalDays)
                ? firstVisit.birthGestationalDays
                : ordered[0].gaDays;

            const expectedRows = ordered.map((item, idx) => ({
                opaqueId: makeOpaqueId(idx),
                ageDays: item.gaDays,
                weightG: toWeightGrams(item.visit.weight, defaultWeightUnit(item.visit)),
                headCm: toHeadCm(item.visit.headCircumference),
                lengthCm: toLengthCm(item.visit.height, item.visit.heightUnit || 'cm')
            }));
            const payload = {
                action: 'calculate',
                kind: 'single',
                mode,
                language,
                sex,
                birthGestationalDays: birthGa,
                observations: expectedRows.map(r => ({
                    observationId: r.opaqueId,
                    ageDays: r.ageDays,
                    weightG: r.weightG,
                    headCm: r.headCm,
                    lengthCm: r.lengthCm
                }))
            };

            let res;
            try {
                res = await fetchImpl(gatewayUrl, {
                    method: 'POST',
                    headers: buildHeaders(previewToken),
                    body: JSON.stringify(payload),
                    signal
                });
            } catch (err) {
                if (err?.name === 'AbortError') fail('fentonUncertain');
                fail('fentonNetworkError');
            }
            let data;
            try { data = await res.json(); } catch (_) { fail('fentonUncertain'); }
            if (!res.ok || !data?.ok || !Array.isArray(data.parsed?.rows) || data.parsed.rows.length !== expectedRows.length) {
                fail(data?.error || (res.status === 429 ? 'rateLimited' : 'fentonUpstreamFailed'));
            }
            assertResponseCoherence({
                parsed: data.parsed,
                expectedLayout: 'single',
                expectedMode: mode,
                expectedSex: sex,
                expectedBirthGaDays: birthGa,
                expectedRows
            });
            const targetRow = data.parsed.rows[targetOrderedIdx];
            return buildResultRecord(targetVisit, targetRow, { mode, appVersion, language, series: data.parsed.rows });
        }

        /**
         * Process a mixed batch:
         * 1. Computes ALL local rows immediately using localCalculator (100% offline-capable).
         * 2. Sends Fenton Growth and Fenton BirthSize packets (<= 950 KB each) to /api/fenton-gateway.
         * 3. Never fabricates Fenton results when offline or on error/rate-limit/uncertainty;
         *    preserves all local results and already-completed Fenton packets.
         */
        static async processMixedBatch(items, {
            localCalculator,
            language = 'fr',
            explicit = false,
            fetchImpl = globalThis.fetch,
            navigatorObj,
            gatewayUrl = GATEWAY_PATH,
            enabledOverride,
            previewToken,
            signal,
            appVersion = '5.18.2'
        } = {}) {
            if (typeof localCalculator !== 'function') fail('localCalculatorRequired');
            const { local, fentonGrowth, fentonBirthsize } = this.partitionBatch(items);
            const merged = new Array(items.length);
            const summary = {
                total: items.length,
                localCompleted: 0,
                fentonRequested: fentonGrowth.length + fentonBirthsize.length,
                fentonCompleted: 0,
                fentonFailed: 0,
                fentonStatus: (fentonGrowth.length + fentonBirthsize.length) ? 'pending' : 'not_applicable'
            };

            // Step 1: Always run local engines independently
            for (const entry of local) {
                merged[entry.index] = {
                    index: entry.index,
                    observationId: entry.observationId,
                    kind: 'local',
                    output: localCalculator(entry.item)
                };
                summary.localCompleted++;
            }

            if (summary.fentonRequested === 0) {
                return { entries: merged, summary };
            }

            const runGroup = async (group, mode) => {
                if (!group.length) return;
                if (!this.isEnabled({ enabledOverride })) {
                    for (const g of group) {
                        merged[g.index] = { index: g.index, observationId: g.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonDisabled' }, mode, g.item) };
                        summary.fentonFailed++;
                    }
                    return;
                }
                if (explicit !== true) {
                    for (const g of group) {
                        merged[g.index] = { index: g.index, observationId: g.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonExplicitConfirmationRequired' }, mode, g.item) };
                        summary.fentonFailed++;
                    }
                    return;
                }
                if (!isOnline(navigatorObj)) {
                    for (const g of group) {
                        merged[g.index] = { index: g.index, observationId: g.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonOffline' }, mode, g.item) };
                        summary.fentonFailed++;
                    }
                    return;
                }

                const byOpaque = new Map();
                const infants = group.map((g, idx) => {
                    const src = g.item?.child || g.item;
                    const opaqueId = makeOpaqueId(idx);
                    const weightG = toWeightGrams(src.weight, src.weightUnit || (g.item?.child || src.ageDomainVersion === 4 ? 'g' : 'kg'));
                    const headCm = toHeadCm(src.headCircumference);
                    const lengthCm = toLengthCm(src.height, src.heightUnit || 'cm');
                    const ageDays = computeGaDays(src);
                    byOpaque.set(opaqueId, { orig: g, opaqueId, sex: src.gender, ageDays, weightG, headCm, lengthCm });
                    return {
                        infantId: opaqueId,
                        sex: src.gender,
                        observations: [{
                            observationId: opaqueId,
                            ageDays,
                            weightG,
                            headCm,
                            lengthCm
                        }]
                    };
                });

                const packets = FentonWire.serializeBulkPackets({ mode, language, infants });

                let abortedOrUncertain = false;
                for (const pkt of packets) {
                    if (abortedOrUncertain || signal?.aborted) {
                        for (const m of pkt.meta) {
                            const entry = byOpaque.get(m.pseudoId);
                            if (entry && !merged[entry.orig.index]) {
                                merged[entry.orig.index] = { index: entry.orig.index, observationId: entry.orig.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonUncertain' }, mode, entry.orig.item) };
                                summary.fentonFailed++;
                            }
                        }
                        continue;
                    }
                    try {
                        const expectedRows = pkt.meta.map(m => byOpaque.get(m.pseudoId));
                        const res = await fetchImpl(gatewayUrl, {
                            method: 'POST',
                            headers: buildHeaders(previewToken),
                            body: JSON.stringify({
                                action: 'calculate',
                                kind: 'bulk',
                                mode,
                                language,
                                infants: expectedRows.map(er => ({
                                    infantId: er.opaqueId,
                                    sex: er.sex,
                                    observations: [{
                                        observationId: er.opaqueId,
                                        ageDays: er.ageDays,
                                        weightG: er.weightG,
                                        headCm: er.headCm,
                                        lengthCm: er.lengthCm
                                    }]
                                }))
                            }),
                            signal
                        });
                        const data = await res.json();
                        if (!res.ok || !data?.ok || !Array.isArray(data.parsed?.rows)) {
                            const code = data?.error || (res.status === 429 ? 'rateLimited' : 'fentonUpstreamFailed');
                            for (const er of expectedRows) {
                                merged[er.orig.index] = { index: er.orig.index, observationId: er.orig.observationId, kind: 'fenton', output: formatExternalError({ code }, mode, er.orig.item) };
                                summary.fentonFailed++;
                            }
                            if (res.status === 429) abortedOrUncertain = true;
                            continue;
                        }
                        let rowById;
                        try {
                            rowById = assertResponseCoherence({
                                parsed: data.parsed,
                                expectedLayout: 'bulk',
                                expectedMode: mode,
                                expectedRows
                            });
                        } catch (coherenceErr) {
                            const code = coherenceErr?.code || 'fentonResponseCoherenceError';
                            for (const er of expectedRows) {
                                merged[er.orig.index] = { index: er.orig.index, observationId: er.orig.observationId, kind: 'fenton', output: formatExternalError({ code }, mode, er.orig.item) };
                                summary.fentonFailed++;
                            }
                            continue;
                        }
                        for (const er of expectedRows) {
                            const row = rowById.get(er.opaqueId);
                            if (row) {
                                const src = er.orig.item?.child || er.orig.item;
                                merged[er.orig.index] = {
                                    index: er.orig.index,
                                    observationId: er.orig.observationId,
                                    kind: 'fenton',
                                    output: buildResultRecord(src, row, { mode, appVersion, language })
                                };
                                summary.fentonCompleted++;
                            } else {
                                merged[er.orig.index] = { index: er.orig.index, observationId: er.orig.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonCorrelationMissing' }, mode, er.orig.item) };
                                summary.fentonFailed++;
                            }
                        }
                    } catch (err) {
                        abortedOrUncertain = true;
                        const code = err?.name === 'AbortError' ? 'fentonUncertain' : 'fentonNetworkError';
                        for (const m of pkt.meta) {
                            const entry = byOpaque.get(m.pseudoId);
                            if (entry && !merged[entry.orig.index]) {
                                merged[entry.orig.index] = { index: entry.orig.index, observationId: entry.orig.observationId, kind: 'fenton', output: formatExternalError({ code }, mode, entry.orig.item) };
                                summary.fentonFailed++;
                            }
                        }
                    }
                }
            };

            await runGroup(fentonGrowth, 'growth');
            await runGroup(fentonBirthsize, 'birthsize');

            summary.fentonStatus = summary.fentonCompleted === summary.fentonRequested
                ? 'complete'
                : summary.fentonCompleted > 0 ? 'partial' : 'failed';

            return { entries: merged, summary };
        }

        /**
         * Fetch official Fenton 2025 PDF or JPG chart via direct binary streaming from /api/fenton-gateway.
         * Supports single or longitudinal observation arrays.
         */
        static async fetchOfficialChart(visitOrVisits, {
            format = 'pdf',
            language = 'fr',
            explicit = false,
            fetchImpl = globalThis.fetch,
            navigatorObj,
            gatewayUrl = GATEWAY_PATH,
            enabledOverride,
            previewToken,
            signal
        } = {}) {
            if (!this.isEnabled({ enabledOverride })) fail('fentonDisabled');
            if (explicit !== true) fail('fentonExplicitConfirmationRequired');
            if (!isOnline(navigatorObj)) fail('fentonOffline');

            const visits = Array.isArray(visitOrVisits) ? visitOrVisits : [visitOrVisits];
            if (!visits.length) fail('fentonObservationsEmpty');
            const ordered = [...visits].sort((a, b) => computeGaDays(a) - computeGaDays(b));
            const first = ordered[0];
            const mode = modeFromProfile(first?.growthProfile || 'fenton-growth');
            const runMode = format === 'jpg' ? 'jpg' : 'pdf';

            let res;
            try {
                res = await fetchImpl(gatewayUrl, {
                    method: 'POST',
                    headers: buildHeaders(previewToken),
                    body: JSON.stringify({
                        action: 'chart',
                        kind: 'single',
                        mode,
                        format: runMode,
                        language,
                        sex: first.gender,
                        birthGestationalDays: Number.isSafeInteger(first.birthGestationalDays) ? first.birthGestationalDays : computeGaDays(first),
                        observations: ordered.map((v, idx) => ({
                            observationId: makeOpaqueId(idx),
                            ageDays: computeGaDays(v),
                            weightG: toWeightGrams(v.weight, defaultWeightUnit(v)),
                            headCm: toHeadCm(v.headCircumference),
                            lengthCm: toLengthCm(v.height, v.heightUnit || 'cm')
                        }))
                    }),
                    signal
                });
            } catch (err) {
                if (err?.name === 'AbortError') fail('fentonUncertain');
                fail('fentonNetworkError');
            }

            const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
            if (!res.ok) {
                let errCode = res.status === 429 ? 'rateLimited' : 'fentonChartFailed';
                if (ct.includes('application/json')) {
                    try { const j = await res.json(); if (j?.error) errCode = j.error; } catch (_) {}
                }
                fail(errCode);
            }

            // Direct binary streaming response (R0.186 Vercel Free Tier optimization)
            if (ct.includes('application/pdf') || ct.includes('image/jpeg')) {
                const buf = await res.arrayBuffer();
                const uint8 = new Uint8Array(buf);
                if (!uint8.length) fail('fentonChartFailed');
                const mimeType = ct.includes('application/pdf') ? 'application/pdf' : 'image/jpeg';
                if (mimeType === 'application/pdf') {
                    const hdr = String.fromCharCode(...uint8.subarray(0, 5));
                    if (hdr !== '%PDF-') fail('fentonChartFormatMismatch');
                } else if (uint8.length < 3 || uint8[0] !== 0xff || uint8[1] !== 0xd8 || uint8[2] !== 0xff) {
                    fail('fentonChartFormatMismatch');
                }
                const filename = res.headers?.get?.('x-fenton-filename') || `fenton-2025-chart.${runMode}`;
                const referenceVersion = res.headers?.get?.('x-fenton-reference') || 'Fenton 2025';
                return {
                    format: runMode,
                    mimeType,
                    filename,
                    bytes: uint8.byteLength,
                    arrayBuffer: buf,
                    blob: typeof Blob !== 'undefined' ? new Blob([uint8], { type: mimeType }) : null,
                    dataBase64: bytesToBase64(uint8),
                    referenceVersion
                };
            }

            // Fallback compatibility if a mock returns JSON
            const data = await res.json();
            if (!data?.ok || !data.dataBase64) {
                fail(data?.error || 'fentonChartFailed');
            }
            return {
                format: data.format || runMode,
                mimeType: data.mimeType || (runMode === 'pdf' ? 'application/pdf' : 'image/jpeg'),
                filename: data.filename || `fenton-2025-chart.${runMode}`,
                bytes: data.bytes,
                dataBase64: data.dataBase64,
                referenceVersion: data.referenceVersion || 'Fenton 2025'
            };
        }

        /**
         * Safe CSV row serializer for Fenton results (exact decimal strings, formula-safe, zero fake clinical cols).
         */
        static csvRow(entry) {
            const safe = v => {
                if (v === null || v === undefined || v === '') return '';
                const s = String(v);
                return /^[=+@\t\r]/.test(s) ? `'${s}` : s;
            };
            const r = entry?.result || entry?.output || entry || {};
            const ind = r.indicators || {};
            return [
                safe(r.observationId || entry?.child?.caseId || entry?.child?.id || ''),
                safe(r.referenceFamily || 'FENTON2025'),
                safe(r.referenceVersion || 'Fenton 2025'),
                safe(r.fentonMode || ''),
                safe(r.status || ''),
                safe(r.gaWeeksRaw || ''),
                safe(ind.wfa?.value), safe(ind.wfa?.z ?? ind.wfa?.marker), safe(ind.wfa?.percentile), safe(ind.wfa?.deltaZ),
                safe(ind.hcfa?.value), safe(ind.hcfa?.z ?? ind.hcfa?.marker), safe(ind.hcfa?.percentile), safe(ind.hcfa?.deltaZ),
                safe(ind.lhfa?.value), safe(ind.lhfa?.z ?? ind.lhfa?.marker), safe(ind.lhfa?.percentile), safe(ind.lhfa?.deltaZ),
                safe(r.apiVersion || ''),
                safe(r.source || 'fenton-official-api')
            ].join(',');
        }

        static get csvHeader() {
            return 'observationId,referenceFamily,referenceVersion,fentonMode,status,gaWeeks,weightG,weightZ,weightPercentile,weightDeltaZ,headCm,headZ,headPercentile,headDeltaZ,lengthCm,lengthZ,lengthPercentile,lengthDeltaZ,apiVersion,source';
        }

        /**
         * Build a non-mutating PDF section model (individual, compact, or batch) for Fenton 2025 results.
         * Preserves exact decimal strings, provenance, attribution, and never infers local clinical diagnoses.
         */
        static pdfModel(entry, lang = 'fr', t = k => k) {
            const r = entry?.result || entry?.output || entry || {};
            const ind = r.indicators || {};
            const fmt = (m) => !m || m.status === 'missing' ? '--' : m.status === 'ok'
                ? `Z ${m.z}${m.percentile ? ` (P ${m.percentile})` : ''}${m.deltaZ ? ` · ΔZ ${m.deltaZ}` : ''}`
                : (m.marker || m.status);
            const deltaZNote = (r.fentonMode || 'growth') === 'growth' && r?.profileContext?.birthGaSource !== 'explicit' && t('fentonDeltaZBaselineNote') !== 'fentonDeltaZBaselineNote'
                ? t('fentonDeltaZBaselineNote')
                : null;
            return Object.freeze({
                referenceFamily: 'FENTON2025',
                referenceVersion: r.referenceVersion || 'Fenton 2025',
                fentonMode: r.fentonMode || 'growth',
                apiVersion: r.apiVersion || '2.1.3.0',
                source: r.source || 'fenton-official-api',
                status: r.status || 'unknown',
                observationId: r.observationId || null,
                gaWeeks: r.gaWeeksRaw || '--',
                birthGaSource: r?.profileContext?.birthGaSource || 'first_measurement_fallback',
                language: lang,
                rows: [
                    { key: 'wfa', labelKey: 'weightForAge', value: ind.wfa?.value ?? '--', summary: fmt(ind.wfa), metric: ind.wfa || null },
                    { key: 'hcfa', labelKey: 'headCircumferenceForAge', value: ind.hcfa?.value ?? '--', summary: fmt(ind.hcfa), metric: ind.hcfa || null },
                    { key: 'lhfa', labelKey: 'heightForAge', value: ind.lhfa?.value ?? '--', summary: fmt(ind.lhfa), metric: ind.lhfa || null }
                ],
                attribution: t('fentonAttribution'),
                deltaZNote,
                offlineNotice: r.status === 'offline' ? t('fentonOfflineNotice') : null,
                nutrition: null
            });
        }

        /**
         * Render accessible FR/EN/AR HTML summary and official chart action controls for Results/Charts tabs.
         */
        static renderSummaryHTML(result, t = k => k, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))) {
            const m = this.pdfModel(result, result?.language || 'fr', t);
            const rowsHtml = m.rows.map(r => `<div class="fenton-metric" data-metric="${esc(r.key)}"><strong>${esc(t(r.labelKey) !== r.labelKey ? t(r.labelKey) : r.key.toUpperCase())}</strong>: <span><bdi dir="ltr">${esc(r.summary)}</bdi></span></div>`).join('');
            return `<section class="fenton-result" data-reference="FENTON2025" data-status="${esc(m.status)}"><p class="fenton-meta">${esc(m.referenceVersion)} · ${esc(m.fentonMode)} · GA ${esc(m.gaWeeks)} · API ${esc(m.apiVersion)}</p>${m.offlineNotice ? `<p class="fenton-offline notice warn">${esc(m.offlineNotice)}</p>` : rowsHtml}${m.deltaZNote ? `<p class="fenton-deltaz-note hint">${esc(m.deltaZNote)}</p>` : ''}<p class="fenton-attribution hint">${esc(m.attribution)}</p></section>`;
        }

        static renderChartSectionHTML(result, t = k => k, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))) {
            const disabled = result?.status !== 'complete' ? ' disabled' : '';
            const mode = result?.fentonMode || 'growth';
            const deltaZNote = mode === 'growth' && result?.profileContext?.birthGaSource !== 'explicit' && t('fentonDeltaZBaselineNote') !== 'fentonDeltaZBaselineNote'
                ? `<p class="fenton-deltaz-note hint">${esc(t('fentonDeltaZBaselineNote'))}</p>`
                : '';
            return `<div class="fenton-charts" data-reference="FENTON2025" data-fenton-mode="${esc(mode)}"><div class="toolbar"><button type="button" class="btn primary" data-action="fenton-chart" data-format="jpg"${disabled}>${esc(t('fentonChartLoad'))}</button></div><div data-fenton-chart-preview class="fenton-chart-preview" aria-live="polite"></div>${deltaZNote}<p class="fenton-attribution hint">${esc(t('fentonAttribution'))}</p></div>`;
        }

        /**
         * Serialize & validate Fenton records for personal history, encrypted backup (.zscore/.zscore.enc),
         * and collaborative transfer without ever triggering local WHO recalculation.
         */
        static backupSerialize(record) {
            if (!record || record.referenceFamily !== 'FENTON2025') fail('fentonBackupInvalid');
            if (!isNonEmptyId(record.observationId) || !isNonEmptyId(record.visitId)) fail('fentonBackupInvalid');
            return JSON.parse(JSON.stringify({
                schema: 'zscore-fenton-record-v1',
                observationId: record.observationId,
                visitId: record.visitId,
                referenceFamily: 'FENTON2025',
                referenceVersion: record.referenceVersion || 'Fenton 2025',
                fentonMode: record.fentonMode,
                apiVersion: record.apiVersion || null,
                appVersion: record.appVersion || null,
                source: 'fenton-official-api',
                status: record.status,
                sex: record.sex || undefined,
                gaWeeksRaw: record.gaWeeksRaw || null,
                gaDays: record.gaDays ?? null,
                indicators: record.indicators,
                nutrition: null,
                recalculateLocally: false
            }));
        }

        static backupValidate(raw) {
            if (!raw || raw.schema !== 'zscore-fenton-record-v1' || raw.referenceFamily !== 'FENTON2025' || raw.source !== 'fenton-official-api' || raw.recalculateLocally !== false || raw.nutrition !== null) {
                fail('fentonBackupInvalid');
            }
            if (!isNonEmptyId(raw.observationId) || !isNonEmptyId(raw.visitId)) fail('fentonBackupInvalid');
            if (raw.referenceVersion !== AUTHENTIC_REFERENCE_VERSION) fail('fentonBackupInvalid');
            if (raw.apiVersion !== null && raw.apiVersion !== undefined && (typeof raw.apiVersion !== 'string' || !API_VERSION_RE.test(raw.apiVersion))) fail('fentonBackupInvalid');
            if (!['growth', 'birthsize'].includes(raw.fentonMode)) fail('fentonBackupInvalid');
            if (!['complete', 'out_of_range', 'offline', 'uncertain', 'failed'].includes(raw.status)) fail('fentonBackupInvalid');
            if (raw.sex !== undefined && !['M', 'F'].includes(raw.sex)) fail('fentonBackupInvalid');
            if (!Number.isSafeInteger(raw.gaDays) || raw.gaDays < 154 || raw.gaDays > 350) fail('fentonBackupInvalid');
            if (!raw.indicators || typeof raw.indicators !== 'object' || Array.isArray(raw.indicators)) fail('fentonBackupInvalid');
            for (const k of ['wfa', 'hcfa', 'lhfa']) {
                if (!validateStoredIndicator(raw.indicators[k])) fail('fentonBackupInvalid');
            }
            if (raw.status === 'complete') {
                const anyResolved = ['wfa', 'hcfa', 'lhfa'].some(k => {
                    const m = raw.indicators[k];
                    return m && ['ok', 'aboveRange', 'belowRange'].includes(m.status);
                });
                if (!anyResolved) fail('fentonBackupInvalid');
            } else {
                for (const k of ['wfa', 'hcfa', 'lhfa']) {
                    const m = raw.indicators[k];
                    if (m && (m.status === 'ok' || (m.z !== null && m.z !== undefined))) fail('fentonBackupInvalid');
                }
            }
            return true;
        }
        static assertResponseCoherence(args) { return assertResponseCoherence(args); }
        static makeOpaqueId(index) { return makeOpaqueId(index); }
        static isAuthorizedPreviewHost() { return isAuthorizedPreviewHost(); }
    }

    return FentonClient;
});
