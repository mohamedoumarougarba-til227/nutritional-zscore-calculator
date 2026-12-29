'use strict';
/**
 * Z-Score Niger — Hardened Server-Side Fenton 2025 Gateway (Vercel Free-Tier Serverless Function).
 *
 * Security, abuse & cross-instance invariants (LOT 2 R0.186 + LOT 3 R0.187):
 * - Public gate CLOSED by default: returns HTTP 503 fentonDisabled unless BOTH
 *   process.env.FENTON_PUBLIC_ENABLED === 'true' AND process.env.FENTON_API_KEY are set.
 * - Preview isolation: when VERCEL_ENV === 'preview' (or FENTON_PREVIEW_TOKEN is configured),
 *   requires X-Fenton-Preview-Token verified via crypto.timingSafeEqual (fail-closed if missing).
 * - Cross-instance serverless quota & circuit-breaker:
 *   * Supports Upstash Redis / Vercel KV REST API (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *     or KV_REST_API_URL + KV_REST_API_TOKEN) via atomic Lua EVAL (zero external npm packages).
 *   * Enforces global limit (8/min), per-IP limit (4/min, SHA-256 hashed IP), concurrency cap (max 2,
 *     30s TTL lease), and upstream 429 60s circuit-breaker cooldown across ALL serverless instances.
 *   * Production FAIL-CLOSED guard: if VERCEL_ENV === 'production' and FENTON_PUBLIC_ENABLED === 'true'
 *     without a distributed store (unless FENTON_ALLOW_INMEMORY_QUOTA === 'true'), returns
 *     HTTP 503 fentonDistributedQuotaRequired.
 * - Strict Origin & Sec-Fetch-Site same-origin enforcement (blocks cross-site abuse).
 * - Strict payload key allowlist & zero-PII enforcement via FentonWire.
 * - SSRF & redirect protection: redirect: 'error' on every upstream fetch, strict HTTPS origin,
 *   /temp/ path prefix & extension check without path traversal.
 * - Upstream 401/403 mapped to 502 upstreamAuthError (zero key/header echo); malformed upstream
 *   CSV/JSON mapped to 502 upstreamInvalidResponse.
 * - Vercel Free Tier compliance (<= 4.5 MB): chart binaries capped at <= 3.5 MB and streamed
 *   directly as raw application/pdf or image/jpeg (no base64 +33% bloat).
 */
const crypto = require('crypto');
const FentonWire = require('../src/js/services/fenton-wire.js');

const DEFAULT_BASE_URL = 'https://FentonGrowth.ca';
const MAX_BODY_BYTES = 950000;          // < 1 MB upstream & Vercel headroom
const MAX_UPSTREAM_CSV_BYTES = 2097152; // 2 MB cap on upstream CSV text
const MAX_UPSTREAM_JSON_BYTES = 65536;  // 64 KB cap on chart metadata JSON
const MAX_CHART_BYTES = 3670016;        // 3.5 MB cap (safely under Vercel Free 4.5 MB limit)
const UPSTREAM_TIMEOUT_MS = 25000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_IP = 4;              // Conservative per-IP budget
const RATE_MAX_GLOBAL = 8;              // Protects shared ~10 req/min API key quota
const MAX_CONCURRENT = 2;               // Prevents thundering herd on shared key
const MAX_DAILY_GLOBAL = 500;           // Preventive daily cap for authorized upstream Fenton calls
const MAX_DAILY_REDIS_CMDS = 5000;      // Preventive soft budget guard for Redis EVAL calls (NOT an absolute cold-flood cap)
const CONCURRENCY_LEASE_MS = 30000;     // Auto-expiring individual lease in distributed store
const UPSTREAM_429_COOLDOWN_MS = 60000; // Circuit breaker after upstream 429
const DAILY_WINDOW_SEC = 86400;
const MAX_LOCAL_IP_CACHE = 500;         // Hard memory bound for warm-instance IP pre-filter/denial maps
const COOLDOWN_RETRY_DELAY_MS = 150;    // Single fast retry if Redis cooldown SET fails

const ALLOWED_TOP_KEYS = new Set([
    'action', 'kind', 'mode', 'format', 'language',
    'sex', 'birthGestationalDays', 'observations', 'infants'
]);
const PII_TOP_KEYS = new Set([
    'name', 'fullname', 'birthdate', 'dob', 'title', 'number',
    'caseid', 'patientid', 'phone', 'email', 'address'
]);

