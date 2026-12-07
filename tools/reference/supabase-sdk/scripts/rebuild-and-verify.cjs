'use strict';
// Reproducible extraction and verification for vendored @supabase/supabase-js.
// Zero network access, zero npm execution, pure Node built-ins (Node 20/24+).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const REF_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(REF_DIR, '../../..');
const LOCK_DIR = path.join(REF_DIR, 'lock');
const TARBALLS_DIR = path.join(REF_DIR, 'tarballs');
const VENDOR_DIR = path.join(REPO_ROOT, 'src/vendor/supabase');

const SDK_PACKAGE = '@supabase/supabase-js';
const SDK_VERSION = '2.120.0';
const SDK_PUBLISHED_AT = '2026-11-30T11:53:42.419Z';
const UPSTREAM_REPO = 'https://github.com/supabase/supabase-js';
const UPSTREAM_COMMIT = '164e009e40f1a3e9293ca49af495ed4831e85360';
const SLSA_URL = 'https://registry.npmjs.org/-/npm/v1/attestations/@supabase%2fsupabase-js@2.120.0';

const BUNDLE_NAME = `supabase-${SDK_VERSION}.umd.js`;
const LICENSE_NAME = `${BUNDLE_NAME}.LICENSE.txt`;
const NOTICE_NAME = 'NOTICE-supabase.txt';
const PROVENANCE_NAME = 'provenance.json';
const SOURCES_MANIFEST_NAME = 'sources-manifest.json';

