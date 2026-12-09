# Supabase Auth email configuration — Z-Score Niger

The dedicated Brevo SMTP setting was saved by the owner; delivery is not yet qualified. Never regenerate or expose the credential. See [the installation guide](auth-email-templates/LIRE-MOI.md), [subjects](auth-email-templates/SUJETS.txt) and the 13 native templates in that directory.

The official monogram is a white Z on a 44 px rounded green square, using the light theme CSS palette. Templates reproduce it with an email-safe presentation table rather than remote images. The body selects FR/AR from the language metadata, default EN. No secrets in subjects or preview examples. No external assets, tracking pixels or automatic confirmation links.

Configure Confirm signup, Reset password, Reauthentication and enable the four core security notifications (password/email change, verification method added/removed). The other three native security notices are defensive. Native Invite user, Change email address and Magic link/OTP templates are prepared, but their corresponding workflows remain unqualified and must not be triggered yet. Keep secure email change on; no social or phone provider activation. Business invitations are a separate backend flow. Native notifications require their individual toggle. Check actual SMTP receipt, code lengths/expiry, browser flows, and rate limits. Do not enable clinical data. See https://supabase.com/docs/guides/auth/auth-email-templates .

The HTML was rendered with Go html/template in 65 synthetic cases (13 templates x 5 language metadata values). Actual Supabase rendering, client email presentation and delivery remain untested. No Auth settings were changed by this commit.


## Invitations métier (distribution volontaire)

L'Edge Function `collaboration-invitation-email` est distincte des e-mails Supabase Auth. Déployer avec vérification JWT. Configurer exclusivement dans les secrets Edge Functions `BREVO_API_KEY` (clé dédiée à l'envoi transactionnel, jamais dans le client). Expéditeur validé dans Brevo : `zscore@tilniger.com`. Contenu transactionnel FR/EN/AR inclus dans `message.mjs` ; langue de l'interface de l'émetteur au moment de l'envoi (FR/EN/AR). Aucun modèle marketing ni campagne. Sans secret, l'interface conserve la copie manuelle. Un seul essai par invitation, résultat incertain non rejoué, limitation par acteur ; l'acceptation par Brevo ne prouve pas la remise. Ne jamais journaliser le code. Qualifier un envoi vers un destinataire de test explicitement autorisé avant la mise en production.


### Qualification du transport des invitations
La requête navigateur vers la fonction est explicite, avec le jeton de la session SDK vérifiée et la clé publiable du projet. Le corps contient uniquement l'identifiant de l'invitation, son code et la langue. Aucun renvoi automatique en cas de panne réseau ou de réponse non confirmée. Le navigateur ne journalise qu'une catégorie de transport ou un statut HTTP, jamais le code, le jeton, la clé ni l'adresse. L'acceptation par Brevo doit être distinguée de la réception réelle. Le test du 9 décembre 2026 a créé l'invitation mais aucun appel à la fonction ni aucune réservation de livraison n'ont été observés ; la correction du transport reste à qualifier avec un nouvel envoi contrôlé.


### Présentation des invitations métier — R0.92
Modèle transactionnel hébergé dans `supabase/functions/collaboration-invitation-email/message.mjs`, inspiré du fichier maître `ZScore_Niger_Modeles_Auth.html` et du modèle natif `04-invite-user.html` (sans modifier les modèles Auth). Monogramme Z vert, carte responsive 560 px, code complet sélectionnable, footer TIL, FR/EN/AR RTL. Aucun JavaScript dans le courrier et aucun secret dans les liens : la copie automatique n'est pas garantie par les clients de messagerie. Le propriétaire confirme la réception réelle du premier envoi, confirmé par un enregistrement sent et un identifiant fournisseur à 18:47:36 UTC le 9 décembre 2026. L'ancien RPC UUID reste inchangé ; le nouvel historique trie par création décroissante puis UUID décroissant, pagination serveur de cinq lignes et rôle inchangé. Les notifications d'invitation sont temporaires et indépendantes, sans code ni adresse dans les messages.


### Retours utilisateur unifiés
`NoticeCenter` (workspace-bootstrap.js) est le moteur commun des notifications transitoires : 3 entrées maximum, dédoublonnage, délais selon gravité, fermeture manuelle, FR/EN/AR et placement au-dessus du dialogue actif. Les résultats globaux de l'authentification et du collaboratif, les copies de code et les opérations locales utilisent cette pile. Les erreurs de champ, progressions réelles, états de sauvegarde et alertes de reprise non confirmée restent visibles dans leur contexte. Les cartes de service n'affichent aucun rôle en l'absence d'affectation ; les autorisations restent inchangées. Aucun changement de base ni de moteur clinique.


### Notifications de transfert de propriété
La fonction distincte `collaboration-ownership-email` utilise le secret Brevo existant. Après une mutation de proposition, acceptation ou annulation confirmée, le client demande une livraison par partie. La base vérifie la session, le participant, le rôle, l'événement réel et sa fraîcheur (15 min) ; clé unique offre/événement/destinataire, limite de 30 réclamations par heure par acteur. Seul le service peut lire les destinataires vérifiés et finaliser les livraisons. Aucun lien de consentement, aucune donnée clinique, aucun renvoi automatique ambigu. Les messages FR/EN/AR suivent la langue de l'acteur. Le transfert reste indépendant du résultat du mail. Si le navigateur est fermé entre mutation et demande d'envoi, la notification peut manquer : pas de worker durable ni de renvoi rétroactif dans ce lot. La proposition, le consentement et les quotas ne sont pas modifiés par le courrier.


### Qualification des notifications de propriété
Le propriétaire a confirmé la réception réelle des quatre messages de proposition et d'acceptation ; le journal Supabase confirme deux livraisons sent par événement avec identifiants fournisseur. Après acceptation, le nouveau propriétaire reçoit une confirmation personnelle distincte de celle de l'ancien propriétaire. Le toast de succès de l'envoi est réservé à la création de la proposition ; l'acceptation et l'annulation affichent leur propre confirmation métier, avec avertissement seulement si l'envoi n'est pas confirmé. Les notices de compte sont purgées lors de l'authentification. Pas de nouvel envoi réel pour cette qualification de modèles.