// Atomic sliding-window quota, individual concurrency lease, daily upstream cap & soft Redis EVAL budget guard.
// IMPORTANT: Redis counts this EVAL command itself even when returning DENY; warm-instance caches in the handler
// absorb repeated refusals with 0 Redis commands, while cold-instance distributed floods remain bounded only at the edge.
const UPSTASH_ACQUIRE_LUA = `
local cdKey, concKey, globalKey, ipKey, dailyKey, redisDailyKey = KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6]
local maxConc = tonumber(ARGV[1])
local maxGlobal = tonumber(ARGV[2])
local maxIp = tonumber(ARGV[3])
local windowMs = tonumber(ARGV[4])
local leaseMs = tonumber(ARGV[5])
local maxDaily = tonumber(ARGV[6])
local maxRedisDaily = tonumber(ARGV[7])
local reqId = ARGV[8]

if redis.replicate_commands then
  pcall(redis.replicate_commands)
end

if maxRedisDaily and maxRedisDaily > 0 then
  local curRedis = redis.call('INCR', redisDailyKey)
  if curRedis == 1 then redis.call('EXPIRE', redisDailyKey, 86400) end
  if curRedis > maxRedisDaily then
    local rTtl = tonumber(redis.call('TTL', redisDailyKey) or '3600')
    return {'DENY', 'redisBudgetExceeded', math.max(60, rTtl)}
  end
end

local t = redis.call('TIME')
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local cdTtl = redis.call('PTTL', cdKey)
if cdTtl and cdTtl > 0 then
  return {'DENY', 'upstreamCooldown', math.max(1, math.ceil(cdTtl / 1000))}
end

redis.call('ZREMRANGEBYSCORE', concKey, '-inf', nowMs)
local curConc = tonumber(redis.call('ZCARD', concKey) or '0')
if curConc >= maxConc then
  return {'DENY', 'busyRetryLater', 3}
end

if maxDaily and maxDaily > 0 then
  local curDaily = tonumber(redis.call('GET', dailyKey) or '0')
  if curDaily >= maxDaily then
    local dTtl = tonumber(redis.call('TTL', dailyKey) or '3600')
    return {'DENY', 'dailyQuotaExceeded', math.max(60, dTtl)}
  end
end

local winStart = nowMs - windowMs
redis.call('ZREMRANGEBYSCORE', globalKey, '-inf', winStart)
local curGlobal = tonumber(redis.call('ZCARD', globalKey) or '0')
if curGlobal >= maxGlobal then
  local oldest = redis.call('ZRANGE', globalKey, 0, 0, 'WITHSCORES')
  local waitMs = windowMs
  if oldest and oldest[2] then
    waitMs = math.max(1000, windowMs - (nowMs - tonumber(oldest[2])))
  end
  return {'DENY', 'globalRateLimited', math.max(1, math.ceil(waitMs / 1000))}
end

redis.call('ZREMRANGEBYSCORE', ipKey, '-inf', winStart)
local curIp = tonumber(redis.call('ZCARD', ipKey) or '0')
if curIp >= maxIp then
  local oldest = redis.call('ZRANGE', ipKey, 0, 0, 'WITHSCORES')
  local waitMs = windowMs
  if oldest and oldest[2] then
    waitMs = math.max(1000, windowMs - (nowMs - tonumber(oldest[2])))
  end
  return {'DENY', 'rateLimited', math.max(1, math.ceil(waitMs / 1000))}
end

redis.call('ZADD', globalKey, nowMs, reqId)
redis.call('PEXPIRE', globalKey, windowMs + 2000)
redis.call('ZADD', ipKey, nowMs, reqId)
redis.call('PEXPIRE', ipKey, windowMs + 2000)
redis.call('ZADD', concKey, nowMs + leaseMs, reqId)
redis.call('PEXPIRE', concKey, leaseMs + 5000)
if maxDaily and maxDaily > 0 then
  local newDaily = redis.call('INCR', dailyKey)
  if newDaily == 1 then redis.call('EXPIRE', dailyKey, 86400) end
end
return {'ALLOW', 'ok', 0}
`;

// Atomic monotonic cooldown setter: a concurrent or delayed shorter write can NEVER shorten
// an already-longer distributed cooldown TTL.
const UPSTASH_SET_COOLDOWN_LUA = `
local cdKey = KEYS[1]
local newMs = tonumber(ARGV[1])
if not newMs or newMs <= 0 then return {0, 0} end
local curTtl = tonumber(redis.call('PTTL', cdKey) or '-1')
if curTtl < newMs then
  redis.call('SET', cdKey, '1', 'PX', newMs)
  return {1, newMs}
end
return {0, curTtl}
`;

function hashIp(ip) {
    return crypto.createHash('sha256').update(String(ip || 'unknown').slice(0, 128)).digest('hex').slice(0, 24);
}

function makeLeaseId() {
    return crypto.randomBytes(12).toString('hex');
}

