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
const net = require('net');
const FentonWire = require('../src/js/services/fenton-wire.js');

const DEFAULT_BASE_URL = 'https://FentonGrowth.ca';
const MAX_BODY_BYTES = 950000;          // < 1 MB upstream & Vercel headroom
const MAX_UPSTREAM_CSV_BYTES = 2097152; // 2 MB cap on upstream CSV text
const MAX_UPSTREAM_JSON_BYTES = 65536;  // 64 KB cap on chart metadata JSON
const MAX_CHART_BYTES = 3670016;        // 3.5 MB cap (safely under Vercel Free 4.5 MB limit)
const UPSTREAM_TIMEOUT_MS = 25000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_IP = 4;              // Conservative per-IP budget (CGNAT-compatible)
const RATE_MAX_PER_SUBNET = 6;          // /24 (IPv4) or /64 (IPv6) cap; > RATE_MAX_PER_IP so 1 bad IP never blocks neighbors
const MAX_DISTINCT_IPS_PER_SUBNET = 3;  // >= 3 distinct offending IPs in same /24 or /64 triggers progressive subnet sanction
const DISTRIBUTED_SURGE_SUBNET_THRESHOLD = 4; // >= 4 distinct subnets saturating global window triggers warm surge shield
const RATE_MAX_GLOBAL = 8;              // Protects shared ~10 req/min API key quota
const MAX_CONCURRENT = 2;               // Prevents thundering herd on shared key
const MAX_DAILY_GLOBAL = 500;           // Preventive daily cap for authorized upstream Fenton calls
const MAX_DAILY_REDIS_CMDS = 5000;      // Preventive daily Redis EVAL soft budget
const MAX_MONTHLY_REDIS_CMDS = 150000;  // Preventive monthly Redis EVAL soft budget (<= 300k REST cmds/mo; >= 40% safety margin under 500k Upstash Free across 28-31d months)
const CONCURRENCY_LEASE_MS = 30000;     // Auto-expiring individual lease in distributed store
const UPSTREAM_429_COOLDOWN_MS = 60000; // Circuit breaker after upstream 429
const MAX_PREVIEW_TOKEN_TTL_MS = 20 * 60 * 1000; // 20-minute strict Preview qualification token total & remaining TTL ceiling
const MAX_CLOCK_SKEW_MS = 60 * 1000;             // 60-second clock skew tolerance for Preview token issuedAt
const CANONICAL_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const DAILY_WINDOW_SEC = 86400;
const MONTHLY_WINDOW_SEC = 35 * 86400;  // Covers 28-31 day months cleanly before auto-expiry
const MAX_LOCAL_IP_CACHE = 500;         // Hard memory bound for warm-instance IP maps
const MAX_LOCAL_SUBNET_CACHE = 256;     // Hard memory bound for warm-instance subnet maps
const MAX_SECURITY_EVENTS = 64;         // Bounded expiring security event ring (hashed IDs only, zero PII/secrets)
const SECURITY_EVENT_TTL_MS = 10 * 60 * 1000;
const SANCTION_DECAY_MS = 10 * 60 * 1000;
const IP_SANCTION_STEPS_MS = [30000, 90000, 300000, 600000];
const SUBNET_SANCTION_STEPS_MS = [60000, 180000, 600000];
const COOLDOWN_RETRY_DELAY_MS = 150;    // Single fast retry if Redis cooldown SET fails

const ALLOWED_TOP_KEYS = new Set([
    'action', 'kind', 'mode', 'format', 'language',
    'sex', 'birthGestationalDays', 'observations', 'infants'
]);
const PII_TOP_KEYS = new Set([
    'name', 'fullname', 'birthdate', 'dob', 'title', 'number',
    'caseid', 'patientid', 'phone', 'email', 'address'
]);

