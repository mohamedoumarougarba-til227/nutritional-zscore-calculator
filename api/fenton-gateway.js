'use strict';
/**
 * Z-Score Niger — Hardened Server-Side Fenton 2025 Gateway (Vercel Free-Tier Serverless Function).
 *
 * Security & abuse invariants (LOT 2 R0.186):
 * - Public gate CLOSED by default: returns HTTP 503 fentonDisabled unless BOTH
 *   process.env.FENTON_PUBLIC_ENABLED === 'true' AND process.env.FENTON_API_KEY are set.
 * - Preview isolation: when VERCEL_ENV === 'preview' (or FENTON_PREVIEW_TOKEN is configured),
 *   requires X-Fenton-Preview-Token verified via crypto.timingSafeEqual (fail-closed if missing).
 * - Strict Origin & Sec-Fetch-Site same-origin enforcement (blocks cross-site abuse).
 * - Multi-layer shared-quota protection: per-IP limit (4/min), global instance limit (8/min),
 *   in-flight concurrency cap (max 2), and upstream 429 60s circuit-breaker cooldown.
 * - Strict payload key allowlist & zero-PII enforcement via FentonWire.
 * - SSRF & redirect protection: redirect: 'error' on every upstream fetch, strict HTTPS origin,
 *   /temp/ path prefix & extension check without path traversal.
 * - Vercel Free Tier compliance (<= 4.5 MB): chart binaries capped at <= 3.5 MB and streamed
 *   directly as raw application/pdf or image/jpeg (no base64 +33% bloat).
 * - API key NEVER leaves the server, NEVER appears in responses, headers, or logs.
 */
const crypto = require('crypto');
const FentonWire = require('../src/js/services/fenton-wire.js');

const DEFAULT_BASE_URL = 'https://FentonGrowth.ca';
const MAX_BODY_BYTES = 950000;          // < 1 MB upstream & Vercel headroom
const MAX_CHART_BYTES = 3670016;        // 3.5 MB cap (safely under Vercel Free 4.5 MB limit)
const UPSTREAM_TIMEOUT_MS = 25000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_IP = 4;              // Conservative per-IP budget
const RATE_MAX_GLOBAL = 8;              // Protects shared ~10 req/min API key quota
const MAX_CONCURRENT = 2;               // Prevents thundering herd on shared key
const UPSTREAM_429_COOLDOWN_MS = 60000; // Circuit breaker after upstream 429

const ALLOWED_TOP_KEYS = new Set([
    'action', 'kind', 'mode', 'format', 'language',
    'sex', 'birthGestationalDays', 'observations', 'infants'
]);
const PII_TOP_KEYS = new Set([
    'name', 'fullname', 'birthdate', 'dob', 'title', 'number',
    'caseid', 'patientid', 'phone', 'email', 'address'
]);

function setSecurityHeaders(res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res, status, payload, extraHeaders = {}) {
    res.statusCode = status;
    setSecurityHeaders(res);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
    res.end(JSON.stringify(payload));
}

function sendBinary(res, status, buffer, { mimeType, filename, referenceVersion = 'Fenton 2025' }) {
    res.statusCode = status;
    setSecurityHeaders(res);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Fenton-Filename', filename);
    res.setHeader('X-Fenton-Reference', referenceVersion);
    res.setHeader('X-Fenton-Source', 'fenton-official-api');
    res.end(buffer);
}

function timingSafeMatch(provided, expected) {
    if (typeof provided !== 'string' || typeof expected !== 'string' || !provided || !expected) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function getHeader(req, name) {
    const headers = req?.headers;
    if (!headers) return '';
    const direct = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(direct)) return String(direct[0] || '');
    return direct === undefined || direct === null ? '' : String(direct);
}