function resolveClientIp(req) {
    const vercelFwd = getHeader(req, 'x-vercel-forwarded-for').split(',')[0].trim();
    if (vercelFwd) return vercelFwd;
    const realIp = getHeader(req, 'x-real-ip').trim();
    if (realIp) return realIp;
    const xff = getHeader(req, 'x-forwarded-for').split(',').map(s => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
    return req.socket?.remoteAddress || 'unknown';
}

function resolveRedisPrefix(env) {
    const explicit = typeof env?.FENTON_REDIS_PREFIX === 'string' ? env.FENTON_REDIS_PREFIX.trim() : '';
    if (explicit && /^[A-Za-z0-9:_-]{3,64}$/.test(explicit)) return explicit;
    if (env?.VERCEL_ENV === 'production') return 'zscore:fenton:prod:v2';
    if (env?.VERCEL_ENV === 'preview') return 'zscore:fenton:preview:v2';
    return 'zscore:fenton:dev:v2';
}

function createMemoryStore() {
    const rateBuckets = new Map();
    let globalTimestamps = [];
    const activeLeases = new Map(); // leaseId -> expiresAtMs
    let dailyTimestamps = [];
    let upstreamCooldownUntil = 0;

    function pruneWindow(list, t, windowMs) {
        return list.filter(ts => t - ts < windowMs);
    }
    function pruneLeases(t) {
        for (const [id, exp] of activeLeases) {
            if (exp <= t) activeLeases.delete(id);
        }
    }

    return {
        scope: 'instance-memory',
        async acquire(ip, t, { rateMaxPerIp, rateMaxGlobal, maxConcurrent, maxDaily = MAX_DAILY_GLOBAL, windowMs, leaseMs = CONCURRENCY_LEASE_MS }) {
            pruneLeases(t);
            if (t < upstreamCooldownUntil) {
                return { allowed: false, code: 'upstreamCooldown', retryAfter: Math.max(1, Math.ceil((upstreamCooldownUntil - t) / 1000)) };
            }
            if (activeLeases.size >= maxConcurrent) {
                return { allowed: false, code: 'busyRetryLater', retryAfter: 3 };
            }
            dailyTimestamps = pruneWindow(dailyTimestamps, t, DAILY_WINDOW_SEC * 1000);
            if (maxDaily > 0 && dailyTimestamps.length >= maxDaily) {
                return { allowed: false, code: 'dailyQuotaExceeded', retryAfter: 3600 };
            }
            globalTimestamps = pruneWindow(globalTimestamps, t, windowMs);
            if (globalTimestamps.length >= rateMaxGlobal) {
                const retryAfter = Math.max(1, Math.ceil((windowMs - (t - globalTimestamps[0])) / 1000));
                return { allowed: false, code: 'globalRateLimited', retryAfter };
            }
            const key = hashIp(ip);
            const list = pruneWindow(rateBuckets.get(key) || [], t, windowMs);
            if (list.length >= rateMaxPerIp) {
                const retryAfter = Math.max(1, Math.ceil((windowMs - (t - list[0])) / 1000));
                return { allowed: false, code: 'rateLimited', retryAfter };
            }
            const leaseId = makeLeaseId();
            list.push(t);
            rateBuckets.set(key, list);
            globalTimestamps.push(t);
            dailyTimestamps.push(t);
            activeLeases.set(leaseId, t + leaseMs);
            if (rateBuckets.size > 2000) {
                for (const [k, v] of rateBuckets) {
                    if (!v.some(ts => t - ts < windowMs)) rateBuckets.delete(k);
                }
            }
            return { allowed: true, leaseId };
        },
        async release(leaseId) {
            if (leaseId) activeLeases.delete(leaseId);
        },
        async setCooldown(t, cooldownMs) {
            const target = t + cooldownMs;
            const applied = target > upstreamCooldownUntil;
            upstreamCooldownUntil = Math.max(upstreamCooldownUntil, target);
            return { ok: true, applied, ttlMs: Math.max(0, upstreamCooldownUntil - t) };
        }
    };
}

function resolveSharedRedisPrefix(env) {
    const explicit = typeof env?.FENTON_REDIS_SHARED_PREFIX === 'string' ? env.FENTON_REDIS_SHARED_PREFIX.trim() : '';
    if (explicit && /^[A-Za-z0-9:_-]{3,64}$/.test(explicit)) return explicit;
    return 'zscore:fenton:shared:v2';
}

function makeServerOpaqueId(index) {
    return `G${String(index + 1).padStart(4, '0')}`;
}

const VALID_REQUEST_MODES = new Set(['growth', 'Growth', 'fenton-growth', 'birthsize', 'BirthSize', 'Birthsize', 'fenton-birthsize']);
const REDIS_FAILURE_BACKOFF_MS = 5000;

function sleepMs(ms) {
    if (!ms || ms <= 0) return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, ms));
}

function createUpstashRestStore({ url, token, fetchImpl = globalThis.fetch, keyPrefix = 'zscore:fenton:v2', sharedPrefix = null, cooldownRetryDelayMs = COOLDOWN_RETRY_DELAY_MS } = {}) {
    const endpoint = String(url || '').replace(/\/+$/, '');
    const authToken = String(token || '').trim();
    if (!endpoint || !authToken) throw new Error('upstashConfigInvalid');
    const coordPrefix = sharedPrefix || keyPrefix;

    async function redisCommand(args) {
        const res = await fetchImpl(endpoint, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${authToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(args),
            redirect: 'error',
            signal: AbortSignal.timeout(4000)
        });
        if (!res.ok) throw Object.assign(new Error('fentonQuotaStoreUnavailable'), { code: 'fentonQuotaStoreUnavailable' });
        const data = await res.json();
        if (data?.error) throw Object.assign(new Error('fentonQuotaStoreUnavailable'), { code: 'fentonQuotaStoreUnavailable' });
        return data?.result;
    }

    // Shared API-key coordination keys across Preview & Production; IP buckets stay env-isolated.
    const cdKey = `${coordPrefix}:cooldown`;
    const concKey = `${coordPrefix}:conc`;
    const globalKey = `${coordPrefix}:global`;
    const dailyKey = `${coordPrefix}:daily`;
    const redisDailyKey = `${coordPrefix}:redis_daily`;

    return {
        scope: 'distributed',
        keyPrefix,
        sharedPrefix: coordPrefix,
        async acquire(ip, _t, { rateMaxPerIp, rateMaxGlobal, maxConcurrent, maxDaily = MAX_DAILY_GLOBAL, maxRedisDaily = MAX_DAILY_REDIS_CMDS, windowMs, leaseMs = CONCURRENCY_LEASE_MS }) {
            const ipKey = `${keyPrefix}:ip:${hashIp(ip)}`;
            const leaseId = makeLeaseId();
            const result = await redisCommand([
                'EVAL', UPSTASH_ACQUIRE_LUA, '6',
                cdKey, concKey, globalKey, ipKey, dailyKey, redisDailyKey,
                String(maxConcurrent), String(rateMaxGlobal), String(rateMaxPerIp),
                String(windowMs), String(leaseMs), String(maxDaily), String(maxRedisDaily), leaseId
            ]);
            if (!Array.isArray(result) || result.length < 3) {
                throw Object.assign(new Error('fentonQuotaStoreUnavailable'), { code: 'fentonQuotaStoreUnavailable' });
            }
            if (result[0] === 'ALLOW') return { allowed: true, leaseId };
            return { allowed: false, code: String(result[1] || 'rateLimited'), retryAfter: Math.max(1, Number(result[2]) || 3) };
        },
        async release(leaseId) {
            if (!leaseId) return;
            try {
                // Idempotent individual lease release: removes ONLY this request's leaseId
                await redisCommand(['ZREM', concKey, String(leaseId)]);
            } catch (_) {
                // Lease score TTL guarantees eventual expiry even on transient network drop.
            }
        },
        async setCooldown(_t, cooldownMs) {
            const ms = Math.max(1000, Math.round(Number(cooldownMs) || UPSTREAM_429_COOLDOWN_MS));
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    const out = await redisCommand(['EVAL', UPSTASH_SET_COOLDOWN_LUA, '1', cdKey, String(ms)]);
                    const applied = Array.isArray(out) ? Number(out[0]) === 1 : true;
                    const ttlMs = Array.isArray(out) ? Number(out[1]) || ms : ms;
                    return { ok: true, applied, ttlMs };
                } catch (_) {
                    if (attempt === 0) await sleepMs(cooldownRetryDelayMs);
                }
            }
            return { ok: false, applied: false, ttlMs: ms };
        }
    };
}