// Constant O(1) 6-key atomic sliding-window quota, CGNAT-safe subnet aggregation, individual concurrency lease,
// daily upstream cap, and daily + monthly preventive Redis EVAL guards.
// Zero per-IP or per-subnet Redis keys are ever created (immune to key-explosion attacks under noeviction).
// IMPORTANT: Redis counts this EVAL command itself even when returning DENY; warm-instance adaptive sanctions and
// denial caches absorb repeated refusals with 0 Redis commands, while distributed cold-instance floods remain
// bounded only at the edge/WAF layer.
const UPSTASH_ACQUIRE_LUA = `
local cdKey, concKey, globalKey, dailyKey, redisDailyKey, redisMonthlyKey = KEYS[1], KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6]
local maxConc = tonumber(ARGV[1])
local maxGlobal = tonumber(ARGV[2])
local maxIp = tonumber(ARGV[3])
local maxSubnet = tonumber(ARGV[4])
local windowMs = tonumber(ARGV[5])
local leaseMs = tonumber(ARGV[6])
local maxDaily = tonumber(ARGV[7])
local maxRedisDaily = tonumber(ARGV[8])
local maxRedisMonthly = tonumber(ARGV[9])
local reqId = ARGV[10]
local envIpTag = ARGV[11]
local envSubnetTag = ARGV[12]

if redis.replicate_commands then
  pcall(redis.replicate_commands)
end

if maxRedisMonthly and maxRedisMonthly > 0 then
  local curMonthly = redis.call('INCR', redisMonthlyKey)
  if curMonthly == 1 then redis.call('EXPIRE', redisMonthlyKey, 3024000) end
  if curMonthly > maxRedisMonthly then
    local mTtl = tonumber(redis.call('TTL', redisMonthlyKey) or '3600')
    return {'DENY', 'monthlyRedisBudgetExceeded', math.max(300, math.min(3600, mTtl))}
  end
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
local entries = redis.call('ZRANGE', globalKey, 0, -1, 'WITHSCORES')
local curGlobal = math.floor(#entries / 2)
if curGlobal >= maxGlobal then
  local oldestScore = tonumber(entries[2] or nowMs)
  local waitMs = math.max(1000, windowMs - (nowMs - oldestScore))
  return {'DENY', 'globalRateLimited', math.max(1, math.ceil(waitMs / 1000))}
end

local curIp = 0
local oldestIpScore = nil
local curSubnet = 0
local oldestSubnetScore = nil
local seenSubnetIps = {}
local distinctSubnetIps = 0
for i = 1, #entries, 2 do
  local member = entries[i]
  local score = tonumber(entries[i + 1] or nowMs)
  local mIp, mSub = string.match(member, '^([^|]+)|([^|]+)|')
  if mIp == envIpTag then
    curIp = curIp + 1
    if not oldestIpScore or score < oldestIpScore then oldestIpScore = score end
  end
  if mSub == envSubnetTag then
    curSubnet = curSubnet + 1
    if not oldestSubnetScore or score < oldestSubnetScore then oldestSubnetScore = score end
    if mIp and not seenSubnetIps[mIp] then
      seenSubnetIps[mIp] = true
      distinctSubnetIps = distinctSubnetIps + 1
    end
  end
end

if curIp >= maxIp then
  local waitMs = math.max(1000, windowMs - (nowMs - (oldestIpScore or nowMs)))
  return {'DENY', 'rateLimited', math.max(1, math.ceil(waitMs / 1000))}
end

-- CGNAT-safe subnet guard: only triggers when subnet cap is reached across >= 2 distinct IPs
-- (or a different IP arrives after another IP already saturated the subnet above maxSubnet).
if maxSubnet and maxSubnet > 0 and curSubnet >= maxSubnet then
  local projectedDistinct = distinctSubnetIps + (seenSubnetIps[envIpTag] and 0 or 1)
  if projectedDistinct >= 2 then
    local waitMs = math.max(1000, windowMs - (nowMs - (oldestSubnetScore or nowMs)))
    return {'DENY', 'subnetRateLimited', math.max(1, math.ceil(waitMs / 1000))}
  end
end

local memberValue = envIpTag .. '|' .. envSubnetTag .. '|' .. reqId
redis.call('ZADD', globalKey, nowMs, memberValue)
redis.call('PEXPIRE', globalKey, windowMs + 2000)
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

function hashToken(value) {
    return crypto.createHash('sha256').update(String(value || 'unknown').slice(0, 128)).digest('hex').slice(0, 24);
}

function hashIp(ip) {
    return hashToken(ip);
}

function makeLeaseId() {
    return crypto.randomBytes(12).toString('hex');
}

function utcYearMonth(tsMs) {
    const d = new Date(Number.isFinite(tsMs) ? tsMs : Date.now());
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

function expandIpv6Groups(raw) {
    let input = raw.toLowerCase();
    // Handle embedded IPv4 suffix (e.g. ::ffff:198.51.100.7)
    const lastColon = input.lastIndexOf(':');
    if (lastColon !== -1 && input.slice(lastColon + 1).includes('.')) {
        const ipv4Part = input.slice(lastColon + 1);
        if (net.isIP(ipv4Part) !== 4) return null;
        const octets = ipv4Part.split('.').map(n => Number(n));
        if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
        const hi = ((octets[0] << 8) | octets[1]).toString(16);
        const lo = ((octets[2] << 8) | octets[3]).toString(16);
        input = `${input.slice(0, lastColon)}:${hi}:${lo}`;
    }
    const halves = input.split('::');
    if (halves.length > 2) return null;
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    let groups;
    if (halves.length === 2) {
        const missing = 8 - (left.length + right.length);
        if (missing < 1) return null;
        groups = [...left, ...new Array(missing).fill('0'), ...right];
    } else {
        groups = left;
    }
    if (groups.length !== 8) return null;
    const normalized = [];
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        normalized.push(g.padStart(4, '0'));
    }
    return normalized;
}

function normalizeIpAndSubnet(rawIp) {
    if (typeof rawIp !== 'string') return null;
    const trimmed = rawIp.trim();
    if (!trimmed || trimmed.length > 64 || /[\r\n\0\t\s]/.test(trimmed)) return null;
    let cleaned = trimmed;
    if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
        cleaned = cleaned.slice(1, -1);
    }
    const zoneIdx = cleaned.indexOf('%');
    if (zoneIdx !== -1) cleaned = cleaned.slice(0, zoneIdx);
    const ver = net.isIP(cleaned);
    if (ver === 4) {
        const octets = cleaned.split('.').map(n => Number(n));
        if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
        const ip = octets.join('.');
        const subnet = `${octets[0]}.${octets[1]}.${octets[2]}.0/24`;
        return { ip, family: 'ipv4', subnet, ipHash: hashToken(`ip:${ip}`), subnetHash: hashToken(`sub:${subnet}`) };
    }
    if (ver === 6) {
        const groups = expandIpv6Groups(cleaned);
        if (!groups) return null;
        // Unwrap IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:xxxx:yyyy) to canonical IPv4
        if (
            groups[0] === '0000' && groups[1] === '0000' && groups[2] === '0000' &&
            groups[3] === '0000' && groups[4] === '0000' && groups[5] === 'ffff'
        ) {
            const hi = parseInt(groups[6], 16);
            const lo = parseInt(groups[7], 16);
            const a = (hi >> 8) & 0xff;
            const b = hi & 0xff;
            const c = (lo >> 8) & 0xff;
            const d = lo & 0xff;
            const ip = `${a}.${b}.${c}.${d}`;
            const subnet = `${a}.${b}.${c}.0/24`;
            return { ip, family: 'ipv4', subnet, ipHash: hashToken(`ip:${ip}`), subnetHash: hashToken(`sub:${subnet}`) };
        }
        const ip = groups.join(':');
        const subnet = `${groups.slice(0, 4).join(':')}::/64`;
        return { ip, family: 'ipv6', subnet, ipHash: hashToken(`ip:${ip}`), subnetHash: hashToken(`sub:${subnet}`) };
    }
    return null;
}

function resolveClientIpInfo(req) {
    let spoofedHeaderIgnored = false;
    const rawXff = getHeader(req, 'x-forwarded-for');
    const xffParts = rawXff ? rawXff.split(',').map(s => s.trim()).filter(Boolean) : [];
    const xffLeft = xffParts.length ? normalizeIpAndSubnet(xffParts[0]) : null;
    if (xffParts.length && !xffLeft) spoofedHeaderIgnored = true;

    // 1. Vercel edge-injected header (cannot be forged by external clients on Vercel)
    const rawVercel = getHeader(req, 'x-vercel-forwarded-for');
    if (rawVercel) {
        const vercelParts = rawVercel.split(',').map(s => s.trim()).filter(Boolean);
        for (const candidate of vercelParts) {
            const parsed = normalizeIpAndSubnet(candidate);
            if (parsed) {
                if (xffLeft && xffLeft.ip !== parsed.ip) spoofedHeaderIgnored = true;
                return { ...parsed, source: 'x-vercel-forwarded-for', spoofedHeaderIgnored };
            }
            spoofedHeaderIgnored = true;
        }
    }

    // 2. Trusted reverse-proxy X-Real-IP
    const rawRealIp = getHeader(req, 'x-real-ip').trim();
    if (rawRealIp) {
        const parsed = normalizeIpAndSubnet(rawRealIp);
        if (parsed) {
            if (xffLeft && xffLeft.ip !== parsed.ip) spoofedHeaderIgnored = true;
            return { ...parsed, source: 'x-real-ip', spoofedHeaderIgnored };
        }
        spoofedHeaderIgnored = true;
    }

    // 3. Rightmost valid entry in X-Forwarded-For (ignore client-prepended spoofed leftmost hops)
    if (xffParts.length) {
        if (xffParts.length > 10) spoofedHeaderIgnored = true;
        const capped = xffParts.slice(-10);
        for (let i = capped.length - 1; i >= 0; i--) {
            const parsed = normalizeIpAndSubnet(capped[i]);
            if (parsed) {
                if (i > 0 || (xffLeft && xffLeft.ip !== parsed.ip)) spoofedHeaderIgnored = true;
                return { ...parsed, source: 'x-forwarded-for', spoofedHeaderIgnored };
            }
            spoofedHeaderIgnored = true;
        }
    }

    // 4. Socket peer address
    const sock = normalizeIpAndSubnet(req?.socket?.remoteAddress || '');
    if (sock) return { ...sock, source: 'socket', spoofedHeaderIgnored };

    return {
        ip: 'unknown',
        family: 'unknown',
        subnet: 'unknown',
        ipHash: hashToken('ip:unknown'),
        subnetHash: hashToken('sub:unknown'),
        source: 'fallback',
        spoofedHeaderIgnored
    };
}

function resolveClientIp(req) {
    return resolveClientIpInfo(req).ip;
}

function resolveEnvTag(env, keyPrefix) {
    if (env?.VERCEL_ENV === 'production' || String(keyPrefix || '').includes(':prod:')) return 'prod';
    if (env?.VERCEL_ENV === 'preview' || String(keyPrefix || '').includes(':preview:')) return 'preview';
    return 'dev';
}

function resolveRedisPrefix(env) {
    const explicit = typeof env?.FENTON_REDIS_PREFIX === 'string' ? env.FENTON_REDIS_PREFIX.trim() : '';
    if (explicit && /^[A-Za-z0-9:_-]{3,64}$/.test(explicit)) return explicit;
    if (env?.VERCEL_ENV === 'production') return 'zscore:fenton:prod:v2';
    if (env?.VERCEL_ENV === 'preview') return 'zscore:fenton:preview:v2';
    return 'zscore:fenton:dev:v2';
}

function createMemoryStore() {
    let globalEntries = []; // { ts, envIpTag, envSubnetTag, leaseId }
    const activeLeases = new Map(); // leaseId -> expiresAtMs
    let dailyTimestamps = [];
    let redisDailyTimestamps = [];
    let redisMonthlyCounts = new Map(); // YYYY-MM -> count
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
        async acquire(ipOrInfo, t, {
            rateMaxPerIp = RATE_MAX_PER_IP,
            rateMaxSubnet = RATE_MAX_PER_SUBNET,
            rateMaxGlobal = RATE_MAX_GLOBAL,
            maxConcurrent = MAX_CONCURRENT,
            maxDaily = MAX_DAILY_GLOBAL,
            maxRedisDaily = 0,
            maxRedisMonthly = 0,
            envTag = 'dev',
            windowMs = RATE_WINDOW_MS,
            leaseMs = CONCURRENCY_LEASE_MS
        } = {}) {
            const info = (ipOrInfo && typeof ipOrInfo === 'object' && ipOrInfo.ipHash)
                ? ipOrInfo
                : (normalizeIpAndSubnet(String(ipOrInfo || '')) || {
                    ip: String(ipOrInfo || 'unknown'),
                    ipHash: hashToken(`ip:${String(ipOrInfo || 'unknown')}`),
                    subnetHash: hashToken(`sub:${String(ipOrInfo || 'unknown')}`)
                });
            const envIpTag = `${envTag}:${info.ipHash}`;
            const envSubnetTag = `${envTag}:${info.subnetHash}`;

            if (maxRedisMonthly > 0) {
                const ym = utcYearMonth(t);
                const nextM = (redisMonthlyCounts.get(ym) || 0) + 1;
                redisMonthlyCounts.set(ym, nextM);
                if (redisMonthlyCounts.size > 3) {
                    const oldestYm = redisMonthlyCounts.keys().next().value;
                    if (oldestYm && oldestYm !== ym) redisMonthlyCounts.delete(oldestYm);
                }
                if (nextM > maxRedisMonthly) {
                    return { allowed: false, code: 'monthlyRedisBudgetExceeded', retryAfter: 3600 };
                }
            }
            if (maxRedisDaily > 0) {
                redisDailyTimestamps = pruneWindow(redisDailyTimestamps, t, DAILY_WINDOW_SEC * 1000);
                redisDailyTimestamps.push(t);
                if (redisDailyTimestamps.length > maxRedisDaily) {
                    return { allowed: false, code: 'redisBudgetExceeded', retryAfter: 3600 };
                }
            }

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
            globalEntries = globalEntries.filter(e => t - e.ts < windowMs);
            if (globalEntries.length >= rateMaxGlobal) {
                const retryAfter = Math.max(1, Math.ceil((windowMs - (t - globalEntries[0].ts)) / 1000));
                return { allowed: false, code: 'globalRateLimited', retryAfter };
            }
            const ipEntries = globalEntries.filter(e => e.envIpTag === envIpTag);
            if (ipEntries.length >= rateMaxPerIp) {
                const retryAfter = Math.max(1, Math.ceil((windowMs - (t - ipEntries[0].ts)) / 1000));
                return { allowed: false, code: 'rateLimited', retryAfter };
            }
            if (rateMaxSubnet > 0) {
                const subEntries = globalEntries.filter(e => e.envSubnetTag === envSubnetTag);
                if (subEntries.length >= rateMaxSubnet) {
                    const distinctIps = new Set(subEntries.map(e => e.envIpTag));
                    distinctIps.add(envIpTag);
                    if (distinctIps.size >= 2) {
                        const retryAfter = Math.max(1, Math.ceil((windowMs - (t - subEntries[0].ts)) / 1000));
                        return { allowed: false, code: 'subnetRateLimited', retryAfter };
                    }
                }
            }

            const leaseId = makeLeaseId();
            globalEntries.push({ ts: t, envIpTag, envSubnetTag, leaseId });
            dailyTimestamps.push(t);
            activeLeases.set(leaseId, t + leaseMs);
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

    // Strictly constant O(1) 6-key footprint across all traffic (zero per-IP/per-subnet keys under noeviction).
    const cdKey = `${coordPrefix}:cooldown`;
    const concKey = `${coordPrefix}:conc`;
    const globalKey = `${coordPrefix}:global`;
    const dailyKey = `${coordPrefix}:daily`;
    const redisDailyKey = `${coordPrefix}:redis_daily`;
    const defaultEnvTag = resolveEnvTag(null, keyPrefix);

    return {
        scope: 'distributed',
        keyPrefix,
        sharedPrefix: coordPrefix,
        async acquire(ipOrInfo, t, {
            rateMaxPerIp = RATE_MAX_PER_IP,
            rateMaxSubnet = RATE_MAX_PER_SUBNET,
            rateMaxGlobal = RATE_MAX_GLOBAL,
            maxConcurrent = MAX_CONCURRENT,
            maxDaily = MAX_DAILY_GLOBAL,
            maxRedisDaily = MAX_DAILY_REDIS_CMDS,
            maxRedisMonthly = MAX_MONTHLY_REDIS_CMDS,
            envTag = defaultEnvTag,
            windowMs = RATE_WINDOW_MS,
            leaseMs = CONCURRENCY_LEASE_MS
        } = {}) {
            const info = (ipOrInfo && typeof ipOrInfo === 'object' && ipOrInfo.ipHash)
                ? ipOrInfo
                : (normalizeIpAndSubnet(String(ipOrInfo || '')) || {
                    ipHash: hashToken(`ip:${String(ipOrInfo || 'unknown')}`),
                    subnetHash: hashToken(`sub:${String(ipOrInfo || 'unknown')}`)
                });
            const envIpTag = `${envTag}:${info.ipHash}`;
            const envSubnetTag = `${envTag}:${info.subnetHash}`;
            const redisMonthlyKey = `${coordPrefix}:redis_monthly:${utcYearMonth(t)}`;
            const leaseId = makeLeaseId();
            const result = await redisCommand([
                'EVAL', UPSTASH_ACQUIRE_LUA, '6',
                cdKey, concKey, globalKey, dailyKey, redisDailyKey, redisMonthlyKey,
                String(maxConcurrent), String(rateMaxGlobal), String(rateMaxPerIp), String(rateMaxSubnet),
                String(windowMs), String(leaseMs), String(maxDaily), String(maxRedisDaily), String(maxRedisMonthly),
                leaseId, envIpTag, envSubnetTag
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

function parseCanonicalHosts(rawAllowed) {
    if (typeof rawAllowed !== 'string' || !rawAllowed.trim()) {
        return { status: 'missing', hosts: [] };
    }
    const parts = rawAllowed.split(',');
    const hosts = [];
    for (const part of parts) {
        const h = part.trim().toLowerCase();
        if (!h || !CANONICAL_HOST_RE.test(h) || h.endsWith('.vercel.app')) {
            return { status: 'invalid', hosts: [] };
        }
        if (!hosts.includes(h)) hosts.push(h);
    }
    if (!hosts.length) return { status: 'missing', hosts: [] };
    return { status: 'ok', hosts };
}

function extractSingleHostHeader(rawHeader) {
    if (typeof rawHeader !== 'string' || !rawHeader.trim()) {
        return { present: false, value: null, invalid: false };
    }
    if (/[\r\n\0\t,]/.test(rawHeader)) {
        return { present: true, value: null, invalid: true };
    }
    const trimmed = rawHeader.trim().toLowerCase();
    if (!CANONICAL_HOST_RE.test(trimmed)) {
        return { present: true, value: trimmed, invalid: true };
    }
    return { present: true, value: trimmed, invalid: false };
}

function validateCanonicalHost(req, env) {
    if (env?.VERCEL_ENV !== 'production') return { ok: true };
    const parsed = parseCanonicalHosts(env?.FENTON_CANONICAL_HOSTS);
    if (parsed.status === 'missing') {
        return { ok: false, status: 503, error: 'fentonCanonicalHostsMissing' };
    }
    if (parsed.status === 'invalid') {
        return { ok: false, status: 503, error: 'fentonCanonicalHostsInvalid' };
    }
    const xfh = extractSingleHostHeader(getHeader(req, 'x-forwarded-host'));
    const host = extractSingleHostHeader(getHeader(req, 'host'));
    if (!xfh.present && !host.present) {
        return { ok: false, status: 403, error: 'hostNotAllowed' };
    }
    if (xfh.invalid || host.invalid) {
        return { ok: false, status: 403, error: 'hostNotAllowed' };
    }
    if (xfh.present && host.present && xfh.value !== host.value) {
        return { ok: false, status: 403, error: 'hostNotAllowed' };
    }
    const effectiveHost = xfh.present ? xfh.value : host.value;
    if (!parsed.hosts.includes(effectiveHost)) {
        return { ok: false, status: 403, error: 'hostNotAllowed' };
    }
    return { ok: true, host: effectiveHost };
}

function isCanonicalHostAllowed(req, env) {
    return validateCanonicalHost(req, env).ok;
}

function createFentonGatewayHandler({
    fetchImpl = globalThis.fetch,
    env = process.env,
    now = () => Date.now(),
    limits = {},
    quotaStore = null
} = {}) {
    const rateMaxPerIp = Number.isInteger(limits.rateMaxPerIp) ? limits.rateMaxPerIp : RATE_MAX_PER_IP;
    const rateMaxSubnet = Number.isInteger(limits.rateMaxSubnet) ? limits.rateMaxSubnet : RATE_MAX_PER_SUBNET;
    const maxDistinctSubnetIps = Number.isInteger(limits.maxDistinctSubnetIps) ? limits.maxDistinctSubnetIps : MAX_DISTINCT_IPS_PER_SUBNET;
    const distributedSurgeSubnetThreshold = Number.isInteger(limits.distributedSurgeSubnetThreshold)
        ? limits.distributedSurgeSubnetThreshold
        : DISTRIBUTED_SURGE_SUBNET_THRESHOLD;
    const rateMaxGlobal = Number.isInteger(limits.rateMaxGlobal) ? limits.rateMaxGlobal : RATE_MAX_GLOBAL;
    const maxConcurrent = Number.isInteger(limits.maxConcurrent) ? limits.maxConcurrent : MAX_CONCURRENT;
    const maxDaily = Number.isInteger(limits.maxDaily) ? limits.maxDaily : MAX_DAILY_GLOBAL;
    const maxRedisDaily = Number.isInteger(limits.maxRedisDaily) ? limits.maxRedisDaily : MAX_DAILY_REDIS_CMDS;
    const maxRedisMonthly = Number.isInteger(limits.maxRedisMonthly) ? limits.maxRedisMonthly : MAX_MONTHLY_REDIS_CMDS;
    const maxPreviewTokenTtlMs = Number.isInteger(limits.maxPreviewTokenTtlMs) ? limits.maxPreviewTokenTtlMs : MAX_PREVIEW_TOKEN_TTL_MS;
    const maxLocalIpCache = Number.isInteger(limits.maxLocalIpCache) ? limits.maxLocalIpCache : MAX_LOCAL_IP_CACHE;
    const maxLocalSubnetCache = Number.isInteger(limits.maxLocalSubnetCache) ? limits.maxLocalSubnetCache : MAX_LOCAL_SUBNET_CACHE;
    const sanctionDecayMs = Number.isInteger(limits.sanctionDecayMs) ? limits.sanctionDecayMs : SANCTION_DECAY_MS;
    const ipSanctionStepsMs = Array.isArray(limits.ipSanctionStepsMs) && limits.ipSanctionStepsMs.length ? limits.ipSanctionStepsMs : IP_SANCTION_STEPS_MS;
    const subnetSanctionStepsMs = Array.isArray(limits.subnetSanctionStepsMs) && limits.subnetSanctionStepsMs.length ? limits.subnetSanctionStepsMs : SUBNET_SANCTION_STEPS_MS;
    const leaseMs = Number.isInteger(limits.leaseMs) ? limits.leaseMs : CONCURRENCY_LEASE_MS;
    const maxChartBytes = Number.isInteger(limits.maxChartBytes) ? limits.maxChartBytes : MAX_CHART_BYTES;
    const maxCsvBytes = Number.isInteger(limits.maxCsvBytes) ? limits.maxCsvBytes : MAX_UPSTREAM_CSV_BYTES;
    const maxJsonBytes = Number.isInteger(limits.maxJsonBytes) ? limits.maxJsonBytes : MAX_UPSTREAM_JSON_BYTES;
    const cooldownMs = Number.isInteger(limits.cooldownMs) ? limits.cooldownMs : UPSTREAM_429_COOLDOWN_MS;
    const redisBackoffMs = Number.isInteger(limits.redisBackoffMs) ? limits.redisBackoffMs : REDIS_FAILURE_BACKOFF_MS;
    const envTag = resolveEnvTag(env, resolveRedisPrefix(env));
    const store = resolveQuotaStore({ quotaStore, env, fetchImpl });

    // Bounded warm-instance defensive guards (0 Redis commands when active; hard memory caps).
    let localCooldownUntil = 0;
    let pendingCooldownUntil = 0;
    let redisBackoffUntil = 0;
    let localGlobalBlockedUntil = 0;
    let localDistributedShieldUntil = 0;
    let localDailyBlockedUntil = 0;
    let localRedisBudgetBlockedUntil = 0;
    let localMonthlyRedisBlockedUntil = 0;
    const localIpHits = new Map();       // ipHash -> number[]
    const ipSanctions = new Map();       // ipHash -> { strikes, blockedUntil, lastStrikeAt }
    const subnetSanctions = new Map();   // subnetHash -> { offenders: Map<ipHash, ts>, strikes, blockedUntil, lastStrikeAt }
    const recentGlobalSubnets = new Map(); // subnetHash -> ts
    const securityEvents = [];           // Bounded expiring ring (hashed IDs only, zero raw IP / PII / secrets)

    function recordSecurityEvent(ts, status, code, ipInfo) {
        while (securityEvents.length && ts - securityEvents[0].ts > SECURITY_EVENT_TTL_MS) {
            securityEvents.shift();
        }
        if (securityEvents.length >= MAX_SECURITY_EVENTS) securityEvents.shift();
        securityEvents.push({
            ts,
            status,
            code,
            ipHash: ipInfo?.ipHash || 'unknown',
            subnetHash: ipInfo?.subnetHash || 'unknown',
            family: ipInfo?.family || 'unknown',
            spoofedHeaderIgnored: Boolean(ipInfo?.spoofedHeaderIgnored)
        });
    }

    function pruneBoundedMap(map, maxSize, isExpired) {
        for (const [k, v] of map) {
            if (isExpired(v)) map.delete(k);
        }
        while (map.size >= maxSize) {
            const oldestKey = map.keys().next().value;
            if (oldestKey === undefined) break;
            map.delete(oldestKey);
        }
    }

    function getIpSanctionRetry(ipHash, t) {
        const s = ipSanctions.get(ipHash);
        if (!s) return 0;
        if (t - s.lastStrikeAt >= sanctionDecayMs && t >= s.blockedUntil) {
            ipSanctions.delete(ipHash);
            return 0;
        }
        if (s.blockedUntil > t) {
            return Math.max(1, Math.ceil((s.blockedUntil - t) / 1000));
        }
        return 0;
    }

    function getSubnetSanctionRetry(subnetHash, t) {
        const s = subnetSanctions.get(subnetHash);
        if (!s) return 0;
        for (const [offIp, offTs] of s.offenders) {
            if (t - offTs >= sanctionDecayMs) s.offenders.delete(offIp);
        }
        if (t - s.lastStrikeAt >= sanctionDecayMs && t >= s.blockedUntil && s.offenders.size === 0) {
            subnetSanctions.delete(subnetHash);
            return 0;
        }
        if (s.blockedUntil > t) {
            return Math.max(1, Math.ceil((s.blockedUntil - t) / 1000));
        }
        return 0;
    }

    function recordOffenseAndSanction(ipInfo, t, baseRetrySec, { countForSubnet = true } = {}) {
        const { ipHash, subnetHash } = ipInfo;
        // 1. Progressive per-IP sanction with automatic decay
        let ipRec = ipSanctions.get(ipHash);
        if (!ipRec) {
            if (ipSanctions.size >= maxLocalIpCache) {
                pruneBoundedMap(ipSanctions, maxLocalIpCache, v => t >= v.blockedUntil && t - v.lastStrikeAt >= sanctionDecayMs);
            }
            ipRec = { strikes: 0, blockedUntil: 0, lastStrikeAt: 0 };
            ipSanctions.set(ipHash, ipRec);
        } else if (t - ipRec.lastStrikeAt >= sanctionDecayMs) {
            ipRec.strikes = 0;
        }
        if (t >= ipRec.blockedUntil) {
            ipRec.strikes += 1;
            ipRec.lastStrikeAt = t;
            const stepMs = ipSanctionStepsMs[Math.min(ipRec.strikes - 1, ipSanctionStepsMs.length - 1)];
            const durationMs = Math.max(stepMs, Math.min(baseRetrySec, 60) * 1000);
            ipRec.blockedUntil = Math.max(ipRec.blockedUntil, t + durationMs);
        }

        // 2. Subnet rotation detection (ONLY triggers subnet block when >= maxDistinctSubnetIps distinct IPs offend)
        if (!countForSubnet || !subnetHash || ipInfo.family === 'unknown') {
            return { ipBlockedSec: Math.max(1, Math.ceil((ipRec.blockedUntil - t) / 1000)), subnetBlockedSec: 0 };
        }
        let subRec = subnetSanctions.get(subnetHash);
        if (!subRec) {
            if (subnetSanctions.size >= maxLocalSubnetCache) {
                pruneBoundedMap(subnetSanctions, maxLocalSubnetCache, v => t >= v.blockedUntil && t - v.lastStrikeAt >= sanctionDecayMs);
            }
            subRec = { offenders: new Map(), strikes: 0, blockedUntil: 0, lastStrikeAt: 0 };
            subnetSanctions.set(subnetHash, subRec);
        } else if (subRec.lastStrikeAt > 0 && t - subRec.lastStrikeAt >= sanctionDecayMs) {
            subRec.strikes = 0;
        }
        for (const [offIp, offTs] of subRec.offenders) {
            if (t - offTs >= sanctionDecayMs) subRec.offenders.delete(offIp);
        }
        if (subRec.offenders.size < 16 || subRec.offenders.has(ipHash)) {
            subRec.offenders.set(ipHash, t);
        }
        let subnetBlockedSec = 0;
        if (subRec.offenders.size >= maxDistinctSubnetIps && t >= subRec.blockedUntil) {
            subRec.strikes += 1;
            subRec.lastStrikeAt = t;
            const subStepMs = subnetSanctionStepsMs[Math.min(subRec.strikes - 1, subnetSanctionStepsMs.length - 1)];
            subRec.blockedUntil = Math.max(subRec.blockedUntil, t + subStepMs);
            subnetBlockedSec = Math.max(1, Math.ceil((subRec.blockedUntil - t) / 1000));
        } else if (subRec.blockedUntil > t) {
            subnetBlockedSec = Math.max(1, Math.ceil((subRec.blockedUntil - t) / 1000));
        }
        return {
            ipBlockedSec: Math.max(1, Math.ceil((ipRec.blockedUntil - t) / 1000)),
            subnetBlockedSec
        };
    }

    function checkLocalIpPrefilter(ipHash, t) {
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
            pruneBoundedMap(localIpHits, maxLocalIpCache, v => !v.some(ts => t - ts < RATE_WINDOW_MS));
        }
        localIpHits.set(ipHash, list);
    }

    function recordGlobalSubnetHit(subnetHash, t, retrySec) {
        for (const [k, ts] of recentGlobalSubnets) {
            if (t - ts >= RATE_WINDOW_MS) recentGlobalSubnets.delete(k);
        }
        if (!recentGlobalSubnets.has(subnetHash) && recentGlobalSubnets.size >= maxLocalSubnetCache) {
            const oldest = recentGlobalSubnets.keys().next().value;
            if (oldest !== undefined) recentGlobalSubnets.delete(oldest);
        }
        recentGlobalSubnets.set(subnetHash, t);
        if (recentGlobalSubnets.size >= distributedSurgeSubnetThreshold) {
            localDistributedShieldUntil = Math.max(localDistributedShieldUntil, t + Math.min(retrySec, 30) * 1000);
            return true;
        }
        return false;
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

    async function handler(req, res) {
        if (req.method !== 'POST') {
            return sendJson(res, 405, { ok: false, error: 'methodNotAllowed' }, { Allow: 'POST' });
        }

        // 1. Hard server-side gate: closed until explicitly enabled + key provisioned
        const enabled = env.FENTON_PUBLIC_ENABLED === 'true';
        const apiKey = typeof env.FENTON_API_KEY === 'string' ? env.FENTON_API_KEY.trim() : '';
        if (!enabled || !apiKey) {
            return sendJson(res, 503, { ok: false, error: 'fentonDisabled' });
        }

        // 2. Production canonical-host (mandatory fail-closed) & distributed-quota fail-closed guards (zero Redis/upstream cost)
        const isProduction = env.VERCEL_ENV === 'production';
        const hostCheck = validateCanonicalHost(req, env);
        if (!hostCheck.ok) {
            recordSecurityEvent(now(), hostCheck.status, hostCheck.error, resolveClientIpInfo(req));
            return sendJson(res, hostCheck.status, { ok: false, error: hostCheck.error });
        }
        if (isProduction && store.scope !== 'distributed') {
            return sendJson(res, 503, { ok: false, error: 'fentonDistributedQuotaRequired' });
        }

        // 3. Preview isolation: private synthetic testing only via short-lived (total & remaining <= 20 min) X-Fenton-Preview-Token.
        //    Fail-closed in Preview when token, issuedAt, or expiry is missing, revoked, invalid, future-skewed, expired, or > 20 min total lifetime.
        const isPreview = env.VERCEL_ENV === 'preview';
        const previewToken = typeof env.FENTON_PREVIEW_TOKEN === 'string' ? env.FENTON_PREVIEW_TOKEN.trim() : '';
        const previewRevoked = env.FENTON_PREVIEW_TOKEN_REVOKED === 'true';
        const rawIssuedAt = typeof env.FENTON_PREVIEW_TOKEN_ISSUED_AT === 'string' ? env.FENTON_PREVIEW_TOKEN_ISSUED_AT.trim() : '';
        const rawExpiry = typeof env.FENTON_PREVIEW_TOKEN_EXPIRES_AT === 'string' ? env.FENTON_PREVIEW_TOKEN_EXPIRES_AT.trim() : '';
        if (isPreview) {
            if (!previewToken) {
                return sendJson(res, 503, { ok: false, error: 'fentonPreviewTokenMissing' });
            }
            if (previewRevoked) {
                recordSecurityEvent(now(), 403, 'previewTokenRevoked', resolveClientIpInfo(req));
                return sendJson(res, 403, { ok: false, error: 'previewTokenRevoked' });
            }
            if (!rawIssuedAt) {
                return sendJson(res, 503, { ok: false, error: 'fentonPreviewIssuedAtMissing' });
            }
            if (!rawExpiry) {
                return sendJson(res, 503, { ok: false, error: 'fentonPreviewExpiryMissing' });
            }
            const tCheck = now();
            const issuedMs = Date.parse(rawIssuedAt);
            if (!Number.isFinite(issuedMs) || issuedMs > (tCheck + MAX_CLOCK_SKEW_MS)) {
                recordSecurityEvent(tCheck, 403, 'previewTokenIssuedInvalid', resolveClientIpInfo(req));
                return sendJson(res, 403, { ok: false, error: 'previewTokenIssuedInvalid' });
            }
            const expiresMs = Date.parse(rawExpiry);
            if (!Number.isFinite(expiresMs) || expiresMs <= issuedMs || tCheck >= expiresMs) {
                return sendJson(res, 403, { ok: false, error: 'previewTokenExpired' });
            }
            if (maxPreviewTokenTtlMs > 0 && ((expiresMs - issuedMs) > maxPreviewTokenTtlMs || (expiresMs - tCheck) > maxPreviewTokenTtlMs)) {
                recordSecurityEvent(tCheck, 403, 'previewTokenTtlTooLong', resolveClientIpInfo(req));
                return sendJson(res, 403, { ok: false, error: 'previewTokenTtlTooLong' });
            }
        } else if (previewToken) {
            if (previewRevoked) {
                return sendJson(res, 403, { ok: false, error: 'previewTokenRevoked' });
            }
            if (rawExpiry) {
                const tCheck = now();
                const expiresMs = Date.parse(rawExpiry);
                if (!Number.isFinite(expiresMs) || tCheck >= expiresMs) {
                    return sendJson(res, 403, { ok: false, error: 'previewTokenExpired' });
                }
            }
        }
        if (previewToken) {
            const provided = getHeader(req, 'x-fenton-preview-token').trim();
            if (!timingSafeMatch(provided, previewToken)) {
                recordSecurityEvent(now(), 403, 'previewUnauthorized', resolveClientIpInfo(req));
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
        const assertModeAgeDomain = (modeName, days) => {
            if (!Number.isSafeInteger(days) || days < 160 || days > (modeName === 'birthsize' ? 295 : 350)) {
                const code = modeName === 'birthsize' ? 'fentonBirthDomain' : 'fentonGrowthDomain';
                throw Object.assign(new Error(code), { code });
            }
        };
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
                        assertModeAgeDomain(normMode, obs.ageDays);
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
                    assertModeAgeDomain(normMode, obs.ageDays);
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
                if (body.birthGestationalDays !== undefined && body.birthGestationalDays !== null) {
                    assertModeAgeDomain(normMode, body.birthGestationalDays);
                }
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

        // 7. Warm-instance circuit-breaker / pending cooldown flush / adaptive sanctions / denial caches (0 Redis commands)
        const tsNow = now();
        const clientInfo = resolveClientIpInfo(req);
        const { ipHash, subnetHash } = clientInfo;

        if (pendingCooldownUntil > 0 && pendingCooldownUntil <= tsNow) {
            pendingCooldownUntil = 0;
        }
        if (pendingCooldownUntil > tsNow) {
            const remaining = pendingCooldownUntil - tsNow;
            if (tsNow >= redisBackoffUntil) {
                const flushed = await persistCooldown(tsNow, remaining);
                if (!flushed) {
                    recordSecurityEvent(tsNow, 503, 'fentonQuotaStoreUnavailable', clientInfo);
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
        if (tsNow < localMonthlyRedisBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localMonthlyRedisBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'monthlyRedisBudgetExceeded' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localDailyBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localDailyBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'dailyQuotaExceeded' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localRedisBudgetBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localRedisBudgetBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'redisBudgetExceeded' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localDistributedShieldUntil) {
            const retryAfter = Math.max(1, Math.ceil((localDistributedShieldUntil - tsNow) / 1000));
            recordSecurityEvent(tsNow, 429, 'distributedAbuseShield', clientInfo);
            return sendJson(res, 429, { ok: false, error: 'distributedAbuseShield' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < localGlobalBlockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((localGlobalBlockedUntil - tsNow) / 1000));
            return sendJson(res, 429, { ok: false, error: 'globalRateLimited' }, { 'Retry-After': String(retryAfter) });
        }
        if (tsNow < redisBackoffUntil) {
            return sendJson(res, 503, { ok: false, error: 'fentonQuotaStoreUnavailable' });
        }

        const subnetSanctionRetry = getSubnetSanctionRetry(subnetHash, tsNow);
        if (subnetSanctionRetry > 0) {
            recordSecurityEvent(tsNow, 429, 'subnetAbuseBlocked', clientInfo);
            return sendJson(res, 429, { ok: false, error: 'subnetAbuseBlocked' }, { 'Retry-After': String(subnetSanctionRetry) });
        }
        const ipSanctionRetry = getIpSanctionRetry(ipHash, tsNow);
        if (ipSanctionRetry > 0) {
            recordSecurityEvent(tsNow, 429, 'rateLimited', clientInfo);
            return sendJson(res, 429, { ok: false, error: 'rateLimited' }, { 'Retry-After': String(ipSanctionRetry) });
        }
        const localRetry = checkLocalIpPrefilter(ipHash, tsNow);
        if (localRetry > 0) {
            const sanctioned = recordOffenseAndSanction(clientInfo, tsNow, localRetry);
            if (sanctioned.subnetBlockedSec > 0) {
                recordSecurityEvent(tsNow, 429, 'subnetAbuseBlocked', clientInfo);
                return sendJson(res, 429, { ok: false, error: 'subnetAbuseBlocked' }, { 'Retry-After': String(sanctioned.subnetBlockedSec) });
            }
            recordSecurityEvent(tsNow, 429, 'rateLimited', clientInfo);
            return sendJson(res, 429, { ok: false, error: 'rateLimited' }, { 'Retry-After': String(sanctioned.ipBlockedSec) });
        }

        // 8. Distributed / instance sliding-window quota, CGNAT-safe subnet aggregation, individual lease & budgets
        let quota;
        try {
            quota = await store.acquire(clientInfo, tsNow, {
                rateMaxPerIp,
                rateMaxSubnet,
                rateMaxGlobal,
                maxConcurrent,
                maxDaily,
                maxRedisDaily,
                maxRedisMonthly,
                envTag,
                windowMs: RATE_WINDOW_MS,
                leaseMs
            });
        } catch (_) {
            redisBackoffUntil = Math.max(redisBackoffUntil, tsNow + redisBackoffMs);
            recordSecurityEvent(tsNow, 503, 'fentonQuotaStoreUnavailable', clientInfo);
            return sendJson(res, 503, { ok: false, error: 'fentonQuotaStoreUnavailable' });
        }
        if (!quota.allowed) {
            const retrySec = Math.max(1, Number(quota.retryAfter) || 3);
            if (quota.code === 'upstreamCooldown') {
                localCooldownUntil = Math.max(localCooldownUntil, tsNow + retrySec * 1000);
            } else if (quota.code === 'globalRateLimited') {
                const shieldTriggered = recordGlobalSubnetHit(subnetHash, tsNow, retrySec);
                localGlobalBlockedUntil = Math.max(localGlobalBlockedUntil, tsNow + Math.min(retrySec, 60) * 1000);
                if (shieldTriggered) {
                    recordSecurityEvent(tsNow, 429, 'distributedAbuseShield', clientInfo);
                    return sendJson(res, 429, { ok: false, error: 'distributedAbuseShield' }, { 'Retry-After': String(Math.min(retrySec, 30)) });
                }
            } else if (quota.code === 'dailyQuotaExceeded') {
                localDailyBlockedUntil = Math.max(localDailyBlockedUntil, tsNow + Math.min(retrySec, 300) * 1000);
            } else if (quota.code === 'redisBudgetExceeded') {
                localRedisBudgetBlockedUntil = Math.max(localRedisBudgetBlockedUntil, tsNow + Math.min(retrySec, 300) * 1000);
            } else if (quota.code === 'monthlyRedisBudgetExceeded') {
                localMonthlyRedisBlockedUntil = Math.max(localMonthlyRedisBlockedUntil, tsNow + Math.min(retrySec, 600) * 1000);
            } else if (quota.code === 'rateLimited' || quota.code === 'subnetRateLimited') {
                const sanctioned = recordOffenseAndSanction(clientInfo, tsNow, retrySec);
                if (sanctioned.subnetBlockedSec > 0) {
                    recordSecurityEvent(tsNow, 429, 'subnetAbuseBlocked', clientInfo);
                    return sendJson(res, 429, { ok: false, error: 'subnetAbuseBlocked' }, { 'Retry-After': String(sanctioned.subnetBlockedSec) });
                }
                const effectiveRetry = quota.code === 'rateLimited' ? sanctioned.ipBlockedSec : retrySec;
                recordSecurityEvent(tsNow, 429, quota.code, clientInfo);
                return sendJson(res, 429, { ok: false, error: quota.code }, { 'Retry-After': String(effectiveRetry) });
            }
            recordSecurityEvent(tsNow, 429, quota.code, clientInfo);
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
    }

    handler.getSecuritySummary = function getSecuritySummary() {
        const t = now();
        while (securityEvents.length && t - securityEvents[0].ts > SECURITY_EVENT_TTL_MS) {
            securityEvents.shift();
        }
        return {
            eventCount: securityEvents.length,
            maxEvents: MAX_SECURITY_EVENTS,
            ipCacheSize: localIpHits.size,
            ipSanctionCount: ipSanctions.size,
            subnetSanctionCount: subnetSanctions.size,
            recentEvents: securityEvents.map(e => ({ ...e }))
        };
    };

    return handler;
}

const defaultHandler = createFentonGatewayHandler();
module.exports = defaultHandler;
module.exports.createFentonGatewayHandler = createFentonGatewayHandler;
module.exports.createUpstashRestStore = createUpstashRestStore;
module.exports.createMemoryStore = createMemoryStore;
module.exports.readBoundedBytes = readBoundedBytes;
module.exports.isValidPdfBuffer = isValidPdfBuffer;
module.exports.isValidJpegBuffer = isValidJpegBuffer;
module.exports.normalizeIpAndSubnet = normalizeIpAndSubnet;
module.exports.parseCanonicalHosts = parseCanonicalHosts;
module.exports.validateCanonicalHost = validateCanonicalHost;
module.exports.resolveClientIp = resolveClientIp;
module.exports.resolveClientIpInfo = resolveClientIpInfo;
module.exports.resolveRedisPrefix = resolveRedisPrefix;
module.exports.resolveSharedRedisPrefix = resolveSharedRedisPrefix;
module.exports.UPSTASH_ACQUIRE_LUA = UPSTASH_ACQUIRE_LUA;
module.exports.UPSTASH_SET_COOLDOWN_LUA = UPSTASH_SET_COOLDOWN_LUA;
module.exports.MAX_CHART_BYTES = MAX_CHART_BYTES;
module.exports.MAX_BODY_BYTES = MAX_BODY_BYTES;
module.exports.MAX_UPSTREAM_CSV_BYTES = MAX_UPSTREAM_CSV_BYTES;
module.exports.MAX_UPSTREAM_JSON_BYTES = MAX_UPSTREAM_JSON_BYTES;
module.exports.MAX_DAILY_REDIS_CMDS = MAX_DAILY_REDIS_CMDS;
module.exports.MAX_MONTHLY_REDIS_CMDS = MAX_MONTHLY_REDIS_CMDS;
module.exports.MAX_PREVIEW_TOKEN_TTL_MS = MAX_PREVIEW_TOKEN_TTL_MS;
module.exports.RATE_MAX_PER_SUBNET = RATE_MAX_PER_SUBNET;
module.exports.MAX_DISTINCT_IPS_PER_SUBNET = MAX_DISTINCT_IPS_PER_SUBNET;
module.exports.MAX_LOCAL_IP_CACHE = MAX_LOCAL_IP_CACHE;
module.exports.MAX_LOCAL_SUBNET_CACHE = MAX_LOCAL_SUBNET_CACHE;
module.exports.MAX_SECURITY_EVENTS = MAX_SECURITY_EVENTS;