function isOriginAllowed(req, env) {
    const secFetchSite = getHeader(req, 'sec-fetch-site').trim().toLowerCase();
    if (secFetchSite && !['same-origin', 'none'].includes(secFetchSite)) {
        return false;
    }
    const origin = getHeader(req, 'origin').trim();
    if (!origin) return true;
    let parsedOrigin;
    try {
        parsedOrigin = new URL(origin);
    } catch (_) {
        return false;
    }
    if (!['https:', 'http:'].includes(parsedOrigin.protocol)) return false;

    const configured = typeof env.FENTON_ALLOWED_ORIGINS === 'string'
        ? env.FENTON_ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
        : [];
    if (configured.length) {
        return configured.includes(parsedOrigin.origin);
    }

    const host = (getHeader(req, 'x-forwarded-host') || getHeader(req, 'host')).split(',')[0].trim().toLowerCase();
    if (!host) return false;
    return parsedOrigin.host.toLowerCase() === host;
}

function validateBaseUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL((rawUrl || DEFAULT_BASE_URL).replace(/\/+$/, ''));
    } catch (_) {
        return null;
    }
    const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
        return null;
    }
    return parsed;
}

function readJsonBody(req) {
    if (req.body && typeof req.body === 'object') {
        const size = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
        if (size > MAX_BODY_BYTES) {
            return Promise.reject(Object.assign(new Error('payloadTooLarge'), { status: 413, code: 'payloadTooLarge' }));
        }
        return Promise.resolve(req.body);
    }
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let settled = false;
        req.on('data', chunk => {
            if (settled) return;
            total += chunk.length;
            if (total > MAX_BODY_BYTES) {
                settled = true;
                reject(Object.assign(new Error('payloadTooLarge'), { status: 413, code: 'payloadTooLarge' }));
                if (typeof req.destroy === 'function') req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (settled) return;
            settled = true;
            try {
                const raw = Buffer.concat(chunks).toString('utf8');
                resolve(raw ? JSON.parse(raw) : {});
            } catch (_) {
                reject(Object.assign(new Error('invalidJson'), { status: 400, code: 'invalidJson' }));
            }
        });
        req.on('error', () => {
            if (settled) return;
            settled = true;
            reject(Object.assign(new Error('readError'), { status: 400, code: 'readError' }));
        });
    });
}

