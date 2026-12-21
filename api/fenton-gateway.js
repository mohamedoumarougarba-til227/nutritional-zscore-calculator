'use strict';
/**
 * Z-Score Niger — Secure Server-Side Fenton 2025 Gateway (Vercel Serverless Function).
 *
 * Security invariants:
 * - Public gate CLOSED by default: returns HTTP 503 fentonDisabled unless BOTH
 *   process.env.FENTON_PUBLIC_ENABLED === 'true' AND process.env.FENTON_API_KEY are set.
 * - API key NEVER leaves the server, NEVER appears in responses, headers, or logs.
 * - Zero patient names or dates of birth are forwarded to FentonGrowth.ca.
 * - Chart binaries (PDF/JPG) are fetched server-side within the 1h window, validated
 *   for magic bytes & size cap (<= 10 MB), and returned with Cache-Control: no-store
 *   without exposing upstream /temp/ URLs.
 */
const FentonWire = require('../src/js/services/fenton-wire.js');

const DEFAULT_BASE_URL = 'https://FentonGrowth.ca';
const MAX_BODY_BYTES = 1048576; // 1 MB upstream limit
const MAX_CHART_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const UPSTREAM_TIMEOUT_MS = 25000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_IP = 8; // Stay safely under upstream ~10 req/min limit

function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
    if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', chunk => {
            total += chunk.length;
            if (total > MAX_BODY_BYTES) {
                reject(Object.assign(new Error('payloadTooLarge'), { status: 413, code: 'payloadTooLarge' }));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            try {
                const raw = Buffer.concat(chunks).toString('utf8');
                resolve(raw ? JSON.parse(raw) : {});
            } catch (_) {
                reject(Object.assign(new Error('invalidJson'), { status: 400, code: 'invalidJson' }));
            }
        });
        req.on('error', () => reject(Object.assign(new Error('readError'), { status: 400, code: 'readError' })));
    });
}

