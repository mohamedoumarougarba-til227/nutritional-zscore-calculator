'use strict';
/**
 * Z-Score Niger — Fenton 2025 Client Orchestrator (F12).
 *
 * Governance & safety invariants:
 * - PUBLIC_ENABLED = false by default (hard-closed public gate until explicit owner activation).
 * - Zero API key in client code, storage, logs, or URLs. Calls only same-origin /api/fenton-gateway.
 * - Offline / network error NEVER simulates Fenton scores or silently substitutes WHO.
 * - Uncertain outcomes block blind automatic replay.
 * - Mixed batches partition per observation: local engines (WHO/CDC/INTERGROWTH) remain 100% independent.
 */
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        const wire = require('./fenton-wire.js');
        module.exports = factory(wire);
    } else {
        root.FentonClient = factory(root.FentonWire);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (FentonWire) {
    const PUBLIC_ENABLED = false;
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

    function isOnline(navigatorObj) {
        const nav = navigatorObj || (typeof navigator !== 'undefined' ? navigator : null);
        return !nav || nav.onLine !== false;
    }

    function toWeightGrams(weight, weightUnit = 'kg') {
        if (weight === undefined || weight === null || weight === '') return '';
        const n = Number(weight);
        if (!Number.isFinite(n) || n <= 0) fail('fentonWeightInvalid', String(weight));
        return weightUnit === 'g' ? String(Math.round(n * 100) / 100) : String(Math.round(n * 1000 * 100) / 100);
    }

    function toLengthCm(height, heightUnit = 'cm') {
        if (height === undefined || height === null || height === '') return '';
        const n = Number(height);
        if (!Number.isFinite(n) || n <= 0) fail('fentonHeightInvalid', String(height));
        return heightUnit === 'm' ? String(Math.round(n * 100 * 100) / 100) : String(n);
    }

    function computeGaDays(visit) {
        if (Number.isSafeInteger(visit?.postmenstrualDays)) return visit.postmenstrualDays;
        if (Number.isSafeInteger(visit?.fentonGaDays)) return visit.fentonGaDays;
        const w = Number(visit?.gestationalAgeWeeks);
        const d = Number(visit?.gestationalAgeDays || 0);
        if (Number.isInteger(w) && Number.isInteger(d) && d >= 0 && d <= 6) return w * 7 + d;
        fail('fentonGaMissing');
    }

    function buildResultRecord(visit, parsedRow, { mode, appVersion = '5.15.0', apiVersion = '2.1.3.0', language = 'fr' }) {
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
            nutrition: null // Fenton never infers MUAC/PCIMA clinical diagnoses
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
            nutrition: null
        });
    }

    class FentonClient {
        static get PUBLIC_ENABLED() { return PUBLIC_ENABLED; }
        static get PROFILES() { return PROFILES; }
        static isFentonProfile(profile) { return isFentonProfile(profile); }
        static modeFromProfile(profile) { return modeFromProfile(profile); }

        static isEnabled({ enabledOverride } = {}) {
            if (typeof enabledOverride === 'boolean') return enabledOverride;
            return PUBLIC_ENABLED;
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
                const wrapped = { index, item, observationId: item?.observationId || item?.id || `ROW_${index + 1}` };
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
            signal,
            appVersion = '5.15.0'
        } = {}) {
            if (!this.isEnabled({ enabledOverride })) fail('fentonDisabled');
            if (explicit !== true) fail('fentonExplicitConfirmationRequired');
            const mode = modeFromProfile(visit?.growthProfile || 'fenton-growth');
            if (!isOnline(navigatorObj)) fail('fentonOffline');

            const gaDays = computeGaDays(visit);
            const payload = {
                action: 'calculate',
                kind: 'single',
                mode,
                language,
                sex: visit.gender,
                birthGestationalDays: Number.isSafeInteger(visit.birthGestationalDays) ? visit.birthGestationalDays : gaDays,
                observations: [{
                    observationId: visit.observationId || visit.id || 'OBS_1',
                    ageDays: gaDays,
                    weightG: toWeightGrams(visit.weight, visit.weightUnit || 'kg'),
                    headCm: visit.headCircumference ? String(visit.headCircumference) : '',
                    lengthCm: toLengthCm(visit.height, visit.heightUnit || 'cm')
                }]
            };

            let res;
            try {
                res = await fetchImpl(gatewayUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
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
            return buildResultRecord(visit, data.parsed.rows[0], { mode, appVersion, language });
        }

        /**
         * Process a mixed batch:
         * 1. Computes ALL local rows immediately using localCalculator (100% offline-capable).
         * 2. Sends Fenton Growth and Fenton BirthSize packets (<= 1 MB each) to /api/fenton-gateway.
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
            signal,
            appVersion = '5.15.0'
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

                const infants = group.map(g => ({
                    infantId: g.observationId,
                    sex: g.item.gender,
                    observations: [{
                        visitId: g.item.visitId || g.observationId,
                        observationId: g.observationId,
                        ageDays: computeGaDays(g.item),
                        weightG: toWeightGrams(g.item.weight, g.item.weightUnit || 'kg'),
                        headCm: g.item.headCircumference ? String(g.item.headCircumference) : '',
                        lengthCm: toLengthCm(g.item.height, g.item.heightUnit || 'cm')
                    }]
                }));

                const packets = FentonWire.serializeBulkPackets({ mode, language, infants });
                const byPseudo = new Map(group.map(g => [String(g.observationId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48), g]));

                let abortedOrUncertain = false;
                for (const pkt of packets) {
                    if (abortedOrUncertain || signal?.aborted) {
                        for (const m of pkt.meta) {
                            const orig = byPseudo.get(m.pseudoId);
                            if (orig && !merged[orig.index]) {
                                merged[orig.index] = { index: orig.index, observationId: orig.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonUncertain' }, mode, orig.item) };
                                summary.fentonFailed++;
                            }
                        }
                        continue;
                    }
                    try {
                        const res = await fetchImpl(gatewayUrl, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                action: 'calculate',
                                kind: 'bulk',
                                mode,
                                language,
                                infants: pkt.meta.map(m => {
                                    const orig = byPseudo.get(m.pseudoId);
                                    return {
                                        infantId: m.pseudoId,
                                        sex: m.sex,
                                        observations: [{
                                            observationId: m.pseudoId,
                                            ageDays: m.ageDays,
                                            weightG: toWeightGrams(orig.item.weight, orig.item.weightUnit || 'kg'),
                                            headCm: orig.item.headCircumference ? String(orig.item.headCircumference) : '',
                                            lengthCm: toLengthCm(orig.item.height, orig.item.heightUnit || 'cm')
                                        }]
                                    };
                                })
                            }),
                            signal
                        });
                        const data = await res.json();
                        if (!res.ok || !data?.ok || !Array.isArray(data.parsed?.rows)) {
                            const code = data?.error || (res.status === 429 ? 'rateLimited' : 'fentonUpstreamFailed');
                            for (const m of pkt.meta) {
                                const orig = byPseudo.get(m.pseudoId);
                                if (orig) {
                                    merged[orig.index] = { index: orig.index, observationId: orig.observationId, kind: 'fenton', output: formatExternalError({ code }, mode, orig.item) };
                                    summary.fentonFailed++;
                                }
                            }
                            if (res.status === 429) abortedOrUncertain = true;
                            continue;
                        }
                        const rowById = new Map(data.parsed.rows.map(r => [r.id, r]));
                        for (const m of pkt.meta) {
                            const orig = byPseudo.get(m.pseudoId);
                            const row = rowById.get(m.pseudoId);
                            if (orig && row) {
                                merged[orig.index] = {
                                    index: orig.index,
                                    observationId: orig.observationId,
                                    kind: 'fenton',
                                    output: buildResultRecord(orig.item, row, { mode, appVersion, language })
                                };
                                summary.fentonCompleted++;
                            } else if (orig) {
                                merged[orig.index] = { index: orig.index, observationId: orig.observationId, kind: 'fenton', output: formatExternalError({ code: 'fentonCorrelationMissing' }, mode, orig.item) };
                                summary.fentonFailed++;
                            }
                        }
                    } catch (err) {
                        abortedOrUncertain = true;
                        const code = err?.name === 'AbortError' ? 'fentonUncertain' : 'fentonNetworkError';
                        for (const m of pkt.meta) {
                            const orig = byPseudo.get(m.pseudoId);
                            if (orig && !merged[orig.index]) {
                                merged[orig.index] = { index: orig.index, observationId: orig.observationId, kind: 'fenton', output: formatExternalError({ code }, mode, orig.item) };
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

        static async fetchOfficialChart(visit, {
            format = 'pdf',
            language = 'fr',
            explicit = false,
            fetchImpl = globalThis.fetch,
            navigatorObj,
            gatewayUrl = GATEWAY_PATH,
            enabledOverride,
            signal
        } = {}) {
            if (!this.isEnabled({ enabledOverride })) fail('fentonDisabled');
            if (explicit !== true) fail('fentonExplicitConfirmationRequired');
            if (!isOnline(navigatorObj)) fail('fentonOffline');
            const mode = modeFromProfile(visit?.growthProfile || 'fenton-growth');
            const gaDays = computeGaDays(visit);
            const res = await fetchImpl(gatewayUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'chart',
                    kind: 'single',
                    mode,
                    format: format === 'jpg' ? 'jpg' : 'pdf',
                    language,
                    sex: visit.gender,
                    birthGestationalDays: Number.isSafeInteger(visit.birthGestationalDays) ? visit.birthGestationalDays : gaDays,
                    observations: [{
                        observationId: visit.observationId || visit.id || 'OBS_1',
                        ageDays: gaDays,
                        weightG: toWeightGrams(visit.weight, visit.weightUnit || 'kg'),
                        headCm: visit.headCircumference ? String(visit.headCircumference) : '',
                        lengthCm: toLengthCm(visit.height, visit.heightUnit || 'cm')
                    }]
                }),
                signal
            });
            const data = await res.json();
            if (!res.ok || !data?.ok || !data.dataBase64) {
                fail(data?.error || 'fentonChartFailed');
            }
            return {
                format: data.format,
                mimeType: data.mimeType,
                filename: data.filename,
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
                safe(r.observationId || ''),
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
            return Object.freeze({
                referenceFamily: 'FENTON2025',
                referenceVersion: r.referenceVersion || 'Fenton 2025',
                fentonMode: r.fentonMode || 'growth',
                apiVersion: r.apiVersion || '2.1.3.0',
                source: r.source || 'fenton-official-api',
                status: r.status || 'unknown',
                observationId: r.observationId || null,
                gaWeeks: r.gaWeeksRaw || '--',
                language: lang,
                rows: [
                    { key: 'wfa', value: ind.wfa?.value ?? '--', summary: fmt(ind.wfa) },
                    { key: 'hcfa', value: ind.hcfa?.value ?? '--', summary: fmt(ind.hcfa) },
                    { key: 'lhfa', value: ind.lhfa?.value ?? '--', summary: fmt(ind.lhfa) }
                ],
                attribution: t('fentonAttribution'),
                offlineNotice: r.status === 'offline' ? t('fentonOfflineNotice') : null,
                nutrition: null
            });
        }

        /**
         * Render accessible FR/EN/AR HTML summary and official chart action controls for Results/Charts tabs.
         */
        static renderSummaryHTML(result, t = k => k, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))) {
            const m = this.pdfModel(result, result?.language || 'fr', t);
            const rowsHtml = m.rows.map(r => `<div class="fenton-metric" data-metric="${esc(r.key)}"><strong>${esc(r.key.toUpperCase())}</strong>: <span>${esc(r.summary)}</span></div>`).join('');
            return `<section class="fenton-result" data-reference="FENTON2025" data-status="${esc(m.status)}"><p class="fenton-meta">${esc(m.referenceVersion)} · ${esc(m.fentonMode)} · API ${esc(m.apiVersion)}</p>${m.offlineNotice ? `<p class="fenton-offline">${esc(m.offlineNotice)}</p>` : rowsHtml}<p class="fenton-attribution">${esc(m.attribution)}</p></section>`;
        }

        static renderChartSectionHTML(result, t = k => k, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))) {
            const disabled = result?.status !== 'complete' ? ' disabled' : '';
            return `<div class="fenton-charts" data-reference="FENTON2025"><button type="button" data-action="fenton-chart" data-format="pdf"${disabled}>${esc(t('fentonChartPdf'))}</button><button type="button" data-action="fenton-chart" data-format="jpg"${disabled}>${esc(t('fentonChartJpg'))}</button><p class="fenton-attribution">${esc(t('fentonAttribution'))}</p></div>`;
        }

        /**
         * Serialize & validate Fenton records for personal history, encrypted backup (.zscore/.zscore.enc),
         * and collaborative transfer without ever triggering local WHO recalculation.
         */
        static backupSerialize(record) {
            if (!record || record.referenceFamily !== 'FENTON2025') fail('fentonBackupInvalid');
            return JSON.parse(JSON.stringify({
                schema: 'zscore-fenton-record-v1',
                observationId: record.observationId || null,
                visitId: record.visitId || null,
                referenceFamily: 'FENTON2025',
                referenceVersion: record.referenceVersion || 'Fenton 2025',
                fentonMode: record.fentonMode,
                apiVersion: record.apiVersion || null,
                appVersion: record.appVersion || null,
                source: 'fenton-official-api',
                status: record.status,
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
            if (!['growth', 'birthsize'].includes(raw.fentonMode)) fail('fentonBackupInvalid');
            if (!['complete', 'out_of_range', 'offline', 'uncertain', 'failed'].includes(raw.status)) fail('fentonBackupInvalid');
            return true;
        }
    }

    return FentonClient;
});
