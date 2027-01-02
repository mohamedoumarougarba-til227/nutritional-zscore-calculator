# Confidentialité, conduite, signalements et recours

État documentaire des sources **5.18.3** — 2 janvier 2027. Éditeur : **Tout Informatique Lazaret (TIL)**. Contact public dédié Z-score : [zscore@tilniger.com](mailto:zscore@tilniger.com). En contexte institutionnel, l'organisme responsable détermine ses propres bases juridiques, durées de conservation et autorisations. Ce guide décrit le fonctionnement et les engagements opérationnels de TIL ; il ne constitue pas une attestation générale de conformité légale ni une certification médicale.

## Flux et limites

| Contexte | Données et destination | Protection et limite |
|---|---|---|
| Personnel (cœur libre local-first) | Dossiers, mesures, observations et calculs dans le stockage du navigateur ; PDF/CSV et sauvegardes exportés sur décision de l'utilisateur | Aucun compte ni serveur requis pour OMS, CDC, INTERGROWTH et PCIMA après chargement. Profil navigateur partagé, perte, synchronisation du poste ou copie de fichiers : risques sous responsabilité du détenteur. L'export chiffré `.zscore.enc` protège le fichier exporté, pas toute la session. |
| Fenton 2025 (option en ligne) | Sexe, âges/terme, poids, longueur, PC disponibles, options et identifiants techniques transmis via passerelle après confirmation explicite ; aucun nom, numéro de dossier ni date de naissance dans la requête officielle | Pas d'anonymat garanti ; confidentialité des URL temporaires de rendu (récupération annoncée sous 1 h), ne pas les publier. Les conditions du fournisseur s'appliquent. Courbe consultée en mémoire, aucun nouvel appel lié au zoom. Les traces techniques du fournisseur ne sont pas garanties par TIL. |
| Collaboration (option en ligne) | Supabase : comptes, adresse électronique, invitations, rôles, dossiers, visites, observations, résultats et traces opérationnelles selon le modèle d'accès | Authentification, contrôles d'accès et politiques RLS PostgreSQL ; aucun transfert automatique depuis le dossier personnel. Voir [sécurité collaboration](../maintenance/COLLABORATION_SECURITY.md). Les protections techniques ne valent pas validation clinique ni conformité globale. |
| Infrastructure | Vercel : requêtes et traces d'hébergement ; Upstash : compteurs techniques de quotas ; Cloudflare Turnstile : vérification anti-robots ; Brevo : adresses et messages transactionnels de compte/collaboration ; Tally : formulaire externe de retour volontaire | Conditions propres à chaque prestataire. Lieux, durées connues, réglages confirmés et limites non communiquées sont détaillés dans [prestataires et conservation](PRESTATAIRES_ET_CONSERVATION.md). Ne jamais transmettre de données médicales via le formulaire de retour. |

## Minimisation, portabilité et cadre applicable

- N'entrer que les informations nécessaires à l'évaluation. Les mesures de mineurs et les observations cliniques réclament une vigilance renforcée. Un identifiant pseudonyme, des données sans nom ou des agrégats de petits effectifs ne garantissent pas l'anonymat.
- En mode personnel, consulter, corriger, exporter et supprimer les dossiers avec les actions documentées dans le [guide utilisateur](GUIDE_UTILISATEUR.md). Protéger ou supprimer séparément les copies déjà exportées ; un effacement local ne supprime pas les dossiers partagés ou les journaux distants.
- En mode collaboratif, les actions dépendent du rôle attribué. Contacter le responsable de l'espace pour une rectification ou une restriction ; contacter TIL à [zscore@tilniger.com](mailto:zscore@tilniger.com) lorsque la demande concerne le compte ou le service TIL. Ne jamais envoyer de dossier médical réel par courrier électronique.
- Le traitement des données doit respecter le droit applicable au responsable du traitement et au contexte de déploiement (notamment, au Niger, la loi n° 2022-59 du 16 décembre 2022 telle que modifiée par la loi n° 2023-31 du 4 juillet 2023, sous réserve des textes ultérieurs applicables, ainsi que toute réglementation applicable hors du Niger). Avant tout usage institutionnel, l'organisme responsable précise ses bases juridiques, durées de conservation, modalités d'information, droits des personnes et garanties de transfert.

## Mineurs bénéficiaires et utilisateurs

