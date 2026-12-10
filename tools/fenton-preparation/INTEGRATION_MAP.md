# Integration boundary map — Fenton 2025
Read-only source inspection at checkpoint 0b1828caa29a690c5a387f141a46855b3e98c571 of feat/collab-ui-ux-preview; main f25d70404ba14c70ec770ae592778c573135e422. Dedicated Fenton branch remains based on R0.111 c86ec573b1c955931db38430fc34713854cab9fc. The current comparison reports shared src/js/workspace-app.js and src/css/workspace.css modified on collaboration (6 commits ahead of R0.111). No rebase/merge/cherry-pick or original source mutation. Do not assume these SHAs remain current.

## Actual integration seams (line references for inspected collaborative SHA)
| Existing path / method | Required integration and guard |
|---|---|
| workspace-app.js:969 renderEntryProfile, 1042 formHTML, 1095 singleHTML | Add reference choice using actual final picker, per-visit consent, fields and mode; keep default/local behavior. Resolve current theme, language, accessibility and final refonte before edits. |
| workspace-app.js:1100 resultsHTML, 1339 batchHTML | Separate external result rendering, exact numeric display, real pagination; preserve existing local results and row-level actions. No clinical classification cast. |
| workspace-app.js:1652 single-form submit | Explicit dispatch only. Current implementation calls engine.calculate for all visits and saveImmediate; route Fenton separately, verify visit revision and workspace scope before commit. |
| workspace-app.js:1653–1658 batch-form submit | Current GrowthEngine.normalize and add-only action; Fenton add must not compute or call API. |
| workspace-app.js:1767 readForms; 1802 retainCalculation; queueSave/saveImmediate | Preserve local visitId, revision, stale checks and journal. Existing retainCalculation expects local result; do not feed external result into it without discriminated schema. |
| workspace-app.js:1976–1979 calculate-batch | Partition selected reference rows, preserve independent local calculations, exact stable mapping, group whole infants, cancel pending after uncertainty and retain completed. |
| workspace-app.js:2018 csv-results; 2107 individualReportDialog; 2162 exportPDF | Dispatch local-only exports unchanged. Native Fenton projection and mixed reports; single visit exports must exclude entire batch documents and receipt. Print/download/selected visit actions after explicit request. |
| workspace-app.js:1539 historyHTML; 2092 exportBackup | Joint design with main conversation; no data or schema migration without coordination. |
| src/js/services/history-manager.js:211 checkChild, 226 checkPair, 238 checkResult | Existing result schema 4 and age domains 2/3, INTERGROWTH special path. Fenton needs an explicit discriminated external record; never disguise as WHO/CDC. |
| src/js/services/transfer-manager.js:3 stores, 17 validator | Existing four stores and streaming validation; explicit coordinated backup/version design needed. Never silently drop Fenton records or feed into existing validator. |
| workspace-app.js:1604 referencesHTML; interface-translations.json | Trilingual source/help copy only after final terms and scientific eligibility confirmed. |
| tools/scripts/build-release.cjs; public allowlists and canonical source ZIP | Regenerate on agreed final branch, no integrity bypass; test-only code never publicly bundled. |

## New guards
Stable opaque visit tokens supplied by trusted local mapping, not request IDs, block all involved visits atomically. Failed/invalid/uncertain upstream response keeps all affected tokens locked; only validated completion or cancellation before send releases. No automatic retry or operator reconciliation yet. Local fixture database is not a cross-device guarantee, cannot defend against clearing local storage, and is not a substitute for server-side authorization/admission. Trusted persistent visit mapping and scope/reconciliation policy remain required.

Individual exports verify complete signed packet, trusted local binding and selected visit authorization, then project only the selected observation into the existing synthetic report candidate. Retain exact provider delta and decimal strings; no other visit, batch document, raw correlation ID or full receipt. A projection is not an independently signed official result. Actual key trust, local binding authentication, user-facing selected identity, final report design and clinical export activation remain unresolved. No official provider call or live data.

## Consolidation order
1. Main conversation confirms stable source base and shared-file ownership; agree personal schema, visit mapping and encrypted packet lifecycle.
2. Integrate feature-disabled real application dispatch and local clinical non-regression, without touching collaboration-specific features.
3. Official API contract, trusted backend/ingress, privacy terms, allowed document retrieval and synthetic provider qualification.
4. Coordinated full runtime/browser/export/restore tests, visual review, release assets, signatures, explicit publication approval.

This file is branch-local preparation, not the master register. No deployment configuration changed.
