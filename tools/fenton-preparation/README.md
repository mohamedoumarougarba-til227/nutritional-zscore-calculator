# Fenton 2025 — independent preparation candidate

Development-only, not a deployed route, not a browser feature and not a scientific implementation. Base: R0.111. No normative tables, provider key, API contract or real data. All mock values are arbitrary synthetic examples; no provider calculations are performed.

Run locally: `node --test tools/fenton-preparation/fenton.test.cjs`.

- contract: internal v1, days, decimal strings, explicit modes, temporary opaque correlation tokens. Conservative age boundaries are provisional; no clinical eligibility claim. Generate identifiers with a cryptographic RNG at the eventual client boundary; never derive them from patient identifiers.
- batch: exact caller-serialized byte measurement, recursive whole-infant grouping (not an optimal bin packing), no request submission. Actual transport serializer and size ceiling await official specification. Ledger is local and in-memory; uncertain is terminal until a future explicit resolution workflow.
- results: internal normalized output, explicit trusted-adapter source and separate reference/API/app versions; no rounding, no classification, no delta recomputation. Missing indicators in inputs omitted, incomplete replies rejected rather than fabricated. Provider missing-result representation and partial replies require official contract and further work.
- gateway: public entry hard disabled; test-only seam accepts no real credentials or network configuration. Admission and release are injectable for tests only, not a production rate limiter. Deadlines, durable quota/concurrency, anti-abuse, transport, and reliable release under process failure remain required before any official adapter.
- documents: strict provisional exact host/path/extension and byte/signature checks only. No download, no redirect following, no malware protection claim. DNS/IP pinning, egress policy, timeouts, decoded-size limits, PDF/image safety and authorized storage remain to qualify.
- history: candidate envelope only; simulated results explicitly refused. No database or backup writes. Future trusted ingress, storage validation and shared schema require coordination.

## Integration points (R0.111)

WorkspaceApp: draftForProfile, formHTML, singleHTML, resultsHTML, batchHTML, historyHTML, referencesHTML, exportBackup, exportPDF, chartsHTML. Keep external calculation asynchronous and separate from ClinicalEngine. Do not append Fenton to GrowthProfile without end-to-end dispatch/validation. Reuse CSV import UX but do not assume current CSV rows() is suitable for the official response; parse only after specification, with field/count/size limits and safe CSV export. Do not route Fenton to LotAnalysis, ReportingExport, local LMS chart generation or local clinical classifiers. HistoryManager.checkChild/checkResult/checkPair/checkWorkspace and TransferManager are shared; no mutation until agreement. Keep existing personal/collaborative scopes separate.

## Release boundary

This folder is intentionally NOT part of the release allowlists, browser HTML, service worker, corresponding-source archive or automatic public test discovery at this checkpoint. No public asset or global configuration changed. Before activating any component, explicitly add reviewed runtime and associated sources/tests to the canonical allowlists, rebuild and qualify release with the project scripts. Test-only adapter must never be imported by runtime. No automatic deployment or merge authorized; Git hosting may independently trigger previews on branch events.

## Next

F02–F03: harden contract with official age/measurement semantics, design durable admission and egress. F04–F06: inspect real UI, obtain important visual decisions, prepare client/result and CSV/document adapters. F07: independent archive tests and shared-schema coordination. F08: FR/EN/AR documentation and scientific references. F09: full grouped qualification, baseline 433 tests and 29,253 numerical comparisons. F10–F12 blocked by official docs, access, qualification and publication permissions. No clinical real data, including pseudonymized, before privacy and responsibilities are clarified; temporary public files are not confidential solely by unique URL.

## Additional isolated preparation candidate

