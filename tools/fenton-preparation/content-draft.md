# Fenton 2025 — draft for References and Help (FR / EN / AR)

Status: editorial preparation only. Not installed in the app, not proof of availability, no institutional endorsement. Review clinical terminology, provider conditions and final API contract before publication. Scientific source: Fenton et al., 2025, Fenton Third-Generation Growth Charts of Preterm Infants Without Abnormal Fetal Growth: A Systematic Review and Meta-Analysis, *Paediatric and Perinatal Epidemiology*, 39(6), 543–555, [DOI 10.1111/ppe.70035](https://doi.org/10.1111/ppe.70035), [PubMed 40534585](https://pubmed.ncbi.nlm.nih.gov/40534585/). Full text: [PMC12391854](https://pmc.ncbi.nlm.nih.gov/articles/PMC12391854/). Bibliographic metadata checked 10 December 2026. Usage distinctions also follow the provider's Growth Plotter and Bulk Processor guides (March 2026); exact API age boundaries are not yet qualified. Official service: [FentonGrowth](https://fentongrowth.ca/).

## FR — Références
Fenton 2025 désigne la troisième génération des courbes de croissance du prématuré. La référence couvre le poids, la longueur et le périmètre crânien selon le sexe et l'âge pertinent. Le suivi de croissance (Growth Monitoring) utilise l'âge postmenstruel jusqu'à 50 semaines selon les guides. L'évaluation à la naissance (Birthsize) concerne les mesures à la naissance entre 22 et 42 semaines de gestation selon ces mêmes guides. Les limites exactes en jours, notamment aux extrémités, restent à vérifier. Les résultats Fenton ne remplacent pas automatiquement les autres références et ne constituent pas à eux seuls un diagnostic. Les tables normatives ne sont pas redistribuées dans Z-Score Niger.

## FR — Aide
- Individuel : choisir le mode, le sexe, l'âge en semaines et jours et les mesures disponibles (poids g, longueur cm, périmètre crânien cm). Distinguer âge gestationnel à la naissance, temps écoulé depuis la naissance et âge postmenstruel. Pour le suivi, ce dernier correspond à la somme des deux premiers lorsqu'ils sont connus. Ne pas inventer un âge manquant.
- Lots : regrouper les observations du même nourrisson dans une même série, vérifier les unités et l'ordre des observations. Le modèle CSV local ne sera pas le contrat API externe. La limite annoncée est une taille de paquet, pas un nombre fixe d'enfants.
- Résultats envisagés : Z-scores, percentiles et deltas lorsqu'ils sont fournis ; les documents JPG/PDF officiels seront clairement identifiés. Un delta du PDF peut se rapporter à la première observation, non à la naissance. Ne pas recalculer à partir des valeurs arrondies.
- Connexion et confidentialité : le nouveau calcul nécessitera Internet et une action explicite. Aucun nom, identifiant médical réel ou date exacte non nécessaire ne devra être transmis. Les résultats conservés pourront être consultés hors ligne après validation du stockage. Les formats de sauvegarde existants restent inchangés pendant cette préparation. Les fichiers temporaires du fournisseur exigent une clarification de confidentialité.
- En cas d'erreur : conserver le brouillon local. Une demande d'issue inconnue ne doit pas être relancée automatiquement. Les fonctions locales restent disponibles.
- Statut : intégration en préparation ; accès officiel et qualification non acquis. Aucune utilisation clinique réelle autorisée à ce stade.

## EN — References
Fenton 2025 is the third generation of preterm infant growth charts, covering weight, length and head circumference by sex and relevant age. The provider guides describe Growth Monitoring up to 50 weeks postmenstrual age, and Birthsize for measurements at birth from 22 to 42 gestational weeks. Exact day-specific boundaries remain to be verified. Fenton does not automatically replace other references and results alone do not establish a diagnosis. Z-Score Niger does not redistribute the normative tables.

## EN — Help
- Individual: select the mode, sex, age in weeks and days and available measurements (weight in g, length and head circumference in cm). Distinguish gestational age at birth, chronological age and postmenstrual age, which is their sum when both are known. Do not invent missing ages.
- Batch: group measurements for the same infant, check units and observation order. The local CSV template is not the external API contract. The announced limit concerns package size, not a fixed infant count.
- Planned results: Z-scores, percentiles and deltas when supplied; official JPG/PDF charts will be identified. The PDF delta may refer to the first available observation, not birth. Never recompute it from rounded scores.
- Connectivity and privacy: new calculations require internet access and explicit action. Names, actual medical identifiers and unnecessary exact dates must not be sent. Saved results may be viewed offline after storage validation. Existing backup formats remain unchanged during preparation. Temporary provider documents require further privacy clarification.
- On error: retain the local draft. Do not automatically repeat a request with unknown outcome. Local functions remain available.
- Status: integration in preparation; official access and qualification pending. No real clinical use authorized at this stage.

## AR — المراجع
يشير Fenton 2025 إلى الجيل الثالث من منحنيات نمو الأطفال الخدّج، ويشمل الوزن والطول ومحيط الرأس بحسب الجنس والعمر المناسب. توضح أدلة مزوّد الخدمة أن متابعة النمو (Growth Monitoring) تمتد إلى 50 أسبوعًا من العمر التالي للحيض، وأن تقييم القياسات عند الولادة (Birthsize) يشمل الفترة من 22 إلى 42 أسبوعًا من عمر الحمل. لا تزال الحدود الدقيقة بالأيام بحاجة إلى التحقق. لا تحلّ نتائج Fenton محل المراجع الأخرى تلقائيًا، ولا تكفي وحدها للتشخيص. لا يعيد Z-Score Niger توزيع الجداول المرجعية المعيارية.

## AR — المساعدة
- المعالجة الفردية: اختيار الوضع والجنس والعمر بالأسابيع والأيام والقياسات المتاحة: الوزن بالغرام، والطول ومحيط الرأس بالسنتيمتر. يجب التمييز بين عمر الحمل عند الولادة والعمر الزمني منذ الولادة والعمر التالي للحيض الذي يساوي مجموعهما إذا كانا معلومين. لا تُفترض الأعمار المفقودة.
- المعالجة الجماعية: جمع قياسات الطفل نفسه في سلسلة واحدة والتحقق من الوحدات وترتيب القياسات. قالب CSV المحلي ليس عقد واجهة المزوّد. الحد المعلن يتعلق بحجم حزمة البيانات وليس بعدد ثابت من الأطفال.
- النتائج المتوقعة: درجات Z والمئينات وفروق درجات Z عند توفرها، مع تمييز المستندات الرسمية JPG/PDF. قد يُحسب الفرق في PDF نسبة إلى أول قياس متاح وليس إلى الولادة. لا يُعاد حسابه من القيم المقرّبة.
- الاتصال والخصوصية: الحساب الجديد يتطلب الإنترنت وإجراءً صريحًا. لا تُرسل الأسماء أو المعرفات الطبية الفعلية أو التواريخ الدقيقة غير الضرورية. يمكن الاطلاع على النتائج المحفوظة دون اتصال بعد اعتماد التخزين. تبقى صيغ النسخ الاحتياطية الحالية دون تغيير أثناء التحضير. تتطلب المستندات المؤقتة للمزوّد توضيحات إضافية بشأن الخصوصية.
- عند الخطأ: الاحتفاظ بالمسودة المحلية. لا تُعاد تلقائيًا الطلبات مجهولة النتيجة. تظل الوظائف المحلية متاحة.
- الحالة: التكامل قيد التحضير؛ الوصول الرسمي والتحقق النهائي لم يُستكملا. الاستخدام السريري الفعلي غير مصرح به حاليًا.

## Developer and administrator — activation checklist
No public route, network credentials or service enabled in this candidate. Before enabling: obtain provider endpoint/schema/auth/rate constraints and official fixtures; verify age domains and missing-value semantics; isolate test and production credentials; implement durable shared admission, abuse prevention for anonymous flow, budget and concurrency caps, hard disable, bounded request/response sizes and deadlines; forbid retries after uncertain submission without an official reconciliation mechanism; implement constrained document egress and validate content; complete hosting/retention/responsibility review, especially temporary public files; obtain owner approval of significant UI and shared storage schemas; qualify FR/EN/AR and RTL on actual browsers; regenerate canonical release and source package with reviewed allowlists. No real health records, including pseudonymized records, during synthetic qualification.

## FAQ draft
- Why internet? The calculation is performed by the provider, not by a local reconstruction of its tables.
- Why not a local engine? Distribution of the underlying normative tables is not authorized for this open-source distribution.
- Will prior results be usable offline? Only after validated local storage; no new remote calculation offline.
- Does the reference establish a diagnosis or endorsement? No.
- What if the service is unavailable? Keep local drafts, show explicit error states and preserve local references; do not substitute another reference silently.
- Are charts confidential because their URLs are unique? No. The provider's temporary public storage requires clarification before clinical use.
- Is access permanently free? No such guarantee; final access, quotas, terms and attribution remain to be confirmed.