function createFentonGatewayHandler({
    fetchImpl = globalThis.fetch,
    env = process.env,
    now = () => Date.now(),
    limits = {}
} = {}) {
    const rateMaxPerIp = Number.isInteger(limits.rateMaxPerIp) ? limits.rateMaxPerIp : RATE_MAX_PER_IP;
    const rateMaxGlobal = Number.isInteger(limits.rateMaxGlobal) ? limits.rateMaxGlobal : RATE_MAX_GLOBAL;
    const maxConcurrent = Number.isInteger(limits.maxConcurrent) ? limits.maxConcurrent : MAX_CONCURRENT;
    const maxChartBytes = Number.isInteger(limits.maxChartBytes) ? limits.maxChartBytes : MAX_CHART_BYTES;
    const cooldownMs = Number.isInteger(limits.cooldownMs) ? limits.cooldownMs : UPSTREAM_429_COOLDOWN_MS;

    const rateBuckets = new Map();
    let globalTimestamps = [];
    let activeRequests = 0;
    let upstreamCooldownUntil = 0;

    function pruneWindow(list, t) {
        return list.filter(ts => t - ts < RATE_WINDOW_MS);
    }

    function checkAndConsumeQuota(ip) {
        const t = now();
        if (t < upstreamCooldownUntil) {
            return { allowed: false, code: 'upstreamCooldown', retryAfter: Math.max(1, Math.ceil((upstreamCooldownUntil - t) / 1000)) };
        }
        globalTimestamps = pruneWindow(globalTimestamps, t);
        if (globalTimestamps.length >= rateMaxGlobal) {
            const retryAfter = Math.max(1, Math.ceil((RATE_WINDOW_MS - (t - globalTimestamps[0])) / 1000));
            return { allowed: false, code: 'globalRateLimited', retryAfter };
        }
        const key = String(ip || 'unknown').slice(0, 64);
        const list = pruneWindow(rateBuckets.get(key) || [], t);
        if (list.length >= rateMaxPerIp) {
            const retryAfter = Math.max(1, Math.ceil((RATE_WINDOW_MS - (t - list[0])) / 1000));
            return { allowed: false, code: 'rateLimited', retryAfter };
        }
        list.push(t);
        rateBuckets.set(key, list);
        globalTimestamps.push(t);
        if (rateBuckets.size > 2000) {
            for (const [k, v] of rateBuckets) {
                if (!v.some(ts => t - ts < RATE_WINDOW_MS)) rateBuckets.delete(k);
            }
        }
        return { allowed: true };
    }

    return async function handler(req, res) {
        if (req.method !== 'POST') {
            return sendJson(res, 405, { ok: false, error: 'methodNotAllowed' }, { Allow: 'POST' });
        }

        // 1. Hard server-side gate: closed until explicitly enabled + key provisioned
        const enabled = env.FENTON_PUBLIC_ENABLED === 'true';
        const apiKey = typeof env.FENTON_API_KEY === 'string' ? env.FENTON_API_KEY.trim() : '';
        if (!enabled || !apiKey) {
            return sendJson(res, 503, { ok: false, error: 'fentonDisabled' });
        }

        // 2. Preview isolation: private synthetic testing only via X-Fenton-Preview-Token
        const isPreview = env.VERCEL_ENV === 'preview';
        const previewToken = typeof env.FENTON_PREVIEW_TOKEN === 'string' ? env.FENTON_PREVIEW_TOKEN.trim() : '';
        if (isPreview && !previewToken) {
            return sendJson(res, 503, { ok: false, error: 'fentonPreviewTokenMissing' });
        }
        if (previewToken) {
            const provided = getHeader(req, 'x-fenton-preview-token').trim();
            if (!timingSafeMatch(provided, previewToken)) {
                return sendJson(res, 403, { ok: false, error: 'previewUnauthorized' });
            }
        }

        // 3. Strict same-origin / Sec-Fetch-Site enforcement
        if (!isOriginAllowed(req, env)) {
            return sendJson(res, 403, { ok: false, error: 'crossOriginForbidden' });
        }

        // 4. Content-Type check when header is present
        const contentType = getHeader(req, 'content-type').toLowerCase();
        if (contentType && !contentType.includes('application/json')) {
            return sendJson(res, 415, { ok: false, error: 'unsupportedMediaType' });
        }

        // 5. Concurrency & shared-quota protection
        if (activeRequests >= maxConcurrent) {
            return sendJson(res, 429, { ok: false, error: 'busyRetryLater' }, { 'Retry-After': '3' });
        }

        const clientIp = getHeader(req, 'x-forwarded-for').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
        const quota = checkAndConsumeQuota(clientIp);
        if (!quota.allowed) {
            return sendJson(res, 429, { ok: false, error: quota.code }, { 'Retry-After': String(quota.retryAfter) });
        }

        let body;
        try {
            body = await readJsonBody(req);
        } catch (err) {
            return sendJson(res, err.status || 400, { ok: false, error: err.code || 'invalidRequest' });
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return sendJson(res, 400, { ok: false, error: 'invalidRequest' });
        }
        for (const k of Object.keys(body)) {
            if (PII_TOP_KEYS.has(k.toLowerCase())) {
                return sendJson(res, 400, { ok: false, error: 'fentonPiiRejected' });
            }
            if (!ALLOWED_TOP_KEYS.has(k)) {
                return sendJson(res, 400, { ok: false, error: 'invalidField' });
            }
        }

        const action = body.action;
        if (!['calculate', 'chart'].includes(action)) {
            return sendJson(res, 400, { ok: false, error: 'invalidAction' });
        }

        // 6. Build official CSV strictly from validated structured payload (zero arbitrary PII pass-through)
        let csvText;
        let normMode;
        try {
            normMode = body.mode === 'birthsize' || body.mode === 'fenton-birthsize' ? 'birthsize' : 'growth';
            if (body.kind === 'bulk') {
                if (action === 'chart') {
                    return sendJson(res, 400, { ok: false, error: 'chartBulkNotSupported' });
                }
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

        const baseUrlObj = validateBaseUrl(env.FENTON_API_BASE_URL || DEFAULT_BASE_URL);
        if (!baseUrlObj) {
            return sendJson(res, 500, { ok: false, error: 'invalidUpstreamConfig' });
        }
        const baseUrl = baseUrlObj.origin;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
        activeRequests++;

        try {
            if (action === 'calculate') {
                const fd = new FormData();
                fd.append('file', new Blob([csvText], { type: 'text/csv' }), 'zscore_fenton.csv');
                const upstream = await fetchImpl(`${baseUrl}/api/Fenton/ClientDownloadCsv`, {
                    method: 'POST',
                    headers: { 'X-API-Key': apiKey },
                    body: fd,
                    redirect: 'error',
                    signal: controller.signal
                });
                if (upstream.status === 429) {
                    upstreamCooldownUntil = now() + cooldownMs;
                    return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' }, { 'Retry-After': String(Math.ceil(cooldownMs / 1000)) });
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
                redirect: 'error',
                signal: controller.signal
            });
            if (upstream.status === 429) {
                upstreamCooldownUntil = now() + cooldownMs;
                return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' }, { 'Retry-After': String(Math.ceil(cooldownMs / 1000)) });
            }
            if (!upstream.ok) {
                return sendJson(res, 502, { ok: false, error: 'upstreamError', upstreamStatus: upstream.status });
            }
            const meta = await upstream.json();
            if (!meta?.ok || typeof meta.contentUrl !== 'string') {
                return sendJson(res, 502, { ok: false, error: 'chartGenerationFailed' });
            }

            // Enforce strict upstream origin + /temp/ path prefix + no traversal + expected extension (SSRF guard)
            let resolved;
            try {
                resolved = new URL(meta.contentUrl, `${baseUrl}/`);
            } catch (_) {
                return sendJson(res, 502, { ok: false, error: 'invalidUpstreamChartOrigin' });
            }
            if (resolved.origin !== baseUrlObj.origin || resolved.protocol !== baseUrlObj.protocol) {
                return sendJson(res, 502, { ok: false, error: 'invalidUpstreamChartOrigin' });
            }
            const lowerPath = resolved.pathname.toLowerCase();
            if (
                !lowerPath.startsWith('/temp/') ||
                lowerPath.includes('..') ||
                lowerPath.includes('%2e') ||
                (runMode === 'pdf' && !lowerPath.endsWith('.pdf')) ||
                (runMode === 'jpg' && !/\.(?:jpe?g)$/.test(lowerPath))
            ) {
                return sendJson(res, 502, { ok: false, error: 'invalidUpstreamChartPath' });
            }

            const fileRes = await fetchImpl(resolved.toString(), {
                method: 'GET',
                redirect: 'error',
                signal: controller.signal
            });
            if (!fileRes.ok) {
                return sendJson(res, 502, { ok: false, error: 'chartDownloadFailed' });
            }
            const declaredLen = Number(fileRes.headers?.get?.('content-length') || 0);
            if (Number.isFinite(declaredLen) && declaredLen > maxChartBytes) {
                return sendJson(res, 502, { ok: false, error: 'chartSizeInvalid' });
            }
            const buf = Buffer.from(await fileRes.arrayBuffer());
            if (!buf.length || buf.length > maxChartBytes) {
                return sendJson(res, 502, { ok: false, error: 'chartSizeInvalid' });
            }
            const isPdf = buf.subarray(0, 5).toString('latin1') === '%PDF-';
            const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
            if ((runMode === 'pdf' && !isPdf) || (runMode === 'jpg' && !isJpg)) {
                return sendJson(res, 502, { ok: false, error: 'chartFormatMismatch' });
            }
            const safeName = String(meta.filename || `fenton-2025-chart.${runMode}`).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
            return sendBinary(res, 200, buf, {
                mimeType: runMode === 'pdf' ? 'application/pdf' : 'image/jpeg',
                filename: safeName,
                referenceVersion: 'Fenton 2025'
            });
        } catch (err) {
            if (err?.name === 'AbortError') {
                return sendJson(res, 504, { ok: false, error: 'upstreamTimeout' });
            }
            return sendJson(res, 502, { ok: false, error: 'upstreamUnavailable' });
        } finally {
            activeRequests = Math.max(0, activeRequests - 1);
            clearTimeout(timer);
        }
    };
}

const defaultHandler = createFentonGatewayHandler();
module.exports = defaultHandler;
module.exports.createFentonGatewayHandler = createFentonGatewayHandler;
module.exports.MAX_CHART_BYTES = MAX_CHART_BYTES;
module.exports.MAX_BODY_BYTES = MAX_BODY_BYTES;
