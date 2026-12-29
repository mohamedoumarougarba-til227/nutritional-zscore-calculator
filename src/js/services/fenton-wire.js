'use strict';
/**
 * Official Fenton 2025 API wire codec (qualified F11 on https://FentonGrowth.ca).
 * Pure UMD/CJS module: zero network calls, zero secrets, zero patient identifiers.
 *
 * Qualified F11 official domain notes (R0.185 + R0.186):
 * - Growth GA: valid from 22 6/7 (160d) through 50 0/7 (350d); Length curve starts >23 0/7 (returns ↓ below).
 * - BirthSize GA: valid from 22 6/7 (160d) through 42 1/7 (295d) for Weight; Head/Length return ↑ at >=41 6/7.
 * - Out-of-range GA returns `GA_weeks` suffixed with `?` and `~` for all indicators.
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.FentonWire = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const MAX_PACKAGE_BYTES = 1048576; // Confirmed by Dr. Tanis Fenton (7 Dec 2026): 1 MByte package cap
    const SAFE_PACKET_BYTES = 950000;  // Headroom for multipart framing
    const MAX_SINGLE_OBSERVATIONS = 200;
    const MAX_BULK_INFANTS = 5000;
    const MODES = Object.freeze({ growth: 'Growth', birthsize: 'BirthSize' });
    const LANGUAGES = Object.freeze({ fr: 'French', en: 'English', ar: 'Arabic' });
    const SPECIAL_MARKERS = Object.freeze(['~', '↑', '↓']);
    const DECIMAL_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
    const PSEUDO_ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
    const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

    // Pure technical representation guards (NOT clinical thresholds):
    // - Even worst-case LMS values across allowed inputs (100..15000 g, 10..70 cm, 15..100 cm over 22 6/7..50 0/7)
    //   stay far below 500 SD, whereas corrupted/overflowed numeric strings are rejected cleanly.
    // - Echo tolerances reflect official API formatting after canonical unit normalization:
    //   Weight_g is formatted as integer grams (<= 0.5 g rounding), Head_cm/Length_cm to 2 decimals (<= 0.05 cm).
    const TECHNICAL_NUMERIC_MAX_LEN = 16;
    const TECHNICAL_Z_OVERFLOW_GUARD = 500;
    const TECHNICAL_DELTA_Z_OVERFLOW_GUARD = 1000;
    const WEIGHT_ECHO_TOLERANCE_G = 0.51;
    const LENGTH_HEAD_ECHO_TOLERANCE_CM = 0.051;

    const PII_KEYS = new Set([
        'name', 'fullname', 'firstname', 'lastname', 'patientname', 'childname',
        'birthdate', 'dob', 'dateofbirth', 'title', 'number', 'caseid', 'patientid',
        'phone', 'telephone', 'email', 'address', 'notes', 'comment', 'comments'
    ]);
    const SINGLE_OBS_KEYS = new Set(['ageDays', 'weightG', 'headCm', 'lengthCm', 'observationId', 'visitId']);
    const BULK_INFANT_KEYS = new Set(['infantId', 'sex', 'observations']);
    const REQUIRED_SINGLE_HEADERS = Object.freeze(['GA_weeks', 'Weight_g', 'W_Z', 'W_%', 'Head_cm', 'H_Z', 'H_%', 'Length_cm', 'L_Z', 'L_%']);
    const OPTIONAL_SINGLE_HEADERS = Object.freeze(['W_changeZ', 'H_changeZ', 'L_changeZ']);
    const REQUIRED_BULK_HEADERS = Object.freeze(['ID', 'Sex', ...REQUIRED_SINGLE_HEADERS]);
    const ALLOWED_MARKERS = new Set(SPECIAL_MARKERS);
    const ALLOWED_METRIC_STATUSES = new Set(['ok', 'missing', 'aboveRange', 'belowRange', 'unavailable']);

    const MEASURE_BOUNDS = Object.freeze({
        weightG: Object.freeze({ min: 100, max: 15000 }),
        headCm: Object.freeze({ min: 10, max: 70 }),
        lengthCm: Object.freeze({ min: 15, max: 100 })
    });

    function fail(code, detail) {
        const err = new Error(detail ? `${code}: ${detail}` : code);
        err.code = code;
        throw err;
    }

    function assertSafeObject(obj, allowedKeys, context) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
            fail('fentonInputInvalid', context || 'object');
        }
        for (const key of Object.keys(obj)) {
            if (PII_KEYS.has(key.toLowerCase())) {
                fail('fentonPiiRejected', key);
            }
            if (allowedKeys && !allowedKeys.has(key)) {
                fail('fentonFieldInvalid', key);
            }
        }
    }

    function utf8Bytes(text) {
        if (typeof Buffer !== 'undefined') return Buffer.byteLength(String(text), 'utf8');
        return new TextEncoder().encode(String(text)).length;
    }

    function formatGaWeeksDays(ageDays) {
        if (!Number.isSafeInteger(ageDays) || ageDays < 154 || ageDays > 350) {
            fail('fentonAgeOutOfRange', String(ageDays));
        }
        const weeks = Math.floor(ageDays / 7);
        const days = ageDays % 7;
        return `${weeks} ${days}/7`;
    }

    function parseGaToDays(gaStr) {
        if (typeof gaStr !== 'string') return null;
        const trimmed = gaStr.trim();
        const frac = /^(\d{2})\s+([0-6])\/7$/.exec(trimmed);
        if (frac) return Number(frac[1]) * 7 + Number(frac[2]);
        const dec = /^(\d{2})(?:\.(\d+))?$/.exec(trimmed);
        if (dec) return Math.round(Number(trimmed) * 7);
        return null;
    }

    function normalizeNumberText(value, fieldName) {
        if (value === undefined || value === null || value === '') return '';
        const s = String(value).trim();
        if (!s) return '';
        if (s.length > 16 || !DECIMAL_RE.test(s)) fail('fentonMeasureInvalid', s);
        const num = Number(s);
        if (!Number.isFinite(num) || !(num > 0)) fail('fentonMeasureInvalid', s);
        const bounds = fieldName ? MEASURE_BOUNDS[fieldName] : null;
        if (bounds && (num < bounds.min || num > bounds.max)) {
            fail('fentonMeasureOutOfRange', `${fieldName}:${s}`);
        }
        return s;
    }

    function sanitizePseudoId(id, fallbackIndex) {
        if (id !== undefined && id !== null && id !== '') {
            const raw = String(id).trim();
            if (PSEUDO_ID_RE.test(raw)) return raw;
            const clean = raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
            if (clean) return clean;
        }
        return `OBS_${fallbackIndex + 1}`;
    }

    function mapLanguage(lang) {
        return LANGUAGES[lang] || 'English';
    }

    function normalizeMode(mode) {
        if (mode === 'growth' || mode === 'Growth' || mode === 'fenton-growth') return 'growth';
        if (mode === 'birthsize' || mode === 'BirthSize' || mode === 'Birthsize' || mode === 'fenton-birthsize') return 'birthsize';
        fail('fentonModeInvalid', String(mode));
    }

    /**
     * Build official Fenton CSV payload for a single infant (1 or more longitudinal rows).
     * Omits Title, Number, and Date of birth to preserve strict privacy minimization.
     */
    function serializeSingleCsv(input) {
        assertSafeObject(input, new Set(['mode', 'sex', 'birthGestationalDays', 'language', 'observations']), 'single');
        const { mode = 'growth', sex, birthGestationalDays, language = 'en', observations } = input;
        const normMode = normalizeMode(mode);
        if (!['M', 'F'].includes(sex)) fail('fentonSexInvalid', String(sex));
        if (!Array.isArray(observations) || !observations.length) fail('fentonObservationsEmpty');
        if (observations.length > MAX_SINGLE_OBSERVATIONS) fail('fentonObservationsTooMany');
        const gaBirth = Number.isSafeInteger(birthGestationalDays)
            ? birthGestationalDays
            : observations[0]?.ageDays;
        const lines = [
            `GA at birth:,${formatGaWeeksDays(gaBirth)},,`,
            `Sex:,${sex},,`,
            `Language,${mapLanguage(language)},,`,
            `Data Type ,${MODES[normMode]},,`,
            'GA (weeks),Weight (g),Head (cm),Length (cm)'
        ];
        for (const obs of observations) {
            assertSafeObject(obs, SINGLE_OBS_KEYS, 'observation');
            const ga = formatGaWeeksDays(obs.ageDays);
            const w = normalizeNumberText(obs.weightG, 'weightG');
            const h = normalizeNumberText(obs.headCm, 'headCm');
            const l = normalizeNumberText(obs.lengthCm, 'lengthCm');
            if (!w && !h && !l) fail('fentonMeasuresMissing');
            lines.push(`${ga},${w},${h},${l}`);
        }
        const csv = lines.join('\r\n') + '\r\n';
        if (utf8Bytes(csv) > SAFE_PACKET_BYTES) fail('fentonPayloadTooLarge');
        return csv;
    }

    /**
     * Build official Fenton multi-infant Bulk CSV packets (<= SAFE_PACKET_BYTES each, split by whole infant).
     * Each row carries a stable pseudonymous observationId so correlation never depends on row index alone.
     */
    function serializeBulkPackets(input) {
        assertSafeObject(input, new Set(['mode', 'language', 'infants']), 'bulk');
        const { mode = 'growth', language = 'en', infants } = input;
        const normMode = normalizeMode(mode);
        if (!Array.isArray(infants) || !infants.length) fail('fentonInfantsEmpty');
        if (infants.length > MAX_BULK_INFANTS) fail('fentonInfantsTooMany');
        const headerLines = [
            `Language,${mapLanguage(language)},,,`,
            `Data Type ,${MODES[normMode]},,,`,
            'ID,Sex,GA (weeks),Weight (g),Head (cm),Length (cm)'
        ];
        const headerText = headerLines.join('\r\n') + '\r\n';
        const headerBytes = utf8Bytes(headerText);

        const packets = [];
        let currentRows = [];
        let currentMeta = [];
        let currentBytes = headerBytes;

        for (let i = 0; i < infants.length; i++) {
            const inf = infants[i];
            assertSafeObject(inf, BULK_INFANT_KEYS, 'infant');
            if (!['M', 'F'].includes(inf.sex)) fail('fentonSexInvalid', String(inf.sex));
            if (!Array.isArray(inf.observations) || !inf.observations.length) fail('fentonObservationsEmpty');
            if (inf.observations.length > MAX_SINGLE_OBSERVATIONS) fail('fentonObservationsTooMany');
            const infantRows = [];
            const infantMeta = [];
            for (let j = 0; j < inf.observations.length; j++) {
                const obs = inf.observations[j];
                assertSafeObject(obs, SINGLE_OBS_KEYS, 'observation');
                const pseudoId = sanitizePseudoId(obs.observationId || inf.infantId, i * 1000 + j);
                const ga = formatGaWeeksDays(obs.ageDays);
                const w = normalizeNumberText(obs.weightG, 'weightG');
                const h = normalizeNumberText(obs.headCm, 'headCm');
                const l = normalizeNumberText(obs.lengthCm, 'lengthCm');
                if (!w && !h && !l) fail('fentonMeasuresMissing');
                infantRows.push(`${pseudoId},${inf.sex},${ga},${w},${h},${l}`);
                infantMeta.push({
                    pseudoId,
                    visitId: obs.visitId || inf.infantId || pseudoId,
                    observationId: obs.observationId || pseudoId,
                    sex: inf.sex,
                    ageDays: obs.ageDays
                });
            }
            const blockBytes = utf8Bytes(infantRows.join('\r\n') + '\r\n');
            if (headerBytes + blockBytes > SAFE_PACKET_BYTES) fail('fentonInfantSeriesTooLarge');
            if (currentRows.length && currentBytes + blockBytes > SAFE_PACKET_BYTES) {
                packets.push({
                    ordinal: packets.length,
                    mode: normMode,
                    csv: headerText + currentRows.join('\r\n') + '\r\n',
                    meta: currentMeta
                });
                currentRows = [];
                currentMeta = [];
                currentBytes = headerBytes;
            }
            currentRows.push(...infantRows);
            currentMeta.push(...infantMeta);
            currentBytes += blockBytes;
        }
        if (currentRows.length) {
            packets.push({
                ordinal: packets.length,
                mode: normMode,
                csv: headerText + currentRows.join('\r\n') + '\r\n',
                meta: currentMeta
            });
        }
        return packets;
    }

    function parseMetricCell(valStr, zStr, pStr, deltaStr) {
        const rawVal = (valStr || '').trim();
        const rawZ = (zStr || '').trim();
        const rawP = (pStr || '').trim();
        const rawDelta = (deltaStr || '').trim();

        if (rawVal) {
            if (rawVal.length > TECHNICAL_NUMERIC_MAX_LEN || !DECIMAL_RE.test(rawVal)) fail('fentonResponseInvalid', 'value:' + rawVal);
            const numVal = Number(rawVal);
            if (!Number.isFinite(numVal) || !(numVal > 0)) fail('fentonResponseInvalid', 'value:' + rawVal);
        }

        if (!rawVal && (!rawZ || rawZ === '~') && !rawP && !rawDelta) {
            return { status: 'missing', value: null, z: null, percentile: null, deltaZ: null };
        }
        if (rawZ === '↑' || rawZ === '↓') {
            if (rawP || rawDelta) fail('fentonResponseInvalid', 'markerWithNumeric');
            return {
                status: rawZ === '↑' ? 'aboveRange' : 'belowRange',
                marker: rawZ,
                value: rawVal || null,
                z: null,
                percentile: null,
                deltaZ: null
            };
        }
        if (rawZ === '~' || !rawZ) {
            if (rawZ && !ALLOWED_MARKERS.has(rawZ)) fail('fentonResponseInvalid', 'marker:' + rawZ);
            if (rawP || rawDelta) fail('fentonResponseInvalid', 'missingZWithNumeric');
            return { status: 'unavailable', marker: rawZ || null, value: rawVal || null, z: null, percentile: null, deltaZ: null };
        }
        if (!rawVal) fail('fentonResponseInvalid', 'missingValueForOkZ');
        if (rawZ.length > TECHNICAL_NUMERIC_MAX_LEN || !DECIMAL_RE.test(rawZ)) fail('fentonResponseDecimalInvalid', rawZ);
        const numZ = Number(rawZ);
        if (!Number.isFinite(numZ) || Math.abs(numZ) > TECHNICAL_Z_OVERFLOW_GUARD) fail('fentonResponseInvalid', 'z:' + rawZ);
        if (rawP) {
            if (rawP.length > TECHNICAL_NUMERIC_MAX_LEN || !DECIMAL_RE.test(rawP)) fail('fentonResponseDecimalInvalid', rawP);
            const numP = Number(rawP);
            if (!Number.isFinite(numP) || numP < 0 || numP > 100) fail('fentonResponseInvalid', 'percentile:' + rawP);
        }
        if (rawDelta) {
            if (rawDelta.length > TECHNICAL_NUMERIC_MAX_LEN || !DECIMAL_RE.test(rawDelta)) fail('fentonResponseDecimalInvalid', rawDelta);
            const numD = Number(rawDelta);
            if (!Number.isFinite(numD) || Math.abs(numD) > TECHNICAL_DELTA_Z_OVERFLOW_GUARD) fail('fentonResponseInvalid', 'deltaZ:' + rawDelta);
        }
        return {
            status: 'ok',
            value: rawVal,
            z: rawZ,
            percentile: rawP || null,
            deltaZ: rawDelta || null
        };
    }

    /**
     * Parse official Fenton CSV response from POST /api/Fenton/ClientDownloadCsv.
     * Supports both single/longitudinal (with W_changeZ/H_changeZ/L_changeZ) and multi-infant bulk layouts.
     * Strictly requires mandatory contract metadata (Data type for single & bulk; Sex for single),
     * rejects control chars, duplicate/malformed preamble lines, duplicate/missing/extra headers,
     * truncated or overflowing rows, malformed GA, and invalid numeric cells or markers.
     */
    function parseOfficialCsv(csvText) {
        if (typeof csvText !== 'string' || !csvText.trim()) fail('fentonResponseEmpty');
        if (CONTROL_CHAR_RE.test(csvText)) fail('fentonResponseInvalid', 'controlChars');
        const rawLines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim().length > 0);
        const metadata = {};
        const metadataNorm = {};
        let headerIdx = -1;
        let headerCols = null;
        let layout = null;

        for (let i = 0; i < Math.min(rawLines.length, 12); i++) {
            const line = rawLines[i];
            if (line.startsWith('GA_weeks,') || line.startsWith('ID,Sex,GA_weeks,')) {
                headerIdx = i;
                headerCols = line.split(',').map(s => s.trim());
                layout = line.startsWith('ID,Sex,GA_weeks,') ? 'bulk' : 'single';
                break;
            }
            const m = /^([^:]+):\s*(.*)$/.exec(line);
            if (!m) fail('fentonResponseInvalid', 'preambleLine');
            const key = m[1].trim();
            const normKey = key.toLowerCase();
            if (!key || Object.hasOwn(metadataNorm, normKey)) {
                fail('fentonResponseInvalid', 'duplicateMeta:' + normKey);
            }
            const val = m[2].trim();
            metadata[key] = val;
            metadataNorm[normKey] = val;
        }
        if (headerIdx < 0 || !headerCols) fail('fentonResponseHeaderInvalid');

        const seenHeaders = new Set();
        for (const h of headerCols) {
            if (!h || seenHeaders.has(h)) fail('fentonResponseHeaderInvalid', 'duplicate:' + h);
            seenHeaders.add(h);
        }
        const requiredHeaders = layout === 'bulk' ? REQUIRED_BULK_HEADERS : REQUIRED_SINGLE_HEADERS;
        const allowedHeaders = new Set([...requiredHeaders, ...OPTIONAL_SINGLE_HEADERS]);
        for (const reqH of requiredHeaders) {
            if (!seenHeaders.has(reqH)) fail('fentonResponseHeaderInvalid', 'missing:' + reqH);
        }
        for (const h of seenHeaders) {
            if (!allowedHeaders.has(h)) fail('fentonResponseHeaderInvalid', 'unknown:' + h);
        }

        const rawDataType = metadataNorm['data type'] ?? null;
        if (!rawDataType) {
            fail('fentonResponseMetadataMissing', 'dataType');
        }
        try { normalizeMode(rawDataType); } catch (_) { fail('fentonResponseInvalid', 'dataType:' + rawDataType); }

        let metaSex = metadataNorm.sex ?? null;
        if (layout === 'single') {
            if (!metaSex) fail('fentonResponseMetadataMissing', 'sex');
        }
        if (metaSex !== null) {
            const normS = metaSex.trim().toUpperCase();
            if (normS !== 'M' && normS !== 'F') fail('fentonResponseInvalid', 'sex:' + metaSex);
            metaSex = normS;
        }

        const rawGaBirth = metadataNorm['ga at birth'] ?? null;
        let gaAtBirthDays = null;
        if (rawGaBirth !== null && rawGaBirth !== '') {
            const cleanBirth = rawGaBirth.endsWith('?') ? rawGaBirth.slice(0, -1).trim() : rawGaBirth;
            gaAtBirthDays = parseGaToDays(cleanBirth);
            if (gaAtBirthDays === null) fail('fentonResponseInvalid', 'gaAtBirth:' + rawGaBirth);
        }

        const idx = Object.fromEntries(headerCols.map((h, i) => [h, i]));
        const rows = [];
        for (let i = headerIdx + 1; i < rawLines.length; i++) {
            const cols = rawLines[i].split(',');
            if (cols.length !== headerCols.length) fail('fentonResponseRowInvalid', rawLines[i]);
            const gaRaw = (cols[idx.GA_weeks] || '').trim();
            const gaOutOfRange = gaRaw.endsWith('?');
            const gaClean = gaOutOfRange ? gaRaw.slice(0, -1).trim() : gaRaw;
            const gaDays = parseGaToDays(gaClean);
            if (!gaOutOfRange && gaDays === null) fail('fentonResponseRowInvalid', 'ga:' + gaRaw);
            if (gaOutOfRange && gaClean && gaDays === null) fail('fentonResponseRowInvalid', 'ga:' + gaRaw);

            let rowSex = metaSex;
            let rowId = null;
            if (layout === 'bulk') {
                rowId = (cols[idx.ID] || '').trim();
                if (!rowId) fail('fentonResponseRowInvalid', 'emptyId');
                const rs = (cols[idx.Sex] || '').trim().toUpperCase();
                if (rs !== 'M' && rs !== 'F') fail('fentonResponseInvalid', 'sex:' + rs);
                rowSex = rs;
            }
            const row = {
                id: rowId,
                sex: rowSex,
                gaWeeksRaw: gaRaw,
                gaDays,
                gaOutOfRange,
                weight: parseMetricCell(cols[idx.Weight_g], cols[idx.W_Z], cols[idx['W_%']], idx.W_changeZ !== undefined ? cols[idx.W_changeZ] : ''),
                head: parseMetricCell(cols[idx.Head_cm], cols[idx.H_Z], cols[idx['H_%']], idx.H_changeZ !== undefined ? cols[idx.H_changeZ] : ''),
                length: parseMetricCell(cols[idx.Length_cm], cols[idx.L_Z], cols[idx['L_%']], idx.L_changeZ !== undefined ? cols[idx.L_changeZ] : '')
            };
            rows.push(row);
        }
        if (!rows.length) fail('fentonResponseEmpty');
        return {
            layout,
            dataType: rawDataType,
            language: metadataNorm.language || null,
            sex: metaSex,
            gaAtBirth: rawGaBirth || null,
            gaAtBirthDays,
            rows
        };
    }

    function echoToleranceForField(field) {
        return field === 'weight' ? WEIGHT_ECHO_TOLERANCE_G : LENGTH_HEAD_ECHO_TOLERANCE_CM;
    }

    // Strict numeric parser: NEVER accepts null, undefined, '', booleans, arrays, objects, NaN, or Infinity.
    function parseStrictNumber(raw, { min = -Infinity, max = Infinity, requirePositive = false } = {}) {
        let num;
        if (typeof raw === 'number') {
            if (!Number.isFinite(raw)) return null;
            num = raw;
        } else if (typeof raw === 'string') {
            const s = raw.trim();
            if (!s || s.length > TECHNICAL_NUMERIC_MAX_LEN || !DECIMAL_RE.test(s)) return null;
            num = Number(s);
            if (!Number.isFinite(num)) return null;
        } else {
            return null;
        }
        if (requirePositive && !(num > 0)) return null;
        if (num < min || num > max) return null;
        return num;
    }

    function isNullish(v) {
        return v === null || v === undefined;
    }

    function checkNumericEcho(field, sentVal, metricObj, gaOutOfRange) {
        const tol = echoToleranceForField(field);
        const sentEmpty = sentVal === '' || sentVal === null || sentVal === undefined;
        const expectedNum = sentEmpty ? null : parseStrictNumber(sentVal, { requirePositive: true });
        if (!sentEmpty && expectedNum === null) {
            fail('fentonResponseCoherenceError', 'expectedInvalid:' + field);
        }

        if (isNullish(metricObj)) {
            if (!gaOutOfRange && !sentEmpty) fail('fentonResponseCoherenceError', 'missing:' + field);
            return;
        }
        if (typeof metricObj !== 'object' || Array.isArray(metricObj)) {
            fail('fentonResponseCoherenceError', 'object:' + field);
        }
        const status = metricObj.status;
        if (typeof status !== 'string' || !ALLOWED_METRIC_STATUSES.has(status)) {
            fail('fentonResponseCoherenceError', 'status:' + field);
        }

        if (status === 'missing') {
            if (!isNullish(metricObj.value) || !isNullish(metricObj.z) || !isNullish(metricObj.percentile) || !isNullish(metricObj.deltaZ) || !isNullish(metricObj.marker)) {
                fail('fentonResponseCoherenceError', 'missingNotEmpty:' + field);
            }
            if (!gaOutOfRange && !sentEmpty) fail('fentonResponseCoherenceError', 'missing:' + field);
            return;
        }

        if (status === 'ok') {
            if (gaOutOfRange) fail('fentonResponseCoherenceError', 'okOnOutOfRange:' + field);
            if (sentEmpty) fail('fentonResponseCoherenceError', 'unexpected:' + field);
            const actual = parseStrictNumber(metricObj.value, { requirePositive: true });
            if (actual === null) fail('fentonResponseCoherenceError', 'missingEcho:' + field);
            if (Math.abs(actual - expectedNum) > tol) {
                fail('fentonResponseCoherenceError', `echo:${field}:${actual}!=${expectedNum}`);
            }
            const zNum = parseStrictNumber(metricObj.z, { min: -TECHNICAL_Z_OVERFLOW_GUARD, max: TECHNICAL_Z_OVERFLOW_GUARD });
            if (zNum === null) fail('fentonResponseCoherenceError', 'z:' + field);
            if (!isNullish(metricObj.percentile)) {
                const pNum = parseStrictNumber(metricObj.percentile, { min: 0, max: 100 });
                if (pNum === null) fail('fentonResponseCoherenceError', 'percentile:' + field);
            }
            if (!isNullish(metricObj.deltaZ)) {
                const dNum = parseStrictNumber(metricObj.deltaZ, { min: -TECHNICAL_DELTA_Z_OVERFLOW_GUARD, max: TECHNICAL_DELTA_Z_OVERFLOW_GUARD });
                if (dNum === null) fail('fentonResponseCoherenceError', 'deltaZ:' + field);
            }
            if (!isNullish(metricObj.marker)) {
                fail('fentonResponseCoherenceError', 'okWithMarker:' + field);
            }
            return;
        }

        // status is 'aboveRange' | 'belowRange' | 'unavailable'
        if (!isNullish(metricObj.z) || !isNullish(metricObj.percentile) || !isNullish(metricObj.deltaZ)) {
            fail('fentonResponseCoherenceError', 'markerWithNumeric:' + field);
        }
        if (status === 'aboveRange') {
            if (metricObj.marker !== '↑') fail('fentonResponseCoherenceError', 'marker:' + field);
        } else if (status === 'belowRange') {
            if (metricObj.marker !== '↓') fail('fentonResponseCoherenceError', 'marker:' + field);
        } else if (!isNullish(metricObj.marker) && metricObj.marker !== '~') {
            fail('fentonResponseCoherenceError', 'marker:' + field);
        }

        if (gaOutOfRange) {
            if (!isNullish(metricObj.value)) {
                const actual = parseStrictNumber(metricObj.value, { requirePositive: true });
                if (actual === null) fail('fentonResponseCoherenceError', 'value:' + field);
                if (!sentEmpty && Math.abs(actual - expectedNum) > tol) {
                    fail('fentonResponseCoherenceError', `echo:${field}:${actual}!=${expectedNum}`);
                }
            }
            return;
        }

        if (sentEmpty) {
            fail('fentonResponseCoherenceError', 'unexpected:' + field);
        }
        const actual = parseStrictNumber(metricObj.value, { requirePositive: true });
        if (actual === null) fail('fentonResponseCoherenceError', 'missingEcho:' + field);
        if (Math.abs(actual - expectedNum) > tol) {
            fail('fentonResponseCoherenceError', `echo:${field}:${actual}!=${expectedNum}`);
        }
    }

    function assertResponseCoherence({ parsed, expectedLayout, expectedMode, expectedSex = null, expectedBirthGaDays = null, expectedRows }) {
        if (!parsed || !Array.isArray(parsed.rows)) fail('fentonResponseCoherenceError', 'missingRows');
        if (parsed.layout !== expectedLayout) fail('fentonResponseCoherenceError', 'layout');
        if (parsed.dataType === null || parsed.dataType === undefined || String(parsed.dataType).trim() === '') {
            fail('fentonResponseMetadataMissing', 'dataType');
        }
        let normType;
        try { normType = normalizeMode(parsed.dataType); } catch (_) { fail('fentonResponseCoherenceError', 'dataType'); }
        if (normType !== expectedMode) fail('fentonResponseCoherenceError', `mode:${normType}!=${expectedMode}`);
        if (parsed.rows.length !== expectedRows.length) {
            fail('fentonResponseCoherenceError', `cardinality:${parsed.rows.length}!=${expectedRows.length}`);
        }
        if (expectedLayout === 'single') {
            if (parsed.sex === null || parsed.sex === undefined || String(parsed.sex).trim() === '') {
                fail('fentonResponseMetadataMissing', 'sex');
            }
            const actualSex = String(parsed.sex).trim().toUpperCase();
            if (actualSex !== 'M' && actualSex !== 'F') {
                fail('fentonResponseCoherenceError', `sex:${parsed.sex}`);
            }
            if (expectedSex && actualSex !== expectedSex) {
                fail('fentonResponseCoherenceError', `sex:${actualSex}!=${expectedSex}`);
            }
            if (expectedBirthGaDays !== null && expectedBirthGaDays !== undefined && parsed.gaAtBirth !== null && parsed.gaAtBirth !== undefined && String(parsed.gaAtBirth).trim() !== '') {
                const rawBirth = String(parsed.gaAtBirth).trim();
                const cleanBirth = rawBirth.endsWith('?') ? rawBirth.slice(0, -1).trim() : rawBirth;
                const birthDays = parseGaToDays(cleanBirth);
                if (birthDays === null || birthDays !== expectedBirthGaDays) {
                    fail('fentonResponseCoherenceError', `gaAtBirth:${parsed.gaAtBirth}!=${expectedBirthGaDays}`);
                }
            }
            const pairs = [];
            for (let i = 0; i < expectedRows.length; i++) {
                const row = parsed.rows[i];
                const exp = expectedRows[i];
                if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.gaOutOfRange !== 'boolean') {
                    fail('fentonResponseCoherenceError', 'rowInvalid');
                }
                if (row.gaDays !== null && row.gaDays !== exp.ageDays) {
                    fail('fentonResponseCoherenceError', `ga:${row.gaDays}!=${exp.ageDays}`);
                }
                if (!row.gaOutOfRange && row.gaDays !== exp.ageDays) {
                    fail('fentonResponseCoherenceError', `gaMissing:${exp.ageDays}`);
                }
                checkNumericEcho('weight', exp.weightG, row.weight, row.gaOutOfRange);
                checkNumericEcho('head', exp.headCm, row.head, row.gaOutOfRange);
                checkNumericEcho('length', exp.lengthCm, row.length, row.gaOutOfRange);
                pairs.push({ row, exp });
            }
            return pairs;
        }
        // Bulk layout: strict bijective 1-to-1 match on opaque IDs
        const expectedById = new Map(expectedRows.map(r => [r.opaqueId, r]));
        const seen = new Set();
        const rowById = new Map();
        for (const row of parsed.rows) {
            if (!row || typeof row !== 'object' || Array.isArray(row) || typeof row.gaOutOfRange !== 'boolean') {
                fail('fentonResponseCoherenceError', 'rowInvalid');
            }
            const rid = typeof row.id === 'string' ? row.id.trim() : '';
            if (!rid || !expectedById.has(rid) || seen.has(rid)) {
                fail('fentonResponseCoherenceError', 'bulkId:' + rid);
            }
            const exp = expectedById.get(rid);
            if (!row.sex || String(row.sex).trim().toUpperCase() !== exp.sex) {
                fail('fentonResponseCoherenceError', `sex:${rid}`);
            }
            if (row.gaDays !== null && row.gaDays !== exp.ageDays) {
                fail('fentonResponseCoherenceError', `ga:${rid}:${row.gaDays}!=${exp.ageDays}`);
            }
            if (!row.gaOutOfRange && row.gaDays !== exp.ageDays) {
                fail('fentonResponseCoherenceError', `gaMissing:${rid}`);
            }
            checkNumericEcho('weight', exp.weightG, row.weight, row.gaOutOfRange);
            checkNumericEcho('head', exp.headCm, row.head, row.gaOutOfRange);
            checkNumericEcho('length', exp.lengthCm, row.length, row.gaOutOfRange);
            seen.add(rid);
            rowById.set(rid, row);
        }
        if (seen.size !== expectedRows.length) {
            fail('fentonResponseCoherenceError', `bulkCount:${seen.size}!=${expectedRows.length}`);
        }
        return rowById;
    }

    return {
        MAX_PACKAGE_BYTES,
        SAFE_PACKET_BYTES,
        MAX_SINGLE_OBSERVATIONS,
        MAX_BULK_INFANTS,
        MODES,
        LANGUAGES,
        SPECIAL_MARKERS,
        MEASURE_BOUNDS,
        TECHNICAL_Z_OVERFLOW_GUARD,
        TECHNICAL_DELTA_Z_OVERFLOW_GUARD,
        WEIGHT_ECHO_TOLERANCE_G,
        LENGTH_HEAD_ECHO_TOLERANCE_CM,
        normalizeMode,
        formatGaWeeksDays,
        parseGaToDays,
        sanitizePseudoId,
        serializeSingleCsv,
        serializeBulkPackets,
        parseOfficialCsv,
        assertResponseCoherence
    };
});
