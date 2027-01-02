# État des sources 5.18.1 / actualisations 5.18.2, 5.18.3 et 5.18.4 — 2 janvier 2027

**Actualisation 5.18.4 (2 janvier 2027) :** intégration complète de l'identité visuelle officielle TIL (logo maître SVG/PNG, icônes Web/PWA 32–512 px, variante maskable Android, `favicon.ico` multi-tailles, carte Open Graph/Twitter `1200×630`, ressource publique fixe `email-logo-v1.png` et mise à jour des 13 modèles e-mail Auth FR/EN/AR et des deux fonctions de notification métier), amélioration de la visionneuse Fenton (élargissement dynamique du cadre avec le zoom sans débordement horizontal, rotation `90°` conservée en modale, impression/PDF sur la courbe originale non pivotée) et notification de progression Fenton annulable avec `AbortController` sans bloc interne de formulaire ; aucun changement des moteurs scientifiques (`4.7.0` / `4.2.0`) ni des tables de référence.

**Actualisation 5.18.3 (2 janvier 2027) :** migration complète et vérifiée du contact public Z-score vers `zscore@tilniger.com` (avec test public automatisé permanent), nettoyage éditorial des notes internes dans les pages légales FR/EN/AR et références PCIMA 2025, ajout de la vue d'ensemble en anglais ([OVERVIEW_EN.md](../guides/OVERVIEW_EN.md)), consolidation des preuves prestataires et gouvernance TIL ; aucun changement des moteurs scientifiques (`4.7.0` / `4.2.0`), des tables de référence ni de la visionneuse Fenton.

**Actualisation 5.18.2 (1er janvier 2027) :** enrichissement des pages légales FR/EN/AR (9 sections stables avec sommaire accessible : droits, mineurs, prestataires et conservation, conduite/signalements), ajout du guide [prestataires et conservation](../guides/PRESTATAIRES_ET_CONSERVATION.md) et mise à jour des confirmations en lecture seule ; aucun changement des moteurs scientifiques (`4.7.0` / `4.2.0`), des tables de référence ni de la visionneuse Fenton qualifiée en `5.18.1`.

Correctif d'ergonomie de la visionneuse Fenton et d'harmonisation documentaire. La version 5.18.0 constitue la base de production connue ; vérifier le manifeste du site avant toute annonce de mise en production de 5.18.1. Moteur de croissance 4.7.0 et moteur clinique 4.2.0 inchangés.

| Fonction | Périmètre |
|---|---|
| OMS, CDC, INTERGROWTH | Calcul local sans compte, après installation/chargement complet ; référentiels et limites propres. |
| PCIMA Niger 2023/2025 | Aide clinique bornée avec profil compatible ; pas de prescription ni homologation. |
| Fenton Growth et BirthSize | Option en ligne déjà activée pour le calcul individuel en production 5.18.0 ; lots mixtes et affichage des courbes disponibles selon résultat et image récupérée. La collaboration Fenton doit être distinguée d'une qualification clinique opérationnelle. |
| PDF, CSV, sauvegarde | Exports locaux selon disponibilité des résultats et droits sur les ressources ; .zscore.enc facultatif. DHIS2/SNIS : export préparatoire, pas d'intégration institutionnelle revendiquée. |
| Collaboration | Espace optionnel authentifié ; dépendances distantes, rôles et flux distincts. |

La visionneuse n'effectue aucun appel API : consultation en mémoire, ajustement à 100 %, zoom jusqu'à 500 %, déplacement borné, aperçu modal. La courbe originale disponible reste la source d'export. Les résultats antérieurs ne sont pas recalculés par ce changement.

La preuve des 29 253 comparaisons et des campagnes antérieures concerne les versions et moteurs qualifiés à leurs commits respectifs ; elle ne vaut pas certification clinique. Contrôler les nouveaux changements avec tests publics, vérification numérique, contrôle des droits, build manifeste reproductible et essai navigateur synthétique. Ne pas consommer de quota Fenton pour le zoom ou les tests d'interaction. Les sources sont sous GPLv3 dans leur périmètre ; les droits des tiers restent distincts. Voir [NOTICE](../../NOTICE.md), [confidentialité et conduite](../guides/CONFIDENTIALITE_ET_PREJUDICES.md) et [méthode](../references/METHODE.md).
