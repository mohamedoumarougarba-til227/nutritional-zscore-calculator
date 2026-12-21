'use strict';
/**
 * Official Fenton 2025 API wire codec (qualified F11 on https://FentonGrowth.ca).
 * Pure UMD/CJS module: zero network calls, zero secrets, zero patient identifiers.
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.FentonWire = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const MAX_PACKAGE_BYTES = 1048576; // Confirmed by Dr. Tanis Fenton (7 Dec 2026): 1 MByte package cap
    const SAFE_PACKET_BYTES = 950000;  // Headroom for multipart framing
    const MODES = Object.freeze({ growth: 'Growth', birthsize: 'BirthSize' });
    const LANGUAGES = Object.freeze({ fr: 'French', en: 'English', ar: 'Arabic' });
    const SPECIAL_MARKERS = Object.freeze(['~', '↑', '↓']);
    const DECIMAL_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

    function fail(code, detail) {
        const err = new Error(detail ? `${code}: ${detail}` : code);
        err.code = code;
        throw err;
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

    function normalizeNumberText(value, { positive = true } = {}) {
        if (value === undefined || value === null || value === '') return '';
        const s = String(value).trim();
        if (!s) return '';
        if (!DECIMAL_RE.test(s) || !Number.isFinite(Number(s))) fail('fentonMeasureInvalid', s);
        if (positive && !(Number(s) > 0)) fail('fentonMeasureInvalid', s);
        return s;
    }

    function sanitizePseudoId(id, fallbackIndex) {
        const clean = String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
        return clean || `OBS_${fallbackIndex + 1}`;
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
    function serializeSingleCsv({ mode = 'growth', sex, birthGestationalDays, language = 'en', observations }) {
        const normMode = normalizeMode(mode);
        if (!['M', 'F'].includes(sex)) fail('fentonSexInvalid', String(sex));
        if (!Array.isArray(observations) || !observations.length) fail('fentonObservationsEmpty');
        const gaBirth = Number.isSafeInteger(birthGestationalDays)
            ? birthGestationalDays
            : observations[0].ageDays;
        const lines = [
            `GA at birth:,${formatGaWeeksDays(gaBirth)},,`,
            `Sex:,${sex},,`,
            `Language,${mapLanguage(language)},,`,
            `Data Type ,${MODES[normMode]},,`,
            'GA (weeks),Weight (g),Head (cm),Length (cm)'
        ];
        for (const obs of observations) {
            const ga = formatGaWeeksDays(obs.ageDays);
            const w = normalizeNumberText(obs.weightG);
            const h = normalizeNumberText(obs.headCm);
            const l = normalizeNumberText(obs.lengthCm);
            if (!w && !h && !l) fail('fentonMeasuresMissing');
            lines.push(`${ga},${w},${h},${l}`);
        }
        const csv = lines.join('\r\n') + '\r\n';
        if (utf8Bytes(csv) > MAX_PACKAGE_BYTES) fail('fentonPayloadTooLarge');
        return csv;
    }

    /**
     * Build official Fenton multi-infant Bulk CSV packets (<= SAFE_PACKET_BYTES each, split by whole infant).
     * Each row carries a stable pseudonymous observationId so correlation never depends on row index alone.
     */
    function serializeBulkPackets({ mode = 'growth', language = 'en', infants }) {
        const normMode = normalizeMode(mode);
        if (!Array.isArray(infants) || !infants.length) fail('fentonInfantsEmpty');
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
            if (!['M', 'F'].includes(inf.sex)) fail('fentonSexInvalid', String(inf.sex));
            if (!Array.isArray(inf.observations) || !inf.observations.length) fail('fentonObservationsEmpty');
            const infantRows = [];
            const infantMeta = [];
            for (let j = 0; j < inf.observations.length; j++) {
                const obs = inf.observations[j];
                const pseudoId = sanitizePseudoId(obs.observationId || inf.infantId, i * 1000 + j);
                const ga = formatGaWeeksDays(obs.ageDays);
                const w = normalizeNumberText(obs.weightG);
                const h = normalizeNumberText(obs.headCm);
                const l = normalizeNumberText(obs.lengthCm);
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

        if (!rawVal && (!rawZ || rawZ === '~') && !rawP) {
            return { status: 'missing', value: null, z: null, percentile: null, deltaZ: null };
        }
        if (rawZ === '↑' || rawZ === '↓') {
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
            return { status: 'unavailable', marker: rawZ || null, value: rawVal || null, z: null, percentile: null, deltaZ: null };
        }
        if (!DECIMAL_RE.test(rawZ)) fail('fentonResponseDecimalInvalid', rawZ);
        if (rawP && !DECIMAL_RE.test(rawP)) fail('fentonResponseDecimalInvalid', rawP);
        if (rawDelta && !DECIMAL_RE.test(rawDelta)) fail('fentonResponseDecimalInvalid', rawDelta);
        return {
            status: 'ok',
            value: rawVal || null,
            z: rawZ,
            percentile: rawP || null,
            deltaZ: rawDelta || null
        };
    }

    /**
     * Parse official Fenton CSV response from POST /api/Fenton/ClientDownloadCsv.
     * Supports both single/longitudinal (with W_changeZ/H_changeZ/L_changeZ) and multi-infant bulk layouts.
     */
    function parseOfficialCsv(csvText) {
        if (typeof csvText !== 'string' || !csvText.trim()) fail('fentonResponseEmpty');
        const rawLines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim().length > 0);
        const metadata = {};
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
            if (m) metadata[m[1].trim()] = m[2].trim();
        }
        if (headerIdx < 0 || !headerCols) fail('fentonResponseHeaderInvalid');

        const idx = Object.fromEntries(headerCols.map((h, i) => [h, i]));
        const rows = [];
        for (let i = headerIdx + 1; i < rawLines.length; i++) {
            const cols = rawLines[i].split(',');
            if (cols.length < headerCols.length) fail('fentonResponseRowInvalid', rawLines[i]);
            const gaRaw = (cols[idx.GA_weeks] || '').trim();
            const gaOutOfRange = gaRaw.endsWith('?');
            const gaClean = gaOutOfRange ? gaRaw.slice(0, -1).trim() : gaRaw;
            const row = {
                id: layout === 'bulk' ? (cols[idx.ID] || '').trim() : null,
                sex: layout === 'bulk' ? (cols[idx.Sex] || '').trim() : (metadata.Sex || null),
                gaWeeksRaw: gaRaw,
                gaDays: parseGaToDays(gaClean),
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
            dataType: metadata['Data type'] || metadata['Data Type'] || null,
            language: metadata.Language || null,
            sex: metadata.Sex || null,
            gaAtBirth: metadata['GA at Birth'] || null,
            rows
        };
    }

    return {
        MAX_PACKAGE_BYTES,
        SAFE_PACKET_BYTES,
        MODES,
        LANGUAGES,
        SPECIAL_MARKERS,
        formatGaWeeksDays,
        parseGaToDays,
        serializeSingleCsv,
        serializeBulkPackets,
        parseOfficialCsv
    };
});