async function readBoundedBytes(response, maxBytes, signal) {
    const declaredLen = Number(response?.headers?.get?.('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
        try { await response?.body?.cancel?.(); } catch (_) {}
        throw Object.assign(new Error('upstreamResponseTooLarge'), { code: 'upstreamResponseTooLarge' });
    }
    if (response?.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks = [];
        let total = 0;
        const onAbort = () => { try { reader.cancel(); } catch (_) {} };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        try {
            while (true) {
                if (signal?.aborted) {
                    const err = new Error('upstreamTimeout');
                    err.name = 'AbortError';
                    throw err;
                }
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = Buffer.from(value);
                total += chunk.length;
                if (total > maxBytes) {
                    try { await reader.cancel(); } catch (_) {}
                    throw Object.assign(new Error('upstreamResponseTooLarge'), { code: 'upstreamResponseTooLarge' });
                }
                chunks.push(chunk);
            }
        } finally {
            if (signal) signal.removeEventListener('abort', onAbort);
        }
        return Buffer.concat(chunks, total);
    }
    if (typeof response?.arrayBuffer === 'function') {
        const buf = Buffer.from(await response.arrayBuffer());
        if (buf.length > maxBytes) throw Object.assign(new Error('upstreamResponseTooLarge'), { code: 'upstreamResponseTooLarge' });
        return buf;
    }
    if (typeof response?.text === 'function') {
        const text = await response.text();
        const buf = Buffer.from(text, 'utf8');
        if (buf.length > maxBytes) throw Object.assign(new Error('upstreamResponseTooLarge'), { code: 'upstreamResponseTooLarge' });
        return buf;
    }
    throw Object.assign(new Error('upstreamInvalidResponse'), { code: 'upstreamInvalidResponse' });
}

function isValidPdfBuffer(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 32) return false;
    const head = buf.subarray(0, 7).toString('latin1');
    if (!/^%PDF-[12]\./.test(head)) return false;
    const tail = buf.subarray(Math.max(0, buf.length - 1024)).toString('latin1');
    if (!tail.includes('%%EOF')) return false;
    const body = buf.toString('latin1');
    const hasStructure = body.includes('startxref') || body.includes('xref') || body.includes('/Root');
    const hasPage = /\/Page\b|\/Pages\b|\/ObjStm\b/.test(body);
    return hasStructure && hasPage;
}

function isValidJpegBuffer(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 20) return false;
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return false;
    // Allow up to 8 bytes of trailing NUL/whitespace after EOI (0xFF 0xD9)
    let end = buf.length - 1;
    let trimCount = 0;
    while (end > 2 && trimCount < 8 && (buf[end] === 0x00 || buf[end] === 0x0a || buf[end] === 0x0d || buf[end] === 0x20)) {
        end--;
        trimCount++;
    }
    if (buf[end - 1] !== 0xff || buf[end] !== 0xd9) return false;

    const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let pos = 2;
    let hasSof = false;
    let hasSos = false;
    while (pos < end - 1) {
        if (buf[pos] !== 0xff) return false;
        while (pos < end && buf[pos] === 0xff) pos++;
        if (pos >= end) return false;
        const marker = buf[pos++];
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
        if (marker === 0xd9) break;
        if (pos + 2 > buf.length) return false;
        const segLen = buf.readUInt16BE(pos);
        if (segLen < 2 || pos + segLen > buf.length) return false;
        if (sofMarkers.has(marker)) {
            if (segLen < 8) return false;
            const h = buf.readUInt16BE(pos + 3);
            const w = buf.readUInt16BE(pos + 5);
            if (h <= 0 || w <= 0) return false;
            hasSof = true;
        }
        if (marker === 0xda) {
            hasSos = true;
            break;
        }
        pos += segLen;
    }
    return hasSof && hasSos;
}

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

function resolveQuotaStore({ quotaStore, env, fetchImpl }) {
    if (quotaStore) return quotaStore;
    const restUrl = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '').trim();
    const restToken = (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '').trim();
    if (restUrl && restToken) {
        return createUpstashRestStore({
            url: restUrl,
            token: restToken,
            fetchImpl,
            keyPrefix: resolveRedisPrefix(env),
            sharedPrefix: resolveSharedRedisPrefix(env)
        });
    }
    return createMemoryStore();
}