function createFentonGatewayHandler({ fetchImpl = globalThis.fetch, env = process.env, now = () => Date.now() } = {}) {
    const rateBuckets = new Map();

    function checkRateLimit(ip) {
        const t = now();
        const key = String(ip || 'unknown').slice(0, 64);
        const list = (rateBuckets.get(key) || []).filter(ts => t - ts < RATE_WINDOW_MS);
        if (list.length >= RATE_MAX_PER_IP) return false;
        list.push(t);
        rateBuckets.set(key, list);
        if (rateBuckets.size > 2000) {
            for (const [k, v] of rateBuckets) {
                if (!v.some(ts => t - ts < RATE_WINDOW_MS)) rateBuckets.delete(k);
            }
        }
        return true;
    }

    return async function handler(req, res) {
        if (req.method !== 'POST') {
            return sendJson(res, 405, { ok: false, error: 'methodNotAllowed' });
        }

        // Hard server-side gate: closed until explicitly enabled + key provisioned
        const enabled = env.FENTON_PUBLIC_ENABLED === 'true';
        const apiKey = typeof env.FENTON_API_KEY === 'string' ? env.FENTON_API_KEY.trim() : '';
        if (!enabled || !apiKey) {
            return sendJson(res, 503, { ok: false, error: 'fentonDisabled' });
        }

        const clientIp = (req.headers?.['x-forwarded-for'] || '').toString().split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
        if (!checkRateLimit(clientIp)) {
            return sendJson(res, 429, { ok: false, error: 'rateLimited' });
        }

        let body;
        try {
            body = await readJsonBody(req);
        } catch (err) {
            return sendJson(res, err.status || 400, { ok: false, error: err.code || 'invalidRequest' });
        }

        const action = body?.action;
        if (!['calculate', 'chart'].includes(action)) {
            return sendJson(res, 400, { ok: false, error: 'invalidAction' });
        }

        // Build official CSV strictly from validated structured payload (zero arbitrary PII pass-through)
        let csvText;
        let normMode;
        try {
            normMode = body.mode === 'birthsize' || body.mode === 'fenton-birthsize' ? 'birthsize' : 'growth';
            if (body.kind === 'bulk') {
                const packets = FentonWire.serializeBulkPackets({
                    mode: normMode,
                    language: body.language || 'en',
                    infants: body.infants
                });
                if (packets.length !== 1) {
                    return sendJson(res, 413, { ok: false, error: 'packetSplitRequired' });
                }
                csvText = packets[0].csv;
            } else {
                csvText = FentonWire.serializeSingleCsv({
                    mode: normMode,
                    sex: body.sex,
                    birthGestationalDays: body.birthGestationalDays,
                    language: body.language || 'en',
                    observations: body.observations
                });
            }
        } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.code || 'invalidInput' });
        }

        const baseUrl = (env.FENTON_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

        try {
            if (action === 'calculate') {
                const fd = new FormData();
                fd.append('file', new Blob([csvText], { type: 'text/csv' }), 'zscore_fenton.csv');
                const upstream = await fetchImpl(`${baseUrl}/api/Fenton/ClientDownloadCsv`, {
                    method: 'POST',
                    headers: { 'X-API-Key': apiKey },
                    body: fd,
                    signal: controller.signal
                });
                if (upstream.status === 429) {
                    return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' });
                }
                if (!upstream.ok) {
                    return sendJson(res, 502, { ok: false, error: 'upstreamError', upstreamStatus: upstream.status });
                }
                const rawCsv = await upstream.text();
                const parsed = FentonWire.parseOfficialCsv(rawCsv);
                return sendJson(res, 200, {
                    ok: true,
                    source: 'fenton-official-api',
                    referenceVersion: 'Fenton 2025',
                    mode: normMode,
                    parsed
                });
            }

            // action === 'chart'
            const runMode = body.format === 'jpg' ? 'jpg' : 'pdf';
            const fd = new FormData();
            fd.append('file', new Blob([csvText], { type: 'text/csv' }), 'zscore_fenton.csv');
            fd.append('runMode', runMode);
            const upstream = await fetchImpl(`${baseUrl}/api/Fenton/ClientPlotPoints`, {
                method: 'POST',
                headers: { 'X-API-Key': apiKey },
                body: fd,
                signal: controller.signal
            });
            if (upstream.status === 429) {
                return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' });
            }
            if (!upstream.ok) {
                return sendJson(res, 502, { ok: false, error: 'upstreamError', upstreamStatus: upstream.status });
            }
            const meta = await upstream.json();
            if (!meta?.ok || typeof meta.contentUrl !== 'string') {
                return sendJson(res, 502, { ok: false, error: 'chartGenerationFailed' });
            }

            // Enforce same upstream origin for contentUrl fetch (SSRF guard)
            const resolved = new URL(meta.contentUrl, `${baseUrl}/`);
            const allowedOrigin = new URL(baseUrl).origin;
            if (resolved.origin !== allowedOrigin) {
                return sendJson(res, 502, { ok: false, error: 'invalidUpstreamChartOrigin' });
            }
            const fileRes = await fetchImpl(resolved.toString(), { method: 'GET', signal: controller.signal });
            if (!fileRes.ok) {
                return sendJson(res, 502, { ok: false, error: 'chartDownloadFailed' });
            }
            const buf = Buffer.from(await fileRes.arrayBuffer());
            if (!buf.length || buf.length > MAX_CHART_BYTES) {
                return sendJson(res, 502, { ok: false, error: 'chartSizeInvalid' });
            }
            const isPdf = buf.subarray(0, 5).toString('latin1') === '%PDF-';
            const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
            if ((runMode === 'pdf' && !isPdf) || (runMode === 'jpg' && !isJpg)) {
                return sendJson(res, 502, { ok: false, error: 'chartFormatMismatch' });
            }
            const safeName = String(meta.filename || `fenton-2025-chart.${runMode}`).replace(/[^A-Za-z0-9._-]/g, '_');
            return sendJson(res, 200, {
                ok: true,
                source: 'fenton-official-api',
                referenceVersion: 'Fenton 2025',
                format: runMode,
                mimeType: runMode === 'pdf' ? 'application/pdf' : 'image/jpeg',
                filename: safeName,
                bytes: buf.length,
                dataBase64: buf.toString('base64')
            });
        } catch (err) {
            if (err?.name === 'AbortError') {
                return sendJson(res, 504, { ok: false, error: 'upstreamTimeout' });
            }
            return sendJson(res, 502, { ok: false, error: 'upstreamUnavailable' });
        } finally {
            clearTimeout(timer);
        }
    };
}

const defaultHandler = createFentonGatewayHandler();
module.exports = defaultHandler;
module.exports.createFentonGatewayHandler = createFentonGatewayHandler;
