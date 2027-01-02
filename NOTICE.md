# Z-score Niger — licence et attributions

Copyright © 2026 Tout Informatique Lazaret (TIL).

Sur décision du titulaire le 20 octobre 2026, le code original de l’application est distribué sous **GNU General Public License, version 3**. Le texte complet est dans [COPYING](COPYING). Cette décision remplace la préparation d’une licence propriétaire, qui n’a pas été publiée.

Cette licence couvre les créations originales du projet : l’interface, les moteurs JavaScript indépendants, les modèles, les services et composants, ainsi que les scripts de construction et les adaptations TIL du rendu PDF. Les éléments tiers conservent leurs auteurs et licences :

- WHO Anthro : GPL version 3 ; WHO AnthroPlus : GPL version 3 ou ultérieure. Tables originales et conversions lisibles fournies.
- jsPDF, AutoTable, fflate et FileSaver : notices MIT respectives conservées. La version PDF TIL exclut les composants MD5, RGBColor amont, HTML et images inutilisés ; ses modifications originales sont sous GPL version 3.
- Amiri : SIL Open Font License 1.1, texte et attributions conservés. L’intégration de ces polices ne change pas la licence des rapports produits.
- fake-indexeddb : Apache-2.0, dépendance des tests uniquement, non livrée dans l’application.
- GIGS : extrait du code R de London School of Hygiene & Tropical Medicine et des auteurs GIGS, GPL version 3 ou ultérieure, commit fb58fe6596d4b289d5362c5efe00f882984d3186. Code original, DESCRIPTION et licence conservés dans tools/reference/intergrowth ; adaptation numérique TIL sous GPL version 3. Profil postnatal INTERGROWTH explicite dans les sources 5.6.0 ; équations runtime et contexte de visite fournis dans les sources correspondantes. Les tables PDF Oxford ne sont pas redistribuées. Voir [INTERGROWTH](docs/references/INTERGROWTH.md).
- Tables LMS CDC 2000 : source Centers for Disease Control and Prevention (CDC), National Center for Health Statistics. Les trois CSV originaux, leur provenance et une conversion hors ligne sont inclus. Leur réutilisation suit les [conditions CDC](https://www.cdc.gov/other/agencymaterials.html), distinctes de la GPL du code original ; aucune notice tierce spécifique n’est présente dans ces CSV. Les calculs du profil CDC et leurs limites sont décrits dans [CDC](docs/references/CDC.md).

Les mentions orientent vers les **sources de la version exacte sur les releases GitHub** : https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator/releases . Chaque release fournit l’archive correspondante, son inventaire et ses empreintes, sans frais ni obligation de contribution. L’archive contient les fichiers nécessaires à la reconstruction, les références originales et les sources de la variante PDF, avec les instructions. Les archives et licences restent aussi embarquées pour la distribution complète hors ligne, sans bouton de téléchargement local dans les mentions. Les outils de construction généraux s’obtiennent séparément dans les versions indiquées.

Les cadres PCIMA Niger janvier 2023 et mars 2025 sont des implémentations TIL indépendantes et bornées, distinctes des tables LMS OMS. Les documents examinés sont attribués au ministère chargé de la Santé et à la Direction de la Nutrition ; leur provenance, empreinte, pagination et les choix de transcription figurent dans [l’inventaire PCIMA](docs/references/PCIMA_SOURCES.json) et les guides [2023](docs/references/PCIMA_NIGER_2023.md) / [2025](docs/references/PCIMA_NIGER_2025.md). La GPLv3 couvre le code original TIL, sans placer les ouvrages sources sous GPL : les PDF complets, illustrations, photos et coordonnées ne sont pas redistribués. Aucune autorisation, validation clinique, certification ou approbation ministérielle n’est revendiquée. Les contradictions connues restent documentées, sans prescription ni admission automatique.

Les données saisies, dossiers d’enfants, sauvegardes privées et documents de terrain ne deviennent pas des logiciels libres et sont exclus de cette archive. Les droits sur les marques et les ressources tierces ne sont pas transférés à TIL ; aucune approbation par l’OMS ou l’UNICEF n’est revendiquée.

**L’utilisation des contenus CDC et des liens correspondants ne constitue aucune approbation du CDC, du HHS ou du gouvernement des États-Unis de cette application, de TIL ou de ses services.** Aucun logo CDC n’est utilisé. Depuis les sources 5.5.0, le projet propose un profil américain explicite, avec références conservées par visite et contrôles numériques distincts de la validation clinique ou physique.

Contact public Z-score : zscore@tilniger.com. Site officiel de l'éditeur : https://tilniger.com/. Application : https://zscore.tilniger.com/.

## Supabase JS SDK (collaborative foundations)

The official pinned `@supabase/supabase-js@2.120.0` browser bundle and MIT/0BSD notices are included without modification to the upstream bundle. The [consolidated notice](src/vendor/supabase/NOTICE-supabase.txt), [provenance](src/vendor/supabase/provenance.json), original npm tarballs, lockfile and offline reconstruction scripts are included in the corresponding-source archive. The personal calculator does not initialize a cloud client automatically. Collaborative features are not qualified for clinical operation.

## Logiciel et services facultatifs

TIL est titulaire du code original, distribué sous GPL-3.0-only (voir COPYING). Conserver les historiques des contributions, attributions et modifications. Cette déclaration ne revendique ni les données des utilisateurs, ni les noms, marques, documents, données et logiciels de tiers. Les graphiques ou captures contenant des éléments tiers exigent un contrôle distinct avant republication. Les icônes et documents originaux TIL intégrés au code suivent la licence indiquée pour celui-ci. Vérifier toute ressource externe avant réemploi.

Le SDK Supabase embarqué conserve ses [notices MIT et 0BSD](src/vendor/supabase/NOTICE-supabase.txt). Les services hébergés, Turnstile, Tally, la messagerie, l’infrastructure de quotas et les prestations du fournisseur Fenton restent sous leurs conditions propres.

Le client et la passerelle écrits par TIL sont distincts du service [FentonGrowth.ca](https://fentongrowth.ca/) de Dr Tanis R. Fenton et collaborateurs. L’accord décrit pour le service gratuit autorise la conservation, l’affichage, l’impression et l’export des résultats individuels et courbes retournés, sous réserve de confidentialité. Aucune table Fenton n’est incluse. Ne pas distribuer les données sources ni réutiliser les accès de TIL. Tout nouvel exploitant doit obtenir son propre accès et vérifier ses conditions, notamment commerciales. La gratuité actuelle ne garantit pas un accès futur.

## Distribution 5.18.3
La GPLv3 du code original n'étend pas ses droits aux services hébergés, aux données des utilisateurs ni aux ressources Fenton retournées. Conserver COPYING, les licences originales (MIT de jsPDF et AutoTable, MIT/0BSD de Supabase, OFL d'Amiri, autres notices tierces dont BSD lorsque applicable) et les attributions du manifeste de distribution. L'outil de visualisation ne modifie pas les images officielles et ne les ajoute pas aux sources publiques. Les attributions des contributeurs restent consultables dans l'historique Git ; aucun titulaire, marque ou autorisation supplémentaire n'est présumé.
