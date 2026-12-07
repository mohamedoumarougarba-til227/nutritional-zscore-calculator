# Supabase browser SDK — reproducible vendor verification

Official @supabase/supabase-js 2.120.0, MIT; nine pinned packages including tslib 0BSD. See provenance.json and NOTICE-supabase.txt. The UMD artifact is verbatim from the upstream npm tarball.

From the repository root, with Node 20 or 24:
```sh
node tools/reference/supabase-sdk/scripts/rebuild-and-verify.cjs --check
node tools/reference/supabase-sdk/scripts/verify-offline-bundle.cjs
```
The check reads the dedicated lockfile and the nine original tarballs under tools/reference/supabase-sdk, reconstructs all five vendor artifacts byte for byte, and verifies 552 readable source entries. Use --extract-sources with a new empty output directory to extract these files. No network, npm install or external tool is required. Use --build only for an explicitly intended regeneration, not to conceal a failed check.

The source archive includes the tarballs, lockfile, source manifest, reproducibility scripts and licence notices. The normal browser distribution includes only the UMD, notices and provenance. The adapter is initialized only after an explicit cloud action; no clinical cloud operation is authorized by packaging the SDK.