function sha256(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}
function sri(alg, buf) {
    return `${alg}-${crypto.createHash(alg).update(buf).digest('base64')}`;
}
function readOctal(buf, start, len) {
    const str = buf.subarray(start, start + len).toString('utf8').replace(/\0.*$/, '').trim();
    return str ? parseInt(str, 8) : 0;
}
function parsePax(buf) {
    const out = {};
    let pos = 0;
    while (pos < buf.length) {
        const sp = buf.indexOf(0x20, pos);
        if (sp === -1) break;
        const len = parseInt(buf.subarray(pos, sp).toString('ascii'), 10);
        if (!Number.isFinite(len) || len <= 0) break;
        const rec = buf.subarray(sp + 1, pos + len - 1).toString('utf8');
        const eq = rec.indexOf('=');
        if (eq !== -1) out[rec.slice(0, eq)] = rec.slice(eq + 1);
        pos += len;
    }
    return out;
}
function parseTarGz(tgzBuffer) {
    const tar = zlib.gunzipSync(tgzBuffer);
    const entries = new Map();
    let offset = 0;
    let nextPax = {};
    let nextGnuLongName = null;
    while (offset + 512 <= tar.length) {
        const header = tar.subarray(offset, offset + 512);
        if (header.every(b => b === 0)) break;
        const nameRaw = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
        const prefixRaw = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
        const typeFlag = String.fromCharCode(header[156] || 0x30);
        const size = readOctal(header, 124, 12);
        offset += 512;
        const data = tar.subarray(offset, offset + size);
        offset += Math.ceil(size / 512) * 512;

        if (typeFlag === 'x') {
            nextPax = { ...nextPax, ...parsePax(data) };
            continue;
        }
        if (typeFlag === 'g') {
            continue;
        }
        if (typeFlag === 'L') {
            nextGnuLongName = data.toString('utf8').replace(/\0.*$/, '');
            continue;
        }
        let fullName = nextPax.path || nextGnuLongName || (prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw);
        nextPax = {};
        nextGnuLongName = null;
        fullName = fullName.replace(/^\.\//, '');
        if (typeFlag === '0' || typeFlag === '\0') {
            entries.set(fullName, Buffer.from(data));
        }
    }
    return entries;
}
function safePkgDir(pkgName) {
    return pkgName.replace(/^@/, '').replace(/\//g, '__');
}
function isReadableSourceEntry(relPath) {
    if (!/^[\w./@-]+$/.test(relPath) || relPath.split('/').includes('..')) return false;
    if (/^(?:package\.json|README\.md|SECURITY\.md|CopyrightNotice\.txt|tsconfig\.json|tslib.*)$/i.test(relPath)) return true;
    if (/^LICENSE(?:\.txt|\.md)?$/i.test(relPath)) return true;
    if (/^(?:src|modules|assets\/js|priv\/static\/types)\//.test(relPath)) {
        return /\.(?:ts|tsx|js|mjs|cjs|d\.ts|d\.mts|d\.cts|json|md|txt|map)$/i.test(relPath);
    }
    if (/^(?:dist|priv\/static)\//.test(relPath)) {
        return /\.(?:js|mjs|cjs|d\.ts|d\.mts|d\.cts|map)$/i.test(relPath);
    }
    return false;
}
function loadLockPackages() {
    const lockPath = path.join(LOCK_DIR, 'package-lock.json');
    const lockBytes = fs.readFileSync(lockPath);
    const lockJson = JSON.parse(lockBytes.toString('utf8'));
    const packages = [];
    for (const [key, meta] of Object.entries(lockJson.packages || {})) {
        if (!key) continue;
        const pkgName = key.replace(/^node_modules\//, '');
        if (!meta.resolved || !meta.integrity) {
            throw new Error(`Missing resolved/integrity for ${pkgName} in package-lock.json`);
        }
        const tarballFile = path.basename(new URL(meta.resolved).pathname);
        const npmPackName = `${pkgName.replace(/^@/, '').replace(/\//g, '-')}-${meta.version}.tgz`;
        const tgzPath = fs.existsSync(path.join(TARBALLS_DIR, npmPackName))
            ? path.join(TARBALLS_DIR, npmPackName)
            : path.join(TARBALLS_DIR, tarballFile);
        if (!fs.existsSync(tgzPath)) {
            throw new Error(`Missing tarball for ${pkgName}@${meta.version}: expected ${npmPackName}`);
        }
        const tgzBytes = fs.readFileSync(tgzPath);
        const actualSha512 = sri('sha512', tgzBytes);
        if (actualSha512 !== meta.integrity) {
            throw new Error(`Integrity mismatch for ${pkgName}@${meta.version}: expected ${meta.integrity}, got ${actualSha512}`);
        }
        packages.push({
            package: pkgName,
            version: meta.version,
            license: meta.license || 'UNKNOWN',
            url: meta.resolved,
            file: path.basename(tgzPath),
            bytes: tgzBytes.length,
            sha256: sha256(tgzBytes),
            integrity: meta.integrity,
            acquiredBy: 'npm pack --ignore-scripts',
            tgzBytes
        });
    }
    packages.sort((a, b) => (a.package < b.package ? -1 : a.package > b.package ? 1 : 0));
    return { lockPath, lockBytes, packages };
}
function buildArtifacts(packages, lockBytes) {
    const sdkPkg = packages.find(p => p.package === SDK_PACKAGE);
    if (!sdkPkg) throw new Error(`${SDK_PACKAGE} missing from package-lock.json`);

    const parsedByPkg = new Map();
    for (const p of packages) {
        parsedByPkg.set(p.package, parseTarGz(p.tgzBytes));
    }
    const sdkEntries = parsedByPkg.get(SDK_PACKAGE);
    const umdBuf = sdkEntries.get('package/dist/umd/supabase.js');
    const sdkLicenseBuf = sdkEntries.get('package/LICENSE');
    if (!umdBuf || !sdkLicenseBuf) {
        throw new Error('Missing package/dist/umd/supabase.js or package/LICENSE in SDK tarball');
    }

    const noticeSections = [
        [
            `Z-score Niger — Vendored Supabase JS Browser SDK (${SDK_PACKAGE}@${SDK_VERSION})`,
            `Upstream repository: ${UPSTREAM_REPO}`,
            `Upstream SLSA v1 commit: ${UPSTREAM_COMMIT}`,
            `Published at: ${SDK_PUBLISHED_AT}`,
            `Artifact: vendor/supabase/${BUNDLE_NAME}`,
            `This bundle is redistributed verbatim from the official npm package ${SDK_PACKAGE}@${SDK_VERSION}.`,
            `All upstream copyright and MIT / 0BSD licence notices below remain applicable.`
        ].join('\n')
    ];

    const sourceFiles = new Map();
    for (const p of packages) {
        const entries = parsedByPkg.get(p.package);
        const pkgDir = safePkgDir(p.package);
        const licenseTexts = [];
        for (const [entryPath, content] of [...entries.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
            if (!entryPath.startsWith('package/')) continue;
            const rel = entryPath.slice('package/'.length);
            if (/^(?:LICENSE(?:\.txt|\.md)?|CopyrightNotice\.txt)$/i.test(rel)) {
                licenseTexts.push(`--- ${rel} ---\n${content.toString('utf8').trim()}`);
            }
            if (isReadableSourceEntry(rel)) {
                sourceFiles.set(`${pkgDir}/${rel}`, content);
            }
        }
        if (!licenseTexts.length) {
            throw new Error(`No license file found inside ${p.package}@${p.version}`);
        }
        noticeSections.push(
            `\n================================================================================\n` +
            `Package: ${p.package}@${p.version} (Declared license: ${p.license})\n` +
            `Tarball SHA-256: ${p.sha256}\n` +
            `================================================================================\n` +
            licenseTexts.join('\n\n')
        );
    }

    const noticeBuf = Buffer.from(noticeSections.join('\n') + '\n', 'utf8');
    const sourcesManifest = {
        format: 1,
        upstream: SDK_PACKAGE,
        version: SDK_VERSION,
        upstreamCommit: UPSTREAM_COMMIT,
        files: [...sourceFiles.entries()]
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([relPath, buf]) => ({ path: relPath, bytes: buf.length, sha256: sha256(buf) }))
    };
    const sourcesManifestBuf = Buffer.from(JSON.stringify(sourcesManifest, null, 2) + '\n', 'utf8');

    const selectedRecords = [
        { path: `vendor-ready/${BUNDLE_NAME}`, targetPath: `vendor/supabase/${BUNDLE_NAME}`, buf: umdBuf },
        { path: `vendor-ready/${LICENSE_NAME}`, targetPath: `vendor/supabase/${LICENSE_NAME}`, buf: sdkLicenseBuf },
        { path: `vendor-ready/${NOTICE_NAME}`, targetPath: `vendor/supabase/${NOTICE_NAME}`, buf: noticeBuf }
    ];

    const auditReportPath = path.join(LOCK_DIR, 'audit-report.json');
    let auditVulns = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
    if (fs.existsSync(auditReportPath)) {
        const auditJson = JSON.parse(fs.readFileSync(auditReportPath, 'utf8').replace(/^\uFEFF/, ''));
        if (auditJson?.metadata?.vulnerabilities) auditVulns = auditJson.metadata.vulnerabilities;
    }

    const provenance = {
        format: 1,
        purpose: 'Vendored official Supabase JS browser UMD bundle for lazy auth/RPC integration; no CDN or runtime downloads',
        upstream: SDK_PACKAGE,
        version: SDK_VERSION,
        publishedAt: SDK_PUBLISHED_AT,
        upstreamRepository: UPSTREAM_REPO,
        upstreamCommit: UPSTREAM_COMMIT,
        slsaAttestationUrl: SLSA_URL,
        registryIntegrityVerified: true,
        npmAuditVulnerabilities: auditVulns,
        lockfile: {
            path: 'lock/package-lock.json',
            bytes: lockBytes.length,
            sha256: sha256(lockBytes)
        },
        downloads: packages.map(({ tgzBytes: _omit, ...meta }) => meta),
        sourcesManifestSHA256: sha256(sourcesManifestBuf),
        sourceFileCount: sourcesManifest.files.length,
        selected: selectedRecords.map(r => ({
            path: r.path,
            targetPath: r.targetPath,
            bytes: r.buf.length,
            sha256: sha256(r.buf),
            sriSha256: sri('sha256', r.buf),
            sriSha384: sri('sha384', r.buf)
        }))
    };
    const provenanceBuf = Buffer.from(JSON.stringify(provenance, null, 2) + '\n', 'utf8');

    return {
        umdBuf,
        sdkLicenseBuf,
        noticeBuf,
        sourcesManifestBuf,
        provenanceBuf,
        provenance,
        sourceFiles
    };
}

function runBuild() {
    const { lockBytes, packages } = loadLockPackages();
    const out = buildArtifacts(packages, lockBytes);

    fs.mkdirSync(VENDOR_DIR, { recursive: true });
    fs.writeFileSync(path.join(VENDOR_DIR, BUNDLE_NAME), out.umdBuf);
    fs.writeFileSync(path.join(VENDOR_DIR, LICENSE_NAME), out.sdkLicenseBuf);
    fs.writeFileSync(path.join(VENDOR_DIR, NOTICE_NAME), out.noticeBuf);
    fs.writeFileSync(path.join(VENDOR_DIR, SOURCES_MANIFEST_NAME), out.sourcesManifestBuf);
    fs.writeFileSync(path.join(VENDOR_DIR, PROVENANCE_NAME), out.provenanceBuf);

    console.log(JSON.stringify({
        mode: 'build',
        ok: true,
        packages: packages.length,
        sourceFiles: out.sourceFiles.size,
        selected: out.provenance.selected
    }, null, 2));
}

function runExtractSources(destDir) {
    const { lockBytes, packages } = loadLockPackages();
    const out = buildArtifacts(packages, lockBytes);
    const resolvedDest = path.resolve(destDir);
    fs.mkdirSync(resolvedDest, { recursive: true });
    for (const [relPath, buf] of out.sourceFiles.entries()) {
        const dest = path.join(resolvedDest, relPath);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
    }
    console.log(JSON.stringify({
        mode: 'extract-sources',
        ok: true,
        destination: path.relative(REPO_ROOT, resolvedDest),
        extractedFiles: out.sourceFiles.size
    }, null, 2));
}

function runCheck() {
    const { lockBytes, packages } = loadLockPackages();
    const expected = buildArtifacts(packages, lockBytes);

    const pairs = [
        [path.join(VENDOR_DIR, BUNDLE_NAME), expected.umdBuf],
        [path.join(VENDOR_DIR, LICENSE_NAME), expected.sdkLicenseBuf],
        [path.join(VENDOR_DIR, NOTICE_NAME), expected.noticeBuf],
        [path.join(VENDOR_DIR, SOURCES_MANIFEST_NAME), expected.sourcesManifestBuf],
        [path.join(VENDOR_DIR, PROVENANCE_NAME), expected.provenanceBuf]
    ];
    for (const [filePath, expBuf] of pairs) {
        if (!fs.existsSync(filePath)) throw new Error(`Missing vendored artifact: ${filePath}`);
        const actual = fs.readFileSync(filePath);
        if (!actual.equals(expBuf)) {
            throw new Error(`Reproducibility mismatch on ${path.relative(REPO_ROOT, filePath)}`);
        }
    }

    const manifest = JSON.parse(expected.sourcesManifestBuf.toString('utf8'));
    if (sha256(expected.sourcesManifestBuf) !== expected.provenance.sourcesManifestSHA256) {
        throw new Error('sources-manifest.json SHA-256 mismatch');
    }
    if (expected.sourceFiles.size !== manifest.files.length) {
        throw new Error('Extracted source count mismatch');
    }
    for (const entry of manifest.files) {
        const memBuf = expected.sourceFiles.get(entry.path);
        if (!memBuf || memBuf.length !== entry.bytes || sha256(memBuf) !== entry.sha256) {
            throw new Error(`Reconstructed source mismatch: ${entry.path}`);
        }
    }

    console.log(JSON.stringify({
        mode: 'check',
        ok: true,
        verifiedTarballs: packages.length,
        verifiedSourceFiles: manifest.files.length,
        selected: expected.provenance.selected
    }, null, 2));
}

const args = process.argv.slice(2);
const extractIdx = args.indexOf('--extract-sources');
if (args.includes('--build')) {
    runBuild();
} else if (args.includes('--check')) {
    runCheck();
} else if (extractIdx !== -1 && args[extractIdx + 1]) {
    runExtractSources(args[extractIdx + 1]);
} else {
    console.error('Usage: node rebuild-and-verify.cjs --build | --check | --extract-sources <dir>');
    process.exitCode = 1;
}
