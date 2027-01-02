# Z-score Niger — English Overview & Technical Reference

Version **5.18.3** (2 January 2027) · Combined growth engine **4.7.0** · Clinical screening engine **4.2.0**.  
Official site: [zscore.tilniger.com](https://zscore.tilniger.com/) · Publisher: [Tout Informatique Lazaret (TIL)](https://tilniger.com/) · Public project contact: [zscore@tilniger.com](mailto:zscore@tilniger.com).

> **Clinical disclaimer**: Z-score Niger calculates anthropometric indicators and bounded screening criteria from entered values. It does **not** constitute a medical diagnosis, admission decision, therapeutic prescription, clinical validation, or WHO/UNICEF/ministerial certification.

## 1. Scope: Open-Source Local-First Core vs. Optional Online Services

Z-score Niger separates its **open-source local-first core** from optional remote services:

| Layer | Capabilities | Account / Cloud Required | Licensing & Terms |
|---|---|---|---|
| **Open-Source Core** | WHO 2006 (< 5 years), WHO 2007 (5–19 years), CDC 2000 + Extended BMI 2022 (24–239 months), INTERGROWTH-21st postnatal (27–64 weeks PMA), bounded Niger PCIMA 2023/2025 screening contexts, individual & batch processing (up to 50,000 CSV rows split into 5,000-row active batches), growth charts, PDF/CSV/JSON exports, `.zscore` / AES-256-GCM `.zscore.enc` backups, preparatory DHIS2 aggregate export, FR/EN/AR RTL, offline PWA | **No** (100% local in the browser after initial load) | Original code: **GNU GPL-3.0-only** ([COPYING](../../COPYING)). Upstream libraries/datasets retain their original licences ([NOTICE.md](../../NOTICE.md)). |
| **Optional Fenton 2025** | Online preterm Growth & BirthSize calculations and official charts via the official [FentonGrowth.ca](https://FentonGrowth.ca) API through a server gateway | Internet + explicit user confirmation per operation | Third-party API terms (written non-commercial authorisation). No Fenton LMS tables are embedded or redistributed. Offline mode never simulates or substitutes Fenton scores. |
| **Optional Collaboration** | Multi-organisation / multi-service authenticated workspaces, invitations, role-based access control (PostgreSQL RLS) | Authenticated account (Supabase, Brevo transactional email, Cloudflare Turnstile) | Distinct remote hosting and service terms ([PRESTATAIRES_ET_CONSERVATION.md](PRESTATAIRES_ET_CONSERVATION.md)). Never required for local use; local records are never uploaded automatically. |

## 2. Platform Independence & Self-Hosting Without Cloud Services

The core application consists of static HTML, CSS, JavaScript, and local JSON reference tables under `src/`. It runs on **any standard static HTTP/HTTPS server** with zero proprietary cloud dependencies and zero npm installation required at runtime.

### Run Locally (No Cloud, No npm Install)

Requirement: **Node.js 20+** (or any static HTTP server such as Python 3).

```sh
# Option A: built-in Node.js static server (verifies release integrity first)
npm start

# Option B: standard Python static file server bound to localhost
python3 -m http.server 8858 --directory src --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/` (Option A) or `http://127.0.0.1:8858/` (Option B). To operate strictly air-gapped or cloud-free, do not deploy `/api/*` routes, do not configure external API keys, and enforce a restrictive network/CSP policy (`connect-src 'self'`). Local WHO, CDC, INTERGROWTH, PCIMA screening, backups, CSV, and PDF exports function fully offline after initial load.

### Reproducible Build & Independent Verification

```sh
# Verify 29,253 independent numerical reference comparisons (zero npm install, offline)
npm run verify:public

# Verify release manifest hashes, SRI pins, public allowlist, and third-party notices
npm run check:release
npm run check:public -- --tracked
npm run audit:licenses

# Regenerate release manifest, service worker, legal pages, and GPL source archives
npm run build:release

# Run the complete synthetic public test suite (requires devDependency fake-indexeddb)
npm ci --ignore-scripts
npm test
```

Every signed GitHub release (`https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator/releases`) provides the corresponding GPL source archive (`zscore-sources-<version>.zip`) and its SHA-256 inventory (`zscore-sources-<version>.json`) for offline rebuild.

## 3. Open Licensing & Clear Ownership

- **Copyright Owner**: **Tout Informatique Lazaret (TIL)**, Niamey, Niger (RCCM `NE-NIM-01-2023-A10-01440`, NIF `102382/P`, [tilniger.com](https://tilniger.com/)).
- **Original Code Licence**: **GNU General Public License v3.0 only (`GPL-3.0-only`)** — see [COPYING](../../COPYING), [NOTICE.md](../../NOTICE.md), and [DISTRIBUTION_GPL.md](../references/DISTRIBUTION_GPL.md).
- **Upstream Components (licences and notices preserved verbatim)**:
  - WHO Anthro LMS tables (`GPL-3.0`), WHO AnthroPlus LMS tables (`GPL-3.0-or-later`).
  - INTERGROWTH-21st postnatal equations from LSHTM/GIGS (`GPL-3.0-or-later`, commit `fb58fe6596d4b289d5362c5efe00f882984d3186`).
  - CDC 2000 LMS & Extended BMI 2022 data files (US CDC/NCHS public materials; non-endorsement notice preserved).
  - jsPDF 4.2.1 (report-only TIL build), AutoTable 5.0.8, fflate 0.8.2 (`MIT`).
  - Amiri Regular/Bold Arabic fonts (`SIL OFL 1.1`).
  - `@supabase/supabase-js` 2.120.0 (`MIT` / `0BSD`, optional collaboration SDK).
  - `fake-indexeddb` 6.2.5 (`Apache-2.0`, development/test dependency only).
- **Excluded Third-Party Assets**: Full Niger PCIMA PDFs (no redistribution licence established; only bounded original screening logic and provenance metadata are included) and Fenton 2025 LMS tables (accessed strictly online via the official API).

## 4. Scientific Standards & Verification

- **WHO 2006 & 2007** (`docs/references/METHODE.md`), **CDC 2000 / Extended BMI 2022** (`docs/references/CDC.md`), **INTERGROWTH-21st** (`docs/references/INTERGROWTH.md`), **Niger PCIMA 2023 & 2025** (`docs/references/PCIMA_NIGER_2023.md`, `docs/references/PCIMA_NIGER_2025.md`, `docs/references/PCIMA_SOURCES.json`).
- Verified offline by `29,253` independent numerical comparisons (`npm run verify:public`, maximum raw deviation `4.83e-13` against pinned reference oracles) and over `610` automated synthetic public tests.

## 5. Non-PII Data Extraction & Open Formats

All data can be extracted at any time in open, documented, non-proprietary formats ([FORMAT_SAUVEGARDE.md](../references/FORMAT_SAUVEGARDE.md), [INTEROPERABILITE.md](../references/INTEROPERABILITE.md)):
- **Full workspace backups**: `.zscore` (newline-delimited JSON with SHA-256 footer) and optional password-protected `.zscore.enc` (AES-256-GCM; passphrase never stored).
- **Tabular exports**: UTF-8 CSV (individual results, batch results, batch quality review `review_codes`, and de-identified `zscore-analysis-preparation` CSV with `sampling_design=not-provided`).
- **Aggregate & preparatory DHIS2 JSON/CSV**: `zscore-measurement-aggregate` (`unit: measurement-rows`) and local DHIS2 payload preparation from a user-supplied mapping file (no automatic upload or institutional SNIS integration claimed).
- **Reports**: Multilingual PDF (FR/EN/AR RTL) generated client-side.

## 6. Privacy, Security, Conduct & Child Safety

- **Public Legal & Privacy Pages (FR / EN / AR RTL, offline-capable)**:
  - English: [legal-en.html](https://zscore.tilniger.com/legal-en.html) · French: [legal.html](https://zscore.tilniger.com/legal.html) · Arabic: [legal-ar.html](https://zscore.tilniger.com/legal-ar.html).
- **Privacy, Conduct, Rights & Appeals Guide**: [CONFIDENTIALITE_ET_PREJUDICES.md](CONFIDENTIALITE_ET_PREJUDICES.md).
- **Providers & Data Retention Inventory**: [PRESTATAIRES_ET_CONSERVATION.md](PRESTATAIRES_ET_CONSERVATION.md).
- **Security Vulnerability Reporting**: [SECURITY.md](../../SECURITY.md) & [GitHub Private Security Advisories](https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator/security/advisories/new).
- **Contribution Rules & Code of Conduct**: [CONTRIBUTING.md](../../CONTRIBUTING.md).
- **Dedicated Confidential Contact**: [zscore@tilniger.com](mailto:zscore@tilniger.com) (never include real patient records, passwords, or secrets in emails, issues, or feedback forms).

## 7. Full Documentation Index

- User guide (FR): [GUIDE_UTILISATEUR.md](GUIDE_UTILISATEUR.md)
- Administrator & self-hosting guide (FR): [GUIDE_ADMINISTRATEUR.md](GUIDE_ADMINISTRATEUR.md)
- Scope & verification (FR): [PERIMETRE_ET_VERIFICATION.md](PERIMETRE_ET_VERIFICATION.md)
- Full documentation portal: [docs/README.md](../README.md)