function createFentonGatewayHandler({
    fetchImpl = globalThis.fetch,
    env = process.env,
    now = () => Date.now(),
    limits = {},
    quotaStore = null
} = {}) {
    const rateMaxPerIp = Number.isInteger(limits.rateMaxPerIp) ? limits.rateMaxPerIp : RATE_MAX_PER_IP;
    const rateMaxGlobal = Number.isInteger(limits.rateMaxGlobal) ? limits.rateMaxGlobal : RATE_MAX_GLOBAL;
    const maxConcurrent = Number.isInteger(limits.maxConcurrent) ? limits.maxConcurrent : MAX_CONCURRENT;
    const maxDaily = Number.isInteger(limits.maxDaily) ? limits.maxDaily : MAX_DAILY_GLOBAL;
    const maxRedisDaily = Number.isInteger(limits.maxRedisDaily) ? limits.maxRedisDaily : MAX_DAILY_REDIS_CMDS;
    const maxLocalIpCache = Number.isInteger(limits.maxLocalIpCache) ? limits.maxLocalIpCache : MAX_LOCAL_IP_CACHE;
    const leaseMs = Number.isInteger(limits.leaseMs) ? limits.leaseMs : CONCURRENCY_LEASE_MS;
    const maxChartBytes = Number.isInteger(limits.maxChartBytes) ? limits.maxChartBytes : MAX_CHART_BYTES;
    const maxCsvBytes = Number.isInteger(limits.maxCsvBytes) ? limits.maxCsvBytes : MAX_UPSTREAM_CSV_BYTES;
    const maxJsonBytes = Number.isInteger(limits.maxJsonBytes) ? limits.maxJsonBytes : MAX_UPSTREAM_JSON_BYTES;
    const cooldownMs = Number.isInteger(limits.cooldownMs) ? limits.cooldownMs : UPSTREAM_429_COOLDOWN_MS;
    const redisBackoffMs = Number.isInteger(limits.redisBackoffMs) ? limits.redisBackoffMs : REDIS_FAILURE_BACKOFF_MS;
    const store = resolveQuotaStore({ quotaStore, env, fetchImpl });

    // Bounded warm-instance defensive guards (0 Redis commands when active; hard memory cap).
    let localCooldownUntil = 0;
    let pendingCooldownUntil = 0;
    let redisBackoffUntil = 0;
    let localGlobalBlockedUntil = 0;
    let localDailyBlockedUntil = 0;
    let localRedisBudgetBlockedUntil = 0;
    const localIpHits = new Map();
    const localIpBlockedUntil = new Map();

    function pruneBoundedExpiryMap(map, t) {
        for (const [k, exp] of map) {
            if (exp <= t) map.delete(k);
        }
        while (map.size >= maxLocalIpCache) {
            const oldestKey = map.keys().next().value;
            if (oldestKey === undefined) break;
            map.delete(oldestKey);
        }
    }

    function setIpBlocked(ipHash, untilMs, t) {
        if (localIpBlockedUntil.size >= maxLocalIpCache) pruneBoundedExpiryMap(localIpBlockedUntil, t);
        const prev = localIpBlockedUntil.get(ipHash) || 0;
        localIpBlockedUntil.set(ipHash, Math.max(prev, untilMs));
    }

    function checkLocalIpPrefilter(ipHash, t) {
        const blockedUntil = localIpBlockedUntil.get(ipHash) || 0;
        if (blockedUntil > t) {
            return Math.max(1, Math.ceil((blockedUntil - t) / 1000));
        }
        if (blockedUntil > 0) localIpBlockedUntil.delete(ipHash);
        const existing = localIpHits.get(ipHash);
        if (!existing) return 0;
        const list = existing.filter(ts => t - ts < RATE_WINDOW_MS);
        if (!list.length) {
            localIpHits.delete(ipHash);
            return 0;
        }
        localIpHits.set(ipHash, list);
        if (list.length >= rateMaxPerIp) {
            return Math.max(1, Math.ceil((RATE_WINDOW_MS - (t - list[0])) / 1000));
        }
        return 0;
    }

    function recordLocalIpHit(ipHash, t) {
        const list = (localIpHits.get(ipHash) || []).filter(ts => t - ts < RATE_WINDOW_MS);
        list.push(t);
        if (!localIpHits.has(ipHash) && localIpHits.size >= maxLocalIpCache) {
            for (const [k, v] of localIpHits) {
                if (!v.some(ts => t - ts < RATE_WINDOW_MS)) localIpHits.delete(k);
            }
            while (localIpHits.size >= maxLocalIpCache) {
                const oldestKey = localIpHits.keys().next().value;
                if (oldestKey === undefined) break;
                localIpHits.delete(oldestKey);
            }
        }
        localIpHits.set(ipHash, list);
    }

    async function persistCooldown(tCd, durationMs) {
        const targetUntil = tCd + durationMs;
        localCooldownUntil = Math.max(localCooldownUntil, targetUntil);
        let outcome;
        try {
            outcome = await store.setCooldown(tCd, durationMs);
        } catch (_) {
            outcome = { ok: false };
        }
        if (outcome && outcome.ok === false) {
            pendingCooldownUntil = Math.max(pendingCooldownUntil, targetUntil);
            redisBackoffUntil = Math.max(redisBackoffUntil, tCd + redisBackoffMs);
            return false;
        }
        if (pendingCooldownUntil <= targetUntil) pendingCooldownUntil = 0;
        return true;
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

        // 2. Production distributed-quota fail-closed guard (NO override env loophole)
        const isProduction = env.VERCEL_ENV === 'production';
        if (isProduction && store.scope !== 'distributed') {
            return sendJson(res, 503, { ok: false, error: 'fentonDistributedQuotaRequired' });
        }

        // 3. Preview isolation: private synthetic testing only via time-limited X-Fenton-Preview-Token.
        //    Fail-closed in Preview when EITHER token OR expiration is missing, invalid, or expired.
        const isPreview = env.VERCEL_ENV === 'preview';
        const previewToken = typeof env.FENTON_PREVIEW_TOKEN === 'string' ? env.FENTON_PREVIEW_TOKEN.trim() : '';
        const rawExpiry = typeof env.FENTON_PREVIEW_TOKEN_EXPIRES_AT === 'string' ? env.FENTON_PREVIEW_TOKEN_EXPIRES_AT.trim() : '';
        if (isPreview) {
            if (!previewToken) {
                return sendJson(res, 503, { ok: false, error: 'fentonPreviewTokenMissing' });
            }
            if (!rawExpiry) {
                return sendJson(res, 503, { ok: false, error: 'fentonPreviewExpiryMissing' });
            }
            const expiresMs = Date.parse(rawExpiry);
            if (!Number.isFinite(expiresMs) || now() >= expiresMs) {
                return sendJson(res, 403, { ok: false, error: 'previewTokenExpired' });
            }
        } else if (previewToken && rawExpiry) {
            const expiresMs = Date.parse(rawExpiry);
            if (!Number.isFinite(expiresMs) || now() >= expiresMs) {
                return sendJson(res, 403, { ok: false, error: 'previewTokenExpired' });
            }
        }
        if (previewToken) {
            const provided = getHeader(req, 'x-fenton-preview-token').trim();
            if (!timingSafeMatch(provided, previewToken)) {
                return sendJson(res, 403, { ok: false, error: 'previewUnauthorized' });
            }
        }

        // 4. Strict same-origin / Sec-Fetch-Site enforcement
        if (!isOriginAllowed(req, env)) {
            return sendJson(res, 403, { ok: false, error: 'crossOriginForbidden' });
        }

        // 5. Content-Type check when header is present
        const contentType = getHeader(req, 'content-type').toLowerCase();
        if (contentType && !contentType.includes('application/json')) {
            return sendJson(res, 415, { ok: false, error: 'unsupportedMediaType' });
        }

        // 6. Validate body & structured CSV before consuming shared upstream quota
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
        if (body.kind !== 'single' && body.kind !== 'bulk') {
            return sendJson(res, 400, { ok: false, error: 'invalidKind' });
        }
        if (typeof body.mode !== 'string' || !VALID_REQUEST_MODES.has(body.mode)) {
            return sendJson(res, 400, { ok: false, error: 'invalidMode' });
        }
        if (action === 'chart') {
            if (body.format !== 'pdf' && body.format !== 'jpg') {
                return sendJson(res, 400, { ok: false, error: 'invalidFormat' });
            }
        } else if (body.format !== undefined && body.format !== null && body.format !== '') {
            return sendJson(res, 400, { ok: false, error: 'invalidFormat' });
        }

        let csvText;
        let normMode;
        let expectedLayout = body.kind;
        let expectedSex = null;
        let expectedBirthGaDays = null;
        let expectedRows = [];
        let opaqueToCallerId = null;
        try {
            normMode = FentonWire.normalizeMode(body.mode);
            if (body.kind === 'bulk') {
                if (action === 'chart') {
                    return sendJson(res, 400, { ok: false, error: 'chartBulkNotSupported' });
                }
                if (!Array.isArray(body.infants) || !body.infants.length) {
                    return sendJson(res, 400, { ok: false, error: 'fentonInfantsEmpty' });
                }
                // C02: Regenerate server-side opaque IDs (never forward caller free-form IDs upstream)
                const seenCallerIds = new Set();
                opaqueToCallerId = new Map();
                const sanitizedInfants = [];
                let seq = 0;
                for (let i = 0; i < body.infants.length; i++) {
                    const inf = body.infants[i];
                    if (!inf || typeof inf !== 'object' || Array.isArray(inf)) {
                        return sendJson(res, 400, { ok: false, error: 'fentonInputInvalid' });
                    }
                    if (!Array.isArray(inf.observations) || !inf.observations.length) {
                        return sendJson(res, 400, { ok: false, error: 'fentonObservationsEmpty' });
                    }
                    const serverInfId = makeServerOpaqueId(seq);
                    const sanitizedObs = [];
                    for (let j = 0; j < inf.observations.length; j++) {
                        const obs = inf.observations[j];
                        if (!obs || typeof obs !== 'object' || Array.isArray(obs)) {
                            return sendJson(res, 400, { ok: false, error: 'fentonInputInvalid' });
                        }
                        const callerId = String(obs.observationId || inf.infantId || `ROW_${seq + 1}`).trim();
                        if (!callerId || seenCallerIds.has(callerId)) {
                            return sendJson(res, 400, { ok: false, error: 'duplicateObservationId' });
                        }
                        seenCallerIds.add(callerId);
                        const opaqueId = makeServerOpaqueId(seq++);
                        opaqueToCallerId.set(opaqueId, callerId);
                        sanitizedObs.push({
                            observationId: opaqueId,
                            ageDays: obs.ageDays,
                            weightG: obs.weightG,
                            headCm: obs.headCm,
                            lengthCm: obs.lengthCm
                        });
                        expectedRows.push({
                            opaqueId,
                            sex: inf.sex,
                            ageDays: obs.ageDays,
                            weightG: obs.weightG,
                            headCm: obs.headCm,
                            lengthCm: obs.lengthCm
                        });
                    }
                    sanitizedInfants.push({ infantId: serverInfId, sex: inf.sex, observations: sanitizedObs });
                }
                const packets = FentonWire.serializeBulkPackets({
                    mode: normMode,
                    language: body.language || 'en',
                    infants: sanitizedInfants
                });
                if (packets.length !== 1) {
                    return sendJson(res, 413, { ok: false, error: 'packetSplitRequired' });
                }
                csvText = packets[0].csv;
            } else {
                if (!Array.isArray(body.observations) || !body.observations.length) {
                    return sendJson(res, 400, { ok: false, error: 'fentonObservationsEmpty' });
                }
                expectedSex = body.sex;
                const sanitizedObs = body.observations.map((obs, idx) => {
                    if (!obs || typeof obs !== 'object' || Array.isArray(obs)) {
                        throw Object.assign(new Error('fentonInputInvalid'), { code: 'fentonInputInvalid' });
                    }
                    const opaqueId = makeServerOpaqueId(idx);
                    expectedRows.push({
                        opaqueId,
                        sex: body.sex,
                        ageDays: obs.ageDays,
                        weightG: obs.weightG,
                        headCm: obs.headCm,
                        lengthCm: obs.lengthCm
                    });
                    return {
                        observationId: opaqueId,
                        ageDays: obs.ageDays,
                        weightG: obs.weightG,
                        headCm: obs.headCm,
                        lengthCm: obs.lengthCm
                    };
                });
                expectedBirthGaDays = Number.isSafeInteger(body.birthGestationalDays)
                    ? body.birthGestationalDays
                    : expectedRows[0]?.ageDays ?? null;
                csvText = FentonWire.serializeSingleCsv({
                    mode: normMode,
                    sex: body.sex,
                    birthGestationalDays: body.birthGestationalDays,
                    language: body.language || 'en',
                    observations: sanitizedObs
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

        // 7. Warm-instance circuit-breaker / pending cooldown flush / denial caches / backoff (0 Redis commands)
        const tsNow = now();
        if (pendingCooldownUntil > 0 && pendingCooldownUntil <= tsNow) {
            pendingCooldownUntil = 0;
        }
        if (pendingCooldownUntil > tsNow) {
            const remaining = pendingCooldownUntil - tsNow;
            if (tsNow >= redisBackoffUntil) {
                const flushed = await persistCooldown(tsNow, remaining);
                if (!flushed) {
                    return sendJson(res, 503, { ok: false, error: 'fentonQuotaStoreUnavailable' });
                }
            }
            const retryAfter = Math.max(1, Math.ceil(remaining / 1000));
            return sendJson(res, 429, { ok: false, error: 'upstreamCooldown' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localCooldownUntil) {
            const retryAfter = Math.max(1, Math.ceil((localCooldownUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'upstreamCooldown' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localDailyBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localDailyBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'dailyQuotaExceeded' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localRedisBudgetBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localRedisBudgetBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'redisBudgetExceeded' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localGlobalBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localGlobalBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'globalRateLimited' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < redisBackoffUntil) {
            return sendJson(res, 503, { ok: false, error: 'fentonQuotaStoreUnavailable' });
        }
        const clientIp = resolveClientIp(req);
        const ipHash = hashIp(clientIp);
        const localRetry = checkLocalIpPrefilter(ipHash, tsNow);
        if (localRetry > 0) {
            return sendJson(res, 429, { ok: false, error: 'rateLimited' }, { 'Retry-After': String(localRetry) });
        }

        // 8. Distributed / instance sliding-window quota, individual lease, daily cap & circuit-breaker
        let quota;
        try {
            quota = await store.acquire(clientIp, tsNow, {
                rateMaxPerIp,
                rateMaxGlobal,
                maxConcurrent,
                maxDaily,
                maxRedisDaily,
                windowMs: RATE_WINDOW_MS,
                leaseMs
            });
        } catch (_) {
            redisBackoffUntil = Math.max(redisBackoffUntil, tsNow + redisBackoffMs);
            return sendJson(res, 503, { ok: false, error: 'fentonQuotaStoreUnavailable' });
        }
        if (!quota.allowed) {
            const retrySec = Math.max(1, Number(quota.retryAfter) || 3);
            if (quota.code === 'upstreamCooldown') {
                localCooldownUntil = Math.max(localCooldownUntil, tsNow + retrySec * 1000);
            } else if (quota.code === 'globalRateLimited') {
                localGlobalBlockedUntil = Math.max(localGlobalBlockedUntil, tsNow + Math.min(retrySec, 60) * 1000);
            } else if (quota.code === 'dailyQuotaExceeded') {
                localDailyBlockedUntil = Math.max(localDailyBlockedUntil, tsNow + Math.min(retrySec, 300) * 1000);
            } else if (quota.code === 'redisBudgetExceeded') {
                localRedisBudgetBlockedUntil = Math.max(localRedisBudgetBlockedUntil, tsNow + Math.min(retrySec, 300) * 1000);
            } else if (quota.code === 'rateLimited') {
                setIpBlocked(ipHash, tsNow + Math.min(retrySec, 60) * 1000, tsNow);
            }
            return sendJson(res, 429, { ok: false, error: quota.code }, { 'Retry-After': String(retrySec) });
        }
        recordLocalIpHit(ipHash, tsNow);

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
                    redirect: 'error',
                    signal: controller.signal
                });
                if (upstream.status === 429) {
                    const tCd = now();
                    await persistCooldown(tCd, cooldownMs);
                    return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' }, { 'Retry-After': String(Math.ceil(cooldownMs / 1000)) });
                }
                if (upstream.status === 401 || upstream.status === 403) {
                    return sendJson(res, 502, { ok: false, error: 'upstreamAuthError' });
                }
                if (!upstream.ok) {
                    return sendJson(res, 502, { ok: false, error: 'upstreamError', upstreamStatus: upstream.status });
                }
                let rawCsvBuf;
                try {
                    rawCsvBuf = await readBoundedBytes(upstream, maxCsvBytes, controller.signal);
                } catch (err) {
                    if (err?.name === 'AbortError') throw err;
                    return sendJson(res, 502, { ok: false, error: err?.code === 'upstreamResponseTooLarge' ? 'upstreamResponseTooLarge' : 'upstreamInvalidResponse' });
                }
                let parsed;
                try {
                    parsed = FentonWire.parseOfficialCsv(rawCsvBuf.toString('utf8'));
                    FentonWire.assertResponseCoherence({
                        parsed,
                        expectedLayout,
                        expectedMode: normMode,
                        expectedSex,
                        expectedBirthGaDays,
                        expectedRows
                    });
                    if (opaqueToCallerId) {
                        parsed.rows = parsed.rows.map(r => ({
                            ...r,
                            id: opaqueToCallerId.get(r.id)
                        }));
                    }
                } catch (_) {
                    return sendJson(res, 502, { ok: false, error: 'upstreamInvalidResponse' });
                }
                return sendJson(res, 200, {
                    ok: true,
                    source: 'fenton-official-api',
                    referenceVersion: 'Fenton 2025',
                    mode: normMode,
                    parsed
                });
            }

            // action === 'chart'
            const runMode = body.format;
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
                const tCd = now();
                await persistCooldown(tCd, cooldownMs);
                return sendJson(res, 429, { ok: false, error: 'upstreamRateLimited' }, { 'Retry-After': String(Math.ceil(cooldownMs / 1000)) });
            }
            if (upstream.status === 401 || upstream.status === 403) {
                return sendJson(res, 502, { ok: false, error: 'upstreamAuthError' });
            }
            if (!upstream.ok) {
                return sendJson(res, 502, { ok: false, error: 'upstreamError', upstreamStatus: upstream.status });
            }
            let meta;
            try {
                if (upstream.body && typeof upstream.body.getReader === 'function') {
                    const metaBuf = await readBoundedBytes(upstream, maxJsonBytes, controller.signal);
                    meta = JSON.parse(metaBuf.toString('utf8'));
                } else {
                    meta = await upstream.json();
                    if (Buffer.byteLength(JSON.stringify(meta || {}), 'utf8') > maxJsonBytes) {
                        return sendJson(res, 502, { ok: false, error: 'upstreamResponseTooLarge' });
                    }
                }
            } catch (err) {
                if (err?.name === 'AbortError') throw err;
                return sendJson(res, 502, { ok: false, error: err?.code === 'upstreamResponseTooLarge' ? 'upstreamResponseTooLarge' : 'upstreamInvalidResponse' });
            }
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
            let buf;
            try {
                buf = await readBoundedBytes(fileRes, maxChartBytes, controller.signal);
            } catch (err) {
                if (err?.name === 'AbortError') throw err;
                return sendJson(res, 502, { ok: false, error: 'chartSizeInvalid' });
            }
            if (!buf.length || buf.length > maxChartBytes) {
                return sendJson(res, 502, { ok: false, error: 'chartSizeInvalid' });
            }
            const validChart = runMode === 'pdf' ? isValidPdfBuffer(buf) : isValidJpegBuffer(buf);
            if (!validChart) {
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
            clearTimeout(timer);
            await store.release(quota.leaseId);
            const tFin = now();
            if (pendingCooldownUntil > tFin && tFin >= redisBackoffUntil) {
                await persistCooldown(tFin, pendingCooldownUntil - tFin);
            }
        }
    };
}

const defaultHandler = createFentonGatewayHandler();
module.exports = defaultHandler;
module.exports.createFentonGatewayHandler = createFentonGatewayHandler;
module.exports.createUpstashRestStore = createUpstashRestStore;
module.exports.createMemoryStore = createMemoryStore;
module.exports.readBoundedBytes = readBoundedBytes;
module.exports.isValidPdfBuffer = isValidPdfBuffer;
module.exports.isValidJpegBuffer = isValidJpegBuffer;
module.exports.resolveClientIp = resolveClientIp;
module.exports.resolveRedisPrefix = resolveRedisPrefix;
module.exports.resolveSharedRedisPrefix = resolveSharedRedisPrefix;
module.exports.UPSTASH_ACQUIRE_LUA = UPSTASH_ACQUIRE_LUA;
module.exports.UPSTASH_SET_COOLDOWN_LUA = UPSTASH_SET_COOLDOWN_LUA;
module.exports.MAX_CHART_BYTES = MAX_CHART_BYTES;
module.exports.MAX_BODY_BYTES = MAX_BODY_BYTES;
module.exports.MAX_UPSTREAM_CSV_BYTES = MAX_UPSTREAM_CSV_BYTES;
module.exports.MAX_UPSTREAM_JSON_BYTES = MAX_UPSTREAM_JSON_BYTES;
module.exports.MAX_DAILY_REDIS_CMDS = MAX_DAILY_REDIS_CMDS;
module.exports.MAX_LOCAL_IP_CACHE = MAX_LOCAL_IP_CACHE;
