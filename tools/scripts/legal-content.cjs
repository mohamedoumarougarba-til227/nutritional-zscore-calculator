'use strict';
// Public business details supplied by the owner; no patient data belongs here.
const publisher = {
    name: 'Tout Informatique Lazaret (TIL)', director: 'Mohamed OUMAROU GARBA',
    rccm: 'NE-NIM-01-2023-A10-01440', nif: '102382/P',
    address: 'Rue LZ-102 de Nord Lazaret - Gao Magobri, BP 12825 Niamey (Niger)',
    phones: '+227 80 14 50 80 / +227 88 41 49 94 / +227 93 36 45 66',
    email: 'contact@tilniger.com', website: 'https://tilniger.com/',
    verifiedOn: '2026-11-15', identitySource: 'https://tilniger.com/'
};
const content = {
    fr: {
        title: 'Informations légales et confidentialité', back: 'Retour à Z-score', updated: 'Mise à jour : 22 novembre 2026',
        intro: 'Z-score Niger est édité par Tout Informatique Lazaret. Cette page décrit le fonctionnement de cette application et les droits liés à son utilisation.',
        sections: [
            ['legal', 'Mentions légales', [
                'Éditeur : {name}. Directeur de publication : {director}. RCCM : {rccm} ; NIF : {nif}. Adresse professionnelle : {address}. Téléphones : {phones}. Contact : {email}.',
                "Vercel distribue le site et héberge la passerelle Fenton. Le mode personnel et les services distants sont distincts.",
                'La marque Z-score Niger et l’identité de TIL ne constituent aucune affiliation, approbation ou certification par l’OMS ou l’UNICEF. Les droits des ressources tierces restent applicables.'
            ]],
            ['privacy', 'Confidentialité et données personnelles', [
                "Retours facultatifs : le lien du pied de page ouvre un formulaire externe Tally, uniquement à votre demande et avec une connexion Internet. Aucun dossier, mesure ou résultat n’est transmis ou prérempli par l’application. Le contenu que vous choisissez de saisir, les captures jointes et l’e-mail facultatif sont transmis au service externe lors de votre utilisation du formulaire, selon ses propres informations de confidentialité. Utilisez uniquement des données fictives et des captures anonymisées ; n’envoyez aucune fiche patient ni sauvegarde réelle. Ce service n’est pas nécessaire au calcul ou au stockage local.",
                'Les données saisies peuvent comprendre un identifiant de dossier, un nom ou pseudonyme facultatif, le sexe, l’âge ou la date de naissance, la date de mesure, le poids, la taille, la position de mesure, les œdèmes constatés, le périmètre brachial et les observations cliniques facultatives, ainsi que les résultats calculés. Elles servent aux calculs, aux visites, aux lots et à leur sauvegarde locale.',
                "En mode personnel, OMS, CDC et INTERGROWTH fonctionnent sur cet appareil. Un changement de navigateur ou de domaine ne transfère pas les dossiers. Les espaces partagés utilisent des services distants.",
                'Le professionnel ou l’établissement qui saisit les données détermine les finalités et les conditions de leur utilisation : information des personnes concernées, fondement juridique approprié, autorisations applicables aux données de santé et aux mineurs, durée de conservation et habilitations. Le stockage local ne dispense pas de ces obligations.',
                'TIL gère les éventuelles demandes adressées au contact public. N’envoyez pas de dossiers médicaux ou de captures identifiantes au support. L’hébergeur peut traiter des données techniques de connexion (adresse IP, requêtes, informations du navigateur) pour servir et sécuriser le site, selon sa politique. Ces données techniques se distinguent des mesures conservées localement et peuvent être traitées hors du Niger par l’infrastructure de l’hébergeur.',
                'Les dossiers restent dans le profil de ce navigateur jusqu’à leur suppression ou à l’effacement du stockage. Le navigateur peut aussi les perdre ou les évincer. Les exports téléchargés restent sur le support choisi jusqu’à leur suppression. Conservez seulement les données nécessaires et appliquez la durée prévue par votre établissement.',
                'Pour accéder, rectifier ou demander l’effacement d’un dossier, contactez d’abord le professionnel ou l’établissement qui le conserve. TIL n’a pas d’accès à distance à votre stockage local. Pour une question sur le service ou une demande concernant un échange avec TIL, écrivez à {email}. Le cadre nigérien comprend la loi n° 2022-59 du 16 décembre 2022, telle que modifiée (dont la loi n° 2023-31 du 4 juillet 2023) ; confirmer les textes consolidés et l’autorité nationale compétente en vigueur.'
            ]],
            ['cookies', 'Cookies et stockage sur cet appareil', [
                "Le navigateur peut conserver une session de compte. Les protections de connexion et les services tiers peuvent utiliser des identifiants techniques. Déconnectez-vous sur un poste partagé.",
                'localStorage mémorise la langue, l’apparence, les préférences et les journaux de reprise. IndexedDB conserve les dossiers, visites, résultats, versions et imports préparés. Cache Storage et le service worker conservent les fichiers de l’application pour l’usage hors ligne. Ce cache contient les ressources de l’outil ; les dossiers sont gérés séparément dans le stockage local.',
                'Vous pouvez gérer ces données dans les paramètres du navigateur. Leur effacement peut supprimer les dossiers et empêcher le fonctionnement hors ligne : exportez d’abord une sauvegarde si vous devez les conserver. Le refus ou le blocage du stockage peut limiter la sauvegarde et le mode hors ligne.',
                'Les éventuels mécanismes de sécurité de l’hébergeur sont distincts des fonctions de l’application. L’ajout ultérieur d’un traceur ou d’un service externe nécessitera une mise à jour de cette information et, lorsque requis, un choix préalable de l’utilisateur.'
            ]],
            ['terms', 'Conditions d’utilisation', [
                'L’accès au mode personnel est gratuit et sans compte. L’outil calcule des indicateurs anthropométriques à partir des données saisies et des références indiquées. Les champs, unités, limites d’âge et plages propres à chaque indicateur doivent être respectés ; aucune extrapolation hors référence ne doit être déduite d’un résultat absent.',
                'Un Z-score ou une classification ne constitue pas, à lui seul, un diagnostic ni une prescription. L’évaluation de l’enfant, les signes cliniques, l’orientation et le traitement relèvent du professionnel et des protocoles applicables. L’outil ne décide pas d’une admission et ne prescrit pas de médicament ou de ration.',
                'Vérifiez l’identité du dossier, le sexe, les dates, les unités et la position de mesure avant utilisation des résultats. Les résultats repris d’une sauvegarde conservent leur référence et leur date d’origine ; l’import ne certifie pas leur contenu médical. Les statistiques de lot décrivent les lignes enregistrées et ne valent pas estimation représentative d’une population.',
                'Protégez l’appareil et son profil de navigateur. Les personnes partageant ce profil peuvent accéder aux dossiers. Le stockage local, les PDF, les CSV et les sauvegardes ordinaires ne sont pas chiffrés par l’application. L’option de sauvegarde chiffrée protège le fichier exporté par AES-256-GCM, avec une phrase secrète choisie par l’utilisateur et non conservée. Sans cette phrase, aucune récupération n’est possible. HTTPS protège le transport des fichiers du site. Privilégiez un identifiant ou un pseudonyme et protégez les supports de sauvegarde.',
                'La sauvegarde automatique reste locale. Exportez régulièrement une copie complète sur un support protégé et vérifiez sa reprise. Une panne, un changement d’adresse, un effacement du navigateur ou une perte d’appareil peut rendre les données indisponibles. La disponibilité continue du site et la conservation par le navigateur ne sont pas garanties.',
                'Ces informations et l’usage du service relèvent du droit nigérien, sous réserve des dispositions impératives applicables. En cas de difficulté, contactez TIL pour rechercher une solution amiable avant de saisir la juridiction compétente. Aucune clause ne supprime un droit ou une responsabilité que la loi rend obligatoire.'
            ]],
            ['sources', 'Sources, attributions et licences', [
                'Le code original de Z-score Niger est distribué sous GNU GPL version 3, sur décision de Tout Informatique Lazaret. Vous pouvez l’utiliser, l’étudier, le modifier et le redistribuer, y compris commercialement, en respectant cette licence. Le lien « Sources de cette version · GitHub » donne accès aux sources correspondantes, notices, empreintes et instructions de reconstruction de la version affichée, sans frais ni obligation de contribution, de don ou d’étoile. Ces droits logiciels ne portent pas sur les dossiers des enfants ni sur les sauvegardes privées.',
                'Références de croissance : standards OMS 2006 pour les moins de 5 ans et référence OMS 2007 pour les âges admis par chaque indicateur. Ces références de calcul sont distinctes des recommandations de prise en charge nutritionnelle et des protocoles nationaux.',
                'Les tables LMS sont converties des dépôts officiels WHO Anthro (GPL version 3) et AnthroPlus (GPL version 3 ou ultérieure). Les tables converties, leurs manifestes et les empreintes des sources figurent dans le paquet. Les notices complètes et les sources officielles sont accessibles ci-dessous.',
                'Les rapports utilisent jsPDF 4.2.1 et AutoTable 5.0.8 sous licence MIT, et les polices Amiri sous SIL Open Font License 1.1. Leurs auteurs et notices sont conservés. Les licences du logiciel n’accordent aucun droit sur les dossiers des enfants ni sur les marques tierces.'
            ]]
        ], links: 'Documents et sources', contact: 'Contact professionnel'
    },
    en: {
        title: 'Legal information and privacy', back: 'Back to Z-score', updated: 'Updated: 22 November 2026',
        intro: 'Z-score Niger is published by Tout Informatique Lazaret. This page explains how this application works and the rights associated with its use.',
        sections: [
            ['legal', 'Legal notice', [
                'Publisher: {name}. Publication director: {director}. RCCM: {rccm}; NIF: {nif}. Business address: {address}. Telephone: {phones}. Contact: {email}.',
                "Vercel serves the site and hosts the Fenton gateway. Personal storage and online services are separate.",
                'Z-score Niger and TIL are not affiliated with, endorsed or certified by WHO or UNICEF. Third-party resource rights continue to apply.'
            ]],
            ['privacy', 'Privacy and personal data', [
                "Optional feedback: the footer link opens an external Tally form only when you choose to follow it and have internet access. The application does not transmit or prefill records, measurements or results. Content you choose to enter, attached screenshots and an optional email are sent to the external service when you use its form, under its own privacy information. Use fictitious data and anonymised screenshots only; never send patient files or real backups. This service is not needed for calculations or local storage.",
                'Entered data may include a record identifier, optional name or pseudonym, sex, age or birth date, measurement date, weight, height, measurement position, observed oedema, optional MUAC and clinical observations, and calculated results. They support calculations, visits, batches and local saving.',
                "Personal WHO, CDC and INTERGROWTH calculations run on this device. Changing browser or domain does not transfer records. Shared workspaces use remote services.",
                'The professional or institution entering records determines their purposes and conditions of use, including informing people, a suitable legal basis, requirements for health data and minors, retention periods and access permissions. Local storage does not remove these obligations.',
                'TIL handles requests sent to its public contact. Do not send medical records or identifiable screenshots to support. The hosting provider may process technical connection data (IP address, requests and browser information) to deliver and secure the site under its privacy policy. These technical data are separate from locally stored measurements and may be processed outside Niger by the hosting infrastructure.',
                'Records remain in this browser profile until deleted or its storage is cleared. The browser may also lose or evict them. Downloaded exports remain on the chosen medium until deleted. Keep only necessary data and apply your institution’s retention period.',
                'For access, correction or erasure of a record, contact the professional or institution holding it first. TIL cannot access your local storage remotely. For service questions or requests about correspondence with TIL, contact {email}. Niger’s legal framework includes Law No. 2022-59 of 16 December 2022, as amended (including Law No. 2023-31 of 4 July 2023); confirm consolidated texts and the currently competent national authority.'
            ]],
            ['cookies', 'Cookies and storage on this device', [
                "The browser may retain an account session. Sign-in protections and third parties may use technical identifiers. Sign out on shared devices.",
                'localStorage stores language, appearance, preferences and recovery journals. IndexedDB stores records, visits, results, versions and prepared imports. Cache Storage and the service worker store application files for offline use. This cache contains tool resources; records are managed separately in local storage.',
                'You can manage these data in browser settings. Clearing them can delete records and prevent offline use: export a backup first if you need to retain them. Blocking storage can limit saving and offline operation.',
                'Any hosting security mechanisms are separate from application functions. Adding a tracker or external service later will require updated information and, where required, a prior user choice.'
            ]],
            ['terms', 'Terms of use', [
                'Personal use is currently free and requires no account. The tool calculates anthropometric indicators from entered data and the stated references. Observe field units, age limits and each indicator’s ranges; an unavailable result must not be interpreted by extrapolating outside the reference.',
                'A Z-score or classification alone is neither a diagnosis nor a prescription. Assessing the child, clinical signs, referral and treatment remain the professional’s responsibility under applicable protocols. The tool makes no admission decision and prescribes no medicine or ration.',
                'Check record identity, sex, dates, units and measurement position before using results. Restored results retain their original reference and date; import does not certify medical content. Batch statistics describe saved rows and are not representative population estimates.',
                'Protect the device and browser profile. People sharing that profile can access records. Local storage, PDF, CSV and ordinary backups are not encrypted by the application. The encrypted backup option protects the exported file with AES-256-GCM using a user-chosen passphrase that is not retained. Recovery without that passphrase is not possible. HTTPS protects transport of site files. Prefer an identifier or pseudonym and protect backup media.',
                'Automatic saving stays local. Regularly export a full copy to protected storage and check that it can be restored. Device failure, an address change, cleared browser storage or a lost device may make data unavailable. Continuous site availability and browser retention are not guaranteed.',
                'This information and service use are governed by Nigerien law, subject to applicable mandatory provisions. Contact TIL to seek an amicable solution before referring a dispute to the competent court. No clause removes a right or liability that is mandatory by law.'
            ]],
            ['sources', 'Sources, credits and licences', [
                'The original Z-score Niger code is distributed under GNU GPL version 3 by decision of Tout Informatique Lazaret. You may use, study, modify and redistribute it, including commercially, under that licence. The “Sources of this version · GitHub” link provides corresponding sources, notices, hashes and build instructions for the displayed version, at no charge and without any requirement to contribute, donate or star the project. These software rights do not apply to children’s records or private backups.',
                'Growth references: WHO 2006 standards for children under 5 and the WHO 2007 reference for ages covered by each indicator. Calculation references are separate from nutrition care recommendations and national protocols.',
                'LMS tables are converted from the official WHO Anthro (GPL version 3) and AnthroPlus (GPL version 3 or later) repositories. Converted tables, manifests and source hashes are in the package. Full notices and official sources are linked below.',
                'Reports use jsPDF 4.2.1 and AutoTable 5.0.8 under the MIT licence, and Amiri fonts under SIL Open Font License 1.1. Authors and notices are retained. Software licences grant no rights over children’s records or third-party trademarks.'
            ]]
        ], links: 'Documents and sources', contact: 'Business contact'
    },
    ar: {
        title: 'المعلومات القانونية والخصوصية', back: 'العودة إلى Z-score', updated: 'آخر تحديث: 22 نوفمبر 2026',
        intro: 'تنشر شركة Tout Informatique Lazaret تطبيق Z-score Niger. توضح هذه الصفحة طريقة عمل التطبيق والحقوق المرتبطة باستخدامه.',
        sections: [
            ['legal', 'الإشعار القانوني', [
                'الناشر: {name}. مدير النشر: {director}. السجل التجاري RCCM: {rccm}؛ الرقم الضريبي NIF: {nif}. العنوان المهني: {address}. الهاتف: {phones}. التواصل: {email}.',
                "تستضيف Vercel الموقع وبوابة Fenton. التخزين الشخصي منفصل عن الخدمات المتصلة.",
                'لا تعني تسمية Z-score Niger أو هوية TIL وجود انتساب أو اعتماد أو تصديق من منظمة الصحة العالمية أو اليونيسف. تبقى حقوق موارد الجهات الأخرى سارية.'
            ]],
            ['privacy', 'الخصوصية والبيانات الشخصية', [
                "الملاحظات الاختيارية: يفتح رابط التذييل نموذج Tally خارجيًا فقط عند اختيارك فتحه ومع توفر الإنترنت. لا يرسل التطبيق الملفات أو القياسات أو النتائج ولا يملؤها تلقائيًا. يُرسل المحتوى الذي تختار إدخاله ولقطات الشاشة المرفقة والبريد الإلكتروني الاختياري إلى الخدمة الخارجية عند استخدام نموذجها، وفق معلومات الخصوصية الخاصة بها. استخدم بيانات وهمية ولقطات مجهولة الهوية فقط، ولا ترسل ملفات مرضى أو نسخًا احتياطية حقيقية. هذه الخدمة غير ضرورية للحساب أو التخزين المحلي.",
                'قد تشمل البيانات معرف الملف والاسم أو الاسم المستعار الاختياري والجنس والعمر أو تاريخ الميلاد وتاريخ القياس والوزن والطول ووضعية القياس والوذمة الملحوظة والنتائج المحسوبة. تستخدم للحسابات والزيارات والمجموعات والحفظ المحلي.',
                "تعمل حسابات منظمة الصحة العالمية وCDC وINTERGROWTH الشخصية على الجهاز. تغيير المتصفح أو النطاق لا ينقل الملفات. تستخدم المساحات المشتركة خدمات عن بُعد.",
                'يحدد المهني أو المؤسسة التي تدخل البيانات أغراض استخدامها وشروطه، بما يشمل إبلاغ الأشخاص والأساس القانوني المناسب ومتطلبات البيانات الصحية والقاصرين ومدد الاحتفاظ وصلاحيات الوصول. لا يلغي التخزين المحلي هذه الالتزامات.',
                'تتعامل TIL مع الطلبات المرسلة إلى جهة الاتصال العامة. لا ترسل ملفات طبية أو صور شاشة تكشف الهوية إلى الدعم. قد يعالج المستضيف بيانات الاتصال التقنية، مثل عنوان IP والطلبات ومعلومات المتصفح، لتقديم الموقع وحمايته وفق سياسة الخصوصية الخاصة به. وهي منفصلة عن القياسات المخزنة محلياً وقد تعالجها بنية الاستضافة خارج النيجر.',
                'تبقى الملفات في ملف تعريف المتصفح حتى حذفها أو مسح التخزين. وقد يفقدها المتصفح أو يزيلها. تبقى الصادرات على الوسيط المختار حتى حذفها. احتفظ فقط بالبيانات اللازمة وطبق مدة الاحتفاظ التي تحددها مؤسستك.',
                'لطلب الاطلاع على ملف أو تصحيحه أو محوه، تواصل أولاً مع المهني أو المؤسسة التي تحتفظ به. لا تستطيع TIL الوصول عن بعد إلى التخزين المحلي. للاستفسارات عن الخدمة أو المراسلات مع TIL: {email}. يشمل الإطار القانوني في النيجر القانون رقم 2022-59 المؤرخ في 16 ديسمبر 2022 وتعديلاته (ومنها القانون رقم 2023-31 المؤرخ في 4 يوليو 2023)؛ يجب التحقق من النصوص الموحّدة والسلطة الوطنية المختصة المعمول بها حالياً.'
            ]],
            ['cookies', 'ملفات الارتباط والتخزين على الجهاز', [
                "قد يحتفظ المتصفح بجلسة الحساب. قد تستخدم خدمات الحماية والمزودون معرفات تقنية. سجّل الخروج على الأجهزة المشتركة.",
                'يحفظ localStorage اللغة والمظهر والتفضيلات وسجلات الاستعادة. وتحفظ IndexedDB الملفات والزيارات والنتائج والنسخ والاستيرادات المعدة. وتحفظ Cache Storage وعامل الخدمة ملفات التطبيق للاستخدام دون اتصال. تحتوي الذاكرة المؤقتة على موارد الأداة؛ وتدار الملفات بشكل منفصل في التخزين المحلي.',
                'يمكن إدارة هذه البيانات من إعدادات المتصفح. قد يؤدي مسحها إلى حذف الملفات وتعطيل العمل دون اتصال؛ صدّر نسخة احتياطية أولاً إذا أردت الاحتفاظ بها. وقد يحد حظر التخزين من الحفظ والعمل دون اتصال.',
                'آليات أمان المستضيف، إن وجدت، منفصلة عن وظائف التطبيق. تتطلب إضافة متتبع أو خدمة خارجية لاحقاً تحديث هذه المعلومات والحصول على اختيار مسبق للمستخدم عندما يكون ذلك مطلوباً.'
            ]],
            ['terms', 'شروط الاستخدام', [
                'الاستخدام الشخصي مجاني حالياً ولا يتطلب حساباً. تحسب الأداة المؤشرات الأنثروبومترية من البيانات المدخلة والمراجع المحددة. يجب احترام الوحدات وحدود العمر ونطاق كل مؤشر؛ ولا يجوز استنتاج نتيجة غير متاحة بالاستقراء خارج المرجع.',
                'درجة Z أو التصنيف وحدهما ليسا تشخيصاً أو وصفة علاجية. يبقى تقييم الطفل والعلامات السريرية والإحالة والعلاج مسؤولية المهني وفق البروتوكولات المعمول بها. لا تقرر الأداة القبول ولا تصف دواءً أو حصة غذائية.',
                'تحقق من هوية الملف والجنس والتواريخ والوحدات ووضعية القياس قبل استخدام النتائج. تحتفظ النتائج المستعادة بمرجعها وتاريخها الأصليين؛ ولا يصادق الاستيراد على محتواها الطبي. تصف إحصاءات المجموعة الصفوف المحفوظة ولا تمثل تقديراً سكانياً ممثلاً.',
                'احم الجهاز وملف تعريف المتصفح. يمكن لمن يشاركون هذا الملف الوصول إلى السجلات. لا يشفر التطبيق التخزين المحلي وPDF وCSV والنسخ العادية. يحمي خيار النسخة المشفرة الملف المصدر بتشفير AES-256-GCM وعبارة سرية يختارها المستخدم ولا تحفظ. لا يمكن الاستعادة دون العبارة. تحمي HTTPS نقل ملفات الموقع. استخدم معرفاً أو اسماً مستعاراً واحم وسائط النسخ.',
                'يبقى الحفظ التلقائي محلياً. صدّر بانتظام نسخة كاملة إلى وسيط محمي وتحقق من استعادتها. قد يمنع العطل أو تغيير عنوان الموقع أو مسح المتصفح أو فقدان الجهاز الوصول إلى البيانات. لا يتوفر ضمان لاستمرار الموقع أو احتفاظ المتصفح بالبيانات.',
                'تخضع هذه المعلومات واستخدام الخدمة لقانون النيجر مع مراعاة الأحكام الإلزامية المعمول بها. تواصل مع TIL للبحث عن تسوية ودية قبل اللجوء إلى المحكمة المختصة. لا يلغي أي شرط حقاً أو مسؤولية يفرضهما القانون.'
            ]],
            ['sources', 'المصادر والإسناد والتراخيص', [
                'يوزع الكود الأصلي لتطبيق Z-score Niger بموجب GNU GPL الإصدار 3 بقرار من Tout Informatique Lazaret. يجوز استخدامه ودراسته وتعديله وإعادة توزيعه، بما في ذلك تجارياً، مع احترام الترخيص. يتيح رابط «مصادر هذا الإصدار · GitHub» المصادر المقابلة والإشعارات والبصمات وتعليمات البناء للإصدار المعروض مجاناً، دون اشتراط مساهمة أو تبرع أو نجمة للمشروع. لا تشمل هذه الحقوق البرمجية ملفات الأطفال أو النسخ الاحتياطية الخاصة.',
                'مراجع النمو: معايير منظمة الصحة العالمية 2006 للأطفال دون الخامسة ومرجع 2007 للأعمار التي يغطيها كل مؤشر. تختلف مراجع الحساب عن توصيات الرعاية التغذوية والبروتوكولات الوطنية.',
                'حوّلت جداول LMS من مستودعي WHO Anthro الرسمي بترخيص GPL الإصدار 3 وAnthroPlus بترخيص GPL الإصدار 3 أو أحدث. تتضمن الحزمة الجداول المحولة وبياناتها الوصفية وبصمات المصادر. الروابط أدناه توفر الإشعارات الكاملة والمصادر الرسمية.',
                'تستخدم التقارير jsPDF 4.2.1 وAutoTable 5.0.8 بترخيص MIT وخطوط Amiri بترخيص SIL Open Font License 1.1 مع حفظ أسماء المؤلفين والإشعارات. لا تمنح تراخيص البرمجيات حقوقاً على ملفات الأطفال أو العلامات التجارية للغير.'
            ]]
        ], links: 'الوثائق والمصادر', contact: 'التواصل المهني'
    }
};
const cdcAttribution = {
    fr: 'Profil américain explicite : OMS avant 24 mois, puis tables CDC 2000 et méthode IMC étendue 2022 jusqu’à moins de 240 mois. Source : Centers for Disease Control and Prevention (CDC), National Center for Health Statistics. Les fichiers originaux, empreintes et méthodes sont fournis avec les sources. Cette utilisation ne constitue aucune approbation par le CDC, le HHS ou le gouvernement des États-Unis ; aucun logo CDC n’est utilisé. Les notices et conditions des contenus tiers restent applicables.',
    en: 'Explicit US profile: WHO under 24 months, then CDC 2000 tables and the 2022 extended BMI method to under 240 months. Source: Centers for Disease Control and Prevention (CDC), National Center for Health Statistics. Original files, hashes and methods are included in the sources. This use does not imply endorsement by CDC, HHS or the United States Government; no CDC logo is used. Third-party content notices and conditions remain applicable.',
    ar: 'الملف الأمريكي الصريح: منظمة الصحة العالمية قبل 24 شهرا، ثم جداول CDC 2000 وطريقة مؤشر كتلة الجسم الموسعة 2022 حتى أقل من 240 شهرا. المصدر: Centers for Disease Control and Prevention (CDC)، National Center for Health Statistics. تتضمن المصادر الملفات الأصلية والبصمات والطرق. لا يعني الاستخدام أي اعتماد من CDC أو HHS أو حكومة الولايات المتحدة؛ لا يستخدم شعار CDC. تظل إشعارات وشروط محتويات الغير سارية.'
};
const pcimaNotices = {
    fr: {
        privacy: 'Avec les cadres PCIMA, les observations facultatives peuvent aussi concerner le couple mère–nourrisson : allaitement, difficultés alimentaires, trajectoire pondérale, prématurité ou petit poids de naissance rapportés, risque ou danger maternel constaté, antécédents et risques médicaux ou sociaux. Le périmètre crânien et les plis cutanés facultatifs sont également conservés lorsqu’ils sont saisis. Collectez seulement les informations nécessaires ; aucun dossier maternel distinct ni questionnaire psychiatrique détaillé n’est créé. Dans le mode personnel, ces observations de santé restent locales avec la visite et peuvent figurer dans les sauvegardes et exports : protégez-les comme les autres données de santé. Aucun envoi vers une autorité PCIMA n’est effectué.',
        terms: 'Les cadres PCIMA Niger de janvier 2023 et mars 2025 sont des aides limitées au dépistage et à l’évaluation, sélectionnées explicitement avec le profil OMS. Ils ne remplacent ni l’examen, ni le protocole complet, ni les décisions du professionnel. Une inconnue ne signifie pas absence ; les contradictions des documents et les règles suspendues sont décrites dans les guides liés. Le document 2025 reçu ne constitue pas une confirmation indépendante de l’édition appliquée dans votre service. L’intégration et les tests techniques ne valent pas validation clinique ou homologation. Chaque visite conserve son cadre ; les résultats 2023 ne sont pas convertis automatiquement en 2025.',
        source: 'PCIMA Niger : documents attribués au ministère chargé de la Santé et à la Direction de la Nutrition, éditions janvier 2023 et mars 2025. Leur provenance, empreinte, pagination et les décisions de transcription sont documentées dans les guides PCIMA et leur inventaire liés ci-dessous. L’implémentation originale TIL de règles bornées est sous GPLv3 ; cela ne place pas les ouvrages eux-mêmes sous GPL. Les PDF complets, illustrations, photographies et coordonnées ne sont pas redistribués ; aucune autorisation ministérielle, certification ou approbation n’est revendiquée. Les critères de prise en charge sont distincts des tables LMS de croissance.',
        intergrowth: 'Profil postnatal INTERGROWTH : équations issues du paquet GIGS des auteurs et de London School of Hygiene & Tropical Medicine, commit fb58fe6596d4b289d5362c5efe00f882984d3186, sous GPL version 3 ou ultérieure. Sources, licence et adaptation TIL conservées ; les tables PDF Oxford ne sont pas redistribuées.',
        fentonPrivacy: "Fenton 2025 facultatif. Après confirmation, la passerelle transmet à FentonGrowth.ca des identifiants techniques, le sexe, l’âge en jours, le terme utile, les mesures disponibles et les options de calcul ou de rendu. Ni nom, ni numéro de dossier, ni date de naissance. Ces données de santé peuvent rester identifiantes. Selon le fournisseur, les entrées et CSV ne sont pas conservés. Les images et PDF peuvent être accessibles temporairement par URL publique unique, à récupérer sous une heure. Ce délai ne garantit pas l’effacement des traces techniques.",
        fentonTerms: 'Fenton 2025 (mode en ligne facultatif) : en l’absence de connexion ou en cas d’indisponibilité de l’API officielle, aucun résultat Fenton n’est simulé ni remplacé par OMS ; les moteurs locaux OMS, CDC et INTERGROWTH restent disponibles après installation locale. L’intégration et les tests informatiques ne valent ni validation clinique ni certification réglementaire.',
        fentonSource: 'Profil prématurés Fenton 2025 (Growth et BirthSize) : calculs et courbes officielles fournis via l’API officielle FentonGrowth.ca (Dr Tanis R. Fenton et collaborateurs, Fenton 2025 Preterm Growth Chart), utilisée gratuitement dans le cadre de l’autorisation écrite accordée pour un usage non commercial. Aucune table LMS Fenton n’est redistribuée ni intégrée dans le code source ; les droits des auteurs restent intégralement applicables.'
    },
    en: {
        privacy: 'With PCIMA contexts, optional observations may also concern the mother–infant pair: breastfeeding, feeding difficulties, weight trajectory, reported prematurity or low birth weight, observed maternal risk or danger, and medical/social history and risks. Optional head circumference and skinfolds are also retained when entered. Collect only necessary information; no separate maternal record or detailed psychiatric questionnaire is created. In personal mode these health observations remain local with the visit and may appear in backups and exports: protect them like other health data. Nothing is sent to a PCIMA authority.',
        terms: 'The Niger January 2023 and March 2025 PCIMA contexts provide bounded screening and assessment support, selected explicitly with the WHO profile. They do not replace examination, the complete protocol or professional decisions. Unknown does not mean absent; source inconsistencies and suspended rules are described in the linked guides. Receipt of the 2025 document does not independently confirm the edition implemented in your service. Integration and technical tests are not clinical validation or certification. Each visit retains its context; 2023 results are not automatically converted to 2025.',
        source: 'Niger PCIMA: documents attributed to the ministry responsible for Health and the Directorate of Nutrition, January 2023 and March 2025 editions. Provenance, hashes, pagination and transcription decisions are documented in the PCIMA guides and inventory linked below. The original bounded TIL rules implementation is GPLv3; this does not license the books themselves under GPL. Complete PDFs, illustrations, photographs and contact details are not redistributed; no ministerial authorization, certification or endorsement is claimed. Care criteria are separate from growth LMS tables.',
        intergrowth: 'INTERGROWTH postnatal profile: equations from the authors’ and London School of Hygiene & Tropical Medicine GIGS package, commit fb58fe6596d4b289d5362c5efe00f882984d3186, under GPL version 3 or later. Sources, licence and TIL adaptation are retained; Oxford PDF tables are not redistributed.',
        fentonPrivacy: "Optional Fenton 2025. After confirmation the gateway sends technical identifiers, sex, age in days, relevant gestation, available measurements and calculation or display options to FentonGrowth.ca. Names, case numbers and birth dates are omitted. Health data may still identify someone. The provider reports no retention of inputs or CSV outputs. Images and PDFs may be accessible temporarily via a unique public URL for retrieval within one hour. This is not a guarantee of log deletion.",
        fentonTerms: 'Fenton 2025 (optional online mode): when offline or when the official API is unavailable, no Fenton score is simulated or silently substituted with WHO; local WHO, CDC and INTERGROWTH engines remain available offline after successful local installation. Technical integration and tests do not constitute clinical validation or regulatory certification.',
        fentonSource: 'Fenton 2025 preterm profile (Growth and BirthSize): scores and official charts are retrieved via the official FentonGrowth.ca API (Dr Tanis R. Fenton et al., Fenton 2025 Preterm Growth Chart), used free of charge under written non-commercial authorization. No Fenton LMS reference tables are redistributed or embedded in the source code; authors’ rights remain fully applicable.'
    },
    ar: {
        privacy: 'قد تتعلق الملاحظات الاختيارية في سياقات PCIMA أيضاً بالأم والرضيع: الرضاعة الطبيعية وصعوبات التغذية ومسار الوزن والخداج أو انخفاض وزن الولادة المبلّغ عنهما، والخطر أو الحالة الخطرة لدى الأم، والسوابق والمخاطر الطبية والاجتماعية. تُحفظ أيضاً قياسات محيط الرأس وثنيات الجلد الاختيارية عند إدخالها. لا تجمع إلا المعلومات اللازمة؛ لا يُنشأ ملف منفصل للأم أو استبيان نفسي تفصيلي. في الوضع الشخصي تبقى هذه الملاحظات الصحية محلياً مع الزيارة وقد تظهر في النسخ الاحتياطية والملفات المصدرة؛ احمها مثل بقية البيانات الصحية. لا تُرسل إلى أي جهة PCIMA.',
        terms: 'تقدم سياقات PCIMA للنيجر، يناير 2023 ومارس 2025، مساعدة محدودة للتحري والتقييم تُختار صراحة مع ملف منظمة الصحة العالمية. لا تحل محل الفحص أو البروتوكول الكامل أو القرار المهني. غير معلوم لا يعني غياب الحالة؛ توضح الأدلة المرتبطة تناقضات المصدر والقواعد المعلقة. لا يثبت استلام وثيقة 2025 بصورة مستقلة الإصدار المطبق في مؤسستك. لا يمثل الدمج أو الاختبار التقني تحققاً سريرياً أو اعتماداً. تحتفظ كل زيارة بسياقها؛ لا تتحول نتائج 2023 تلقائياً إلى 2025.',
        source: 'PCIMA النيجر: وثائق منسوبة إلى الوزارة المكلفة بالصحة ومديرية التغذية، بإصداري يناير 2023 ومارس 2025. توثق الأدلة والجرد المرتبطة أدناه مصدر النسخ وبصماتها وترقيم صفحاتها وقرارات تحويل القواعد. يخضع تنفيذ TIL الأصلي للقواعد المحدودة لترخيص GPLv3؛ ولا يجعل ذلك الكتب نفسها خاضعة لهذا الترخيص. لا يعاد توزيع ملفات PDF الكاملة أو الرسوم أو الصور أو بيانات الاتصال؛ لا يُدّعى تفويض وزاري أو اعتماد أو تأييد. تختلف معايير الرعاية عن جداول LMS للنمو.',
        intergrowth: 'ملف INTERGROWTH لما بعد الولادة: معادلات من حزمة GIGS للمؤلفين وLondon School of Hygiene & Tropical Medicine، عند الالتزام fb58fe6596d4b289d5362c5efe00f882984d3186، بترخيص GPL الإصدار 3 أو أحدث. تُحفظ المصادر والترخيص وتكييف TIL؛ ولا يعاد توزيع جداول PDF من Oxford.',
        fentonPrivacy: "خدمة Fenton 2025 اختيارية. بعد الموافقة ترسل البوابة إلى FentonGrowth.ca معرفات تقنية والجنس والعمر بالأيام وعمر الحمل عند الحاجة والقياسات وخيارات الحساب أو العرض دون الاسم أو رقم الملف أو تاريخ الميلاد. قد تسمح البيانات بالتعرف على الطفل. يفيد المزود بأنه لا يحتفظ بالمدخلات وملفات CSV. قد تتاح الصور وملفات PDF مؤقتاً عبر رابط عام فريد للتنزيل خلال ساعة. هذا لا يضمن حذف السجلات التقنية.",
        fentonTerms: 'Fenton 2025 (الوضع الاختياري عبر الإنترنت): عند انقطاع الاتصال أو تعذر الوصول إلى الواجهة الرسمية، لا تُحاكى أي نتيجة Fenton ولا تُستبدل بصمت بنتائج منظمة الصحة العالمية؛ وتبقى المحركات المحلية متاحة دون اتصال بعد اكتمال التثبيت المحلي. لا يمثل الدمج التقني أو الاختبارات تحققاً سريرياً أو اعتماداً تنظيمياً.',
        fentonSource: 'ملف الخدّج Fenton 2025 (Growth وBirthSize): تُسترجع الدرجات والرسوم البيانية الرسمية عبر واجهة FentonGrowth.ca الرسمية (الدكتورة تانيس ر. فينتون وفريقها، مخطط نمو الخدّج Fenton 2025) مجاناً بموجب إذن كتابي للاستخدام غير التجاري. لا تُعاد توزيع أي جداول LMS لـ Fenton ولا تُدمج في الشفرة المصدرية؛ وتبقى حقوق المؤلفين سارية بالكامل.'
    }
};
for (const [lang, c] of Object.entries(content)) {
    c.sections.find(section => section[0] === 'sources')[2].push(cdcAttribution[lang]);
    c.sections.find(section => section[0] === 'sources')[2].push(pcimaNotices[lang].intergrowth, pcimaNotices[lang].fentonSource, pcimaNotices[lang].source);
    c.sections.find(section => section[0] === 'privacy')[2].push(pcimaNotices[lang].privacy, pcimaNotices[lang].fentonPrivacy);
    c.sections.find(section => section[0] === 'terms')[2].push(pcimaNotices[lang].terms, pcimaNotices[lang].fentonTerms);
    c.sections.find(s=>s[0]==='privacy')[2].push(({"fr": "Collaboration facultative. Supabase traite l’adresse de compte, le profil, les invitations, les rôles, les opérations et les données partagées (dossiers, visites, observations et résultats selon les droits). Le service de messagerie reçoit l’adresse et les messages de compte. Cloudflare Turnstile protège certaines opérations. Vercel et les services de quotas dont Upstash peuvent traiter des traces réseau ou des compteurs techniques. Des traitements hors du Niger sont possibles. Confirmer les lieux, garanties et durées avant usage institutionnel. Un effacement local ne supprime ni les copies partagées, ni les journaux, ni les exports. Pour signaler un abus ou demander une rectification, contacter le responsable du service ou {email} sans joindre de données médicales. Harcèlement, contenu illicite et divulgation non autorisée sont interdits.", "en": "Optional collaboration. Supabase processes account email, profile, invitations, roles, operations and shared data (records, visits, observations and results subject to permissions). The email service receives addresses and account messages. Cloudflare Turnstile protects certain actions. Vercel and quota services including Upstash may process network metadata or technical counters. Processing outside Niger is possible. Confirm locations, safeguards and retention before institutional use. Local deletion does not remove shared copies, logs or exports. Report abuse or request correction through the service manager or {email} without medical details. Harassment, illegal content and unauthorized disclosure are prohibited.", "ar": "التعاون اختياري. تعالج Supabase بريد الحساب والملف الشخصي والدعوات والأدوار والعمليات والبيانات المشتركة كالملفات والزيارات والملاحظات والنتائج حسب الصلاحيات. تتلقى خدمة البريد العنوان ورسائل الحساب. تحمي Cloudflare Turnstile بعض العمليات. قد تعالج Vercel وخدمات الحصص مثل Upstash بيانات الاتصال أو العدادات. قد تجري المعالجة خارج النيجر. يجب التحقق من المواقع والضمانات ومدد الاحتفاظ قبل الاستخدام المؤسسي. الحذف المحلي لا يحذف النسخ المشتركة والسجلات والصادرات. أبلغ عن الإساءة أو اطلب التصحيح من مسؤول الخدمة أو {email} دون تفاصيل طبية. يحظر التحرش والمحتوى غير المشروع والكشف دون إذن."})[lang]);
    c.sections.find(s=>s[0]==='privacy')[2].push({
        fr:'Le cadre national comprend la loi n° 2022-59 du 16 décembre 2022 modifiée par la loi n° 2023-31 du 4 juillet 2023. Les bases juridiques, responsabilités, transferts, durées et modalités d’exercice des droits doivent être confirmés pour chaque déploiement. TIL ne revendique pas de conformité générale. Pour un abus, un contenu illicite, du harcèlement ou une divulgation non autorisée, écrire à {email} ou au responsable de l’espace sans données médicales ni secrets. Les modalités de traitement des demandes et signalements figurent ci-dessous.',
        en:'The national framework includes Law 2022-59 of 16 December 2022 as amended by Law 2023-31 of 4 July 2023. Legal bases, roles, transfers, retention and rights procedures must be confirmed for each deployment. TIL does not claim general legal compliance. For abuse, illegal content, harassment or unauthorized disclosure, contact {email} or the workspace manager without health data or secrets. The request and reporting process is set out below.',
        ar:'يشمل الإطار الوطني القانون 2022-59 المؤرخ 16 ديسمبر 2022 المعدل بالقانون 2023-31 المؤرخ 4 يوليو 2023. يجب تحديد الأسس القانونية والمسؤوليات والتحويلات ومدد الاحتفاظ وإجراءات الحقوق لكل نشر. لا تدعي TIL الامتثال القانوني العام. للإبلاغ عن الإساءة أو المحتوى غير المشروع أو التحرش أو الإفصاح غير المصرح به، تواصل مع {email} أو مسؤول المساحة دون بيانات صحية أو أسرار. ترد إجراءات الطلبات والبلاغات أدناه.'
    }[lang]);
    c.updated = {fr:'Mise à jour : 1er janvier 2027',en:'Updated: 1 January 2027',ar:'التحديث: 1 يناير 2027'}[lang];
}
const additionalSections = {
  "fr": [
    [
      "rights",
      "Vos droits et demandes",
      [
        "Pour accéder, rectifier, obtenir une copie, demander l’effacement, la limitation ou contester un traitement, contactez le responsable du dossier ou de l’espace partagé. Pour le compte, le service TIL et vos échanges avec TIL, écrivez à {email}, objet « Z-score Niger — demande de droits ». Indiquez seulement le type de demande, le contexte et un moyen sûr de vous répondre. Ne joignez pas de dossier médical, pièce d’identité, mot de passe ou jeton au premier message.",
        "Une vérification proportionnée de l’identité et de l’habilitation précède toute communication ou suppression. TIL examine les demandes qui relèvent de son service et oriente les autres vers l’organisme responsable. Une réponse motivée précise les actions effectuées, les limites, les copies ou sauvegardes résiduelles et les voies de réexamen. Les délais dépendent du droit applicable et des vérifications nécessaires. Les exports déjà transmis et les supports locaux doivent être gérés séparément."
      ]
    ],
    [
      "children",
      "Protection des enfants et des personnes vulnérables",
      [
        "Les enfants évalués sont des bénéficiaires, pas nécessairement des utilisateurs ni des titulaires de compte. L’outil est destiné aux professionnels, agents habilités et adultes responsables ; les mineurs ne doivent pas créer ou utiliser seuls un espace de données de santé. Il ne propose ni messagerie publique destinée aux enfants ni service d’urgence. Aucun contrôle automatique de l’âge des utilisateurs n’est revendiqué.",
        "Le responsable de l’évaluation doit informer l’enfant de manière adaptée à son âge et son représentant habilité lorsque requis, vérifier le fondement du traitement et recueillir les autorisations nécessaires. Ne saisir que les données indispensables ; privilégier un identifiant pseudonyme et ne pas partager de dossier identifiable hors des personnes autorisées. Les données de la mère et du nourrisson doivent aussi être protégées. Une demande du représentant est vérifiée selon son habilitation et l’intérêt de l’enfant."
      ]
    ],
    [
      "providers",
      "Prestataires, transferts et conservation",
      [
        "Vercel : distribution du site et passerelle Fenton, avec traces techniques de connexion. Le plan Hobby consulté indique une fenêtre de journaux d’exécution de 1 heure ; les journaux de construction ont un régime différent. Supabase : hébergement de la collaboration et de l’authentification, offre Free constatée sur la base de Francfort (eu-central-1) avec 1 jour de journaux consultables et sans sauvegarde quotidienne automatique ; les données d’espace restent tant qu’elles ne sont pas supprimées conformément aux droits et règles applicables. La région ne garantit pas que tous les traitements techniques restent en Europe.",
        "Upstash : compteurs techniques de limitation et de disponibilité, avec expirations applicatives selon le compteur ; base dédiée Z-score constatée en offre Free (us-east-1, sans réplique, sauvegarde quotidienne désactivée). Ces expirations ne fixent pas la conservation des journaux internes du fournisseur. Cloudflare et Turnstile : infrastructure et vérifications de sécurité ; les signaux de connexion peuvent inclure IP, navigateur et empreinte TLS. La validité de 5 minutes du jeton Turnstile ne constitue pas une durée de conservation des signaux.",
        "Brevo : courriels transactionnels de compte et de collaboration. Le fournisseur indique une conservation par défaut sans limite pour les journaux et aperçus, sauf règle configurée ; la configuration exacte n’est pas attestée ici. Tally : formulaires de retour facultatifs ; les réponses peuvent rester jusqu’à leur suppression, puis dans la corbeille jusqu’à 90 jours sauf suppression définitive anticipée. Ne soumettez pas de données médicales.",
        "FentonGrowth : entrées et résultats CSV non conservés selon la déclaration du fournisseur ; fichiers de rendu temporaires, à récupérer sous une heure, puis supprimés selon cette déclaration. La localisation de l’hébergement et les durées des traces techniques ne sont pas établies. Les dossiers et exports enregistrés dans Z-score ne sont pas soumis à ce délai.",
        "Les conditions des prestataires, régions et durées connues sont détaillées dans le guide lié. La durée exacte de certaines traces, copies de secours et traitements de support reste non confirmée. Des transferts hors du Niger sont possibles ; aucun DPA signé séparément ni conformité générale n’est affirmé."
      ]
    ],
    [
      "conduct",
      "Conduite, signalements et recours",
      [
        "Les menaces, le harcèlement, l’intimidation, la discrimination, les contenus illicites, l’exploitation des mineurs, les divulgations non autorisées de données et les accès détournés sont interdits. Les espaces partagés ne sont pas publics ; aucun filtrage automatique des contenus n’est promis.",
        "Signalez confidentiellement à {email} (objet « Z-score Niger — signalement confidentiel ») ou au responsable de l’espace. Décrivez le problème sans données médicales ni secrets. En cas de danger imminent, contactez les services de secours ou de protection appropriés ; Z-score n’est pas un service d’urgence.",
        "Le traitement prévoit une évaluation de l’urgence, la protection contre les représailles, la conservation minimale des preuves, une décision motivée et un réexamen. Les mesures sont limitées aux droits réels du responsable : correction, restriction d’accès, retrait ou suspension lorsque possible. Si TIL est mis en cause, vous pouvez vous adresser à l’organisme responsable ou à une autorité compétente ; aucun médiateur indépendant désigné n’est revendiqué."
      ]
    ]
  ],
  "en": [
    [
      "rights",
      "Your rights and requests",
      [
        "For access, correction, a copy, erasure, restriction or objections to processing, contact the record or shared-workspace controller. For your account, the TIL service or correspondence with TIL, email {email}, subject “Z-score Niger — data rights request”. Initially provide only your request type, context and a safe reply method. Do not attach medical records, identity documents, passwords or tokens.",
        "Proportionate verification of identity and authority precedes disclosure or deletion. TIL handles requests concerning its service and directs other requests to the responsible organisation. A reasoned response describes actions taken, limitations, residual copies or backups and review options. Timing depends on applicable law and verification. Previously distributed exports and local copies must be handled separately."
      ]
    ],
    [
      "children",
      "Protection of children and vulnerable persons",
      [
        "Children being assessed are beneficiaries, not necessarily users or account holders. The tool is intended for professionals, authorised workers and responsible adults; minors should not independently create or use health-data workspaces. No public messaging service for children or emergency service is provided. No automatic user age verification is claimed.",
        "The assessment controller must provide age-appropriate information to the child and authorised representative where required, establish a lawful basis and obtain necessary permissions. Collect only necessary information; prefer pseudonymous identifiers and do not share identifiable records outside authorised persons. Maternal and infant information also requires protection. A representative’s request is assessed against their authority and the child’s interests."
      ]
    ],
    [
      "providers",
      "Providers, transfers and retention",
      [
        "Vercel: site delivery and Fenton gateway, including technical connection logs. The documented Hobby runtime-log window is one hour; build logs follow different rules. Supabase: collaboration and authentication hosting, Free plan observed on the Frankfurt (eu-central-1) database with 1-day log access and no automated daily backups; workspace data remains until deleted subject to applicable rights and rules. The region does not guarantee that all technical processing stays in Europe.",
        "Upstash: technical rate and availability counters with application-specific expirations; dedicated Z-score database observed on the Free tier (us-east-1, no read replicas, daily backups disabled). These expirations do not determine provider internal log retention. Cloudflare and Turnstile: infrastructure and security checks; connection signals can include IP address, browser and TLS fingerprint. The five-minute Turnstile token validity is not a signal retention period.",
        "Brevo: transactional account and collaboration emails. The provider documents indefinite default retention of logs and previews unless a rule is set; the actual setting is not attested here. Tally: optional feedback forms; submissions may remain until deletion, then in Trash for up to 90 days unless permanently removed sooner. Do not submit medical data.",
        "FentonGrowth: the provider reports no retention of inputs or CSV outputs; temporary chart files must be retrieved within one hour and are then deleted according to its statement. Hosting location and technical log retention are not established. Records and exports saved in Z-score are not governed by that interval.",
        "Provider terms, known regions and retention are detailed in the linked guide. Exact retention of some logs, backups and support processing remains unconfirmed. Transfers outside Niger are possible; no separate signed DPA or general legal compliance is asserted."
      ]
    ],
    [
      "conduct",
      "Conduct, reporting and review",
      [
        "Threats, harassment, intimidation, discrimination, illegal content, exploitation of minors, unauthorised data disclosure and misuse of access are prohibited. Shared spaces are not public; no automated content filtering is promised.",
        "Report confidentially to {email} (subject “Z-score Niger — confidential report”) or the workspace manager. Describe the issue without health data or secrets. For imminent danger contact appropriate emergency or protection services; Z-score is not an emergency service.",
        "The process provides for urgency assessment, protection against retaliation, minimal evidence preservation, a reasoned decision and review. Measures are limited to the responsible party’s actual authority: correction, access restriction, removal or suspension where possible. If TIL is implicated, contact the responsible organisation or competent authority; no designated independent ombudsperson is claimed."
      ]
    ]
  ],
  "ar": [
    [
      "rights",
      "حقوقك وطلباتك",
      [
        "لطلب الاطلاع أو التصحيح أو نسخة من البيانات أو المحو أو تقييد المعالجة أو الاعتراض عليها، تواصل مع المسؤول عن الملف أو المساحة المشتركة. ولما يتعلق بحسابك أو خدمة TIL أو مراسلاتك معها، راسل {email} بعنوان «Z-score Niger — طلب حقوق البيانات». اذكر نوع الطلب والسياق ووسيلة آمنة للرد فقط. لا ترفق سجلات طبية أو وثائق هوية أو كلمات مرور أو رموزاً سرية في الرسالة الأولى.",
        "يُتحقق من الهوية والصلاحية بشكل متناسب قبل الإفصاح أو المحو. تعالج TIL الطلبات المتعلقة بخدمتها وتحيل الطلبات الأخرى إلى الجهة المسؤولة. يوضح الرد المعلل الإجراءات والقيود والنسخ المتبقية أو الاحتياطية وسبل المراجعة. تعتمد المهل على القانون المعمول به والتحقق اللازم. يجب إدارة النسخ المحلية والصادرات التي سبق توزيعها بشكل منفصل."
      ]
    ],
    [
      "children",
      "حماية الأطفال والأشخاص المعرضين للخطر",
      [
        "الأطفال الذين يجري تقييمهم مستفيدون وليسوا بالضرورة مستخدمين أو أصحاب حسابات. الأداة مخصصة للمهنيين والعاملين المخولين والبالغين المسؤولين؛ لا ينبغي للقاصرين إنشاء مساحات للبيانات الصحية أو استخدامها بمفردهم. لا توفر الأداة مراسلة عامة للأطفال أو خدمة طوارئ. ولا ندعي وجود تحقق آلي من عمر المستخدم.",
        "على المسؤول عن التقييم تقديم معلومات مناسبة لعمر الطفل ولممثله المخول عند الاقتضاء، وتحديد الأساس القانوني والحصول على الأذونات اللازمة. اجمع المعلومات الضرورية فقط وفضل المعرفات المستعارة ولا تشارك ملفات قابلة للتعرف خارج نطاق المخولين. وتجب حماية بيانات الأم والرضيع أيضاً. يُدرس طلب الممثل وفق صلاحياته ومصلحة الطفل."
      ]
    ],
    [
      "providers",
      "مقدمو الخدمات والتحويلات والاحتفاظ",
      [
        "Vercel: توزيع الموقع وبوابة Fenton وسجلات الاتصال التقنية. مدة سجلات التشغيل الموثقة لخطة Hobby ساعة واحدة، ولسجلات البناء قواعد مختلفة. Supabase: استضافة التعاون والمصادقة، خطة Free مؤكدة لقاعدة البيانات في فرانكفورت (eu-central-1) مع يوم واحد للسجلات ودون نسخ احتياطي يومي تلقائي؛ تبقى بيانات المساحات حتى حذفها وفق الحقوق والقواعد السارية. لا يضمن اختيار المنطقة بقاء جميع عمليات المعالجة التقنية في أوروبا.",
        "Upstash: عدادات تقنية للحد من الطلبات والإتاحة بمدد انتهاء خاصة بالتطبيق؛ قاعدة البيانات المخصصة لـ Z-score مؤكدة على الخطة المجانية (us-east-1، دون نسخ قراءة، مع تعطيل النسخ الاحتياطي اليومي). ولا تحدد هذه المدد احتفاظ المزود بالسجلات الداخلية. Cloudflare وTurnstile: البنية التحتية والتحقق الأمني؛ قد تشمل إشارات الاتصال عنوان IP والمتصفح وبصمة TLS. صلاحية رمز Turnstile لخمس دقائق ليست مدة الاحتفاظ بالإشارات.",
        "Brevo: رسائل البريد الإلكتروني الخاصة بالحساب والتعاون. يفيد المزود بأن الاحتفاظ الافتراضي بالسجلات ومعاينات الرسائل غير محدد المدة ما لم تُضبط قاعدة؛ ولم يتأكد الإعداد الفعلي هنا. Tally: نماذج ملاحظات اختيارية؛ قد تبقى الردود حتى حذفها ثم في سلة المهملات مدة تصل إلى 90 يوماً ما لم تُحذف نهائياً قبل ذلك. لا ترسل بيانات طبية.",
        "FentonGrowth: يفيد المزود بأنه لا يحتفظ بالمدخلات ونتائج CSV، وأن ملفات الرسوم المؤقتة تُسترجع خلال ساعة ثم تُحذف وفق إفادته. لم يتأكد مكان الاستضافة أو مدة احتفاظ السجلات التقنية. ولا تخضع الملفات والصادرات المحفوظة في Z-score لهذه المدة.",
        "يوضح الدليل المرتبط شروط المزودين والمناطق والمدد المعروفة. لا تزال مدة بعض السجلات والنسخ الاحتياطية ومعالجة الدعم غير مؤكدة. قد تحدث تحويلات خارج النيجر؛ ولا ندعي وجود اتفاقية معالجة موقعة بشكل منفصل أو امتثال قانوني عام."
      ]
    ],
    [
      "conduct",
      "السلوك والإبلاغ والمراجعة",
      [
        "تُحظر التهديدات والتحرش والترهيب والتمييز والمحتوى غير المشروع واستغلال القاصرين والإفصاح غير المصرح به عن البيانات وإساءة استخدام الوصول. المساحات المشتركة ليست عامة؛ ولا نعد بترشيح آلي للمحتوى.",
        "أبلغ بسرية إلى {email} بعنوان «Z-score Niger — بلاغ سري» أو مسؤول المساحة. صف المشكلة من دون بيانات صحية أو أسرار. عند وجود خطر وشيك اتصل بخدمات الطوارئ أو الحماية المناسبة؛ Z-score ليست خدمة طوارئ.",
        "يتضمن الإجراء تقييم الاستعجال والحماية من الانتقام وحفظ الحد الأدنى من الأدلة وقراراً معللاً ومراجعة. تقتصر التدابير على صلاحيات المسؤول الفعلية: التصحيح أو تقييد الوصول أو الإزالة أو التعليق عند الإمكان. إذا كانت TIL طرفاً في الشكوى يمكن التواصل مع الجهة المسؤولة أو السلطة المختصة؛ ولا ندعي تعيين وسيط مستقل."
      ]
    ]
  ]
};
for (const [lang,c] of Object.entries(content)) {
    c.sections.splice(2,0,...additionalSections[lang]);
}
module.exports = { publisher, content };
