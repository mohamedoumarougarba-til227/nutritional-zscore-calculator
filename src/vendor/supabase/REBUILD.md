# Reconstruction reproductible du SDK navigateur `@supabase/supabase-js`

## Inventaire épinglé
- Paquet : `@supabase/supabase-js@2.120.0` (publié le `2026-11-30T11:53:42.419Z`, licence `MIT`)
- Commit source amont (vérifié par attestation SLSA v1) : `164e009e40f1a3e9293ca49af495ed4831e85360`
- Workflow amont : `https://github.com/supabase/supabase-js/.github/workflows/publish.yml`
- Dépendances runtime épinglées :
  - `@supabase/auth-js@2.120.0` (`MIT`)
  - `@supabase/functions-js@2.120.0` (`MIT`)
  - `@supabase/postgrest-js@2.120.0` (`MIT`)
  - `@supabase/realtime-js@2.120.0` (`MIT`)
  - `@supabase/storage-js@2.120.0` (`MIT`)
  - `@supabase/phoenix@0.4.5` (`MIT`)
  - `iceberg-js@0.8.1` (`MIT`)
  - `tslib@2.8.1` (`0BSD`)

## Vérification hors ligne (zéro réseau, zéro installation)
Depuis `.local/supabase-sdk-staging/` :
```powershell
node scripts/rebuild-and-verify.cjs --check
node scripts/verify-offline-bundle.cjs
```
Le mode `--check` vérifie :
1. L'intégrité `sha512` (SRI) et `sha256` des 9 archives `.tgz` dans `tarballs/` face à `lock/package-lock.json` et `vendor-ready/provenance.json`.
2. La reconstruction en mémoire octet pour octet de `vendor-ready/supabase-2.120.0.umd.js`, `vendor-ready/supabase-2.120.0.umd.js.LICENSE.txt` et `vendor-ready/NOTICE-supabase.txt`.
3. L'intégrité `sha256` de l'ensemble des fichiers sources extraits dans `sources/` face à `vendor-ready/sources-manifest.json`.

## Ré-acquisition depuis le lockfile (si reconstruction complète depuis npm)
```powershell
cd lock
npm ci --ignore-scripts --omit=dev --omit=peer
npm audit --omit=dev
npm audit signatures
cd ..\tarballs
# Télécharger les tarballs exacts selon lock/package-lock.json via npm pack --ignore-scripts
cd ..
node scripts/rebuild-and-verify.cjs --build
```

## Notes d'intégration future pour ChatGPT
- Suivre la même convention que `src/vendor/pdf/` (`provenance.json`, notice de licences, entrée dans `tools/scripts/offline-assets.json`, contrôle dans `tools/scripts/audit-licenses.cjs` et `tools/scripts/check-public-files.cjs`).
- Balise `<script>` cible dans `src/index.html` : utiliser `crossorigin="anonymous"` et l'attribut `integrity` `sha384-...` (ou `sha256-...`) fourni dans `vendor-ready/provenance.json`.
- Origine CSP `connect-src` à autoriser de façon stricte (sans wildcard) dans `src/index.html`, `vercel.json`, `tools/reference/vercel-config.json` et `tools/scripts/public-headers.txt` : `https://gvzblriartwetmjbrmid.supabase.co`.
- Le bundle UMD inclut un commentaire final `//# sourceMappingURL=supabase.js.map` ; ce `.map` n'étant pas distribué, les navigateurs peuvent ignorer ce commentaire ou ChatGPT peut décider lors de l'intégration de conserver le fichier strictement verbatim (recommandé pour la correspondance exacte npm).