`csv-import.cjs` injects the existing CSV lexer (CSVManager.rows); the local template groups observations without passing local labels into the internal request. It is not the official CSV schema. `ui-state.cjs` is a pure test-only view state; public state remains disabled, stale responses ignored, uncertain submission not retried. `content-draft.md` is trilingual proposed References/Help copy, not published. `integration.test.cjs` covers these components and stricter age/percentile validation. Native combined command: `node --test tools/fenton-preparation/*.test.cjs`. Before any branch promotion, address inherited release archive integrity: the current Vercel preview branch list omits Fenton. Do not bypass checks or modify hosted settings without authorization.

## Advanced independent candidate

- `admission.cjs`: pure atomic-transaction-ready fixed-window state machine; global/actor request and row caps, concurrency, duplicate rejection within window, uncertain reservations retained across rollover, no refunds. Not a durable limiter alone. Concrete transactional backend, trusted actor derivation, anti-abuse, initialization vs outage distinction, clock, cross-window idempotency and operator reconciliation remain required. Test quotas are synthetic.
- `request-control.cjs`: test-only timeout orchestration; pre-dispatch cancellation vs uncertain outcome; late completion ignored. No real transport or network deadline enforcement.
- `csv-observed.cjs`: three known web Growth export layouts, existing CSV lexer, exact numerical text and delta presence, reject formulas/unknown/oversized fields; numerical export excludes dates, titles and identifiers. Not an API decoder, no Birthsize or automatic clinical correlation.
- `archive-contract.cjs`: independent envelope shape check, simulation rejected, no actual storage or shared backup changes. A provenance string is not authenticity proof. Trusted ingress required before any official persistence.
- Native tests: `node --test tools/fenton-preparation/*.test.cjs`. Public qualification remains separate; inherited Preview failure is not suppressed.


## Transport, batch orchestration, result view and archive codec

- `document-transport.cjs`: isolated Node HTTPS retrieval candidate, direct validated IPv4 connection with original hostname TLS verification, no redirects, credentials, proxy or cache, strict host/path, timeout spanning DNS and reads, MIME/size/signature checks and SHA-256. Returns quarantined bytes only; no URL in result. All network I/O is mocked in tests. IPv6 intentionally refused pending review. A real host policy, platform egress qualification, actual PDF/image inspection and explicit privacy approval remain required. No route or enabled production configuration.
- `batch-client.cjs`: unique per-packet correlation and exact serialized size after assignment, whole infant grouping, one-shot sequential simulated execution, confirmed partial results retained, remaining packets cancelled after uncertainty/error. No actual provider adapter or durable queue. The serializer is injected. Future integration must couple each packet to durable admission, authorization, deadlines and the official response contract.
- `result-view.cjs`: pure result model and escaped trilingual HTML fragment using the existing card/notice/table classes, BDI/RTL, exact scores/deltas and separate provenance versions; no clinical classification, no normative charts. Not installed in WorkspaceApp; owner visual review and browser checks required.
- `archive-codec.cjs`: independent candidate-only plaintext envelope with size cap, SHA-256 corruption check and mandatory injected trusted verification; no actual persistence, encryption, verifier or shared backup integration. Test fixtures are synthetic even when testing the future official shape. No data stored.
- Tests: `node --test tools/fenton-preparation/*.test.cjs`. No real Fenton requests; no changes to existing engines or collaboration.

- `individual.cjs`: exact power-of-ten unit conversion, separate Birthsize/elapsed/PMA input pathways and cryptographically generated IDs required at the future client boundary (tokenFactory injected; no patient identifiers accepted). `form-view.cjs`: isolated FR/EN/AR entry fragment using real WorkspaceApp classes, no form submission, calculation and CSV action disabled. This is a visual proposal, not a public integration or a browser-qualified UI.

The complete synthetic longitudinal and mixed web-export fixtures are checked against the observed December 2026 examples (not live API validation); the observed delta -0.190 is preserved rather than recomputed from rounded Z-scores. Native CI also rebuilds the inherited release only in its disposable checkout, then runs the original public suite and package checks. No public allowlist or deployed configuration is changed.
