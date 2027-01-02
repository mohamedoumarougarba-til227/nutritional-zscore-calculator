# Z-score Niger

**[Essayer l’application](https://zscore.tilniger.com/) · [English Overview](docs/guides/OVERVIEW_EN.md) · [Versions et sources](https://github.com/mohamedoumarougarba-til227/nutritional-zscore-calculator/releases) · [Méthode et limites](docs/references/METHODE.md) · [Contribuer](CONTRIBUTING.md)**

Application web avec un cœur local gratuit sans compte pour calculer les indicateurs de croissance OMS selon l’âge, conserver le travail localement et exporter les résultats. Interface français, anglais et arabe, thèmes clair/sombre et fonctionnement hors ligne après chargement.

*Offline-first WHO / CDC growth Z-score calculator — local records, FR/EN/AR. Local use requires no account. Online Fenton 2025 and shared workspaces are optional.*

**Site officiel :** [zscore.tilniger.com](https://zscore.tilniger.com/) · **Éditeur :** [Tout Informatique Lazaret](https://tilniger.com/) · **Contact Z-score :** [zscore@tilniger.com](mailto:zscore@tilniger.com). Les anciennes URL `vercel.app` ne constituent plus les adresses publiques officielles. Cette migration de domaine ne transfère pas les dossiers enregistrés dans le navigateur : la connexion à un espace partagé ne récupère pas les dossiers locaux.

Le cadre facultatif [PCIMA Niger janvier 2023](docs/references/PCIMA_NIGER_2023.md) ajoute une aide limitée au dépistage pédiatrique et un circuit particulier pour les nourrissons/enfants de moins de 3 kg. Les règles OMS générales et les anciennes visites sont conservées. Ce lot de développement ne constitue pas une prise en charge PCIMA intégrale ni une validation clinique ; l’édition nationale applicable reste à confirmer.

Version des sources de l’interface : **5.18.3** ; moteur combiné : **4.7.0**. La version hébergée se vérifie dans son pied de page et peut différer d’un checkout de développement. OMS Child Growth Standards avant 60 mois moyens : poids/âge, taille/âge, poids/longueur-taille et IMC/âge. OMS 2007 de 60 à moins de 229 mois : taille/âge et IMC/âge, poids/âge avant 121 mois. Aucun poids/taille extrapolé après cinq ans. Centiles OMS entre −3 et +3. Profil américain explicite : OMS avant 24 mois, puis CDC 2000 et IMC étendu 2022 de 24 à moins de 240 mois ; catégories CDC séparées du dépistage OMS. Les quatre mesures complémentaires facultatives et leurs domaines sont décrits dans [Méthode](docs/references/METHODE.md).

Un [profil INTERGROWTH postnatal](docs/references/INTERGROWTH.md) explicite ajoute poids, longueur couchée et périmètre crânien selon le PMA exact 27–64 semaines, sans catégories cliniques OMS transposées.

Le lot propose aussi une revue technique sans déduplication automatique et un CSV de préparation d’analyse sans noms/identifiants, avec plan de sondage explicitement non fourni. Voir [interopérabilité](docs/references/INTEROPERABILITE.md).

En usage personnel, les profils OMS, CDC et INTERGROWTH se calculent localement. L’option Fenton 2025 utilise une passerelle distante après confirmation. Les espaces collaboratifs emploient un compte et une base distante distincte. Un seul format de sauvegarde complète est pris en charge : `.zscore`, avec protection facultative `.zscore.enc`. L’application comprend PB et aide à l’orientation OMS 6–59 mois, observations cliniques explicites et export agrégé préparatoire DHIS2 sans envoi automatique. Les recommandations proposées restent distinctes des décisions et prescriptions du soignant.

L’hébergeur peut traiter les requêtes HTTP et journaux techniques. Le stockage reste accessible aux personnes utilisant le même profil de navigateur ; protéger le poste et les exports. **Cet outil ne remplace ni l’examen, ni le protocole applicable, ni une décision du professionnel. Aucune certification OMS ou validation clinique indépendante n’est revendiquée.**


## Périmètre et usages

[Guide des flux et de la conduite](docs/guides/GUIDE_ADMINISTRATEUR.md) · [Portabilité](docs/references/INTEROPERABILITE.md) · [Droits](NOTICE.md). Le logiciel soutient la cible [2.2](https://sdgs.un.org/goals/goal2) par le calcul des indicateurs de croissance et la cible [3.8](https://sdgs.un.org/goals/goal3) par l’accès hors ligne à un outil de suivi. Ces usages ne démontrent ni impact sanitaire ni adoption nationale. Les fonctions distantes sont facultatives et les références conservent leurs conditions propres.

## Aperçu avec données fictives

Ces vues illustrent des parcours antérieurs. Se référer au guide pour les commandes actuelles.

Interface 5.7.1, moteur 4.4.0 : exemples réellement calculés dans le navigateur, sans dossier patient. Les captures illustrent l’interface ; elles ne constituent pas une validation clinique. [Cas et provenance des images](docs/maintenance/PRESENTATION_PUBLIQUE.md).

![Tableau de bord OMS en français avec le dossier fictif DEMO-001](docs/assets/individual-fr.jpg)

<details>
<summary>Profil postnatal INTERGROWTH en arabe, de droite à gauche</summary>

![Résultat postnatal fictif en arabe avec âge postmenstruel explicite](docs/assets/postnatal-ar.jpg)

</details>

## Utilisation locale

Node.js 20 ou ultérieur. Les outils de lancement et de construction utilisent les modules intégrés à Node ; aucune installation n’est nécessaire pour lancer l’application.

- npm start : vérifie la release puis lance le serveur local (port 8000 par défaut ; variable PORT pour le modifier).
- npm test : lance la courte suite publique synthétique ; refuse une suite vide.
- npm run verify:public : compare les résultats numériques à des attentes conservées séparément.
- npm run check:public : contrôle les fichiers explicitement sélectionnés pour la distribution.
- npm run check:release : vérifie les empreintes des ressources.
- npm run build:release : régénère les manifestes et le worker après modification.
- npm run test:private et npm run audit:clinical : réservés au workspace complet et aux preuves locales ; aucune validation médicale automatique.
- npm run audit:licenses : vérifie la provenance et les notices requises.
- npm run prepare:public : produit un nouveau paquet local, sans le publier.

Les bibliothèques PDF et polices nécessaires hors ligne sont intégrées à src/vendor/pdf avec leurs notices. Le dossier node_modules reste exclu de Git.

## Organisation

- src/ : sources de l’application ; les références préparées non encore activées sont identifiées dans la documentation.
- [docs/](docs/README.md) : guides, références et maintenance ; suivi interne dans docs/projet, exclu de Git.
- tools/scripts/ : outils de construction et de vérification.
- tools/reference/who/ : provenance et cinq tables OMS brutes nécessaires à la construction.
- tools/reference/who2007/ : provenance, licence et trois tables OMS 2007 pour les plus grands.
- tools/reference/intergrowth/ : équations postnatales, code GPL épinglé et [profil postnatal explicite et limites](docs/references/INTERGROWTH.md).
- tools/tests/ : tests locaux, exclus de Git à la demande du propriétaire.
- tools/public-tests/ : socle public synthétique, autonome et redistribuable.
- tools/verification/ : comparaisons numériques publiques avec provenance.
- .local/ : audits historiques, journaux, paquets, pilote, documents et anciennes sources ; entièrement exclu de Git.

## Guides et maintenance

[Guide utilisateur](docs/guides/GUIDE_UTILISATEUR.md) · [Guide administrateur](docs/guides/GUIDE_ADMINISTRATEUR.md) · [Sauvegardes](docs/references/FORMAT_SAUVEGARDE.md) · [Mises à jour](docs/maintenance/MISES_A_JOUR.md) · [Sélection Git](docs/maintenance/SYNCHRONISATION_GIT.md).

Les sources des repères et leurs limites sont décrites dans les guides. Les droits de redistribution sont inventoriés dans [Droits et licences](docs/references/DROITS_ET_LICENCES.md) ; le code original est sous GNU GPL version 3, avec conservation des licences tierces.

`npm run verify:public` ne nécessite ni `.local/`, ni tests privés, ni installation npm. Pour la suite publique complète `npm test`, installer les dépendances de développement avec `npm ci` et utiliser un clone complet. Les comparaisons couvrent 7 652 cas OMS 2006, 3 093 cas OMS 2007 et 6 001 centiles issus d’attentes séparées, plus 962 cas complémentaires évalués en Python Decimal ; ces derniers ne sont pas des sorties du logiciel R OMS. **Tests publics ≠ audit clinique privé ≠ validation physique.** Voir [périmètre et vérification](docs/guides/PERIMETRE_ET_VERIFICATION.md). La préparation Git ne publie ni ne synchronise automatiquement les fichiers.

[CONTRIBUTING](CONTRIBUTING.md) explique tests, inclusion Git et corrections numériques. Signaler uniquement des cas entièrement fictifs ; pour une vulnérabilité, suivre [SECURITY](SECURITY.md). Maintenance selon disponibilité, sans SLA ni support d’urgence médicale.

Le [profil CDC](docs/references/CDC.md) est proposé dans les réglages comme préférence pour les nouveaux travaux, avec contrôle explicite par visite. Changer de préférence ne recalcule pas les visites conservées. Données hors ligne épinglées, 254 cas numériques indépendants, 161 probabilités et 120 positions de courbes inverses ; tests de sauvegardes mixtes, CSV, courbes, résumés et modèles PDF FR/EN/AR. Aucun logiciel CDC SAS/R exécuté, aucune certification revendiquée. Les contrôles navigateur, lecteurs d’écran et impressions physiques restent distincts.

### Mentions et distribution — 20 octobre 2026

Les pages `src/legal.html`, `src/legal-en.html` et `src/legal-ar.html` présentent l’éditeur TIL, la confidentialité, le stockage local, les conditions d’usage et les attributions. Elles sont générées depuis `tools/scripts/legal-content.cjs`, épinglées dans la release et disponibles hors ligne. Après modification de leur contenu, exécuter `node tools/scripts/build-release.cjs`.

L’[audit des droits tiers et services](docs/references/AUDIT_DROITS_DISTRIBUTION.md) conserve les décisions historiques. La préparation Vercel vérifie les notices et les sources GPL avant de construire le paquet. Les conditions du forfait et les réglages du compte restent un contrôle distinct. Le dépôt GitHub est public ; les dossiers et preuves privées n’y sont pas inclus.

### Distribution GPL — 21 octobre 2026

Voir [COPYING](COPYING), [NOTICE.md](NOTICE.md) et [Distribution GPL](docs/references/DISTRIBUTION_GPL.md). Les mentions ciblent la release GitHub correspondant à la version. Vérifier la publication effective du tag avant de citer cette page. Pour reconstruire la version, utiliser les sources du commit associé, avec archive, instructions de reconstruction et empreintes. Le volet ZIP local a été retiré ; les archives et licences restent embarquées dans la distribution hors ligne. Les ouvrages PCIMA ne sont pas redistribués ; guides, provenance et règles originales sont publics. Aucun dossier d’enfant, secret ou audit local n’y figure. Le stockage navigateur peut être perdu après effacement du profil, perte de l’appareil ou problème de quota : conserver une sauvegarde sur un support protégé. Les PDF/CSV et sauvegardes ordinaires restent en clair ; `.zscore.enc` protège le fichier exporté, pas la base du navigateur.

La variante PDF conserve les rapports FR/EN/AR et utilise les sources épinglées dans `tools/reference/pdf-report`. `node tools/scripts/build-pdf-report.cjs` permet sa reconstruction optionnelle avec esbuild 0.27.2 déjà installé, via `ZSCORE_ESBUILD_PATH` ; aucune dépendance n’est installée par ce script.

Voir aussi [versions, veille et releases](docs/maintenance/COMPOSANTS_ET_RELEASES.md) et [matrice manuelle](docs/maintenance/VALIDATION_MANUELLE.md). La présence d’un workflow ne prouve pas encore une exécution GitHub ; aucun badge de réussite n’est présumé.

### Import CSV — 5.3.0

Les fichiers peuvent contenir jusqu’à 50 000 lignes et 50 Mio. Un assistant associe les colonnes et choisit explicitement les unités et formats. Les imports dépassant le lot actif de 5 000 fiches sont répartis en travaux sauvegardés, accessibles dans Sauvegardes. Le calcul par lots cède régulièrement la main au navigateur. PDF et CSV restent disponibles sur les lots actifs. Les limites scientifiques des références ne sont pas étendues par ces améliorations techniques.

Les cadres nationaux Niger [PCIMA 2025](docs/references/PCIMA_NIGER_2025.md) et [2023](docs/references/PCIMA_NIGER_2023.md) sont des aides de dépistage explicites, séparées des calculs OMS. MAMI et risques MAM sont bornés et documentés ; aucune admission, prescription ou guérison automatique.

## Confidentialité, conduite et périmètre
Le [guide confidentialité et préjudices](docs/guides/CONFIDENTIALITE_ET_PREJUDICES.md), l'[inventaire des prestataires et conservations](docs/guides/PRESTATAIRES_ET_CONSERVATION.md) et la [vue d'ensemble en anglais](docs/guides/OVERVIEW_EN.md) distinguent le cœur local-first autonome, les options distantes (Fenton 2025 activé en ligne et collaboration authentifiée), les prestataires, les règles de conduite et les demandes de droits via [zscore@tilniger.com](mailto:zscore@tilniger.com). Le [détail de version](docs/maintenance/ETAT_VERSION_5_18_1.md) précise la chronologie et les limites. Aucun statut DPG officiel ni certification médicale ou conformité juridique générale n'est revendiqué.