Les enfants évalués sont des bénéficiaires, pas des titulaires de comptes par défaut. Les professionnels, agents habilités et adultes responsables constituent le public visé ; ne pas confier à un mineur la gestion autonome d'un espace clinique. Aucun mécanisme automatique de vérification d'âge n'est revendiqué. Fournir une information adaptée à l'âge à l'enfant et à son représentant habilité lorsque requis ; vérifier la qualité du représentant et l'intérêt de l'enfant avant toute communication ou suppression ; limiter données, accès, copies et captures. Ne pas publier de dossier identifiable. Protéger également les données de la mère. En cas de danger imminent pour un enfant ou une personne vulnérable, orienter sans délai vers les services de secours ou de protection compétents sans exposer la personne signalante.

## Procédure d'exercice des droits

Écrire à [zscore@tilniger.com](mailto:zscore@tilniger.com), objet « Z-score Niger — demande de droits », en précisant la catégorie (accès, rectification, effacement, limitation, opposition, copie/portabilité) et un canal sûr de réponse. Ne joindre ni pièce d'identité ni dossier médical au premier message.

- **Objectifs internes de TIL** (distincts des délais légaux applicables qui priment toujours) : accusé de réception sous 2 jours ouvrés ; triage immédiat dès prise de connaissance en cas de danger sérieux, d'atteinte à un mineur ou de fuite active ; réponse motivée ordinaire visée sous 15 jours ouvrés (avec information motivée en cas de prolongation nécessaire).
- **Traitement proportionné** : vérification minimale de l'identité et de l'habilitation, puis orientation selon le détenteur réel — stockage local (actions utilisateur), compte/service TIL (traitement sous contrôle TIL), espace partagé (responsable autorisé), retour Tally ou correspondance (TIL). Ne jamais effacer un dossier complet pour une demande portant sur un seul champ ni supprimer indûment une preuve requise.
- **Réponse et limites** : réponse motivée précisant les actions effectuées, les copies ou sauvegardes résiduelles, les limites techniques/légales et les voies de réexamen. Le registre minimal des demandes et décisions est conservé 12 mois après clôture puis revu pour purge (sauf obligation ou litige), les pièces excessives étant supprimées dès qu'inutiles.

## Règles d'utilisation et interactions

Sont interdits : harcèlement, intimidation, discrimination, menaces, contenus illicites, exploitation des mineurs, divulgation non autorisée de données de santé, accès sans droit et usage détourné des invitations ou du partage. Les champs libres, les espaces partagés et les contributions GitHub sont soumis à ces règles ; l'application ne constitue pas un réseau social public et aucun filtrage automatisé des contenus n'est promis.

## Signalement, traitement et recours

1. **Canal confidentiel** : écrire à [zscore@tilniger.com](mailto:zscore@tilniger.com) (objet « Z-score Niger — signalement confidentiel ») ou au responsable de l'espace partagé, en indiquant la catégorie, la date approximative, le contexte et un moyen sûr de réponse, sans donnée médicale ni secret. Pour une vulnérabilité technique, suivre [SECURITY.md](../../SECURITY.md) ou les avis privés GitHub.
2. **Triage et protection** : isolement du signalement dans un registre privé à accès restreint, évaluation de l'urgence (priorité absolue aux mineurs et menaces), préservation minimale des preuves sans republication de contenu nocif, protection de la personne signalante contre les représailles. Il n'est jamais demandé à une victime de contacter la personne signalée.
3. **Mesures proportionnées** : correction, restriction d'accès, révocation d'invitation, retrait d'un contenu autorisé ou suspension de compte dans les limites réelles des droits de TIL ou du responsable de l'espace. En cas de danger imminent, orientation vers les secours ou autorités compétentes (Z-score n'est pas un service d'urgence).
4. **Décision motivée et recours** : communication par canal sûr et possibilité de réexamen. Pour un dossier institutionnel, le réexamen est assuré par un responsable institutionnel distinct non impliqué. Si la conduite de TIL est mise en cause, un recours indépendant peut être exercé auprès de l'organisme responsable, d'une autorité ou juridiction compétente, ou d'une médiation externe indépendante acceptée par les parties ; aucun médiateur interne ou externe non mandaté n'est revendiqué.
5. **Revue continue** : revue trimestrielle des procédures et prestataires par TIL. Les exercices internes de qualification sont conduits sur cas synthétiques et restent distincts d'un incident réel ; aucune permanence 24 h/24 ni SLA contractuel n'est garanti.

## Périmètre et absence de certification

La présente documentation décrit le fonctionnement transparent du cœur libre local-first et des options en ligne de Z-score Niger. Elle ne constitue ni un avis juridique, ni une validation clinique indépendante, ni une certification réglementaire ou une reconnaissance institutionnelle.
