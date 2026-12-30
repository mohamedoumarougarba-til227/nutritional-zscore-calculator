'use strict';
(()=>{
const ORIGIN='https://gvzblriartwetmjbrmid.supabase.co';
// Public project identifier only. Never substitute a privileged key here.
const PUBLISHABLE_KEY="sb_publishable_w3oUaXje6O3lLcZ8GSGT-g_VoA974kQ";
// Optional site key is public build configuration. The server Auth setting is the enforcement authority.
const turnstileUrl='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let turnstileLoading=null;
function loadAuthTurnstile(){
    if(globalThis.turnstile?.render)return Promise.resolve(globalThis.turnstile);
    if(turnstileLoading)return turnstileLoading;
    turnstileLoading=new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src=turnstileUrl;script.async=true;
        const timer=setTimeout(()=>finish(false),12000);
        function finish(ok){clearTimeout(timer);script.onload=script.onerror=null;if(ok&&globalThis.turnstile?.render)resolve(globalThis.turnstile);else{script.remove();reject(new Error('turnstile_unavailable'));}}
        script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.append(script);
    }).catch(error=>{turnstileLoading=null;throw error;});
    return turnstileLoading;
}
function mountAuthTurnstile(form,lang){
    const sitekey=document.querySelector('meta[name="zscore-auth-turnstile-sitekey"]')?.content.trim();
    if(!sitekey)return null;
    const copy={fr:['Vérification de sécurité en cours…','Effectuez la vérification de sécurité.','Vérification indisponible. Réessayer'],en:['Security check loading…','Complete the security check.','Check unavailable. Retry'],ar:['جارٍ تحميل التحقق الأمني…','أكمل التحقق الأمني.','التحقق غير متاح. أعد المحاولة']}[lang]||['Loading…','Complete the security check.','Retry'];
    const host=document.createElement('div'),status=document.createElement('p'),retry=document.createElement('button');
    host.setAttribute('aria-label',copy[1]);status.setAttribute('role','status');retry.type='button';retry.textContent=copy[2];retry.hidden=true;
    const submit=form.querySelector('button[type=submit]');form.insertBefore(host,submit);form.insertBefore(status,submit);form.insertBefore(retry,submit);
    let id=null,api=null,token=null,disposed=false,loading=false;
    const clear=()=>{token=null;status.textContent=copy[1]};
    const failed=()=>{if(disposed)return;clear();retry.hidden=false;};
    const start=async()=>{if(disposed||loading)return;loading=true;retry.hidden=true;status.textContent=copy[0];try{
        api=await loadAuthTurnstile();if(disposed)return;
        if(id!==null){api.remove(id);id=null;}
        id=api.render(host,{sitekey,language:lang,callback:value=>{if(!disposed){token=typeof value==='string'&&value.length<=4096?value:null;status.textContent=token?'':copy[1];}},'expired-callback':()=>{if(disposed)return;clear();if(api&&id!==null){try{api.reset(id);}catch{failed();}}else failed();},'timeout-callback':failed,'error-callback':failed,'response-field':false});
    }catch{failed();}finally{loading=false;}};
    retry.addEventListener('click',()=>void start());void start();
    return {take(){if(!token){status.textContent=copy[1];return null;}const value=token;clear();return value;},dispose(){disposed=true;token=null;if(api&&id!==null)try{api.remove(id);}catch{}id=null;}};
}
const PAGE=25;
const NOTIFICATION_PAGE_SIZE=7,NOTIFICATION_BATCH_SIZE=49,RECEIPT_PAGE_SIZE=4;
// Keep server batches aligned with the visible pages; only a terminal batch establishes a total.
function notificationWindow(items,truncated,batch,page){
    const last=Math.max(1,Math.ceil(items.length/NOTIFICATION_PAGE_SIZE)),local=Math.max(1,Math.min(last,page)),offset=(local-1)*NOTIFICATION_PAGE_SIZE,rows=items.slice(offset,offset+NOTIFICATION_PAGE_SIZE),base=batch*NOTIFICATION_BATCH_SIZE;
    return {rows,local,last,number:batch*(NOTIFICATION_BATCH_SIZE/NOTIFICATION_PAGE_SIZE)+local,from:rows.length?base+offset+1:0,to:base+offset+rows.length,total:truncated?null:base+items.length,previous:batch>0||local>1,next:local<last||truncated};
}
const labels={
fr:{account:'Compte collaboratif',pilot:'Espace collaboratif',warning:'Les fonctions collaboratives dépendent de vos habilitations. Pour les présentations, utilisez uniquement des dossiers fictifs. Vos dossiers personnels restent sur cet appareil.',login:'Se connecter',signup:'Créer un compte',recover:'Mot de passe oublié',confirm:'Confirmer l’adresse',email:'Adresse e-mail',password:'Mot de passe',newPassword:'Nouveau mot de passe (8 caractères minimum)',code:'Code reçu par e-mail (6 chiffres)',totp:'Code de votre application d’authentification',verify:'Vérifier',resend:'Renvoyer le code',back:'Retour',close:'Fermer',busy:'Opération en cours…',sent:'Si la demande est admissible, un message vous sera envoyé. Consultez vos e-mails.',mfa:'Double authentification requise',setup:'Configurer TOTP',secret:'Dans une application d’authentification, ajouter un compte Z-Score Niger avec cette clé de configuration (basée sur le temps). Ne partagez pas cette clé.',cancel:'Annuler la configuration',logout:'Se déconnecter',logoutAll:'Déconnecter tous les appareils',logoutConfirm:'Confirmer la déconnexion de tous les appareils ?',ready:'Compte vérifié · MFA actif',orgs:'Mes organisations',services:'Services',refresh:'Actualiser',next:'Page suivante',first:'Première page',empty:'Aucun élément dans cette page.',name:'Nom de l’organisation',profile:'Votre nom affiché',serviceName:'Nom du service',createOrg:'Créer une organisation',createService:'Créer un service',quota:'Quota de créations',orgLimit:'Organisations créées',svcLimit:'Services créés',unverified:'Non vérifiée',verified:'Vérifiée',owner:'Propriétaire',admin:'Administrateur',member:'Membre',manager:'Responsable',contributor:'Contributeur',reader:'Lecteur',none:'Sans habilitation de service',personal:'Les calculs et sauvegardes restent individuels. Aucun transfert automatique.',changePassword:'Modifier le mot de passe',reauth:'Demander un code de sécurité',nonce:'Code de sécurité (si demandé)',changed:'Mot de passe modifié. Reconnectez-vous.',retry:'La requête précédente a un résultat incertain. Réessayez avec les mêmes valeurs avant d’en créer une autre.',generic:'Opération impossible. Vérifiez la connexion et vos droits, puis réessayez.',invalid:'Vérifiez les champs renseignés.',mfaError:'Code invalide ou authentification insuffisante.',rate:'Limite atteinte. Réessayez plus tard.',remote:'Session locale fermée. Déconnexion distante non confirmée.',conflict:'Conflit ou requête obsolète. Actualisez avant de poursuivre.',platform:'Administration des quotas',accounts:'Comptes',limitOrgs:'Quota organisations (vide = défaut)',limitServices:'Quota services (vide = défaut)',reason:'Motif de la modification',saveQuota:'Enregistrer la dérogation',quotaSaved:'Quota enregistré.',noTarget:'Sélectionner un compte',created:'Création confirmée.'},
en:{account:'Collaborative account',pilot:'Collaborative workspace',warning:'Collaborative features depend on your permissions. For demonstrations, use only fictional records. Your personal records remain on this device.',login:'Sign in',signup:'Create account',recover:'Forgot password',confirm:'Confirm email',email:'Email address',password:'Password',newPassword:'New password (minimum 8 characters)',code:'Email code (6 digits)',totp:'Code from your authenticator app',verify:'Verify',resend:'Resend code',back:'Back',close:'Close',busy:'Working…',sent:'If the request is eligible, an email will be sent. Check your inbox.',mfa:'Two-factor authentication required',setup:'Set up TOTP',secret:'Add a time-based Z-Score Niger account to an authenticator app using this setup key. Do not share the key.',cancel:'Cancel setup',logout:'Sign out',logoutAll:'Sign out all devices',logoutConfirm:'Sign out on all devices?',ready:'Verified account · MFA active',orgs:'My organizations',services:'Services',refresh:'Refresh',next:'Next page',first:'First page',empty:'No entries on this page.',name:'Organization name',profile:'Your display name',serviceName:'Service name',createOrg:'Create organization',createService:'Create service',quota:'Creation quota',orgLimit:'Organizations created',svcLimit:'Services created',unverified:'Unverified',verified:'Verified',owner:'Owner',admin:'Administrator',member:'Member',manager:'Manager',contributor:'Contributor',reader:'Reader',none:'No service authorization',personal:'Calculations and backups remain personal. No automatic transfer.',changePassword:'Change password',reauth:'Request security code',nonce:'Security code (if requested)',changed:'Password changed. Sign in again.',retry:'The previous request has an uncertain outcome. Retry with the same values before starting another.',generic:'Operation unavailable. Check your connection and permissions, then retry.',invalid:'Check the fields.',mfaError:'Invalid code or insufficient authentication.',rate:'Limit reached. Try again later.',remote:'Local session closed. Remote sign-out is unconfirmed.',conflict:'Conflict or outdated request. Refresh before proceeding.',platform:'Quota administration',accounts:'Accounts',limitOrgs:'Organization quota (blank = default)',limitServices:'Service quota (blank = default)',reason:'Reason for change',saveQuota:'Save override',quotaSaved:'Quota saved.',noTarget:'Select an account',created:'Creation confirmed.'},
ar:{account:'الحساب التعاوني',pilot:'مساحة العمل التعاونية',warning:'تعتمد وظائف التعاون على صلاحياتك. للعروض التوضيحية، استخدم سجلات وهمية فقط. تبقى سجلاتك الشخصية على هذا الجهاز.',login:'تسجيل الدخول',signup:'إنشاء حساب',recover:'نسيت كلمة المرور',confirm:'تأكيد البريد الإلكتروني',email:'البريد الإلكتروني',password:'كلمة المرور',newPassword:'كلمة مرور جديدة (8 أحرف على الأقل)',code:'رمز البريد الإلكتروني (6 أرقام)',totp:'رمز تطبيق المصادقة',verify:'تحقق',resend:'إعادة إرسال الرمز',back:'رجوع',close:'إغلاق',busy:'جارٍ التنفيذ…',sent:'إذا كان الطلب مؤهلًا فستتلقى رسالة بريد إلكتروني. تحقق من بريدك.',mfa:'المصادقة الثنائية مطلوبة',setup:'إعداد TOTP',secret:'أضف حساب Z-Score Niger إلى تطبيق المصادقة باستخدام مفتاح الإعداد الزمني هذا. لا تشارك المفتاح.',cancel:'إلغاء الإعداد',logout:'تسجيل الخروج',logoutAll:'تسجيل الخروج من كل الأجهزة',logoutConfirm:'هل تريد تسجيل الخروج من كل الأجهزة؟',ready:'حساب مؤكد · مصادقة ثنائية نشطة',orgs:'مؤسساتي',services:'الخدمات',refresh:'تحديث',next:'الصفحة التالية',first:'الصفحة الأولى',empty:'لا توجد عناصر في هذه الصفحة.',name:'اسم المؤسسة',profile:'اسمك المعروض',serviceName:'اسم الخدمة',createOrg:'إنشاء مؤسسة',createService:'إنشاء خدمة',quota:'حصة الإنشاء',orgLimit:'المؤسسات المنشأة',svcLimit:'الخدمات المنشأة',unverified:'غير موثقة',verified:'موثقة',owner:'المالك',admin:'المشرف',member:'عضو',manager:'المسؤول',contributor:'المساهم',reader:'القارئ',none:'لا صلاحية خدمة',personal:'تبقى الحسابات والنسخ الاحتياطية شخصية. لا نقل تلقائي.',changePassword:'تغيير كلمة المرور',reauth:'طلب رمز الأمان',nonce:'رمز الأمان (عند الطلب)',changed:'تم تغيير كلمة المرور. سجل الدخول مرة أخرى.',retry:'نتيجة الطلب السابق غير مؤكدة. أعد المحاولة بالقيم نفسها قبل بدء طلب آخر.',generic:'العملية غير متاحة. تحقق من الاتصال والصلاحيات ثم أعد المحاولة.',invalid:'تحقق من الحقول.',mfaError:'رمز غير صالح أو مصادقة غير كافية.',rate:'تم بلوغ الحد. حاول لاحقًا.',remote:'أغلقت الجلسة المحلية. لم يتأكد تسجيل الخروج البعيد.',conflict:'تعارض أو طلب قديم. حدّث قبل المتابعة.',platform:'إدارة الحصص',accounts:'الحسابات',limitOrgs:'حصة المؤسسات (فارغ = افتراضي)',limitServices:'حصة الخدمات (فارغ = افتراضي)',reason:'سبب التغيير',saveQuota:'حفظ التجاوز',quotaSaved:'تم حفظ الحصة.',noTarget:'اختر حسابًا',created:'تم تأكيد الإنشاء.'}
};
const extraLabels={"fr":{"loginTitle":"Bienvenue","loginIntro":"Connectez-vous à votre espace de travail.","signupTitle":"Créer votre compte","signupIntro":"Un compte gratuit pour collaborer avec votre équipe.","recoverTitle":"Mot de passe oublié ?","recoverIntro":"Saisissez votre adresse pour recevoir un code de réinitialisation.","verifyTitle":"Vérifiez votre adresse","verifyIntro":"Saisissez le code reçu par e-mail.","recoveryTitle":"Vérifiez votre identité","mfaTitle":"Sécurisez votre compte","mfaIntro":"Utilisez votre application d’authentification pour continuer.","passwordTitle":"Choisir un nouveau mot de passe","confirmPassword":"Confirmer le mot de passe","passwordRule":"8 caractères minimum","passwordMatch":"Les deux mots de passe correspondent","passwordMismatch":"Les mots de passe ne correspondent pas.","show":"Afficher","hide":"Masquer","emailHint":"nom@exemple.com","codeHint":"000000","autoBackupTitle":"Sauvegarde automatique de session","autoBackupHelp":"Choisissez un dossier local autorisé. Une archive chiffrée vérifiée est créée immédiatement, puis selon l’intervalle tant que cet espace reste ouvert, visible et connecté. Aucune suppression ni sauvegarde lorsque l’application est fermée. Gardez une copie indépendante.","autoBackupInterval":"Intervalle","autoBackupStart":"Choisir le dossier et démarrer","autoBackupStop":"Arrêter les sauvegardes","autoBackupNext":"Prochaine sauvegarde au plus tôt","autoBackupDone":"Archive automatique créée et relue","emailCodeHint":"Code à 6–10 chiffres","emailChangeTitle":"Modifier l’adresse e-mail","emailChangeIntro":"Vérifiez les deux boîtes de réception. Les données et droits du compte restent liés au même identifiant.","emailChangeCurrent":"Adresse actuelle","emailChangePending":"Nouvelle adresse en attente","emailChangeTwo":"Confirmez un code pour chaque adresse. Si un code a déjà été validé, choisissez l’autre adresse. Après confirmation complète, reconnectez-vous.","emailChangeOldCode":"Code ancienne adresse","emailChangeNewCode":"Code nouvelle adresse","newEmail":"Nouvelle adresse e-mail","emailChangeSent":"Demande en cours. Vérifiez les deux boîtes de réception.","emailChangePartial":"Code accepté. Le changement reste en attente de l’autre confirmation.","emailChangeDone":"Adresse modifiée. Reconnectez-vous avec la nouvelle adresse.","emailChangeRemote":"Adresse modifiée, révocation distante non confirmée. Reconnectez-vous et vérifiez vos sessions.","emailChangeUncertain":"État non confirmé. Reconnectez-vous et vérifiez l’adresse actuelle et la demande en attente.","emailCodeError":"Code incorrect ou expiré. Vérifiez le dernier courriel reçu ou demandez un nouveau code.","activityDetailTitle":"Détail filtré et tendances","activityDetailHelp":"Activité UTC : membre = auteur de l’événement, statut = état actuel de la contribution. Les choix de lot et de membre viennent des pages affichées. Aucun dossier patient n’est inclus.","activityAll":"Tous","target_lot":"Lot","target_member":"Auteur de l’événement","current_status":"Statut actuel","event_action":"Type d’événement","activityAllSubmissions":"Soumissions (toutes)","activityDaily":"Activité par jour","passwordHint":"Votre mot de passe","noAccount":"Pas encore de compte ?","hasAccount":"Déjà un compte ?","confirmLink":"J’ai déjà reçu un code","resendWait":"Renvoyer dans","sendCode":"Envoyer le code","backLogin":"Retour à la connexion","chooseFactor":"Méthode de vérification","forgot":"Mot de passe oublié ?","pilotShort":"Confidentialité et accès","brandSub":"Espace collaboratif"},"en":{"loginTitle":"Welcome back","loginIntro":"Sign in to your workspace.","signupTitle":"Create your account","signupIntro":"A free account to collaborate with your team.","recoverTitle":"Forgot password?","recoverIntro":"Enter your email to receive a reset code.","verifyTitle":"Verify your email","verifyIntro":"Enter the code sent to your email.","recoveryTitle":"Verify your identity","mfaTitle":"Secure your account","mfaIntro":"Use your authenticator app to continue.","passwordTitle":"Choose a new password","confirmPassword":"Confirm password","passwordRule":"At least 8 characters","passwordMatch":"Passwords match","passwordMismatch":"Passwords do not match.","show":"Show","hide":"Hide","emailHint":"name@example.com","codeHint":"000000","autoBackupTitle":"Session automatic backup","autoBackupHelp":"Choose an authorized local folder. A verified encrypted archive is created now, then at the selected interval while this workspace remains open, visible and online. No deletion or backup when the app is closed. Keep an independent copy.","autoBackupInterval":"Interval","autoBackupStart":"Choose folder and start","autoBackupStop":"Stop backups","autoBackupNext":"Next backup no earlier than","autoBackupDone":"Automatic archive written and verified","emailCodeHint":"6–10 digit code","emailChangeTitle":"Change email address","emailChangeIntro":"Check both inboxes. Account data and permissions remain linked to the same account ID.","emailChangeCurrent":"Current email","emailChangePending":"Pending new email","emailChangeTwo":"Confirm one code for each address. If a code has already been confirmed, choose the other address. Sign in again after completion.","emailChangeOldCode":"Old email code","emailChangeNewCode":"New email code","newEmail":"New email address","emailChangeSent":"Request pending. Check both inboxes.","emailChangePartial":"Code accepted. The other confirmation is still required.","emailChangeDone":"Email changed. Sign in with your new address.","emailChangeRemote":"Email changed, remote sign-out not confirmed. Sign in again and check your sessions.","emailChangeUncertain":"State unconfirmed. Sign in again and check your current and pending email.","emailCodeError":"Incorrect or expired code. Check the latest email or request a new code.","activityDetailTitle":"Filtered detail and trends","activityDetailHelp":"UTC activity: member = event actor; status = current contribution status. Lot and member choices come from the displayed pages. No patient record is included.","activityAll":"All","target_lot":"Lot","target_member":"Event actor","current_status":"Current status","event_action":"Event type","activityAllSubmissions":"All submissions","activityDaily":"Daily activity","passwordHint":"Your password","noAccount":"New here?","hasAccount":"Already registered?","confirmLink":"I already have a code","resendWait":"Resend in","sendCode":"Send code","backLogin":"Back to sign in","chooseFactor":"Verification method","forgot":"Forgot password?","pilotShort":"Privacy and access","brandSub":"Collaborative workspace"},"ar":{"loginTitle":"مرحبًا بعودتك","loginIntro":"سجّل الدخول إلى مساحة عملك.","signupTitle":"إنشاء حسابك","signupIntro":"حساب مجاني للتعاون مع فريقك.","recoverTitle":"نسيت كلمة المرور؟","recoverIntro":"أدخل بريدك الإلكتروني لتلقي رمز إعادة التعيين.","verifyTitle":"تأكيد بريدك الإلكتروني","verifyIntro":"أدخل الرمز المرسل إلى بريدك الإلكتروني.","recoveryTitle":"تحقق من هويتك","mfaTitle":"أمّن حسابك","mfaIntro":"استخدم تطبيق المصادقة للمتابعة.","passwordTitle":"اختر كلمة مرور جديدة","confirmPassword":"تأكيد كلمة المرور","passwordRule":"8 أحرف على الأقل","passwordMatch":"كلمتا المرور متطابقتان","passwordMismatch":"كلمتا المرور غير متطابقتين.","show":"إظهار","hide":"إخفاء","emailHint":"name@example.com","codeHint":"000000","autoBackupTitle":"نسخ احتياطي تلقائي أثناء الجلسة","autoBackupHelp":"اختر مجلدًا محليًا مصرحًا به. تُنشأ نسخة مشفرة ومتحقق منها فورًا ثم حسب الفاصل الزمني ما دام مكان العمل مفتوحًا ومرئيًا ومتصلًا. لا حذف ولا نسخ عند إغلاق التطبيق. احتفظ بنسخة مستقلة.","autoBackupInterval":"الفاصل الزمني","autoBackupStart":"اختيار المجلد والبدء","autoBackupStop":"إيقاف النسخ الاحتياطية","autoBackupNext":"موعد النسخ التالي على الأقل","autoBackupDone":"تم إنشاء النسخة التلقائية والتحقق منها","emailCodeHint":"رمز من 6 إلى 10 أرقام","emailChangeTitle":"تغيير عنوان البريد الإلكتروني","emailChangeIntro":"تحقق من صندوقي البريد. تظل البيانات والصلاحيات مرتبطة بمعرّف الحساب نفسه.","emailChangeCurrent":"العنوان الحالي","emailChangePending":"العنوان الجديد قيد الانتظار","emailChangeTwo":"أكد رمزًا لكل عنوان. إذا أكدت أحد الرمزين فاختر العنوان الآخر. سجّل الدخول مجددًا بعد اكتمال العملية.","emailChangeOldCode":"رمز العنوان القديم","emailChangeNewCode":"رمز العنوان الجديد","newEmail":"عنوان البريد الإلكتروني الجديد","emailChangeSent":"الطلب قيد الانتظار. تحقق من صندوقي البريد.","emailChangePartial":"تم قبول الرمز. لا يزال التأكيد الآخر مطلوبًا.","emailChangeDone":"تم تغيير البريد. سجّل الدخول بالعنوان الجديد.","emailChangeRemote":"تم تغيير البريد ولم يتم تأكيد إنهاء الجلسات البعيدة. سجّل الدخول وتحقق من جلساتك.","emailChangeUncertain":"الحالة غير مؤكدة. سجّل الدخول وتحقق من العنوان الحالي والطلب المعلّق.","emailCodeError":"الرمز غير صحيح أو منتهي الصلاحية. تحقق من أحدث رسالة أو اطلب رمزًا جديدًا.","activityDetailTitle":"التفاصيل المصفّاة والاتجاهات","activityDetailHelp":"النشاط بالتوقيت العالمي: العضو هو منفذ الحدث والحالة هي الحالة الحالية للمساهمة. خيارات الدفعة والعضو من الصفحات المعروضة. لا توجد سجلات مرضى.","activityAll":"الكل","target_lot":"الدفعة","target_member":"منفذ الحدث","current_status":"الحالة الحالية","event_action":"نوع الحدث","activityAllSubmissions":"كل عمليات الإرسال","activityDaily":"النشاط اليومي","passwordHint":"كلمة مرورك","noAccount":"ليس لديك حساب؟","hasAccount":"لديك حساب بالفعل؟","confirmLink":"لدي رمز بالفعل","resendWait":"إعادة الإرسال بعد","sendCode":"إرسال الرمز","backLogin":"العودة إلى تسجيل الدخول","chooseFactor":"طريقة التحقق","forgot":"نسيت كلمة المرور؟","pilotShort":"الخصوصية والصلاحيات","brandSub":"مساحة العمل التعاونية"}};
for(const lang of Object.keys(extraLabels))Object.assign(labels[lang],extraLabels[lang]);
for(const [lang,copy] of Object.entries({"fr":{"passwordWeak":"Mot de passe faible","passwordMedium":"Mot de passe moyen","passwordStrong":"Mot de passe fort"},"en":{"passwordWeak":"Weak password","passwordMedium":"Medium-strength password","passwordStrong":"Strong password"},"ar":{"passwordWeak":"كلمة مرور ضعيفة","passwordMedium":"كلمة مرور متوسطة القوة","passwordStrong":"كلمة مرور قوية"}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"nonce":"Code de sécurité reçu par e-mail","reauth":"Recevoir un code","passwordSecurityHelp":"Une vérification supplémentaire par e-mail peut être nécessaire pour modifier votre mot de passe.","passwordCodeNeeded":"Une vérification supplémentaire est nécessaire. Recevez un code par e-mail pour continuer.","passwordCodeInvalid":"Code de sécurité incorrect ou expiré. Vérifiez votre e-mail ou recevez un nouveau code.","passwordCodeSent":"Code de sécurité envoyé. Consultez votre boîte e-mail."},"en":{"nonce":"Security code received by email","reauth":"Receive a code","passwordSecurityHelp":"Additional email verification may be required to change your password.","passwordCodeNeeded":"Additional verification is required. Receive a code by email to continue.","passwordCodeInvalid":"Invalid or expired security code. Check your email or receive a new code.","passwordCodeSent":"Security code sent. Check your inbox."},"ar":{"nonce":"رمز الأمان المستلم عبر البريد الإلكتروني","reauth":"استلام رمز","passwordSecurityHelp":"قد يلزم تحقق إضافي عبر البريد الإلكتروني لتغيير كلمة المرور.","passwordCodeNeeded":"يلزم تحقق إضافي. استلم رمزًا عبر البريد الإلكتروني للمتابعة.","passwordCodeInvalid":"رمز الأمان غير صحيح أو منتهي الصلاحية. تحقق من بريدك أو استلم رمزًا جديدًا.","passwordCodeSent":"تم إرسال رمز الأمان. تحقق من صندوق بريدك."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"setup":"Configurer 2FA","totp":"Confirmer le code","mfaIntro":"La double authentification protège votre compte. Vous pouvez différer sa configuration si aucun facteur n’est activé. Les opérations collaboratives protégées nécessitent une vérification 2FA.","mfaEnrollHelp":"Scannez le QR code avec votre application d’authentification, ou saisissez la clé manuellement. Entrez le code à six chiffres. Ne partagez ni la clé ni le QR code.","skipMfa":"Pas maintenant","limitedTitle":"Votre compte","limitedHelp":"Votre adresse est vérifiée. Vous pouvez continuer vos calculs et sauvegardes personnels. Activez la double authentification pour accéder aux espaces collaboratifs protégés.","verifiedNoMfa":"Compte vérifié · 2FA non configurée","qrAlt":"QR code de configuration 2FA","manualKey":"Clé de configuration","cancel":"Annuler","accountSecurity":"Sécurité du compte"},"en":{"setup":"Set up 2FA","totp":"Confirm code","mfaIntro":"Two-factor authentication protects your account. You may defer setup if no factor is enrolled. Protected collaborative operations require 2FA verification.","mfaEnrollHelp":"Scan the QR code with your authenticator app or enter the key manually, then enter the six-digit code. Never share the key or QR code.","skipMfa":"Not now","limitedTitle":"Your account","limitedHelp":"Your email is verified. Personal calculations and backups remain available. Enable two-factor authentication to access protected collaborative workspaces.","verifiedNoMfa":"Verified account · 2FA not set up","qrAlt":"2FA setup QR code","manualKey":"Setup key","cancel":"Cancel","accountSecurity":"Account security"},"ar":{"setup":"إعداد المصادقة الثنائية","totp":"تأكيد الرمز","mfaIntro":"تحمي المصادقة الثنائية حسابك. يمكنك تأجيل إعدادها إذا لم يكن لديك عامل مصادقة مفعّل. تتطلب العمليات التعاونية المحمية التحقق الثنائي.","mfaEnrollHelp":"امسح رمز QR بتطبيق المصادقة أو أدخل المفتاح يدويًا، ثم أدخل الرمز المكون من ستة أرقام. لا تشارك المفتاح أو رمز QR.","skipMfa":"ليس الآن","limitedTitle":"حسابك","limitedHelp":"تم تأكيد بريدك. يمكنك متابعة الحسابات والنسخ الاحتياطية الشخصية. فعّل المصادقة الثنائية للوصول إلى مساحات العمل التعاونية المحمية.","verifiedNoMfa":"حساب مؤكد · المصادقة الثنائية غير مفعلة","qrAlt":"رمز QR لإعداد المصادقة الثنائية","manualKey":"مفتاح الإعداد","cancel":"إلغاء","accountSecurity":"أمان الحساب"}}))Object.assign(labels[lang],copy);
const membershipLabels={
 fr:{members:'Membres de l’organisation',editMember:'Modifier le membre',memberRole:'Rôle administratif',memberStatus:'Statut',active:'Actif',suspended:'Suspendu',revoked:'Révoqué',saveMember:'Enregistrer la modification',memberSaved:'Modification confirmée.',memberScope:'Ces rôles ne donnent pas automatiquement accès aux données cliniques.',memberRevoke:'Confirmer la révocation ? Les accès aux services seront également retirés.'},
 en:{members:'Organization members',editMember:'Edit member',memberRole:'Administrative role',memberStatus:'Status',active:'Active',suspended:'Suspended',revoked:'Revoked',saveMember:'Save change',memberSaved:'Change confirmed.',memberScope:'These roles do not automatically grant access to clinical data.',memberRevoke:'Confirm revocation? Service access will also be removed.'},
 ar:{members:'أعضاء المؤسسة',editMember:'تعديل العضو',memberRole:'الدور الإداري',memberStatus:'الحالة',active:'نشط',suspended:'معلّق',revoked:'ملغى',saveMember:'حفظ التعديل',memberSaved:'تم تأكيد التعديل.',memberScope:'لا تمنح هذه الأدوار تلقائيًا صلاحية الوصول إلى البيانات السريرية.',memberRevoke:'هل تؤكد الإلغاء؟ سيتم أيضًا إلغاء الوصول إلى الخدمات.'}
};
for(const lang of Object.keys(membershipLabels))Object.assign(labels[lang],membershipLabels[lang]);
const rosterLabels={
 fr:{serviceMembers:'Membres du service',orgMembership:'Organisation',serviceMembership:'Service',assignMember:'Affecter au service',serviceRole:'Rôle dans le service',serviceRevoke:'Confirmer la révocation de cet accès au service ?'},
 en:{serviceMembers:'Service members',orgMembership:'Organization',serviceMembership:'Service',assignMember:'Assign to service',serviceRole:'Service role',serviceRevoke:'Confirm revocation of this service access?'},
 ar:{serviceMembers:'أعضاء الخدمة',orgMembership:'المؤسسة',serviceMembership:'الخدمة',assignMember:'تعيين في الخدمة',serviceRole:'الدور في الخدمة',serviceRevoke:'هل تؤكد إلغاء الوصول إلى هذه الخدمة؟'}
};
for(const lang of Object.keys(rosterLabels))Object.assign(labels[lang],rosterLabels[lang]);
const invitationLabels={
 fr:{invitations:'Invitations métier',inviteCreate:'Créer une invitation',inviteAccept:'Accepter une invitation',inviteCode:'Code d’invitation confidentiel',inviteRecipient:'Adresse du destinataire',inviteScope:'Destination',orgOnly:'Organisation uniquement',invitePending:'En attente',accepted:'Acceptée',expired:'Expirée',pending:'En attente',expires:'Expire le',inviteRevoke:'Révoquer l’invitation',inviteRevokeConfirm:'Révoquer définitivement cette invitation ?',inviteSent:'Invitation créée.',inviteAccepted:'Invitation acceptée.',inviteRevoked:'Invitation révoquée.',inviteShare:'Transmettez ce code uniquement au destinataire prévu, par un canal privé. Il expire après 48 heures. Aucun e-mail automatique n’a été envoyé.',inviteCopy:'Copier le code',inviteCopied:'Code copié.',inviteDismiss:'Masquer définitivement le code',inviteRetry:'Réessayer la même invitation',inviteAbandon:'Abandonner la tentative',inviteAbandonConfirm:'Le résultat de la création peut être incertain. Vérifiez et révoquez l’invitation éventuelle dans l’historique avant d’en créer une autre.',inviteLost:'Un code perdu ne peut pas être relu. Révoquez l’invitation puis créez-en une nouvelle.',inviteOther:'Une tentative est en cours dans une autre organisation. Revenez à celle-ci ou abandonnez la tentative.',inviteUnknown:'Service',inviteJoinHelp:'Connectez-vous avec l’adresse vérifiée du destinataire et votre MFA. Ne saisissez aucune donnée patient.'},
 en:{invitations:'Workspace invitations',inviteCreate:'Create invitation',inviteAccept:'Accept an invitation',inviteCode:'Confidential invitation code',inviteRecipient:'Recipient email',inviteScope:'Destination',orgOnly:'Organization only',invitePending:'Pending',accepted:'Accepted',expired:'Expired',pending:'Pending',expires:'Expires on',inviteRevoke:'Revoke invitation',inviteRevokeConfirm:'Permanently revoke this invitation?',inviteSent:'Invitation created.',inviteAccepted:'Invitation accepted.',inviteRevoked:'Invitation revoked.',inviteShare:'Share this code only with the intended recipient through a private channel. It expires after 48 hours. No automatic email has been sent.',inviteCopy:'Copy code',inviteCopied:'Code copied.',inviteDismiss:'Permanently hide code',inviteRetry:'Retry the same invitation',inviteAbandon:'Abandon attempt',inviteAbandonConfirm:'The creation outcome may be uncertain. Check and revoke any existing invitation in the history before creating another.',inviteLost:'A lost code cannot be retrieved. Revoke the invitation and create a new one.',inviteOther:'An attempt is pending in another organization. Return to it or abandon the attempt.',inviteUnknown:'Service',inviteJoinHelp:'Sign in using the recipient’s verified email and MFA. Do not enter patient data.'},
 ar:{invitations:'دعوات مساحة العمل',inviteCreate:'إنشاء دعوة',inviteAccept:'قبول دعوة',inviteCode:'رمز الدعوة السري',inviteRecipient:'بريد المستلم',inviteScope:'الوجهة',orgOnly:'المؤسسة فقط',invitePending:'قيد الانتظار',accepted:'مقبولة',expired:'منتهية',pending:'قيد الانتظار',expires:'تنتهي في',inviteRevoke:'إلغاء الدعوة',inviteRevokeConfirm:'هل تريد إلغاء هذه الدعوة نهائيًا؟',inviteSent:'تم إنشاء الدعوة.',inviteAccepted:'تم قبول الدعوة.',inviteRevoked:'تم إلغاء الدعوة.',inviteShare:'أرسل هذا الرمز إلى المستلم المقصود فقط عبر قناة خاصة. تنتهي صلاحيته بعد 48 ساعة. لم يُرسل بريد إلكتروني تلقائي.',inviteCopy:'نسخ الرمز',inviteCopied:'تم نسخ الرمز.',inviteDismiss:'إخفاء الرمز نهائيًا',inviteRetry:'إعادة محاولة الدعوة نفسها',inviteAbandon:'التخلي عن المحاولة',inviteAbandonConfirm:'قد تكون نتيجة الإنشاء غير مؤكدة. تحقق من السجل وألغِ أي دعوة موجودة قبل إنشاء دعوة أخرى.',inviteLost:'لا يمكن استرجاع الرمز المفقود. ألغِ الدعوة وأنشئ دعوة جديدة.',inviteOther:'هناك محاولة معلقة في مؤسسة أخرى. عد إليها أو تخلَّ عن المحاولة.',inviteUnknown:'الخدمة',inviteJoinHelp:'سجّل الدخول بالبريد الإلكتروني المؤكد للمستلم والمصادقة الثنائية. لا تدخل بيانات المرضى.'}
};
for(const lang of Object.keys(invitationLabels))Object.assign(labels[lang],invitationLabels[lang]);
const ownershipLabels={
 fr:{ownership:'Transfert de propriété',offerOwner:'Proposer le transfert',ownerCandidate:'Administrateur destinataire',ownerOfferHelp:'Le transfert exige l’accord du destinataire dans les 48 heures. Le propriétaire actuel deviendra administrateur. Les quotas du créateur et les habilitations cliniques ne sont pas transférés automatiquement. Le destinataire doit ouvrir Paramètres & transfert dans l’application pour répondre à la proposition. Un e-mail informe chaque partie, sans remplacer le consentement dans l’application.',ownerOfferConfirm:'Proposer le transfert de propriété à ce compte ?',ownerAccept:'Accepter la propriété',ownerAcceptConfirm:'Accepter de devenir propriétaire de cette organisation ?',ownerCancel:'Annuler la proposition',ownerCancelConfirm:'Annuler cette proposition de transfert ?',ownerOffered:'Proposition créée.',ownerAccepted:'Vous êtes désormais propriétaire de cette organisation.',ownerCancelled:'Proposition annulée.',ownerFrom:'Propriétaire actuel',ownerTo:'Destinataire',ownerWait:'Proposition en attente de consentement.'},
 en:{ownership:'Ownership transfer',offerOwner:'Offer ownership',ownerCandidate:'Recipient administrator',ownerOfferHelp:'Transfer requires the recipient’s consent within 48 hours. The current owner becomes an administrator. Creator quotas and clinical permissions are not automatically transferred. The recipient must open Settings & transfer in the app to respond. Each party receives an email notification, which does not replace consent in the app.',ownerOfferConfirm:'Offer ownership to this account?',ownerAccept:'Accept ownership',ownerAcceptConfirm:'Accept becoming owner of this organization?',ownerCancel:'Cancel offer',ownerCancelConfirm:'Cancel this transfer offer?',ownerOffered:'Offer created.',ownerAccepted:'You are now the owner of this organization.',ownerCancelled:'Offer cancelled.',ownerFrom:'Current owner',ownerTo:'Recipient',ownerWait:'Awaiting consent.'},
 ar:{ownership:'نقل الملكية',offerOwner:'اقتراح نقل الملكية',ownerCandidate:'المشرف المستلم',ownerOfferHelp:'يتطلب النقل موافقة المستلم خلال 48 ساعة. يصبح المالك الحالي مشرفًا. لا تنتقل حصص المنشئ أو الصلاحيات السريرية تلقائيًا. يجب على المستلم فتح الإعدادات ونقل الملكية في التطبيق للرد على العرض. يُخطر كل طرف بالبريد الإلكتروني دون أن يحل ذلك محل الموافقة في التطبيق.',ownerOfferConfirm:'هل تريد اقتراح نقل الملكية إلى هذا الحساب؟',ownerAccept:'قبول الملكية',ownerAcceptConfirm:'هل تقبل أن تصبح مالك هذه المؤسسة؟',ownerCancel:'إلغاء العرض',ownerCancelConfirm:'هل تريد إلغاء عرض النقل؟',ownerOffered:'تم إنشاء العرض.',ownerAccepted:'أنت الآن مالك هذه المؤسسة.',ownerCancelled:'تم إلغاء العرض.',ownerFrom:'المالك الحالي',ownerTo:'المستلم',ownerWait:'بانتظار الموافقة.'}
};
for(const lang of Object.keys(ownershipLabels))Object.assign(labels[lang],ownershipLabels[lang]);
const clinicalLabels={
 fr:{clinical:'Habilitations cliniques',clinicalClosed:'Configuration uniquement : accès aux données cliniques fermé. Aucun patient réel ne doit être saisi.',clinicalStale:'Les anciennes habilitations sont invalidées par un changement de rôle. Une nouvelle décision explicite est nécessaire.',read_own:'Consulter ses propres contributions',read_all:'Consulter toutes les contributions du service',contribute:'Contribuer',review:'Valider ou refuser',export:'Exporter',restore:'Restaurer',clinicalSave:'Enregistrer les habilitations',clinicalConfirm:'Confirmer ces habilitations pour ce membre et ce service ?',clinicalSaved:'Configuration enregistrée. Le gate clinique reste fermé.'},
 en:{clinical:'Clinical permissions',clinicalClosed:'Configuration only: clinical data access is closed. Do not enter real patient data.',clinicalStale:'Previous permissions were invalidated by a role change. A new explicit decision is required.',read_own:'Read own contributions',read_all:'Read all service contributions',contribute:'Contribute',review:'Review or reject',export:'Export',restore:'Restore',clinicalSave:'Save permissions',clinicalConfirm:'Confirm these permissions for this member and service?',clinicalSaved:'Configuration saved. Clinical access remains closed.'},
 ar:{clinical:'الصلاحيات السريرية',clinicalClosed:'إعداد فقط: الوصول إلى البيانات السريرية مغلق. لا تدخل بيانات مرضى حقيقيين.',clinicalStale:'أُبطلت الصلاحيات السابقة بعد تغيير الدور. يلزم قرار صريح جديد.',read_own:'قراءة المساهمات الخاصة',read_all:'قراءة جميع مساهمات الخدمة',contribute:'المساهمة',review:'المراجعة أو الرفض',export:'التصدير',restore:'الاستعادة',clinicalSave:'حفظ الصلاحيات',clinicalConfirm:'هل تؤكد هذه الصلاحيات لهذا العضو وهذه الخدمة؟',clinicalSaved:'تم حفظ الإعداد. يبقى الوصول السريري مغلقًا.'}
};
for(const lang of Object.keys(clinicalLabels))Object.assign(labels[lang],clinicalLabels[lang]);
const workspaceLabels={
 fr:{workspaceOpen:'Ouvrir l’espace du service',workspace:'Espace professionnel connecté',workspacePersonal:'Les dossiers personnels restent séparés. Aucun transfert automatique, aucune copie locale professionnelle.',workspaceClosed:'Accès aux lots fermé par le serveur.',workspaceNoRights:'Aucune habilitation de consultation ou de contribution active.',workspaceSynthetic:'Accès selon vos habilitations. Pour les présentations, utilisez uniquement des dossiers fictifs.',sharedLots:'Lots partagés',lotName:'Nom du lot',createLot:'Créer un lot partagé',lotCreated:'Lot créé.',leaveWorkspace:'Fermer l’espace professionnel',workspaceConnected:'Connexion requise ; aucune copie hors ligne de cet espace.'},
 en:{workspaceOpen:'Open service workspace',workspace:'Connected professional workspace',workspacePersonal:'Personal records remain separate. No automatic transfer or local professional copy.',workspaceClosed:'Lot access is closed by the server.',workspaceNoRights:'No active read or contribution permission.',workspaceSynthetic:'Access depends on your permissions. For demonstrations, use only fictional records.',sharedLots:'Shared lots',lotName:'Lot name',createLot:'Create shared lot',lotCreated:'Lot created.',leaveWorkspace:'Close professional workspace',workspaceConnected:'Connection required; no offline copy of this workspace.'},
 ar:{workspaceOpen:'فتح مساحة الخدمة',workspace:'مساحة العمل المهنية المتصلة',workspacePersonal:'تبقى السجلات الشخصية منفصلة. لا نقل تلقائي ولا نسخة مهنية محلية.',workspaceClosed:'الوصول إلى الدفعات مغلق من الخادم.',workspaceNoRights:'لا توجد صلاحية قراءة أو مساهمة نشطة.',workspaceSynthetic:'يخضع الوصول لصلاحياتك. للعروض التوضيحية، استخدم سجلات وهمية فقط.',sharedLots:'الدفعات المشتركة',lotName:'اسم الدفعة',createLot:'إنشاء دفعة مشتركة',lotCreated:'تم إنشاء الدفعة.',leaveWorkspace:'إغلاق المساحة المهنية',workspaceConnected:'الاتصال مطلوب؛ لا توجد نسخة من المساحة دون اتصال.'}
};
for(const lang of Object.keys(workspaceLabels))Object.assign(labels[lang],workspaceLabels[lang]);
const contributionLabels={
fr:{openLot:'Ouvrir le lot',contributions:'Contributions',newContribution:'Nouvelle contribution',newSubject:'Nouveau sujet',subject:'Sujet (UUID)',visit:'Visite (UUID)',author:'Auteur',revision:'Révision',draft:'Brouillon',submitted:'Soumis',correction:'À corriger',validated:'Validé',refused:'Refusé',archived:'Archivé',edit:'Corriger la saisie',submit:'Soumettre',request_correction:'Demander une correction',validate:'Valider la contribution',refuse:'Refuser',archive:'Archiver',history:'Historique',create:'Création',previewCalculation:'Calculer / vérifier',saveContribution:'Enregistrer le brouillon',savedContribution:'Contribution enregistrée.',writeRefresh:'Écriture confirmée. La liste n’a pas pu être actualisée. Actualisez le lot avant toute nouvelle saisie.',writeAccessChanged:'Écriture confirmée. L’accès au lot doit être vérifié de nouveau. Ne ressaisissez pas cette contribution.',actionSaved:'Décision enregistrée.',newCalculation:'Calcul local avec les références actuellement chargées ; résultat non enregistré au serveur.',draftUnsaved:'Quitter et abandonner les modifications non enregistrées ?',noSubjectMatch:'Choisir le sujet parmi les contributions visibles de cette page ou créer un nouveau sujet.',checkContribution:'Confirmer cette action sur la révision affichée ?',contributionError:'Vérifier les mesures et le profil choisis.',showObservation:'Afficher les mesures et le calcul',backLots:'Retour aux lots',eventActor:'Intervenant',historyNotice:'Versions et décisions enregistrées ; seuls les changements de mesure contiennent une observation.'},
en:{openLot:'Open lot',contributions:'Contributions',newContribution:'New contribution',newSubject:'New subject',subject:'Subject (UUID)',visit:'Visit (UUID)',author:'Author',revision:'Revision',draft:'Draft',submitted:'Submitted',correction:'Needs correction',validated:'Validated',refused:'Refused',archived:'Archived',edit:'Edit observation',submit:'Submit',request_correction:'Request correction',validate:'Validate contribution',refuse:'Refuse',archive:'Archive',history:'History',create:'Created',previewCalculation:'Calculate / check',saveContribution:'Save draft',savedContribution:'Contribution saved.',writeRefresh:'Write confirmed. The list could not be refreshed. Refresh the lot before entering another contribution.',writeAccessChanged:'Write confirmed. Lot access must be checked again. Do not re-enter this contribution.',actionSaved:'Decision saved.',newCalculation:'Local calculation using currently loaded references; result not stored on the server.',draftUnsaved:'Leave and discard unsaved changes?',noSubjectMatch:'Choose a subject from visible contributions on this page or create a new subject.',checkContribution:'Confirm this action on the displayed revision?',contributionError:'Check the measurements and selected profile.',showObservation:'Show observation and calculation',backLots:'Back to lots',eventActor:'Actor',historyNotice:'Recorded versions and decisions; only measurement changes carry an observation.'},
ar:{openLot:'فتح الدفعة',contributions:'المساهمات',newContribution:'مساهمة جديدة',newSubject:'موضوع جديد',subject:'معرّف الموضوع',visit:'معرّف الزيارة',author:'المؤلف',revision:'المراجعة',draft:'مسودة',submitted:'مرسلة',correction:'تحتاج إلى تصحيح',validated:'معتمدة',refused:'مرفوضة',archived:'مؤرشفة',edit:'تصحيح القياسات',submit:'إرسال',request_correction:'طلب تصحيح',validate:'اعتماد المساهمة',refuse:'رفض',archive:'أرشفة',history:'السجل',create:'إنشاء',previewCalculation:'حساب / تحقق',saveContribution:'حفظ المسودة',savedContribution:'تم حفظ المساهمة.',writeRefresh:'تم تأكيد الحفظ. تعذر تحديث القائمة. حدّث الدفعة قبل إدخال مساهمة أخرى.',writeAccessChanged:'تم تأكيد الحفظ. يجب التحقق من الوصول إلى الدفعة مجدداً. لا تعد إدخال هذه المساهمة.',actionSaved:'تم حفظ القرار.',newCalculation:'حساب محلي بالمراجع المحملة حالياً؛ النتيجة غير محفوظة على الخادم.',draftUnsaved:'هل تريد المغادرة وتجاهل التعديلات غير المحفوظة؟',noSubjectMatch:'اختر موضوعاً من المساهمات الظاهرة أو أنشئ موضوعاً جديداً.',checkContribution:'تأكيد الإجراء على المراجعة المعروضة؟',contributionError:'تحقق من القياسات والمرجع المختار.',showObservation:'عرض القياسات والحساب',backLots:'العودة إلى الدفعات',eventActor:'الفاعل',historyNotice:'المراجعات والقرارات المسجلة؛ القياسات محفوظة فقط عند تغييرها.'}
};
for(const lang of Object.keys(contributionLabels))Object.assign(labels[lang],contributionLabels[lang]);
const pendingWriteLabels={
fr:{writeUnknown:'Réponse d’enregistrement non confirmée. La donnée peut déjà être enregistrée. Ne créez pas une nouvelle contribution.',writeRetry:'Réessayer la même opération',writeExit:'Abandonner la reprise de cette opération ? Elle peut déjà avoir été enregistrée. Vérifiez le lot avant toute nouvelle saisie. La reprise en mémoire sera perdue.',writeMemory:'Reprise disponible uniquement dans cette session ouverte ; aucune donnée clinique n’est copiée dans le stockage personnel.'},
en:{writeUnknown:'The write response is unconfirmed. The record may already be saved. Do not create another contribution.',writeRetry:'Retry the same operation',writeExit:'Discard recovery of this operation? It may already have been saved. Check the lot before entering it again. The in-memory recovery will be lost.',writeMemory:'Recovery is available only in this open session; no clinical data is copied into personal storage.'},
ar:{writeUnknown:'لم يتم تأكيد استجابة الحفظ. قد يكون السجل محفوظاً بالفعل. لا تنشئ مساهمة أخرى.',writeRetry:'إعادة محاولة العملية نفسها',writeExit:'هل تريد إلغاء استعادة هذه العملية؟ ربما تم حفظها بالفعل. تحقق من الدفعة قبل إعادة الإدخال. ستفقد الاستعادة في الذاكرة.',writeMemory:'الاستعادة متاحة في هذه الجلسة المفتوحة فقط؛ لا تُنسخ البيانات السريرية إلى التخزين الشخصي.'}
};for(const lang of Object.keys(pendingWriteLabels))Object.assign(labels[lang],pendingWriteLabels[lang]);
const evidenceLabels={
fr:{storedObservation:'Mesures enregistrées dans cette révision',noHistoricalResult:'Aucun résultat scientifique historique figé n’est encore enregistré. Les mesures ci-dessous sont les valeurs conservées, pas un nouveau calcul.',currentEvidence:'Empreinte SHA-256 du calcul local actuel (non enregistrée au serveur)',evidenceUnavailable:'Empreinte locale indisponible ; ne pas considérer ce calcul comme une preuve reproductible.'},
en:{storedObservation:'Observations stored in this revision',noHistoricalResult:'No frozen historical scientific result is stored yet. The values below are the recorded inputs, not a new calculation.',currentEvidence:'SHA-256 fingerprint of the current local calculation (not stored on server)',evidenceUnavailable:'Local fingerprint unavailable; do not treat this calculation as reproducibility evidence.'},
ar:{storedObservation:'القياسات المحفوظة في هذه المراجعة',noHistoricalResult:'لا توجد نتيجة علمية تاريخية ثابتة محفوظة بعد. القيم أدناه هي المدخلات المسجلة وليست حساباً جديداً.',currentEvidence:'بصمة SHA-256 للحساب المحلي الحالي (غير محفوظة على الخادم)',evidenceUnavailable:'البصمة المحلية غير متاحة؛ لا تعتبر هذا الحساب دليلاً على إمكانية إعادة الإنتاج.'}
};for(const lang of Object.keys(evidenceLabels))Object.assign(labels[lang],evidenceLabels[lang]);
const storedEvidenceLabels={
fr:{noHistoricalResult:'Mesures enregistrées ; aucun recalcul historique automatique.',loadStoredEvidence:'Consulter la preuve scientifique enregistrée',storedEvidenceMissing:'Aucune preuve scientifique figée pour cette révision.',storedEvidenceUnverified:'Instantané conservé ; intégrité et mesures vérifiées, exactitude scientifique non certifiée.',storedEvidenceRaw:'Instantané scientifique exact (JSON)'},
en:{noHistoricalResult:'Stored measurements; no automatic historical recalculation.',loadStoredEvidence:'Read stored scientific evidence',storedEvidenceMissing:'No frozen scientific evidence for this revision.',storedEvidenceUnverified:'Stored snapshot; integrity and input match checked, scientific accuracy not certified.',storedEvidenceRaw:'Exact scientific snapshot (JSON)'},
ar:{noHistoricalResult:'قياسات محفوظة دون إعادة حساب تاريخية تلقائية.',loadStoredEvidence:'عرض الدليل العلمي المحفوظ',storedEvidenceMissing:'لا يوجد دليل علمي ثابت لهذه المراجعة.',storedEvidenceUnverified:'لقطة محفوظة؛ تم فحص السلامة وتطابق المدخلات، دون اعتماد الدقة العلمية.',storedEvidenceRaw:'اللقطة العلمية الدقيقة (JSON)'}
};for(const lang of Object.keys(storedEvidenceLabels))Object.assign(labels[lang],storedEvidenceLabels[lang]);
const transferPreviewLabels={
fr:{transferPrepare:'Préparer un transfert personnel',transferChoose:'Choisir les visites personnelles',transferSource:'Source : travail personnel actuellement ouvert (uniquement les résultats calculés).',transferLocal:'Aperçu local uniquement. Pour une présentation, utilisez des dossiers fictifs. Rien ne sera envoyé ni enregistré dans ce service.',transferSelected:'Visites sélectionnées',transferPreview:'Vérifier la sélection',transferPlan:'Aperçu du transfert préparé',transferMinimized:'Les noms, références de dossier et résultats calculés locaux sont exclus du contenu préparé. L’auteur d’origine n’est pas vérifié. Les originaux restent intacts.',transferNoSend:'La soumission et la revue serveur ne sont pas encore disponibles.',transferPage:'Page de la sélection personnelle',transferPageHelp:'Changer de page efface la sélection. Jusqu’à 25 visites par préparation.',transferFingerprint:'Empreinte du contenu et de la destination',transferReturn:'Retour au lot',transferEmpty:'Aucun résultat personnel disponible dans le travail ouvert.',transferFromSingle:'Calcul individuel',transferFromBatch:'Traitement par lots',transferPrevious:'Page précédente',transferNext:'Page suivante'},
en:{transferPrepare:'Prepare a personal transfer',transferChoose:'Choose personal visits',transferSource:'Source: currently open personal work (calculated results only).',transferLocal:'Local preview only. For demonstrations, use fictional records. Nothing will be sent or saved in this service.',transferSelected:'Selected visits',transferPreview:'Review selection',transferPlan:'Prepared transfer preview',transferMinimized:'Local names, case identifiers and calculated results are excluded from the prepared content. The original author is unverified. Originals remain intact.',transferNoSend:'Server submission and review are not available yet.',transferPage:'Personal selection page',transferPageHelp:'Changing page clears selection. Up to 25 visits per preparation.',transferFingerprint:'Payload and destination fingerprint',transferReturn:'Return to lot',transferEmpty:'No personal result in the open work.',transferFromSingle:'Individual calculation',transferFromBatch:'Batch processing',transferPrevious:'Previous page',transferNext:'Next page'},
ar:{transferPrepare:'تحضير نقل شخصي',transferChoose:'اختيار الزيارات الشخصية',transferSource:'المصدر: العمل الشخصي المفتوح حالياً (النتائج المحسوبة فقط).',transferLocal:'معاينة محلية فقط. للعروض التوضيحية، استخدم سجلات وهمية. لن يتم إرسال أو حفظ أي شيء في هذه الخدمة.',transferSelected:'الزيارات المحددة',transferPreview:'مراجعة الاختيار',transferPlan:'معاينة النقل المحضر',transferMinimized:'تُستبعد الأسماء ومعرفات الملفات والنتائج المحسوبة المحلية. المؤلف الأصلي غير متحقق منه. تبقى البيانات الأصلية كما هي.',transferNoSend:'الإرسال والمراجعة على الخادم غير متاحين بعد.',transferPage:'صفحة الاختيار الشخصي',transferPageHelp:'تغيير الصفحة يمسح الاختيار. حتى 25 زيارة لكل تحضير.',transferFingerprint:'بصمة المحتوى والوجهة',transferReturn:'العودة إلى الدفعة',transferEmpty:'لا توجد نتائج شخصية في العمل المفتوح.',transferFromSingle:'حساب فردي',transferFromBatch:'معالجة دفعات',transferPrevious:'الصفحة السابقة',transferNext:'الصفحة التالية'}
};for(const lang of Object.keys(transferPreviewLabels))Object.assign(labels[lang],transferPreviewLabels[lang]);
const recoveryLabels={
fr:{recoverySeal:'Préparer un fichier de reprise chiffré',recoveryOpen:'Reprendre une opération depuis un fichier',recoveryPassword:'Mot de passe du fichier (12 caractères minimum)',recoveryConfirm:'Confirmer le mot de passe du fichier',recoveryFile:'Fichier .zscore-recovery.enc',recoveryInspect:'Déchiffrer et vérifier le périmètre',recoveryInvalid:'Fichier ou mot de passe invalide. Vérifiez le format et le périmètre.',recoveryNote:'Fichier sensible, distinct des sauvegardes personnelles. Conservez-le en lieu sûr. Création, correction avec preuve ou transfert non confirmé ; aucun envoi automatique.',recoveryPrepared:'Fichier chiffré préparé. Vérifiez son enregistrement par le navigateur.',recoveryLoaded:'Opération récupérée. Vérifiez les valeurs et relancez explicitement la même opération.',recoveryScope:'Le fichier est lié au compte, à l’organisation, au service et au lot d’origine. Une autorisation valide est nécessaire pour reprendre.'},
en:{recoverySeal:'Prepare encrypted recovery file',recoveryOpen:'Recover an operation from a file',recoveryPassword:'File password (at least 12 characters)',recoveryConfirm:'Confirm file password',recoveryFile:'.zscore-recovery.enc file',recoveryInspect:'Decrypt and check destination',recoveryInvalid:'Invalid file or password. Check format and destination.',recoveryNote:'Sensitive file, separate from personal backups. Keep it secure. Unconfirmed creation, evidenced correction or transfer; no automatic submission.',recoveryPrepared:'Encrypted file prepared. Verify that your browser saved it.',recoveryLoaded:'Operation recovered. Check the values and explicitly retry the same operation.',recoveryScope:'The file is bound to its original account, organization, service and lot. Valid authorization is required to resume.'},
ar:{recoverySeal:'تحضير ملف استعادة مشفر',recoveryOpen:'استعادة عملية من ملف',recoveryPassword:'كلمة مرور الملف (12 حرفاً على الأقل)',recoveryConfirm:'تأكيد كلمة مرور الملف',recoveryFile:'ملف .zscore-recovery.enc',recoveryInspect:'فك التشفير والتحقق من الوجهة',recoveryInvalid:'ملف أو كلمة مرور غير صالحة. تحقق من الصيغة والوجهة.',recoveryNote:'ملف حساس منفصل عن النسخ الشخصية. احفظه بأمان. للإنشاء أو التصحيح الموثق أو النقل غير المؤكد؛ لا إرسال تلقائي.',recoveryPrepared:'تم تحضير الملف المشفر. تحقق من حفظه في المتصفح.',recoveryLoaded:'تم استعادة العملية. تحقق من القيم وأعد محاولة العملية نفسها صراحةً.',recoveryScope:'الملف مرتبط بالحساب والمؤسسة والخدمة والدفعة الأصلية. يلزم تصريح صالح للاستعادة.'}
};for(const lang of Object.keys(recoveryLabels))Object.assign(labels[lang],recoveryLabels[lang]);
const transferInboxLabels={
fr:{transferInbox:'Transferts reçus et envoyés',transferPending:'En attente',transferAccepted:'Accepté intégralement',transferPartial:'Accepté partiellement',transferRefused:'Refusé',transferSubmitter:'Déposant',transferReviewer:'Réviseur du transfert',transferCount:'Nombre de visites',transferRead:'Consulter la demande',transferReviewReason:'Motif de la décision',transferImportedDraft:'Visite acceptée : brouillon importé',transferRejectedVisit:'Visite refusée',transferOriginalUnknown:'Auteur d’origine non vérifié',transferReceipt:'Décision de réception (pas une validation clinique)',transferInboxReadOnly:'Consultation uniquement ; la soumission et les décisions dépendent de vos habilitations.',transferCustodian:'Déposant / responsable de la contribution'},
en:{transferInbox:'Received and sent transfers',transferPending:'Pending',transferAccepted:'Accepted in full',transferPartial:'Partially accepted',transferRefused:'Refused',transferSubmitter:'Submitter',transferReviewer:'Transfer reviewer',transferCount:'Visit count',transferRead:'View request',transferReviewReason:'Decision reason',transferImportedDraft:'Accepted visit: imported draft',transferRejectedVisit:'Refused visit',transferOriginalUnknown:'Original author unverified',transferReceipt:'Intake decision (not clinical validation)',transferInboxReadOnly:'Read only; submission and decisions depend on your permissions.',transferCustodian:'Submitter / contribution custodian'},
ar:{transferInbox:'عمليات النقل الواردة والصادرة',transferPending:'قيد الانتظار',transferAccepted:'مقبول بالكامل',transferPartial:'مقبول جزئياً',transferRefused:'مرفوض',transferSubmitter:'مقدم الطلب',transferReviewer:'مراجع النقل',transferCount:'عدد الزيارات',transferRead:'عرض الطلب',transferReviewReason:'سبب القرار',transferImportedDraft:'زيارة مقبولة: مسودة مستوردة',transferRejectedVisit:'زيارة مرفوضة',transferOriginalUnknown:'المؤلف الأصلي غير متحقق منه',transferReceipt:'قرار الاستلام (ليس اعتماداً سريرياً)',transferInboxReadOnly:'للقراءة فقط؛ يعتمد الإرسال واتخاذ القرارات على صلاحياتك.',transferCustodian:'مقدم الطلب / مسؤول المساهمة'}
};for(const lang of Object.keys(transferInboxLabels))Object.assign(labels[lang],transferInboxLabels[lang]);
const transferActionLabels={
fr:{transferLocal:'Aperçu local. Pour une présentation, utilisez des dossiers fictifs. Aucun envoi sans confirmation.',transferInboxReadOnly:'Réception et décisions selon vos habilitations.',transferSend:'Envoyer au service',transferSendConfirm:'Envoyer uniquement les visites sélectionnées au service et au lot affichés ?',transferReview:'Enregistrer la décision de réception',transferPick:'Cocher les visites à accepter. Aucune case cochée = refus total.',transferReviewConfirm:'Confirmer cette décision définitive de réception ? Les visites acceptées deviennent des brouillons, pas des résultats validés.',transferSent:'Demande de transfert enregistrée.',transferDecided:'Décision de réception enregistrée.',transferUnknown:'Réponse du transfert non confirmée. Relancez exactement la même opération, sans créer une nouvelle demande.',transferExit:'Abandonner la reprise en mémoire ? Le serveur peut déjà avoir enregistré l’opération. Consultez les transferts après reconnexion.',transferRefresh:'Écriture confirmée. Actualisez le lot pour consulter les transferts.'},
en:{transferLocal:'Local preview. For demonstrations, use fictional records. Nothing is sent without confirmation.',transferInboxReadOnly:'Intake and decisions depend on your permissions.',transferSend:'Send to service',transferSendConfirm:'Send only the selected visits to the displayed service and lot?',transferReview:'Save intake decision',transferPick:'Check visits to accept. No checked visits means full refusal.',transferReviewConfirm:'Confirm this final intake decision? Accepted visits become drafts, not validated results.',transferSent:'Transfer request saved.',transferDecided:'Intake decision saved.',transferUnknown:'Transfer response unconfirmed. Retry exactly the same operation instead of creating a new request.',transferExit:'Discard in-memory recovery? The server may already have saved the operation. Check transfers after signing in again.',transferRefresh:'Write confirmed. Refresh the lot to view transfers.'},
ar:{transferLocal:'معاينة محلية. للعروض التوضيحية، استخدم سجلات وهمية. لا إرسال دون تأكيد.',transferInboxReadOnly:'يعتمد الاستلام واتخاذ القرارات على صلاحياتك.',transferSend:'إرسال إلى الخدمة',transferSendConfirm:'إرسال الزيارات المحددة فقط إلى الخدمة والدفعة المعروضتين؟',transferReview:'حفظ قرار الاستلام',transferPick:'حدد الزيارات المقبولة. عدم التحديد يعني الرفض الكلي.',transferReviewConfirm:'تأكيد قرار الاستلام النهائي؟ تصبح الزيارات المقبولة مسودات وليست نتائج معتمدة.',transferSent:'تم حفظ طلب النقل.',transferDecided:'تم حفظ قرار الاستلام.',transferUnknown:'لم يتم تأكيد الاستجابة. أعد العملية نفسها دون إنشاء طلب جديد.',transferExit:'إلغاء الاستعادة في الذاكرة؟ ربما حفظ الخادم العملية. تحقق من عمليات النقل بعد تسجيل الدخول.',transferRefresh:'تم تأكيد الحفظ. حدّث الدفعة لعرض عمليات النقل.'}
};for(const lang of Object.keys(transferActionLabels))Object.assign(labels[lang],transferActionLabels[lang]);
const sessionRecoveryLabels={
fr:{sessionRecover:'Reprendre la création interrompue',sessionRecoveryNotice:'Une création non confirmée est disponible dans cet onglet. Reprenez-la avant toute nouvelle saisie.',sessionRecoveryDiscard:'Abandonner la reprise',sessionRecoveryConfirm:'Abandonner la reprise ? Vérifiez d’abord les contributions du lot : l’écriture peut déjà avoir réussi.',sessionRecoveryScope:'Une création interrompue est en attente dans un autre lot de ce compte. Revenez au lot d’origine pour la reprendre.',sessionRecoveryLoaded:'Création récupérée. Vérifiez les valeurs puis relancez la même opération.'},
en:{sessionRecover:'Recover interrupted creation',sessionRecoveryNotice:'An unconfirmed creation is available in this tab. Recover it before entering another record.',sessionRecoveryDiscard:'Discard recovery',sessionRecoveryConfirm:'Discard recovery? Check lot contributions first: the write may already have succeeded.',sessionRecoveryScope:'An interrupted creation is pending in another lot of this account. Return to the original lot to recover it.',sessionRecoveryLoaded:'Creation recovered. Check the values and retry the same operation.'},
ar:{sessionRecover:'استعادة الإنشاء المتوقف',sessionRecoveryNotice:'إنشاء غير مؤكد متاح في علامة التبويب هذه. استعده قبل إدخال سجل آخر.',sessionRecoveryDiscard:'إلغاء الاستعادة',sessionRecoveryConfirm:'إلغاء الاستعادة؟ تحقق أولاً من مساهمات الدفعة فقد يكون الحفظ قد نجح.',sessionRecoveryScope:'هناك إنشاء متوقف في دفعة أخرى لهذا الحساب. عد إلى الدفعة الأصلية لاستعادته.',sessionRecoveryLoaded:'تم استعادة الإنشاء. تحقق من القيم ثم أعد العملية نفسها.'}
};for(const lang of Object.keys(sessionRecoveryLabels))Object.assign(labels[lang],sessionRecoveryLabels[lang]);
const sessionOperationLabels={
fr:{sessionRecover:'Reprendre l’opération interrompue',sessionRecoveryNotice:'Une opération non confirmée est disponible dans cet onglet. Reprenez-la avant une nouvelle saisie.',sessionRecoveryScope:'Une opération est en attente dans un autre lot de ce compte. Revenez au lot d’origine.',sessionRecoveryLoaded:'Opération récupérée. Vérifiez les données puis relancez explicitement la même requête.',sessionTransferReview:'Visites sélectionnées pour acceptation (aucune = refus total)'},
en:{sessionRecover:'Recover interrupted operation',sessionRecoveryNotice:'An unconfirmed operation is available in this tab. Recover it before starting another write.',sessionRecoveryScope:'An operation is pending in another lot of this account. Return to the original lot.',sessionRecoveryLoaded:'Operation recovered. Check the data and explicitly retry the same request.',sessionTransferReview:'Visits selected for acceptance (none = full refusal)'},
ar:{sessionRecover:'استعادة العملية المتوقفة',sessionRecoveryNotice:'عملية غير مؤكدة متاحة في علامة التبويب هذه. استعدها قبل عملية جديدة.',sessionRecoveryScope:'هناك عملية معلقة في دفعة أخرى لهذا الحساب. عد إلى الدفعة الأصلية.',sessionRecoveryLoaded:'تم استعادة العملية. تحقق من البيانات ثم أعد الطلب نفسه صراحةً.',sessionTransferReview:'الزيارات المختارة للقبول (لا شيء = رفض كامل)'}
};for(const lang of Object.keys(sessionOperationLabels))Object.assign(labels[lang],sessionOperationLabels[lang]);
const segmentedExportLabels={"fr":{"backupV2":"Sauvegarde segmentée vers un fichier","backupV2Help":"Écrit directement sur disque par segments. Une interruption peut nécessiter un nouvel export. La vérification et la restauration du fichier sont distinctes.","backupV2Unsupported":"Enregistrement direct indisponible dans ce navigateur. Utilisez un navigateur compatible ; la sauvegarde au format standard reste disponible.","backupV2Done":"Fichier segmenté enregistré — manifeste final reçu et écriture fermée.","backupV2Cancelled":"Enregistrement annulé ou interrompu ; aucune réussite confirmée.","backupV2Failed":"Enregistrement non confirmé. Vérifiez le fichier et les droits avant de réessayer."},"en":{"backupV2":"Save segmented backup to a file","backupV2Help":"Writes directly to disk in segments. An interruption may require a new export. File verification and restoration are separate.","backupV2Unsupported":"Direct file saving is unavailable in this browser. Use a compatible browser; the standard backup format remains available.","backupV2Done":"Segmented file saved — final manifest received and writer closed.","backupV2Cancelled":"Saving cancelled or interrupted; success not confirmed.","backupV2Failed":"Saving not confirmed. Check the file and permissions before retrying."},"ar":{"backupV2":"حفظ نسخة احتياطية مجزأة في ملف","backupV2Help":"تُكتب الأجزاء مباشرة إلى القرص. قد يتطلب الانقطاع تصديراً جديداً. التحقق من الملف والاستعادة عمليتان منفصلتان.","backupV2Unsupported":"الحفظ المباشر غير متاح في هذا المتصفح. استخدم متصفحاً متوافقاً؛ لا يزال تنسيق النسخ الاحتياطي القياسي متاحًا.","backupV2Done":"تم حفظ الملف المجزأ واستلام البيان النهائي وإغلاق الكتابة.","backupV2Cancelled":"أُلغي الحفظ أو انقطع؛ لم يتأكد النجاح.","backupV2Failed":"لم يتأكد الحفظ. تحقق من الملف والصلاحيات قبل إعادة المحاولة."}};
for(const lang of Object.keys(segmentedExportLabels))Object.assign(labels[lang],segmentedExportLabels[lang]);
const groupedWorkflowLabels={"fr":{"v2Review":"Préparer une restauration segmentée","v2ReviewHelp":"Relit le fichier et prépare une comparaison isolée sur le serveur. Aucune donnée active n'est modifiée. L'application finale n'est pas encore disponible.","v2Resume":"Reprendre avec le même fichier","v2Cancel":"Annuler et nettoyer la préparation","v2More":"Nettoyage partiel : poursuivez jusqu'à confirmation.","v2Clean":"Préparation provisoire nettoyée.","v2Match":"Identiques","v2Additional":"Éléments existants à conserver","v2Dependencies":"Dépendances manquantes","v2Ready":"Comparaison terminée, sans restauration.","queueTitle":"File de reprise chiffrée","queueHelp":"Ajoutez des fichiers de reprise existants, un par un, avec la même phrase secrète. Les opérations restent locales et ne sont jamais envoyées automatiquement. Terminez d'abord toute reprise ancienne.","queueAdd":"Ajouter un fichier à la file","queueUnlock":"Examiner la prochaine opération","queueSend":"Rejouer cette opération","queueQueued":"Opération conservée dans la file locale.","queuePending":"Des opérations chiffrées attendent une confirmation.","queueEmpty":"Aucune opération dans cette file.","queueChanged":"La file a changé dans un autre onglet. Réexaminez la prochaine opération.","queueDone":"Réponse validée ; prochaine opération disponible si présente.","queueUnavailable":"File multiple indisponible dans ce navigateur.","queueConfirm":"Rejouer exactement cette requête d'origine ?","orgActivity":"Activité des services autorisés","orgActivityHelp":"Synthèse limitée à la page de services affichée et aux droits cliniques explicites. Lectures successives, pas un instantané global. Les personnes ne sont pas additionnées entre services.","orgActivityDenied":"Non accessible avec les droits actuels","orgActivityTotal":"Total des actions des services consultés","orgActivityRead":"Services consultés","orgActivityPage":"Services sur cette page"},"en":{"v2Review":"Prepare segmented restoration","v2ReviewHelp":"Reads the file and prepares an isolated comparison on the server. No live records are modified. Final publication is not yet available.","v2Resume":"Resume with the same file","v2Cancel":"Cancel and clean staging","v2More":"Partial cleanup: continue until confirmed.","v2Clean":"Temporary staging cleaned.","v2Match":"Matching","v2Additional":"Existing items to preserve","v2Dependencies":"Missing dependencies","v2Ready":"Comparison complete, no restoration.","queueTitle":"Encrypted recovery queue","queueHelp":"Add existing recovery files, one at a time, with the same passphrase. Operations stay local and are never sent automatically. Complete any legacy recovery first.","queueAdd":"Add a file to the queue","queueUnlock":"Inspect next operation","queueSend":"Replay this operation","queueQueued":"Operation kept in the local queue.","queuePending":"Encrypted operations await confirmation.","queueEmpty":"No operations in this queue.","queueChanged":"The queue changed in another tab. Inspect the next operation again.","queueDone":"Response validated; next operation available if present.","queueUnavailable":"Multiple-operation queue unavailable in this browser.","queueConfirm":"Replay exactly this original request?","orgActivity":"Authorized service activity","orgActivityHelp":"Limited to the displayed service page and explicit clinical permissions. Sequential reads, not a global snapshot. People are not summed across services.","orgActivityDenied":"Not accessible with current permissions","orgActivityTotal":"Total actions for consulted services","orgActivityRead":"Services consulted","orgActivityPage":"Services on this page"},"ar":{"v2Review":"تحضير استعادة مجزأة","v2ReviewHelp":"تتم قراءة الملف وتحضير مقارنة معزولة على الخادم دون تعديل السجلات الفعلية. النشر النهائي غير متاح بعد.","v2Resume":"المتابعة بالملف نفسه","v2Cancel":"إلغاء التحضير وتنظيفه","v2More":"تنظيف جزئي: تابع حتى التأكيد.","v2Clean":"تم تنظيف التحضير المؤقت.","v2Match":"مطابقة","v2Additional":"عناصر موجودة يجب الحفاظ عليها","v2Dependencies":"تبعيات مفقودة","v2Ready":"اكتملت المقارنة دون استعادة.","queueTitle":"قائمة الاستعادة المشفرة","queueHelp":"أضف ملفات الاستعادة الموجودة واحداً تلو الآخر بعبارة المرور نفسها. تبقى العمليات محلية ولا تُرسل تلقائياً. أكمل أولاً أي استعادة قديمة.","queueAdd":"إضافة ملف إلى القائمة","queueUnlock":"فحص العملية التالية","queueSend":"إعادة تنفيذ هذه العملية","queueQueued":"تم حفظ العملية في القائمة المحلية.","queuePending":"عمليات مشفرة تنتظر التأكيد.","queueEmpty":"لا توجد عمليات في القائمة.","queueChanged":"تغيرت القائمة في علامة تبويب أخرى. افحص العملية التالية مجدداً.","queueDone":"تم التحقق من الرد؛ العملية التالية متاحة إن وجدت.","queueUnavailable":"قائمة العمليات المتعددة غير متاحة في هذا المتصفح.","queueConfirm":"إعادة تنفيذ الطلب الأصلي نفسه؟","orgActivity":"نشاط الخدمات المصرح بها","orgActivityHelp":"يقتصر على صفحة الخدمات المعروضة والصلاحيات السريرية الصريحة. قراءات متتابعة وليست لقطة موحدة. لا يُجمع الأشخاص عبر الخدمات.","orgActivityDenied":"غير متاح بالصلاحيات الحالية","orgActivityTotal":"مجموع إجراءات الخدمات التي تم الاطلاع عليها","orgActivityRead":"الخدمات التي تم الاطلاع عليها","orgActivityPage":"الخدمات في هذه الصفحة"}};
for(const lang of Object.keys(groupedWorkflowLabels))Object.assign(labels[lang],groupedWorkflowLabels[lang]);
const durableQueueWriteLabels={
 fr:{queueHelp:'Déverrouillez la file pour enregistrer les nouvelles écritures avant leur envoi. Les requêtes non confirmées restent chiffrées et leur rejeu est explicite. Terminez d’abord toute reprise ancienne.',queueUnlock:'Déverrouiller / examiner la file',queueReady:'File prête : les nouvelles écritures sont conservées avant envoi.',queueRequired:'Déverrouillez la file chiffrée avant toute nouvelle écriture.',queueLock:'Verrouiller la file',v2Safety:'Créer et relire une sauvegarde de sécurité v2',v2SafetyReady:'Fichier distinct relu et authentifié. La comparaison de sécurité et la publication restent à terminer.'},
 en:{queueHelp:'Unlock the queue to persist new writes before sending them. Unconfirmed requests remain encrypted and replay is explicit. Complete legacy recovery first.',queueUnlock:'Unlock / inspect queue',queueReady:'Queue ready: new writes are persisted before submission.',queueRequired:'Unlock the encrypted queue before any new write.',queueLock:'Lock queue',v2Safety:'Create and reread a v2 safety backup',v2SafetyReady:'Separate file reread and authenticated. Safety comparison and publication remain unfinished.'},
 ar:{queueHelp:'افتح القائمة لحفظ العمليات الجديدة قبل إرسالها. تبقى الطلبات غير المؤكدة مشفرة وتتم إعادتها صراحة. أكمل الاستعادة القديمة أولاً.',queueUnlock:'فتح / فحص القائمة',queueReady:'القائمة جاهزة: تُحفظ العمليات الجديدة قبل إرسالها.',queueRequired:'افتح القائمة المشفرة قبل أي عملية كتابة جديدة.',queueLock:'قفل القائمة',v2Safety:'إنشاء نسخة أمان مجزأة وإعادة قراءتها',v2SafetyReady:'تمت إعادة قراءة الملف المستقل والتحقق منه. لم تكتمل مقارنة الأمان والنشر بعد.'}
};
for(const lang of Object.keys(durableQueueWriteLabels))Object.assign(labels[lang],durableQueueWriteLabels[lang]);
const segmentedPublicationLabels={
 fr:{v2SafetyResume:'Relire et comparer un fichier de sécurité existant',v2Availability:'Vérifier la disponibilité de la publication',v2Published:'Restauration confirmée par un reçu serveur.',v2SafetyReady:'Sauvegarde de sécurité relue ; vérifiez la comparaison avant publication.',v2ReviewHelp:'Vous pouvez importer et vérifier une archive segmentée même si ce navigateur ne permet que l’export standard. Pour terminer la restauration, une sauvegarde de sécurité segmentée, distincte et vérifiée, correspondant à l’état actuel du service, est obligatoire. Elle peut être créée dans un autre navigateur compatible puis importée ici. Aucune donnée active ne change sans confirmation et autorisation du serveur.'},
 en:{v2SafetyResume:'Reread and compare an existing safety file',v2Availability:'Check publication availability',v2Published:'Restoration confirmed by a server receipt.',v2SafetyReady:'Safety backup reread; verify the comparison before publication.',v2ReviewHelp:'You can import and verify a segmented archive even if this browser only supports standard export. To finish restoring, a distinct verified segmented safety backup matching the current service state is required. It may be created in another compatible browser and imported here. No live records change without confirmation and server authorization.'},
 ar:{v2SafetyResume:'إعادة قراءة ملف الأمان الموجود ومقارنته',v2Availability:'التحقق من توفر النشر',v2Published:'تم تأكيد الاستعادة بإيصال الخادم.',v2SafetyReady:'تمت إعادة قراءة نسخة الأمان؛ تحقق من المقارنة قبل النشر.',v2ReviewHelp:'يمكن استيراد أرشيف مجزأ والتحقق منه حتى إذا كان هذا المتصفح يدعم التصدير القياسي فقط. لإتمام الاستعادة يلزم وجود نسخة أمان مجزأة مستقلة ومتحقق منها تطابق الحالة الحالية للخدمة. يمكن إنشاؤها في متصفح آخر متوافق واستيرادها هنا. لا تتغير السجلات الفعلية دون تأكيد وتفويض الخادم.'}
};
for(const lang of Object.keys(segmentedPublicationLabels))Object.assign(labels[lang],segmentedPublicationLabels[lang]);
const terminalRestoreLabels={
 fr:{v2TerminalCheck:'Vérifier l’issue définitive',v2Abandon:'Abandonner définitivement cette demande',v2AbandonConfirm:'Demander au serveur un abandon irréversible de cette requête ? Si elle a déjà réussi, son reçu sera conservé. Aucun fichier ni donnée clinique ne sera supprimé.',v2Abandoned:'Abandon définitif confirmé par le serveur pour cette demande. Les archives sont conservées.'},
 en:{v2TerminalCheck:'Check terminal outcome',v2Abandon:'Permanently abandon this request',v2AbandonConfirm:'Ask the server to permanently abandon this request? If already published, its receipt will be preserved. No file or clinical record will be deleted.',v2Abandoned:'Server confirmed terminal abandonment of this request. Archives are preserved.'},
 ar:{v2TerminalCheck:'التحقق من النتيجة النهائية',v2Abandon:'التخلي النهائي عن هذا الطلب',v2AbandonConfirm:'هل تريد طلب التخلي النهائي عن هذا الطلب من الخادم؟ إذا كان قد نجح بالفعل فسيُحفظ إيصالُه. لن يُحذف أي ملف أو سجل سريري.',v2Abandoned:'أكد الخادم التخلي النهائي عن هذا الطلب. تم الحفاظ على الأرشيف.'}
};
for(const lang of Object.keys(terminalRestoreLabels))Object.assign(labels[lang],terminalRestoreLabels[lang]);

const feedLabels={
 fr:{notificationToday:'Aujourd’hui (UTC)',notificationSevenDays:'7 derniers jours (UTC)',notificationThirtyDays:'30 derniers jours (UTC)',notifications:'Notifications du service',notificationsHelp:'Décisions vous concernant et demandes à examiner selon vos droits. Lecture seule, 30 jours maximum, sans résultat médical.',notificationMore:'La liste est limitée aux 50 décisions les plus récentes.',notificationPendingTransfers:'Transferts à examiner',notificationPendingContributions:'Contributions à examiner',contribution_correction:'Correction demandée',contribution_validated:'Contribution validée',contribution_refused:'Contribution refusée',contribution_archived:'Contribution archivée',transfer_accepted:'Transfert accepté',transfer_partial:'Transfert partiellement accepté',transfer_refused:'Transfert refusé',v2SafetyCancel:'Annuler et nettoyer le stage de sécurité',v2SafetyExact:'Comparaison de sécurité exacte'},
 en:{notificationToday:'Today (UTC)',notificationSevenDays:'Last 7 days (UTC)',notificationThirtyDays:'Last 30 days (UTC)',notifications:'Service notifications',notificationsHelp:'Decisions addressed to you and review requests according to your rights. Read-only, at most 30 days, no medical result.',notificationMore:'Only the 50 most recent decisions are shown.',notificationPendingTransfers:'Transfers awaiting review',notificationPendingContributions:'Contributions awaiting review',contribution_correction:'Correction requested',contribution_validated:'Contribution validated',contribution_refused:'Contribution refused',contribution_archived:'Contribution archived',transfer_accepted:'Transfer accepted',transfer_partial:'Transfer partially accepted',transfer_refused:'Transfer refused',v2SafetyCancel:'Cancel and clean safety stage',v2SafetyExact:'Exact safety comparison'},
 ar:{notificationToday:'اليوم (UTC)',notificationSevenDays:'آخر 7 أيام (UTC)',notificationThirtyDays:'آخر 30 يومًا (UTC)',notifications:'إشعارات الخدمة',notificationsHelp:'القرارات المتعلقة بك وطلبات المراجعة وفق صلاحياتك. للقراءة فقط، 30 يومًا كحد أقصى، دون نتائج طبية.',notificationMore:'تُعرض أحدث 50 قرارًا فقط.',notificationPendingTransfers:'تحويلات بانتظار المراجعة',notificationPendingContributions:'مساهمات بانتظار المراجعة',contribution_correction:'طلب تصحيح',contribution_validated:'تم اعتماد المساهمة',contribution_refused:'تم رفض المساهمة',contribution_archived:'تمت أرشفة المساهمة',transfer_accepted:'تم قبول التحويل',transfer_partial:'تم قبول التحويل جزئيًا',transfer_refused:'تم رفض التحويل',v2SafetyCancel:'إلغاء مرحلة الأمان وتنظيفها',v2SafetyExact:'مقارنة أمان مطابقة'}
};
for(const lang of Object.keys(feedLabels))Object.assign(labels[lang],feedLabels[lang]);
const feedStateLabels={
 fr:{notificationUnread:'Non lues sur la période',notificationRead:'Lue',notificationUnreadState:'Non lue',notificationMarkRead:'Marquer comme lue',notificationMarkUnread:'Marquer comme non lue',notificationOnlyUnread:'Afficher uniquement les non lues',notificationAll:'Afficher toutes les décisions',notificationOlder:'Décisions plus anciennes',notificationFirst:'Revenir aux plus récentes',notificationMore:'D’autres décisions sont disponibles. Utilisez la page suivante.',notificationPaging:'Lectures successives, pas un instantané figé ; actualisez pour les nouvelles décisions.',invitationCheck:'Vérifier mes invitations reçues',invitationCount:'Invitations reçues en attente',invitationCodeRequired:'Le code confidentiel transmis par l’invitant reste nécessaire.'},
 en:{notificationUnread:'Unread in this period',notificationRead:'Read',notificationUnreadState:'Unread',notificationMarkRead:'Mark as read',notificationMarkUnread:'Mark as unread',notificationOnlyUnread:'Show unread only',notificationAll:'Show all decisions',notificationOlder:'Older decisions',notificationFirst:'Return to latest',notificationMore:'More decisions are available. Use the next page.',notificationPaging:'Successive reads, not a frozen snapshot; refresh for new decisions.',invitationCheck:'Check my received invitations',invitationCount:'Pending received invitations',invitationCodeRequired:'The confidential code from the inviter is still required.'},
 ar:{notificationUnread:'غير المقروءة خلال الفترة',notificationRead:'مقروءة',notificationUnreadState:'غير مقروءة',notificationMarkRead:'تحديد كمقروءة',notificationMarkUnread:'تحديد كغير مقروءة',notificationOnlyUnread:'عرض غير المقروءة فقط',notificationAll:'عرض كل القرارات',notificationOlder:'القرارات الأقدم',notificationFirst:'العودة إلى الأحدث',notificationMore:'توجد قرارات أخرى. استخدم الصفحة التالية.',notificationPaging:'قراءات متتابعة وليست لقطة ثابتة؛ حدّث لعرض القرارات الجديدة.',invitationCheck:'التحقق من دعواتي المستلمة',invitationCount:'الدعوات المستلمة المعلقة',invitationCodeRequired:'لا يزال الرمز السري من صاحب الدعوة مطلوبًا.'}
};
for(const lang of Object.keys(feedStateLabels))Object.assign(labels[lang],feedStateLabels[lang]);
const managementLabels={
 fr:{orgActivityHelp:'Synthèse de tous les services explicitement autorisés, indépendante de la page. Actions sur la période ; état des contributions au moment de la lecture. Les brouillons sont exclus.',orgActivityTotal:'Tous les services autorisés',orgActivityRead:'Services avec accès clinique explicite',managementMembers:'Membres actifs de l’organisation',managementInvites:'Invitations en attente',managementEligible:'Professionnels éligibles uniques',managementZero:'Éligibles sans première soumission sur la période',managementWorkload:'État actuel des dossiers, hors brouillons',managementContributions:'Contributions (pas enfants uniques)',managementLots:'Lots',managementSubmitted:'Soumises',managementCorrection:'À corriger',managementValidated:'Validées',managementRefused:'Refusées',managementArchived:'Archivées',managementTransfers:'Transferts en attente visibles selon les droits',platformOverview:'Synthèse technique de la plateforme',platformAccounts:'Comptes',platformConfirmed:'Comptes confirmés',platformOrganizations:'Organisations',platformVerified:'Vérifiées',platformUnverified:'Non vérifiées',platformSuspended:'Suspendues',platformServices:'Services',platformOverrides:'Comptes avec quotas personnalisés',platformBytes:'Taille des relations applicatives (octets)',platformOverviewHelp:'Totaux administratifs et stockage physique des relations applicatives, index inclus. Ce chiffre n’est pas le quota facturé du fournisseur. Aucun accès clinique implicite.'},
 en:{orgActivityHelp:'All explicitly authorized services, independently of the page. Actions during the period; current contribution status. Drafts are excluded.',orgActivityTotal:'All authorized services',orgActivityRead:'Services with explicit clinical access',managementMembers:'Active organization members',managementInvites:'Pending invitations',managementEligible:'Unique eligible professionals',managementZero:'Eligible people without first submission during period',managementWorkload:'Current workload, excluding drafts',managementContributions:'Contributions (not unique children)',managementLots:'Lots',managementSubmitted:'Submitted',managementCorrection:'Needs correction',managementValidated:'Validated',managementRefused:'Refused',managementArchived:'Archived',managementTransfers:'Pending transfers visible under current rights',platformOverview:'Platform operational overview',platformAccounts:'Accounts',platformConfirmed:'Confirmed accounts',platformOrganizations:'Organizations',platformVerified:'Verified',platformUnverified:'Unverified',platformSuspended:'Suspended',platformServices:'Services',platformOverrides:'Accounts with quota overrides',platformBytes:'Application relation size (bytes)',platformOverviewHelp:'Administrative totals and physical application relation storage, including indexes. Not the provider’s billed quota. No implicit clinical access.'},
 ar:{orgActivityHelp:'ملخص جميع الخدمات المصرح بها صراحة بغض النظر عن الصفحة. الإجراءات خلال الفترة وحالة المساهمات الحالية دون المسودات.',orgActivityTotal:'كل الخدمات المصرح بها',orgActivityRead:'الخدمات ذات الوصول السريري الصريح',managementMembers:'أعضاء المؤسسة النشطون',managementInvites:'الدعوات المعلقة',managementEligible:'المهنيون المؤهلون الفريدون',managementZero:'المؤهلون دون تقديم أول خلال الفترة',managementWorkload:'الحالة الحالية دون المسودات',managementContributions:'المساهمات (وليس عدد الأطفال الفريدين)',managementLots:'المجموعات',managementSubmitted:'مقدمة',managementCorrection:'تحتاج تصحيحًا',managementValidated:'معتمدة',managementRefused:'مرفوضة',managementArchived:'مؤرشفة',managementTransfers:'التحويلات المعلقة المرئية حسب الصلاحيات',platformOverview:'ملخص تشغيل المنصة',platformAccounts:'الحسابات',platformConfirmed:'الحسابات المؤكدة',platformOrganizations:'المؤسسات',platformVerified:'موثقة',platformUnverified:'غير موثقة',platformSuspended:'معلقة',platformServices:'الخدمات',platformOverrides:'حسابات بحدود مخصصة',platformBytes:'حجم جداول التطبيق (بايت)',platformOverviewHelp:'إجماليات إدارية وحجم التخزين الفعلي لجداول التطبيق بما فيها الفهارس، وليس حصة الفوترة لدى المزود. لا وصول سريري ضمني.'}
};
for(const lang of Object.keys(managementLabels))Object.assign(labels[lang],managementLabels[lang]);
const activityLabels={
fr:{activity:'Tableau de bord d’activité',activityIntro:'Activité des contributions, pas un nombre de patients ni une mesure de qualité clinique. Jours UTC.',activitySelf:'Votre activité',activityService:'Activité du service',activityDay:'Aujourd’hui',activityWeek:'Cette semaine',activityMonth:'Ce mois',activityQuarter:'Ce trimestre',activityFrom:'Du (inclus)',activityTo:'Au (inclus)',activityApply:'Afficher la période',activityFirst:'Premières soumissions',activityResubmit:'Resoumissions',activityValidate:'Validations (actes)',activityRefuse:'Refus (actes)',activityCorrection:'Demandes de correction',activityEligible:'Contributeurs actuellement habilités',activityZero:'Sans première soumission sur la période',activityRanking:'Classement des contributeurs actuellement habilités',activityHistorical:'Les totaux incluent les acteurs historiques dans le périmètre autorisé ; le classement ne contient que les contributeurs actuellement habilités.',activityPrevious:'Page précédente',activityPage:'Contributeurs affichés',activityBack:'Retour aux lots'},
en:{activity:'Activity dashboard',activityIntro:'Contribution activity, not patient counts or clinical quality. UTC days.',activitySelf:'Your activity',activityService:'Service activity',activityDay:'Today',activityWeek:'This week',activityMonth:'This month',activityQuarter:'This quarter',activityFrom:'From (inclusive)',activityTo:'To (inclusive)',activityApply:'Show period',activityFirst:'First submissions',activityResubmit:'Resubmissions',activityValidate:'Validation events',activityRefuse:'Refusal events',activityCorrection:'Correction requests',activityEligible:'Currently authorized contributors',activityZero:'No first submission in this period',activityRanking:'Currently authorized contributor ranking',activityHistorical:'Totals include historical actors within the allowed scope; ranking includes only currently authorized contributors.',activityPrevious:'Previous page',activityPage:'Contributors shown',activityBack:'Back to lots'},
ar:{activity:'لوحة النشاط',activityIntro:'نشاط المساهمات وليس عدد المرضى أو جودة الرعاية. الأيام بالتوقيت العالمي UTC.',activitySelf:'نشاطك',activityService:'نشاط الخدمة',activityDay:'اليوم',activityWeek:'هذا الأسبوع',activityMonth:'هذا الشهر',activityQuarter:'هذا الربع',activityFrom:'من (شاملاً)',activityTo:'إلى (شاملاً)',activityApply:'عرض الفترة',activityFirst:'الإرسالات الأولى',activityResubmit:'إعادة الإرسال',activityValidate:'عمليات الاعتماد',activityRefuse:'عمليات الرفض',activityCorrection:'طلبات التصحيح',activityEligible:'المساهمون المصرح لهم حالياً',activityZero:'دون إرسال أول خلال الفترة',activityRanking:'ترتيب المساهمين المصرح لهم حالياً',activityHistorical:'تشمل المجاميع الجهات الفاعلة السابقة ضمن النطاق المسموح؛ ويشمل الترتيب المساهمين المصرح لهم حالياً فقط.',activityPrevious:'الصفحة السابقة',activityPage:'المساهمون المعروضون',activityBack:'العودة إلى الدفعات'}
};for(const lang of Object.keys(activityLabels))Object.assign(labels[lang],activityLabels[lang]);
const backupLabels={
fr:{backupTitle:'Sauvegardes du service',backupIntro:'Archive chiffrée liée à ce projet et à ce service. Les comptes et habilitations ne sont pas restaurés. Limite de ce format : 1 Mio de données et 2 048 lignes par table.',backupCreate:'Préparer une sauvegarde',backupDownload:'Télécharger l’archive chiffrée',backupFile:'Archive du service (.zscore-service.enc)',backupInspect:'Vérifier et préparer la restauration',backupMissing:'Éléments manquants',backupConflict:'Conflits',backupSafety:'Préparer la sauvegarde de sécurité',backupSafetyDownload:'Télécharger la sauvegarde de sécurité',backupSafetyFile:'Sélectionner le fichier de sécurité enregistré',backupSafetyVerify:'Vérifier le fichier de sécurité',backupSafetyVerified:'Fichier de sécurité relu et identique à l’archive générée.',backupReinspect:'Vérifier l’état actuel sans restaurer',backupReinspectHelp:'État actuel après contrôle. Ce contrôle ne prouve pas à lui seul l’issue de la requête précédente.',backupRestore:'Restaurer les éléments manquants',backupConfirm:'Confirmez la restauration avec le fichier de sécurité vérifié. Aucun élément existant ne sera écrasé.',backupBlocked:'Des conflits empêchent cette restauration. Aucune modification effectuée.',backupUnknown:'Résultat non confirmé : réessayer la même requête ou revérifier l’archive avant une nouvelle tentative.',backupExit:'Quitter ? La requête peut avoir réussi. Revérifiez l’archive avant une nouvelle restauration.',backupRetry:'Réessayer la même restauration',backupDone:'Restauration confirmée — éléments ajoutés :',backupCounts:'Lots / contributions / événements / preuves / demandes / éléments / décisions / matérialisations',backupBack:'Retour au service'},
en:{backupTitle:'Service backups',backupIntro:'Encrypted archive bound to this project and service. Accounts and permissions are not restored. Format limit: 1 MiB of data and 2,048 rows per table.',backupCreate:'Prepare backup',backupDownload:'Download encrypted archive',backupFile:'Service archive (.zscore-service.enc)',backupInspect:'Check and preview restore',backupMissing:'Missing items',backupConflict:'Conflicts',backupSafety:'Prepare safety backup',backupSafetyDownload:'Download safety backup',backupSafetyFile:'Select the saved safety file',backupSafetyVerify:'Verify safety file',backupSafetyVerified:'Safety file read back and identical to the generated archive.',backupReinspect:'Check current state without restoring',backupReinspectHelp:'Current state after inspection. This does not by itself establish the outcome of the previous request.',backupRestore:'Restore missing items',backupConfirm:'Confirm restoration with the verified safety file. Existing items will not be overwritten.',backupBlocked:'Conflicts prevent restoration. Nothing has been changed.',backupUnknown:'Outcome unconfirmed: retry the same request or inspect the archive again before a new attempt.',backupExit:'Leave? The request may have succeeded. Inspect the archive before restoring again.',backupRetry:'Retry the same restore',backupDone:'Restore confirmed — items added:',backupCounts:'Lots / contributions / events / evidence / requests / items / decisions / materializations',backupBack:'Back to service'},
ar:{backupTitle:'النسخ الاحتياطية للخدمة',backupIntro:'أرشيف مشفر مرتبط بهذا المشروع وهذه الخدمة. لا تُستعاد الحسابات والصلاحيات. حد هذا التنسيق: 1 ميبي بايت و2048 صفًا لكل جدول.',backupCreate:'إعداد نسخة احتياطية',backupDownload:'تنزيل الأرشيف المشفر',backupFile:'أرشيف الخدمة (.zscore-service.enc)',backupInspect:'فحص ومعاينة الاستعادة',backupMissing:'العناصر المفقودة',backupConflict:'التعارضات',backupSafety:'إعداد نسخة أمان',backupSafetyDownload:'تنزيل نسخة الأمان',backupSafetyFile:'اختر ملف الأمان المحفوظ',backupSafetyVerify:'التحقق من ملف الأمان',backupSafetyVerified:'تمت قراءة ملف الأمان وهو مطابق للأرشيف المنشأ.',backupReinspect:'فحص الحالة الحالية دون استعادة',backupReinspectHelp:'الحالة الحالية بعد الفحص. لا يثبت هذا وحده نتيجة الطلب السابق.',backupRestore:'استعادة العناصر المفقودة',backupConfirm:'أكد الاستعادة باستخدام ملف الأمان الذي تم التحقق منه. لن يتم استبدال العناصر الموجودة.',backupBlocked:'تمنع التعارضات الاستعادة. لم يتغير شيء.',backupUnknown:'النتيجة غير مؤكدة: أعد الطلب نفسه أو افحص الأرشيف قبل محاولة جديدة.',backupExit:'هل تريد الخروج؟ ربما نجح الطلب. افحص الأرشيف قبل استعادة جديدة.',backupRetry:'إعادة طلب الاستعادة نفسه',backupDone:'تم تأكيد الاستعادة — العناصر المضافة:',backupCounts:'الدفعات / المساهمات / الأحداث / الأدلة / الطلبات / العناصر / القرارات / التنفيذ',backupBack:'العودة إلى الخدمة'}
};for(const lang of Object.keys(backupLabels))if(labels[lang])Object.assign(labels[lang],backupLabels[lang]);
for(const [lang,copy] of Object.entries({"fr":{"exitTitle":"Sortie","code":"Pour continuer, saisissez le code reçu par e-mail.","totp":"Pour continuer, saisissez le code à 6 chiffres de votre application d’authentification.","mfaVerifyHelp":"Saisissez le code actuel de votre application d’authentification. Ce code change régulièrement."},"en":{"exitTitle":"Exit","code":"To continue, enter the code received by email.","totp":"To proceed, enter the 6-digit code from your authenticator app.","mfaVerifyHelp":"Enter the current code from your authenticator app. This code changes regularly."},"ar":{"exitTitle":"خروج","code":"للمتابعة، أدخل الرمز الذي تلقيته عبر البريد الإلكتروني.","totp":"للمتابعة، أدخل الرمز المكون من 6 أرقام من تطبيق المصادقة.","mfaVerifyHelp":"أدخل الرمز الحالي من تطبيق المصادقة. يتغير هذا الرمز بانتظام."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":"QR code indisponible. Utilisez la clé de configuration ci-dessous.","en":"QR code unavailable. Use the setup key below.","ar":"رمز QR غير متاح. استخدم مفتاح الإعداد أدناه."}))labels[lang].qrUnavailable=copy;
for(const [lang,copy] of Object.entries({"fr":{"createShort":"Créer","exitTitle":"Sortie","emailChangeHelp":"Vérifiez les deux boîtes de réception. Les données et droits du compte restent liés au même identifiant. Saisissez les codes reçus pour chacune des adresses. Vous pouvez confirmer un seul code si l’autre a déjà été validé. Après confirmation complète, reconnectez-vous.","emailChangeVerified":"Code confirmé","emailChangeResend":"Code non reçu ?","emailChangePending":"Nouvelle adresse","emailChangeCode":"Code de confirmation"},"en":{"createShort":"Create","exitTitle":"Sign out","emailChangeHelp":"Check both inboxes. Account data and permissions remain linked to the same account ID. Enter the code received for each address. You can confirm just one code if the other has already been verified. Sign in again after completion.","emailChangeVerified":"Code confirmed","emailChangeResend":"Didn't receive a code?","emailChangePending":"New email","emailChangeCode":"Confirmation code"},"ar":{"createShort":"إنشاء","exitTitle":"خروج","emailChangeHelp":"تحقق من صندوقي البريد. تظل البيانات والصلاحيات مرتبطة بمعرّف الحساب نفسه. أدخل الرمز المستلم لكل عنوان. يمكنك تأكيد رمز واحد إذا تم تأكيد الآخر مسبقًا. سجّل الدخول مجددًا بعد اكتمال العملية.","emailChangeVerified":"تم تأكيد الرمز","emailChangeResend":"لم تستلم الرمز؟","emailChangePending":"العنوان الجديد","emailChangeCode":"رمز التأكيد"}}))Object.assign(labels[lang],copy);
const locale=lang=>Object.hasOwn(labels,lang)?lang:'en';
const isUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const coded=code=>Object.assign(new Error(code),{code});
function safeRows(rows,kind){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    return rows.map(r=>{
        if(!r||!isUuid(kind==='account'?r.user_id:r.id))throw coded('invalid_response');
        if(kind==='account'){
            if(!Number.isSafeInteger(r.revision)||r.revision<0||!Number.isSafeInteger(r.organizations_limit)||!Number.isSafeInteger(r.services_limit)||!Number.isSafeInteger(r.organizations_created))throw coded('invalid_response');
            return {id:r.user_id,name:String(r.display_name??'').slice(0,100),revision:r.revision,orgLimit:r.organizations_limit,serviceLimit:r.services_limit,created:r.organizations_created};
        }
        if(typeof r.name!=='string'||r.name.length>150)throw coded('invalid_response');
        if(kind==='org'&&(!['owner','admin','member'].includes(r.role)||!['unverified','verified'].includes(r.verification_status)))throw coded('invalid_response');
        if(kind==='service'&&r.role!==null&&!['manager','contributor','reader'].includes(r.role))throw coded('invalid_response');
        if(kind==='service'&&r.description!==undefined){if(typeof r.description!=='string'||Array.from(r.description).length>500)throw coded('invalid_response');return {id:r.id,name:r.name,role:r.role,verification:r.verification_status,description:r.description,archived:r.archived===true};}return {id:r.id,name:r.name,role:r.role,verification:r.verification_status};
    });
}
function safeMemberRows(rows){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    const seen=new Set();let previous=null;
    return rows.map(r=>{
        if(!r||!isUuid(r.user_id)||seen.has(r.user_id.toLowerCase())||
            !['owner','admin','member'].includes(r.role)||!['active','suspended','revoked'].includes(r.status)||
            !Number.isSafeInteger(r.revision)||r.revision<1||
            !(r.display_name===null||(typeof r.display_name==='string'&&Array.from(r.display_name).length<=100)))throw coded('invalid_response');
        const id=r.user_id.toLowerCase();
        if(previous!==null&&id<=previous)throw coded('invalid_response');
        seen.add(id);previous=id;
        return {id,name:r.display_name??'',role:r.role,status:r.status,revision:r.revision};
    });
}
function safeMemberDirectory(rows){
    const base=safeMemberRows(rows);
    return base.map((m,i)=>{
        const r=rows[i];
        if(!(r.email===null||(typeof r.email==='string'&&r.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)))||!Array.isArray(r.services)||r.services.length>1000||(m.status!=='active'&&r.services.length))throw coded('invalid_response');
        const seen=new Set(),services=r.services.map(v=>{if(!v||!isUuid(v.id)||seen.has(v.id.toLowerCase())||typeof v.name!=='string'||!v.name.trim()||Array.from(v.name).length>150||!['manager','contributor','reader'].includes(v.role))throw coded('invalid_response');seen.add(v.id.toLowerCase());return {id:v.id.toLowerCase(),name:v.name,role:v.role};});
        return {...m,email:r.email,services};
    });
}
function safeInboxRows(rows,after=null){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    let previous=after?.toLowerCase()??null;
    const name=(v,max)=>typeof v==='string'&&!!v.trim()&&Array.from(v).length<=max;
    return rows.map(r=>{
        if(!r||Object.keys(r).length!==9||!isUuid(r.id)||!isUuid(r.organization_id)||!name(r.organization_name,150)||!(r.inviter_name===null||name(r.inviter_name,100))||!['admin','member'].includes(r.org_role)||!((r.service_id===null&&r.service_name===null&&r.service_role===null)||(isUuid(r.service_id)&&name(r.service_name,150)&&['manager','contributor','reader'].includes(r.service_role)))||typeof r.expires_at!=='string'||!Number.isFinite(Date.parse(r.expires_at))||(previous!==null&&r.id.toLowerCase()<=previous))throw coded('invalid_response');
        previous=r.id.toLowerCase();return {id:previous,orgId:r.organization_id.toLowerCase(),orgName:r.organization_name,serviceId:r.service_id,serviceName:r.service_name,inviter:r.inviter_name,orgRole:r.org_role,serviceRole:r.service_role,expiresAt:r.expires_at};
    });
}
// Account landing metadata is read-only. Group optional reads under one fresh
// identity/MFA inspection, but retain independent failure handling on RPC error.
async function readAccountLandingMetadata(client,account){
    const requireCurrent=()=>{if(!account||client.state.phase!=='ready'||client.state.accountId!==account)throw coded('forbidden');};
    const reads=[['collab_my_pending_invitation_count',{}],['collab_my_pending_invitation_details',{after_id:null,page_size:PAGE}]];
    const inbox=([count,data])=>{
        const rows=safeInboxRows(data,null);
        if(!Number.isSafeInteger(count)||count<0)throw coded('invalid_response');
        return {account,count,rows,cursor:null};
    };
    const profile=name=>name===null||typeof name==='string'&&Array.from(name).length<=100?{account,name:name??''}:null;
    requireCurrent();
    let grouped=null;
    try{grouped=await client.rpcReadGroup([...reads,['collab_my_display_name',{}]]);}catch(e){
        requireCurrent();
        if(['mfa_required','unverified_session','authentication_failed','network_unavailable','rate_limited'].includes(e?.code))throw e;
    }
    requireCurrent();
    if(grouped!==null){
        let pending=null;try{pending=inbox(grouped);}catch{}
        return {inbox:pending,profile:profile(grouped[2])};
    }
    // Optional endpoint failure must not suppress the other authorized metadata.
    // No mutation, retry of a write or bypass of client/server authorization.
    let pending=null,name=null;
    try{pending=inbox(await client.rpcReadGroup(reads));}catch{}
    requireCurrent();
    try{name=profile(await client.rpc('collab_my_display_name',{}));}catch{}
    requireCurrent();
    return {inbox:pending,profile:name};
}
function memberEditOptions(actorRole,actorId,member){
    if(!isUuid(actorId)||!member||!isUuid(member.id)||actorId.toLowerCase()===member.id.toLowerCase()||
        !['owner','admin'].includes(actorRole)||!['admin','member'].includes(member.role)||
        !['active','suspended','revoked'].includes(member.status)||
        (actorRole==='admin'&&member.role!=='member'))return null;
    return {roles:member.status==='revoked'?[member.role]:actorRole==='owner'?['admin','member']:['member'],statuses:['active','suspended','revoked']};
}
// Organization ownership and service assignments are deliberately independent.
function canManageServiceAssignments(actorRole,actorId,member,hasServices){
    return !!hasServices&&isUuid(actorId)&&!!member&&isUuid(member.id)&&(member.status==='active'||!!memberEditOptions(actorRole,actorId,member))&&
        ['owner','admin','member'].includes(member.role)&&
        (actorRole==='owner'||(actorRole==='admin'&&member.role==='member'&&actorId.toLowerCase()!==member.id.toLowerCase()));
}
function safeServiceRoster(rows){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    const org=safeMemberRows(rows.map(r=>({user_id:r?.user_id,display_name:r?.display_name,role:r?.org_role,status:r?.org_status,revision:1})));
    return org.map((m,i)=>{
        const r=rows[i],unassigned=r.service_role===null&&r.service_status===null&&r.service_revision===0;
        const assigned=['manager','contributor','reader'].includes(r.service_role)&&['active','suspended','revoked'].includes(r.service_status)&&Number.isSafeInteger(r.service_revision)&&r.service_revision>=1;
        if(!unassigned&&!assigned)throw coded('invalid_response');
        return {id:m.id,name:m.name,orgRole:m.role,orgStatus:m.status,serviceRole:r.service_role,serviceStatus:r.service_status,revision:r.service_revision};
    });
}
function serviceEditOptions(actorRole,actorId,m){
    if(!isUuid(actorId)||!m||!isUuid(m.id)||!['owner','admin'].includes(actorRole)||
        !['owner','admin','member'].includes(m.orgRole)||m.orgStatus!=='active'||m.serviceStatus==='revoked'||
        (actorRole==='admin'&&(m.orgRole!=='member'||actorId.toLowerCase()===m.id.toLowerCase())))return null;
    if(m.revision===0&&m.serviceRole===null&&m.serviceStatus===null)return {roles:['reader','contributor','manager'],statuses:['active']};
    if(!Number.isSafeInteger(m.revision)||m.revision<1||!['reader','contributor','manager'].includes(m.serviceRole)||!['active','suspended'].includes(m.serviceStatus))return null;
    return {roles:['reader','contributor','manager'],statuses:['active','suspended','revoked']};
}
const hexBytes=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
function parseInvitationCode(value){
    if(typeof value!=='string'||value.length>110)throw coded('invalid_input');
    const parts=value.trim().split('.');
    if(parts.length!==2||!isUuid(parts[0])||! /^[0-9a-f]{64}$/.test(parts[1]))throw coded('invalid_input');
    return {invitation_id:parts[0].toLowerCase(),token_hex:parts[1]};
}
function safeInvitationRows(rows,actorRole,after=null){
    if(!Array.isArray(rows)||rows.length>PAGE||!['owner','admin'].includes(actorRole))throw coded('invalid_response');
    let previous=after?.toLowerCase()??null;
    return rows.map(r=>{
        if(!r||!isUuid(r.id)||(previous!==null&&r.id.toLowerCase()<=previous)||
            typeof r.recipient!=='string'||r.recipient.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.recipient)||
            !['admin','member'].includes(r.org_role)||(actorRole==='admin'&&r.org_role!=='member')||
            !((r.service_id===null&&r.service_role===null)||(isUuid(r.service_id)&&['manager','contributor','reader'].includes(r.service_role)))||
            !['pending','accepted','revoked','expired','declined'].includes(r.status)||typeof r.expires_at!=='string'||!Number.isFinite(Date.parse(r.expires_at)))throw coded('invalid_response');
        const id=r.id.toLowerCase();previous=id;
        return {id,recipient:r.recipient,serviceId:r.service_id,orgRole:r.org_role,serviceRole:r.service_role,status:r.status,expiresAt:r.expires_at};
    });
}
for(const [lang,copy] of Object.entries({"fr":{"tabHistory":"Historique","historyMembers":"Historique des membres de l’organisation","historyAssignments":"Historique des affectations","historyEmpty":"Aucun événement enregistré.","historyRecipient":"E-mail","historyDate":"Date","historyMember":"Membre","historyActor":"Modifié par","historyBefore":"Avant","historyAfter":"Après","memberDraftReasons":"Renseignez les motifs des sections modifiées.","memberDraftActive":"Les affectations actives exigent un membre actif. Lors de la suspension ou révocation d’un membre actif, seules les affectations suspendues ou révoquées peuvent être enregistrées ensemble.","memberDraftConfirm":"Enregistrer toutes les modifications ? Les habilitations cliniques restent séparées.","memberDraftDiscard":"Abandonner les modifications non enregistrées ?","memberDraftStale":"Les données ont changé. Rouvrez le membre pour reprendre."},"en":{"tabHistory":"History","historyMembers":"Organization membership history","historyAssignments":"Assignment history","historyEmpty":"No recorded events.","historyRecipient":"Email","historyDate":"Date","historyMember":"Member","historyActor":"Changed by","historyBefore":"Before","historyAfter":"After","memberDraftReasons":"Enter reasons for the changed sections.","memberDraftActive":"Active assignments require an active member. When suspending or revoking an active member, only suspended or revoked assignments can be saved together.","memberDraftConfirm":"Save all changes? Clinical permissions remain separate.","memberDraftDiscard":"Discard unsaved changes?","memberDraftStale":"Data changed. Reopen the member to continue."},"ar":{"tabHistory":"السجل","historyMembers":"سجل أعضاء المؤسسة","historyAssignments":"سجل التعيينات","historyEmpty":"لا توجد أحداث مسجلة.","historyRecipient":"البريد الإلكتروني","historyDate":"التاريخ","historyMember":"العضو","historyActor":"عدّله","historyBefore":"قبل","historyAfter":"بعد","memberDraftReasons":"أدخل أسباب التغييرات في الأقسام المعدلة.","memberDraftActive":"تتطلب التعيينات النشطة عضوًا نشطًا. عند تعليق عضوية عضو نشط أو إلغائها، يمكن حفظ التعيينات المعلقة أو الملغاة فقط معها.","memberDraftConfirm":"حفظ جميع التغييرات؟ تبقى الصلاحيات السريرية منفصلة.","memberDraftDiscard":"تجاهل التغييرات غير المحفوظة؟","memberDraftStale":"تغيرت البيانات. أعد فتح العضو للمتابعة."}}))Object.assign(labels[lang],copy);
function memberDraftChange(t){return t.draftRole!==t.member.role||t.draftStatus!==t.member.status;}
function memberDraftCount(t){return Number(memberDraftChange(t))+t.changes.size+memberClinicalEntries(t).length;}
function safeMembershipHistory(rows,kind){
 if(!Array.isArray(rows)||rows.length>ADMIN_PAGE_SIZE||!['members','assignments'].includes(kind))throw coded('invalid_response');
 const seen=new Set(),roles=kind==='members'?['owner','admin','member']:['reader','contributor','manager'];
 const state=v=>v&&roles.includes(v.role)&&['active','suspended','revoked'].includes(v.status)&&Number.isSafeInteger(v.revision)&&v.revision>=1;
 const name=(v,max)=>v===null||(typeof v==='string'&&Array.from(v).length<=max);
 let previous=Infinity;return rows.map(r=>{const at=Date.parse(r?.occurred_at),key=r?.actor_id+':'+r?.request_id;if(!r||!isUuid(r.actor_id)||!isUuid(r.request_id)||!isUuid(r.target_user)||seen.has(key)||!Number.isFinite(at)||at>previous||!state(r.new_state)||(r.old_state!==null&&!state(r.old_state))||(kind==='members'?r.service_id!==null:!isUuid(r.service_id))||!name(r.member_name,100)||!name(r.actor_name,100)||!name(r.service_name,150)||!name(r.reason,500))throw coded('invalid_response');previous=at;seen.add(key);return r;});
}
function safeRecentInvitationHistory(rows,actorRole){
    if(!Array.isArray(rows)||rows.length>ADMIN_PAGE_SIZE)throw coded('invalid_response');
    let previous=null,seen=new Set();
    return rows.map(r=>{
        const [item]=safeInvitationRows([r],actorRole);
        const at=typeof r.created_at==='string'?Date.parse(r.created_at):NaN;
        if(item.status==='pending'||!Number.isFinite(at)||seen.has(item.id)||(previous&&(at>previous.at||at===previous.at&&item.id>=previous.id)))throw coded('invalid_response');
        seen.add(item.id);previous={at,id:item.id};
        return {...item,createdAt:r.created_at,serviceName:typeof r.service_name==='string'&&Array.from(r.service_name).length<=150?r.service_name:null};
    });
}
class InvitationAttempt{
    #pending=null;
    get organization(){return this.#pending?.args.target_org??null;}
    async create(args,crypt=globalThis.crypto){
        if(this.#pending)throw coded('pending_request');
        const token=hexBytes(crypt.getRandomValues(new Uint8Array(32)));
        const digest=hexBytes(new Uint8Array(await crypt.subtle.digest('SHA-256',Uint8Array.from(token.match(/../g),b=>parseInt(b,16)))));
        this.#pending={args:Object.freeze({...args,digest_hex:digest,request_key:crypt.randomUUID()}),token};
    }
    async submit(org,send){
        if(!this.#pending||this.organization!==org)throw coded('invalid_input');
        const p=this.#pending;
        try{
            const id=await send(p.args);
            if(!isUuid(id))throw coded('invalid_response');
            this.#pending=null;
            return {org,id,code:id.toLowerCase()+'.'+p.token,recipient:p.args.recipient};
        }catch(e){
            if(['invalid_input','forbidden','fenton_shared_unsupported','fenton_evidence_required','quota_or_rate_limit','revision_conflict','request_conflict'].includes(e?.code))this.#pending=null;
            throw e;
        }
    }
    clear(){this.#pending=null;}
}
function canOfferOwnership(actorRole,actorId,member){
    return actorRole==='owner'&&isUuid(actorId)&&!!member&&isUuid(member.id)&&member.id.toLowerCase()!==actorId.toLowerCase()&&member.role==='admin'&&member.status==='active'&&Number.isSafeInteger(member.revision)&&member.revision>0;
}
function safeOwnershipContext(value,expectedTarget){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||!Number.isSafeInteger(value.owner_revision)||value.owner_revision<1||!Number.isSafeInteger(value.target_revision)||value.target_revision<1)throw coded('invalid_response');
    if(value.target_revision!==expectedTarget)throw coded('revision_conflict');
    return {owner_revision:value.owner_revision,target_revision:value.target_revision};
}
function safeOwnershipOffers(rows,org,actor){
    if(!isUuid(org)||!isUuid(actor)||!Array.isArray(rows)||rows.length>1)throw coded('invalid_response');
    return rows.map(r=>{
        if(!r||!isUuid(r.id)||r.organization_id!==org||!isUuid(r.offered_by)||!isUuid(r.target_user)||r.offered_by===r.target_user||
            ![r.offered_by,r.target_user].includes(actor)||typeof r.expires_at!=='string'||!Number.isFinite(Date.parse(r.expires_at)))throw coded('invalid_response');
        return {id:r.id,org,from:r.offered_by,to:r.target_user,expiresAt:r.expires_at};
    });
}
const clinicalKeys=['read_own','read_all','contribute','review','export','restore'];
const boolPermissions=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===clinicalKeys.length&&clinicalKeys.every(k=>Object.hasOwn(v,k)&&typeof v[k]==='boolean');
function clinicalEditable(actorRole,actorId,m){
    return ['owner','admin'].includes(actorRole)&&isUuid(actorId)&&!!m&&isUuid(m.id)&&m.orgStatus==='active'&&m.serviceStatus==='active'&&Number.isSafeInteger(m.revision)&&m.revision>0&&(actorRole==='owner'||(m.orgRole==='member'&&m.id!==actorId));
}
function safeClinicalContext(v,serviceRevision){
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==6||
        !Number.isSafeInteger(v.org_revision)||v.org_revision<1||!Number.isSafeInteger(v.service_revision)||v.service_revision<1||
        !Number.isSafeInteger(v.authorization_revision)||v.authorization_revision<0||typeof v.stale!=='boolean'||!boolPermissions(v.permissions)||!boolPermissions(v.ceilings)||
        clinicalKeys.some(k=>v.permissions[k]&&(!v.ceilings[k]||v.stale)))throw coded('invalid_response');
    if(v.service_revision!==serviceRevision)throw coded('revision_conflict');
    return {org_revision:v.org_revision,service_revision:v.service_revision,authorization_revision:v.authorization_revision,stale:v.stale,permissions:{...v.permissions},ceilings:{...v.ceilings}};
}
function checkedPermissions(values,ceilings){
    if(!boolPermissions(values)||!boolPermissions(ceilings)||clinicalKeys.some(k=>values[k]&&!ceilings[k])||((values.review||values.export||values.restore)&&!values.read_all))throw coded('invalid_input');
    return Object.fromEntries(clinicalKeys.map(k=>[k,values[k]]));
}
function safeWorkspaceContext(value,scope){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==7||
        value.account_id!==scope.accountId||value.organization_id!==scope.organizationId||value.service_id!==scope.serviceId||
        !['owner','admin','member'].includes(value.org_role)||!['manager','contributor','reader'].includes(value.service_role)||
        typeof value.synthetic_enabled!=='boolean'||!boolPermissions(value.permissions)||
        (!value.synthetic_enabled&&clinicalKeys.some(k=>value.permissions[k])))throw coded('invalid_response');
    return Object.freeze({orgRole:value.org_role,serviceRole:value.service_role,synthetic:value.synthetic_enabled,permissions:Object.freeze({...value.permissions})});
}
function safeSharedLots(rows,after=null){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    let previous=after?.toLowerCase()??null;
    return rows.map(r=>{
        if(!r||!isUuid(r.id)||(previous!==null&&r.id.toLowerCase()<=previous)||!isUuid(r.created_by)||
            typeof r.name!=='string'||!r.name.trim()||Array.from(r.name).length>150||
            typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at))||
            !Number.isSafeInteger(r.revision)||r.revision<1)throw coded('invalid_response');
        const id=r.id.toLowerCase();previous=id;
        return Object.freeze({id,name:r.name,createdBy:r.created_by,createdAt:r.created_at,revision:r.revision});
    });
}
for(const [lang,copy] of Object.entries({fr:{workspaceSafetyInfo:'Connexion requise. Les dossiers personnels restent séparés : aucun transfert automatique ni copie locale professionnelle. Accès selon vos habilitations cliniques. Pour les présentations, utilisez uniquement des dossiers fictifs.',ownerMailSent:'Notifications de transfert envoyées. Vérifiez la réception.',ownerMailCheck:'Le transfert est enregistré. Vérifiez les e-mails ou consultez la proposition dans l’application.'},en:{workspaceSafetyInfo:'Connection required. Personal records remain separate: no automatic transfer or local professional copy. Access depends on your clinical permissions. Use only fictional records for demonstrations.',ownerMailSent:'Transfer notifications sent. Check receipt.',ownerMailCheck:'The transfer action is saved. Check email or view the proposal in the app.'},ar:{workspaceSafetyInfo:'الاتصال مطلوب. تبقى السجلات الشخصية منفصلة دون نقل تلقائي أو نسخة مهنية محلية. الوصول حسب الصلاحيات السريرية. استخدم سجلات وهمية فقط للعروض.',ownerMailSent:'تم إرسال إشعارات نقل الملكية. تحقق من الاستلام.',ownerMailCheck:'تم تسجيل إجراء النقل. تحقق من البريد أو راجع العرض في التطبيق.'}}))Object.assign(labels[lang],copy);
for(const lang of ['fr','en','ar'])labels[lang].serviceActivityIntro=labels[lang].activityIntro+' '+labels[lang].workspaceSafetyInfo;
for(const [lang,copy] of Object.entries({fr:{serviceActivityIntro:'Selon vos droits, les chiffres couvrent le service ou votre activité personnelle. Les filtres détaillés s’appliquent au graphique et au tableau quotidien ; le classement couvre toute la période. Les dates sont calculées en UTC.',serviceRankingHelp:'Les totaux incluent les acteurs historiques autorisés. Le classement porte uniquement sur les contributeurs actuellement habilités, sur toute la période. L’absence de première soumission ne signifie pas une absence d’activité.'},en:{serviceActivityIntro:'Depending on your permissions, figures cover the service or your own activity. Detail filters apply to the chart and daily table; ranking covers the entire period. Dates are calculated in UTC.',serviceRankingHelp:'Totals include authorized historical actors. Ranking covers currently authorized contributors only, over the entire period. No first submission does not mean no activity.'},ar:{serviceActivityIntro:'تغطي الأرقام نشاط الخدمة أو نشاطك الشخصي حسب صلاحياتك. تنطبق عوامل التصفية التفصيلية على الرسم والجدول اليومي، ويشمل الترتيب كامل الفترة. تُحسب التواريخ بتوقيت UTC.',serviceRankingHelp:'تشمل المجاميع المشاركين السابقين ضمن النطاق المصرح به. يقتصر الترتيب على المساهمين المصرح لهم حالياً طوال الفترة. عدم وجود إرسال أول لا يعني غياب النشاط.'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{serviceTrend:'Évolution quotidienne',serviceUnfiltered:'Ensemble du périmètre autorisé',serviceFiltered:'Résultats filtrés',serviceRankingPeriod:'Classement sur la période entière, hors filtres détaillés.',serviceNoEvents:'Aucun événement sur cette période et dans ce périmètre.',serviceTrendUnavailable:'Tendances indisponibles. Actualisez pour réessayer.',serviceContributorActivity:'Activité des contributeurs',serviceFilterChoices:'Les choix de lots et d’auteurs proviennent des pages chargées.',serviceOwnActivity:'Activité personnelle'},en:{serviceTrend:'Daily activity trend',serviceUnfiltered:'Entire authorized scope',serviceFiltered:'Filtered results',serviceRankingPeriod:'Ranking for the entire period, without detail filters.',serviceNoEvents:'No events in this period and scope.',serviceTrendUnavailable:'Trends unavailable. Refresh to retry.',serviceContributorActivity:'Contributor activity',serviceFilterChoices:'Lot and actor choices come from loaded pages.',serviceOwnActivity:'Personal activity'},ar:{serviceTrend:'تطور النشاط اليومي',serviceUnfiltered:'كامل النطاق المصرح به',serviceFiltered:'النتائج المصفاة',serviceRankingPeriod:'الترتيب لكامل الفترة دون عوامل التصفية التفصيلية.',serviceNoEvents:'لا أحداث في هذه الفترة وهذا النطاق.',serviceTrendUnavailable:'الاتجاهات غير متاحة. حدّث لإعادة المحاولة.',serviceContributorActivity:'نشاط المساهمين',serviceFilterChoices:'خيارات الدفعات ومنفذي الأحداث من الصفحات المحملة.',serviceOwnActivity:'النشاط الشخصي'}}))Object.assign(labels[lang],copy);
function canReadLots(context){return context?.synthetic===true&&['read_own','read_all','contribute','review'].some(k=>context.permissions[k]===true);}
// Only the selected service, never contribution records. If the lots RPC denies access,
// independently verify the service context so the limited-access screen remains available.
async function readServiceOpening(client,params,after,withLots){
    const contextRead=['collab_service_workspace_context',params];
    if(withLots){
        try{const [context,lots]=await client.rpcReadGroup([contextRead,['collab_list_shared_lots',{...params,after_id:after,page_size:PAGE}]]);return {context,lots,hasLots:true};}
        catch(e){if(e?.code!=='forbidden')throw e;}
    }
    return {context:await client.rpc(...contextRead),lots:null,hasLots:false};
}
// A selected service's aggregate can be fetched alongside its independently authorized context.
// Preserve the limited-rights presentation when only the context is permitted.
async function readMemberActivityOpening(client,params,args){
    const contextRead=['collab_service_workspace_context',params];
    try{const [context,activity]=await client.rpcReadGroup([contextRead,['collab_service_activity',args]]);return {context,activity,hasActivity:true};}
    catch(e){if(e?.code!=='forbidden')throw e;}
    return {context:await client.rpc(...contextRead),activity:null,hasActivity:false};
}
const contributionStates=['draft','submitted','correction','validated','refused','archived'];
const contributionActions=['create','edit','submit','request_correction','validate','refuse','archive'];
const validTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const transferStates=['pending','accepted','partial','refused'];
function transferExact(value,keys){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));}
function safeTransferRows(rows,after,account,canReview){
    if(!Array.isArray(rows)||rows.length>PAGE||!isUuid(account))throw coded('invalid_response');
    let last=after;
    return rows.map(r=>{
        if(!transferExact(r,['id','submitted_by','created_at','item_count','source_kind','source_author','status'])||![r.id,r.submitted_by].every(isUuid)||(last&&r.id.toLowerCase()<=last)||!validTime(r.created_at)||!Number.isInteger(r.item_count)||r.item_count<1||r.item_count>25||r.source_kind!=='personal_local'||r.source_author!=='unverified'||!transferStates.includes(r.status)||(!canReview&&r.submitted_by.toLowerCase()!==account))throw coded('invalid_response');
        last=r.id.toLowerCase();return Object.freeze({id:last,submitter:r.submitted_by.toLowerCase(),createdAt:r.created_at,count:r.item_count,status:r.status});
    });
}
function safeTransferItems(items,row,shape){
    if(!Array.isArray(items)||items.length!==row.count||typeof shape!=='function')throw coded('invalid_response');
    const visits=new Set();
    return items.map((r,i)=>{
        if(!transferExact(r,['ordinal','subject_id','visit_id','observation'])||r.ordinal!==i+1||![r.subject_id,r.visit_id].every(isUuid)||visits.has(r.visit_id.toLowerCase())||!shape(r.observation))throw coded('invalid_response');
        visits.add(r.visit_id.toLowerCase());return Object.freeze({ordinal:r.ordinal,subject:r.subject_id,visit:r.visit_id,observation:Object.freeze({...r.observation})});
    });
}
function safeTransferReceipt(value,row){
    if(value===null){if(row.status!=='pending')throw coded('revision_conflict');return null;}
    if(!transferExact(value,['id','status','submitted_by','reviewer_id','source_author','reason','created_at','item_count','accepted'])||value.id!==row.id||value.submitted_by!==row.submitter||!isUuid(value.reviewer_id)||value.reviewer_id===row.submitter||value.source_author!=='unverified'||typeof value.reason!=='string'||!value.reason.trim()||value.reason.length>500||!validTime(value.created_at)||value.item_count!==row.count||!['accepted','partial','refused'].includes(value.status)||!Array.isArray(value.accepted)||value.accepted.length>row.count)throw coded('invalid_response');
    if(value.status!==row.status)throw coded('revision_conflict');
    const expected=value.accepted.length===0?'refused':value.accepted.length===row.count?'accepted':'partial';
    if(value.status!==expected)throw coded('invalid_response');
    let last=0;const ids=new Set();
    const accepted=value.accepted.map(a=>{
        if(!transferExact(a,['ordinal','contribution_id'])||!Number.isInteger(a.ordinal)||a.ordinal<=last||a.ordinal>row.count||!isUuid(a.contribution_id)||ids.has(a.contribution_id))throw coded('invalid_response');
        last=a.ordinal;ids.add(a.contribution_id);return Object.freeze({ordinal:a.ordinal,contribution:a.contribution_id});
    });
    return Object.freeze({reviewer:value.reviewer_id,reason:value.reason,createdAt:value.created_at,accepted:Object.freeze(accepted)});
}
function activityPeriod(preset,now=new Date()){
    const today=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())),from=new Date(today);
    if(preset==='week')from.setUTCDate(today.getUTCDate()-(today.getUTCDay()+6)%7);
    else if(preset==='month')from.setUTCDate(1);
    else if(preset==='quarter'){from.setUTCDate(1);from.setUTCMonth(Math.floor(today.getUTCMonth()/3)*3);}
    else if(preset!=='day')throw coded('invalid_input');
    return {from:from.toISOString().slice(0,10),to:today.toISOString().slice(0,10)};
}
// Rolling, inclusive UTC calendar dates, not calendar week/month presets.
function notificationFromDate(days,now=new Date()){
    if(![1,7,30].includes(days)||!(now instanceof Date)||!Number.isFinite(now.getTime()))throw coded('invalid_input');
    const from=new Date(now.getTime());from.setUTCDate(from.getUTCDate()-(days-1));
    return from.toISOString().slice(0,10);
}
function activityBounds(from,to){
    const valid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v&&v.slice(0,4)!=='0000';
    if(!valid(from)||!valid(to))throw coded('invalid_input');
    const start=Date.parse(from+'T00:00:00Z'),end=Date.parse(to+'T00:00:00Z')+86400000;
    if(end<=start||end-start>366*86400000)throw coded('invalid_input');
    const exclusive=new Date(end).toISOString().slice(0,10);if(!valid(exclusive))throw coded('invalid_input');
    return {from_date:from,to_date:exclusive};
}
function safeActivity(value,params,account,group){
    const numeric=['eligible','zero','first_submissions','submissions','validations','refusals','correction_requests'],validCount=n=>Number.isSafeInteger(n)&&n>=0;
    if(!transferExact(value,['scope','from_date','to_date','timezone',...numeric,'rows'])||value.scope!==(group?'service':'self')||value.from_date!==params.from_date||value.to_date!==params.to_date||value.timezone!=='UTC'||!numeric.every(k=>validCount(value[k]))||value.zero>value.eligible||value.first_submissions>value.submissions||!Array.isArray(value.rows)||value.rows.length>params.page_size||value.rows.length>Math.max(0,value.eligible-params.page_offset)||(!group&&value.eligible>1))throw coded('invalid_response');
    const seen=new Set();let prior=null;
    const rows=value.rows.map(r=>{
        if(!transferExact(r,['user_id','display_name','first_submissions','submissions'])||!isUuid(r.user_id)||seen.has(r.user_id)||(!group&&r.user_id!==account)||(r.display_name!==null&&(typeof r.display_name!=='string'||r.display_name.length>300))||!validCount(r.first_submissions)||!validCount(r.submissions)||r.first_submissions>r.submissions||r.first_submissions>value.first_submissions||r.submissions>value.submissions||(prior&&(r.first_submissions>prior.first_submissions||r.first_submissions===prior.first_submissions&&r.user_id<=prior.user_id)))throw coded('invalid_response');
        seen.add(r.user_id);prior=r;return Object.freeze({...r});
    });
    return Object.freeze({...value,rows:Object.freeze(rows)});
}

function safeActivityDetail(value,params,account,group){
    const keys=['first_submissions','submissions','validations','refusals','correction_requests'],fields=['organization_id','service_id','account_id','scope','from_date','to_date','timezone','target_lot','target_member','current_status','event_action','metrics','days'];
    const count=n=>Number.isSafeInteger(n)&&n>=0,valid=m=>keys.every(k=>count(m[k]))&&m.first_submissions<=m.submissions;
    if(!transferExact(value,fields)||value.organization_id!==params.target_org||value.service_id!==params.target_service||value.account_id!==account||value.scope!==(group?'service':'self')||value.timezone!=='UTC'||!['from_date','to_date','target_lot','target_member','current_status','event_action'].every(k=>value[k]===params[k])||!transferExact(value.metrics,keys)||!valid(value.metrics)||!Array.isArray(value.days))throw coded('invalid_response');
    const n=(Date.parse(params.to_date)-Date.parse(params.from_date))/86400000;
    if(!Number.isInteger(n)||n<1||n>366||value.days.length!==n)throw coded('invalid_response');
    const total=Object.fromEntries(keys.map(k=>[k,0]));
    const days=value.days.map((d,i)=>{
        const date=new Date(Date.parse(params.from_date)+i*86400000).toISOString().slice(0,10);
        if(!transferExact(d,['day',...keys])||d.day!==date||!valid(d))throw coded('invalid_response');
        for(const k of keys){total[k]+=d[k];if(!count(total[k]))throw coded('invalid_response');}
        return Object.freeze({...d});
    });
    if(keys.some(k=>total[k]!==value.metrics[k]))throw coded('invalid_response');
    return Object.freeze({...value,metrics:Object.freeze({...value.metrics}),days:Object.freeze(days)});
}
const orgActivityMetrics=Object.freeze(['first_submissions','submissions','validations','refusals','correction_requests']);
function organizationActivitySummary(rows){
    if(!Array.isArray(rows)||rows.length>PAGE)throw coded('invalid_response');
    const totals=Object.fromEntries(orgActivityMetrics.map(k=>[k,0])),seen=new Set();let accessible=0;
    for(const row of rows){
        if(!row||!isUuid(row.service)||seen.has(row.service)||!(row.metrics===null||transferExact(row.metrics,orgActivityMetrics)))throw coded('invalid_response');
        seen.add(row.service);
        if(row.metrics===null)continue;
        accessible++;
        for(const k of orgActivityMetrics){const n=row.metrics[k];if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(totals[k]+n))throw coded('invalid_response');totals[k]+=n;}
        if(row.metrics.first_submissions>row.metrics.submissions)throw coded('invalid_response');
    }
    return Object.freeze({accessible,total:rows.length,metrics:Object.freeze(totals)});
}

const overviewMetricKeys=Object.freeze([...orgActivityMetrics,'contributions','submitted','correction','validated','refused','archived','lots','pending_transfers']);
function safeOrganizationOverview(value,params,account,services){
    const count=n=>Number.isSafeInteger(n)&&n>=0;
    const metric=m=>{
        if(!transferExact(m,overviewMetricKeys)||!overviewMetricKeys.every(k=>count(m[k]))||m.first_submissions>m.submissions||['submitted','correction','validated','refused','archived'].reduce((n,k)=>n+m[k],0)!==m.contributions)throw coded('invalid_response');
        return Object.freeze({...m});
    };
    if(!transferExact(value,['organization_id','account_id','from_date','to_date','timezone','total_services','accessible_services','active_members','pending_invitations','metrics','eligible_people','zero_people','rows'])||value.organization_id!==params.target_org||value.account_id!==account||value.from_date!==params.from_date||value.to_date!==params.to_date||value.timezone!=='UTC'||!['total_services','accessible_services','active_members','pending_invitations'].every(k=>count(value[k]))||value.accessible_services>value.total_services||!Array.isArray(value.rows)||value.rows.length>params.page_size||value.rows.length!==services.length||value.rows.length>value.total_services)throw coded('invalid_response');
    if(value.accessible_services===0){if(value.metrics!==null||value.eligible_people!==null||value.zero_people!==null)throw coded('invalid_response');}
    else if(!count(value.eligible_people)||!count(value.zero_people)||value.zero_people>value.eligible_people||value.eligible_people>value.active_members)throw coded('invalid_response');
    const totals=value.metrics===null?null:metric(value.metrics),pageTotals=Object.fromEntries(overviewMetricKeys.map(k=>[k,0]));
    let accessible=0,last=params.after_id;
    const rows=value.rows.map((row,i)=>{
        if(!transferExact(row,['service','metrics'])||!isUuid(row.service)||row.service!==services[i].id||(last&&row.service<=last))throw coded('invalid_response');
        last=row.service;
        if(row.metrics===null)return Object.freeze({...row});
        if(!services[i].role||!totals)throw coded('invalid_response');
        const m=metric(row.metrics);accessible++;
        for(const k of overviewMetricKeys){pageTotals[k]+=m[k];if(!Number.isSafeInteger(pageTotals[k])||pageTotals[k]>totals[k])throw coded('invalid_response');}
        return Object.freeze({service:row.service,metrics:m});
    });
    if(accessible>value.accessible_services||(rows.length===value.total_services&&(accessible!==value.accessible_services||(totals&&overviewMetricKeys.some(k=>pageTotals[k]!==totals[k])))))throw coded('invalid_response');
    return Object.freeze({...value,metrics:totals,rows:Object.freeze(rows)});
}
const platformMetricKeys=Object.freeze(['accounts','confirmed_accounts','organizations','verified','unverified','suspended','services','pending_invitations','quota_overrides','application_relation_bytes']);
function safePlatformOverview(value,account){
    if(!transferExact(value,['account_id',...platformMetricKeys])||value.account_id!==account||!platformMetricKeys.every(k=>Number.isSafeInteger(value[k])&&value[k]>=0)||value.confirmed_accounts>value.accounts||value.verified+value.unverified+value.suspended!==value.organizations)throw coded('invalid_response');
    return Object.freeze({...value});
}
function safeContributions(rows,after=null,shape){
    if(!Array.isArray(rows)||rows.length>PAGE||typeof shape!=='function')throw coded('invalid_response');
    let last=after;
    return rows.map(r=>{
        if(!r||![r.id,r.subject_id,r.visit_id,r.created_by].every(isUuid)||(last&&r.id.toLowerCase()<=last)||!validTime(r.created_at)||!validTime(r.updated_at)||!Number.isSafeInteger(r.revision)||r.revision<1||!contributionStates.includes(r.status)||!shape(r.observation))throw coded('invalid_response');
        last=r.id.toLowerCase();return Object.freeze({id:last,subject:r.subject_id.toLowerCase(),visit:r.visit_id.toLowerCase(),author:r.created_by.toLowerCase(),createdAt:r.created_at,updatedAt:r.updated_at,revision:r.revision,status:r.status,observation:Object.freeze({...r.observation})});
    });
}
function safeContributionHistory(rows,after,shape){
    if(!Array.isArray(rows)||rows.length>PAGE||!Number.isSafeInteger(after)||after<0||typeof shape!=='function')throw coded('invalid_response');
    let last=after;
    return rows.map(r=>{
        if(!r||!Number.isSafeInteger(r.revision)||r.revision!==last+1||!contributionActions.includes(r.action)||!contributionStates.includes(r.status)||!isUuid(r.actor_id)||!validTime(r.created_at)||(r.reason!==null&&(typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>500))||(['create','edit'].includes(r.action)?!shape(r.observation):r.observation!==null))throw coded('invalid_response');
        last=r.revision;return Object.freeze({revision:r.revision,action:r.action,status:r.status,actor:r.actor_id,createdAt:r.created_at,reason:r.reason,observation:r.observation===null?null:Object.freeze({...r.observation})});
    });
}
function contributionControls(ctx,actor,row){
    if(!ctx?.synthetic||!ctx.permissions||!row)return [];
    const p=ctx.permissions,own=row.author===actor;
    if(own&&p.contribute&&['draft','correction'].includes(row.status))return ['edit','submit'];
    if(!own&&p.review&&p.read_all){
        if(row.status==='submitted')return ['request_correction','validate','refuse'];
        if(['validated','refused'].includes(row.status))return ['archive'];
    }
    return [];
}
function boundedFetch(fetcher,timeoutMs=20000){
    return async(input,init={})=>{
        const url=new URL(typeof input==='string'?input:input.url);
        if(url.origin!==ORIGIN||!(/^\/auth\/v1\//.test(url.pathname)||/^\/rest\/v1\/rpc\/(?:[a-z_]+|collab_member_edit_assignment_page_v2|collab_apply_member_edit_v2)$/.test(url.pathname)))throw coded('forbidden_endpoint');
        const signal=init.signal??(typeof input==='object'?input.signal:null);
        if(signal&&typeof AbortSignal.any==='function'&&typeof AbortSignal.timeout==='function'){
            const combined=AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]);
            return fetcher(input,{...init,signal:combined,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
        }
        const controller=new AbortController(),abort=()=>controller.abort();
        if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
        const timer=setTimeout(abort,timeoutMs);
        try{return await fetcher(input,{...init,signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});}
        finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
    };
}
// Retain the same request key on ambiguous failures within this live account session.
class RequestKeys{
    #pending=new Map();
    get(scope,payload){
        const signature=JSON.stringify(payload),previous=this.#pending.get(scope);
        if(previous&&previous.signature!==signature)throw coded('pending_request');
        if(previous)return previous.key;
        const key=crypto.randomUUID();this.#pending.set(scope,{signature,key});return key;
    }
    complete(scope){this.#pending.delete(scope);}
    clear(){this.#pending.clear();}
}
// A single unconfirmed clinical write lives in memory only. Never replace its payload,
 // destination or request UUID after a lost response.
class PendingTransferWrite{
    #item=null;
    get active(){return this.#item!==null;}
    begin(scope,lot,name,payload,count){
        if(this.#item)throw coded('pending_request');
        if(!scope||![scope.accountId,scope.organizationId,scope.serviceId,lot,payload?.request_key].every(isUuid)||payload.target_org!==scope.organizationId||payload.target_service!==scope.serviceId||payload.target_lot!==lot||!Number.isInteger(count)||count<1||count>25)throw coded('forbidden');
        const p=JSON.parse(JSON.stringify(payload));
        if(name==='collab_submit_personal_transfer'){
            if(!Array.isArray(p.items)||p.items.length!==count)throw coded('invalid_input');
            for(const item of p.items){Object.freeze(item.observation);Object.freeze(item);}Object.freeze(p.items);
        }else if(name==='collab_review_personal_transfer'){
            if(!isUuid(p.target_transfer)||!Array.isArray(p.accepted_ordinals)||p.accepted_ordinals.length>count||new Set(p.accepted_ordinals).size!==p.accepted_ordinals.length||!p.accepted_ordinals.every(n=>Number.isInteger(n)&&n>=1&&n<=count)||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>500)throw coded('invalid_input');
            Object.freeze(p.accepted_ordinals);
        }else throw coded('invalid_input');
        this.#item=Object.freeze({account:scope.accountId,org:scope.organizationId,service:scope.serviceId,lot,name,count,payload:Object.freeze(p)});return this.#item;
    }
    forScope(scope,lot){
        const x=this.#item;
        if(!x||!scope||x.account!==scope.accountId||x.org!==scope.organizationId||x.service!==scope.serviceId||x.lot!==lot)throw coded('forbidden');
        return x;
    }
    restore(scope,lot,item,validate){
        if(this.#item)throw coded('pending_request');
        if(typeof validate!=='function'||!['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item?.name))throw coded('invalid_input');
        this.#item=validate(scope,lot,item);return this.#item;
    }
    accept(item,out){
        if(item!==this.#item||!out||!isUuid(out.id))throw coded('invalid_response');
        if(item.name==='collab_submit_personal_transfer'){
            if(out.status!=='pending'||out.item_count!==item.count)throw coded('invalid_response');
        }else{
            const n=item.payload.accepted_ordinals.length;
            if(out.id!==item.payload.target_transfer||out.accepted_count!==n||out.refused_count!==item.count-n||out.status!==(n===0?'refused':n===item.count?'accepted':'partial'))throw coded('invalid_response');
        }
        this.clear();return out;
    }
    clear(){this.#item=null;}
}
const isCreationWrite=(name,payload)=>name==='collab_create_shared_contribution'||(name==='collab_write_evidenced_observation'||name==='collab_write_fenton_observation')&&payload?.target_contribution===null;
const recoverableClinicalWrite=name=>['collab_create_shared_contribution','collab_write_evidenced_observation'].includes(name);
// Short-lived, tab-only ciphertext. Never persist the key or plaintext.
const durableLabels={"fr":{"durableEnable":"Activer la reprise durable dans ce lot","durableEnabled":"Reprise durable activée pour ce lot et cette session.","durablePending":"Une opération locale chiffrée attend confirmation.","durableUnavailable":"Stockage de reprise durable indisponible. Ne comptez pas sur une reprise après fermeture.","durableHelp":"Choisissez une phrase secrète distincte du compte. Les opérations compatibles seront chiffrées avant envoi. La phrase n’est pas enregistrée. Après reconnexion, retrouvez ce même lot et saisissez-la pour vérifier puis rejouer explicitement la requête. Les autres transitions et restaurations ne sont pas encore couvertes.","durablePassword":"Phrase secrète de reprise (12 caractères minimum)","durableConfirm":"Confirmer la phrase secrète de reprise","durableRecover":"Déverrouiller la reprise","durableDiscard":"Abandonner la copie locale","durableDiscardConfirm":"La requête a pu réussir. Vérifiez l’historique du service avant d’abandonner cette copie. Cette action ne supprime aucune donnée du serveur. Confirmer ?","durableDiscarded":"Copie locale abandonnée. Vérifiez l’état distant.","durableCleanup":"Écriture confirmée, mais nettoyage de la copie locale non confirmé. Reprenez ou contrôlez la copie avant une nouvelle opération."},"en":{"durableEnable":"Enable durable recovery for this lot","durableEnabled":"Durable recovery enabled for this lot and session.","durablePending":"An encrypted local operation awaits confirmation.","durableUnavailable":"Durable recovery storage unavailable. Do not rely on recovery after closing the browser.","durableHelp":"Choose a passphrase separate from your account. Supported operations are encrypted before submission. The passphrase is not stored. After sign-in, return to the same lot and enter it to verify and explicitly replay the request. Other transitions and restores are not yet covered.","durablePassword":"Recovery passphrase (at least 12 characters)","durableConfirm":"Confirm recovery passphrase","durableRecover":"Unlock recovery","durableDiscard":"Discard local copy","durableDiscardConfirm":"The request may have succeeded. Check the service history before discarding this copy. This does not delete server data. Confirm?","durableDiscarded":"Local copy discarded. Check remote state.","durableCleanup":"Write confirmed but local copy cleanup is unconfirmed. Recover or check the copy before another operation."},"ar":{"durableEnable":"تفعيل الاستعادة الدائمة لهذه الدفعة","durableEnabled":"تم تفعيل الاستعادة الدائمة لهذه الدفعة والجلسة.","durablePending":"عملية محلية مشفرة بانتظار التأكيد.","durableUnavailable":"تخزين الاستعادة الدائمة غير متاح. لا تعتمد على الاستعادة بعد إغلاق المتصفح.","durableHelp":"اختر عبارة مرور مختلفة عن حسابك. تُشفّر العمليات المدعومة قبل إرسالها. لا تُحفظ العبارة. بعد تسجيل الدخول، عد إلى الدفعة نفسها وأدخلها للتحقق وإعادة الطلب صراحة. لا تشمل باقي الانتقالات والاستعادة بعد.","durablePassword":"عبارة مرور الاستعادة (12 حرفًا على الأقل)","durableConfirm":"تأكيد عبارة مرور الاستعادة","durableRecover":"فتح الاستعادة","durableDiscard":"التخلي عن النسخة المحلية","durableDiscardConfirm":"ربما نجح الطلب. تحقق من سجل الخدمة قبل التخلي عن النسخة. لا يحذف ذلك بيانات الخادم. تأكيد؟","durableDiscarded":"تم التخلي عن النسخة المحلية. تحقق من الحالة البعيدة.","durableCleanup":"تم تأكيد الكتابة ولكن لم يتأكد تنظيف النسخة المحلية. تحقق من النسخة قبل عملية أخرى."}};
for(const lang of Object.keys(durableLabels))Object.assign(labels[lang],durableLabels[lang]);
const restoreReceiptLabels={"fr":{"backupReceipts":"Mes reçus de restauration","backupReceiptCheck":"Consulter le reçu de cette requête","backupReceiptAbsent":"Aucun reçu trouvé pour l’instant. Cela ne prouve pas que la requête a échoué."},"en":{"backupReceipts":"My restore receipts","backupReceiptCheck":"Check this request's receipt","backupReceiptAbsent":"No receipt found yet. This does not prove the request failed."},"ar":{"backupReceipts":"إيصالات الاستعادة الخاصة بي","backupReceiptCheck":"التحقق من إيصال هذا الطلب","backupReceiptAbsent":"لم يُعثر على إيصال بعد. لا يثبت ذلك فشل الطلب."}};
for(const lang of Object.keys(restoreReceiptLabels))Object.assign(labels[lang],restoreReceiptLabels[lang]);
for(const [lang,copy] of Object.entries({
    fr:{receiptEmpty:'Vos reçus de restauration apparaîtront ici après une restauration.',receiptRangePartial:'Affichage de {from} à {to} · suite disponible',receiptLoadFailed:'Impossible de consulter les reçus. Actualisez pour réessayer.'},
    en:{receiptEmpty:'Your restore receipts will appear here after a restore.',receiptRangePartial:'Showing {from} to {to} · more available',receiptLoadFailed:'Could not load receipts. Refresh to try again.'},
    ar:{receiptEmpty:'ستظهر إيصالات الاستعادة هنا بعد إجراء الاستعادة.',receiptRangePartial:'عرض {from} إلى {to} · توجد نتائج أخرى',receiptLoadFailed:'تعذر تحميل الإيصالات. حدّث للمحاولة مرة أخرى.'}
}))Object.assign(labels[lang],copy);
class SessionCreationRecovery{
    #sealed=null;
    #timer=null;
    #generation=0;
    #scope(scope,lot){return JSON.stringify([scope.accountId,scope.organizationId,scope.serviceId,lot]);}
    #live(){if(this.#sealed&&Date.now()>=this.#sealed.expires)this.clear();return this.#sealed;}
    forAccount(account){return !!this.#live()&&this.#sealed.account===account;}
    matches(scope,lot){return !!scope&&this.forAccount(scope.accountId)&&this.#sealed.scope===this.#scope(scope,lot);}
    matchesItem(scope,lot,item){return this.matches(scope,lot)&&this.#sealed.request===item?.payload?.request_key&&this.#sealed.name===item?.name;}
    discardOtherAccount(account){if(account&&this.#live()&&this.#sealed.account!==account)this.clear();}
    async seal(scope,lot,item,validate){
        const checked=validate(scope,lot,item);
        if(this.#live()&&!this.matchesItem(scope,lot,checked))throw coded('pending_request');
        const generation=++this.#generation;
        const aad=this.#scope(scope,lot),bytes=new TextEncoder().encode(JSON.stringify(checked));
        if(bytes.byteLength>196608){bytes.fill(0);throw coded('invalid_input');}
        const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
        let ciphertext;
        try{ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(aad)},key,bytes);}finally{bytes.fill(0);}
        if(generation!==this.#generation)throw coded('forbidden');
        clearTimeout(this.#timer);
        this.#sealed={key,iv,ciphertext,account:scope.accountId,scope:aad,request:checked.payload.request_key,name:checked.name,expires:Date.now()+30*60*1000};
        this.#timer=setTimeout(()=>this.clear(),30*60*1000);this.#timer?.unref?.();
    }
    async open(scope,lot,validate){
        if(!this.matches(scope,lot))throw coded('forbidden');
        const sealed=this.#sealed;
        const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.iv,additionalData:new TextEncoder().encode(sealed.scope)},sealed.key,sealed.ciphertext));
        try{
            if(this.#live()!==sealed||!this.matches(scope,lot))throw coded('forbidden');
            return validate(scope,lot,JSON.parse(new TextDecoder().decode(plain)));
        }finally{plain.fill(0);}
    }
    clear(){this.#generation++;clearTimeout(this.#timer);this.#timer=null;this.#sealed=null;}
}
class PendingClinicalWrite{
    #item=null;
    get active(){return this.#item!==null;}
    begin(scope,lot,name,args){
        if(!scope||!isUuid(scope.accountId)||!isUuid(scope.organizationId)||!isUuid(scope.serviceId)||!isUuid(lot)||
           args.target_org!==scope.organizationId||args.target_service!==scope.serviceId||
           !['collab_create_shared_contribution','collab_change_shared_contribution','collab_write_evidenced_observation','collab_write_fenton_observation'].includes(name)||
           (name!=='collab_change_shared_contribution'&&args.target_lot!==lot))throw coded('forbidden');
        if(this.#item)throw coded('pending_request');
        const payload=JSON.parse(JSON.stringify(args));
        if(Object.hasOwn(payload,'request_key'))throw coded('invalid_input');
        if(payload.observation)Object.freeze(payload.observation);
        if(payload.new_observation)Object.freeze(payload.new_observation);
        payload.request_key=crypto.randomUUID();
        this.#item=Object.freeze({account:scope.accountId,org:scope.organizationId,service:scope.serviceId,lot,name,payload:Object.freeze(payload)});
        return this.#item;
    }
    forScope(scope,lot){
        const x=this.#item;
        if(!x||!scope||x.account!==scope.accountId||x.org!==scope.organizationId||x.service!==scope.serviceId||x.lot!==lot)throw coded('forbidden');
        return x;
    }
    restore(scope,lot,item,validate){
        if(this.#item)throw coded('pending_request');
        if(typeof validate!=='function')throw coded('invalid_input');
        this.#item=validate(scope,lot,item);
        return this.#item;
    }
    accept(item,out){
        if(item!==this.#item||!out||!isUuid(out.id)||!Number.isSafeInteger(out.revision)||out.revision<1||!contributionStates.includes(out.status))throw coded('invalid_response');
        const a=item.payload;
        if(item.name==='collab_write_evidenced_observation'&&(out.evidence_digest!==a.evidence_digest||out.verification!=='client_unverified'))throw coded('invalid_response');
        if(item.name==='collab_write_fenton_observation'&&(out.verification!=='client_unverified'||out.attested_by_server!==false||out.recalculate_locally!==false||out.reference_family!=='FENTON2025'))throw coded('invalid_response');
        if(isCreationWrite(item.name,a)){
            if(out.revision!==1||out.status!=='draft')throw coded('invalid_response');
        }else if(item.name==='collab_write_evidenced_observation'||item.name==='collab_write_fenton_observation'){
            if(out.id!==a.target_contribution||out.revision!==a.expected_revision+1||!['draft','correction'].includes(out.status))throw coded('invalid_response');
        }else{
            const expected={submit:'submitted',request_correction:'correction',validate:'validated',refuse:'refused',archive:'archived'}[a.operation];
            if(out.id!==a.target_contribution||out.revision!==a.expected_revision+1||(a.operation==='edit'?!['draft','correction'].includes(out.status):out.status!==expected))throw coded('invalid_response');
        }
        this.clear();return out;
    }
    clear(){this.#item=null;}
}

function queueReviewOperation(item){
    return item?.name==='collab_review_personal_transfer'||item?.name==='collab_change_shared_contribution'&&!['edit','submit'].includes(item.payload.operation);
}
function queueOperationAllowed(ctx,item){
    return ctx?.synthetic===true&&(queueReviewOperation(item)?ctx.permissions.review&&ctx.permissions.read_all:ctx.permissions.contribute&&ctx.permissions.read_own)===true;
}
function uuidPredecessor(id){
    if(!isUuid(id))throw coded('invalid_input');
    const value=BigInt('0x'+id.replace(/-/g,''));
    if(value===0n)return null;
    const h=(value-1n).toString(16).padStart(32,'0');
    return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
async function checkQueuedLot(client,scope,lot,item,shape,current){
    if(item.name!=='collab_change_shared_contribution')return true;
    if(!current()||!isUuid(lot)||!isUuid(item.payload?.target_contribution))return false;
    const target=item.payload.target_contribution.toLowerCase(),after=uuidPredecessor(target);
    const rows=safeContributions(await client.rpc('collab_list_shared_contributions',{
        target_org:scope.organizationId,target_service:scope.serviceId,target_lot:lot,after_id:after,page_size:1
    }),after,shape);
    if(rows.length>1)throw coded('invalid_response');
    return current()&&rows.length===1&&rows[0].id===target;
}
function verifyQueuedReply(scope,lot,item,out,validate){
    const pending=['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item.name)?new PendingTransferWrite():new PendingClinicalWrite();
    const exact=pending.restore(scope,lot,item,validate);
    pending.accept(exact,out);return true;
}

// A confirmed mutation is never reported as failed because its read-back fails.
async function confirmedWriteRefresh(refresh,current){
    if(!current())return 'scope_changed';
    try{await refresh();return current()?'fresh':'scope_changed';}
    catch(e){return !current()||['forbidden','mfa_required','unverified_session','invalid_factor'].includes(e?.code)?'scope_changed':'refresh_required';}
}
// Informational only: never reject a password based on its estimated strength.
function accountPasswordStrength(value){
    if(typeof value!=='string'||value.length===0)return 0;
    const lower=value.toLowerCase(),unique=new Set(lower).size;
    const repeated=lower.length%2===0&&lower.slice(0,lower.length/2)===lower.slice(lower.length/2);
    const sequence=['01234567890123456789','98765432109876543210','abcdefghijklmnopqrstuvwxyz','zyxwvutsrqponmlkjihgfedcba','qwertyuiopasdfghjklzxcvbnm'].some(x=>x.includes(lower));
    if(value.length<8||unique<=3||repeated||sequence||/^(password|motdepasse|azerty|qwerty|admin|welcome|zscore|bonjour|letmein)[0-9!._-]*$/i.test(value))return 1;
    if(/^\p{N}+$/u.test(value))return value.length>=12&&unique>=6?2:1;
    const groups=[/\p{Ll}/u,/\p{Lu}/u,/\p{N}/u,/[^\p{L}\p{N}]/u].filter(r=>r.test(value)).length;
    if(value.length>=16&&unique>=10||value.length>=12&&unique>=8&&groups>=3)return 3;
    return value.length>=10&&unique>=5||value.length>=8&&unique>=6&&groups>=2?2:1;
}
for(const [lang,copy] of Object.entries({"fr":{"optionalMfa":"Configurer la double authentification (facultatif)","optionalMfaHelp":"La double authentification est facultative. Vous pouvez utiliser votre espace sans l’activer. Si vous l’activez, votre code sera demandé à la connexion."},"en":{"optionalMfa":"Set up two-factor authentication (optional)","optionalMfaHelp":"Two-factor authentication is optional. You can use your workspace without it. If enabled, your code will be requested at sign-in."},"ar":{"optionalMfa":"إعداد المصادقة الثنائية (اختياري)","optionalMfaHelp":"المصادقة الثنائية اختيارية. يمكنك استخدام مساحة العمل دون تفعيلها. إذا فعلتها فسيُطلب رمزك عند تسجيل الدخول."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{myInvitations:'Mes invitations'},en:{myInvitations:'My invitations'},ar:{myInvitations:'دعواتي'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{dashboardAccount:'Compte connecté',dashboardNoOrg:'Aucune organisation pour le moment.',dashboardOrgHelp:'Créez une organisation ou rejoignez-en une avec une invitation.',dashboardOpenOrg:'Ouvrir',dashboardSelectedOrg:'Sélectionnée',dashboardCreateService:'Nouveau service',dashboardNoService:'Aucun service pour le moment.',dashboardInviteCode:'Saisir un code d’invitation',dashboardNoInvite:'Aucune invitation en attente.',dashboardCheckInvite:'Actualisez pour vérifier vos invitations.',dashboardOrgNav:'Gestion de l’organisation',dashboardProfile:'Compte et accès'},en:{dashboardAccount:'Signed-in account',dashboardNoOrg:'No organizations yet.',dashboardOrgHelp:'Create an organization or join one with an invitation.',dashboardOpenOrg:'Open',dashboardSelectedOrg:'Selected',dashboardCreateService:'New service',dashboardNoService:'No services yet.',dashboardInviteCode:'Enter an invitation code',dashboardNoInvite:'No pending invitations.',dashboardCheckInvite:'Refresh to check your invitations.',dashboardOrgNav:'Organization management',dashboardProfile:'Account and access'},ar:{dashboardAccount:'الحساب المتصل',dashboardNoOrg:'لا توجد مؤسسات حاليًا.',dashboardOrgHelp:'أنشئ مؤسسة أو انضم إلى مؤسسة بدعوة.',dashboardOpenOrg:'فتح',dashboardSelectedOrg:'محددة',dashboardCreateService:'خدمة جديدة',dashboardNoService:'لا توجد خدمات حاليًا.',dashboardInviteCode:'إدخال رمز دعوة',dashboardNoInvite:'لا توجد دعوات معلقة.',dashboardCheckInvite:'حدّث للتحقق من دعواتك.',dashboardOrgNav:'إدارة المؤسسة',dashboardProfile:'الحساب والوصول'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"chooseOrg":"Choisissez une organisation","chooseOrgHelp":"Sélectionnez une organisation pour accéder à ses services.","showOrgList":"Organisations","hideOrgList":"Replier la liste","tabActivity":"Activité","tabMembers":"Membres","tabInvites":"Invitations métier","tabSettings":"Paramètres & transfert","orgInformation":"Informations de l’organisation","firstService":"Créer un premier service","serviceHelp":"Créez un service pour commencer à collaborer.","pendingInviteGuard":"Terminez ou abandonnez l’invitation en cours avant de changer d’organisation.","noTransfer":"Aucun transfert en cours.","noMembers":"Aucun membre à afficher.","selectPeriod":"Sélectionnez une période pour afficher l’activité."},"en":{"chooseOrg":"Choose an organization","chooseOrgHelp":"Select an organization to access its services.","showOrgList":"Organizations","hideOrgList":"Collapse list","tabActivity":"Activity","tabMembers":"Members","tabInvites":"Team invitations","tabSettings":"Settings & transfer","orgInformation":"Organization information","firstService":"Create your first service","serviceHelp":"Create a service to start collaborating.","pendingInviteGuard":"Finish or abandon the pending invitation before switching organizations.","noTransfer":"No pending transfer.","noMembers":"No members to display.","selectPeriod":"Select a period to display activity."},"ar":{"chooseOrg":"اختر مؤسسة","chooseOrgHelp":"اختر مؤسسة للوصول إلى خدماتها.","showOrgList":"المؤسسات","hideOrgList":"طي القائمة","tabActivity":"النشاط","tabMembers":"الأعضاء","tabInvites":"دعوات الفريق","tabSettings":"الإعدادات ونقل الملكية","orgInformation":"معلومات المؤسسة","firstService":"إنشاء أول خدمة","serviceHelp":"أنشئ خدمة لبدء التعاون.","pendingInviteGuard":"أكمل الدعوة المعلقة أو ألغها قبل تغيير المؤسسة.","noTransfer":"لا يوجد نقل ملكية معلق.","noMembers":"لا يوجد أعضاء للعرض.","selectPeriod":"حدد فترة لعرض النشاط."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{notLoadedYet:'Données non chargées. Actualisez pour réessayer.',restoringSession:'Restauration de votre session…',loadingSection:'Chargement…'},en:{notLoadedYet:'Data not loaded. Refresh to try again.',restoringSession:'Restoring your session…',loadingSection:'Loading…'},ar:{notLoadedYet:'لم تُحمّل البيانات. حدّث الصفحة لإعادة المحاولة.',restoringSession:'جارٍ استعادة جلستك…',loadingSection:'جارٍ التحميل…'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{orgsAndInvitations:'Mes organisations',treeCollapse:'Replier',treeExpand:'Déplier'},en:{orgsAndInvitations:'My organizations',treeCollapse:'Collapse',treeExpand:'Expand'},ar:{orgsAndInvitations:'مؤسساتي',treeCollapse:'طي',treeExpand:'توسيع'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{logoutLocalConfirm:'Voulez-vous vous déconnecter ?',cancelAction:'Annuler'},en:{logoutLocalConfirm:'Do you want to sign out?',cancelAction:'Cancel'},ar:{logoutLocalConfirm:'هل تريد تسجيل الخروج؟',cancelAction:'إلغاء'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{activateMfa:'Activer la double authentification (2FA)',mfaActiveMenu:'Double authentification activée',openOrgMenu:'Afficher mes organisations et invitations',closeOrgMenu:'Masquer mes organisations et invitations'},en:{activateMfa:'Enable two-factor authentication (2FA)',mfaActiveMenu:'Two-factor authentication enabled',openOrgMenu:'Show my organizations and invitations',closeOrgMenu:'Hide my organizations and invitations'},ar:{activateMfa:'تفعيل المصادقة الثنائية (2FA)',mfaActiveMenu:'المصادقة الثنائية مفعّلة',openOrgMenu:'إظهار مؤسساتي ودعواتي',closeOrgMenu:'إخفاء مؤسساتي ودعواتي'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{membersInvitations:'Membres & invitations',orgMembersTitle:'Membres de l’organisation',inviteCollaborator:'Inviter un collaborateur',saveService:'Enregistrer'},en:{membersInvitations:'Members & invitations',orgMembersTitle:'Organization members',inviteCollaborator:'Invite a collaborator',saveService:'Save'},ar:{membersInvitations:'الأعضاء والدعوات',orgMembersTitle:'أعضاء المؤسسة',inviteCollaborator:'دعوة متعاون',saveService:'حفظ'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{memberIdentityColumn:'Nom / E-mail',memberRoleColumn:'Rôle',memberActionsColumn:'Actions',memberEmailUnavailable:'E-mail non disponible'},en:{memberIdentityColumn:'Name / Email',memberRoleColumn:'Role',memberActionsColumn:'Actions',memberEmailUnavailable:'Email unavailable'},ar:{memberIdentityColumn:'الاسم / البريد الإلكتروني',memberRoleColumn:'الدور',memberActionsColumn:'الإجراءات',memberEmailUnavailable:'البريد الإلكتروني غير متاح'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{inviteShort:'Inviter'},en:{inviteShort:'Invite'},ar:{inviteShort:'دعوة'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{secretCopy:'Copier',secretCopied:'Code copié.',secretCopyFailed:'Copie non effectuée. Réessayez avec Copier.',secretShow:'Afficher le code',secretHide:'Masquer le code',inviteFinish:'Terminer',inviteFinishUncopied:'Le code n’a pas été copié avec succès. Terminer quand même ? Il ne pourra plus être affiché.',invitedAddress:'Adresse invitée',inviteCreatedCopied:'Invitation créée et code copié.'},en:{secretCopy:'Copy',secretCopied:'Code copied.',secretCopyFailed:'Copy unsuccessful. Try Copy again.',secretShow:'Show code',secretHide:'Hide code',inviteFinish:'Done',inviteFinishUncopied:'The code was not copied successfully. Finish anyway? It cannot be displayed again.',invitedAddress:'Invited email',inviteCreatedCopied:'Invitation created and code copied.'},ar:{secretCopy:'نسخ',secretCopied:'تم نسخ الرمز.',secretCopyFailed:'لم يتم النسخ. حاول النسخ مرة أخرى.',secretShow:'إظهار الرمز',secretHide:'إخفاء الرمز',inviteFinish:'إنهاء',inviteFinishUncopied:'لم يُنسخ الرمز بنجاح. هل تريد الإنهاء رغم ذلك؟ لن يمكن عرضه مجددًا.',invitedAddress:'بريد المدعو',inviteCreatedCopied:'تم إنشاء الدعوة ونسخ الرمز.'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{inboxInvitedBy:'Invité par',inboxUnavailable:'Actualisez pour consulter vos invitations.',inboxEmpty:'Aucune invitation disponible.',inboxUnknownInviter:'Invitant non renseigné',inboxWrongCode:'Le code ne correspond pas à cette invitation.',memberDestination:'Organisation / services',memberFilter:'Périmètre des membres',ownerEmail:'Adresse e-mail du nouveau propriétaire',ownerStart:'Initier le transfert',ownerNoCandidate:'Aucun administrateur actif et admissible ne correspond à cette adresse.',ownerEligibleHelp:'Le destinataire doit déjà être administrateur actif de cette organisation.',verificationNotAvailable:'La procédure de demande de vérification institutionnelle n’est pas encore disponible.'},en:{inboxInvitedBy:'Invited by',inboxUnavailable:'Refresh to view your invitations.',inboxEmpty:'No invitations available.',inboxUnknownInviter:'Inviter not specified',inboxWrongCode:'The code does not match this invitation.',memberDestination:'Organization / services',memberFilter:'Member scope',ownerEmail:'New owner’s email address',ownerStart:'Initiate transfer',ownerNoCandidate:'No eligible active administrator matches this address.',ownerEligibleHelp:'The recipient must already be an active administrator of this organization.',verificationNotAvailable:'The institutional verification request process is not yet available.'},ar:{inboxInvitedBy:'دعوة من',inboxUnavailable:'حدّث لعرض دعواتك.',inboxEmpty:'لا توجد دعوات متاحة.',inboxUnknownInviter:'لم يُحدد الداعي',inboxWrongCode:'الرمز لا يطابق هذه الدعوة.',memberDestination:'المؤسسة / الخدمات',memberFilter:'نطاق الأعضاء',ownerEmail:'بريد المالك الجديد',ownerStart:'بدء نقل الملكية',ownerNoCandidate:'لا يوجد مشرف نشط مؤهل يطابق هذا البريد.',ownerEligibleHelp:'يجب أن يكون المستلم مشرفًا نشطًا في هذه المؤسسة بالفعل.',verificationNotAvailable:'إجراء طلب التحقق المؤسسي غير متاح بعد.'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{memberAssignment:'Affectation',memberOrganization:'Organisation',memberEditUnavailable:'Cette affectation ne peut pas être modifiée avec vos droits actuels.',memberNoService:'Aucun service disponible.',inviteHistory:'Historique des invitations',inviteNoPending:'Aucune invitation en attente sur cette page.',memberSaveShort:'Enregistrer'},en:{memberAssignment:'Assignment',memberOrganization:'Organization',memberEditUnavailable:'This assignment cannot be changed with your current permissions.',memberNoService:'No service available.',inviteHistory:'Invitation history',inviteNoPending:'No pending invitations on this page.',memberSaveShort:'Save'},ar:{memberAssignment:'التعيين',memberOrganization:'المؤسسة',memberEditUnavailable:'لا يمكن تعديل هذا التعيين بصلاحياتك الحالية.',memberNoService:'لا توجد خدمة متاحة.',inviteHistory:'سجل الدعوات',inviteNoPending:'لا توجد دعوات معلقة في هذه الصفحة.',memberSaveShort:'حفظ'}}))Object.assign(labels[lang],copy);
function partitionInvitations(rows,now=Date.now()){
    return {pending:rows.filter(r=>r.status==='pending'&&Date.parse(r.expiresAt)>now),history:rows.filter(r=>r.status!=='pending'||Date.parse(r.expiresAt)<=now).map(r=>r.status==='pending'?{...r,status:'expired'}:r)};
}
for(const [lang,copy] of Object.entries({fr:{manageMember:'Gérer le membre',memberModification:'Modification',memberAssignments:'Affectations',memberChooseService:'Choisir un service',assignmentReason:'Motif de l’affectation',suspendAssignment:'Suspendre l’affectation',resumeAssignment:'Réactiver l’affectation',removeAssignment:'Retirer du service',confirmAssignmentChange:'Confirmer cette modification de l’affectation ?',currentAssignments:'Affectations actuelles'},en:{manageMember:'Manage member',memberModification:'Edit membership',memberAssignments:'Assignments',memberChooseService:'Choose a service',assignmentReason:'Reason for assignment',suspendAssignment:'Suspend assignment',resumeAssignment:'Reactivate assignment',removeAssignment:'Remove from service',confirmAssignmentChange:'Confirm this assignment change?',currentAssignments:'Current assignments'},ar:{manageMember:'إدارة العضو',memberModification:'تعديل العضوية',memberAssignments:'التعيينات',memberChooseService:'اختر خدمة',assignmentReason:'سبب التعيين',suspendAssignment:'تعليق التعيين',resumeAssignment:'إعادة تفعيل التعيين',removeAssignment:'إزالة من الخدمة',confirmAssignmentChange:'تأكيد تعديل التعيين؟',currentAssignments:'التعيينات الحالية'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{numberedRange:'Affichage de {from} à {to} sur {total} résultats',numberedPrevious:'Page précédente',numberedNext:'Page suivante',numberedPage:'Page {page}',numberedNavigation:'Pagination'},en:{numberedRange:'Showing {from} to {to} of {total} results',numberedPrevious:'Previous page',numberedNext:'Next page',numberedPage:'Page {page}',numberedNavigation:'Pagination'},ar:{numberedRange:'عرض {from} إلى {to} من {total} نتيجة',numberedPrevious:'الصفحة السابقة',numberedNext:'الصفحة التالية',numberedPage:'الصفحة {page}',numberedNavigation:'ترقيم الصفحات'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:'Écriture confirmée. Actualisation de la liste…',en:'Write confirmed. Refreshing the list…',ar:'تم تأكيد الحفظ. جارٍ تحديث القائمة…'}))labels[lang].writeRefreshing=copy;
const ADMIN_PAGE_SIZE=5;
// Speculative transfers must yield to a user's chosen action. A matching
// transfer gets a brief chance to finish, unrelated work is cancelled at once.
const SPECULATION_IDLE_MS=400, SPECULATION_CLICK_GRACE_MS=600;
function boundSpeculation(controllers,delay=SPECULATION_CLICK_GRACE_MS){
    const active=controllers.filter(c=>c&&!c.signal.aborted);
    if(!active.length)return ()=>{};
    const timer=setTimeout(()=>{for(const c of active)c.abort();},delay);
    return ()=>clearTimeout(timer);
}
// Presentation only: the existing RPC contract remains exactly five rows per server page.
function adminDisplaySize(height,history=false){return Math.max(7,Math.min(history?9:10,Math.floor((height-230)/62)||7));}
// Limit startup speculation to the first three visible organizations, one RPC group at a time.
function nextLandingCatalog(orgs,attempts){return orgs.slice(0,3).find(org=>!attempts.has(org))??null;}
/* Bounded, volatile read-ahead. No persistence, writes or clinical record payloads. */
class NavigationReadAhead{
    #entries=new Map();#now;#limit;
    constructor(now=()=>Date.now(),limit=6){this.#now=now;this.#limit=Number.isSafeInteger(limit)&&limit>=1?Math.min(limit,24):6;}
    clear(){this.#entries.clear();}
    find(key,current){
        const item=this.#entries.get(key);
        if(!item)return null;
        if(this.#now()-item.started>12000||!current()||!item.current()){this.#entries.delete(key);return null;}
        this.#entries.delete(key);this.#entries.set(key,item);
        return item.promise;
    }
    start(key,current,read){
        const existing=this.find(key,current);if(existing)return existing;
        if(!current())return Promise.reject(coded('forbidden'));
        const item={started:this.#now(),current,promise:null};
        for(const [k,v] of this.#entries)if(this.#now()-v.started>12000)this.#entries.delete(k);
        while(this.#entries.size>=this.#limit)this.#entries.delete(this.#entries.keys().next().value);
        this.#entries.set(key,item);
        item.promise=Promise.resolve().then(()=>{if(!current()||this.#entries.get(key)!==item)throw coded('forbidden');return read();}).then(value=>{if(!current()||this.#entries.get(key)!==item)throw coded('forbidden');return value;}).catch(e=>{if(this.#entries.get(key)===item)this.#entries.delete(key);throw e;});
        return item.promise;
    }
}

function safeNumberedPage(value,requested,parse){
    if(!value||Object.keys(value).length!==3||!Number.isSafeInteger(value.total)||value.total<0||!Number.isSafeInteger(value.page)||!Number.isSafeInteger(requested)||requested<1||value.page!==Math.min(requested,Math.max(1,Math.ceil(value.total/ADMIN_PAGE_SIZE)))||!Array.isArray(value.rows)||value.rows.length!==Math.min(ADMIN_PAGE_SIZE,Math.max(0,value.total-(value.page-1)*ADMIN_PAGE_SIZE)))throw coded('invalid_response');
    return {page:value.page,total:value.total,rows:parse(value.rows)};
}
async function readAdminDisplayPage(read,requested,size,parse,seed=null,readGroup=null,probeFirst=false){
    if(!Number.isSafeInteger(requested)||requested<1||!Number.isSafeInteger(size)||size<7||size>10)throw coded('invalid_input');
    const physical=n=>Math.floor((n-1)*size/ADMIN_PAGE_SIZE)+1;
    const firstRequested=physical(requested),lastRequested=Math.ceil(requested*size/ADMIN_PAGE_SIZE);
    if(!Number.isSafeInteger(firstRequested)||!Number.isSafeInteger(lastRequested)||lastRequested-firstRequested>2)throw coded('invalid_input');
    // A visible administrative page spans at most three physical five-row pages.
    // Request that window in one bounded verified group instead of a sequential probe and tail.
    const prepared=new Map();let initial;
    if(seed&&firstRequested===1)initial=safeNumberedPage(seed,firstRequested,parse);
    // A new filtered directory may contain zero or very few rows. Read its first
    // page before deciding whether any tail is necessary; never request a duplicate clamped page.
    else if(probeFirst&&firstRequested===1)initial=safeNumberedPage(await read(1),1,parse);
    else if(readGroup){
        const wanted=Array.from({length:lastRequested-firstRequested+1},(_,i)=>firstRequested+i),values=await readGroup(wanted);
        if(!Array.isArray(values)||values.length!==wanted.length)throw coded('invalid_response');
        const parsed=values.map((v,i)=>safeNumberedPage(v,wanted[i],parse));initial=parsed[0];
        if(parsed.some(v=>v.total!==initial.total))throw coded('invalid_response');
        for(const value of parsed)if(!prepared.has(value.page))prepared.set(value.page,value);
    }else initial=safeNumberedPage(await read(firstRequested),firstRequested,parse);
    prepared.set(initial.page,initial);
    const total=initial.total,page=Math.min(requested,Math.max(1,Math.ceil(total/size)));
    if(!total)return {page:1,total:0,size,rows:[]};
    const offset=(page-1)*size,first=physical(page),last=Math.ceil(Math.min(offset+size,total)/ADMIN_PAGE_SIZE),pages=[];
    for(let n=first;n<=last;n++)pages.push(n);
    const remaining=pages.filter(n=>!prepared.has(n)),additional=new Map(prepared);
    if(remaining.length&&readGroup){const values=await readGroup(remaining);if(!Array.isArray(values)||values.length!==remaining.length)throw coded('invalid_response');remaining.forEach((n,i)=>additional.set(n,safeNumberedPage(values[i],n,parse)));}
    else for(const n of remaining)additional.set(n,safeNumberedPage(await read(n),n,parse));
    const fetched=pages.map(n=>additional.get(n));
    if(fetched.some((v,i)=>v.total!==total||v.page!==pages[i]))throw coded('invalid_response');
    const rows=fetched.flatMap(v=>v.rows),keys=rows.map(r=>r?.id??(r?.actor_id&&r?.request_id?r.actor_id+':'+r.request_id:null)).filter(x=>x!==null);
    if(new Set(keys).size!==keys.length)throw coded('invalid_response');
    const visible=rows.slice(offset-(first-1)*ADMIN_PAGE_SIZE,offset-(first-1)*ADMIN_PAGE_SIZE+size);
    if(visible.length!==Math.min(size,total-offset))throw coded('invalid_response');
    return {page,total,size,rows:visible};
}
// The first visible directory page spans at most two physical pages per table.
// Complete independent tails through a single exclusive, independently authorized group.
async function completeDirectoryPages(client,requests,seeds,size,parsers,signal){
    if(requests.length!==seeds.length||seeds.length!==parsers.length||requests.length<1||requests.length>2||!Number.isSafeInteger(size)||size<7||size>10)throw coded('invalid_input');
    const first=seeds.map((seed,i)=>safeNumberedPage(seed,1,parsers[i]));
    const needed=first.flatMap((v,i)=>v.total>ADMIN_PAGE_SIZE?[i]:[]),tails=new Map();
    signal?.throwIfAborted();
    if(needed.length){const values=await client.rpcReadGroup(needed.map(i=>[requests[i][0],{...requests[i][1],requested_page:2}]),{signal,leaseOnly:!!signal});signal?.throwIfAborted();if(!Array.isArray(values)||values.length!==needed.length)throw coded('invalid_response');needed.forEach((i,j)=>tails.set(i,values[j]));}
    const pages=[];for(let i=0;i<seeds.length;i++)pages.push(await readAdminDisplayPage(async n=>{if(n!==2||!tails.has(i))throw coded('invalid_response');return tails.get(i);},1,size,parsers[i],seeds[i]));
    signal?.throwIfAborted();return pages;
}
// Start local status reads without publishing their outcome until the exact authorized lot is installed.
function settleLocalStatus(read){return Promise.resolve().then(read).then(value=>({ok:true,value}),()=>({ok:false}));}
function matchingLandingWarm(target,org,account){return !!target&&target.step==='landing'&&target.org===org&&target.account===account;}
function matchingOrgWarm(target,org,account,pane){return !!target&&target.org===org&&target.account===account&&(target.step===pane||target.step==='directory'&&['members','ownership'].includes(pane));}
// Coalesce only cosmetic summary work, never draft capture, calculation invalidation or write checks.
function frameCoalescer(schedule,paint,current){let pending=false;return ()=>{if(pending)return;pending=true;schedule(()=>{pending=false;if(current())paint();});};}
// Small administrative tables can be warmed completely; larger tables have a bounded moving window.
function paginationWarmOrder(page,last){
    if(!Number.isSafeInteger(page)||!Number.isSafeInteger(last)||page<1||page>last)return [];
    const limit=last<=6?last-1:4,order=[];
    for(let distance=1;distance<last&&order.length<limit;distance++){
        for(const n of [page+distance,page-distance])if(n>=1&&n<=last&&order.length<limit)order.push(n);
    }
    return order;
}
function numberedPageLinks(page,total,size=ADMIN_PAGE_SIZE){
    const last=Math.max(1,Math.ceil(total/size));
    if(last<=7)return Array.from({length:last},(_,i)=>i+1);
    // Seven slots on every long page, including both ends; ellipses are never controls.
    if(page<=3)return [1,2,3,4,5,null,last];
    if(page>=last-2)return [1,null,last-4,last-3,last-2,last-1,last];
    return [1,null,page-1,page,page+1,null,last];
}
for(const [lang,copy] of Object.entries({"fr":{"renameOrganization":"Modifier le nom de l’organisation","editServiceMetadata":"Modifier le service","serviceDescription":"Description (facultative)","editProfileName":"Modifier le nom affiché","declineInvitation":"Refuser","declineConfirm":"Refuser cette invitation ? Elle ne pourra plus être acceptée.","declined":"Refusée","declineDone":"Invitation refusée.","memberSearch":"Nom ou e-mail","filterAll":"Tous","filterApply":"Rechercher","filterReset":"Réinitialiser","filterService":"Service","memberFilters":"Recherche et filtres"},"en":{"renameOrganization":"Rename organization","editServiceMetadata":"Edit service","serviceDescription":"Description (optional)","editProfileName":"Edit display name","declineInvitation":"Decline","declineConfirm":"Decline this invitation? It can no longer be accepted.","declined":"Declined","declineDone":"Invitation declined.","memberSearch":"Name or email","filterAll":"All","filterApply":"Search","filterReset":"Reset","filterService":"Service","memberFilters":"Search and filters"},"ar":{"renameOrganization":"تعديل اسم المؤسسة","editServiceMetadata":"تعديل الخدمة","serviceDescription":"الوصف (اختياري)","editProfileName":"تعديل الاسم المعروض","declineInvitation":"رفض","declineConfirm":"رفض هذه الدعوة؟ لن يمكن قبولها لاحقًا.","declined":"مرفوضة","declineDone":"تم رفض الدعوة.","memberSearch":"الاسم أو البريد","filterAll":"الكل","filterApply":"بحث","filterReset":"إعادة ضبط","filterService":"الخدمة","memberFilters":"البحث والتصفية"}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"batchAssignments":"Affectations multiples","batchHelp":"Cochez les services à attribuer. Décocher suspend une affectation existante sans la supprimer.","batchReview":"Confirmer la suspension des affectations décochées ?","batchLimit":"Enregistrez au maximum 25 modifications à la fois.","batchSelected":"Modifications en attente","batchDetail":"Gérer","batchBack":"Retour aux affectations multiples","serviceMemberCount":"Membres actifs"},"en":{"batchAssignments":"Multiple assignments","batchHelp":"Select services to assign. Unchecking suspends an existing assignment without deleting it.","batchReview":"Confirm suspension of unchecked assignments?","batchLimit":"Save at most 25 changes at a time.","batchSelected":"Pending changes","batchDetail":"Manage","batchBack":"Back to multiple assignments","serviceMemberCount":"Active members"},"ar":{"batchAssignments":"التعيينات المتعددة","batchHelp":"حدد الخدمات المطلوبة. يؤدي إلغاء التحديد إلى تعليق التعيين دون حذفه.","batchReview":"تأكيد تعليق التعيينات غير المحددة؟","batchLimit":"احفظ ما يصل إلى 25 تغييرًا في المرة الواحدة.","batchSelected":"التغييرات المعلقة","batchDetail":"إدارة","batchBack":"العودة إلى التعيينات المتعددة","serviceMemberCount":"الأعضاء النشطون"}}))Object.assign(labels[lang],copy);
function servicePickerOptions(rows,selected,activeOnly=false){
    const options=rows.filter(s=>!activeOnly||!s.archived);
    if(selected&&!rows.some(s=>s.id===selected.id)&&(!activeOnly||!selected.archived))return [selected,...options];
    return options;
}
function safeServiceCatalogPageRows(rows){
    const parsed=safeRows(rows,'service');return parsed.map((v,i)=>{const count=rows[i].member_count;if(count!==null&&(!Number.isSafeInteger(count)||count<0))throw coded('invalid_response');return {...v,memberCount:count};});
}
for(const [lang,copy] of Object.entries({fr:{ownerAssignmentHelp:'Votre rôle de propriétaire est protégé. Vous pouvez gérer vos affectations aux services actifs de cette organisation.',assignmentPageBlocked:'Aucune affectation modifiable sur cette page. Réactivez un service archivé depuis Services avant de modifier ses affectations. Une affectation révoquée ne peut pas être réactivée ici.',assignmentArchivedHelp:'Réactivez le service avant de modifier les affectations.',assignmentRevokedHelp:'Cette affectation est révoquée.'},en:{ownerAssignmentHelp:'Your ownership role is protected. You can manage your assignments to active services in this organization.',assignmentPageBlocked:'No editable assignments on this page. Reactivate an archived service from Services before changing its assignments. A revoked assignment cannot be reactivated here.',assignmentArchivedHelp:'Reactivate the service before changing assignments.',assignmentRevokedHelp:'This assignment has been revoked.'},ar:{ownerAssignmentHelp:'دورك كمالك محمي. يمكنك إدارة تعييناتك في الخدمات النشطة داخل هذه المؤسسة.',assignmentPageBlocked:'لا توجد تعيينات قابلة للتعديل في هذه الصفحة. أعد تنشيط الخدمة المؤرشفة من تبويب الخدمات قبل تعديل تعييناتها. لا يمكن إعادة تنشيط تعيين ملغى هنا.',assignmentArchivedHelp:'أعد تنشيط الخدمة قبل تعديل التعيينات.',assignmentRevokedHelp:'تم إلغاء هذا التعيين.'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{assignmentInfo:'Sélectionnez les services, le rôle et le statut. Décocher suspend une affectation existante. Les droits cliniques restent séparés.',assignmentOwnerInfo:'Sélectionnez les services, le rôle et le statut. Décocher suspend une affectation existante. Votre rôle de propriétaire est protégé. Les droits cliniques restent séparés.',assignmentNone:'Non affecté',assignmentConfirmAll:'Confirmer les changements de rôle ou de statut, y compris les éventuelles restaurations et révocations ? Les droits cliniques devront être vérifiés séparément.',memberRestoreHelp:'La restauration concerne uniquement l’adhésion à cette organisation. Les anciennes affectations et habilitations ne sont pas réactivées automatiquement.',memberRestoreConfirm:'Restaurer cette adhésion avec le statut choisi ? Les accès aux services et les droits cliniques ne seront pas rétablis automatiquement.',assignmentPageBlocked:'Aucun service modifiable sur cette page. Réactivez le service archivé depuis Services.'},en:{assignmentInfo:'Select services, role and status. Unchecking suspends an existing assignment. Clinical permissions remain separate.',assignmentOwnerInfo:'Select services, role and status. Unchecking suspends an existing assignment. Ownership is protected. Clinical permissions remain separate.',assignmentNone:'Unassigned',assignmentConfirmAll:'Confirm role and status changes, including any restorations and revocations? Clinical permissions must be reviewed separately.',memberRestoreHelp:'Restoration applies only to this organization membership. Previous service assignments and permissions are not automatically restored.',memberRestoreConfirm:'Restore this membership with the selected status? Service access and clinical permissions will not be restored automatically.',assignmentPageBlocked:'No editable services on this page. Reactivate archived services from Services.'},ar:{assignmentInfo:'حدد الخدمات والدور والحالة. يؤدي إلغاء التحديد إلى تعليق التعيين القائم. تبقى الصلاحيات السريرية منفصلة.',assignmentOwnerInfo:'حدد الخدمات والدور والحالة. يؤدي إلغاء التحديد إلى تعليق التعيين القائم. دور المالك محمي والصلاحيات السريرية منفصلة.',assignmentNone:'غير معين',assignmentConfirmAll:'هل تؤكد تغييرات الدور والحالة بما في ذلك الاستعادة والإلغاء؟ يجب مراجعة الصلاحيات السريرية بشكل منفصل.',memberRestoreHelp:'تخص الاستعادة عضوية المؤسسة فقط ولا تستعيد تعيينات الخدمات أو الصلاحيات تلقائيًا.',memberRestoreConfirm:'هل تستعيد هذه العضوية بالحالة المحددة؟ لن يستعاد الوصول إلى الخدمات والصلاحيات السريرية تلقائيًا.',assignmentPageBlocked:'لا توجد خدمات قابلة للتعديل في هذه الصفحة. أعد تنشيط الخدمات المؤرشفة من تبويب الخدمات.'}}))Object.assign(labels[lang],copy);
function safeAssignmentMatrixRows(rows){
    if(!Array.isArray(rows)||rows.length>ADMIN_PAGE_SIZE)throw coded('invalid_response');
    let previous=null;return rows.map(r=>{if(!r||!isUuid(r.id)||typeof r.name!=='string'||!r.name.trim()||Array.from(r.name).length>150||!Number.isSafeInteger(r.revision)||r.revision<0||!((r.revision===0&&r.role===null&&r.status===null)||(r.revision>0&&['manager','contributor','reader'].includes(r.role)&&['active','suspended','revoked'].includes(r.status)))||(previous!==null&&r.id.toLowerCase()<=previous))throw coded('invalid_response');previous=r.id.toLowerCase();if(r.archived!==undefined&&typeof r.archived!=='boolean')throw coded('invalid_response');return {id:previous,name:r.name,role:r.role,status:r.status,revision:r.revision,archived:r.archived===true};});
}
for(const [lang,copy] of Object.entries({"fr":{"memberDraftConfirm":"Enregistrer toutes les modifications d’adhésion, d’affectation et les habilitations explicitement sélectionnées ?","assignmentInfo":"Sélectionnez les services, leurs rôles, statuts et habilitations explicites. Décocher suspend une affectation existante. Le motif d’affectation couvre aussi les habilitations.","assignmentOwnerInfo":"Votre rôle de propriétaire est protégé. Sélectionnez les rôles, statuts et habilitations des services. Le motif d’affectation couvre aussi les habilitations.","clinicalDraftInvalid":"Vérifiez les habilitations : le membre et le service doivent être actifs, les permissions autorisées par les rôles et la lecture globale requise pour valider, exporter ou restaurer.","clinicalDraftReset":"Annuler les changements d’habilitation","clinicalDraftRevision":"Un changement de rôle ou de statut invalide les anciennes habilitations. Seules les cases explicitement sélectionnées seront enregistrées.","clinicalDraftInactive":"Les habilitations sont configurables pour une affectation active et un membre actif.","clinicalReasonShared":"Le motif de l’affectation s’applique également aux habilitations.","clinicalPending":"Habilitations modifiées"},"en":{"memberDraftConfirm":"Save all membership, assignment and explicitly selected clinical permission changes?","assignmentInfo":"Select services, roles, statuses and explicit permissions. Unchecking suspends an existing assignment. The assignment reason also covers permissions.","assignmentOwnerInfo":"Your ownership role is protected. Select service roles, statuses and permissions. The assignment reason also covers permissions.","clinicalDraftInvalid":"Check clinical permissions: membership and assignment must be active, permissions must fit the roles, and review, export or restore require read-all.","clinicalDraftReset":"Discard permission changes","clinicalDraftRevision":"Changing a role or status invalidates previous permissions. Only explicitly selected permissions will be saved.","clinicalDraftInactive":"Permissions can be configured for an active member and active assignment.","clinicalReasonShared":"The assignment reason also applies to permissions.","clinicalPending":"Permissions changed"},"ar":{"memberDraftConfirm":"هل تريد حفظ جميع تغييرات العضوية والتعيينات والصلاحيات السريرية المحددة صراحة؟","assignmentInfo":"حدد الخدمات والأدوار والحالات والصلاحيات الصريحة. إلغاء التحديد يعلق التعيين القائم. يشمل سبب التعيين الصلاحيات أيضًا.","assignmentOwnerInfo":"دور المالك محمي. حدد أدوار الخدمات وحالاتها وصلاحياتها. يشمل سبب التعيين الصلاحيات أيضًا.","clinicalDraftInvalid":"تحقق من الصلاحيات السريرية: يجب أن تكون العضوية والتعيين نشطين وأن تتوافق الصلاحيات مع الأدوار. تتطلب المراجعة والتصدير والاستعادة قراءة الجميع.","clinicalDraftReset":"إلغاء تغييرات الصلاحيات","clinicalDraftRevision":"تغيير الدور أو الحالة يبطل الصلاحيات السابقة. لا تُحفظ إلا الصلاحيات المحددة صراحة.","clinicalDraftInactive":"يمكن ضبط الصلاحيات لعضو نشط وتعيين نشط.","clinicalReasonShared":"ينطبق سبب التعيين أيضًا على الصلاحيات.","clinicalPending":"تم تعديل الصلاحيات"}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"memberStatusLabel":"Statut du membre","assignmentStatusLabel":"Statut de l’affectation","clinicalShortOwn":"Contributions propres","clinicalShortAll":"Toutes les contributions","clinicalShortReview":"Valider/refuser","clinicalEditorInfo":"Les habilitations sont configurables pour une affectation active et un membre actif. Le motif d’affectation s’applique aux habilitations. Pour les essais, utilisez uniquement des dossiers fictifs."},"en":{"memberStatusLabel":"Member status","assignmentStatusLabel":"Assignment status","clinicalShortOwn":"Own contributions","clinicalShortAll":"All contributions","clinicalShortReview":"Review/reject","clinicalEditorInfo":"Permissions can be configured for an active assignment and active member. The assignment reason also applies to permissions. Use only fictional records for tests."},"ar":{"memberStatusLabel":"حالة العضو","assignmentStatusLabel":"حالة التعيين","clinicalShortOwn":"المساهمات الخاصة","clinicalShortAll":"كل المساهمات","clinicalShortReview":"مراجعة/رفض","clinicalEditorInfo":"يمكن ضبط الصلاحيات لعضو نشط وتعيين نشط. ينطبق سبب التعيين أيضًا على الصلاحيات. استخدم سجلات وهمية فقط للاختبارات."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"workspaceLotsTab":"Lots partagés","workspaceBackOrg":"Retour aux services","workspaceCreateLot":"Nouveau lot","workspaceBackupExport":"Exporter une sauvegarde","workspaceBackupRestore":"Restaurer une sauvegarde","workspaceBackupStandard":"Format standard","workspaceBackupSegmented":"Format segmenté","workspaceActivityFilter":"Filtrer","workspaceActivityService":"Service","workspaceActivityScope":"Activité accessible selon vos habilitations","workspaceActivityNoServices":"Aucun service actif affecté.","workspaceActivityNoRights":"Aucune activité accessible pour ce service.","workspaceDatePicker":"Ouvrir le calendrier","workspaceActivityMemberInfo":"L’activité d’un membre est limitée aux services affectés et aux habilitations effectives. Le responsable autorisé peut consulter l’activité collective.","workspaceDateCreated":"Créé le","workspaceActions":"Actions","workspaceContributor":"Contributeur","workspaceNotificationPeriod":"Période","workspaceNotificationDate":"Date","workspaceNotificationEvent":"Événement","workspaceNotificationState":"État","workspaceNotificationFrom":"Depuis","workspaceDateInvalid":"Vérifiez les dates et leur format."},"en":{"workspaceLotsTab":"Shared lots","workspaceBackOrg":"Back to services","workspaceCreateLot":"New lot","workspaceBackupExport":"Export backup","workspaceBackupRestore":"Restore backup","workspaceBackupStandard":"Standard format","workspaceBackupSegmented":"Segmented format","workspaceActivityFilter":"Filter","workspaceActivityService":"Service","workspaceActivityScope":"Activity allowed by your permissions","workspaceActivityNoServices":"No active assigned service.","workspaceActivityNoRights":"No accessible activity for this service.","workspaceDatePicker":"Open calendar","workspaceActivityMemberInfo":"Member activity is limited to assigned services and effective permissions. An authorized manager may view collective activity.","workspaceDateCreated":"Created","workspaceActions":"Actions","workspaceContributor":"Contributor","workspaceNotificationPeriod":"Period","workspaceNotificationDate":"Date","workspaceNotificationEvent":"Event","workspaceNotificationState":"State","workspaceNotificationFrom":"Since","workspaceDateInvalid":"Check the dates and their format."},"ar":{"workspaceLotsTab":"الدفعات المشتركة","workspaceBackOrg":"العودة إلى الخدمات","workspaceCreateLot":"دفعة جديدة","workspaceBackupExport":"تصدير نسخة احتياطية","workspaceBackupRestore":"استعادة نسخة احتياطية","workspaceBackupStandard":"التنسيق القياسي","workspaceBackupSegmented":"التنسيق المجزأ","workspaceActivityFilter":"تصفية","workspaceActivityService":"الخدمة","workspaceActivityScope":"النشاط المتاح حسب صلاحياتك","workspaceActivityNoServices":"لا توجد خدمة نشطة معيّنة.","workspaceActivityNoRights":"لا يوجد نشاط متاح لهذه الخدمة.","workspaceDatePicker":"فتح التقويم","workspaceActivityMemberInfo":"يقتصر نشاط العضو على الخدمات المعيّنة والصلاحيات الفعلية. يمكن للمسؤول المخوّل الاطلاع على النشاط الجماعي.","workspaceDateCreated":"تاريخ الإنشاء","workspaceActions":"الإجراءات","workspaceContributor":"المساهم","workspaceNotificationPeriod":"الفترة","workspaceNotificationDate":"التاريخ","workspaceNotificationEvent":"الحدث","workspaceNotificationState":"الحالة","workspaceNotificationFrom":"منذ","workspaceDateInvalid":"تحقق من التواريخ وتنسيقها."}}))Object.assign(labels[lang],copy);
function organizationPanes(role){return ['owner','admin'].includes(role)?['services','activity','members','ownership','history']:role==='member'?['services','activity']:[];}
function accountCanCreateOrganization(quota,role){return (!role||['owner','admin'].includes(role))&&Number.isSafeInteger(quota?.organizations_limit)&&Number.isSafeInteger(quota?.organizations_created)&&quota.organizations_created<quota.organizations_limit;}
function collaborationDateFormat(lang,pref){return ['dmy','mdy','iso'].includes(pref)?pref:lang==='fr'?'dmy':'iso';}
function collaborationDateDisplay(value,format){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const [y,m,d]=value.split('-');return format==='dmy'?d+'/'+m+'/'+y:format==='mdy'?m+'/'+d+'/'+y:value;}
// Presentation only: never change persisted instants or clinical calendar dates.
function collaborationTimestamp(value,lang,format,zone='system',withTime=true){
    const date=new Date(value);if(value==null||!Number.isFinite(date.getTime()))return '—';
    const options={calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'};
    if(typeof zone==='string'&&zone!=='system')try{new Intl.DateTimeFormat('en',{timeZone:zone});options.timeZone=zone;}catch{}
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',options).formatToParts(date).map(v=>[v.type,v.value]));
    const day=collaborationDateDisplay(p.year.padStart(4,'0')+'-'+p.month+'-'+p.day,collaborationDateFormat(lang,format));
    if(!withTime)return day;
    const offset=Math.round((Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-(date.getTime()-date.getMilliseconds()))/60000),abs=Math.abs(offset),pad=n=>String(n).padStart(2,'0');
    return day+' '+p.hour+':'+p.minute+' UTC'+(offset<0?'-':'+')+pad(Math.floor(abs/60))+':'+pad(abs%60);
}
// Normalized geometry; the last positive segment closes the distribution exactly.
function collaborationStatusSegments(counts){
    if(!Array.isArray(counts)||!counts.every(n=>Number.isSafeInteger(n)&&n>=0))throw coded('invalid_response');
    const total=counts.reduce((a,n)=>a+n,0);
    if(!Number.isSafeInteger(total))throw coded('invalid_response');
    if(!total)return [];
    let start=0,cumulative=0;
    return counts.flatMap((n,index)=>{
        if(!n)return [];
        cumulative+=n;const end=cumulative===total?100:cumulative/total*100;
        const part={index,start,length:end-start};start=end;return [part];
    });
}
function collaborationDateParse(value,format){const raw=String(value??'').trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x06f0?0x06f0:0x0660)));let iso=raw;const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);if(m&&format!=='iso')iso=m[3]+'-'+(format==='dmy'?m[2]+'-'+m[1]:m[1]+'-'+m[2]);activityBounds(iso,iso);return iso;}
for(const [lang,label] of Object.entries({fr:'Identifiants du reçu et de la sauvegarde',en:'Receipt and backup identifiers',ar:'معرّفات الإيصال والنسخة الاحتياطية'}))labels[lang].workspaceBackupReceiptIds=label;
for(const [lang,copy] of Object.entries({"fr":{"serviceRoleDefaultsHelp":"Lecteur : lire toutes les contributions (y compris les siennes). Contributeur : lire ses contributions et contribuer. Responsable : lire toutes les contributions, contribuer, valider/refuser. Export et restauration ne sont jamais présélectionnés. Les cases restent modifiables : seuls les droits enregistrés sont effectifs. La lecture globale inclut la lecture personnelle.","serviceRoleDefaults":"Appliquer les droits par défaut","clinicalDraftRevision":"Un changement de rôle ou de statut invalide les anciennes habilitations. Les présélections proposées sont un brouillon modifiable ; aucune restauration automatique.","orgActivityByService":"Activité par service","orgActivityWorkloadByService":"État actuel par service","orgActivityServiceAccess":"Services accessibles","orgActivityScopeHelp":"Les indicateurs d’activité couvrent la période UTC sélectionnée ; l’état des dossiers est actuel, hors brouillons. Une contribution n’est pas un enfant unique. Les totaux couvrent tous les services autorisés.","orgActivityShortFirst":"Soumissions initiales","orgActivityShortResubmit":"Resoumissions","orgActivityShortValidated":"Validations","orgActivityShortRefused":"Refus","orgActivityShortCorrection":"Corrections demandées","orgActivityShortEligible":"Professionnels éligibles","orgActivityShortZero":"Sans première soumission","orgActivityShortContributions":"Contributions","orgActivityShortTransfers":"Transferts en attente","orgActivityShortOpen":"Ouvrir","orgActivityShortDenied":"Accès limité","orgActivityPageFirst":"Première page","orgActivityPageNext":"Page suivante","orgActivitySummary":"Vue d’ensemble"},"en":{"serviceRoleDefaultsHelp":"Reader: read all contributions (including their own). Contributor: read their own and contribute. Manager: read all, contribute, review/reject. Export and restore are never preselected. Edit the checkboxes: only saved permissions are effective. Read-all includes own read.","serviceRoleDefaults":"Apply default permissions","clinicalDraftRevision":"A role or status change invalidates old permissions. Proposed defaults are editable drafts; permissions are never restored automatically.","orgActivityByService":"Activity by service","orgActivityWorkloadByService":"Current state by service","orgActivityServiceAccess":"Accessible services","orgActivityScopeHelp":"Activity metrics cover the selected UTC period; dossier status is current, excluding drafts. A contribution is not a unique child. Totals cover all authorized services.","orgActivityShortFirst":"First submissions","orgActivityShortResubmit":"Resubmissions","orgActivityShortValidated":"Validations","orgActivityShortRefused":"Refusals","orgActivityShortCorrection":"Corrections requested","orgActivityShortEligible":"Eligible professionals","orgActivityShortZero":"No first submission","orgActivityShortContributions":"Contributions","orgActivityShortTransfers":"Pending transfers","orgActivityShortOpen":"Open","orgActivityShortDenied":"Limited access","orgActivityPageFirst":"First page","orgActivityPageNext":"Next page","orgActivitySummary":"Overview"},"ar":{"serviceRoleDefaultsHelp":"القارئ: قراءة جميع المساهمات بما فيها مساهماته. المساهم: قراءة مساهماته والإضافة. المسؤول: قراءة الجميع والإضافة والمراجعة والرفض. لا يتم تحديد التصدير والاستعادة مسبقًا. يمكن تعديل الخانات؛ لا تسري إلا الصلاحيات المحفوظة. قراءة الجميع تشمل القراءة الشخصية.","serviceRoleDefaults":"تطبيق الصلاحيات الافتراضية","clinicalDraftRevision":"تغيير الدور أو الحالة يبطل الصلاحيات السابقة. القيم المقترحة مسودة قابلة للتعديل؛ لا تُستعاد الصلاحيات تلقائيًا.","orgActivityByService":"النشاط حسب الخدمة","orgActivityWorkloadByService":"الحالة الحالية حسب الخدمة","orgActivityServiceAccess":"الخدمات المتاحة","orgActivityScopeHelp":"تغطي مؤشرات النشاط الفترة المحددة بتوقيت UTC؛ حالة الملفات حالية دون المسودات. المساهمة لا تعني طفلًا فريدًا. تشمل المجاميع جميع الخدمات المصرح بها.","orgActivityShortFirst":"الإرسالات الأولى","orgActivityShortResubmit":"إعادة الإرسال","orgActivityShortValidated":"المصادقات","orgActivityShortRefused":"الرفض","orgActivityShortCorrection":"التصحيحات المطلوبة","orgActivityShortEligible":"المهنيون المؤهلون","orgActivityShortZero":"دون إرسال أول","orgActivityShortContributions":"المساهمات","orgActivityShortTransfers":"التحويلات المعلقة","orgActivityShortOpen":"فتح","orgActivityShortDenied":"وصول محدود","orgActivityPageFirst":"الصفحة الأولى","orgActivityPageNext":"الصفحة التالية","orgActivitySummary":"نظرة عامة"}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"clinicalUnavailable":"Aucune habilitation active pour cette affectation.","clinicalEffectiveHelp":"Seules les habilitations autorisées sont affichées. Lire toutes les contributions inclut la lecture personnelle ; valider, exporter et restaurer exigent la lecture globale. Les droits enregistrés s’appliquent à un membre et une affectation actifs. Pour les essais, utilisez uniquement des dossiers fictifs.","inviteRoleDefaultsHelp":"Une nouvelle affectation reçoit les droits par défaut du rôle après acceptation. Les droits existants restent inchangés. Export et restauration nécessitent une attribution explicite.","serviceNavActivity":"Activité du service","serviceNavNotifications":"Notifications","serviceNavBackup":"Sauvegardes","serviceNavBack":"Retour","serviceContext":"Espace professionnel"},"en":{"clinicalUnavailable":"No active permissions for this assignment.","clinicalEffectiveHelp":"Only allowed permissions are shown. Read-all includes own read; review, export and restore require read-all. Saved permissions apply to active members and assignments. Use fictional records for tests.","inviteRoleDefaultsHelp":"A new assignment receives role defaults after acceptance. Existing rights remain unchanged. Export and restore require an explicit grant.","serviceNavActivity":"Service activity","serviceNavNotifications":"Notifications","serviceNavBackup":"Backups","serviceNavBack":"Back","serviceContext":"Professional workspace"},"ar":{"clinicalUnavailable":"لا توجد صلاحيات نشطة لهذا التعيين.","clinicalEffectiveHelp":"تظهر الصلاحيات المسموح بها فقط. قراءة الجميع تشمل القراءة الشخصية؛ تتطلب المراجعة والتصدير والاستعادة قراءة الجميع. تسري الصلاحيات على الأعضاء والتعيينات النشطة. استخدم سجلات وهمية فقط للاختبارات.","inviteRoleDefaultsHelp":"يتلقى التعيين الجديد صلاحيات الدور الافتراضية بعد القبول. تبقى الصلاحيات الحالية دون تغيير. يتطلب التصدير والاستعادة منحًا صريحًا.","serviceNavActivity":"نشاط الخدمة","serviceNavNotifications":"الإشعارات","serviceNavBackup":"النسخ الاحتياطية","serviceNavBack":"رجوع","serviceContext":"مساحة العمل المهنية"}}))Object.assign(labels[lang],copy);
const emptyClinicalPermissions=()=>Object.fromEntries(clinicalKeys.map(k=>[k,false]));
function projectedClinicalCeilings(orgRole,serviceRole){
    return {read_own:true,read_all:!(serviceRole==='contributor'&&orgRole==='member'),contribute:['manager','contributor'].includes(serviceRole),review:serviceRole==='manager'||['owner','admin'].includes(orgRole),export:['owner','admin'].includes(orgRole),restore:['owner','admin'].includes(orgRole)};
}
// Role choices propose explicit, editable drafts only. Administrative and backup privileges are never inferred.
function serviceRoleDefaults(role){
    if(!['reader','contributor','manager'].includes(role))return emptyClinicalPermissions();
    return {read_own:true,read_all:role!=='contributor',contribute:role!=='reader',review:role==='manager',export:false,restore:false};
}
function applyServiceRoleDefaults(t,r,force=false){
    const p=memberClinicalProjection(t,r),next=t.changes.get(r.id);
    if(!p.active){t.clinicalChanges.delete(r.id);return false;}
    if(!force&&!next){t.clinicalChanges.delete(r.id);return false;}
    const wanted=serviceRoleDefaults(next?.role??r.role),edits={};
    for(const key of clinicalKeys){const value=wanted[key]&&p.ceilings[key];if(value!==p.baseline[key])edits[key]=value;}
    if(Object.keys(edits).length)t.clinicalChanges.set(r.id,edits);else t.clinicalChanges.delete(r.id);
    return true;
}
function sameClinicalPermissions(a,b){return clinicalKeys.every(k=>a[k]===b[k]);}
function safeIntegratedAssignmentRows(rows,expectedOrgRevision){
    const parsed=safeAssignmentMatrixRows(rows);
    return parsed.map((r,i)=>{
        const raw=rows[i];
        if(raw.clinical_org_revision!==expectedOrgRevision)throw coded('revision_conflict');
        if(!Number.isSafeInteger(raw.clinical_revision)||raw.clinical_revision<0||!boolPermissions(raw.clinical_permissions)||typeof raw.clinical_stale!=='boolean'||((r.archived||r.status!=='active'||raw.clinical_stale)&&clinicalKeys.some(k=>raw.clinical_permissions[k])))throw coded('invalid_response');
        if(r.role)try{checkedPermissions(raw.clinical_permissions,projectedClinicalCeilings('owner',r.role));}catch{throw coded('invalid_response');}
        return {...r,clinicalRevision:raw.clinical_revision,clinicalPermissions:{...raw.clinical_permissions},clinicalStale:raw.clinical_stale};
    });
}
function memberClinicalProjection(t,r){
    const next=t.changes.get(r.id),role=next?.role??r.role,status=next?.status??r.status;
    const active=!r.archived&&t.draftStatus==='active'&&status==='active';
    const reset=memberDraftChange(t)||!!next||r.clinicalStale;
    const baseline=active&&!reset?{...r.clinicalPermissions,read_own:r.clinicalPermissions.read_own||r.clinicalPermissions.read_all}:emptyClinicalPermissions();
    return {active,reset,baseline,ceilings:projectedClinicalCeilings(t.draftRole,role)};
}
function editClinicalPermission(values,key,checked,ceilings){
    if(!ceilings[key])return {...values};
    const next={...values,[key]:checked};
    if(!checked&&key==='read_own')next.read_all=false;
    if(!checked&&(key==='read_own'||key==='read_all'))for(const k of ['review','export','restore'])next[k]=false;
    if(checked&&['review','export','restore'].includes(key))next.read_all=true;
    if(next.read_all)next.read_own=true;
    for(const k of clinicalKeys)if(!ceilings[k])next[k]=false;
    return next;
}
function clinicalDraftAgainstBaseline(values,baseline){const edits={};for(const k of clinicalKeys)if(values[k]!==baseline[k])edits[k]=values[k];return edits;}
function reconcileClinicalDrafts(target){
    for(const [id,edits] of target.clinicalChanges){
        const row=target.clinicalRows.get(id);if(!row){target.clinicalChanges.delete(id);continue;}
        const p=memberClinicalProjection(target,row);if(!p.active){target.clinicalChanges.delete(id);continue;}
        const values={...p.baseline,...edits};for(const k of clinicalKeys)if(!p.ceilings[k])values[k]=false;
        if(!values.read_all)for(const k of ['review','export','restore'])values[k]=false;else values.read_own=true;
        const next=clinicalDraftAgainstBaseline(values,p.baseline);if(Object.keys(next).length)target.clinicalChanges.set(id,next);else target.clinicalChanges.delete(id);
    }
}
function memberClinicalEntries(t){
    const result=[];
    for(const [id,edits] of t.clinicalChanges??[]){
        const r=t.clinicalRows.get(id);if(!r)throw coded('invalid_response');
        const p=memberClinicalProjection(t,r),permissions={...p.baseline,...edits};
        if(!sameClinicalPermissions(permissions,p.baseline))result.push({service_id:id,expected_service_revision:r.revision,expected_revision:r.clinicalRevision,permissions});
    }
    return result.sort((a,b)=>a.service_id.localeCompare(b.service_id));
}
function memberClinicalDraftValid(t){
    for(const v of memberClinicalEntries(t)){
        const p=memberClinicalProjection(t,t.clinicalRows.get(v.service_id));if(!p.active)return false;
        try{checkedPermissions(v.permissions,p.ceilings);}catch{return false;}
    }
    return true;
}
for(const [lang,copy] of Object.entries({"fr":{"archiveService":"Archiver le service","reactivateService":"Réactiver le service","archiveServiceConfirm":"Archiver ce service ? Les données et le quota sont conservés ; les opérations seront bloquées jusqu’à sa réactivation.","reactivateServiceConfirm":"Réactiver ce service et ses accès existants ?","serviceArchived":"Archivé","serviceArchiveDone":"État du service enregistré.","manageMfa":"Gérer la double authentification","mfaManageHelp":"Pour remplacer un authentificateur, ajoutez et vérifiez le nouveau avant de retirer l’ancien.","mfaAddFactor":"Ajouter / remplacer un authentificateur","mfaRemoveFactor":"Retirer cet authentificateur","mfaRemoveConfirm":"Retirer cet authentificateur ? La suppression du dernier facteur entraîne une nouvelle connexion.","mfaProofFactor":"Authentificateur de confirmation","mfaRemoved":"Authentificateur retiré."},"en":{"archiveService":"Archive service","reactivateService":"Reactivate service","archiveServiceConfirm":"Archive this service? Data and quota are retained; operations will be blocked until reactivation.","reactivateServiceConfirm":"Reactivate this service and its existing access rights?","serviceArchived":"Archived","serviceArchiveDone":"Service status saved.","manageMfa":"Manage two-factor authentication","mfaManageHelp":"To replace an authenticator, add and verify the new one before removing the old one.","mfaAddFactor":"Add / replace authenticator","mfaRemoveFactor":"Remove this authenticator","mfaRemoveConfirm":"Remove this authenticator? Removing the last factor requires signing in again.","mfaProofFactor":"Confirmation authenticator","mfaRemoved":"Authenticator removed."},"ar":{"archiveService":"أرشفة الخدمة","reactivateService":"إعادة تنشيط الخدمة","archiveServiceConfirm":"أرشفة هذه الخدمة؟ تُحفظ البيانات والحصة وتُحظر العمليات حتى إعادة التنشيط.","reactivateServiceConfirm":"إعادة تنشيط الخدمة وصلاحياتها الحالية؟","serviceArchived":"مؤرشفة","serviceArchiveDone":"تم حفظ حالة الخدمة.","manageMfa":"إدارة المصادقة الثنائية","mfaManageHelp":"لاستبدال تطبيق المصادقة، أضف التطبيق الجديد وتحقق منه قبل إزالة القديم.","mfaAddFactor":"إضافة / استبدال تطبيق المصادقة","mfaRemoveFactor":"إزالة تطبيق المصادقة","mfaRemoveConfirm":"إزالة تطبيق المصادقة؟ ستتطلب إزالة العامل الأخير تسجيل الدخول مجددًا.","mfaProofFactor":"عامل المصادقة للتأكيد","mfaRemoved":"تمت إزالة تطبيق المصادقة."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({"fr":{"inviteEmailSend":"Envoyer par e-mail","inviteEmailConfirm":"Envoyer le code confidentiel à l’adresse affichée ?","inviteEmailSent":"E-mail envoyé. Vérifiez la réception.","inviteEmailFailed":"Envoi non effectué. Transmettez le code manuellement.","inviteEmailUnknown":"Vérifiez la réception ou transmettez le code manuellement.","inviteEmailUnavailable":"Envoi par e-mail indisponible. Copiez le code.","inviteEmailForbidden":"Envoi non autorisé ou invitation invalide.","inviteEmailRate":"Limite d’envoi atteinte. Vous pouvez copier le code.","inviteEmailShare":"Copiez et conservez le code avant de terminer. Il est valable 48 h et ne pourra plus être récupéré après « Terminer ». En cas de perte, révoquez l’invitation puis créez-en une nouvelle.","mfaRemoveConfirm":"Retirer cet authentificateur ? Cette opération déconnecte tous vos appareils et nécessite une nouvelle connexion."},"en":{"inviteEmailSend":"Send by email","inviteEmailConfirm":"Send the confidential code to the displayed address?","inviteEmailSent":"Email sent. Check receipt.","inviteEmailFailed":"Email not sent. Share the code manually.","inviteEmailUnknown":"Check receipt or share the code manually.","inviteEmailUnavailable":"Email sending unavailable. Copy the code.","inviteEmailForbidden":"Sending not authorized or invitation invalid.","inviteEmailRate":"Sending limit reached. You can copy the code.","inviteEmailShare":"Copy and save the code before finishing. It is valid for 48 hours and cannot be retrieved after Done. If lost, revoke the invitation and create a new one.","mfaRemoveConfirm":"Remove this authenticator? This signs out all your devices and requires signing in again."},"ar":{"inviteEmailSend":"إرسال بالبريد الإلكتروني","inviteEmailConfirm":"إرسال الرمز السري إلى العنوان المعروض؟","inviteEmailSent":"تم إرسال البريد الإلكتروني. تحقق من وصوله.","inviteEmailFailed":"لم يتم إرسال البريد الإلكتروني. شارك الرمز يدويًا.","inviteEmailUnknown":"تحقق من الاستلام أو شارك الرمز يدويًا.","inviteEmailUnavailable":"إرسال البريد غير متاح. انسخ الرمز.","inviteEmailForbidden":"الإرسال غير مصرح به أو الدعوة غير صالحة.","inviteEmailRate":"تم بلوغ حد الإرسال. يمكنك نسخ الرمز.","inviteEmailShare":"انسخ الرمز واحتفظ به قبل الإنهاء. صالح لمدة 48 ساعة ولا يمكن استرجاعه بعد الإنهاء. إذا فُقد، ألغِ الدعوة وأنشئ دعوة جديدة.","mfaRemoveConfirm":"إزالة تطبيق المصادقة؟ سيؤدي ذلك إلى تسجيل الخروج من جميع أجهزتك وسيتطلب تسجيل الدخول مجددًا."}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{myAccount:'Mon compte',accountProfileTab:'Profil',accountEmailTab:'Adresse e-mail',accountPasswordTab:'Mot de passe',accountSecurityTab:'Sécurité',accountEmailStep1:'Étape 1 sur 2',accountEmailStep2:'Étape 2 sur 2',accountSessions:'Sessions du compte',accountConfirm:'Confirmer'},en:{myAccount:'My account',accountProfileTab:'Profile',accountEmailTab:'Email address',accountPasswordTab:'Password',accountSecurityTab:'Security',accountEmailStep1:'Step 1 of 2',accountEmailStep2:'Step 2 of 2',accountSessions:'Account sessions',accountConfirm:'Confirm'},ar:{myAccount:'حسابي',accountProfileTab:'الملف الشخصي',accountEmailTab:'البريد الإلكتروني',accountPasswordTab:'كلمة المرور',accountSecurityTab:'الأمان',accountEmailStep1:'الخطوة 1 من 2',accountEmailStep2:'الخطوة 2 من 2',accountSessions:'جلسات الحساب',accountConfirm:'تأكيد'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{accountMfaStep1:'Configurer votre application',accountMfaStep2:'Confirmer le code',accountMfaScan:'Scannez le QR code avec votre application d’authentification.'},en:{accountMfaStep1:'Set up your authenticator',accountMfaStep2:'Confirm the code',accountMfaScan:'Scan the QR code with your authenticator app.'},ar:{accountMfaStep1:'إعداد تطبيق المصادقة',accountMfaStep2:'تأكيد الرمز',accountMfaScan:'امسح رمز QR باستخدام تطبيق المصادقة.'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({fr:{emailChangeCancelled:'Demande de changement d’adresse annulée.',accountCancelEmail:'Annuler'},en:{emailChangeCancelled:'Email change request cancelled.',accountCancelEmail:'Cancel'},ar:{emailChangeCancelled:'تم إلغاء طلب تغيير البريد الإلكتروني.',accountCancelEmail:'إلغاء'}}))Object.assign(labels[lang],copy);
const ACCOUNT_VIEWS=['editProfileName','emailChange','password','accountSecurity','mfaManage','mfaSetup'];

for(const [lang,copy] of Object.entries({
 fr:{inviteCreateConfirm:'Confirmer la création de cette invitation ?',inviteJoinConfirm:'Confirmer l’acceptation de cette invitation ?',historyCategoryNav:'Catégories de l’historique'},
 en:{inviteCreateConfirm:'Confirm creating this invitation?',inviteJoinConfirm:'Confirm accepting this invitation?',historyCategoryNav:'History categories'},
 ar:{inviteCreateConfirm:'هل تؤكد إنشاء هذه الدعوة؟',inviteJoinConfirm:'هل تؤكد قبول هذه الدعوة؟',historyCategoryNav:'فئات السجل'}
}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({
 fr:{activityPeriodLabel:'Période (UTC)',activityOrgContext:'Contexte de l’organisation',activityContextMembers:'Membres actifs',activityCovered:'Services couverts',activityCoveredHelp:'Services dont vous pouvez consulter toutes les contributions / ensemble des services enregistrés dans l’organisation. Les statistiques cliniques portent uniquement sur les services couverts.',activityCurrent:'État actuel',activityNonDraft:'Contributions hors brouillons',activityReviewPending:'À examiner',activityServiceSplit:'Répartition',activityStatusDetail:'Voir les statuts',activityPeriodTitle:'Événements sur la période',activityStateTitle:'État actuel · hors brouillons',activityStatusSplit:'Répartition des contributions',activityNoCases:'Aucune contribution hors brouillon',activityTableTitle:'Détails par service',transferDetailTitle:'Détail du transfert reçu',inviteAcceptShort:'Accepter',inviteCodeHint:'Saisir le code d’invitation',serviceAdvanced:'Options avancées',workspaceOpenShort:'Ouvrir le service',memberFilterButton:'Filtres',directoryCategoryNav:'Membres et invitations',orgMembersShort:'Membres',directoryTabShort:'Membres / invitations'},
 en:{activityPeriodLabel:'Period (UTC)',activityOrgContext:'Organization context',activityContextMembers:'Active members',activityCovered:'Services covered',activityCoveredHelp:'Services where you can read all contributions / all services registered in the organization. Clinical statistics cover only authorized services.',activityCurrent:'Current workload',activityNonDraft:'Non-draft contributions',activityReviewPending:'Awaiting review',activityServiceSplit:'Breakdown',activityStatusDetail:'View statuses',activityPeriodTitle:'Events in the selected period',activityStateTitle:'Current workload · excluding drafts',activityStatusSplit:'Contribution status breakdown',activityNoCases:'No non-draft contributions',activityTableTitle:'Service breakdown',transferDetailTitle:'Received transfer details',inviteAcceptShort:'Accept',inviteCodeHint:'Enter invitation code',serviceAdvanced:'Advanced options',workspaceOpenShort:'Open service',memberFilterButton:'Filters',directoryCategoryNav:'Members and invitations',orgMembersShort:'Members',directoryTabShort:'Members / invites'},
 ar:{activityPeriodLabel:'الفترة (UTC)',activityOrgContext:'سياق المؤسسة',activityContextMembers:'الأعضاء النشطون',activityCovered:'الخدمات المشمولة',activityCoveredHelp:'الخدمات التي يمكنك قراءة جميع مساهماتها / جميع الخدمات المسجلة في المؤسسة. الإحصاءات السريرية تشمل الخدمات المصرح بها فقط.',activityCurrent:'الحالة الحالية',activityNonDraft:'المساهمات دون المسودات',activityReviewPending:'بانتظار المراجعة',activityServiceSplit:'التوزيع',activityStatusDetail:'عرض الحالات',activityPeriodTitle:'الأحداث خلال الفترة المحددة',activityStateTitle:'الحالة الحالية دون المسودات',activityStatusSplit:'توزيع حالات المساهمات',activityNoCases:'لا مساهمات خارج المسودات',activityTableTitle:'التفاصيل حسب الخدمة',transferDetailTitle:'تفاصيل التحويل الوارد',inviteAcceptShort:'قبول',inviteCodeHint:'أدخل رمز الدعوة',serviceAdvanced:'خيارات متقدمة',workspaceOpenShort:'فتح الخدمة',memberFilterButton:'عوامل التصفية',directoryCategoryNav:'الأعضاء والدعوات',orgMembersShort:'الأعضاء',directoryTabShort:'الأعضاء / الدعوات'}
}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({
 fr:{servicePaneSafetyInfo:'Connexion requise. Les dossiers personnels restent séparés.',backupIntro:'Les sauvegardes sont chiffrées et liées au service. Elles ne restaurent pas les comptes ni les habilitations.',notificationsHelp:'Décisions et demandes à examiner. Choisissez une période et actualisez pour les nouveaux événements. Connexion requise.',backupV2Help:'Format standard : 1 Mio et 2 048 lignes par table. Export segmenté si le navigateur le permet.',backupV2Unsupported:'Ce navigateur permet uniquement l’export standard.',notificationOnlyUnread:'Non lues uniquement',notificationAll:'Toutes les notifications',backupStandardHelp:'Format standard : 1 Mio et 2 048 lignes par table. Le fichier est vérifié avant restauration.',backupReceiptShort:'Reçus de restauration'},
 en:{servicePaneSafetyInfo:'Connection required. Personal records remain separate.',backupIntro:'Backups are encrypted and bound to the service. They do not restore accounts or permissions.',notificationsHelp:'Decisions and review requests. Choose a date range and refresh for new events. Connection required.',backupV2Help:'Standard format: 1 MiB and 2,048 rows per table. Segmented export when supported.',backupV2Unsupported:'This browser supports standard export only.',notificationOnlyUnread:'Unread only',notificationAll:'All notifications',backupStandardHelp:'Standard format: 1 MiB and 2,048 rows per table. The file is verified before restoration.',backupReceiptShort:'Restore receipts'},
 ar:{servicePaneSafetyInfo:'الاتصال مطلوب. تبقى السجلات الشخصية منفصلة.',backupIntro:'النسخ الاحتياطية مشفرة ومرتبطة بالخدمة. لا تستعيد الحسابات أو الصلاحيات.',notificationsHelp:'القرارات وطلبات المراجعة. اختر الفترة وحدّث لعرض الأحداث الجديدة. الاتصال مطلوب.',backupV2Help:'التنسيق القياسي: 1 ميبي بايت و2048 صفاً لكل جدول. تصدير مجزأ عند توفر الدعم.',backupV2Unsupported:'يدعم هذا المتصفح التصدير القياسي فقط.',notificationOnlyUnread:'غير المقروءة فقط',notificationAll:'كل الإشعارات',backupStandardHelp:'التنسيق القياسي: 1 ميبي بايت و2048 صفاً لكل جدول. يُتحقق من الملف قبل الاستعادة.',backupReceiptShort:'إيصالات الاستعادة'}
}))Object.assign(labels[lang],copy);
for(const lang of ['fr','en','ar']){
    labels[lang].backupSafetyIntro=labels[lang].backupIntro+' '+labels[lang].servicePaneSafetyInfo;
    labels[lang].notificationsSafetyHelp=labels[lang].notificationsHelp;
}
for(const [lang,copy] of Object.entries({
 fr:{notificationArchiveNote:'Avant les 30 derniers jours, l’état de lecture peut ne plus être conservé. Ces événements restent consultables dans Toutes les notifications.',notificationUnknownRead:'État non conservé',notificationKnownUnread:'Non lues (état disponible)',notificationDateRange:'Période UTC (366 jours maximum par recherche)',notificationMode:'Afficher',restoreLaunch:'Vérifier',restoreSegmentedShort:'Format segmenté',restorePick:'Sélectionner une archive',backupCountLots:'Lots',backupCountContributions:'Contributions',backupCountEvents:'Événements',backupCountEvidence:'Preuves',backupCountRequests:'Demandes',backupCountItems:'Éléments',backupCountDecisions:'Décisions',backupCountMaterializations:'Matérialisations',fentonSharedUnsupported:'La collaboration Fenton 2025 est actuellement suspendue par le serveur. Les autres référentiels restent pleinement disponibles.',fentonEvidenceRequired:'Résultat Fenton 2025 manquant ou non associé à la révision courante de cette observation.'},
 en:{notificationArchiveNote:'Read status may no longer be retained before the last 30 days. These events remain available under All notifications.',notificationUnknownRead:'Status not retained',notificationKnownUnread:'Unread (known status)',notificationDateRange:'UTC range (up to 366 days per search)',notificationMode:'Show',restoreLaunch:'Check',restoreSegmentedShort:'Segmented format',restorePick:'Select an archive',backupCountLots:'Lots',backupCountContributions:'Contributions',backupCountEvents:'Events',backupCountEvidence:'Evidence',backupCountRequests:'Requests',backupCountItems:'Items',backupCountDecisions:'Decisions',backupCountMaterializations:'Materializations',fentonSharedUnsupported:'Collaborative Fenton 2025 is currently paused by the server. Other reference profiles remain fully available.',fentonEvidenceRequired:'Missing Fenton 2025 result or no evidence matching the current observation revision.'},
 ar:{notificationArchiveNote:'قد لا تكون حالة القراءة محفوظة قبل آخر 30 يوماً. تبقى هذه الأحداث متاحة ضمن كل الإشعارات.',notificationUnknownRead:'الحالة غير محفوظة',notificationKnownUnread:'غير المقروءة (الحالة معروفة)',notificationDateRange:'فترة UTC (366 يوماً كحد أقصى لكل بحث)',notificationMode:'عرض',restoreLaunch:'تحقق',restoreSegmentedShort:'التنسيق المجزأ',restorePick:'اختر الأرشيف',backupCountLots:'الدفعات',backupCountContributions:'المساهمات',backupCountEvents:'الأحداث',backupCountEvidence:'الأدلة',backupCountRequests:'الطلبات',backupCountItems:'العناصر',backupCountDecisions:'القرارات',backupCountMaterializations:'التنفيذ',fentonSharedUnsupported:'التعاون عبر فنتون 2025 موقوف مؤقتاً من الخادم. تبقى المراجع الأخرى متاحة بالكامل.',fentonEvidenceRequired:'نتيجة فنتون 2025 مفقودة أو غير مرتبطة بالمراجعة الحالية لهذه الملاحظة.'}
}))Object.assign(labels[lang],copy);

// R0.155: bounded in-memory presentation only, never clinical observations, backup
// archives, recovery journals or authorization decisions. Lifetime follows the workspace.
class ServicePaneMemory{
    #entries=new Map();
    put(key,workspace,context,value){
        if(!['lots','activity','notifications','backup','backupReceipts'].includes(key)||!workspace||!context||(key==='backup'&&value!==true))return;
        this.#entries.set(key,{workspace,context:JSON.stringify(context),value});
    }
    get(key,workspace,context){
        const item=this.#entries.get(key);if(!item)return null;
        if(item.workspace!==workspace||item.context!==JSON.stringify(context)){this.#entries.delete(key);return null;}
        return item.value;
    }
    drop(key){this.#entries.delete(key);}
    clear(){this.#entries.clear();}
}
for(const [lang,copy] of Object.entries({fr:{historyInvitationsShort:'Membres invités',historyMembersShort:'Membres de l’organisation',historyAssignmentsShort:'Affectations',tabActivity:'Activité de l’organisation',orgActivity:'Activité de l’organisation',serviceAccess:'Accéder'},en:{historyInvitationsShort:'Invited members',historyMembersShort:'Organization members',historyAssignmentsShort:'Assignments',tabActivity:'Organization activity',orgActivity:'Organization activity',serviceAccess:'Access'},ar:{historyInvitationsShort:'الأعضاء المدعوون',historyMembersShort:'أعضاء المؤسسة',historyAssignmentsShort:'التعيينات',tabActivity:'نشاط المؤسسة',orgActivity:'نشاط المؤسسة',serviceAccess:'دخول'}}))Object.assign(labels[lang],copy);
for(const [lang,copy] of Object.entries({
 fr:{lotOverview:'Aperçu',lotRecovery:'Reprise chiffrée',lotTransfers:'Transferts',lotReceived:'Transferts reçus',lotSent:'Transferts envoyés',lotRows:'Contributions sur cette page',lotQueueLocked:'File verrouillée',lotQueueReady:'File prête',lotQueuePending:'Reprise en attente',lotQueueUnavailable:'File indisponible',lotVisit:'Sujet & visite',lotMeasures:'Mesures',lotReferences:'Référentiels',lotClinical:'Clinique',lotExtras:'Compléments',lotVerify:'Vérifier',lotSummary:'Résumé de la visite',lotDraftLocal:'Saisie en cours',lotComputed:'Calcul effectué',lotReviewFirst:'Calculez et vérifiez les valeurs avant l’enregistrement.',lotPrevious:'Précédent',lotNext:'Suivant',lotOptional:'Aucune mesure complémentaire applicable à ce référentiel.',lotSafety:'Les dossiers personnels restent séparés. Aucun transfert automatique ni copie locale professionnelle.',lotQueueInfo:'Les nouvelles écritures sont conservées avant envoi. Les requêtes non confirmées restent chiffrées et leur rejeu est explicite. Terminez d’abord toute reprise ancienne.',lotTransferScope:'Transferts visibles sur cette page selon les droits du compte.',lotScopeNotice:'Le fichier est lié au compte, à l’organisation, au service et au lot d’origine. Une autorisation valide est nécessaire pour reprendre.'},
 en:{lotOverview:'Overview',lotRecovery:'Encrypted recovery',lotTransfers:'Transfers',lotReceived:'Received transfers',lotSent:'Sent transfers',lotRows:'Contributions on this page',lotQueueLocked:'Queue locked',lotQueueReady:'Queue ready',lotQueuePending:'Recovery pending',lotQueueUnavailable:'Queue unavailable',lotVisit:'Subject & visit',lotMeasures:'Measurements',lotReferences:'References',lotClinical:'Clinical',lotExtras:'Additional',lotVerify:'Verify',lotSummary:'Visit summary',lotDraftLocal:'Editing',lotComputed:'Calculated',lotReviewFirst:'Calculate and verify values before saving.',lotPrevious:'Previous',lotNext:'Next',lotOptional:'No additional measurements applicable to this reference.',lotSafety:'Personal records remain separate. No automatic transfer or local professional copy.',lotQueueInfo:'New writes are persisted before submission. Unconfirmed requests stay encrypted and replay is explicit. Complete legacy recovery first.',lotTransferScope:'Transfers visible on this page according to account permissions.',lotScopeNotice:'The file is bound to its original account, organization, service and lot. Valid authorization is required to resume.'},
 ar:{lotOverview:'نظرة عامة',lotRecovery:'الاستعادة المشفرة',lotTransfers:'التحويلات',lotReceived:'التحويلات الواردة',lotSent:'التحويلات الصادرة',lotRows:'المساهمات في هذه الصفحة',lotQueueLocked:'القائمة مقفلة',lotQueueReady:'القائمة جاهزة',lotQueuePending:'استعادة معلقة',lotQueueUnavailable:'القائمة غير متاحة',lotVisit:'الموضوع والزيارة',lotMeasures:'القياسات',lotReferences:'المراجع',lotClinical:'التقييم السريري',lotExtras:'قياسات إضافية',lotVerify:'التحقق',lotSummary:'ملخص الزيارة',lotDraftLocal:'إدخال جارٍ',lotComputed:'تم الحساب',lotReviewFirst:'احسب وتحقق من القيم قبل الحفظ.',lotPrevious:'السابق',lotNext:'التالي',lotOptional:'لا قياسات إضافية تنطبق على هذا المرجع.',lotSafety:'تبقى السجلات الشخصية منفصلة. لا نقل تلقائي ولا نسخ محلية مهنية.',lotQueueInfo:'تحفظ العمليات الجديدة قبل الإرسال. تبقى الطلبات غير المؤكدة مشفرة وتتم إعادتها صراحة. أكمل الاستعادة القديمة أولاً.',lotTransferScope:'التحويلات الظاهرة في هذه الصفحة حسب صلاحيات الحساب.',lotScopeNotice:'الملف مرتبط بالحساب والمؤسسة والخدمة والدفعة الأصلية. يلزم تصريح صالح للاستعادة.'}
}))Object.assign(labels[lang],copy);
class CollaborationAccountPanel{
    #accountReturn=null;
    #mfaRemoveTarget=null;
    #servicePageData=null;
    #metadataTarget=null;#memberFilters=null;
    #dialog;#pageDialog;#actionDialog;#startup=null;#restoreAttempted=false;#openEpoch=0;#startupOpenEpoch=0;#paneReading=false;#quietBusy=false;#orgLoading=false;#renderedOrg=null;#renderedPane=null;#pageHost=null;#desktopTop=null;#client=null;#lang='en';#view='login';#email='';#busy=false;#message='';#infoTimer=null;#activeInfo=null;#activeInfoTip=null;#backdropPointer=false; #mfaDeferred=false;#orgPane='services';#inviteFormOpen=false; #orgListCollapsed=false;#mobileOrgListCollapsed=false;#myInvitationsOpen=false;#treeInbox=false;#treeGroups=new Map();#treeServicesOpen=true;#accountSecurityOpen=false;#factors=[];#enrollment=null;#opener=null;#keys=new RequestKeys();
     #memberDisplaySize=0;#inviteDisplaySize=0;#adminFitTimer=null;#members=[];#memberCursor=null;#memberTotal=0;#memberDirectoryTotal=null;#memberTarget=null;#membersOpen=false;#memberService=null;#memberPreferredService=null;
    #historyKind='invitations';#directoryKind='members';#historyMenu=null;#historyPages=new Map();#warmTimer=null;#warmFlight=null;#warmAbort=null;#warmTarget=null;#warmOrg=null;#warmSteps=new Set();#warmFailures=new Set();#landingCatalog=new Map();#profileSnapshot=null;
    #navigationAhead=new NavigationReadAhead(()=>Date.now(),24);#navigationRead=false;#aheadTimer=null;#aheadFlight=null;#aheadAbort=null;#aheadKey=null;#aheadEpoch=0;#professionalAheadTimer=null;#paginationTimers=new Set();
    #invitations=[];#inviteCursor=null;#inviteTotal=0;#inviteHistoryRows=[];#inviteHistoryPage=1;#inviteHistoryTotal=0;#inviteOpen=false;#inviteHistoryOpen=false;#inviteAttempt=new InvitationAttempt();#inviteDelivery=null;#inviteCodeHidden=false;#inviteCopyState='';
    #ownershipOffers=[];#ownershipOpen=false;
    #clinicalTarget=null;#clinicalContext=null;
    #workspace=null;#workspaceContext=null;#workspaceOpening=null;#lots=[];#lotCursor=null;#servicePresentation={activity:null,notifications:null};#servicePaneMemory=new ServicePaneMemory();
    #clinicalUI=null;#lot=null;#contributions=[];#contributionCursor=null;#editor=null;#contributionHistory=null;#preview=null;#clinicalRequests=new PendingClinicalWrite();#lotRefreshPending=false;#transferPreview=null;#transferInbox=null;#transferWrite=new PendingTransferWrite();#sessionRecovery=new SessionCreationRecovery();#durablePassword=null;#durablePending=false;#durableAvailable=false;#durableCleanup=false;#activity=null;#backup=null;#autoBackupTimer=null;
    #queuePending=false;#queueAvailable=false;#queueHead=null;#queuePassword=null;#orgActivity=null;#notifications=null;#pendingInvites=null;#joinTarget=null;#platformOverview=null;
     #authCaptcha=null;#orgs=[];#services=[];#accounts=[];#org=null;#quota=null;#accountQuota=null;#platform=false;#orgCursor=null;#serviceCursor=null;#accountCursor=null;#target=null;#loaded=false;#resendUntil=0;#resendTimer=null;#factorId=null;#factorsLoaded=false;#emailChange=null;#emailConfirmed=new Set();#passwordCodeRequired=false;#passwordCodeUntil=0;
    static label(lang){return labels[locale(lang)].account;}
    static navigationLabel(lang,kind){return labels[locale(lang)][kind==='inbox'?'myInvitations':'orgs'];}
    static entryCopy(lang,status){
        const copy={
            fr:{signed_out:['Connectez-vous pour accéder à vos organisations, services et invitations.','Se connecter ou créer un compte'],restoring:[labels.fr.restoringSession,''],ready:['Accédez à vos organisations, services et invitations.','Ouvrir l’espace collaboratif'],continue:['Poursuivez la vérification de votre compte.','Continuer']},
            en:{signed_out:['Sign in to access your organizations, services and invitations.','Sign in or create an account'],restoring:[labels.en.restoringSession,''],ready:['Access your organizations, services and invitations.','Open collaboration workspace'],continue:['Continue verifying your account.','Continue']},
            ar:{signed_out:['سجّل الدخول للوصول إلى مؤسساتك وخدماتك ودعواتك.','تسجيل الدخول أو إنشاء حساب'],restoring:[labels.ar.restoringSession,''],ready:['ادخل إلى مؤسساتك وخدماتك ودعواتك.','فتح مساحة التعاون'],continue:['تابع التحقق من حسابك.','متابعة']}
        }[locale(lang)];
        const loading=status==='restoring',text=copy[Object.hasOwn(copy,status)?status:'signed_out'];
        return {message:text[0],action:text[1],loading};
    }
    constructor(dialog,clinicalUI=null){
        this.#dialog=this.#pageDialog=dialog;this.#clinicalUI=clinicalUI;
        this.#actionDialog=document.createElement('dialog');this.#actionDialog.id='collaboration-action-dialog';this.#actionDialog.setAttribute('aria-labelledby','collaboration-action-dialog-title');document.body.append(this.#actionDialog);
        this.#bindSurface(dialog);this.#bindSurface(this.#actionDialog);
        // R0.157: hiding a tab does not change the verified workspace identity.
        window.addEventListener('offline',()=>{this.#servicePaneMemory.clear();this.#landingCatalog=new Map();this.#warmAbort?.abort();this.#aheadAbort?.abort();});
        const resumeWarm=()=>{if(this.#client?.state.phase==='ready'&&this.#canSpeculate()){this.#scheduleWarm();this.#scheduleProfessionalAhead();}};
        window.addEventListener('online',resumeWarm);document.addEventListener('visibilitychange',resumeWarm);
        document.addEventListener('pointerdown',e=>{const h=this.#historyMenu;if(h&&!h.trigger.contains(e.target)&&!h.menu.contains(e.target))this.#closeHistoryMenu();},true);
        window.addEventListener('resize',()=>{this.#closeHistoryMenu();this.#hideInfo();this.#syncDesktopHeader();this.#scheduleAdminFit();globalThis.ZScoreNotices?.refresh();});
        window.matchMedia('(max-width: 760px)').addEventListener?.('change',()=>{if(this.#pageDialog.open&&this.#view==='spaces'&&this.#client?.state.phase==='ready'&&!this.#busy){this.#accountSecurityOpen=false;this.#render();}});
    }
    #bindSurface(dialog){
        const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
        dialog.addEventListener('pointerdown',e=>{this.#backdropPointer=outside(e);if(!e.target.closest?.('.collab-info'))this.#hideInfo();if(!e.target.closest?.('.collab-security-more')){const menu=dialog.querySelector('.collab-security-more[open]');if(menu){menu.open=false;this.#accountSecurityOpen=false;}}});
        dialog.addEventListener('pointercancel',()=>{this.#backdropPointer=false;});
        dialog.addEventListener('scroll',e=>{if(this.#historyMenu&&!this.#historyMenu.menu.contains(e.target))this.#closeHistoryMenu();if(this.#activeInfoTip&&!this.#activeInfoTip.contains(e.target))this.#hideInfo();},true);
        dialog.addEventListener('click',async e=>{const startedOutside=this.#backdropPointer;this.#backdropPointer=false;if(!e.target.closest?.('.collab-info'))this.#hideInfo();if(!outside(e))return;e.preventDefault();if(startedOutside&&dialog.classList.contains('collab-dashboard')&&window.matchMedia('(max-width: 680px)').matches&&!this.#busy&&!this.#enrollment&&await this.#mayLeaveClinical())dialog.close();});
        dialog.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.#activeInfo){e.preventDefault();e.stopPropagation();this.#hideInfo();}});
        // A native file input emits a bubbling cancel event when its picker is dismissed.
        // Only the dialog's own cancel event is a request to leave the current workspace.
        dialog.addEventListener('cancel',async e=>{if(e.target!==dialog)return;e.preventDefault();if(dialog===this.#dialog&&this.#accountReturn){this.#closeAccount();return;}if(this.#busy||this.#enrollment)return;if(this.#view==='memberEdit'&&this.#memberTarget&&memberDraftCount(this.#memberTarget)&&!await this.#confirm('memberDraftDiscard'))return;if(!await this.#mayLeaveClinical()||this.#busy||this.#enrollment||!dialog.open)return;if(this.#pageHost?.isConnected&&this.#client?.state.phase==='ready'){if(this.#workspace&&['workspace','contributions'].includes(this.#view))this.#clearWorkspace();await this.#switch('spaces');}else dialog.close();});
        dialog.addEventListener('close',()=>{if(dialog.open||dialog!==this.#dialog)return;this.#closeHistoryMenu();if(dialog===this.#actionDialog){if(this.#client?.state.phase==='ready')this.#switch('spaces');return;}this.#clearDesktopHeader();this.#pageHost?.classList.remove('has-live-panel');this.#myInvitationsOpen=false;this.#accountSecurityOpen=false;this.#resetPasswordCode();this.#hideInfo();this.#backdropPointer=false;this.#clearInviteNotices();globalThis.ZScoreNotices?.clear('collaboration');this.#sessionRecovery.clear();this.#authCaptcha?.dispose();this.#authCaptcha=null;dialog.replaceChildren();this.#clearWorkspace();if(['workspace','contributions'].includes(this.#view))this.#view='spaces';this.#inviteDelivery=null;this.#message='';clearInterval(this.#resendTimer);this.#resendTimer=null;this.#opener?.focus({preventScroll:true});});
    }
    get sessionStatus(){return this.#client?.state.phase||'signed_out';}
    get entryStatus(){
        this.#initClient();
        if(this.#startup||(!this.#restoreAttempted&&this.#client.state.phase==='signed_out'&&this.#client.hasStoredSession))return 'restoring';
        const phase=this.#client.state.phase;
        return phase==='signed_out'?'signed_out':phase==='ready'?'ready':'continue';
    }
    #syncPageEntry(){
        const host=this.#pageHost;if(!host?.isConnected)return;
        const copy=CollaborationAccountPanel.entryCopy(this.#lang,this.entryStatus),entry=host.querySelector('.collab-page-entry');
        if(copy.loading)host.setAttribute('aria-busy','true');else host.removeAttribute('aria-busy');
        if(!entry)return;
        entry.classList.toggle('collab-session-loading',copy.loading);
        const p=entry.querySelector('p');if(p){p.textContent=copy.message;p.setAttribute('role','status');}
        const b=entry.querySelector('button');if(b){b.textContent=copy.action;b.disabled=copy.loading;b.hidden=copy.loading;}
    }
    #initClient(){
        if(!this.#client){
            let authStorage=null;try{authStorage=window.localStorage;}catch{}
            this.#client=new window.CollaborationClient({publishableKey:PUBLISHABLE_KEY,authStorage,reuseVerifiedReads:true,createClient:(url,key,opts)=>window.supabase.createClient(url,key,{...opts,global:{fetch:boundedFetch(window.fetch.bind(window))}})});
        }
    }
    prepare(lang){
        this.#lang=locale(lang);this.#initClient();
        if(this.#startup)return this.#startup;
        if(this.#client.state.phase!=='signed_out'||!this.#client.hasStoredSession)return Promise.resolve();
        this.#restoreAttempted=true;
        this.#startup=(async()=>{
            try{const state=await this.#client.restoreSession();if(state.accountId)await this.#afterAuth();}
            catch(e){this.#message=this.#error(e);}
            finally{this.#startup=null;this.#syncPageEntry();this.#scheduleWarm();}
        })();
        return this.#startup;
    }
    #landingPreview(){
        return !!this.#startup&&this.#startupOpenEpoch===this.#openEpoch&&this.#startupOpenEpoch>0&&!!this.#pageHost?.isConnected&&this.#client.state.phase==='ready'&&this.#loaded&&this.#view==='spaces';
    }
    #paintRestoringLanding(){if(this.#landingPreview()&&!this.#busy)this.#render();}
    async open(lang,opener,host=null){
        const epoch=++this.#openEpoch;
        if(host)this.attachPage(host,lang);
        this.#lang=locale(lang);this.#opener=opener;
        this.#initClient();
        if(this.#startup||this.#client.hasStoredSession&&this.#client.state.phase==='signed_out'){
            this.#startupOpenEpoch=epoch;const startup=this.prepare(lang);this.#syncPageEntry();this.#paintRestoringLanding();
            await startup;
            if(epoch!==this.#openEpoch||host&&!this.#pageHost?.isConnected)return;
            if(host)this.#opener=this.#pageHost.querySelector('button[data-action="collaboration-account"]')||this.#opener;
            this.#syncPageEntry();
        }
        if(this.#client.state.phase==='ready'&&!this.#loaded){
            this.#view='spaces';this.#render();void this.#run(()=>this.#loadOrgs(null),{quiet:true});return;
        }
        this.#render();this.#scheduleWarm();this.#scheduleProfessionalAhead();
    }
    attachPage(host,lang){
        this.#pageHost=host;this.#lang=locale(lang);this.#syncPageEntry();
        if(this.#pageDialog.classList.contains('collab-page-mode')&&this.#pageDialog.open){host.append(this.#pageDialog);host.classList.add('has-live-panel');this.#syncDesktopHeader();}
    }
    #clearDesktopHeader(){
        if(this.#desktopTop){this.#desktopTop.remove();this.#desktopTop=null;}
        const context=document.getElementById('collaboration-header-context');if(context){context.replaceChildren();context.hidden=true;}
    }
    #syncDesktopHeader(){
        const d=this.#pageDialog,slot=document.getElementById('collaboration-header-account'),context=document.getElementById('collaboration-header-context');
        const top=this.#desktopTop||d.querySelector(':scope > .collab-top');
        const pageTitle=document.querySelector('.workspace-topbar .page-title-group h1');if(pageTitle&&this.#pageHost?.isConnected&&d.open&&d.classList.contains('collab-dashboard')){let titleButton=pageTitle.querySelector('.collab-page-title-toggle');if(!titleButton){titleButton=this.#el('button',pageTitle.textContent,'collab-page-title-toggle');titleButton.type='button';titleButton.addEventListener('click',()=>{if(this.#listCollapsed())this.#toggleOrgList();});pageTitle.replaceChildren(titleButton);}titleButton.setAttribute('aria-expanded',String(!this.#listCollapsed()));titleButton.setAttribute('aria-controls','collab-organization-list');titleButton.title=this.#t('showOrgList');}
        const desktop=!!(slot&&this.#pageHost?.isConnected&&d.open&&d.classList.contains('collab-page-mode')&&d.classList.contains('collab-dashboard')&&window.matchMedia('(min-width: 761px)').matches);
        for(const b of document.querySelectorAll('[data-action=collaboration-root]'))b.setAttribute('aria-pressed',String(b.dataset.kind===(this.#treeInbox?'inbox':'orgs')));
        if(!desktop){
            if(this.#desktopTop){d.prepend(this.#desktopTop);this.#desktopTop=null;}
            if(context){context.replaceChildren();context.hidden=true;}return;
        }
        if(top&&top.parentElement!==slot){slot.append(top);this.#desktopTop=top;}
        if(context){
            context.replaceChildren();context.hidden=!this.#org&&!this.#treeInbox;context.setAttribute('aria-label',this.#t('dashboardOrgNav'));
            const segment=(label,action=null)=>{const slash=this.#el('span','/','collab-context-separator');slash.setAttribute('aria-hidden','true');const item=this.#el(action?'button':'strong',label,'collab-header-org-name collab-header-path-segment');item.dir='auto';item.title=label;if(action){item.type='button';item.addEventListener('click',action);}context.append(slash,item);return item;};
            if(this.#treeInbox){segment(this.#t('myInvitations'));}
            else if(this.#org){const separator=this.#el('span','/','collab-context-separator');separator.setAttribute('aria-hidden','true');const org=this.#el('strong',this.#org.name,'collab-header-org-name');org.dir='auto';org.title=this.#org.name;const meta=this.#el('button','','collab-header-org-meta collab-header-org-toggle');meta.type='button';meta.setAttribute('aria-expanded',String(!this.#listCollapsed()));meta.setAttribute('aria-controls','collab-organization-list');meta.title=this.#t(this.#listCollapsed()?'showOrgList':'hideOrgList');meta.append(org);meta.addEventListener('click',()=>this.#toggleOrgList());context.append(separator,meta);
                const w=this.#workspace,ctx=this.#workspaceContext;if(w&&ctx&&['workspace','contributions'].includes(this.#view)&&w.org===this.#org&&w.scope.accountId===this.#client.state.accountId){segment(this.#t('services'),()=>void this.#treeNavigateOrg('services',this.#org));const slash=this.#el('span','/','collab-context-separator');slash.setAttribute('aria-hidden','true');const service=this.#el('div','','collab-header-org-meta collab-header-service-context'),name=this.#el('strong',w.service.name,'collab-header-org-name');name.dir='auto';name.title=w.service.name;service.append(name);context.append(slash,service);const active=this.#workspaceOpening??(this.#backup?'backup':this.#activity?'activity':this.#notifications?'notifications':'lots'),keys={lots:'workspaceLotsTab',activity:'serviceNavActivity',notifications:'serviceNavNotifications',backup:'serviceNavBackup'};segment(this.#t(keys[active]),this.#view==='contributions'?()=>this.#pageDialog.querySelector('[data-workspace-pane=lots]')?.click():null);if(this.#view==='contributions'&&this.#lot){const lotSlash=this.#el('span','/','collab-context-separator'),lot=this.#el('strong',this.#lot.name,'collab-header-org-name collab-header-lot-context');lotSlash.setAttribute('aria-hidden','true');lot.dir='auto';lot.title=this.#lot.name;context.append(lotSlash,lot);if(this.#editor)segment(this.#t(this.#editor.row?'edit':'newContribution'));else if(this.#transferInbox)segment(this.#t('lotTransfers'));else if(this.#transferPreview)segment(this.#t('transferPrepare'));}}else{const key={services:'services',activity:'tabActivity',members:'membersInvitations',ownership:'tabSettings',history:'tabHistory'}[this.#orgPane];if(key)segment(this.#t(key));if(this.#orgPane==='members')segment(this.#t(this.#directoryKind==='invitations'?'invitations':'orgMembersTitle'));if(this.#orgPane==='history')segment(this.#t({invitations:'historyInvitationsShort',members:'historyMembersShort',assignments:'historyAssignmentsShort'}[this.#historyKind]));}
            }
            context.lastElementChild?.setAttribute('aria-current','page');
        }
    }
    parkPage(){
        if(this.#desktopTop){this.#pageDialog.prepend(this.#desktopTop);this.#desktopTop=null;}
        if(this.#pageDialog.classList.contains('collab-page-mode')&&this.#pageDialog.parentElement!==document.body)document.body.append(this.#pageDialog);
    }
    canApplyReleaseUpdate(){return !this.#busy&&!this.#leaveRisk()&&!this.#enrollment&&!this.#actionDialog.open&&!this.#inviteFormOpen&&!this.#inviteDelivery&&!this.#inviteAttempt.organization&&!this.#memberTarget&&!this.#accountReturn&&!this.#backup&&(!this.#pageDialog.open||['spaces','workspace','contributions','login'].includes(this.#view));}
    async leavePage(){
        if(this.#busy||this.#enrollment||this.#actionDialog.open||!await this.#mayLeaveClinical()||this.#busy||this.#enrollment)return false;
        const d=this.#pageDialog;
        if(this.#actionDialog.open)return false;
        ++this.#openEpoch;this.#clearDesktopHeader();this.#pageHost?.classList.remove('has-live-panel');this.#pageHost=null;this.#orgListCollapsed=false;this.#mobileOrgListCollapsed=false;
        if(d.open)d.close();document.body.append(d);d.classList.remove('collab-page-mode');d.removeAttribute('role');
        this.#clearWorkspace();this.#view=this.#client?.state.phase==='ready'?'spaces':'login';
        return true;
    }
    #present(){
        const d=this.#dialog,inline=!!this.#pageHost?.isConnected&&this.#client.state.phase==='ready'&&!['password','emailChange','mfaSetup','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view);
        if(d===this.#actionDialog){if(!d.open)d.showModal();return;}
        const changed=d.classList.contains('collab-page-mode')!==inline;
        if(changed&&d.open)d.close();
        d.classList.toggle('collab-page-mode',inline);
        this.#pageHost?.classList.toggle('has-live-panel',inline);
        if(inline){d.setAttribute('role','region');if(d.parentElement!==this.#pageHost)this.#pageHost.append(d);if(!d.open)d.show();}
        else{d.removeAttribute('role');if(d.parentElement!==document.body)document.body.append(d);if(!d.open)d.showModal();}
    }
    #t(key){return labels[this.#lang][key]??labels.en[key]??key;}
    #clearInviteNotices(){globalThis.ZScoreNotices?.clear('invitation');}
    #notify(key,kind='info',duration,scope='collaboration'){
        globalThis.ZScoreNotices?.push(this.#t(key),{kind,duration,scope});
    }
    #notifyInvitation(key,error=false,duration=6500){
        this.#notify(key,error?'error':key==='inviteEmailShare'?'warning':'success',duration,'invitation');
    }
    #placeBubble(popup,anchor,operation=false){
        const a=anchor.getBoundingClientRect(),b=popup.getBoundingClientRect(),margin=12,gap=10,vw=document.documentElement.clientWidth,vh=window.innerHeight;
        const center=a.left+a.width/2,x=Math.max(margin,Math.min(center-b.width/2,vw-b.width-margin));
        let y=a.top-gap-b.height,side='top';
        if(y<margin){if(!operation&&a.bottom+gap+b.height<=vh-margin){y=a.bottom+gap;side='bottom';}else if(operation&&a.bottom+gap+b.height<=vh-margin){y=a.bottom+gap;side='bottom';}else{y=margin;side='inside';}}
        popup.style.left=x+'px';popup.style.top=Math.max(margin,Math.min(y,vh-b.height-margin))+'px';
        popup.style.setProperty('--collab-bubble-arrow',Math.max(12,Math.min(center-x,b.width-12))+'px');popup.dataset.side=side;
    }
    #el(tag,copy='',cls=''){const e=document.createElement(tag);if(copy)e.textContent=copy;if(cls)e.className=cls;return e;}
    #p(parent,copy,cls=''){const e=this.#el('p',copy,cls);parent.append(e);return e;}
    #button(parent,key,fn,primary=false){const b=this.#el('button',this.#t(key),'btn'+(primary?' primary':''));b.type='button';b.disabled=this.#busy;b.addEventListener('click',()=>fn());parent.append(b);return b;}
    #link(parent,key,fn){
        const b=this.#el('button',this.#t(key),'collab-link');b.type='button';b.disabled=this.#busy;b.addEventListener('click',fn);parent.append(b);return b;
    }
    #hideInfo(){
        clearTimeout(this.#infoTimer);this.#infoTimer=null;
        const wrap=this.#activeInfo,tip=this.#activeInfoTip;this.#activeInfo=null;this.#activeInfoTip=null;
        if(tip){if(tip.hasAttribute('popover')){try{tip.hidePopover();}catch{}tip.removeAttribute('popover');}tip.classList.remove('is-detached');tip.style.removeProperty('left');tip.style.removeProperty('top');if(wrap?.isConnected)wrap.append(tip);else tip.remove();}
        this.#dialog.classList.remove('collab-info-fallback');
    }
    #showInfo(wrap){
        this.#hideInfo();if(!wrap.isConnected||!this.#dialog.open)return;
        const tip=wrap.querySelector('.collab-info-tip'),button=wrap.querySelector('button');if(!tip||!button)return;
        this.#activeInfo=wrap;this.#activeInfoTip=tip;
        this.#dialog.append(tip);tip.classList.add('is-detached');
        let layered=false;if(typeof tip.showPopover==='function'){try{tip.setAttribute('popover','manual');tip.showPopover();layered=tip.matches(':popover-open');}catch{}}
        if(!layered){tip.removeAttribute('popover');this.#dialog.classList.add('collab-info-fallback');}
        this.#placeBubble(tip,button);
        this.#infoTimer=setTimeout(()=>this.#hideInfo(),4000);
    }
    #info(key,kind='info',suffix=''){
        const wrap=this.#el('span','','collab-info'),b=this.#el('button','','collab-icon-button collab-info-button');b.type='button';b.setAttribute('aria-label',this.#t(key));b.append(this.#glyph(kind));
        const tip=this.#el('span',this.#t(key),'collab-info-tip');tip.setAttribute('role','tooltip');tip.id='collab-info-'+key+(suffix?'-'+suffix:'');b.setAttribute('aria-describedby',tip.id);wrap.append(b,tip);
        b.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')this.#showInfo(wrap);});b.addEventListener('focus',()=>this.#showInfo(wrap));b.addEventListener('click',()=>this.#showInfo(wrap));b.addEventListener('blur',()=>{if(this.#activeInfo===wrap)this.#hideInfo();});return wrap;
    }
    #readButton(parent,key,read,{loadingHost=null,serviceTab=false,retainTable=false}={}){
        const button=this.#button(parent,key,()=>void this.#run(read,{quiet:true,loadingHost,trigger:button,serviceTab,retainTable}));
        button.dataset.collabPendingLabel=this.#t('loadingSection');return button;
    }
    #iconButton(parent,key,kind,fn){const b=this.#button(parent,key,fn);b.classList.add('collab-icon-button');b.replaceChildren(this.#glyph(kind));const caption=kind==='logout'?'exitTitle':kind==='plus'&&key==='createOrg'?'createShort':kind==='refresh'&&key==='refresh'?'refresh':null;if(caption){b.classList.add('collab-labeled-icon');b.append(this.#el('span',this.#t(caption)));}b.title=this.#t(kind==='logout'?'exitTitle':key);b.setAttribute('aria-label',this.#t(key));return b;}
    #headingInfo(body,title,key){const row=this.#el('div','','collab-heading-row collab-mfa-heading'),h=this.#el('h3',this.#t(title),'collab-heading');h.tabIndex=-1;row.append(h,this.#info(key));body.append(row);}
    #mfaHeading(body,key){this.#headingInfo(body,'mfaTitle',key);}
    async #startOptionalMfa(){
        if(this.#client.state.phase!=='ready'||this.#client.state.aal!=='aal1'||!['spaces','accountSecurity'].includes(this.#view))return;
        this.#view='mfaSetup';this.#render();
        this.#enrollment=await this.#client.enrollTotp();this.#factors=[];this.#factorsLoaded=true;
    }
    async #openAccount(){
        if(this.#busy||this.#landingPreview()||this.#client.state.phase!=='ready'||this.#accountReturn||!['spaces','workspace','contributions'].includes(this.#view)||!await this.#canSwitchOrganization()||this.#busy||this.#accountReturn)return;
        this.#accountReturn=this.#view;
        this.#emailChange=null;this.#emailConfirmed.clear();this.#resetPasswordCode();
        this.#openAccountTab('editProfileName');
    }
    #prepareAccountTab(view){
        const account=this.#client.state.accountId;
        this.#metadataTarget=null;this.#mfaRemoveTarget=null;this.#view=view;this.#message='';
        if(view==='editProfileName'){const cached=this.#profileSnapshot;this.#metadataTarget={account,name:cached?.account===account?cached.name:null};}
        if(view==='emailChange'&&this.#emailChange?.accountId!==account){this.#emailChange=this.#client.emailContextSnapshot;this.#emailConfirmed.clear();}
    }
    async #readAccountTab(view){
        if(view==='editProfileName'&&this.#metadataTarget?.name===null)await this.#loadProfileName();
        else if(view==='emailChange'&&!this.#emailChange)this.#emailChange=await this.#client.emailChangeContext();
    }
    #openAccountTab(view){
        if(this.#busy||!this.#accountReturn||!['editProfileName','emailChange','password','accountSecurity'].includes(view)||this.#client.state.phase!=='ready')return;
        if(view===this.#view)return;
        if(this.#enrollment){
            if(this.#view!=='mfaSetup')return;
            void this.#run(async()=>{await this.#client.cancelEnrollment();this.#enrollment=null;this.#prepareAccountTab(view);await this.#readAccountTab(view);},{quiet:true});return;
        }
        this.#prepareAccountTab(view);this.#render();
        this.#dialog.querySelector('[data-account-tab][aria-pressed=true]')?.focus({preventScroll:true});
        if(view==='editProfileName'&&this.#metadataTarget?.name===null||view==='emailChange'&&!this.#emailChange)void this.#run(()=>this.#readAccountTab(view),{quiet:true});
    }
    #cancelAccountEnrollment(close=false){
        if(this.#busy||!this.#accountReturn||!this.#enrollment||this.#view!=='mfaSetup')return;
        const enrollment=this.#enrollment;
        void this.#run(async()=>{
            try{await this.#client.cancelEnrollment();this.#enrollment=null;this.#view='accountSecurity';}
            catch(e){if(this.#enrollment===enrollment&&this.#client.state.phase==='ready')this.#view='mfaSetup';throw e;}
            if(close){const target=this.#accountReturn;this.#accountReturn=null;this.#metadataTarget=null;this.#mfaRemoveTarget=null;this.#emailChange=null;this.#emailConfirmed.clear();this.#resetPasswordCode();this.#view=target;this.#message='';}
        },{quiet:true,silentPane:true});
        // Withdraw the secret from view immediately. The exclusive security operation still owns the gate;
        // no new authentication or business action is allowed before confirmation. Failure reopens setup.
        if(close&&this.#dialog===this.#actionDialog&&this.#pageDialog.open){this.#dialog=this.#pageDialog;this.#actionDialog.close();this.#actionDialog.replaceChildren();}
        else{this.#view='accountSecurity';this.#render();}
    }
    #closeAccount(){
        if(!this.#accountReturn||this.#busy)return;
        if(this.#enrollment){
            if(this.#view!=='mfaSetup')return;
            this.#cancelAccountEnrollment(true);return;
        }
        const target=this.#accountReturn;this.#accountReturn=null;
        this.#metadataTarget=null;this.#mfaRemoveTarget=null;this.#emailChange=null;this.#emailConfirmed.clear();this.#resetPasswordCode();
        this.#view=target;this.#message='';this.#render();
        (this.#desktopTop||this.#pageDialog).querySelector('.collab-account-open')?.focus({preventScroll:true});this.#scheduleWarm();
    }
    #paintAccountIdentity(button){
        if(!button)return;
        const snapshot=this.#profileSnapshot,email=this.#client.accountEmail||'',name=snapshot?.account===this.#client.state.accountId?(snapshot.name||'').trim():'';
        const profile=this.#el('span','','collab-account-trigger-identity'),label=this.#el('span',name||email||this.#t('account'),'collab-account-trigger-label');
        label.dir=name?'auto':'ltr';
        if(name){const initials=name.split(/\s+/u).slice(0,2).map(part=>Array.from(part)[0]||'').join('').toLocaleUpperCase();const avatar=this.#el('span',initials,'collab-account-trigger-avatar');avatar.setAttribute('aria-hidden','true');profile.append(avatar);}
        profile.append(label);const arrow=this.#glyph('chevron');arrow.classList.add('collab-account-trigger-chevron');
        button.replaceChildren(profile,arrow);button.title=name||email||this.#t('myAccount');button.setAttribute('aria-label',this.#t('myAccount')+' : '+(name||email||this.#t('account')));
    }
    #accountTabs(body){
        this.#paintAccountIdentity((this.#desktopTop||this.#pageDialog).querySelector('.collab-account-open'));
        const nav=this.#el('nav','','collab-account-tabs');nav.setAttribute('aria-label',this.#t('myAccount'));body.before(nav);
        const active=['mfaSetup','mfaManage'].includes(this.#view)?'accountSecurity':this.#view;
        for(const [key,label,glyph] of [['editProfileName','accountProfileTab','avatar'],['emailChange','accountEmailTab','mail'],['password','accountPasswordTab','lock'],['accountSecurity','accountSecurityTab','settings']]){
            const button=this.#button(nav,label,()=>this.#openAccountTab(key));button.dataset.accountTab=key;button.prepend(this.#glyph(glyph));button.setAttribute('aria-pressed',String(key===active));button.disabled=this.#busy;
        }
    }
    #accountSecurityView(body){
        this.#heading(body,'accountSecurity');
        const security=this.#el('section','','collab-account-security-card'),info=this.#el('div');
        info.append(this.#el('strong',this.#t(this.#client.state.aal==='aal2'?'mfaActiveMenu':'verifiedNoMfa')));security.append(info);body.append(security);
        if(this.#client.state.aal==='aal2')this.#button(security,'manageMfa',()=>{this.#factorsLoaded=false;this.#mfaRemoveTarget=null;this.#view='mfaManage';this.#render();void this.#run(async()=>{this.#factors=await this.#client.listFactors();this.#factorsLoaded=true;},{quiet:true});});
        else this.#button(security,'activateMfa',()=>void this.#run(()=>this.#startOptionalMfa(),{quiet:true}),true);
        const sessions=this.#el('section','','collab-account-security-card collab-account-sessions');sessions.append(this.#el('strong',this.#t('accountSessions')));body.append(sessions);
        this.#button(sessions,'logoutAll',async()=>{if(this.#busy||!await this.#confirm('logoutConfirm')||!await this.#mayLeaveClinical()||this.#busy)return;void this.#run(async()=>{this.#sessionRecovery.clear();try{await this.#client.signOut({allDevices:true});}finally{this.#afterSignout();}});}).classList.add('collab-account-danger');
    }
    async #signOutLocal(){if(this.#busy||!await this.#confirm('logoutLocalConfirm')||!await this.#mayLeaveClinical())return;this.#sessionRecovery.clear();void this.#run(async()=>{if(this.#enrollment)await this.#client.cancelEnrollment();try{await this.#client.signOut();}finally{this.#afterSignout();}});}
    #heading(body,title,intro){const h=this.#el('h3',this.#t(title),'collab-heading');h.tabIndex=-1;body.append(h);if(intro)this.#p(body,this.#t(intro),'collab-intro');return h;}
    #inline(form,key,caption,fn){const row=form.querySelector('[data-label="'+key+'"]');return this.#link(row,caption,fn);}
    #glyph(kind){
        const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
        const shapes={back:'M19 12H5 M12 5l-7 7 7 7',filter:'M3 4h18l-7 8v7l-4 2v-9z',calendar:'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4',history:'M3 12a9 9 0 1 0 3-7 M3 4v6h6 M12 7v5l3 2',pencil:'M4 20l4-1 12-12-3-3L5 16z M14 7l3 3',ellipsis:'M5 12h.01 M12 12h.01 M19 12h.01',avatar:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2',chevron:'M6 9l6 6 6-6',clipboard:'M9 5H6v16h12V5h-3 M9 3h6v4H9z',panel:'M3 4h18v16H3z M9 4v16',menu:'M3 6h18 M3 12h18 M3 18h18',folder:'M3 7h7l2 3h9v10H3z M3 7V5h7l2 2',activity:'M3 17l6-6 4 4 8-9 M15 6h6v6',people:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-3a7 7 0 0 1 14 0v3 M17 5a3 3 0 0 1 0 6 M18 15a5 5 0 0 1 4 5',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',info:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 11v6 M12 7h.01',logout:'M10 17l5-5-5-5 M15 12H3 M14 3h6v18h-6',refresh:'M20 11a8 8 0 1 0-2 6 M20 4v7h-7',plus:'M12 5v14 M5 12h14',mail:'M3 5h18v14H3z M3 6l9 7 9-7',lock:'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4',lockOff:'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4 M3 3l18 18',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',eyeOff:'M3 3l18 18 M10 5a11 11 0 0 1 12 7 14 14 0 0 1-3 4 M6 6a14 14 0 0 0-4 6s4 7 10 7a10 10 0 0 0 4-1'};
        const p=document.createElementNS(ns,'path');p.setAttribute('d',shapes[kind]);svg.append(p);return svg;
    }
    #field(form,key,type='text',value='',required=true,max=150,autocomplete='off'){
        const wrap=this.#el('div','','collab-field'),row=this.#el('div','','collab-label-row'),label=this.#el('label',this.#t(key)),input=this.#el('input');
        input.id='collab-field-'+key;label.htmlFor=input.id;row.dataset.label=key;row.append(label);
        input.name=key;input.type=type;input.value=value;input.required=required;input.maxLength=max;input.autocomplete=autocomplete;if(['code','totp'].includes(key))wrap.classList.add('collab-code-field');
        const secret=type==='password';if(type==='email'||secret||['code','totp','nonce'].includes(key))input.dir='ltr';
        if(type==='email'){input.placeholder=this.#t('emailHint');input.spellcheck=false;input.autocapitalize='none';}
        if(['code','totp','nonce'].includes(key)){input.inputMode='numeric';input.pattern=key==='code'?'[0-9]{6,10}':key==='nonce'?'(?:[0-9]{6}|[0-9]{8})':'[0-9]{6}';input.placeholder=this.#t(key==='code'?'emailCodeHint':'codeHint');if(key==='code')input.setAttribute('aria-label',this.#t('code')+' '+this.#t('emailCodeHint'));}
        if(secret)input.placeholder=this.#t(key==='inviteCode'?'inviteCodeHint':'passwordHint');
        if(['newPassword','confirmPassword'].includes(key))input.minLength=8;
        const control=this.#el('div','','collab-control');if(type==='email'||secret){const icon=this.#el('span','','collab-input-icon');icon.append(this.#glyph(type==='email'?'mail':'lock'));control.append(icon);control.classList.add('has-icon');}control.append(input);
        if(secret){
            let revealed=null;
            const fit=()=>{if(!revealed)return;revealed.style.height='auto';revealed.style.height=Math.max(44,Math.min(180,revealed.scrollHeight+2))+'px';};
            const toggle=this.#link(control,'show',()=>{
                if(key!=='inviteCode'){const visible=input.type==='password';input.type=visible?'text':'password';toggle.replaceChildren(this.#glyph(visible?'eyeOff':'eye'));toggle.setAttribute('aria-label',this.#t(visible?'hide':'show'));toggle.setAttribute('aria-pressed',String(visible));return;}
                if(revealed){revealed.value='';revealed.remove();revealed=null;input.hidden=false;input.focus();}
                else{revealed=this.#el('textarea','','collab-invite-revealed');revealed.id=input.id+'-revealed';revealed.dir='ltr';revealed.rows=1;revealed.maxLength=max;revealed.autocomplete='off';revealed.spellcheck=false;revealed.autocapitalize='none';revealed.value=input.value;revealed.setAttribute('aria-label',this.#t(key));revealed.addEventListener('input',()=>{revealed.value=revealed.value.replace(/[\r\n]/g,'');input.value=revealed.value;input.dispatchEvent(new Event('input',{bubbles:true}));fit();});input.hidden=true;control.insertBefore(revealed,toggle);fit();revealed.focus();}
                toggle.replaceChildren(this.#glyph(revealed?'eyeOff':'eye'));toggle.setAttribute('aria-label',this.#t(revealed?'hide':'show'));toggle.setAttribute('aria-pressed',String(!!revealed));toggle.setAttribute('aria-controls',revealed?.id??input.id);
            });
            if(key==='inviteCode'){control.classList.add('collab-invite-secret-control');form.addEventListener('submit',()=>{if(revealed){revealed.value='';revealed.remove();revealed=null;input.hidden=false;toggle.replaceChildren(this.#glyph('eye'));toggle.setAttribute('aria-label',this.#t('show'));toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-controls',input.id);}},true);}
            toggle.classList.add('collab-reveal');toggle.replaceChildren(this.#glyph('eye'));toggle.setAttribute('aria-label',this.#t('show'));toggle.setAttribute('aria-controls',input.id);toggle.setAttribute('aria-pressed','false');
        }
        wrap.append(row,control);form.append(wrap);return input;
    }
    #form(parent,submitKey,fields,fn){
        const f=this.#el('form','','collab-form');for(const a of fields)this.#field(f,...a);
        const password=f.elements.namedItem('newPassword'),confirm=f.elements.namedItem('confirmPassword');
        if(password&&confirm){
            const hint=this.#el('p',this.#t('passwordRule'),'collab-password-rule');hint.id='collab-password-rule';hint.setAttribute('aria-live','polite');f.append(hint);
            const meter=this.#el('div','','collab-password-meter');meter.hidden=true;meter.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)meter.append(this.#el('span'));f.append(meter);
            const strength=this.#el('p','','collab-password-strength');strength.id='collab-password-strength';strength.setAttribute('aria-live','polite');strength.hidden=true;f.append(strength);
            password.setAttribute('aria-describedby',hint.id+' '+strength.id);confirm.setAttribute('aria-describedby',hint.id);
            const validate=()=>{const match=password.value===confirm.value,valid=password.value.length>=8&&!!confirm.value&&match,level=accountPasswordStrength(password.value);
                confirm.setCustomValidity(match?'':this.#t('passwordMismatch'));hint.textContent=this.#t('passwordRule')+(confirm.value?' · '+this.#t(match?'passwordMatch':'passwordMismatch'):'');hint.classList.toggle('is-valid',valid);
                meter.hidden=strength.hidden=level===0;meter.dataset.level=strength.dataset.level=String(level);strength.textContent=level?this.#t(['','passwordWeak','passwordMedium','passwordStrong'][level]):'';
            };
            password.addEventListener('input',validate);confirm.addEventListener('input',validate);
        }
        const b=this.#el('button',this.#t(submitKey),'btn primary collab-submit');b.type='submit';b.disabled=this.#busy;f.append(b);
        const needsAuthCaptcha=this.#client?.state?.phase==='signed_out'&&['login','signup','sendCode'].includes(submitKey);
        f.addEventListener('submit',e=>{e.preventDefault();if(this.#busy)return;const data=Object.fromEntries(new FormData(f));if(password&&confirm&&data.newPassword!==data.confirmPassword){confirm.setCustomValidity(this.#t('passwordMismatch'));confirm.reportValidity();return;}if(needsAuthCaptcha&&this.#authCaptcha){const token=this.#authCaptcha.take();if(!token)return;data.captchaToken=token;}f.querySelectorAll('input').forEach(x=>{if(['password','newPassword','confirmPassword','code','totp','nonce','inviteCode'].includes(x.name))x.value='';});delete data.confirmPassword;void this.#run(()=>fn(data));});parent.append(f);if(needsAuthCaptcha)this.#authCaptcha=mountAuthTurnstile(f,this.#lang);return f;
    }
    #cooldown(){this.#resendUntil=Date.now()+60000;}
    #resendLabel(button,caption='resend',until=this.#resendUntil){
        clearInterval(this.#resendTimer);
        const update=()=>{const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));button.disabled=this.#busy||seconds>0;button.textContent=seconds?this.#t('resendWait')+' '+seconds+' s':this.#t(caption);if(!seconds){clearInterval(this.#resendTimer);this.#resendTimer=null;}};
        update();if(until>Date.now())this.#resendTimer=setInterval(update,1000);
    }
    #alternate(body,lead,key,fn){const row=this.#el('div','','collab-alternate');if(lead)row.append(this.#el('span',this.#t(lead)));this.#link(row,key,fn);body.append(row);}
    #leaveRisk(){return this.#clinicalRequests.active?'writeExit':this.#sessionRecovery.forAccount(this.#client?.state.accountId)?'sessionRecoveryConfirm':this.#transferWrite.active?'transferExit':this.#backup?.pending||this.#backup?.v2?'backupExit':this.#editor?'draftUnsaved':null;}
    async #mayLeaveClinical(){const risk=this.#leaveRisk();return !risk||await this.#confirm(risk,'',{isCurrent:()=>this.#leaveRisk()===risk});}
    async #confirm(key,detail='',options={}){
        const context=()=>[this.#dialog,this.#view,this.#client?.state.accountId,this.#client?.state.phase,this.#org,this.#workspace,this.#lot,this.#editor,this.#memberTarget,this.#metadataTarget,this.#inviteDelivery,this.#pendingInvites,this.#transferPreview,this.#transferInbox,this.#backup,this.#busy];
        const snapshot=context(),current=()=>snapshot.every((v,i)=>v===context()[i])&&this.#dialog.open&&(!options.isCurrent||options.isCurrent());
        const typed=['ownerOfferConfirm','ownerAcceptConfirm','backupConfirm','v2AbandonConfirm','durableDiscardConfirm','mfaRemoveConfirm'].includes(key);
        const danger=typed||['logoutConfirm','logoutLocalConfirm','inviteRevokeConfirm','declineConfirm','ownerCancelConfirm','archiveServiceConfirm','draftUnsaved','memberDraftDiscard','sessionRecoveryConfirm','writeExit','transferExit','backupExit'].includes(key);
        if(!globalThis.ZScoreConfirm||!current())return false;
        return await globalThis.ZScoreConfirm.ask({language:this.#lang,message:this.#t(key)+(detail?'\n'+detail:''),severity:danger?'danger':'normal',keyword:typed?'yes':null,countdown:typed?3:0,...options,isCurrent:current})===true&&current();
    }
    #resetPasswordCode(){this.#passwordCodeRequired=false;this.#passwordCodeUntil=0;}
    async #switch(view){if(view!==this.#view){this.#landingCatalog=new Map();this.#invalidateNavigationAhead();}if(this.#accountReturn&&view==='spaces'){this.#closeAccount();return;}if(this.#workspace&&['workspace','contributions'].includes(this.#view)&&!['workspace','contributions'].includes(view)){if(this.#leaveRisk()&&!await this.#mayLeaveClinical())return;this.#clearWorkspace();}if(!['renameOrganization','editServiceMetadata','editProfileName'].includes(view))this.#metadataTarget=null;if(view!=='memberEdit'){this.#memberTarget=null;this.#clearClinical();}if(view!=='joinInvitation')this.#joinTarget=null;if(view!==this.#view)this.#resetPasswordCode();this.#platformOverview=null;this.#view=view;this.#message='';this.#render();this.#dialog.querySelector('.collab-heading')?.focus({preventScroll:true});this.#scheduleWarm();}
     #clearClinical(){this.#clinicalTarget=null;this.#clinicalContext=null;}
     #clearMembers(){this.#memberDisplaySize=0;this.#historyPages.clear();this.#warmSteps.delete('history');this.#clearClinical();this.#memberPreferredService=null;this.#members=[];this.#memberCursor=null;this.#memberTotal=0;this.#memberDirectoryTotal=null;this.#memberTarget=null;this.#membersOpen=false;this.#memberService=null;}
     #clearInvitations(){this.#inviteDisplaySize=0;this.#historyPages.clear();this.#warmSteps.clear();this.#clearInviteNotices();this.#inviteHistoryOpen=false;this.#inviteCodeHidden=false;this.#inviteCopyState='';this.#inviteFormOpen=false;this.#invitations=[];this.#inviteCursor=null;this.#inviteTotal=0;this.#inviteHistoryRows=[];this.#inviteHistoryPage=1;this.#inviteHistoryTotal=0;this.#inviteOpen=false;this.#inviteDelivery=null;}
    #clearOwnership(){this.#ownershipOffers=[];this.#ownershipOpen=false;}
    #clearLot(){this.#transferPreview=null;this.#queuePending=false;this.#queueAvailable=false;this.#queueHead=null;this.#queuePassword=null;this.#durablePassword=null;this.#durablePending=false;this.#durableAvailable=false;this.#durableCleanup=false;this.#transferInbox=null;this.#transferWrite.clear();this.#lotRefreshPending=false;this.#lot=null;this.#contributions=[];this.#contributionCursor=null;this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#clinicalRequests.clear();}
    #clearWorkspace(){this.#servicePaneMemory.clear();this.#servicePresentation={activity:null,notifications:null};this.#invalidateNavigationAhead();this.#stopAutomaticBackup();this.#activity=null;this.#notifications=null;this.#backup=null;this.#clearLot();this.#workspace=null;this.#workspaceContext=null;this.#workspaceOpening=null;this.#lots=[];this.#lotCursor=null;}
    #clearSpaces(){this.#landingCatalog=new Map();this.#treeInbox=false;this.#treeGroups.clear();this.#treeServicesOpen=true;this.#accountReturn=null;clearTimeout(this.#warmTimer);this.#warmTimer=null;this.#warmOrg=null;this.#warmSteps.clear();this.#warmFailures.clear();this.#profileSnapshot=null;this.#mfaRemoveTarget=null;this.#servicePageData=null;this.#metadataTarget=null;this.#memberFilters=null;this.#orgLoading=false;this.#orgListCollapsed=false;this.#mobileOrgListCollapsed=false;this.#orgPane='services';this.#myInvitationsOpen=false;this.#accountSecurityOpen=false;this.#platformOverview=null;this.#pendingInvites=null;this.#joinTarget=null;this.#orgActivity=null;this.#clearWorkspace();this.#clearOwnership();this.#clearInvitations();this.#inviteAttempt.clear();this.#clearMembers();this.#orgs=[];this.#services=[];this.#accounts=[];this.#org=null;this.#quota=null;this.#accountQuota=null;this.#platform=false;this.#orgCursor=null;this.#serviceCursor=null;this.#accountCursor=null;this.#target=null;this.#loaded=false;this.#keys.clear();}
    #afterSignout(){this.#resetPasswordCode();globalThis.ZScoreNotices?.clear('collaboration');this.#mfaDeferred=false;this.#emailChange=null;this.#emailConfirmed.clear();this.#clearSpaces();this.#email='';this.#factors=[];this.#factorsLoaded=false;this.#enrollment=null;this.#view='login';this.#resendUntil=0;this.#factorId=null;}
    #error(e){const key=e?.code;
        if(key==='pending_request')return 'retry';
        if(key==='reauthentication_needed')return 'passwordCodeNeeded';
        if(key==='reauthentication_not_valid')return 'passwordCodeInvalid';
        if(key==='recovery_invalid')return 'recoveryInvalid';
        if(key==='backup_file_unconfirmed')return 'backupV2Failed';
        if(key==='queue_changed')return 'queueChanged';
        if(key==='queue_unlock_required')return 'queueRequired';
        if(key==='recovery_storage')return 'durableUnavailable';
        if(['invalid_input','invalid_response','weak_password','invalid_credentials','invalid_public_key'].includes(key))return 'invalid';
        if(key==='otp_expired'&&['verifySignup','verifyRecovery','emailChange'].includes(this.#view))return 'emailCodeError';
        if(['mfa_required','mfa_verification_failed','otp_expired','unverified_session','invalid_factor'].includes(key))return 'mfaError';
        if(['rate_limited','quota_or_rate_limit'].includes(key))return 'rate';
        if(key==='email_changed_remote_signout_unconfirmed')return 'emailChangeRemote';
        if(key==='email_change_uncertain')return 'emailChangeUncertain';
        if(['remote_signout_unconfirmed','password_changed_remote_signout_unconfirmed'].includes(key))return 'remote';
        if(key==='fenton_shared_unsupported')return 'fentonSharedUnsupported';
        if(key==='fenton_evidence_required')return 'fentonEvidenceRequired';
        if(['revision_conflict','request_conflict'].includes(key))return 'conflict';
        return 'generic';
    }
    #pendingSurface(host,replacePane=false,retainTable=false){
        const target=host?.isConnected?host:this.#dialog.querySelector('.collab-professional-panel')||this.#dialog.querySelector('.collab-org-pane')||this.#dialog.querySelector('.dialog-body');
        if(!target||target.querySelector('.collab-local-loading'))return ()=>{};
        const prior=target.getAttribute('aria-busy');target.setAttribute('aria-busy','true');
        const indicator=this.#el('div','','zs-operation-skeleton');indicator.setAttribute('aria-hidden','true');
        indicator.append(this.#el('span',this.#t('loadingSection'),'zs-loading-label'));
        const bars=this.#el('div','','zs-skeleton-lines');bars.setAttribute('aria-hidden','true');
        for(let i=0;i<3;i++)bars.append(this.#el('span'));indicator.append(bars);
        let tableWrap=null,paneReplaced=false,inlinePending=false;
        const timer=setTimeout(()=>{
            if(!target.isConnected||target.querySelector('.collab-local-loading'))return;
            // A pagination action has an explicit section host. Keep the existing table header and dimensions.
            const table=!retainTable&&host?.isConnected?[...target.querySelectorAll('table')].find(t=>t.tHead&&t.tBodies[0]?.rows.length&&t.getClientRects().length):null;
            const wrap=table?.closest('.collab-workspace-table-wrap,.collab-member-table-wrap,.collab-history-wrap');
            const header=table?.tHead?.rows[table.tHead.rows.length-1],body=table?.tBodies[0];
            if(wrap&&target.contains(wrap)&&header&&body&&body.getBoundingClientRect().height>=20){
                const columns=header.cells.length,rect=wrap.getBoundingClientRect(),bounds=body.getBoundingClientRect();
                if(columns>=1&&columns<=12){
                    tableWrap=wrap;indicator.classList.add('zs-table-skeleton');
                    indicator.style.insetBlockStart=Math.max(0,bounds.top-rect.top)+'px';
                    indicator.style.height=Math.max(20,bounds.height)+'px';
                    const grid=this.#el('div','','zs-skeleton-table-grid');
                    grid.style.gridTemplateColumns=Array.from(header.cells,cell=>Math.max(1,cell.getBoundingClientRect().width)+'fr').join(' ');
                    const rows=Math.min(6,body.rows.length);
                    for(let i=0;i<rows*columns;i++)grid.append(this.#el('span'));
                    bars.replaceWith(grid);wrap.classList.add('zs-table-loading');wrap.append(indicator);return;
                }
            }
            // Never insert a loading block into the normal document flow. Only replace a known destination surface.
            if(replacePane&&target.matches('.collab-professional-panel')&&target.getBoundingClientRect().height>=40&&!target.querySelector('dialog[open]')){
                paneReplaced=true;indicator.classList.add('zs-pane-skeleton');target.classList.add('zs-pane-loading');target.append(indicator);
            }else{inlinePending=true;target.classList.add('zs-inline-pending');}
        },120);
        return ()=>{clearTimeout(timer);indicator.remove();tableWrap?.classList.remove('zs-table-loading');if(paneReplaced)target.classList.remove('zs-pane-loading');if(inlinePending)target.classList.remove('zs-inline-pending');if(prior===null)target.removeAttribute('aria-busy');else target.setAttribute('aria-busy',prior);};
    }
    #perf(stage,started){if(started!==null)try{console.debug('[ZScore perf]',stage,Math.round(performance.now()-started));}catch(_){} }
    async #run(fn,{quiet=false,paneOnly=false,workspaceOnly=false,navigationRead=false,navigationRequest=null,loadingHost=null,replacePane=false,trigger=null,serviceTab=false,silentPane=false,retainTable=false,organizationWarm=null,landingWarm=null,localSurface=null}={}){
        if(this.#busy||this.#landingPreview())return;
        if(!serviceTab)this.#servicePaneMemory.clear();
        const audit=globalThis.ZScorePerformanceAudit===true,started=audit?performance.now():null;
        clearTimeout(this.#aheadTimer);this.#aheadTimer=null;clearTimeout(this.#professionalAheadTimer);this.#professionalAheadTimer=null;this.#clearPaginationTimers();this.#aheadEpoch++;if(!navigationRead)this.#invalidateNavigationAhead();this.#navigationRead=navigationRead;
        clearTimeout(this.#warmTimer);this.#warmTimer=null;
        const focusTab=trigger?.matches('[data-workspace-pane]')&&document.activeElement===trigger?trigger.dataset.workspacePane:null;
        this.#busy=true;this.#quietBusy=quiet;clearInterval(this.#resendTimer);this.#resendTimer=null;this.#message='';const controls=[...new Set([...this.#dialog.querySelectorAll('button,input,select,textarea'),...(this.#dialog===this.#actionDialog?this.#pageDialog.querySelectorAll('button,input,select,textarea'):[]),...(this.#desktopTop?.querySelectorAll('button,input,select')||[])])];const disabled=controls.map(x=>[x,x.disabled]);for(const x of controls){if(!paneOnly||!x.closest('.collab-org-tabs'))x.disabled=true;}
        const status=this.#dialog.querySelector('[data-collab-status]');if(status){status.classList.toggle('zs-progress-sr',quiet||!!loadingHost);status.textContent=this.#t(quiet?'loadingSection':'busy');}
        trigger?.classList.add('zs-action-pending');if(trigger)trigger.setAttribute('aria-busy','true');
        const finishPending=silentPane?()=>{}:quiet||loadingHost?this.#pendingSurface(loadingHost,replacePane,retainTable):()=>{};
        // Keep a read already in flight for this exact destination. Cancel unrelated RPCs
        // before waiting for the exclusive client to finish its current authorization check.
        // Preserve only the exact organization/account/pane preparation selected by the user.
        const keepLanding=landingWarm===this.#warmTarget&&matchingLandingWarm(landingWarm,landingWarm?.org,this.#client.state.accountId)&&!this.#org&&this.#view==='spaces'&&!this.#treeInbox;
        if(!keepLanding&&(!organizationWarm||organizationWarm!==this.#warmTarget||!matchingOrgWarm(organizationWarm,this.#org,this.#client.state.accountId,this.#orgPane)))this.#warmAbort?.abort();
        if(!navigationRead||!navigationRequest||this.#aheadKey!==navigationRequest.key)this.#aheadAbort?.abort();
        const releaseGrace=boundSpeculation([this.#warmAbort,this.#aheadAbort]);
        try{try{if(this.#warmFlight)await this.#warmFlight;if(this.#aheadFlight)await this.#aheadFlight;}finally{releaseGrace();}this.#perf('panel.wait-speculation',started);const work=audit?performance.now():null;try{await fn();}finally{this.#perf('panel.foreground-work',work);}}
        catch(e){this.#landingCatalog=new Map();this.#servicePaneMemory.clear();this.#invalidateNavigationAhead();this.#message=this.#error(e);if(['workspace','contributions'].includes(this.#view)&&['forbidden','mfa_required','unverified_session'].includes(e?.code)){this.#clearWorkspace();this.#view='spaces';}if(this.#client.state.phase==='signed_out'){const view=this.#view,email=this.#email,cooldown=this.#resendUntil;this.#afterSignout();this.#resendUntil=cooldown;if(['login','signup','recover','verifySignup','verifyRecovery'].includes(view)){this.#view=view;this.#email=email;}}}
        finally{finishPending();trigger?.classList.remove('zs-action-pending');trigger?.removeAttribute('aria-busy');if(this.#transferWrite.active&&!['sessionRecoveryLoaded','recoveryPrepared','recoveryLoaded','recoveryInvalid'].includes(this.#message))this.#message='transferUnknown';if(this.#clinicalRequests.active&&!['recoveryPrepared','recoveryLoaded','recoveryInvalid','sessionRecoveryLoaded'].includes(this.#message))this.#message='writeUnknown';this.#busy=false;this.#quietBusy=false;this.#navigationRead=false;if(paneOnly)this.#paneReading=false;for(const [x,was] of disabled)if(x.isConnected)x.disabled=was;if(this.#dialog.open){if(paneOnly&&this.#client.state.phase==='ready'&&this.#view==='spaces'&&this.#org&&!this.#message)this.#updateOrgPane();else if(!(localSurface&&!this.#message&&localSurface())&&!(workspaceOnly&&!this.#message&&this.#updateProfessionalPane()))this.#render();const status=this.#dialog.querySelector('[data-collab-status]');if(status)status.textContent='';if(focusTab&&document.activeElement===document.body)this.#dialog.querySelector('[data-workspace-pane='+focusTab+'][aria-pressed=true]')?.focus({preventScroll:true});}this.#scheduleWarm();this.#scheduleProfessionalAhead();this.#perf('panel.total',started);}
    }
    async #afterAuth(){
        globalThis.ZScoreNotices?.clear('collaboration');this.#clearInviteNotices();
        this.#resetPasswordCode();this.#mfaDeferred=false;this.#factors=[];this.#factorsLoaded=false;this.#enrollment=null;this.#clearSpaces();
        if(this.#client.state.phase==='ready'){this.#view='spaces';await this.#loadOrgs(null);}
        else{this.#view='mfa';this.#factors=await this.#client.listFactors();this.#factorsLoaded=true;}
    }
    async #loadOrgs(after){
        this.#landingCatalog=new Map();this.#treeInbox=false;this.#treeGroups.clear();this.#treeServicesOpen=true;
        const account=this.#client.state.accountId;
        const [rows,quota,platform]=await this.#client.rpcReadGroup([['collab_list_my_organizations',{after_id:after,page_size:PAGE}],['collab_my_quota_summary',{target_org:null}],['collab_platform_is_admin',{}]]);
        const organizations=safeRows(rows,'org');
        if(!account||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        if(['workspace','contributions'].includes(this.#view))this.#view='spaces';
        this.#orgActivity=null;this.#clearWorkspace();this.#clearOwnership();this.#clearInvitations();this.#clearMembers();this.#orgs=organizations;
        this.#pendingInvites=null;this.#joinTarget=null;this.#orgCursor=after;this.#org=null;this.#services=[];this.#quota=null;
        this.#accountQuota=quota;this.#platform=platform===true;this.#loaded=true;this.#paintRestoringLanding();
        if(this.#profileSnapshot?.account!==account){
            const metadata=await readAccountLandingMetadata(this.#client,account);
            if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
            this.#pendingInvites=metadata.inbox;
            if(metadata.profile)this.#profileSnapshot=metadata.profile;
        }else{
            try{await this.#checkMyInvitations();}catch(e){
                this.#pendingInvites=null;
                if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw e;
            }
        }
        if(this.#pendingInvites?.rows.length){this.#myInvitationsOpen=true;this.#treeInbox=true;}
    }
    async #loadServices(org,after,useLanding=false){
        if(this.#org?.id!==org.id){this.#orgPane='services';this.#historyKind='invitations';this.#directoryKind='members';this.#memberFilters=null;}
        this.#org=null;this.#services=[];this.#servicePageData=null;this.#quota=null;this.#serviceCursor=null;
        this.#orgActivity=null;this.#clearWorkspace();this.#clearOwnership();this.#clearInvitations();this.#clearMembers();
        const account=this.#client.state.accountId;
        const reads=[['collab_service_catalog',{target_org:org.id,after_id:after,page_size:PAGE}],['collab_service_catalog_page',{target_org:org.id,requested_page:1}]];
        if(['owner','admin'].includes(org.role))reads.push(['collab_my_quota_summary',{target_org:org.id}]);
        const cached=this.#landingCatalog.get(org);this.#landingCatalog=new Map();
        const usable=useLanding&&after===null&&cached?.account===account&&cached.org===org&&performance.now()-cached.at<=12000&&navigator.onLine!==false&&!document.hidden;
        const [rows,visible,quota=null]=usable?cached.values:await this.#client.rpcReadGroup(reads),services=safeRows(rows,'service'),servicePage=safeNumberedPage(visible,1,safeServiceCatalogPageRows);
        if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        this.#org=org;this.#services=services;this.#servicePageData=servicePage;this.#serviceCursor=after;this.#quota=quota;
        if(!usable)this.#rememberNavigation(this.#catalogPageRequest(org,1),visible);
    }
    async #refreshAssignmentServices(org){
        const account=this.#client.state.accountId,page=this.#servicePageData?.page??1,after=this.#serviceCursor;
        const [rows,visible]=await this.#client.rpcReadGroup([['collab_service_catalog',{target_org:org.id,after_id:after,page_size:PAGE}],['collab_service_catalog_page',{target_org:org.id,requested_page:page}]]);
        const services=safeRows(rows,'service'),display=safeNumberedPage(visible,page,safeServiceCatalogPageRows);
        if(this.#org?.id!==org.id||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        this.#services=services;this.#servicePageData=display;this.#orgActivity=null;this.#warmSteps.delete('activity');this.#historyPages.clear();this.#warmSteps.delete('history');
    }
    async #loadServiceDisplay(org,page){
        const account=this.#client.state.accountId;
        const result=safeNumberedPage(await this.#readNavigation(this.#catalogPageRequest(org,page)),page,safeServiceCatalogPageRows);
        if(this.#org?.id!==org.id||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        this.#servicePageData=result;if(org.role==='member')this.#orgActivity=null;
    }
    async #openOrganization(org){
        this.#treeInbox=false;this.#treeGroups.clear();this.#treeServicesOpen=true;this.#myInvitationsOpen=false;
        this.#view='spaces';this.#orgPane='services';this.#historyKind='invitations';this.#directoryKind='members';this.#memberFilters=null;this.#orgLoading=true;
        this.#services=[];this.#servicePageData=null;this.#quota=null;this.#serviceCursor=null;this.#orgActivity=null;this.#clearWorkspace();this.#clearOwnership();this.#clearInvitations();this.#clearMembers();
        this.#org=org;
        const cached=this.#landingCatalog.get(org),account=this.#client.state.accountId;
        if(!(cached?.account===account&&cached.org===org&&performance.now()-cached.at<=12000&&navigator.onLine!==false&&!document.hidden))this.#render();
        try{await this.#loadServices(org,null,true);}finally{this.#orgLoading=false;}
    }
    reopenOrganizationList(){if(this.#client?.state.phase!=='ready'||!this.#pageDialog.open||!this.#pageHost?.isConnected||!this.#listCollapsed()||this.#busy||this.#actionDialog.open||!['spaces','workspace','contributions'].includes(this.#view))return false;this.#toggleOrgList();return true;}
    #listCollapsed(){
        if(window.matchMedia('(max-width: 760px)').matches&&this.#pageHost?.isConnected)return this.#mobileOrgListCollapsed;
        return this.#orgListCollapsed;
    }
    #toggleOrgList(){
        if(this.#busy||this.#treeInbox||this.#landingPreview()||!['spaces','workspace','contributions'].includes(this.#view)||this.#actionDialog.open)return;
        if(this.#inviteFormOpen){void this.#confirm('draftUnsaved').then(ok=>{if(ok&&this.#inviteFormOpen&&!this.#busy){this.#inviteFormOpen=false;this.#toggleOrgList();}});return;}
        const mobile=window.matchMedia('(max-width: 760px)').matches&&this.#pageHost?.isConnected;
        if(mobile){this.#mobileOrgListCollapsed=!this.#mobileOrgListCollapsed;this.#accountSecurityOpen=false;}
        else this.#orgListCollapsed=!this.#listCollapsed();
        this.#render();const focus=this.#listCollapsed()?(mobile?this.#dialog.querySelector('.collab-mobile-org-menu'):document.querySelector('.collab-header-org-toggle')||document.querySelector('.workspace-topbar .collab-page-title-toggle')||this.#dialog.querySelector('.collab-page-title-toggle')||this.#dialog.querySelector('.collab-org-heading-toggle')):this.#dialog.querySelector('.collab-list-toggle');focus?.focus({preventScroll:true});
    }
    #closeOrganization(){
        this.#treeInbox=false;this.#treeGroups.clear();this.#treeServicesOpen=true;
        clearTimeout(this.#warmTimer);this.#warmTimer=null;this.#warmOrg=null;this.#warmSteps.clear();this.#closeHistoryMenu();this.#orgListCollapsed=false;this.#mobileOrgListCollapsed=false;this.#org=null;this.#orgLoading=false;this.#orgPane='services';this.#historyKind='invitations';this.#directoryKind='members';this.#memberFilters=null;this.#services=[];this.#servicePageData=null;this.#serviceCursor=null;this.#quota=null;this.#orgActivity=null;this.#clearWorkspace();this.#clearOwnership();this.#clearInvitations();this.#clearMembers();this.#view='spaces';this.#render();
    }
    async #canSwitchOrganization(){
        if(this.#inviteDelivery||this.#inviteAttempt.organization){this.#notify('pendingInviteGuard','warning',9000);return false;}
        if(this.#inviteFormOpen&&!await this.#confirm('draftUnsaved'))return false;
        return await this.#mayLeaveClinical()&&!this.#inviteDelivery&&!this.#inviteAttempt.organization;
    }
    // Only current-account administrative metadata, never clinical data, persisted files or writes.
    #canSpeculate(){const connection=globalThis.navigator?.connection;return !document.hidden&&!connection?.saveData&&!['slow-2g','2g'].includes(connection?.effectiveType)&&connection?.effectiveType!=='3g'&&!(connection?.rtt>300)&&!(connection?.downlink>0&&connection.downlink<1)&&navigator.onLine!==false;}
    #scheduleLandingCatalog(){
        const attempts=this.#landingCatalog,org=nextLandingCatalog(this.#orgs,attempts),account=this.#client.state.accountId;
        if(this.#startup||this.#org||!this.#loaded||!org||this.#view!=='spaces'||this.#treeInbox||!account||!this.#client.canReadAhead||['owner','admin'].includes(org.role))return;
        this.#warmTimer=setTimeout(()=>{
            this.#warmTimer=null;
            if(!this.#canSpeculate()||this.#busy||this.#warmFlight||this.#aheadFlight||this.#org||nextLandingCatalog(this.#orgs,attempts)!==org||this.#landingCatalog!==attempts||this.#treeInbox||this.#view!=='spaces'||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)return;
            attempts.set(org,null);
            const controller=new AbortController(),{signal}=controller;this.#warmAbort=controller;this.#warmTarget={org,account,step:'landing'};
            const current=()=>!signal.aborted&&!this.#org&&!this.#treeInbox&&this.#landingCatalog===attempts&&this.#orgs.slice(0,3).includes(org)&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&this.#view==='spaces';
            let completed=false;
            const reads=[['collab_service_catalog',{target_org:org.id,after_id:null,page_size:PAGE}],['collab_service_catalog_page',{target_org:org.id,requested_page:1}]];
            this.#warmFlight=(async()=>{const values=await this.#client.rpcReadGroup(reads,{signal,leaseOnly:true});if(!current())return;safeRows(values[0],'service');safeNumberedPage(values[1],1,safeServiceCatalogPageRows);attempts.set(org,{org,account,at:performance.now(),values});completed=true;})().catch(()=>{if(!this.#busy&&this.#client.state.phase==='signed_out'){this.#afterSignout();if(this.#pageDialog.open)this.#render();}else if(!this.#busy&&this.#client.state.phase!=='ready'){this.#clearSpaces();this.#view='mfa';if(this.#pageDialog.open)this.#render();}}).finally(()=>{if(signal.aborted&&!completed&&this.#landingCatalog===attempts)attempts.delete(org);this.#warmFlight=null;this.#warmAbort=null;this.#warmTarget=null;if(completed||signal.aborted||this.#landingCatalog===attempts&&this.#client.state.phase==='ready')this.#scheduleWarm();});
        },SPECULATION_IDLE_MS);
    }
    #scheduleWarm(){
        if(!this.#canSpeculate()||this.#warmTimer!==null||this.#warmFlight||this.#aheadFlight||this.#busy||this.#client.state.phase!=='ready'||document.hidden)return;
        const org=this.#org,account=this.#client.state.accountId;
        if(!org){this.#scheduleLandingCatalog();return;}
        if(!this.#client.canReadAhead)return;
        if(this.#view!=='spaces'||!org||!['owner','admin'].includes(org.role)||this.#inviteFormOpen||this.#inviteDelivery||this.#inviteAttempt.organization)return;
        if(this.#warmOrg!==org){this.#warmOrg=org;this.#warmSteps.clear();this.#warmFailures.clear();}
        if(this.#warmSteps.size>=3||this.#warmSteps.has('directory')&&this.#warmSteps.has('activity')&&(this.#orgPane!=='history'||!this.#historyPages.has(this.#historyKind)))return;
        this.#warmTimer=setTimeout(()=>{
            this.#warmTimer=null;
            if(this.#busy||this.#warmFlight||this.#aheadFlight||document.hidden||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account||this.#org!==org||!this.#canSpeculate())return;
            if(this.#view!=='spaces'||this.#inviteFormOpen||this.#inviteDelivery||this.#inviteAttempt.organization||!this.#client.canReadAhead)return;
            const controller=new AbortController(),{signal}=controller;
            this.#warmAbort=controller;
            let step=null;
            const work=async()=>{
                const current=()=>!signal.aborted&&this.#org===org&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account;
                const pane=this.#orgPane,wasLoaded=this.#paneLoaded(pane);
                if(!this.#warmSteps.has('directory')){
                    this.#warmSteps.add(step='directory');this.#warmTarget={org,account,step};
                    const requests=[];if(!this.#inviteOpen)requests.push(['pending','collab_invitation_numbered_page',{target_org:org.id,requested_page:1,history:false}]);
                    const filters=this.#memberFilters?.org===org.id?this.#memberFilters:null;if(!this.#membersOpen)requests.push(['members','collab_member_management_page',{target_org:org.id,requested_page:1,search_text:filters?.search??'',filter_role:filters?.role??null,filter_status:filters?.status??null,filter_service:filters?.service??null}]);
                    if(!this.#ownershipOpen)requests.push(['ownership','collab_list_ownership_offers',{target_org:org.id,page_size:25}]);
                    if(requests.length){const values=await this.#client.rpcReadGroup(requests.map(([,name,args])=>[name,args]),{signal,leaseOnly:true});if(!current())return;
                    const directory=requests.flatMap(([kind],i)=>kind==='pending'||kind==='members'?[i]:[]),prepared=new Map(),size=adminDisplaySize(window.innerHeight);
                    if(directory.length){const pages=await completeDirectoryPages(this.#client,directory.map(i=>requests[i].slice(1)),directory.map(i=>values[i]),size,directory.map(i=>requests[i][0]==='pending'?rows=>{const parsed=safeInvitationRows(rows,org.role);if(parsed.some(r=>r.status!=='pending'))throw coded('invalid_response');return parsed;}:safeMemberDirectory),signal);if(!current())return;directory.forEach((i,j)=>prepared.set(i,pages[j]));}
                    for(let i=0;i<requests.length;i++){
                        const kind=requests[i][0],value=values[i];
                        if(kind==='pending'&&!this.#inviteOpen){const data=prepared.get(i);if(!current()||this.#inviteOpen)return;this.#inviteDisplaySize=data.size;this.#invitations=data.rows;this.#inviteCursor=data.page;this.#inviteTotal=data.total;this.#inviteOpen=true;this.#rememberNavigation(this.#invitationDisplayRequest(org,1,data.size),data);}
                        if(kind==='members'&&!this.#membersOpen){const data=prepared.get(i);if(!current()||this.#membersOpen||filters!==(this.#memberFilters?.org===org.id?this.#memberFilters:null))return;this.#memberDisplaySize=data.size;this.#members=data.rows;this.#memberCursor=data.page;this.#memberTotal=data.total;if(!filters)this.#memberDirectoryTotal=data.total;this.#membersOpen=true;this.#rememberNavigation(this.#memberDisplayRequest(org,1,data.size),data);}
                        if(kind==='ownership'&&!this.#ownershipOpen){this.#ownershipOffers=safeOwnershipOffers(value,org.id,account);this.#ownershipOpen=true;}
                    }}
                }else if(!this.#warmSteps.has('activity')){
                    this.#warmSteps.add(step='activity');this.#warmTarget={org,account,step};const period=activityPeriod('week'),page=this.#services,after=this.#serviceCursor,params={target_org:org.id,...activityBounds(period.from,period.to),after_id:after,page_size:PAGE},requests=[];
                    if(!this.#orgActivity)requests.push(['activity','collab_organization_management_overview',params]);if(this.#profileSnapshot?.account!==account)requests.push(['profile','collab_my_display_name',{}]);
                    if(requests.length){const values=await this.#client.rpcReadGroup(requests.map(([,name,args])=>[name,args]),{signal,leaseOnly:true});if(!current())return;for(let i=0;i<requests.length;i++){if(requests[i][0]==='activity'&&!this.#orgActivity&&this.#services===page&&this.#serviceCursor===after){const result=safeOrganizationOverview(values[i],params,account,page);this.#orgActivity={org,page,account,period:{...period},result};}if(requests[i][0]==='profile'){const name=values[i];if(name===null||typeof name==='string'&&Array.from(name).length<=100)this.#profileSnapshot={account,name:name??''};}}}
                }else if(!this.#warmSteps.has('history')&&this.#orgPane==='history'&&this.#historyPages.has(this.#historyKind)){
                    this.#warmSteps.add(step='history');this.#warmTarget={org,account,step};if(this.#historyPages.size<3)await this.#loadHistory(org,null,1,signal);if(current()&&this.#historyPages.size<3)throw coded('request_failed');
                }
                if(current()&&step)this.#warmFailures.delete(step);
                if(current()&&!this.#busy&&this.#view==='spaces'&&this.#orgPane===pane&&!wasLoaded&&this.#paneLoaded(pane))this.#updateOrgPane();
            };
            this.#warmFlight=work().catch(e=>{if(!this.#busy&&this.#client.state.phase==='signed_out'){this.#afterSignout();this.#render();}else if(!this.#busy&&this.#client.state.phase!=='ready'){this.#clearSpaces();this.#view='mfa';this.#render();}else if(!signal.aborted&&!this.#busy&&this.#warmOrg===org&&this.#org===org&&step&&!['forbidden','mfa_required','unverified_session','rate_limited','quota_or_rate_limit'].includes(e?.code)&&!this.#warmFailures.has(step)){this.#warmFailures.add(step);this.#warmSteps.delete(step);}}).finally(()=>{if(signal.aborted&&step&&this.#warmOrg===org)this.#warmSteps.delete(step);this.#warmFlight=null;this.#warmAbort=null;this.#warmTarget=null;this.#scheduleWarm();});
        },this.#warmFailures.size?750:SPECULATION_IDLE_MS);
    }
    #paneLoaded(key){
        return key==='services'?!this.#orgLoading:key==='activity'?!!this.#orgActivity:key==='members'?this.#membersOpen&&this.#inviteOpen:key==='ownership'?this.#ownershipOpen:key==='history'?this.#historyPages.has(this.#historyKind):false;
    }
    #localLoading(parent){
        if(!this.#busy&&!this.#paneReading&&!this.#startup&&!this.#orgLoading&&!this.#warmFlight){this.#p(parent,this.#t('notLoadedYet'),'hint');return;}
        const state=this.#el('div','','collab-local-loading');state.setAttribute('role','status');
        state.append(this.#el('span',this.#t('loadingSection'),'zs-loading-label'));
        const bars=this.#el('div','','zs-skeleton-lines');bars.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)bars.append(this.#el('span'));state.append(bars);parent.append(state);
    }
    #navigateOrgPane(key,org){
        if(this.#org!==org||!organizationPanes(org.role).includes(key)||this.#orgLoading||this.#busy&&!this.#paneReading)return;
        if(key!=='members'&&this.#inviteFormOpen){void this.#confirm('draftUnsaved').then(ok=>{if(ok&&this.#org===org&&!this.#busy){this.#inviteFormOpen=false;this.#navigateOrgPane(key,org);}});return;}
        this.#closeHistoryMenu();this.#orgPane=key;
        if(this.#paneReading||this.#paneLoaded(key)){this.#updateOrgPane();return;}
        const requestedHistory=this.#historyKind;this.#paneReading=true;this.#updateOrgPane();
        const organizationWarm=this.#warmFlight&&matchingOrgWarm(this.#warmTarget,org,this.#client.state.accountId,key)?this.#warmTarget:null;
        void this.#run(()=>this.#selectOrgPane(key,org),{quiet:true,paneOnly:true,navigationRead:!!organizationWarm,organizationWarm}).finally(()=>{
            this.#paneReading=false;
            const moved=this.#orgPane!==key||(key==='history'&&this.#historyKind!==requestedHistory);
            if(this.#org===org&&this.#client.state.phase==='ready'&&this.#view==='spaces'&&moved&&!this.#paneLoaded(this.#orgPane))this.#navigateOrgPane(this.#orgPane,org);
        });
    }
    #updateOrgPane(){
        if(this.#view!=='spaces'||this.#treeInbox)return;
        const pane=this.#dialog.querySelector('.collab-org-pane');if(!pane||!this.#org)return;
        for(const tab of this.#dialog.querySelectorAll('.collab-org-tabs [data-org-pane]'))tab.setAttribute('aria-pressed',String(tab.dataset.orgPane===this.#orgPane));
        if(this.#historyMenu&&pane.contains(this.#historyMenu.menu))this.#closeHistoryMenu();this.#syncHistoryMenu();pane.replaceChildren();this.#renderOrgPane(pane,this.#org,['owner','admin'].includes(this.#org.role));this.#syncTreeSelection();this.#syncDesktopHeader();
    }
    async #selectOrgPane(key,org){
        if(this.#org!==org||!organizationPanes(org.role).includes(key))throw coded('forbidden');
        if(key==='activity'&&!this.#orgActivity){if(org.role==='member')await this.#loadMemberActivity(org,activityPeriod('week'));else await this.#loadOrganizationActivity(org,activityPeriod('week'));}
        if(key==='members'){if(!this.#inviteOpen&&!this.#membersOpen)await this.#loadInitialDirectory(org);else{if(!this.#inviteOpen)await this.#loadInvitations(org,null);if(!this.#membersOpen)await this.#loadMembers(org,null);}}
        if(key==='ownership'&&!this.#ownershipOpen)await this.#loadOwnership(org);
        if(key==='history'&&!this.#paneLoaded(key))await this.#loadHistory(org,this.#historyKind);
    }
    async #mutate(name,args,scope){
        this.#landingCatalog=new Map();
        const key=this.#keys.get(scope,args);
        try{const result=await this.#client.rpc(name,{...args,request_key:key});this.#keys.complete(scope);return result;}
        catch(e){
            // Definitive database denials are not ambiguous network outcomes.
            if(['invalid_input','forbidden','fenton_shared_unsupported','fenton_evidence_required','quota_or_rate_limit','revision_conflict','request_conflict'].includes(e?.code))this.#keys.complete(scope);
            throw e;
        }
    }
    #signedOut(body){
        if(['verifySignup','verifyRecovery'].includes(this.#view)){
            const purpose=this.#view==='verifySignup'?'signup':'recovery';
            this.#heading(body,purpose==='signup'?'verifyTitle':'recoveryTitle');
            const form=this.#form(body,'verify',[['email','email',this.#email,true,254,'email'],['code','text','',true,10,'one-time-code']],async d=>{this.#email=d.email.trim();await this.#client.verifyEmailCode(this.#email,d.code,purpose);await this.#afterAuth();});
            const resend=this.#inline(form,'code','resend',()=>{const email=form.elements.namedItem('email');if(!email.reportValidity())return;const token=this.#authCaptcha?.take();if(this.#authCaptcha&&!token)return;this.#email=email.value.trim();void this.#run(async()=>{this.#cooldown();if(purpose==='signup')await this.#client.resendConfirmation(this.#email,token);else await this.#client.requestRecovery(this.#email,token);this.#message='sent';});});
            this.#authCaptcha=mountAuthTurnstile(form,this.#lang);this.#resendLabel(resend);this.#alternate(body,null,'backLogin',()=>this.#switch('login'));return;
        }
        if(this.#view==='signup'){
            this.#heading(body,'signupTitle','signupIntro');
            this.#form(body,'signup',[['email','email',this.#email,true,254,'email'],['newPassword','password','',true,128,'new-password'],['confirmPassword','password','',true,128,'new-password']],async d=>{this.#email=d.email.trim();await this.#client.signUp(this.#email,d.newPassword,this.#lang,d.captchaToken);this.#cooldown();this.#view='verifySignup';this.#message='sent';});
            this.#alternate(body,'hasAccount','login',()=>this.#switch('login'));this.#alternate(body,null,'confirmLink',()=>this.#switch('verifySignup'));return;
        }
        if(this.#view==='recover'){
            this.#heading(body,'recoverTitle','recoverIntro');
            this.#form(body,'sendCode',[['email','email',this.#email,true,254,'email']],async d=>{this.#email=d.email.trim();await this.#client.requestRecovery(this.#email,d.captchaToken);this.#cooldown();this.#view='verifyRecovery';this.#message='sent';});
            this.#alternate(body,null,'backLogin',()=>this.#switch('login'));return;
        }
        this.#heading(body,'loginTitle');
        const form=this.#form(body,'login',[['email','email',this.#email,true,254,'email'],['password','password','',true,128,'current-password']],async d=>{this.#email=d.email.trim();await this.#client.signIn(this.#email,d.password,d.captchaToken);await this.#afterAuth();});
        this.#inline(form,'password','forgot',()=>{this.#email=form.elements.namedItem('email').value.trim();this.#switch('recover');});
        this.#alternate(body,'noAccount','signup',()=>{this.#email=form.elements.namedItem('email').value.trim();this.#switch('signup');});
        this.#alternate(body,null,'confirmLink',()=>{this.#email=form.elements.namedItem('email').value.trim();this.#switch('verifySignup');});
    }
    #manageMfa(body){
        this.#heading(body,'manageMfa');
        if(!this.#factorsLoaded){this.#localLoading(body);this.#button(body,'refresh',()=>void this.#run(async()=>{this.#factors=await this.#client.listFactors();this.#factorsLoaded=true;},{quiet:true}));this.#button(body,'cancel',()=>{if(this.#accountReturn){this.#view='accountSecurity';this.#render();}else this.#switch('spaces');});return;}
        this.#p(body,this.#t('mfaActiveMenu'),'hint');
        const factors=this.#factors.slice(0,10),account=this.#client.state.accountId;
        if(this.#mfaRemoveTarget){
            const target=this.#mfaRemoveTarget;if(!factors.some(f=>f.id===target)){this.#mfaRemoveTarget=null;return;}
            const form=this.#form(body,'mfaRemoveFactor',[['totp','text','',true,6,'one-time-code']],async d=>{
                if(this.#client.state.accountId!==account||!factors.some(f=>f.id===d.mfaProofFactor)||!await this.#confirm('mfaRemoveConfirm'))return;
                await this.#client.removeVerifiedTotp(target,d.mfaProofFactor,d.totp);
                this.#mfaRemoveTarget=null;if(this.#client.state.phase==='signed_out'){this.#afterSignout();this.#message='mfaRemoved';}else{await this.#afterAuth();this.#message='mfaRemoved';}
            });
            const label=this.#el('label',this.#t('mfaProofFactor'),'collab-field'),select=this.#el('select');select.name='mfaProofFactor';for(const f of factors){const option=this.#el('option',f.name||f.id.slice(-8));option.value=f.id;select.append(option);}select.value=target;label.append(select);form.insertBefore(label,form.firstChild);
            this.#button(body,'cancel',()=>{this.#mfaRemoveTarget=null;this.#render();});return;
        }
        for(const f of factors){const row=this.#el('div','','collab-mfa-factor-row');row.append(this.#el('strong',f.name||f.id.slice(-8)));this.#button(row,'mfaRemoveFactor',()=>{this.#mfaRemoveTarget=f.id;this.#render();});body.append(row);}
        this.#button(body,'cancel',()=>{if(this.#accountReturn){this.#mfaRemoveTarget=null;this.#view='accountSecurity';this.#render();}else this.#switch('spaces');});
    }
    #mfa(body,state){
        if(!this.#factorsLoaded){this.#mfaHeading(body,'mfaIntro');this.#button(body,'refresh',()=>void this.#run(async()=>{this.#factors=await this.#client.listFactors();this.#factorsLoaded=true;}),true);return;}
        if(state.phase==='recovery'&&(state.aal==='aal2'||!this.#factors.length)){this.#password(body,true);return;}
        if(this.#mfaDeferred&&!this.#factors.length&&!this.#enrollment&&state.phase==='mfa_required'){this.#heading(body,'limitedTitle','limitedHelp');this.#button(body,'setup',()=>{this.#mfaDeferred=false;this.#render();},true);this.#button(body,'close',()=>this.#dialog.close());return;}
        this.#mfaHeading(body,this.#enrollment?'mfaEnrollHelp':this.#factors.length?'mfaVerifyHelp':'mfaIntro');
        if(this.#enrollment){
            const unified=!!this.#accountReturn&&this.#view==='mfaSetup';
            const layout=unified?this.#el('div','','collab-account-mfa-grid'):body;
            const left=unified?this.#el('section','','collab-account-mfa-step collab-account-mfa-config'):body;
            const right=unified?this.#el('section','','collab-account-mfa-step collab-account-mfa-confirm'):body;
            const rightColumn=unified?this.#el('div','','collab-account-mfa-right'):body;
            if(unified){const heading=(parent,number,key)=>{const row=this.#el('h4','','collab-account-mfa-step-title'),badge=this.#el('span',String(number),'collab-account-mfa-number');row.append(badge,this.#el('span',this.#t(key)));parent.append(row);};heading(left,1,'accountMfaStep1');heading(right,2,'accountMfaStep2');rightColumn.append(right);layout.append(left,rightColumn);body.append(layout);}
            const setup=this.#el('div','','collab-qr-setup');const fallback=this.#el('p',this.#t('qrUnavailable'),'hint');fallback.hidden=!!this.#enrollment.qr;if(this.#enrollment.qr){const img=this.#el('img','','collab-qr');img.alt=this.#t('qrAlt');img.referrerPolicy='no-referrer';img.addEventListener('error',()=>{img.remove();fallback.hidden=false;},{once:true});img.src=this.#enrollment.qr;setup.append(img);}setup.append(fallback);
            const manual=this.#el('div','','collab-manual-key');manual.append(this.#el('span',this.#t('manualKey'),'hint'));this.#secretCopyRow(manual,this.#enrollment.secret,{iconOnly:unified});setup.append(manual);left.append(setup);
            const form=this.#form(right,'verify',[['totp','text','',true,6,'one-time-code']],async d=>{await this.#client.verifyTotp(this.#enrollment.id,d.totp);await this.#afterAuth();});form.classList.add('collab-mfa-form');
            const actions=this.#el('div','','collab-pair collab-mfa-actions'),submit=form.querySelector('.collab-submit');
            if(unified){form.id='collab-account-mfa-verification';submit.setAttribute('form',form.id);rightColumn.append(actions);}else submit.before(actions);
            actions.append(submit);this.#button(actions,'cancel',()=>{if(this.#accountReturn&&this.#view==='mfaSetup'){this.#cancelAccountEnrollment();return;}void this.#run(async()=>{if(this.#view==='mfaSetup'&&this.#actionDialog.open){this.#dialog=this.#pageDialog;this.#actionDialog.close();this.#actionDialog.replaceChildren();this.#view='spaces';}try{await this.#client.cancelEnrollment();this.#enrollment=null;if(this.#view==='mfaSetup')this.#view='spaces';}catch(e){if(this.#enrollment)this.#view='mfaSetup';throw e;}},{quiet:true});});return;
        }
        if(this.#factors.length){
            const factors=this.#factors.slice(0,10);if(!factors.some(f=>f.id===this.#factorId))this.#factorId=factors[0].id;
            if(factors.length>1){const label=this.#el('label',this.#t('chooseFactor'),'collab-field'),select=this.#el('select');for(const f of factors){const o=this.#el('option',f.name||f.id.slice(-8));o.value=f.id;select.append(o);}select.value=this.#factorId;select.addEventListener('change',()=>this.#factorId=select.value);label.append(select);body.append(label);}
            this.#form(body,'verify',[['totp','text','',true,6,'one-time-code']],async d=>{await this.#client.verifyTotp(this.#factorId,d.totp);await this.#afterAuth();});
        }else{const actions=this.#el('div','','collab-pair collab-mfa-actions');body.append(actions);this.#button(actions,'setup',()=>void this.#run(async()=>{this.#enrollment=await this.#client.enrollTotp();}),true);if(state.phase==='mfa_required')this.#button(actions,'skipMfa',()=>{this.#mfaDeferred=true;this.#render();});}
    }
    #password(body,recovery=false){
        this.#headingInfo(body,'passwordTitle','passwordSecurityHelp');
        const fields=[['newPassword','password','',true,128,'new-password'],['confirmPassword','password','',true,128,'new-password']];
        if(this.#passwordCodeRequired)fields.push(['nonce','text','',true,8,'one-time-code']);
        const form=this.#form(body,'changePassword',fields,async d=>{
            try{await this.#client.changePassword(d.newPassword,d.nonce||null);}
            catch(e){if(['reauthentication_needed','reauthentication_not_valid'].includes(e?.code))this.#passwordCodeRequired=true;throw e;}
            this.#afterSignout();this.#message='changed';
        });
        if(this.#passwordCodeRequired){
            const receive=this.#inline(form,'nonce','reauth',()=>void this.#run(async()=>{
                this.#passwordCodeUntil=Date.now()+60000;
                await this.#client.requestReauthentication();this.#message='passwordCodeSent';
            }));
            this.#resendLabel(receive,'reauth',this.#passwordCodeUntil);
        }
        if(!recovery&&!this.#accountReturn)this.#alternate(body,null,'back',()=>this.#switch('spaces'));
    }
    #emailChangeView(body){
        this.#headingInfo(body,'emailChangeTitle','emailChangeHelp');
        const ctx=this.#emailChange;let progressHeader=null;
        if(this.#accountReturn&&ctx?.accountId===this.#client.state.accountId){const progress=this.#el('div','','collab-account-email-progress');progressHeader=this.#el('div','','collab-account-email-progress-header');progressHeader.append(this.#el('span',this.#t(ctx.pending?'accountEmailStep2':'accountEmailStep1')));progress.append(progressHeader);const track=this.#el('div','','collab-account-step-track');for(let i=0;i<2;i++){const part=this.#el('span');part.classList.toggle('is-done',i===0||!!ctx.pending);track.append(part);}progress.append(track);body.append(progress);}
        if(!ctx||ctx.accountId!==this.#client.state.accountId){if(this.#busy)this.#localLoading(body);else this.#button(body,'refresh',()=>void this.#run(async()=>{this.#emailChange=await this.#client.emailChangeContext();},{quiet:true}));if(!this.#accountReturn)this.#alternate(body,null,'back',()=>this.#switch('spaces'));return;}
        if(!ctx.pending){
            if(this.#accountReturn){const field=this.#el('div','','collab-account-current-email'),caption=this.#el('span',this.#t('emailChangeCurrent')),address=this.#el('strong',ctx.current);address.dir='ltr';field.append(caption,address);body.append(field);}else{const line=this.#p(body,this.#t('emailChangeCurrent')+' : '+ctx.current,'hint');line.dir='auto';}
            this.#form(body,'sendCode',[['newEmail','email','',true,254,'email']],async d=>{this.#emailChange=await this.#client.requestEmailChange(d.newEmail);this.#emailConfirmed.clear();this.#cooldown();this.#message='emailChangeSent';});
        }else{
            const form=this.#el('form','','collab-form collab-email-confirm-form');body.append(form);
            const resendRow=this.#el('div','','collab-email-resend');(progressHeader||form).append(resendRow);
            const resend=this.#link(resendRow,'resend',()=>void this.#run(async()=>{this.#emailChange=await this.#client.requestEmailChange(ctx.pending);this.#emailConfirmed.clear();this.#cooldown();this.#message='emailChangeSent';}));this.#resendLabel(resend);
            for(const side of ['old','new']){
                const row=this.#el('div','','collab-email-confirm-row'),identity=this.#el('div','','collab-email-identity'),id='collab-email-confirm-'+side;
                const label=this.#el('label',this.#t(side==='old'?'emailChangeCurrent':'emailChangePending'));label.htmlFor=id;
                const address=this.#el('span',side==='old'?ctx.current:ctx.pending);address.dir='auto';identity.append(label,address);row.append(identity);
                if(this.#emailConfirmed.has(side)){const confirmed=this.#el('span','✓ '+this.#t('emailChangeVerified'),'collab-email-confirmed');confirmed.setAttribute('role','status');row.append(confirmed);}
                else{const input=this.#el('input');input.id=id;input.name=side;input.type='text';input.inputMode='numeric';input.pattern='[0-9]{6,10}';input.maxLength=10;input.autocomplete='one-time-code';input.placeholder=this.#t('emailCodeHint');input.dir='ltr';input.setAttribute('aria-label',this.#t(side==='old'?'emailChangeOldCode':'emailChangeNewCode'));row.append(input);}
                form.append(row);
            }
            const submit=this.#el('button',this.#t('verify'),'btn primary collab-submit');submit.type='submit';submit.disabled=this.#busy;
            if(this.#accountReturn){
                const actions=this.#el('div','','collab-account-email-actions');actions.append(submit);form.append(actions);
                this.#button(actions,'accountCancelEmail',()=>void this.#run(async()=>{this.#emailChange=await this.#client.cancelEmailChange(ctx);this.#emailConfirmed.clear();this.#resendUntil=0;this.#message='emailChangeCancelled';},{quiet:true})).classList.add('collab-email-cancel');
            }else form.append(submit);
            form.addEventListener('submit',e=>{e.preventDefault();if(this.#busy)return;
                const codes=Object.fromEntries(new FormData(form));const sides=['old','new'].filter(side=>codes[side]&&!this.#emailConfirmed.has(side));
                if(!sides.length){const first=form.querySelector('input');if(first){first.required=true;first.reportValidity();first.required=false;}return;}
                form.querySelectorAll('input').forEach(input=>input.value='');
                void this.#run(async()=>{for(const side of sides){
                    const result=await this.#client.confirmEmailChange(side,codes[side],ctx);
                    if(result.completed){this.#afterSignout();this.#message='emailChangeDone';return;}
                    this.#emailChange=result.context;this.#emailConfirmed.add(side);this.#message='emailChangePartial';
                }});
            });
        }
        if(!this.#accountReturn)this.#alternate(body,null,'back',()=>{this.#emailChange=null;this.#emailConfirmed.clear();this.#switch('spaces');});
    }
    #page(parent,rows,cursor,load){
        if(!cursor&&rows.length<PAGE)return;
        const toolbar=this.#el('div','','toolbar');parent.append(toolbar);
        if(cursor)this.#button(toolbar,'first',()=>void this.#run(()=>load(null),{quiet:true,loadingHost:parent}));
        if(rows.length===PAGE)this.#button(toolbar,'next',()=>void this.#run(()=>load(rows.at(-1).id),{quiet:true,loadingHost:parent}));
    }
    #quotaLine(body,q,key,count,limit){
        if(q&&Number.isSafeInteger(q[count])&&Number.isSafeInteger(q[limit]))this.#p(body,this.#t(key)+': '+q[count]+' / '+q[limit],'hint');
    }
     #invalidateNavigationAhead(){clearTimeout(this.#aheadTimer);this.#aheadTimer=null;clearTimeout(this.#professionalAheadTimer);this.#professionalAheadTimer=null;this.#clearPaginationTimers();this.#aheadEpoch++;this.#warmAbort?.abort();this.#aheadAbort?.abort();this.#navigationAhead.clear();}
    #clearPaginationTimers(){for(const timer of this.#paginationTimers)clearTimeout(timer);this.#paginationTimers.clear();}
    #adminRequest(org,name,args){
        const account=this.#client.state.accountId,current=()=>this.#org===org&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&['owner','admin'].includes(org.role)&&this.#view==='spaces'&&this.#dialog===this.#pageDialog&&this.#dialog.open&&!document.hidden&&navigator.onLine!==false;
        return {key:JSON.stringify([account,org.id,org.role,name,args]),rpc:[name,args],current,read:async signal=>signal?(await this.#client.rpcReadGroup([[name,args]],{signal,leaseOnly:true}))[0]:this.#client.rpc(name,args)};
    }
    #rememberNavigation(request,value){
        if(request.current())this.#navigationAhead.start(request.key,request.current,()=>value).catch(()=>{});
    }
    async #readNavigation(request){
        if(this.#navigationRead&&request.current())return this.#navigationAhead.start(request.key,request.current,request.read);
        const value=await request.read();
        this.#rememberNavigation(request,value);
        return value;
    }
    #cachedServiceNavigation(scope,ctx,reads){
        if(!this.#navigationRead)return null;
        const request=this.#serviceReadRequest(scope,ctx,reads);
        return this.#navigationAhead.find(request.key,request.current);
    }
    #warmNavigation(request){
        if(!this.#canSpeculate()||!this.#client.canReadAhead)return;
        if(this.#busy||this.#warmFlight||this.#aheadFlight||!request.current()||this.#navigationAhead.find(request.key,request.current))return;
        const controller=new AbortController();
        this.#aheadAbort=controller;this.#aheadKey=request.key;
        this.#aheadFlight=this.#navigationAhead.start(request.key,request.current,()=>request.read(controller.signal)).catch(()=>{if(!this.#busy&&this.#client.state.phase==='signed_out'){this.#afterSignout();this.#render();}else if(!this.#busy&&this.#client.state.phase!=='ready'){this.#clearSpaces();this.#view='mfa';this.#render();}}).finally(()=>{this.#aheadFlight=null;this.#aheadAbort=null;this.#aheadKey=null;this.#scheduleWarm();});
        return this.#aheadFlight;
    }
    async #warmScheduledNavigation(request,current){
        if(current()){const ready=this.#navigationAhead.find(request.key,request.current);if(ready)return ready.catch(()=>null);}
        while(current()&&(this.#warmFlight||this.#aheadFlight))await (this.#warmFlight||this.#aheadFlight);
        if(current())await this.#warmNavigation(request);
        if(current()){const cached=this.#navigationAhead.find(request.key,request.current);if(cached)return cached.catch(()=>null);}
        return null;
    }
    #memberPageRequest(org,page){
        const f=this.#memberFilters?.org===org.id?this.#memberFilters:null;
        return this.#adminRequest(org,'collab_member_management_page',{target_org:org.id,requested_page:page,search_text:f?.search??'',filter_role:f?.role??null,filter_status:f?.status??null,filter_service:f?.service??null});
    }
    #invitationPageRequest(org,page){return this.#adminRequest(org,'collab_invitation_numbered_page',{target_org:org.id,requested_page:page,history:false});}
    #historyPageRequest(org,kind,page){return this.#adminRequest(org,'collab_organization_history_page',{target_org:org.id,history_kind:kind,requested_page:page});}
    #adminDisplayRequest(org,page,size,requestAt,parse){
        const reference=requestAt(1),filters=this.#memberFilters,account=this.#client.state.accountId;
        const scope=()=>this.#org===org&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&this.#memberFilters===filters&&['owner','admin'].includes(org.role);
        const current=()=>scope()&&reference.current();
        const read=async(signal,seed=null)=>{
            const readGroup=async pages=>{signal?.throwIfAborted();if(!scope())throw coded('forbidden');const values=await this.#client.rpcReadGroup(pages.map(n=>requestAt(n).rpc),{signal,leaseOnly:!!signal});signal?.throwIfAborted();if(!scope())throw coded('forbidden');return values;};
            const probeFirst=page===1&&reference.rpc[0]==='collab_member_management_page'&&filters?.org===org.id;
            return readAdminDisplayPage(async n=>(await readGroup([n]))[0],page,size,parse,seed,readGroup,probeFirst);
        };
        return {key:JSON.stringify(['admin-display',reference.key,page,size]),current,read};
    }
    #memberDisplayRequest(org,page,size=this.#memberDisplaySize||adminDisplaySize(window.innerHeight)){return this.#adminDisplayRequest(org,page,size,p=>this.#memberPageRequest(org,p),safeMemberDirectory);}
    #invitationDisplayRequest(org,page,size=this.#inviteDisplaySize||adminDisplaySize(window.innerHeight)){return this.#adminDisplayRequest(org,page,size,p=>this.#invitationPageRequest(org,p),rows=>{const p=safeInvitationRows(rows,org.role);if(p.some(r=>r.status!=='pending'))throw coded('invalid_response');return p;});}
    #historyDisplayRequest(org,kind,page,size=this.#historyPages.get(kind)?.size||adminDisplaySize(window.innerHeight,true)){return this.#adminDisplayRequest(org,page,size,p=>this.#historyPageRequest(org,kind,p),kind==='invitations'?rows=>safeRecentInvitationHistory(rows,org.role):rows=>safeMembershipHistory(rows,kind));}
    #scheduleAdminFit(){
        clearTimeout(this.#adminFitTimer);
        const org=this.#org,kind=this.#historyKind,directory=this.#directoryKind,pane=this.#orgPane,account=this.#client?.state.accountId;
        if(!org||!['owner','admin'].includes(org.role)||!['members','history'].includes(pane)||this.#treeInbox||this.#view!=='spaces')return;
        this.#adminFitTimer=setTimeout(()=>{
            if(this.#org!==org||this.#client.state.accountId!==account||this.#client.state.phase!=='ready'||this.#view!=='spaces'||this.#orgPane!==pane||this.#historyKind!==kind||this.#directoryKind!==directory||this.#treeInbox||this.#busy||this.#actionDialog.open||this.#inviteFormOpen||this.#inviteDelivery||this.#inviteAttempt.organization||this.#historyMenu||document.hidden)return;
            const history=pane==='history',members=!history&&directory==='members',data=history?this.#historyPages.get(kind):members?(this.#membersOpen?{page:this.#memberCursor,total:this.#memberTotal,size:this.#memberDisplaySize}:null):(this.#inviteOpen?{page:this.#inviteCursor,total:this.#inviteTotal,size:this.#inviteDisplaySize}:null);
            if(!data?.size)return;
            const size=adminDisplaySize(window.innerHeight,history);
            if(size===data.size)return;
            if(data.page===1&&data.total<=Math.min(size,data.size)){if(history)data.size=size;else if(members)this.#memberDisplaySize=size;else this.#inviteDisplaySize=size;return;}
            const page=Math.floor((data.page-1)*data.size/size)+1,preferred=this.#memberPreferredService;
            void this.#run(async()=>{if(history)await this.#loadHistory(org,kind,page,undefined,size);else if(members){await this.#loadMembers(org,page,true,size);this.#memberPreferredService=preferred;}else await this.#loadInvitations(org,page,this.#inviteHistoryPage,size);},{quiet:true,paneOnly:true});
        },220);
    }
    #catalogPageRequest(org,page){
        const account=this.#client.state.accountId,name='collab_service_catalog_page',args={target_org:org.id,requested_page:page};
        // Only the server-filtered service catalog is reusable by ordinary organization members.
        const current=()=>this.#org===org&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&['owner','admin','member'].includes(org.role)&&['spaces','workspace'].includes(this.#view)&&!this.#lot&&this.#dialog===this.#pageDialog&&this.#dialog.open&&!document.hidden&&navigator.onLine!==false;
        return {key:JSON.stringify([account,org.id,org.role,name,args]),rpc:[name,args],current,read:async signal=>signal?(await this.#client.rpcReadGroup([[name,args]],{signal,leaseOnly:true}))[0]:this.#client.rpc(name,args)};
    }
    #restoreNumberedLayout(snapshot,requested){
        const {key,org,workspace,account,lang,view,pane,history,directory,width,height,focus,origin,last}=snapshot;
        if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account||this.#org!==org||this.#workspace!==workspace||this.#lang!==lang||this.#view!==view||this.#orgPane!==pane||this.#historyKind!==history||this.#directoryKind!==directory)return;
        const host=this.#dialog.querySelector('[data-numbered-layout="'+key+'"]'),bar=host?.querySelector(':scope > .collab-numbered-page');
        if(!host?.isConnected||bar?.querySelector('[aria-current=page]')?.dataset.pageControl!==String(requested))return;
        const wrap=host.querySelector(':scope > [data-numbered-rows]');
        if(wrap&&requested===last&&height>0&&Math.abs(host.clientWidth-width)<=1&&typeof ResizeObserver==='function'){
            // Geometry only, never placeholder records or a data cache. Release the reserve on a width change.
            wrap.style.minBlockSize=height+'px';
            const observer=new ResizeObserver(()=>{if(!host.isConnected||!wrap.isConnected||Math.abs(host.clientWidth-width)>1){wrap.style.removeProperty('min-block-size');observer.disconnect();}});
            observer.observe(host);
        }
        if(focus&&(!document.activeElement?.isConnected||document.activeElement===document.body||document.activeElement===this.#dialog||document.activeElement===origin)){
            const controls=[...bar.querySelectorAll('.collab-numbered-nav > button:not(:disabled)')];
            (controls.find(b=>b.dataset.pageControl===origin.dataset.pageControl)||controls.find(b=>b.dataset.pageControl===(requested===last?'previous':'next'))||controls[0])?.focus({preventScroll:true});
        }
    }
    #numberedPage(parent,page,total,load,size=ADMIN_PAGE_SIZE,local=false,prefetch=null,layoutKey=null){
        const last=Math.max(1,Math.ceil(total/size));if(last<=1)return;
        if(layoutKey)parent.dataset.numberedLayout=layoutKey;
        const bar=this.#el('div','','collab-numbered-page'),from=(page-1)*size+1,to=Math.min(page*size,total),fmt=n=>n.toLocaleString(this.#lang);
        const range=this.#t('numberedRange').replace('{from}',fmt(from)).replace('{to}',fmt(to)).replace('{total}',fmt(total));
        const count=this.#el('span',range,'hint');count.setAttribute('aria-live','polite');bar.append(count);
        parent.append(bar);
        const nav=this.#el('nav','','collab-numbered-nav');nav.setAttribute('aria-label',this.#t('numberedNavigation'));nav.style.setProperty('--collab-page-digits',String(Array.from(fmt(last)).length));bar.append(nav);
        const go=(n,origin)=>{
            if(this.#busy||n<1||n>last||n===page)return;
            const focused=document.activeElement===origin,wrap=layoutKey?parent.querySelector(':scope > [data-numbered-rows]'):null;
            const snapshot=layoutKey?{key:layoutKey,org:this.#org,workspace:this.#workspace,account:this.#client.state.accountId,lang:this.#lang,view:this.#view,pane:this.#orgPane,history:this.#historyKind,directory:this.#directoryKind,width:parent.clientWidth,height:page*size<=total&&last*size>total&&n===last?(wrap?.getBoundingClientRect().height??0):0,focus:focused,origin,last}:null;
            if(local){
                const done=load(n);
                if(snapshot){if(done&&typeof done.then==='function')void done.then(()=>this.#restoreNumberedLayout(snapshot,n));else this.#restoreNumberedLayout(snapshot,n);}
                else if(focused&&!bar.isConnected&&parent.isConnected){const controls=[...parent.querySelectorAll('.collab-numbered-nav > button:not(:disabled)')];(controls.find(b=>b.dataset.pageControl===origin.dataset.pageControl)||controls.find(b=>b.dataset.pageControl===(n===last?'previous':'next'))||controls[0])?.focus({preventScroll:true});}
            }else void this.#run(()=>load(n),{quiet:true,paneOnly:true,navigationRead:!!prefetch,navigationRequest:prefetch?.(n),loadingHost:parent,retainTable:!!prefetch}).then(()=>{if(snapshot)this.#restoreNumberedLayout(snapshot,n);});
        };
        const rtl=this.#lang==='ar',warm=(button,n)=>{if(!prefetch||n<1||n>last||n===page)return;const run=()=>{if(button.isConnected&&!button.disabled){const request=prefetch(n);if(request)this.#warmNavigation(request);}};button.addEventListener('pointerenter',run);button.addEventListener('focus',run);};
        const previous=this.#button(nav,'numberedPrevious',()=>go(page-1,previous));previous.dataset.pageControl='previous';previous.textContent=rtl?'›':'‹';previous.title=this.#t('numberedPrevious');previous.setAttribute('aria-label',previous.title);previous.disabled=this.#busy||page<=1;warm(previous,page-1);
        for(const n of numberedPageLinks(page,total,size)){if(n===null){const gap=this.#el('span','…','collab-page-gap');gap.setAttribute('aria-hidden','true');nav.append(gap);continue;}const b=this.#button(nav,'numberedPage',()=>go(n,b));b.dataset.pageControl=String(n);b.textContent=fmt(n);b.title=this.#t('numberedPage').replace('{page}',fmt(n));b.setAttribute('aria-label',b.title);if(n===page){b.setAttribute('aria-current','page');b.disabled=true;}else warm(b,n);}
        const next=this.#button(nav,'numberedNext',()=>go(page+1,next));next.dataset.pageControl='next';next.textContent=rtl?'‹':'›';next.title=this.#t('numberedNext');next.setAttribute('aria-label',next.title);next.disabled=this.#busy||page>=last;warm(next,page+1);
        if(prefetch&&last>1){
            const epoch=this.#aheadEpoch,adjacent=paginationWarmOrder(page,last);
            const timer=setTimeout(async()=>{this.#paginationTimers.delete(timer);
                const current=()=>epoch===this.#aheadEpoch&&!this.#busy&&bar.isConnected&&!!bar.getClientRects().length&&this.#canSpeculate();
                for(const n of adjacent){if(!current())return;const request=prefetch(n);if(request)await this.#warmScheduledNavigation(request,current);}
            },SPECULATION_IDLE_MS);this.#paginationTimers.add(timer);
        }
    }
    async #loadInitialDirectory(org){
        if(this.#org!==org||!['owner','admin'].includes(org.role))throw coded('forbidden');
        const account=this.#client.state.accountId,filters=this.#memberFilters,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        const requests=[this.#invitationPageRequest(org,1),this.#memberPageRequest(org,1)];
        const [rawInvitations,rawMembers]=await this.#client.rpcReadGroup(requests.map(request=>request.rpc));
        const size=adminDisplaySize(window.innerHeight);
        const [invitations,members]=await completeDirectoryPages(this.#client,requests.map(request=>request.rpc),[rawInvitations,rawMembers],size,[rows=>{const parsed=safeInvitationRows(rows,org.role);if(parsed.some(r=>r.status!=='pending'))throw coded('invalid_response');return parsed;},safeMemberDirectory]);
        if(this.#org!==org||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account||this.#memberFilters!==filters)throw coded('forbidden');
        this.#clearMembers();this.#inviteDisplaySize=invitations.size;this.#memberDisplaySize=members.size;
        this.#invitations=invitations.rows;this.#inviteCursor=invitations.page;this.#inviteTotal=invitations.total;this.#inviteOpen=true;
        this.#members=members.rows;this.#memberCursor=members.page;this.#memberTotal=members.total;if(!filters||filters.org!==org.id)this.#memberDirectoryTotal=members.total;this.#membersOpen=true;
        this.#rememberNavigation(this.#invitationDisplayRequest(org,1,size),invitations);this.#rememberNavigation(this.#memberDisplayRequest(org,1,size),members);
        this.#perf('panel.initial-directory',started);
    }
    async #loadMembers(org,after,preserveHistory=false,size=this.#memberDisplaySize||adminDisplaySize(window.innerHeight)){
        if(!preserveHistory)this.#clearMembers();
        if(this.#org?.id!==org.id||!['owner','admin'].includes(org.role))throw coded('forbidden');
        const account=this.#client.state.accountId,requested=after??1;
        const filters=this.#memberFilters?.org===org.id?this.#memberFilters:null;
        const data=await this.#readNavigation(this.#memberDisplayRequest(org,requested,size));
        if(this.#org?.id!==org.id||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        this.#memberDisplaySize=data.size;this.#members=data.rows;this.#memberCursor=data.page;this.#memberTotal=data.total;if(!filters)this.#memberDirectoryTotal=data.total;this.#membersOpen=true;
    }
    #memberSelect(form,key,options,current,labelKey=key){
        const label=this.#el('label',this.#t(labelKey),'collab-field'),select=this.#el('select');
        select.name=key;select.required=true;
        for(const value of options){const option=this.#el('option',this.#t(value));option.value=value;select.append(option);}
        select.value=current;label.append(select);form.insertBefore(label,form.querySelector('button[type="submit"]'));
    }
    #pagedServicePicker(org,key,name,emptyValue,emptyLabel,selected=null,activeOnly=false){
        const account=this.#client.state.accountId,initial=this.#servicePageData;
        const field=this.#el('div','','collab-field'),label=this.#el('label',this.#t(key)),select=this.#el('select');
        select.name=name;select.required=activeOnly;label.append(select);field.append(label);
        const nav=this.#el('div','','collab-numbered-nav'),status=this.#el('span','','hint');
        status.setAttribute('aria-live','polite');nav.setAttribute('role','group');nav.setAttribute('aria-label',this.#t('numberedNavigation'));
        field.append(nav,status);
        let page=initial??{page:1,total:0,rows:[]},choice=selected,available=[],loading=false;
        const current=()=>this.#org===org&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&this.#view==='spaces'&&this.#dialog===this.#pageDialog&&this.#dialog.open;
        const render=()=>{
            if(choice){const fresh=page.rows.find(s=>s.id===choice.id);if(fresh)choice=fresh;}
            const invalidChoice=activeOnly&&choice?.archived===true;
            available=servicePickerOptions(page.rows,choice,activeOnly);
            const empty=this.#el('option',this.#t(emptyLabel));empty.value=emptyValue;select.replaceChildren(empty);
            for(const service of available){const option=this.#el('option',service.name);option.value=service.id;select.append(option);}
            if(invalidChoice){const invalid=this.#el('option',choice.name+' · '+this.#t('serviceArchived'));invalid.value='';invalid.disabled=true;select.append(invalid);select.value='';}
            else select.value=choice?.id??emptyValue;
            nav.replaceChildren();const last=Math.max(1,Math.ceil(page.total/ADMIN_PAGE_SIZE)),rtl=this.#lang==='ar';
            if(last>1){
                const prev=this.#button(nav,'numberedPrevious',()=>void load(page.page-1));prev.textContent=rtl?'›':'‹';prev.title=this.#t('numberedPrevious');prev.setAttribute('aria-label',prev.title);prev.disabled=this.#busy||loading||page.page<=1;
                const count=this.#el('span',page.page.toLocaleString(this.#lang)+' / '+last.toLocaleString(this.#lang),'hint');nav.append(count);
                const next=this.#button(nav,'numberedNext',()=>void load(page.page+1));next.textContent=rtl?'‹':'›';next.title=this.#t('numberedNext');next.setAttribute('aria-label',next.title);next.disabled=this.#busy||loading||page.page>=last;
                for(const [button,delta] of [[next,1],[prev,-1]]){button.dataset.pickerDirection=String(delta);const warm=()=>{if(current()&&field.isConnected&&!button.disabled&&!loading)this.#warmNavigation(this.#catalogPageRequest(org,page.page+delta));};button.addEventListener('pointerenter',warm);button.addEventListener('focus',warm);}
            }
            nav.hidden=last<=1;
        };
        const load=async requested=>{
            if(loading||this.#busy||!current()||requested<1)return;
            const focused=nav.contains(document.activeElement)?document.activeElement.dataset.pickerDirection:null;
            loading=true;status.textContent=this.#t('busy');const request=this.#catalogPageRequest(org,requested);
            try{
                // Share the panel's exclusive foreground gate: a picker must not race warm reads or form writes.
                // Only this local form surface is repainted, preserving its other unsaved fields.
                await this.#run(async()=>{
                    if(!current()||!field.isConnected)throw coded('forbidden');
                    try{const data=safeNumberedPage(await this.#readNavigation(request),requested,safeServiceCatalogPageRows);
                        if(!current()||!field.isConnected)throw coded('forbidden');page=data;
                    }catch(e){if(!current()||!field.isConnected||['forbidden','mfa_required','unverified_session'].includes(e?.code))throw e;this.#notify(this.#error(e),'error');}
                },{quiet:true,silentPane:true,navigationRead:true,navigationRequest:request,localSurface:()=>current()&&field.isConnected});
            }finally{loading=false;status.textContent='';if(current()&&field.isConnected&&!this.#busy){render();if(focused&&(!document.activeElement?.isConnected||document.activeElement===document.body||nav.contains(document.activeElement))){const buttons=[...nav.querySelectorAll('button:not(:disabled)')];(buttons.find(b=>b.dataset.pickerDirection===focused)||buttons[0]||select).focus({preventScroll:true});}}}
        };
        select.addEventListener('change',()=>{choice=available.find(s=>s.id===select.value)??null;});
        render();return {field,select,getSelected:()=>available.find(s=>s.id===select.value)??null,setSelected:value=>{choice=value;render();}};
    }
    #memberSection(section,org){
        if(!this.#membersOpen)return;
        const preferred=this.#memberPreferredService;
        const area=this.#el('section','','card');section.append(area);
        const head=this.#el('div','','collab-section-heading'),title=this.#el('h3','','collab-members-heading');title.append(this.#el('span',this.#t('orgMembersTitle'),'collab-directory-label-wide'),this.#el('span',this.#t('orgMembersShort'),'collab-directory-label-short'),this.#el('span',this.#memberTotal.toLocaleString(this.#lang),'collab-count-pill'));head.append(title);
        const headActions=this.#el('div','','collab-member-head-actions');head.append(headActions);const filterTrigger=this.#button(headActions,'memberFilterButton',()=>{});filterTrigger.classList.add('collab-filter-trigger');filterTrigger.replaceChildren(this.#glyph('filter'),this.#el('span',this.#t('memberFilterButton'),'collab-filter-label'));filterTrigger.setAttribute('aria-label',this.#t('memberFilterButton'));filterTrigger.title=this.#t('memberFilterButton');filterTrigger.setAttribute('aria-haspopup','dialog');filterTrigger.setAttribute('aria-expanded','false');filterTrigger.setAttribute('aria-controls','collab-directory-filter-popover');
        this.#iconButton(headActions,'refresh','refresh',()=>void this.#run(async()=>{await this.#loadMembers(org,this.#memberCursor??1,true);this.#memberPreferredService=preferred;},{quiet:true,paneOnly:true}));area.append(head);
        area.classList.add('collab-members-area');
        const filters=this.#memberFilters?.org===org.id?this.#memberFilters:{search:'',role:null,status:null,service:null};
        const activeCount=[filters.search,filters.role,filters.status,filters.service].filter(Boolean).length;if(activeCount){filterTrigger.append(this.#el('span',activeCount.toLocaleString(this.#lang),'collab-count-pill'));filterTrigger.setAttribute('aria-label',this.#t('memberFilterButton')+' ('+activeCount.toLocaleString(this.#lang)+')');}
        const filterBox=this.#el('div','','collab-directory-filter-popover');filterBox.id='collab-directory-filter-popover';filterBox.setAttribute('role','dialog');filterBox.setAttribute('aria-label',this.#t('memberFilters'));area.append(filterBox);
        const filterHead=this.#el('div','','collab-filter-head');filterHead.append(this.#glyph('filter'),this.#el('strong',this.#t('memberFilters')));const closeFilter=this.#button(filterHead,'close',()=>this.#closeHistoryMenu(true));closeFilter.textContent='×';closeFilter.setAttribute('aria-label',this.#t('close'));filterBox.append(filterHead);
        const filterForm=this.#el('form','','collab-member-search-form');filterBox.append(filterForm);
        this.#field(filterForm,'memberSearch','text',filters.search,false,254);
        const selectFilter=(key,values,current)=>{const label=this.#el('label',this.#t(key),'collab-field'),select=this.#el('select');select.name=key;const all=this.#el('option',this.#t('filterAll'));all.value='';select.append(all);for(const [value,name] of values){const option=this.#el('option',name);option.value=value;select.append(option);}select.value=current??'';label.append(select);filterForm.append(label);};
        selectFilter('memberRoleColumn',['owner','admin','member'].map(v=>[v,this.#t(v)]),filters.role);
        selectFilter('memberStatus',['active','suspended','revoked'].map(v=>[v,this.#t(v)]),filters.status);
        const selectedService=filters.service?(this.#servicePageData?.rows.find(s=>s.id===filters.service)??this.#services.find(s=>s.id===filters.service)??{id:filters.service,name:filters.serviceName||filters.service}):null;
        const servicePicker=this.#pagedServicePicker(org,'filterService','filterService','','filterAll',selectedService);filterForm.append(servicePicker.field);
        filterForm.insertBefore(servicePicker.field,filterForm.children[1]);
        const filterActions=this.#el('div','','collab-filter-actions');filterForm.append(filterActions);
        this.#button(filterActions,'filterReset',()=>{for(const key of ['memberSearch','memberRoleColumn','memberStatus','filterService']){const field=filterForm.elements.namedItem(key);field.value='';field.dispatchEvent(new Event('change',{bubbles:true}));}});
        const apply=this.#el('button',this.#t('filterApply'),'btn primary');apply.type='submit';apply.disabled=this.#busy;filterActions.append(apply);
        const restoreDraft=()=>{filterForm.elements.namedItem('memberSearch').value=filters.search??'';filterForm.elements.namedItem('memberRoleColumn').value=filters.role??'';filterForm.elements.namedItem('memberStatus').value=filters.status??'';servicePicker.setSelected(selectedService);};
        filterTrigger.addEventListener('click',()=>{if(this.#historyMenu?.menu===filterBox){this.#closeHistoryMenu(true);return;}if(this.#busy||this.#org!==org)return;this.#closeHistoryMenu();restoreDraft();let layered=false;if(typeof filterBox.showPopover==='function'){try{filterBox.setAttribute('popover','auto');filterBox.showPopover();layered=filterBox.matches(':popover-open');}catch{}}if(!layered){filterBox.removeAttribute('popover');filterBox.classList.add('is-fallback-open');}this.#historyMenu={menu:filterBox,trigger:filterTrigger,layered};filterTrigger.setAttribute('aria-expanded','true');const a=filterTrigger.getBoundingClientRect(),r=filterBox.getBoundingClientRect(),margin=8,gap=6,vw=document.documentElement.clientWidth,vh=window.innerHeight;const x=this.#lang==='ar'?a.left:a.right-r.width,y=a.bottom+gap+r.height<=vh-margin?a.bottom+gap:a.top-gap-r.height;filterBox.style.left=Math.max(margin,Math.min(x,vw-r.width-margin))+'px';filterBox.style.top=Math.max(margin,Math.min(y,vh-r.height-margin))+'px';filterForm.elements.namedItem('memberSearch')?.focus({preventScroll:true});});
        filterBox.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.#closeHistoryMenu(true);}});
        filterBox.addEventListener('toggle',()=>{if(this.#historyMenu?.menu===filterBox&&this.#historyMenu.layered&&!filterBox.matches(':popover-open'))this.#closeHistoryMenu();});
        filterForm.addEventListener('submit',e=>{e.preventDefault();if(this.#busy||this.#org!==org||this.#historyMenu?.menu!==filterBox)return;const d=Object.fromEntries(new FormData(filterForm)),prior=this.#memberFilters,next={org:org.id,search:d.memberSearch.trim(),role:d.memberRoleColumn||null,status:d.memberStatus||null,service:d.filterService||null,serviceName:servicePicker.getSelected()?.name??(d.filterService===filters.service?filters.serviceName:null)};this.#closeHistoryMenu(true);void this.#run(async()=>{this.#memberFilters=[next.search,next.role,next.status,next.service].some(Boolean)?next:null;try{await this.#loadMembers(org,1,true);}catch(e){this.#memberFilters=prior;throw e;}},{quiet:true,paneOnly:true});});
        if(!this.#members.length)this.#p(area,this.#t('noMembers'),'hint');
        if(this.#members.length){
            const tableWrap=this.#el('div','','collab-member-table-wrap'),table=this.#el('table','','collab-member-table'),thead=this.#el('thead'),header=this.#el('tr'),memberBody=this.#el('tbody');table.setAttribute('aria-label',this.#t('orgMembersTitle'));tableWrap.dataset.numberedRows='';tableWrap.tabIndex=0;tableWrap.setAttribute('role','region');tableWrap.setAttribute('aria-label',this.#t('orgMembersTitle'));
            for(const key of ['memberIdentityColumn','memberRoleColumn','memberDestination','memberActionsColumn']){const th=this.#el('th',this.#t(key));th.scope='col';header.append(th);}
            thead.append(header);table.append(thead,memberBody);tableWrap.append(table);area.append(tableWrap);
            for(const m of this.#members){
                const row=this.#el('tr','','collab-member-table-row'),name=this.#el('strong',m.name||m.id);row.dataset.status=m.status;name.dir='auto';
                const identity=this.#el('td','','collab-member-identity'),role=this.#el('td','','collab-member-role'),actionCell=this.#el('td','','collab-member-actions-cell');
                const own=m.id===this.#client.state.accountId?.toLowerCase(),email=m.email||(own?this.#client.accountEmail:null);
                const address=this.#el('small',email||this.#t('memberEmailUnavailable'),'collab-member-email');if(email){address.dir='ltr';address.title=email;}
                const avatar=this.#el('span',m.name?m.name.trim().split(/\s+/u).slice(0,2).map(p=>Array.from(p)[0]||'').join('').toLocaleUpperCase():'','collab-member-avatar');avatar.setAttribute('aria-hidden','true');if(!avatar.textContent)avatar.append(this.#glyph('avatar'));const identityCopy=this.#el('span','','collab-member-identity-copy');identityCopy.append(name,address);identity.append(avatar,identityCopy);const status=this.#el('small',this.#t(m.status),'collab-member-status');status.dataset.status=m.status;role.append(this.#el('span',this.#t(m.role)),status);
                const destination=this.#el('td','','collab-member-destination');destination.append(this.#el('strong',org.name));const services=m.services.map(item=>item.name+' ('+this.#t(item.role)+')');destination.append(this.#el('small',services.length?services.join('; '):m.status==='active'?this.#t('orgOnly'):'—','hint'));
                const actions=this.#el('div','','collab-member-actions');actionCell.append(actions);row.append(identity,role,destination,actionCell);
                const canEdit=memberEditOptions(org.role,this.#client.state.accountId,m);
                const canAssign=canManageServiceAssignments(org.role,this.#client.state.accountId,m,(this.#servicePageData?.total??this.#services.length)>0);
                if(canEdit||canAssign){const action=this.#iconButton(actions,'manageMember','ellipsis',()=>this.#openMemberEditor(org,m,canAssign&&(!!preferred||!canEdit)));action.classList.add('collab-member-menu');action.setAttribute('aria-haspopup','dialog');action.setAttribute('aria-label',this.#t('manageMember')+' — '+(m.name||m.id));}
                memberBody.append(row);
            }
        }
        this.#numberedPage(area,this.#memberCursor,this.#memberTotal,async a=>{await this.#loadMembers(org,a,true);this.#memberPreferredService=preferred;},this.#memberDisplaySize||adminDisplaySize(window.innerHeight),false,p=>this.#memberDisplayRequest(org,p),'members');
    }
    #memberEditorCurrent(target){
        return !!target&&this.#memberTarget===target&&this.#view==='memberEdit'&&this.#client.state.phase==='ready'&&this.#client.state.accountId===target.account&&this.#org?.id===target.orgId&&['owner','admin'].includes(this.#org.role);
    }
    #assignmentReadRequest(target,page){
        const current=()=>this.#memberEditorCurrent(target)&&this.#dialog.open&&!document.hidden&&navigator.onLine!==false&&canManageServiceAssignments(this.#org.role,target.account,target.member,(this.#servicePageData?.total??this.#services.length)>0);
        const name='collab_member_edit_assignment_page_v2',args={target_org:target.orgId,target_user:target.member.id,requested_page:page};
        return {key:JSON.stringify(['member-editor',target.account,target.orgId,target.member.id,target.member.revision,page]),current,read:async signal=>{if(!current())throw coded('forbidden');const raw=signal?(await this.#client.rpcReadGroup([[name,args]],{signal,leaseOnly:true}))[0]:await this.#client.rpc(name,args);if(!current())throw coded('forbidden');return safeNumberedPage(raw,page,rows=>safeIntegratedAssignmentRows(rows,target.member.revision));}};
    }
    #scheduleAssignmentAhead(target,body){
        if(this.#busy||!this.#canSpeculate()||!this.#memberEditorCurrent(target))return;
        const epoch=this.#aheadEpoch,order=target.batch?paginationWarmOrder(target.batch.page,Math.max(1,Math.ceil(target.batch.total/ADMIN_PAGE_SIZE))):[1];
        const timer=setTimeout(async()=>{this.#paginationTimers.delete(timer);const current=()=>epoch===this.#aheadEpoch&&!this.#busy&&body.isConnected&&this.#memberEditorCurrent(target)&&this.#canSpeculate();
            for(const page of order){if(!current())return;if(target.batchPages.has(page))continue;const request=this.#assignmentReadRequest(target,page);if(request.current())await this.#warmScheduledNavigation(request,current);}
        },SPECULATION_IDLE_MS);this.#paginationTimers.add(timer);
    }
    #openMemberEditor(org,member,assignments){
        if(this.#busy||this.#org?.id!==org.id||!this.#members.some(m=>m===member))return;
        this.#clearClinical();const target={orgId:org.id,account:this.#client.state.accountId,member,service:null,roster:null,reason:'',draftRole:member.role,draftStatus:member.status,mode:assignments?'services':'admin',assignmentLoading:!!assignments,batch:null,batchPages:new Map(),changes:new Map(),clinicalRows:new Map(),clinicalChanges:new Map(),clinicalExpanded:new Set(),batchReason:''};
        this.#memberTarget=target;this.#switch('memberEdit');
        if(assignments)void this.#run(()=>this.#loadAssignmentMatrix(target,1),{quiet:true,navigationRead:true,navigationRequest:this.#assignmentReadRequest(target,1),retainTable:true});
    }
    #applyAssignmentPage(target,data){
        if(!this.#memberEditorCurrent(target))throw coded('forbidden');
        target.batchPages.set(data.page,data);for(const r of data.rows)target.clinicalRows.set(r.id,r);target.batch=data;target.service=null;target.roster=null;this.#clearClinical();
    }
    async #loadAssignmentMatrix(target,page){
        if(!this.#memberEditorCurrent(target))throw coded('forbidden');
        target.assignmentLoading=true;const started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        try{
            const data=target.batchPages.get(page)??await this.#readNavigation(this.#assignmentReadRequest(target,page));
            this.#applyAssignmentPage(target,data);
        }finally{target.assignmentLoading=false;this.#perf('panel.assignment-read',started);}
    }
    #navigateAssignmentPage(target,page,host){
        if(this.#busy||!this.#memberEditorCurrent(target)||target.assignmentLoading)return;
        const cached=target.batchPages.get(page);
        if(!cached){void this.#run(()=>this.#loadAssignmentMatrix(target,page),{quiet:true,loadingHost:host,retainTable:true,navigationRead:true,navigationRequest:this.#assignmentReadRequest(target,page)});return;}
        // Only a page already validated in this exact open editor; never reuse across a close, account or member change.
        const focused=document.activeElement?.closest?.('[data-page-control]'),key=focused&&host.contains(focused)?focused.dataset.pageControl:null;
        const started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        this.#applyAssignmentPage(target,cached);this.#render();
        if(key!==null){
            const controls=[...this.#dialog.querySelectorAll('.collab-batch-assignments [data-page-control]:not(:disabled)')];
            (controls.find(b=>b.dataset.pageControl===key)||controls.find(b=>b.dataset.pageControl===(page>=Math.ceil(cached.total/ADMIN_PAGE_SIZE)?'previous':'next'))||controls[0])?.focus({preventScroll:true});
        }
        this.#perf('panel.assignment-local',started);
    }
    #updateMemberDraft(target){
        const count=this.#dialog.querySelector('[data-member-pending]'),save=this.#dialog.querySelector('[data-member-save]');
        if(count)count.textContent=this.#t('batchSelected')+' : '+memberDraftCount(target).toLocaleString(this.#lang);
        if(save)save.disabled=this.#busy||!memberDraftCount(target)||target.changes.size>25||memberClinicalEntries(target).length>25;
    }
    #memberDraftActions(body,target){
        const actions=this.#el('div','','collab-member-edit-actions');body.after(actions);
        this.#button(actions,'cancel',()=>{if(!this.#busy&&this.#memberEditorCurrent(target))this.#switch('spaces');});
        const save=this.#button(actions,'memberSaveShort',()=>this.#saveMemberDraft(target),true);save.dataset.memberSave='';
        this.#updateMemberDraft(target);
    }
    async #saveMemberDraft(target){
        if(this.#busy||!this.#memberEditorCurrent(target)||!memberDraftCount(target))return;
        const m=target.member,org=this.#org,actor=this.#client.state.accountId,changed=memberDraftChange(target),options=memberEditOptions(org.role,actor,m);
        const changes=[...target.changes.values()].sort((a,b)=>a.service_id.localeCompare(b.service_id));
        const clinical_changes=memberClinicalEntries(target);
        if(changed&&(!options||!options.roles.includes(target.draftRole)||!options.statuses.includes(target.draftStatus)))return;
        if((changed&&!target.reason.trim())||((changes.length||clinical_changes.length)&&!target.batchReason.trim())){this.#notify('memberDraftReasons','warning');return;}
        if(changes.length>25||clinical_changes.length>25){this.#notify('batchLimit','warning');return;}
        if(!memberClinicalDraftValid(target)){this.#notify('clinicalDraftInvalid','warning');return;}
        if(changes.length&&target.draftStatus!=='active'&&(m.status!=='active'||changes.some(v=>v.status==='active'))){this.#notify('memberDraftActive','warning');return;}
        const revoking=changed&&target.draftStatus==='revoked'||changes.some(x=>x.status==='revoked');
        if(!await this.#confirm('memberDraftConfirm',m.name||m.email||'',revoking?{severity:'danger',keyword:'yes',countdown:3}:{}))return;
        const args={target_org:target.orgId,target_user:m.id,expected_org_revision:m.revision,org_change:changed?{role:target.draftRole,status:target.draftStatus,reason:target.reason.trim()}:null,changes,clinical_changes,assignment_reason:changes.length||clinical_changes.length?target.batchReason.trim():null};
        void this.#run(async()=>{
            if(!this.#memberEditorCurrent(target))throw coded('forbidden');
            let result;try{result=await this.#mutate('collab_apply_member_edit_v2',args,'member-edit:'+target.orgId+':'+m.id);}
            catch(e){if(e?.code==='revision_conflict'){const cursor=this.#memberCursor;this.#switch('spaces');await this.#refreshAssignmentServices(org);await this.#loadMembers(org,cursor);this.#message='memberDraftStale';return;}throw e;}
            if(!result||result.org_revision!==m.revision+Number(changed)||!Array.isArray(result.assignments)||result.assignments.length!==changes.length||result.assignments.some((v,i)=>v.service_id!==changes[i].service_id||v.revision!==changes[i].expected_revision+1)||!Array.isArray(result.clinical)||result.clinical.length!==clinical_changes.length||result.clinical.some((v,i)=>v.service_id!==clinical_changes[i].service_id||v.revision!==clinical_changes[i].expected_revision+1))throw coded('invalid_response');
            const cursor=this.#memberCursor;this.#switch('spaces');this.#message='memberSaved';await this.#refreshAssignmentServices(org);await this.#loadMembers(org,cursor);
        });
    }
    #memberReason(form,key,value,update){
        const wrap=this.#el('div','','collab-field'),label=this.#el('label',this.#t(key)),input=this.#el('textarea','','collab-member-reason');
        input.name=key;input.id='collab-field-'+key;label.htmlFor=input.id;input.value=value;input.maxLength=500;input.rows=2;
        const grow=()=>{input.style.height='auto';input.style.height=Math.min(220,Math.max(54,input.scrollHeight+2))+'px';};
        input.addEventListener('input',()=>{update(input.value);grow();});wrap.append(label,input);form.append(wrap);requestAnimationFrame(()=>{if(input.isConnected)grow();});return input;
    }
    #inlineClinical(row,target,r){
        const section=this.#el('div','','collab-clinical-section'),details=this.#el('div','','collab-inline-clinical'),heading=this.#el('div','','collab-clinical-heading-actions'),summary=this.#button(heading,'clinical',()=>setExpanded(!target.clinicalExpanded.has(r.id))),actions=this.#el('div','','collab-clinical-footer-actions');summary.classList.add('collab-clinical-disclosure');summary.prepend(this.#glyph('chevron'));
        const info=this.#info('clinicalEditorInfo','info',r.id),infoButton=info.querySelector('button'),infoTip=info.querySelector('.collab-info-tip');
        heading.append(info);details.append(heading);
        const content=this.#el('div','','collab-inline-clinical-content'),grid=this.#el('div','','collab-clinical-checks');content.id='collab-clinical-content-'+r.id;summary.setAttribute('aria-controls',content.id);const setExpanded=open=>{if(open)target.clinicalExpanded.add(r.id);else target.clinicalExpanded.delete(r.id);content.hidden=!open;summary.setAttribute('aria-expanded',String(open));};setExpanded(target.clinicalExpanded.has(r.id));
        const unavailable=this.#el('span',this.#t('clinicalUnavailable'),'hint collab-clinical-unavailable');unavailable.hidden=true;content.append(grid,unavailable);const preset=this.#button(actions,'serviceRoleDefaults',()=>{if(this.#busy||!applyServiceRoleDefaults(target,r,true))return;paint();this.#updateMemberDraft(target);});preset.classList.add('collab-clinical-preset');content.append(actions);details.append(content);section.append(details);row.append(section);
        const inputs=new Map();
        const paint=()=>{
            const p=memberClinicalProjection(target,r),draft=target.clinicalChanges.get(r.id),values={...p.baseline,...draft};
            const help=this.#t('clinicalEffectiveHelp')+(p.reset?' '+this.#t('clinicalDraftRevision'):'');
            infoTip.textContent=help;infoButton.setAttribute('aria-label',help);
            for(const [key,input] of inputs){const allowed=p.active&&p.ceilings[key],label=input.closest('label');label.hidden=!allowed;input.checked=allowed&&values[key];input.disabled=this.#busy||!allowed;label.classList.toggle('is-checked',input.checked);}
            unavailable.hidden=p.active;grid.hidden=!p.active;reset.hidden=!draft||!p.active;preset.hidden=!p.active;preset.disabled=this.#busy||!p.active;
        };
        for(const key of clinicalKeys){
            const label=this.#el('label','','collab-clinical-check'),input=this.#el('input');input.type='checkbox';
            input.addEventListener('change',()=>{
                const p=memberClinicalProjection(target,r);if(this.#busy||!p.active||!p.ceilings[key]){paint();return;}
                const values=editClinicalPermission({...p.baseline,...target.clinicalChanges.get(r.id)},key,input.checked,p.ceilings),edits=clinicalDraftAgainstBaseline(values,p.baseline);
                if(!Object.keys(edits).length)target.clinicalChanges.delete(r.id);else target.clinicalChanges.set(r.id,edits);
                paint();this.#updateMemberDraft(target);
            });
            const shortKey={read_own:'clinicalShortOwn',read_all:'clinicalShortAll',review:'clinicalShortReview'}[key]??key;
            input.setAttribute('aria-label',this.#t(key));label.title=this.#t(key);inputs.set(key,input);label.append(input,this.#el('span',this.#t(shortKey)));grid.append(label);
        }
        const reset=this.#button(actions,'clinicalDraftReset',()=>{target.clinicalChanges.delete(r.id);paint();this.#updateMemberDraft(target);});reset.classList.add('collab-clinical-reset');reset.setAttribute('aria-label',this.#t('clinicalDraftReset'));reset.title=this.#t('clinicalDraftReset');reset.textContent=this.#t('clinicalDraftReset');
        paint();return (expand=false)=>{if(expand)setExpanded(true);paint();};
    }
    #batchAssignments(body,target){
        if(!target.batch){if(target.assignmentLoading||this.#busy){const loading=this.#el('div','','collab-assignment-loading');loading.setAttribute('role','status');loading.setAttribute('aria-busy','true');loading.append(this.#el('span',this.#t('loadingSection'),'zs-loading-label'));const grid=this.#el('div','','zs-skeleton-table-grid zs-skeleton-table-local');grid.setAttribute('aria-hidden','true');const expected=Math.max(1,Math.min(ADMIN_PAGE_SIZE,this.#servicePageData?.total??ADMIN_PAGE_SIZE));for(let i=0;i<expected*3;i++)grid.append(this.#el('span'));loading.append(grid);body.append(loading);}else{this.#p(body,this.#t('notLoadedYet'),'hint');this.#button(body,'refresh',()=>void this.#run(()=>this.#loadAssignmentMatrix(target,1),{quiet:true}));}this.#memberDraftActions(body,target);return;}
        if(target.batch.rows.length&&!target.batch.rows.some(r=>!r.archived))this.#p(body,this.#t('assignmentPageBlocked'),'notice');
        const form=this.#el('form','','collab-form collab-batch-assignments');body.append(form);
        this.#memberReason(form,'assignmentReason',target.batchReason,value=>target.batchReason=value);
        const list=this.#el('div','','collab-batch-rows');form.append(list);
        const update=()=>this.#updateMemberDraft(target);
        for(const r of target.batch.rows){
            const row=this.#el('div','','collab-batch-row'),checkLabel=this.#el('label','','collab-batch-check'),check=this.#el('input');check.type='checkbox';check.disabled=this.#busy||r.archived;row.dataset.status=r.archived?'archived':r.status??'unassigned';const n=this.#el('span',r.name);n.dir='auto';if(r.archived){n.append(this.#el('small',' · '+this.#t('serviceArchived'),'hint'));check.title=this.#t('assignmentArchivedHelp');}checkLabel.append(check,n);row.append(checkLabel);
            const select=this.#el('select');select.setAttribute('aria-label',this.#t('serviceRole')+' — '+r.name);for(const key of ['reader','contributor','manager']){const opt=this.#el('option',this.#t(key));opt.value=key;select.append(opt);}
            const state=this.#el('select');state.setAttribute('aria-label',this.#t('assignmentStatusLabel')+' — '+r.name);
            for(const key of (r.revision===0?['','active']:['active','suspended','revoked'])){const opt=this.#el('option',key?this.#t(key):this.#t('assignmentNone'));opt.value=key;state.append(opt);}
            const prior=target.changes.get(r.id);state.value=prior?.status??r.status??'';check.checked=state.value==='active';select.value=prior?.role??r.role??'reader';select.disabled=check.disabled||!state.value;state.disabled=check.disabled;
            const roleField=this.#el('div','','collab-batch-field'),roleHeading=this.#el('div','','collab-service-role-label'),roleLabel=this.#el('label',this.#t('serviceRole')),statusField=this.#el('label',this.#t('assignmentStatusLabel'),'collab-batch-field');select.id='collab-service-role-'+r.id;roleLabel.htmlFor=select.id;roleHeading.append(roleLabel,this.#info('serviceRoleDefaultsHelp','info',r.id));roleField.append(roleHeading,select);statusField.append(state);row.append(roleField,statusField);
            let paintClinical=()=>{};
            const sync=(roleSelected=false)=>{const before=target.changes.get(r.id),previousRole=before?.role??r.role,previousStatus=before?.status??r.status;check.checked=state.value==='active';select.disabled=check.disabled||!state.value;const next=state.value||null;const role=select.value;
                if(!next||next===r.status&&role===r.role)target.changes.delete(r.id);else target.changes.set(r.id,{service_id:r.id,role,status:next,expected_revision:r.revision});
                let expand=false;
                if(next!=='active')target.clinicalChanges.delete(r.id);
                else if((r.revision===0&&previousStatus!=='active')||(roleSelected&&role!==previousRole))expand=applyServiceRoleDefaults(target,r);
                paintClinical(expand);update();};
            check.addEventListener('change',()=>{state.value=check.checked?'active':r.revision===0?'':'suspended';sync();});state.addEventListener('change',()=>sync());select.addEventListener('change',()=>sync(true));
            if(!r.archived)paintClinical=this.#inlineClinical(row,target,r);
            list.append(row);
        }
        this.#numberedPage(form,target.batch.page,target.batch.total,p=>this.#navigateAssignmentPage(target,p,form),ADMIN_PAGE_SIZE,true);
        form.addEventListener('submit',e=>{e.preventDefault();this.#saveMemberDraft(target);});
        this.#memberDraftActions(body,target);
    }
    #memberEditor(body){
        const target=this.#memberTarget,org=this.#org;if(!this.#memberEditorCurrent(target)){this.#button(body,'cancel',()=>this.#switch('spaces'));return;}
        const m=target.member,actor=this.#client.state.accountId;

        const canEdit=memberEditOptions(org.role,actor,m),canAssign=canManageServiceAssignments(org.role,actor,m,(this.#servicePageData?.total??this.#services.length)>0);
        const tabs=this.#el('div','','collab-member-edit-tabs');body.before(tabs);
        const tab=(key,mode,enabled)=>{if(!enabled)return;const group=this.#el('div','','collab-member-tab-group');tabs.append(group);const button=this.#button(group,key,()=>{if(this.#busy||target.mode===mode)return;target.mode=mode;target.service=null;target.roster=null;this.#clearClinical();if(mode==='services'&&!target.batch){target.assignmentLoading=true;const request=this.#assignmentReadRequest(target,1);void this.#run(async()=>{if(!this.#navigationAhead.find(request.key,request.current))this.#render();await this.#loadAssignmentMatrix(target,1);},{quiet:true,navigationRead:true,navigationRequest:request,retainTable:true});}else this.#render();});button.setAttribute('aria-pressed',String(target.mode===mode));if(mode==='services')group.append(this.#info(m.role==='owner'?'assignmentOwnerInfo':'assignmentInfo'));};
        tab('memberModification','admin',!!canEdit);tab('memberAssignments','services',canAssign);
        if(canAssign)this.#scheduleAssignmentAhead(target,body);
        if(target.mode==='services'&&canAssign){if(target.draftStatus!=='active')this.#p(body,this.#t('memberDraftActive'),'hint');this.#batchAssignments(body,target);return;}
        if(!canEdit){this.#p(body,this.#t('memberEditUnavailable'),'notice');this.#button(body,'cancel',()=>this.#switch('spaces'));return;}
        if(m.status==='revoked')this.#p(body,this.#t('memberRestoreHelp'),'hint');
        const form=this.#el('form','','collab-form collab-member-edit-form');body.append(form);
        this.#memberReason(form,'reason',target.reason,value=>target.reason=value);
        this.#memberSelect(form,'memberRole',canEdit.roles,target.draftRole);
        this.#memberSelect(form,'memberStatus',canEdit.statuses,target.draftStatus,'memberStatusLabel');
        const roleRow=this.#el('div','','collab-member-edit-pair'),roleInput=form.elements.namedItem('memberRole'),statusInput=form.elements.namedItem('memberStatus');roleInput.parentElement.before(roleRow);roleRow.append(roleInput.parentElement,statusInput.parentElement);
        roleInput.addEventListener('change',()=>{target.draftRole=roleInput.value;reconcileClinicalDrafts(target);this.#updateMemberDraft(target);});statusInput.addEventListener('change',()=>{target.draftStatus=statusInput.value;reconcileClinicalDrafts(target);this.#updateMemberDraft(target);});
        form.addEventListener('submit',e=>{e.preventDefault();this.#saveMemberDraft(target);});
        this.#memberDraftActions(body,target);
    }
    async #loadInvitations(org,after,historyPage=1,size=this.#inviteDisplaySize||adminDisplaySize(window.innerHeight)){
        if(this.#org?.id!==org.id||!['owner','admin'].includes(org.role))throw coded('forbidden');
        const account=this.#client.state.accountId,requested=after??1;
        const data=await this.#readNavigation(this.#invitationDisplayRequest(org,requested,size));
        if(this.#org?.id!==org.id||this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        this.#inviteDisplaySize=data.size;this.#invitations=data.rows;this.#inviteCursor=data.page;this.#inviteTotal=data.total;this.#inviteOpen=true;if(!this.#navigationRead){this.#historyPages.delete('invitations');this.#warmSteps.delete('history');}
    }
    async #copySecretText(value){
        try{if(!navigator.clipboard?.writeText)return false;await navigator.clipboard.writeText(value);return true;}catch{return false;}
    }
    #secretCopyRow(parent,value,{delivery=null,iconOnly=false}={}){
        const row=this.#el('div','','collab-secret-row'),field=this.#el('div','','collab-secret-field');
        const code=this.#button(field,'secretCopy',()=>void copy());code.classList.add('collab-secret','collab-secret-copy');code.dir='ltr';code.setAttribute('aria-label',this.#t('secretCopy'));code.title=this.#t('secretCopy');
        const eye=delivery?this.#iconButton(field,'secretHide','eye',()=>{if(this.#inviteDelivery!==delivery)return;this.#inviteCodeHidden=!this.#inviteCodeHidden;paint();}):null;
        if(eye)eye.classList.add('collab-secret-eye');
        const paint=()=>{const hidden=!!delivery&&this.#inviteCodeHidden;code.textContent=hidden?'••••••••••••••••':value;if(eye){eye.replaceChildren(this.#glyph(hidden?'eyeOff':'eye'));eye.title=this.#t(hidden?'secretShow':'secretHide');eye.setAttribute('aria-label',eye.title);eye.setAttribute('aria-pressed',String(hidden));}};
        const copy=async()=>{if(this.#busy||!row.isConnected||(delivery&&this.#inviteDelivery!==delivery))return;const ok=await this.#copySecretText(value);if(delivery&&this.#inviteDelivery!==delivery)return;const state=ok?'copied':'failed';if(delivery){this.#inviteCopyState=state;this.#notifyInvitation(ok?'secretCopied':'secretCopyFailed',!ok);}else if(row.isConnected)this.#notify(ok?'secretCopied':'secretCopyFailed',ok?'success':'error');};
        row.append(field);const copyAction=iconOnly?this.#iconButton(field,'secretCopy','clipboard',()=>void copy()):this.#button(row,'secretCopy',()=>void copy());copyAction.classList.add('collab-secret-copy-action');if(iconOnly)row.classList.add('collab-secret-icon-only');
        if(delivery)this.#button(row,'inviteFinish',async()=>{if(this.#busy||this.#inviteDelivery!==delivery)return;if(this.#inviteCopyState!=='copied'&&!await this.#confirm('inviteFinishUncopied'))return;this.#inviteDelivery=null;this.#inviteCodeHidden=false;this.#inviteCopyState='';this.#clearInviteNotices();this.#message='';this.#render();},true).classList.add('collab-secret-finish');
        parent.append(row);paint();
    }
    async #submitInvitation(org){
        this.#inviteDelivery=await this.#inviteAttempt.submit(org.id,args=>this.#client.rpc('collab_create_invitation',args));
        const delivery=this.#inviteDelivery;this.#inviteCodeHidden=false;this.#inviteCopyState='';
        const copied=await this.#copySecretText(delivery.code);
        if(this.#inviteDelivery===delivery)this.#inviteCopyState=copied?'copied':'failed';
        this.#inviteFormOpen=false;this.#notifyInvitation('inviteEmailShare',false,18000);this.#notifyInvitation(copied?'inviteCreatedCopied':'secretCopyFailed',!copied);await this.#loadInvitations(org,null);
    }
    #invitationSection(section,org){
        if(!this.#inviteOpen&&!this.#inviteDelivery&&!this.#inviteAttempt.organization)return;
        const area=this.#el('section','','card');section.append(area);const head=this.#el('div','','collab-section-heading');const title=this.#el('div','','collab-invite-title');const inviteTitle=this.#el('h3',this.#t('invitations'));if(this.#inviteOpen)inviteTitle.append(this.#el('span',this.#inviteTotal.toLocaleString(this.#lang),'collab-count-pill'));title.append(inviteTitle,this.#info('inviteLost'));head.append(title);const headActions=this.#el('div','','collab-invite-head-actions');head.append(headActions);
        if(this.#inviteOpen&&!this.#inviteFormOpen&&!this.#inviteDelivery&&!this.#inviteAttempt.organization){const invite=this.#button(headActions,'inviteCollaborator',()=>{this.#inviteFormOpen=true;this.#render();this.#dialog.querySelector('input[name=inviteRecipient]')?.focus();},true);invite.classList.add('collab-invite-open');invite.setAttribute('aria-label',this.#t('inviteCollaborator'));invite.replaceChildren(this.#el('span',this.#t('inviteCollaborator'),'collab-invite-wide'),this.#el('span',this.#t('inviteShort'),'collab-invite-short'));}
        if(!this.#inviteDelivery)this.#iconButton(headActions,'refresh','refresh',()=>void this.#run(()=>this.#loadInvitations(org,null),{quiet:true,paneOnly:true}));area.append(head);
        area.classList.add('collab-invitations-area');
        if(this.#inviteDelivery?.org===org.id){
            const delivery=this.#inviteDelivery;
            const deliveryHead=this.#el('div','','collab-invite-delivery-head'),recipient=this.#el('div','','collab-invited-address'),address=this.#el('strong',delivery.recipient);address.dir='ltr';recipient.append(this.#el('span',this.#t('invitedAddress')+' :'),address);deliveryHead.append(recipient);area.append(deliveryHead);
            const mailStatus=delivery.emailStatus;
            const mailKeys={sent:'inviteEmailSent',failed:'inviteEmailFailed',unknown:'inviteEmailUnknown',unavailable:'inviteEmailUnavailable',forbidden:'inviteEmailForbidden',rate_limited:'inviteEmailRate'};
            if(!mailStatus||['unavailable','rate_limited'].includes(mailStatus))this.#button(deliveryHead,'inviteEmailSend',()=>void this.#run(async()=>{
                if(this.#inviteDelivery!==delivery||!await this.#confirm('inviteEmailConfirm',delivery.recipient))return;
                const parsed=parseInvitationCode(delivery.code);
                const status=await this.#client.sendInvitationEmail(parsed.invitation_id,parsed.token_hex,this.#lang);
                if(this.#inviteDelivery===delivery){delivery.emailStatus=status;this.#notifyInvitation(mailKeys[status]??'inviteEmailUnknown',status!=='sent');}
            }));
            this.#secretCopyRow(area,delivery.code,{delivery});
        }else if(this.#inviteAttempt.organization){
            if(this.#inviteAttempt.organization===org.id)this.#button(area,'inviteRetry',()=>void this.#run(()=>this.#submitInvitation(org)),true);
            else this.#p(area,this.#t('inviteOther'),'hint');
            this.#button(area,'inviteAbandon',async()=>{if(await this.#confirm('inviteAbandonConfirm')){this.#inviteAttempt.clear();this.#render();}});
        }else if(this.#inviteOpen&&this.#inviteFormOpen){
            const roles=org.role==='owner'?['member','admin']:['member'];
            const picker=this.#pagedServicePicker(org,'inviteScope','inviteScope','orgOnly','orgOnly',null,true);
            const form=this.#form(area,'inviteShort',[['inviteRecipient','email','',true,254,'off']],async d=>{
                const service=d.inviteScope==='orgOnly'?null:picker.getSelected();
                if(this.#org?.id!==org.id||!roles.includes(d.memberRole)||(d.inviteScope!=='orgOnly'&&!service)||(service&&!['reader','contributor','manager'].includes(d.serviceRole)))throw coded('invalid_input');
                if(!await this.#confirm('inviteCreateConfirm',[d.inviteRecipient.trim(),org.name,this.#t(d.memberRole),service?service.name+' · '+this.#t(d.serviceRole):this.#t('orgOnly')].join('\n')))return;
                if(this.#org!==org||this.#inviteDelivery||this.#inviteAttempt.organization)throw coded('forbidden');
                await this.#inviteAttempt.create({target_org:org.id,target_service:service?.id??null,recipient:d.inviteRecipient.trim().toLowerCase(),requested_org_role:d.memberRole,requested_service_role:service?d.serviceRole:null});
                await this.#submitInvitation(org);
            });
            form.classList.add('collab-invite-form');this.#memberSelect(form,'memberRole',roles,roles[0]);
            const select=picker.select;form.insertBefore(picker.field,form.querySelector('button[type="submit"]'));
            this.#memberSelect(form,'serviceRole',['reader','contributor','manager'],'reader');
            const serviceSelect=form.elements.namedItem('serviceRole'),oldField=serviceSelect.parentElement,serviceField=this.#el('div','','collab-field'),serviceHeading=this.#el('div','','collab-service-role-label'),serviceLabel=this.#el('label',this.#t('serviceRole'));serviceSelect.id='collab-invite-service-role';serviceLabel.htmlFor=serviceSelect.id;oldField.replaceWith(serviceField);serviceHeading.append(serviceLabel,this.#info('inviteRoleDefaultsHelp'));serviceField.append(serviceHeading,serviceSelect);const sync=()=>{serviceSelect.disabled=select.value==='orgOnly';serviceSelect.parentElement.hidden=serviceSelect.disabled;form.classList.toggle('has-service-role',!serviceSelect.disabled);};select.addEventListener('change',sync);sync();const cancel=this.#button(form,'cancelAction',()=>{this.#inviteFormOpen=false;this.#render();});cancel.classList.add('collab-invite-cancel');
        }
        if(!this.#inviteOpen)return;
        const groups={pending:this.#invitations,history:this.#inviteHistoryRows},list=this.#el('div','','collab-invitation-page-rows');list.dataset.numberedRows='';area.append(list);
        if(!groups.pending.length)this.#p(area,this.#t('inviteNoPending'),'hint');
        for(const invitation of groups.pending){
            const row=this.#el('div','','collab-list-row collab-invitation-row'),name=this.#el('strong',invitation.recipient);name.dir='ltr';
            const service=invitation.serviceId?(this.#services.find(s=>s.id===invitation.serviceId)?.name??this.#t('inviteUnknown')+' '+invitation.serviceId):this.#t('orgOnly');
            row.append(name,this.#el('span',this.#t(invitation.orgRole)+' · '+service+(invitation.serviceRole?' · '+this.#t(invitation.serviceRole):'')+' · '+this.#t(invitation.status),'hint'));
            this.#p(row,this.#t('expires')+' '+this.#timestamp(invitation.expiresAt),'hint');
            if(invitation.status==='pending')this.#button(row,'inviteRevoke',async()=>{if(await this.#confirm('inviteRevokeConfirm'))void this.#run(async()=>{
                if(this.#org?.id!==org.id)throw coded('forbidden');
                if(await this.#client.rpc('collab_revoke_invitation',{target_org:org.id,invitation_id:invitation.id})!==true)throw coded('invalid_response');
                if(this.#inviteDelivery?.id===invitation.id){this.#inviteDelivery=null;this.#clearInviteNotices();}
                this.#message='inviteRevoked';await this.#loadInvitations(org,this.#inviteCursor,this.#inviteHistoryPage);
            });});
            list.append(row);
        }
        if(this.#inviteTotal)this.#numberedPage(area,this.#inviteCursor,this.#inviteTotal,a=>this.#loadInvitations(org,a,this.#inviteHistoryPage),this.#inviteDisplaySize||adminDisplaySize(window.innerHeight),false,p=>this.#invitationDisplayRequest(org,p),'invitations');
    }
    async #loadHistory(org,kind=null,page=1,signal,size=kind?(this.#historyPages.get(kind)?.size||adminDisplaySize(window.innerHeight,true)):adminDisplaySize(window.innerHeight,true)){
        if(this.#org!==org||!['owner','admin'].includes(org.role))throw coded('forbidden');
        const account=this.#client.state.accountId,kinds=kind?[kind]:['invitations','members','assignments'].filter(k=>!this.#historyPages.has(k));
        if(!kinds.length)return;
        const current=()=>{signal?.throwIfAborted();if(this.#org!==org||this.#client.state.accountId!==account||this.#client.state.phase!=='ready')throw coded('forbidden');};
        if(kind){const value=await this.#readNavigation(this.#historyDisplayRequest(org,kind,page,size));current();this.#historyPages.set(kind,value);return;}
        const seeds=await this.#client.rpcReadGroup(kinds.map(k=>['collab_organization_history_page',{target_org:org.id,history_kind:k,requested_page:1}]),{signal,leaseOnly:!!signal});current();
        // The client's identity-checked group owns the lock; never overlap separate groups.
        const order=[...kinds].sort((a,b)=>Number(b===this.#historyKind)-Number(a===this.#historyKind));let failure=null;
        // A display page of 7–9 rows needs at most one extra physical page. Batch
        // the tails across categories through the same bounded verified RPC gate.
        const tails=new Map(),needed=order.filter(k=>{try{return safeNumberedPage(seeds[kinds.indexOf(k)],1,rows=>rows).total>ADMIN_PAGE_SIZE;}catch(_){return false;}});
        if(needed.length>1){try{const values=await this.#client.rpcReadGroup(needed.map(k=>['collab_organization_history_page',{target_org:org.id,history_kind:k,requested_page:2}]),{signal,leaseOnly:!!signal});current();needed.forEach((k,i)=>tails.set(k,values[i]));}catch(e){current();if(['forbidden','mfa_required','unverified_session'].includes(e?.code))throw e;/* A non-auth failure may be isolated by the individual validated reads below. */}}
        for(const k of order){current();try{const seed=seeds[kinds.indexOf(k)],parse=k==='invitations'?rows=>safeRecentInvitationHistory(rows,org.role):rows=>safeMembershipHistory(rows,k);
            const value=tails.has(k)?await readAdminDisplayPage(async n=>{if(n!==2)throw coded('invalid_response');return tails.get(k);},1,size,parse,seed):await this.#historyDisplayRequest(org,k,1,size).read(signal,seed);current();this.#historyPages.set(k,value);this.#rememberNavigation(this.#historyDisplayRequest(org,k,1,size),value);
        }catch(e){current();if(['forbidden','mfa_required','unverified_session'].includes(e?.code))throw e;if(k===this.#historyKind||!failure)failure=e;}}
        if(failure&&!this.#historyPages.has(this.#historyKind))throw failure;
    }
    #closeHistoryMenu(restoreFocus=false){
        const h=this.#historyMenu;if(!h)return;this.#historyMenu=null;
        if(h.layered){try{h.menu.hidePopover();}catch{}}
        h.menu.classList.remove('is-fallback-open');h.menu.removeAttribute('popover');
        h.trigger.setAttribute('aria-expanded','false');
        if(restoreFocus&&h.trigger.isConnected)h.trigger.focus({preventScroll:true});
    }
    #syncHistoryMenu(){
        const directory=this.#dialog.querySelector('.collab-directory-menu');if(directory)for(const b of directory.querySelectorAll('[data-directory-kind]'))b.setAttribute('aria-checked',String(this.#orgPane==='members'&&this.#directoryKind===b.dataset.directoryKind));
        const menu=this.#dialog.querySelector('.collab-history-menu');if(menu)for(const b of menu.querySelectorAll('[data-history-kind]'))b.setAttribute('aria-checked',String(this.#orgPane==='history'&&this.#historyKind===b.dataset.historyKind));
    }
    #historyMenuControl(trigger,section,org,directory=false){
        const key=directory?'members':'history',kinds=directory?['members','invitations']:['invitations','members','assignments'],titles=directory?{invitations:'invitations',members:'orgMembersTitle'}:{invitations:'historyInvitationsShort',members:'historyMembersShort',assignments:'historyAssignmentsShort'};
        const menu=this.#el('div','','collab-tree-children collab-tree-inline-menu '+(directory?'collab-directory-menu':'collab-history-menu'));menu.id=directory?'collab-directory-menu':'collab-history-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',this.#t(directory?'directoryCategoryNav':'historyCategoryNav'));section.append(menu);
        trigger.setAttribute('aria-controls',menu.id);const chevron=this.#glyph('chevron');chevron.classList.add('collab-history-chevron');trigger.append(chevron);
        const set=open=>{menu.hidden=!open;trigger.setAttribute('aria-expanded',String(open));this.#treeGroups.set(key,open);};
        set(this.#treeGroups.get(key)??(!this.#treeInbox&&this.#orgPane===key));
        const options=[];
        for(const kind of kinds){
            const option=this.#el('button','','btn collab-history-option');option.type='button';option.disabled=this.#busy;if(directory)option.dataset.directoryKind=kind;else option.dataset.historyKind=kind;option.setAttribute('role','menuitemradio');
            option.append(this.#glyph(kind==='members'?'people':kind==='invitations'?'mail':'clipboard'),this.#el('span',this.#t(titles[kind]),'collab-history-option-text'));menu.append(option);options.push(option);
            option.addEventListener('click',()=>void this.#treeNavigateOrg(key,org,kind));
        }
        trigger.addEventListener('click',()=>{if(!this.#busy&&!this.#orgLoading)set(menu.hidden);});
        trigger.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();set(true);(options.find(o=>o.getAttribute('aria-checked')==='true')||options[0]).focus();}});
        menu.addEventListener('keydown',e=>{const i=options.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();e.stopPropagation();set(false);trigger.focus();return;}let next;if(e.key==='ArrowDown')next=(i+1)%options.length;else if(e.key==='ArrowUp')next=(i+options.length-1)%options.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=options.length-1;else return;e.preventDefault();options[next].focus();});
    }
    #historyView(parent,org){
        for(const kind of [this.#historyKind]){
            const data=this.#historyPages.get(kind),area=this.#el('section','','card collab-history-section'),head=this.#el('div','','collab-section-heading');head.append(this.#el('h3',this.#t({invitations:'inviteHistory',members:'historyMembers',assignments:'historyAssignments'}[kind])+(data?' ('+data.total.toLocaleString(this.#lang)+')':'')));this.#iconButton(head,'refresh','refresh',()=>void this.#run(()=>this.#loadHistory(org,kind,data?.page??1),{quiet:true,paneOnly:true}));area.append(head);parent.append(area);
            if(!data){this.#localLoading(area);continue;}if(!data.total){this.#p(area,this.#t('historyEmpty'),'hint');continue;}
            const wrap=this.#el('div','','collab-history-wrap'),table=this.#el('table','','collab-history-table'),thead=this.#el('thead'),tr=this.#el('tr'),tbody=this.#el('tbody');wrap.append(table);table.append(thead,tbody);thead.append(tr);wrap.dataset.numberedRows='';area.append(wrap);
            const keys=kind==='invitations'?['historyRecipient','memberRoleColumn','memberDestination','memberStatus','historyDate','expires']:['historyDate','historyMember','historyActor',...(kind==='assignments'?['filterService']:[]),'historyBefore','historyAfter','reason'];
            for(const key of keys){const th=this.#el('th',this.#t(key));th.scope='col';tr.append(th);}
            const state=x=>x?this.#t(x.role)+' · '+this.#t(x.status):'—';
            for(const r of data.rows){const row=this.#el('tr'),values=kind==='invitations'?[r.recipient,this.#t(r.orgRole)+(r.serviceRole?' / '+this.#t(r.serviceRole):''),r.serviceName??(r.serviceId?this.#t('inviteUnknown'):this.#t('orgOnly')),this.#t(r.status),this.#timestamp(r.createdAt),this.#timestamp(r.expiresAt)]:[this.#timestamp(r.occurred_at),r.member_name||r.target_user,r.actor_name||r.actor_id,...(kind==='assignments'?[r.service_name||r.service_id]:[]),state(r.old_state),state(r.new_state),r.reason??'—'];for(const v of values){const td=this.#el('td',v);td.dir='auto';row.append(td);}tbody.append(row);}
            this.#numberedPage(area,data.page,data.total,p=>this.#loadHistory(org,kind,p),data.size,false,p=>this.#historyDisplayRequest(org,kind,p,data.size),'history-'+kind);
        }
    }
    async #loadProfileName(){const target=this.#metadataTarget,account=this.#client.state.accountId,name=await this.#client.rpc('collab_my_display_name',{});if(this.#client.state.accountId!==account||this.#metadataTarget!==target||!(name===null||typeof name==='string'&&Array.from(name).length<=100))throw coded('invalid_response');this.#profileSnapshot={account,name:name??''};target.name=name??'';}
    #metadataEditor(body){
        const target=this.#metadataTarget,view=this.#view;if(!target||target.account!==this.#client.state.accountId){this.#button(body,'cancel',()=>this.#switch('spaces'));return;}
        const org=target.org,service=target.service;if(view==='editProfileName')this.#heading(body,view);
        if(view==='editProfileName'&&target.name===null){this.#localLoading(body);this.#button(body,'refresh',()=>void this.#run(()=>this.#loadProfileName(),{quiet:true}));this.#button(body,'cancel',()=>this.#switch('spaces'));return;}
        const fields=view==='editProfileName'?[['profile','text',target.name,true,100]]:view==='renameOrganization'?[['name','text',org.name,true,150]]:[['serviceName','text',service.name,true,150],['serviceDescription','text',service.description??'',false,500]];
        const metadata=view!=='editProfileName';if(metadata&&target.draft)for(const field of fields)field[2]=target.draft[field[0]]??field[2];
        const form=this.#form(body,'memberSaveShort',fields,async d=>{
            if(this.#metadataTarget!==target||target.account!==this.#client.state.accountId||this.#view!==view)throw coded('forbidden');
            if(view==='editProfileName'){const name=d.profile.trim();if(await this.#client.rpc('collab_update_my_display_name',{new_name:name})!==name)throw coded('invalid_response');this.#profileSnapshot={account:target.account,name};target.name=name;if(!this.#accountReturn)this.#switch('spaces');this.#message='memberSaved';return;}
            if(!d[view==='renameOrganization'?'name':'serviceName']?.trim())throw coded('invalid_input');
            if(view==='renameOrganization'?d.name.trim()===org.name:d.serviceName.trim()===service.name&&d.serviceDescription.trim()===(service.description??''))return;
            if(!await this.#canSwitchOrganization())return;
            if(view==='renameOrganization'){if(await this.#client.rpc('collab_rename_organization',{target_org:org.id,new_name:d.name.trim(),expected_name:org.name})!==org.id)throw coded('invalid_response');const selected=this.#org?.id;await this.#loadOrgs(this.#orgCursor);const fresh=this.#orgs.find(v=>v.id===selected);if(fresh)await this.#loadServices(fresh,null);}
            else{if(this.#org?.id!==org.id||!['owner','admin'].includes(this.#org.role))throw coded('forbidden');const page=this.#servicePageData?.page??1;if(await this.#client.rpc('collab_edit_service_metadata',{target_org:org.id,target_service:service.id,new_name:d.serviceName.trim(),description_text:d.serviceDescription.trim(),expected_name:service.name,expected_description:service.description??''})!==service.id)throw coded('invalid_response');await this.#loadServices(org,null);if(page>1)await this.#loadServiceDisplay(org,page);}
            this.#switch('spaces');this.#message='memberSaved';
        });
        const actions=this.#el('div','','collab-pair collab-mfa-actions'),submit=form.querySelector('.collab-submit');submit.before(actions);if(metadata){form.classList.add('collab-metadata-form');this.#button(actions,'cancelAction',()=>this.#switch('spaces'));actions.append(submit);
            if(view==='editServiceMetadata'){const old=form.elements.namedItem('serviceDescription'),area=this.#el('textarea','','collab-metadata-description');area.id=old.id;area.name=old.name;area.maxLength=old.maxLength;area.rows=3;area.value=old.value;area.dir='auto';old.replaceWith(area);}
            const update=()=>{const d=Object.fromEntries(new FormData(form));target.draft=d;const name=d[view==='renameOrganization'?'name':'serviceName']?.trim()??'',changed=view==='renameOrganization'?name!==org.name:name!==service.name||(d.serviceDescription??'').trim()!==(service.description??'');submit.disabled=this.#busy||!name||!changed;};form.addEventListener('input',update);update();
        }else{actions.append(submit);if(!this.#accountReturn)this.#button(actions,'cancelAction',()=>this.#switch('spaces'));}
        if(view==='editServiceMetadata'&&this.#org?.id===org.id&&['owner','admin'].includes(this.#org.role)){
            const advanced=this.#el('details','','collab-service-advanced');advanced.open=!!target.advancedOpen;advanced.append(this.#el('summary',this.#t('serviceAdvanced')));advanced.addEventListener('toggle',()=>{if(advanced.isConnected)target.advancedOpen=advanced.open;});form.insertBefore(advanced,actions);
            this.#button(advanced,service.archived?'reactivateService':'archiveService',async()=>{
                if(this.#busy||this.#metadataTarget!==target||!await this.#canSwitchOrganization()||!await this.#confirm(service.archived?'reactivateServiceConfirm':'archiveServiceConfirm',service.name))return;
                void this.#run(async()=>{
                    if(this.#metadataTarget!==target||this.#view!==view||target.account!==this.#client.state.accountId||this.#org?.id!==org.id||!['owner','admin'].includes(this.#org.role))throw coded('forbidden');
                    const next=!service.archived,page=this.#servicePageData?.page??1;
                    const result=await this.#client.rpc('collab_set_service_archive',{target_org:org.id,target_service:service.id,archived:next,expected_archived:!!service.archived});
                    if(result!==next)throw coded('invalid_response');
                    await this.#loadServices(org,null);if(page>1)await this.#loadServiceDisplay(org,page);
                    this.#switch('spaces');this.#message='serviceArchiveDone';
                });
            }).classList.add('collab-service-archive-action',service.archived?'is-reactivate':'is-archive');
        }
    }
    #createService(body){
        const org=this.#org;if(!org||!['owner','admin'].includes(org.role)){this.#view='spaces';return;}
        const form=this.#form(body,'saveService',[['serviceName','text','',true,150],['serviceDescription','text','',false,500]],async d=>{if(this.#org?.id!==org.id||!['owner','admin'].includes(this.#org.role))throw coded('forbidden');if(!await this.#canSwitchOrganization())return;await this.#mutate('collab_create_service_described',{target_org:org.id,service_name:d.serviceName.trim(),description_text:d.serviceDescription.trim()},'service:'+org.id);this.#view='spaces';this.#message='created';await this.#loadServices(org,null);});
        const old=form.elements.namedItem('serviceDescription'),area=this.#el('textarea','','collab-metadata-description');area.id=old.id;area.name=old.name;area.maxLength=old.maxLength;area.rows=3;area.dir='auto';old.replaceWith(area);
        const actions=this.#el('div','','collab-pair collab-mfa-actions'),submit=form.querySelector('.collab-submit');submit.before(actions);this.#button(actions,'cancelAction',()=>this.#switch('spaces'));actions.append(submit);form.classList.add('collab-metadata-form');const name=form.elements.namedItem('serviceName'),update=()=>{submit.disabled=this.#busy||!name.value.trim();};name.addEventListener('input',update);update();
    }
    #createOrganization(body){
        if(!accountCanCreateOrganization(this.#accountQuota,this.#org?.role??(this.#orgs.length&&this.#orgs.every(o=>o.role==='member')?'member':null))){this.#button(body,'cancel',()=>this.#switch('spaces'));return;}
        const form=this.#form(body,'createOrg',[['name','text','',true,150],['profile','text','',true,100]],async d=>{if(!accountCanCreateOrganization(this.#accountQuota,this.#org?.role??(this.#orgs.length&&this.#orgs.every(o=>o.role==='member')?'member':null)))throw coded('forbidden');await this.#mutate('collab_create_organization',{org_name:d.name.trim(),profile_name:d.profile.trim()},'org');this.#view='spaces';this.#message='created';await this.#loadOrgs(null);});
        const actions=this.#el('div','','collab-pair collab-mfa-actions'),submit=form.querySelector('.collab-submit');submit.before(actions);this.#button(actions,'cancelAction',()=>this.#switch('spaces'));actions.append(submit);form.classList.add('collab-metadata-form');submit.textContent=this.#t('memberSaveShort');const update=()=>{submit.disabled=this.#busy||!form.elements.namedItem('name').value.trim()||!form.elements.namedItem('profile').value.trim();};form.addEventListener('input',update);update();
    }
    #joinInvitation(body){
        const selected=this.#joinTarget;
        if(selected)this.#p(body,selected.orgName+(selected.serviceName?' · '+selected.serviceName:''),'hint');
        const profile=this.#profileSnapshot,displayName=profile?.account===this.#client.state.accountId?profile.name||'':'';
        const form=this.#form(body,'inviteAccept',[['inviteCode','password','',true,110,'off'],['profile','text',displayName,true,100]],async d=>{
            const params={...parseInvitationCode(d.inviteCode),profile_name:d.profile.trim()};
            if(selected&&(selected.account!==this.#client.state.accountId||selected.id!==params.invitation_id)){this.#message='inboxWrongCode';return;}
            if(!await this.#confirm('inviteJoinConfirm',selected?selected.orgName+(selected.serviceName?' · '+selected.serviceName:''):''))return;
            const result=await this.#client.rpc('collab_accept_invitation',params);
            if(!isUuid(result))throw coded('invalid_response');
            this.#view='spaces';this.#message='inviteAccepted';await this.#loadOrgs(null);
        });
        form.classList.add('collab-metadata-form','collab-join-form');const actions=this.#el('div','','collab-pair collab-mfa-actions'),submit=form.querySelector('.collab-submit');submit.textContent=this.#t('inviteAcceptShort');submit.before(actions);this.#button(actions,'cancelAction',()=>this.#switch('spaces'));actions.append(submit);const update=()=>{submit.disabled=this.#busy||!form.elements.namedItem('inviteCode').value.trim()||!form.elements.namedItem('profile').value.trim();};form.addEventListener('input',update);update();
    }
    async #loadOwnership(org){
        this.#clearOwnership();
        if(this.#org?.id!==org.id||!['owner','admin'].includes(org.role))throw coded('forbidden');
        this.#ownershipOffers=safeOwnershipOffers(await this.#client.rpc('collab_list_ownership_offers',{target_org:org.id,page_size:25}),org.id,this.#client.state.accountId);
        this.#ownershipOpen=true;
    }
    async #offerOwnership(org,member){
        if(this.#org?.id!==org.id||!canOfferOwnership(org.role,this.#client.state.accountId,member))throw coded('forbidden');
        const context=safeOwnershipContext(await this.#client.rpc('collab_ownership_offer_context',{target_org:org.id,target_user:member.id}),member.revision);
        const offer=await this.#mutate('collab_offer_ownership',{target_org:org.id,target_user:member.id,...context},'ownership:'+org.id);
        if(!isUuid(offer))throw coded('invalid_response');
        this.#message='ownerOffered';await this.#sendOwnershipNotice(offer,'offered');await this.#loadOwnership(org);
    }
    async #sendOwnershipNotice(offer,event){
        const account=this.#client.state.accountId;
        let status='unknown';try{status=await this.#client.sendOwnershipEmail(offer,event,this.#lang);}catch{/* The committed ownership operation is never retried because of mail. */}
        if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)return;
        // Only the initiating owner sees the creation delivery confirmation.
        // Acceptance and cancellation keep their own business confirmation, not a second success toast.
        if(event==='offered')this.#notify(status==='sent'?'ownerMailSent':'ownerMailCheck',status==='sent'?'success':'warning',9000);
        else if(status!=='sent')this.#notify('ownerMailCheck','warning',9000);
    }
    #ownershipSection(section,org){
        if(!this.#ownershipOpen)return;
        const area=this.#el('section','','card');section.append(area);const heading=this.#el('div','','collab-ownership-heading');heading.append(this.#el('h3',this.#t('ownership')),this.#info('ownerOfferHelp'));area.append(heading);
        area.classList.add('collab-ownership-area');if(!this.#ownershipOffers.length){this.#p(area,this.#t('noTransfer'),'hint');if(org.role==='owner'){this.#p(area,this.#t('ownerEligibleHelp'),'collab-ownership-guidance hint');const form=this.#form(area,'ownerStart',[['ownerEmail','email','',true,254,'off']],async d=>{if(this.#org?.id!==org.id||org.role!=='owner')throw coded('forbidden');const result=await this.#client.rpc('collab_find_ownership_candidate',{target_org:org.id,recipient:d.ownerEmail.trim()});if(result===null){this.#message='ownerNoCandidate';return;}const [member]=safeMemberRows([result]);if(!canOfferOwnership(org.role,this.#client.state.accountId,member))throw coded('forbidden');if(await this.#confirm('ownerOfferConfirm',(member.name||d.ownerEmail.trim())+'\n'+this.#t('ownerOfferHelp')))await this.#offerOwnership(org,member);});form.classList.add('collab-owner-start-form');}}
        for(const offer of this.#ownershipOffers){
            const actor=this.#client.state.accountId;
            const row=this.#el('div','','card collab-ownership-offer');area.append(row);const actions=this.#el('div','','collab-ownership-actions');row.append(actions);
            const name=id=>{const member=!this.#memberService&&this.#members.find(m=>m.id===id);return (member?.name?member.name+' — ':'')+id;};
            this.#p(row,this.#t('ownerFrom')+': '+name(offer.from),'hint');
            this.#p(row,this.#t('ownerTo')+': '+name(offer.to),'hint');
            this.#p(row,this.#t('expires')+' '+this.#timestamp(offer.expiresAt),'hint');
            const resolve=decision=>void this.#run(async()=>{
                if(this.#org?.id!==org.id||!['owner','admin'].includes(org.role)||(decision==='accept'&&(actor!==offer.to||org.role!=='admin'))||![offer.from,offer.to].includes(actor))throw coded('forbidden');
                const result=await this.#client.rpc('collab_resolve_ownership',{offer_id:offer.id,decision});
                if(result!==org.id)throw coded('invalid_response');
                this.#message=decision==='accept'?'ownerAccepted':'ownerCancelled';
                await this.#sendOwnershipNotice(offer.id,decision==='accept'?'accepted':'cancelled');
                await this.#loadOrgs(null);
            });
            if(actor===offer.to&&org.role==='admin')this.#button(actions,'ownerAccept',async()=>{if(await this.#confirm('ownerAcceptConfirm',org.name+'\n'+org.id))resolve('accept');},true);
            if([offer.from,offer.to].includes(actor))this.#button(actions,'ownerCancel',async()=>{if(await this.#confirm('ownerCancelConfirm'))resolve('cancel');});
            this.#p(row,this.#t('ownerWait'),'notice collab-ownership-wait');
        }
    }
    async #openWorkspace(org,service,after=null,period=null){
        const activityServices=this.#orgActivity?.org===org&&this.#orgActivity?.account===this.#client.state.accountId?this.#orgActivity.page??[]:[],currentService=this.#workspace?.org===org&&this.#workspace?.scope.accountId===this.#client.state.accountId?[this.#workspace.service]:[];
        if(this.#org?.id!==org.id||service.archived||![...this.#services,...(this.#servicePageData?.rows??[]),...activityServices,...currentService].some(s=>s.id===service.id&&s.role&&!s.archived)||!this.#client.state.accountId)throw coded('forbidden');
        this.#treeInbox=false;this.#treeServicesOpen=true;this.#orgPane='services';this.#orgActivity=null;this.#warmSteps.delete('activity');this.#clearWorkspace();this.#view='spaces';
        // Immutable account/organization/service scope. Do not instantiate StorageManager or copy personal records.
        const scope=window.WorkspaceScope.organization(this.#client.state.accountId,org.id,service.id);
        const params={target_org:scope.organizationId,target_service:scope.serviceId};
        const started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        const opening=await readServiceOpening(this.#client,params,after,!period);
        const ctx=safeWorkspaceContext(opening.context,scope);
        if(this.#org!==org||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        const workspace=Object.freeze({scope,org,service});
        this.#workspace=workspace;this.#workspaceContext=ctx;this.#lotCursor=after;this.#view='workspace';
        if(!canReadLots(ctx))return;
        this.#workspaceOpening=period?'activity':'lots';
        // A grouped first page is already available: do not paint a transient empty/skeleton screen.
        if(!opening.hasLots)this.#render();
        this.#perf('panel.service-structure',started);
        try{
            if(period)await this.#loadActivity(period,0,null,1,{context:ctx,after});
            else{
                const lotArgs={...params,after_id:after,page_size:PAGE};
                const lotRaw=opening.hasLots?opening.lots:await this.#client.rpc('collab_list_shared_lots',lotArgs);
                if(this.#workspace!==workspace||this.#client.state.accountId!==scope.accountId||this.#client.state.phase!=='ready')throw coded('forbidden');
                this.#lots=safeSharedLots(lotRaw,after);this.#rememberServicePane('lots',{rows:this.#lots,cursor:this.#lotCursor});
                const request=this.#serviceReadRequest(scope,ctx,[['collab_list_shared_lots',lotArgs]]);
                if(request.current())this.#navigationAhead.start(request.key,request.current,()=>[lotRaw]).catch(()=>{});
            }
            this.#perf('panel.service-data-ready',started);
        }catch(e){
            if(this.#workspace===workspace){this.#clearWorkspace();this.#view='spaces';}
            throw e;
        }finally{if(this.#workspace===workspace)this.#workspaceOpening=null;}
    }
    #backupCurrent(b){return !!b&&this.#backup===b&&this.#workspace?.scope===b.scope&&this.#client.state.phase==='ready'&&this.#client.state.accountId===b.scope.accountId;}
    #backupAllowed(ctx,kind){return ctx?.synthetic&&['owner','admin'].includes(ctx.orgRole)&&ctx.permissions.read_all&&ctx.permissions[kind]===true;}
    async #openBackup(reusePresentation=false){
        this.#stopAutomaticBackup();
        const scope=this.#workspace?.scope,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        if(!scope||this.#lot||this.#sessionRecovery.forAccount(scope.accountId))throw coded('forbidden');
        const reused=this.#servicePaneCurrent()&&(reusePresentation||this.#workspaceContext!==null);
        const ctx=reused?this.#workspaceContext:await this.#freshContext();
        if(this.#workspace?.scope!==scope||!(this.#backupAllowed(ctx,'export')||this.#backupAllowed(ctx,'restore')))throw coded('forbidden');
        this.#backup={scope,exportFile:null,selected:null,plan:null,safety:null,safetyVerified:false,pending:null,receipt:null,reviewPlan:null,receiptPage:null,receiptsOpen:true,receiptError:false,receiptLoading:false,receiptChecked:false,segmentedExport:null,v2:null,v2Journal:null,v2Receipt:null,v2JournalUnavailable:false,journalChecking:false};
        const b=this.#backup;
        if(this.#backupAllowed(ctx,'restore')&&this.#backupAllowed(ctx,'export')){
            b.journalChecking=true;
            // Paint the authorized destination without exposing any backup/restore controls until recovery is known.
            if(this.#busy){if(!this.#updateProfessionalPane())this.#render();}
            try{await window.CollaborationObservation.SegmentedPublicationJournal.run(scope,saved=>{if(this.#backupCurrent(b))b.v2Journal=saved;});}
            catch(_){if(this.#backupCurrent(b))b.v2JournalUnavailable=true;}
            finally{if(this.#backupCurrent(b))b.journalChecking=false;}
        }
        if(this.#backupCurrent(b)&&!b.v2Journal&&!b.v2JournalUnavailable){
            if(this.#backupAllowed(ctx,'restore')&&this.#backupAllowed(ctx,'export')){
                b.receiptPage=this.#servicePane('backupReceipts');
                if(!b.receiptPage){b.receiptLoading=true;if(this.#busy&&!this.#updateProfessionalPane())this.#render();await this.#loadReceiptPresentation();}
            }
            if(this.#backupCurrent(b))this.#rememberServicePane('backup',true);
        }else this.#servicePaneMemory.drop('backup');
        this.#perf('panel.backup-ready',started);
    }
    #stopAutomaticBackup(){
        clearInterval(this.#autoBackupTimer);this.#autoBackupTimer=null;
        this.#backup?.auto?.stop();
    }
    #automaticBackupActive(b){
        return this.#backupCurrent(b)&&this.#dialog.open&&document.visibilityState==='visible'&&navigator.onLine!==false&&!this.#lot&&!b.pending&&!b.v2&&!b.v2Journal&&!b.v2JournalUnavailable&&this.#backupAllowed(this.#workspaceContext,'export')&&this.#backupAllowed(this.#workspaceContext,'restore');
    }
    async #startAutomaticBackup(b,hours){
        if(!this.#automaticBackupActive(b)||typeof window.showDirectoryPicker!=='function'||!navigator.locks)throw coded('forbidden');
        // User activation must reach the native directory picker before any await.
        let directory;
        try{directory=await window.showDirectoryPicker({mode:'readwrite'});}
        catch(e){if(e?.name==='AbortError')return;throw coded('backup_file_unconfirmed');}
        if(!this.#automaticBackupActive(b))throw coded('forbidden');
        this.#stopAutomaticBackup();
        b.auto=new window.CollaborationObservation.AutomaticServiceBackup(b.scope,directory,hours);
        await this.#runAutomaticBackup(b);
        if(b.auto.status.stopped||!this.#backupCurrent(b))return;
        this.#autoBackupTimer=setInterval(()=>{
            if(!this.#backupCurrent(b)||!this.#dialog.open){this.#stopAutomaticBackup();return;}
            if(!this.#busy&&this.#automaticBackupActive(b)&&Date.now()>=b.auto.status.nextAt&&!b.auto.status.stopped)void this.#run(()=>this.#runAutomaticBackup(b));
        },60000);
    }
    async #runAutomaticBackup(b){
        try{
            const ctx=await this.#freshContext();
            if(!this.#automaticBackupActive(b)||!this.#backupAllowed(ctx,'export')||!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
            const result=await b.auto.tick(this.#client,{active:()=>this.#automaticBackupActive(b),progress:n=>{
                const status=this.#dialog.querySelector('[data-collab-status]');if(status&&this.#automaticBackupActive(b))status.textContent=this.#t('busy')+' — '+n.toLocaleString(this.#lang);
            }});
            if(result)this.#message='autoBackupDone';
        }catch(e){this.#stopAutomaticBackup();throw e;}
    }
    #automaticBackupView(body,b,ctx){
        if(!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export')||typeof window.showDirectoryPicker!=='function'||!navigator.locks)return;
        const card=this.#el('section','','card');card.append(this.#el('h3',this.#t('autoBackupTitle')));this.#p(card,this.#t('autoBackupHelp'),'hint');
        const state=b.auto?.status;
        if(state?.last)this.#p(card,this.#t('autoBackupDone')+' · '+this.#timestamp(state.last.at)+' · '+state.last.filename,'notice').dir='auto';
        if(state&&!state.stopped){
            this.#p(card,this.#t('autoBackupNext')+' : '+this.#timestamp(state.nextAt),'hint');
            this.#button(card,'autoBackupStop',()=>{this.#stopAutomaticBackup();this.#render();});
        }else{
            const form=this.#el('form','','collab-form'),label=this.#el('label',this.#t('autoBackupInterval')),interval=this.#el('select');interval.id='collab-auto-backup-interval';label.htmlFor=interval.id;
            for(const h of [1,6,24]){const o=this.#el('option',h.toLocaleString(this.#lang)+' h');o.value=String(h);interval.append(o);}interval.value='24';form.append(label,interval);
            const button=this.#el('button',this.#t('autoBackupStart'),'btn');button.type='submit';button.disabled=this.#busy;form.append(button);
            form.addEventListener('submit',e=>{e.preventDefault();if(!this.#busy)void this.#run(()=>this.#startAutomaticBackup(b,Number(interval.value)));});card.append(form);
        }
        body.append(card);
    }
    async #saveSegmentedServiceBackup(safety=false){
        const b=this.#backup,v=b?.v2;
        if(!this.#backupCurrent(b)||b.pending||!this.#backupAllowed(this.#workspaceContext,'export')||typeof window.showSaveFilePicker!=='function'||
            safety&&(!v?.plan?.eligible||!this.#backupAllowed(this.#workspaceContext,'restore')))throw coded('forbidden');
        if(safety){if(b.v2Journal||b.v2JournalUnavailable||v.safetyStage)throw coded('pending_request');v.safetyVerified=null;v.safetyStage=null;v.safetyPlan=null;v.publicationAvailable=false;}else b.segmentedExport=null;
        // The picker must run within the original user activation, BEFORE an
        // asynchronous permission check. No data are requested at this point.
        let handle;
        try{handle=await window.showSaveFilePicker({suggestedName:(safety?'zscore-safety-':'zscore-service-')+crypto.randomUUID()+'.zscore-service2.enc',types:[{description:'Z-Score service archive',accept:{'application/octet-stream':['.enc']}}]});}
        catch(e){if(e?.name==='AbortError'){this.#message='backupV2Cancelled';return;}throw coded('backup_file_unconfirmed');}
        const ctx=await this.#freshContext();
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&this.#backupAllowed(this.#workspaceContext,'export')&&
            (!safety||b.v2===v&&v.plan?.eligible&&this.#backupAllowed(this.#workspaceContext,'restore'));
        if(!current()||!this.#backupAllowed(ctx,'export')||safety&&!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
        const helper=window.CollaborationObservation.SegmentedServiceBackup;
        try{
            // Safety must not overwrite the original archive or another file.
            if(safety&&(typeof handle.getFile!=='function'||(await handle.getFile()).size!==0))throw coded('backup_file_unconfirmed');
            if(!current())throw coded('forbidden');
            const manifest=await helper.writeFile(this.#client,b.scope,handle,{requestKey:crypto.randomUUID(),cancelled:()=>!current(),progress:n=>{
                const status=this.#dialog.querySelector('[data-collab-status]');if(status&&current())status.textContent=this.#t('busy')+' — '+n.toLocaleString(this.#lang);
            }});
            if(!current())throw coded('forbidden');
            if(safety){
                if(manifest.backup_id===v.manifest.backup_id||manifest.digest===v.manifest.digest)throw coded('invalid_response');
                const file=await handle.getFile();
                v.safetyVerified=await helper.verifySafetyFile(this.#client,b.scope,file,manifest,{cancelled:()=>!current()});
                if(!current())throw coded('forbidden');
                await this.#stageSegmentedSafety(b,v,file,v.safetyVerified);
                this.#message='v2SafetyReady';
            }else{b.segmentedExport=manifest;this.#message='backupV2Done';}
        }catch(e){
            if(e?.code==='forbidden'||e?.code==='mfa_required'||e?.code==='unverified_session')throw e;
            if(e?.code==='backup_cancelled'){this.#message='backupV2Cancelled';return;}
            throw coded('backup_file_unconfirmed');
        }
    }
    async #captureServiceBackup(safety=false){
        const b=this.#backup;if(!this.#backupCurrent(b)||b.pending||safety&&(!b.plan||b.plan.conflicts))throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||!this.#backupAllowed(ctx,'export')||safety&&!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
        const file=await window.CollaborationObservation.safeBackupEnvelope(await this.#client.rpc('collab_create_service_backup',this.#params()),b.scope);
        if(!this.#backupCurrent(b))throw coded('forbidden');
        if(safety){b.safety=file;b.safetyVerified=false;}else b.exportFile=file;
    }
    #downloadServiceBackup(b,file,safety=false){
        if(!this.#backupCurrent(b)||!file||!this.#backupAllowed(this.#workspaceContext,'export'))return;
        const url=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:'application/octet-stream'}));
        const link=document.createElement('a');link.href=url;link.download='zscore-'+file.backup_id+'.zscore-service.enc';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        // A click is not evidence that Chrome saved a readable file.
    }
    async #verifySafetyFile(file){
        const b=this.#backup,safety=b?.safety;
        if(!this.#backupCurrent(b)||!safety||b.pending)throw coded('forbidden');
        b.safetyVerified=false;
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||b.safety!==safety||!this.#backupAllowed(ctx,'export')||!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
        await window.CollaborationObservation.verifySafetyBackup(file,safety,b.scope);
        if(!this.#backupCurrent(b)||b.safety!==safety)throw coded('forbidden');
        b.safetyVerified=true;
    }
    async #reinspectPendingBackup(){
        const b=this.#backup,pending=b?.pending,selected=b?.selected;
        if(!this.#backupCurrent(b)||!pending||!selected)throw coded('forbidden');
        b.reviewPlan=null;
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||b.pending!==pending||!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
        const plan=window.CollaborationObservation.safeBackupPlan(await this.#client.rpc('collab_inspect_service_backup',{...this.#params(),ciphertext:selected.ciphertext,mac:selected.mac}),selected,b.scope);
        if(!this.#backupCurrent(b)||b.pending!==pending)throw coded('forbidden');
        // Preserve the original request and original plan for exact replay.
        b.reviewPlan=plan;
    }
    async #inspectServiceBackup(file){
        const b=this.#backup;if(!this.#backupCurrent(b)||b.pending||!file||file.size>1550000)throw coded('invalid_input');
        b.selected=null;b.plan=null;b.safety=null;b.safetyVerified=false;b.receipt=null;b.reviewPlan=null;
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||!this.#backupAllowed(ctx,'restore'))throw coded('forbidden');
        let raw;try{raw=JSON.parse(await file.text());}catch(_){throw coded('invalid_input');}
        const envelope=await window.CollaborationObservation.safeBackupEnvelope(raw,b.scope);
        if(!this.#backupCurrent(b))throw coded('forbidden');
        const plan=window.CollaborationObservation.safeBackupPlan(await this.#client.rpc('collab_inspect_service_backup',{...this.#params(),ciphertext:envelope.ciphertext,mac:envelope.mac}),envelope,b.scope);
        if(!this.#backupCurrent(b))throw coded('forbidden');
        b.selected=envelope;b.plan=plan;
    }
    async #loadReceiptPresentation(){
        const b=this.#backup;if(!this.#backupCurrent(b))throw coded('forbidden');b.receiptLoading=true;
        try{await this.#readRestoreReceipts();}
        catch(e){
            if(!this.#backupCurrent(b)||['forbidden','mfa_required','unverified_session'].includes(e?.code))throw e;
            b.receiptError=true;this.#servicePaneMemory.drop('backupReceipts');
        }finally{if(this.#backupCurrent(b))b.receiptLoading=false;}
    }
    async #readRestoreReceipts(after=null,exact=false,page=1){
        const b=this.#backup,pending=b?.pending;
        if(!this.#backupCurrent(b)||exact&&!pending)throw coded('forbidden');
        const base=this.#params(),params={...base,target_request:exact?pending.request_key:null,after_request:after,page_size:exact?PAGE:RECEIPT_PAGE_SIZE+1};
        let ctx,raw;
        if(exact){
            // Exact uncertain receipt resolution retains its independent checks.
            ctx=await this.#freshContext();
            if(!this.#backupCurrent(b)||b.pending!==pending||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
            raw=await this.#client.rpc('collab_service_restore_receipts',params);
        }else{
            // Both SQL endpoints independently enforce authentication and scope.
            // The mixed group is never lease-only and never reused speculatively.
            const [context,receiptRows]=await this.#client.rpcReadGroup([['collab_service_workspace_context',base],['collab_service_restore_receipts',params]]);
            if(!this.#backupCurrent(b)||b.pending!==pending)throw coded('forbidden');
            ctx=await this.#freshContext(context);raw=receiptRows;
        }
        if(!this.#backupCurrent(b)||b.pending!==pending||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        const rows=window.CollaborationObservation.safeRestoreReceiptRows(raw,b.scope,params);
        if(!this.#backupCurrent(b)||b.pending!==pending)throw coded('forbidden');
        if(exact){
            b.receiptChecked=true;
            if(!rows.length)return;
            const receipt=window.CollaborationObservation.safeBackupReceipt(rows[0].receipt,b.scope,b.plan,b.safety);
            this.#finishBackupReceipt(b,receipt);
            await this.#loadReceiptPresentation();
        }else{
            const cursors=(b.receiptPage?.cursors??[]).slice(0,page-1);cursors.push(after);
            const shown=rows.slice(0,RECEIPT_PAGE_SIZE),hasNext=rows.length>RECEIPT_PAGE_SIZE;
            b.receiptPage={rows:shown,after,page,cursors,hasNext,total:hasNext?null:(page-1)*RECEIPT_PAGE_SIZE+shown.length};
            b.receiptError=false;this.#rememberServicePane('backupReceipts',b.receiptPage);
        }
    }
    #finishBackupReceipt(b,receipt){
        b.receipt=receipt;b.pending=null;b.plan=null;b.safety=null;b.safetyVerified=false;b.selected=null;b.reviewPlan=null;b.receiptChecked=false;b.receiptPage=null;this.#servicePaneMemory.drop('backupReceipts');
    }
    async #restoreServiceBackup(){
        const b=this.#backup;if(!this.#backupCurrent(b)||!b.plan||!b.safety||b.plan.conflicts||!b.safetyVerified)throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        await window.CollaborationObservation.SegmentedPublicationJournal.run(b.scope,async(saved)=>{
            if(!this.#backupCurrent(b)||saved)throw coded('pending_request');
            const retry=!!b.pending;
            if(!retry)b.pending=Object.freeze({...this.#params(),ciphertext:b.selected.ciphertext,mac:b.selected.mac,expected_plan_digest:b.plan.plan_digest,safety_backup_id:b.safety.backup_id,request_key:crypto.randomUUID()});
            let receipt;try{receipt=window.CollaborationObservation.safeBackupReceipt(await this.#client.rpc('collab_restore_service_backup',b.pending),b.scope,b.plan,b.safety);}
            catch(e){if(!retry&&['invalid_input','forbidden','quota_or_rate_limit','revision_conflict','request_conflict'].includes(e?.code))b.pending=null;throw e;}
            if(!this.#backupCurrent(b))throw coded('forbidden');
            this.#finishBackupReceipt(b,receipt);
        });
        await this.#loadReceiptPresentation();
    }
    async #prepareSegmentedRestore(file){
        const b=this.#backup;
        if(!this.#backupCurrent(b)||b.pending||b.v2Journal||b.v2JournalUnavailable||!(file instanceof Blob))throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        const helper=window.CollaborationObservation.SegmentedServiceBackup;
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&this.#backupAllowed(this.#workspaceContext,'restore')&&this.#backupAllowed(this.#workspaceContext,'export');
        // Verify the complete archive first, without creating staging rows.
        const progress=n=>{const status=this.#dialog.querySelector('[data-collab-status]');if(status&&current())status.textContent=this.#t('busy')+' — '+n.toLocaleString(this.#lang);};
        const manifest=await helper.inspect(this.#client,b.scope,file,{cancelled:()=>!current(),progress});
        if(!current())throw coded('forbidden');
        if(b.v2&&(b.v2.cancelling||b.v2.manifest.digest!==manifest.digest||b.v2.manifest.backup_id!==manifest.backup_id))throw coded('pending_request');
        const checkpoint=window.CollaborationObservation.SegmentedRestoreCheckpoint;
        await checkpoint.run(b.scope,manifest,async(saved,update)=>{
            if(!current())throw coded('forbidden');
            const v={manifest,...saved,stage:null,plan:null};b.v2=v;
            if(v.cancelling){this.#message='v2More';return;}
            // Keys persisted before any staging RPC, including a lost first reply.
            v.stage=await helper.stage(this.#client,b.scope,file,{requestKey:v.stageKey,cancelled:()=>!current(),progress,
                checkpoint:c=>{update({session:c.sessionId});v.session=c.sessionId;}});
            if(!current()||v.stage.manifest_digest!==manifest.digest)throw coded('invalid_response');
            update({session:v.stage.session_id});v.session=v.stage.session_id;
            v.plan=await helper.plan(this.#client,b.scope,v.stage,{requestKey:v.planKey,cancelled:()=>!current(),progress});
            if(!current())throw coded('forbidden');
            this.#message='v2Ready';
        });
    }
    async #stageSegmentedSafety(b,v,file,manifest){
        const O=window.CollaborationObservation,B=O.SegmentedServiceBackup;
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&b.v2===v&&this.#backupAllowed(this.#workspaceContext,'restore')&&this.#backupAllowed(this.#workspaceContext,'export')&&!b.v2Journal&&!b.v2JournalUnavailable;
        if(!current()||!v.plan?.eligible||manifest.backup_id===v.manifest.backup_id||manifest.digest===v.manifest.digest)throw coded('forbidden');
        // Distinct archive, authenticated and reread, with its own durable stage identity.
        await O.SegmentedRestoreCheckpoint.run(b.scope,manifest,async(saved,update)=>{
            if(!current())throw coded('forbidden');
            if(saved.cancelling){
                v.safetyVerified=manifest;v.safetyStage={session_id:saved.session};v.safetyPlan=null;v.publicationAvailable=false;this.#message='v2More';return;
            }
            const stage=await B.stage(this.#client,b.scope,file,{requestKey:saved.stageKey,cancelled:()=>!current(),checkpoint:c=>update({session:c.sessionId})});
            if(!current()||stage.manifest_digest!==manifest.digest)throw coded('invalid_response');
            update({session:stage.session_id});v.safetyVerified=manifest;v.safetyStage=stage;
            const plan=await B.plan(this.#client,b.scope,stage,{requestKey:saved.planKey,cancelled:()=>!current()});
            if(!current())throw coded('forbidden');
            v.safetyPlan=plan;v.publicationAvailable=false;
            B.publicationParams(b.scope,v.stage,v.plan,stage,plan,crypto.randomUUID());
        });
    }
    async #resumeSegmentedSafety(file){
        const b=this.#backup,v=b?.v2,O=window.CollaborationObservation;
        if(!this.#backupCurrent(b)||!v?.plan?.eligible||b.v2Journal||b.v2JournalUnavailable||v.safetyStage||!(file instanceof Blob))throw coded('forbidden');
        const ctx=await this.#freshContext();
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&b.v2===v&&this.#backupAllowed(this.#workspaceContext,'restore')&&this.#backupAllowed(this.#workspaceContext,'export');
        if(!current()||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        v.safetyStage=null;v.safetyPlan=null;v.publicationAvailable=false;
        const manifest=await O.SegmentedServiceBackup.inspect(this.#client,b.scope,file,{cancelled:()=>!current()});
        if(!current())throw coded('forbidden');
        await this.#stageSegmentedSafety(b,v,file,manifest);this.#message='v2SafetyReady';
    }
    async #checkSegmentedPublication(){
        const b=this.#backup,v=b?.v2;
        if(!this.#backupCurrent(b)||!v?.safetyPlan||b.v2Journal||b.v2JournalUnavailable)throw coded('forbidden');
        v.publicationAvailable=false;
        const ctx=await this.#freshContext();
        if(!this.#backupCurrent(b)||b.v2!==v||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        window.CollaborationObservation.SegmentedServiceBackup.publicationParams(b.scope,v.stage,v.plan,v.safetyStage,v.safetyPlan,crypto.randomUUID());
        v.publicationAvailable=(await this.#client.rpc('collab_segmented_restore_publication_available',this.#params()))===true;
        if(!this.#backupCurrent(b)||b.v2!==v||!v.publicationAvailable)throw coded('forbidden');
    }
    async #segmentedPublication(action){
        const b=this.#backup,v=b?.v2,O=window.CollaborationObservation,J=O.SegmentedPublicationJournal;
        if(!this.#backupCurrent(b)||b.pending||b.v2JournalUnavailable)throw coded('forbidden');
        const ctx=await this.#freshContext();
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&this.#backupAllowed(this.#workspaceContext,'restore')&&this.#backupAllowed(this.#workspaceContext,'export');
        if(!current()||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        await J.run(b.scope,async(saved,reserve,acknowledge)=>{
            if(!current())throw coded('forbidden');
            b.v2Journal=saved;
            if(action==='ack'){
                if(!saved||!b.v2Receipt)throw coded('pending_request');
                acknowledge(b.v2Receipt);b.v2Journal=null;b.v2Receipt=null;b.v2=null;return;
            }
            if(!saved){
                if(action!=='publish'||!v?.publicationAvailable||b.v2!==v)throw coded('pending_request');
                const available=await this.#client.rpc('collab_segmented_restore_publication_available',this.#params());
                if(!current()||available!==true)throw coded('forbidden');
                saved=reserve(J.expected(b.scope,v.stage,v.plan,v.safetyStage,v.safetyPlan,crypto.randomUUID()));
                b.v2Journal=saved;
            }else if(action==='publish')throw coded('pending_request');
            // Receipt lookup is read-only; a missing receipt is not a failure.
            // Retry can send only the already-reserved exact request.
            const receipt=action==='terminal'||action==='abandon'?await J.terminal(this.#client,b.scope,saved,{abandon:action==='abandon',confirmed:action==='abandon',cancelled:()=>!current()}):await J.request(this.#client,b.scope,saved,{publish:action==='publish'||action==='retry',confirmed:action==='publish'||action==='retry',cancelled:()=>!current()});
            if(!current())throw coded('forbidden');
            b.v2Receipt=receipt;this.#message=receipt?.format==='zscore-service-restore-abandoned'?'v2Abandoned':receipt?'v2Published':'backupReceiptAbsent';
        });
    }
    async #cancelSegmentedStage(safety=false){
        const b=this.#backup,v=b?.v2,O=window.CollaborationObservation,manifest=safety?v?.safetyVerified:v?.manifest,session=safety?v?.safetyStage?.session_id:v?.session;
        if(!this.#backupCurrent(b)||!session||!manifest||b.pending||b.v2Journal||b.v2JournalUnavailable||!safety&&v.safetyStage)throw coded('forbidden');
        const ctx=await this.#freshContext();
        const current=()=>this.#backupCurrent(b)&&this.#dialog.open&&b.v2===v&&this.#backupAllowed(this.#workspaceContext,'restore')&&this.#backupAllowed(this.#workspaceContext,'export');
        if(!current()||!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))throw coded('forbidden');
        await O.SegmentedPublicationJournal.run(b.scope,async(pending)=>{
            if(!current()||pending)throw coded('pending_request');
            await O.SegmentedRestoreCheckpoint.run(b.scope,manifest,async(saved,update,clear)=>{
                if(!current()||saved.session!==session||!safety&&saved.stageKey!==v.stageKey)throw coded('pending_request');
                update({cancelling:true});v.publicationAvailable=false;
                if(safety)v.safetyPlan=null;else{v.cancelling=true;v.plan=null;}
                const r=await O.SegmentedServiceBackup.cancelStage(this.#client,b.scope,session,{cancelled:()=>!current(),
                    progress:p=>{const status=this.#dialog.querySelector('[data-collab-status]');if(status&&current())status.textContent=this.#t('busy')+' — '+(p.rows+p.frames).toLocaleString(this.#lang);}});
                if(!current())throw coded('forbidden');
                if(!r.remaining){clear();if(safety){v.safetyVerified=null;v.safetyStage=null;v.safetyPlan=null;}else b.v2=null;this.#message='v2Clean';}
                else this.#message='v2More';
            });
        });
    }
    #compactRestoreFile(form,id,actionKey){
        form.classList.add('collab-compact-restore-form');
        const file=this.#el('input');file.type='file';file.id=id;file.accept='.enc';file.tabIndex=-1;file.classList.add('collab-restore-native-file');file.setAttribute('aria-label',this.#t('backupFile'));
        const pick=this.#button(form,'restorePick',()=>file.click());pick.classList.add('collab-restore-file-pick');pick.replaceChildren(this.#glyph('ellipsis'));pick.title=this.#t('restorePick');pick.setAttribute('aria-label',this.#t('restorePick'));
        const filename=this.#el('span','','collab-restore-filename');filename.hidden=true;filename.dir='auto';
        const submit=this.#el('button',this.#t('restoreLaunch'),'btn primary');submit.type='submit';submit.title=this.#t(actionKey);submit.setAttribute('aria-label',this.#t(actionKey));submit.disabled=true;submit.hidden=true;
        form.append(file,filename,submit);file.addEventListener('change',()=>{const selected=file.files?.[0];filename.hidden=!selected;filename.textContent=selected?.name??'';filename.title=selected?.name??'';submit.disabled=!selected;submit.hidden=!selected;});
        return file;
    }
    #backupCountsView(parent,counts){
        const keys=[['lots','backupCountLots'],['contributions','backupCountContributions'],['events','backupCountEvents'],['evidence','backupCountEvidence'],['requests','backupCountRequests'],['items','backupCountItems'],['decisions','backupCountDecisions'],['materializations','backupCountMaterializations']];
        const summary=this.#el('dl','','collab-backup-counts');
        for(const [key,label] of keys){
            const row=this.#el('div','','collab-backup-count-row'),term=this.#el('dt',this.#t(label)),value=this.#el('dd',counts[key].toLocaleString(this.#lang));
            row.classList.toggle('has-count',counts[key]>0);row.append(term,value);summary.append(row);
        }
        parent.append(summary);
    }
    #segmentedRestoreView(body,b){
        const ctx=this.#workspaceContext;
        if(!this.#backupAllowed(ctx,'restore')||!this.#backupAllowed(ctx,'export'))return;
        const area=this.#el('section','','collab-backup-segmented collab-restore-method');body.append(area);
        this.#sectionTitle(area,'restoreSegmentedShort','v2ReviewHelp');
        const v=b.v2;
        if(b.v2JournalUnavailable){this.#p(area,this.#t('durableUnavailable'),'notice');return;}
        if(b.v2Journal){
            this.#p(area,this.#t(b.v2Receipt?.format==='zscore-service-restore-abandoned'?'v2Abandoned':b.v2Receipt?'v2Published':'backupUnknown'),'notice');
            this.#p(area,b.v2Journal.refs.request_key,'hint');
            if(b.v2Receipt){if(b.v2Receipt.format!=='zscore-service-restore-abandoned')this.#p(area,this.#t('backupDone')+' '+b.v2Receipt.inserted);this.#button(area,'close',()=>void this.#run(()=>this.#segmentedPublication('ack')));}
            else{this.#button(area,'backupReceiptCheck',()=>void this.#run(()=>this.#segmentedPublication('check')));this.#button(area,'backupRetry',async()=>{if(await this.#confirm('backupConfirm'))void this.#run(()=>this.#segmentedPublication('retry'));});this.#button(area,'v2TerminalCheck',()=>void this.#run(()=>this.#segmentedPublication('terminal')));this.#button(area,'v2Abandon',async()=>{if(await this.#confirm('v2AbandonConfirm'))void this.#run(()=>this.#segmentedPublication('abandon'));});}
            return;
        }
        if(v?.plan){
            const p=v.plan;
            for(const [key,n] of [['backupMissing',p.missing],['v2Match',p.matching],['backupConflict',p.conflicts],['v2Additional',p.additional],['v2Dependencies',p.dependency_errors]])this.#p(area,this.#t(key)+' : '+n.toLocaleString(this.#lang));
            this.#p(area,this.#t('v2Ready'),'notice');
            if(p.eligible&&typeof window.showSaveFilePicker==='function'){
                this.#button(area,'v2Safety',()=>void this.#run(()=>this.#saveSegmentedServiceBackup(true)),true);
                if(v.safetyVerified)this.#p(area,this.#t('v2SafetyReady'),'notice');
            }
            if(p.eligible){
                const form=this.#el('form','','collab-form collab-workspace-file-form'),file=this.#field(form,'backupSafetyFile','file');file.accept='.enc';
                const label=form.querySelector('label[for="'+file.id+'"]');file.id='collab-segmented-safety-file';if(label)label.htmlFor=file.id;
                const submit=this.#el('button',this.#t('v2SafetyResume'),'btn');submit.type='submit';form.append(submit);
                form.addEventListener('submit',e=>{e.preventDefault();if(!this.#busy&&file.files?.[0])void this.#run(()=>this.#resumeSegmentedSafety(file.files[0]));});area.append(form);
                if(v.safetyPlan){
                    const s=v.safetyPlan,exact=s.eligible&&s.target_revision===p.target_revision&&s.missing===0&&s.additional===0;
                    this.#p(area,this.#t('backupMissing')+' : '+s.missing+' · '+this.#t('backupConflict')+' : '+s.conflicts+' · '+this.#t('v2Additional')+' : '+s.additional+' · '+this.#t('v2Dependencies')+' : '+s.dependency_errors,'hint');
                    if(exact){this.#p(area,this.#t('v2SafetyExact'),'notice');this.#button(area,'v2Availability',()=>void this.#run(()=>this.#checkSegmentedPublication()));}
                    if(exact&&v.publicationAvailable)this.#button(area,'backupRestore',async()=>{if(await this.#confirm('backupConfirm'))void this.#run(()=>this.#segmentedPublication('publish'));},true);}
            }
        }
        if(v?.safetyStage)this.#button(area,'v2SafetyCancel',()=>void this.#run(()=>this.#cancelSegmentedStage(true)));
        else if(v?.session)this.#button(area,'v2Cancel',()=>void this.#run(()=>this.#cancelSegmentedStage()));
        if(v?.cancelling||v?.plan)return;
        const form=this.#el('form','','collab-form'),file=this.#compactRestoreFile(form,'collab-segmented-restore-file',v?'v2Resume':'v2Review');
        form.addEventListener('submit',e=>{e.preventDefault();if(!this.#busy&&file.files?.[0])void this.#run(()=>this.#prepareSegmentedRestore(file.files[0]));});area.append(form);
    }
    #backupReceiptsView(parent,b){
        const section=this.#el('details','','collab-service-activity-disclosure collab-service-ranking collab-backup-receipts');
        section.open=b.receiptsOpen!==false;
        const summary=this.#el('summary'),line=this.#el('span','','collab-service-ranking-summary'),title=this.#el('span',this.#t('backupReceipts'),'collab-service-ranking-label');
        line.append(title);summary.append(line);section.append(summary);section.addEventListener('toggle',()=>{b.receiptsOpen=section.open;});parent.append(section);
        const host=this.#el('div','','collab-service-ranking-table');section.append(host);
        const data=b.receiptPage;
        if(!data){
            if(b.receiptLoading){this.#localLoading(host);return;}
            if(b.receiptError)this.#p(host,this.#t('receiptLoadFailed'),'hint');
            this.#iconButton(host,'refresh','refresh',()=>void this.#run(()=>this.#loadReceiptPresentation(),{quiet:true,workspaceOnly:true,serviceTab:true}));
            return;
        }
        const {rows,page,cursors,hasNext,total}=data;
        if(!rows.length&&page===1){
            const empty=this.#el('div','','collab-backup-receipt-empty');empty.setAttribute('role','img');empty.setAttribute('aria-label',this.#t('receiptEmpty'));empty.title=this.#t('receiptEmpty');empty.append(this.#glyph('history'));host.append(empty);return;
        }
        if(rows.length)this.#dataTable(host,['workspaceNotificationDate','backupDone','workspaceBackupReceiptIds'],rows.map(row=>[this.#timestamp(new Date(row.receipt.created_at)),row.receipt.inserted.toLocaleString(this.#lang),row.request_key+' · '+row.receipt.backup_id]));
        if(page===1&&!hasNext)return;
        const bar=this.#el('div','','collab-numbered-page'),fmt=n=>n.toLocaleString(this.#lang),from=rows.length?(page-1)*RECEIPT_PAGE_SIZE+1:0,to=(page-1)*RECEIPT_PAGE_SIZE+rows.length;
        const range=rows.length?this.#t(total===null?'receiptRangePartial':'numberedRange').replace('{from}',fmt(from)).replace('{to}',fmt(to)).replace('{total}',total===null?'':fmt(total)):'';
        bar.append(this.#el('span',range,'hint'));host.append(bar);
        const nav=this.#el('nav','','collab-numbered-nav');nav.setAttribute('aria-label',this.#t('numberedNavigation'));bar.append(nav);
        const go=(cursor,n)=>void this.#run(()=>this.#readRestoreReceipts(cursor,false,n),{quiet:true,workspaceOnly:true,serviceTab:true});
        const rtl=this.#lang==='ar',previous=this.#button(nav,'numberedPrevious',()=>go(cursors[page-2]??null,page-1));previous.textContent=rtl?'›':'‹';previous.title=this.#t('numberedPrevious');previous.setAttribute('aria-label',previous.title);previous.disabled=this.#busy||page<=1;
        const current=this.#button(nav,'numberedPage',()=>{});current.textContent=fmt(page);current.setAttribute('aria-current','page');current.setAttribute('aria-label',this.#t('numberedPage').replace('{page}',fmt(page)));current.disabled=true;
        const next=this.#button(nav,'numberedNext',()=>go(rows.at(-1).request_key,page+1));next.textContent=rtl?'‹':'›';next.title=this.#t('numberedNext');next.setAttribute('aria-label',next.title);next.disabled=this.#busy||!hasNext;
    }
    #backupView(body){
        const b=this.#backup,ctx=this.#workspaceContext;if(!this.#backupCurrent(b))return;
        body.classList.add('collab-service-backup');const heading=this.#sectionTitle(body,'backupTitle','backupSafetyIntro');heading.classList.add('collab-service-panel-heading','collab-backup-heading');
        if(b.journalChecking){this.#localLoading(body);return;}
        if(b.pending){
            this.#p(body,this.#t('backupUnknown'),'notice');
            this.#p(body,b.pending.request_key,'hint');
            this.#button(body,'backupReceiptCheck',()=>void this.#run(()=>this.#readRestoreReceipts(null,true),{quiet:true}));
            if(b.receiptChecked)this.#p(body,this.#t('backupReceiptAbsent'),'hint');
            this.#button(body,'backupRetry',()=>void this.#run(()=>this.#restoreServiceBackup()),true);
            this.#button(body,'backupReinspect',()=>void this.#run(()=>this.#reinspectPendingBackup()));
            if(b.reviewPlan){
                this.#p(body,this.#t('backupReinspectHelp'),'hint');
                this.#p(body,this.#t('backupMissing')+' : '+b.reviewPlan.missing+' · '+this.#t('backupConflict')+' : '+b.reviewPlan.conflicts,'notice');
            }
            return;
        }
        if(b.receipt)this.#p(body,this.#t('backupDone')+' '+b.receipt.inserted,'notice');
        const columns=this.#el('div','','collab-backup-columns');body.append(columns);
        if(this.#backupAllowed(ctx,'restore')&&this.#backupAllowed(ctx,'export'))this.#backupReceiptsView(body,b);
        if(this.#backupAllowed(ctx,'export')){
            const exportArea=this.#el('section','','card collab-workspace-card collab-backup-export');columns.append(exportArea);const exportHead=this.#sectionTitle(exportArea,'workspaceBackupExport','backupV2Help');exportHead.classList.add('collab-backup-export-head');
            const controls=this.#el('div','','collab-workspace-toolbar collab-backup-export-actions');exportHead.append(controls);
            if(typeof window.showSaveFilePicker==='function')this.#button(controls,'backupV2',()=>void this.#run(()=>this.#saveSegmentedServiceBackup(),{quiet:true,workspaceOnly:true,serviceTab:true}),true);
            else this.#p(exportArea,this.#t('backupV2Unsupported'),'hint collab-backup-format-note');
            if(b.segmentedExport){
                this.#p(exportArea,this.#t('backupV2Done'),'notice');
                this.#backupCountsView(exportArea,b.segmentedExport.counts);
            }
            if(b.exportFile){this.#backupCountsView(exportArea,b.exportFile.counts);this.#button(controls,'backupDownload',()=>this.#downloadServiceBackup(b,b.exportFile),true);}
            this.#button(controls,'backupCreate',()=>void this.#run(()=>this.#captureServiceBackup(),{quiet:true,workspaceOnly:true,serviceTab:true}));
            this.#automaticBackupView(exportArea,b,ctx);
        }
        if(!this.#backupAllowed(ctx,'restore'))return;
        const restoreArea=this.#el('section','','card collab-workspace-card collab-backup-restore');columns.append(restoreArea);this.#sectionTitle(restoreArea,'workspaceBackupRestore');
        const formats=this.#el('div','','collab-backup-formats');restoreArea.append(formats);
        if(b.v2||b.v2Journal||b.v2JournalUnavailable){this.#segmentedRestoreView(formats,b);return;}
        const standard=this.#el('section','','collab-backup-standard collab-restore-method');formats.append(standard);this.#sectionTitle(standard,'workspaceBackupStandard','backupStandardHelp');const form=this.#el('form','','collab-form'),file=this.#compactRestoreFile(form,'collab-standard-restore-file','backupInspect');form.addEventListener('submit',e=>{e.preventDefault();if(!this.#busy)void this.#run(()=>this.#inspectServiceBackup(file.files?.[0]));});standard.append(form);
        this.#segmentedRestoreView(formats,b);
        if(!b.plan)return;
        this.#p(restoreArea,this.#t('backupMissing')+' : '+b.plan.missing+' · '+this.#t('backupConflict')+' : '+b.plan.conflicts,'notice');
        if(b.plan.conflicts){this.#p(restoreArea,this.#t('backupBlocked'),'notice');return;}
        if(!this.#backupAllowed(ctx,'export'))return;
        const safetyBar=this.#el('div','','collab-workspace-toolbar');restoreArea.append(safetyBar);this.#button(safetyBar,'backupSafety',()=>void this.#run(()=>this.#captureServiceBackup(true)));
        if(b.safety){
            this.#button(safetyBar,'backupSafetyDownload',()=>this.#downloadServiceBackup(b,b.safety,true));
            const check=this.#el('form','','collab-form collab-workspace-file-form'),safetyFile=this.#field(check,'backupSafetyFile','file');
            safetyFile.accept='.enc';const verify=this.#el('button',this.#t('backupSafetyVerify'),'btn');verify.type='submit';check.append(verify);
            check.addEventListener('submit',e=>{e.preventDefault();if(!this.#busy)void this.#run(()=>this.#verifySafetyFile(safetyFile.files?.[0]));});restoreArea.append(check);
            if(b.safetyVerified)this.#p(restoreArea,this.#t('backupSafetyVerified'),'notice');
            const restore=this.#button(safetyBar,'backupRestore',async()=>{if(await this.#confirm('backupConfirm'))void this.#run(()=>this.#restoreServiceBackup());},true);
            restore.disabled=!b.safetyVerified;
        }
    }
    #serviceReadRequest(scope,ctx,reads){
        const current=()=>this.#workspace?.scope===scope&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId&&!this.#lot&&this.#dialog===this.#pageDialog&&this.#dialog.open&&JSON.stringify(this.#workspaceContext)===JSON.stringify(ctx)&&!document.hidden&&navigator.onLine!==false;
        return {key:JSON.stringify([scope.accountId,scope.organizationId,scope.serviceId,ctx,reads]),current,read:signal=>this.#client.rpcReadGroup(reads,{signal,leaseOnly:!!signal})};
    }
    #activityRequests(scope,period,offset,selected){
        const base={target_org:scope.organizationId,target_service:scope.serviceId,...activityBounds(period.from,period.to)};
        return [['collab_service_activity',{...base,page_offset:offset,page_size:PAGE}],['collab_service_activity_detail',{...base,...selected}]];
    }
    #emptyActivityFilters(){return {target_lot:null,target_member:null,current_status:null,event_action:null};}
    #notificationPeriod(days){if(typeof days==='number')return {from:notificationFromDate(days),to:activityPeriod('day').to};activityBounds(days?.from,days?.to);if(days.to>activityPeriod('day').to)throw coded('invalid_input');return {from:days.from,to:days.to};}
    #notificationParams(scope,days,after=null){const p=this.#notificationPeriod(days),params={target_org:scope.organizationId,target_service:scope.serviceId,from_date:p.from,page_size:NOTIFICATION_BATCH_SIZE,after_kind:after?.kind??null,after_object:after?.object_id??null,after_revision:after?.revision??null};if(typeof days!=='number')params.to_date=p.to;return params;}
    #notificationRequest(scope,days,after=null){return [typeof days==='number'?'collab_service_notification_page':'collab_service_notification_range',this.#notificationParams(scope,days,after)];}
    #rememberServicePresentation(){if(this.#activity){const a=this.#activity;this.#servicePresentation.activity={period:{...a.period},offset:a.offset,rankPage:a.rankPage,filters:{...(a.detail?.filters??this.#emptyActivityFilters())},trendOpen:a.trendOpen,dailyOpen:a.dailyOpen,dailyPage:a.dailyPage,rankingOpen:a.rankingOpen};}if(this.#notifications)this.#servicePresentation.notifications={days:this.#notifications.days};}
    #servicePaneCurrent(){
        const w=this.#workspace;
        return !!w&&!!this.#workspaceContext&&this.#view==='workspace'&&!this.#lot&&this.#client.state.phase==='ready'&&this.#client.state.accountId===w.scope.accountId&&this.#dialog===this.#pageDialog&&this.#dialog.open&&!document.hidden&&navigator.onLine!==false;
    }
    #rememberServicePane(key,value){
        if(this.#servicePaneCurrent())this.#servicePaneMemory.put(key,this.#workspace,this.#workspaceContext,value);
    }
    #servicePane(key){
        return this.#servicePaneCurrent()?this.#servicePaneMemory.get(key,this.#workspace,this.#workspaceContext):null;
    }
    #professionalAheadRequest(key,w){
        const scope=w?.scope,ctx=this.#workspaceContext;if(!scope||!ctx?.synthetic||!canReadLots(ctx)||this.#workspace!==w||this.#view!=='workspace'||this.#lot||this.#backup)return null;
        if(this.#servicePane(key))return null;
        if(key==='activity'&&(ctx.permissions.read_own||ctx.permissions.read_all)){const a=this.#servicePresentation.activity;return this.#serviceReadRequest(scope,ctx,this.#activityRequests(scope,a?.period??activityPeriod('week'),a?.offset??0,a?.filters??this.#emptyActivityFilters()));}
        if(key==='notifications'&&ctx.permissions.read_own)return this.#serviceReadRequest(scope,ctx,[this.#notificationRequest(scope,this.#servicePresentation.notifications?.days??7)]);
        if(key==='lots')return this.#serviceReadRequest(scope,ctx,[['collab_list_shared_lots',{target_org:scope.organizationId,target_service:scope.serviceId,after_id:this.#lotCursor,page_size:PAGE}]]);
        return null;
    }
    #scheduleProfessionalAhead(){
        if(!this.#canSpeculate()||!this.#client.canReadAhead||this.#professionalAheadTimer||this.#busy||this.#view!=='workspace'||this.#lot||this.#backup||!this.#workspace||document.hidden)return;
        const w=this.#workspace,epoch=this.#aheadEpoch,active=this.#activity?'activity':this.#notifications?'notifications':'lots';
        this.#professionalAheadTimer=setTimeout(async()=>{
            this.#professionalAheadTimer=null;
            const current=()=>epoch===this.#aheadEpoch&&!this.#busy&&this.#view==='workspace'&&this.#workspace===w&&!this.#lot&&!this.#backup&&this.#canSpeculate();
            const scope=w.scope,ctx=this.#workspaceContext;if(!current()||!ctx)return;
            const pages=[];
            if(active==='lots'){
                if(this.#lots.length===PAGE)pages.push(['collab_list_shared_lots',{target_org:scope.organizationId,target_service:scope.serviceId,after_id:this.#lots.at(-1).id,page_size:PAGE}]);
                if(this.#lotCursor)pages.push(['collab_list_shared_lots',{target_org:scope.organizationId,target_service:scope.serviceId,after_id:null,page_size:PAGE}]);
            }else if(active==='notifications'){
                const n=this.#notifications;
                if(n.feed.truncated&&n.feed.items.length)pages.push(this.#notificationRequest(scope,n.days,n.feed.items.at(-1)));
                if(n.after)pages.push(this.#notificationRequest(scope,n.days,n.trail.at(-2)??null));
            }
            // The next page of the visible table is more likely to be needed than an unrelated tab.
            const next=pages.shift();if(next&&current())await this.#warmScheduledNavigation(this.#serviceReadRequest(scope,ctx,[next]),current);
            if(next)return;
            for(const key of ['activity','notifications','lots']){if(!current())return;if(key===active)continue;const request=this.#professionalAheadRequest(key,w);if(request){const values=await this.#warmScheduledNavigation(request,current);if(current()&&values&&request.current())try{this.#materializeProfessionalAhead(key,w,ctx,values);}catch(_){/* Leave unverified presentation absent; foreground reads remain authoritative. */}return;}}
        },SPECULATION_IDLE_MS);
    }
    #materializeProfessionalAhead(key,w,ctx,values){
        if(this.#workspace!==w||!this.#servicePaneCurrent()||JSON.stringify(this.#workspaceContext)!==JSON.stringify(ctx)||this.#servicePane(key))return;
        const scope=w.scope;
        if(key==='activity'&&(ctx.permissions.read_own||ctx.permissions.read_all)){
            const prior=this.#servicePresentation.activity,period=prior?.period??activityPeriod('week'),offset=prior?.offset??0,filters=prior?.filters??this.#emptyActivityFilters(),reads=this.#activityRequests(scope,period,offset,filters),group=ctx.permissions.read_all&&(['owner','admin'].includes(ctx.orgRole)||ctx.serviceRole==='manager');
            const report=safeActivity(values[0],reads[0][1],scope.accountId,group),data=safeActivityDetail(values[1],reads[1][1],scope.accountId,group);
            if(offset>0&&offset>=report.eligible)return;
            const a={scope,period:{...period},offset,report,rankPage:prior?.rankPage??1,trendOpen:prior?.trendOpen??true,dailyOpen:prior?.dailyOpen??true,dailyPage:prior?.dailyPage??1,rankingOpen:prior?.rankingOpen??true};
            this.#assignActivityDetail(a,filters,data,null,null);this.#rememberServicePane(key,a);
        }else if(key==='notifications'&&ctx.permissions.read_own){
            const days=this.#servicePresentation.notifications?.days??7,params=this.#notificationParams(scope,days),review=ctx.permissions.review&&ctx.permissions.read_all;
            const feed=typeof days==='number'?window.CollaborationObservation.safeServiceNotificationPage(values[0],scope,params,review):window.CollaborationObservation.safeServiceNotificationRange(values[0],scope,params,review);
            this.#rememberServicePane(key,{scope,days,feed,after:null,trail:[null],page:notificationWindow(feed.items,feed.truncated,0,1).local});
        }else if(key==='lots'&&canReadLots(ctx)){this.#rememberServicePane(key,{rows:safeSharedLots(values[0],this.#lotCursor),cursor:this.#lotCursor});}
    }
    async #loadActivity(period,offset=0,filters=null,rankPage=1,initial=null){
        const scope=this.#workspace?.scope,prior=this.#activity;
        this.#activity=null;
        if(!scope||this.#lot)throw coded('forbidden');
        const ctx=initial?.context??await this.#freshContext();
        if(this.#workspace?.scope!==scope)throw coded('forbidden');
        const group=ctx.permissions.read_all&&(['owner','admin'].includes(ctx.orgRole)||ctx.serviceRole==='manager');
        const selected=filters??this.#emptyActivityFilters(),reads=this.#activityRequests(scope,period,offset,selected);
        if(initial)reads.push(['collab_list_shared_lots',{...this.#params(),after_id:initial.after,page_size:PAGE}]);
        const prefetched=this.#cachedServiceNavigation(scope,ctx,reads);
        const values=await (prefetched??this.#readNavigation(this.#serviceReadRequest(scope,ctx,reads)));
        const report=safeActivity(values[0],reads[0][1],scope.accountId,group),data=safeActivityDetail(values[1],reads[1][1],scope.accountId,group);
        // A cached read completed before the fresh authorization check at entry; cold reads still recheck after transport.
        const latest=prefetched?ctx:await this.#freshContext();
        if(this.#workspace?.scope!==scope||this.#client.state.phase!=='ready'||JSON.stringify(latest)!==JSON.stringify(ctx))throw coded('forbidden');
        if(initial){if(!canReadLots(latest))throw coded('forbidden');this.#lots=safeSharedLots(values[2],initial.after);this.#lotCursor=initial.after;this.#rememberServicePane('lots',{rows:this.#lots,cursor:this.#lotCursor});}
        if(offset>0&&offset>=report.eligible)return this.#loadActivity(period,0,filters,1);
        const captions=prior?.scope===scope&&prior.report.scope===report.scope?Object.fromEntries(['target_lot','target_member'].filter(k=>selected[k]&&selected[k]===prior.detail?.filters[k]).map(k=>[k,prior.detail.captions?.[k]])):null;
        const a={scope,period:{...period},offset,report,rankPage,trendOpen:prior?.scope===scope?prior.trendOpen:true,dailyOpen:prior?.scope===scope?prior.dailyOpen:true,dailyPage:prior?.scope===scope&&prior.period.from===period.from&&prior.period.to===period.to?prior.dailyPage:1,rankingOpen:prior?.scope===scope?prior.rankingOpen:true};
        this.#assignActivityDetail(a,selected,data,captions,prior?.detail);this.#activity=a;this.#rememberServicePane('activity',a);
    }
    #assignActivityDetail(a,filters,data,previousCaptions,old){
        const member=a.report.rows.find(r=>r.user_id===filters.target_member),priorCaption=k=>old?.filters[k]===filters[k]?old?.captions?.[k]:undefined;
        const captions={target_lot:filters.target_lot?(this.#lots.find(l=>l.id===filters.target_lot)?.name??previousCaptions?.target_lot??priorCaption('target_lot')??filters.target_lot):null,target_member:filters.target_member?(member?.display_name||member?.user_id||previousCaptions?.target_member||priorCaption('target_member')||filters.target_member):null};
        a.detail={filters:{...filters},report:data,captions};
    }
    async #loadActivityDetail(filters,previousCaptions=null){
        const a=this.#activity,scope=this.#workspace?.scope;
        if(!a||a.scope!==scope||this.#lot)throw coded('forbidden');
        const old=a.detail;a.detail=null;
        const base=this.#params(),params={...base,...activityBounds(a.period.from,a.period.to),...filters};
        const [context,raw]=await this.#client.rpcReadGroup([['collab_service_workspace_context',base],['collab_service_activity_detail',params]]);
        if(this.#activity!==a||this.#workspace?.scope!==scope)throw coded('forbidden');
        const ctx=await this.#freshContext(context);
        const group=ctx.permissions.read_all&&(['owner','admin'].includes(ctx.orgRole)||ctx.serviceRole==='manager');
        if(a.report.scope!==(group?'service':'self'))throw coded('forbidden');
        const data=safeActivityDetail(raw,params,scope.accountId,group);
        const latest=await this.#freshContext();
        const sameGroup=latest.permissions.read_all&&(['owner','admin'].includes(latest.orgRole)||latest.serviceRole==='manager');
        if(this.#activity!==a||this.#workspace?.scope!==scope||this.#client.state.phase!=='ready'||group!==sameGroup)throw coded('forbidden');
        this.#assignActivityDetail(a,filters,data,previousCaptions,old);a.dailyPage=1;this.#rememberServicePane('activity',a);
    }
    async #loadActivityRank(a,offset,page){
        const scope=this.#workspace?.scope;if(!scope||a!==this.#activity||a.scope!==scope||this.#lot)throw coded('forbidden');
        const ctx=await this.#freshContext(),group=ctx.permissions.read_all&&(['owner','admin'].includes(ctx.orgRole)||ctx.serviceRole==='manager');
        if(!group||a.report.scope!=='service')throw coded('forbidden');
        const params=this.#activityRequests(scope,a.period,offset,this.#emptyActivityFilters())[0][1];
        const reads=[['collab_service_activity',params]],prefetched=this.#cachedServiceNavigation(scope,ctx,reads);
        const [raw]=await (prefetched??this.#readNavigation(this.#serviceReadRequest(scope,ctx,reads)));const report=safeActivity(raw,params,scope.accountId,group);
        const latest=prefetched?ctx:await this.#freshContext();
        if(this.#activity!==a||this.#workspace?.scope!==scope||JSON.stringify(latest)!==JSON.stringify(ctx))throw coded('forbidden');
        if(offset>0&&offset>=report.eligible)return this.#loadActivityRank(a,0,1);
        a.report=report;a.offset=offset;a.rankPage=page;this.#rememberServicePane('activity',a);
    }
    #serviceActivityFilters(form,a){
        const filters=a.detail?.filters??{},captions=a.detail?.captions??{};
        const choices=this.#el('div','','collab-service-activity-filter-fields');form.append(choices);
        const select=(key,options)=>{
            const row=this.#el('div','','collab-field'),label=this.#el('label',this.#t(key)),input=this.#el('select');input.id='collab-detail-'+key;input.name=key;label.htmlFor=input.id;
            if(filters[key]&&!options.some(([v])=>v===filters[key])&&captions[key])options.push([filters[key],captions[key]]);
            for(const [v,caption] of [['',this.#t('activityAll')],...options]){const o=this.#el('option',caption);o.value=v;input.append(o);}
            input.value=filters[key]??'';row.append(label,input);choices.append(row);
        };
        select('target_lot',this.#lots.map(l=>[l.id,l.name]));
        if(a.report.scope==='service')select('target_member',a.report.rows.map(r=>[r.user_id,r.display_name||r.user_id]));
        select('current_status',['submitted','correction','validated','refused','archived'].map(k=>[k,this.#t(k)]));
        select('event_action',[['submit',this.#t('activityFirst')+' / '+this.#t('activityResubmit')],['validate',this.#t('activityValidate')],['refuse',this.#t('activityRefuse')],['request_correction',this.#t('activityCorrection')]]);
        this.#p(choices,this.#t('serviceFilterChoices'),'hint');
        return reset=>{for(const input of choices.querySelectorAll('select'))input.value=reset?'':filters[input.name]??'';};
    }
    #serviceActivitySeries(){
        return [['orgActivityShortFirst','first_submissions','info','clipboard'],['orgActivityShortResubmit','resubmissions','neutral','refresh'],['orgActivityShortValidated','validations','success','activity'],['orgActivityShortRefused','refusals','danger','history'],['orgActivityShortCorrection','correction_requests','warning','pencil']];
    }
    #serviceActivityValue(m,key){return key==='resubmissions'?m.submissions-m.first_submissions:m[key];}
    #serviceActivityTrend(parent,a,series,source){
        const section=this.#el('details','','collab-service-activity-disclosure collab-service-activity-trend');section.open=a.trendOpen!==false;section.append(this.#el('summary',this.#t('serviceTrend')));section.addEventListener('toggle',()=>{a.trendOpen=section.open;});parent.append(section);
        const legend=this.#el('div','','collab-service-trend-legend');section.append(legend);
        const report=a.detail?.report,days=report?.days??[],fmt=n=>n.toLocaleString(this.#lang),value=(m,key)=>this.#serviceActivityValue(m,key);
        const checks=[];
        for(const [label,key,tone] of series){
            const item=this.#el('label','','collab-trend-series');item.dataset.tone=tone;const check=this.#el('input');check.type='checkbox';check.checked=true;check.disabled=!report;
            const total=this.#el('strong',fmt(value(source,key)),'collab-trend-total'),caption=this.#el('span','','collab-trend-caption');caption.append(document.createTextNode(this.#t(label)+'\u00a0'),total);item.append(check,caption);legend.append(item);checks.push(check);
        }
        if(!report){this.#p(section,this.#t('serviceTrendUnavailable'),'hint');return;}
        const ns='http://www.w3.org/2000/svg',node=(tag,attrs={},label='')=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(label)el.textContent=label;return el;};
        const svg=node('svg',{viewBox:'0 0 600 182',role:'img','aria-label':this.#t('serviceTrend')+' · UTC',class:'collab-service-trend-svg'});section.append(svg);
        const peak=Math.max(0,...days.flatMap(d=>series.map(([,k])=>value(d,k)))),step=Math.max(1,Math.ceil(peak/4)),max=step*4;
        const axisWidth=Math.min(120,Math.max(29,fmt(max).length*9+8)),right=590,x=i=>days.length===1?(axisWidth+right)/2:axisWidth+i*(right-axisWidth)/(days.length-1),y=n=>148-n*130/max;
        for(let i=0;i<=4;i++){const n=i*step;svg.append(node('line',{x1:axisWidth,y1:y(n),x2:right,y2:y(n),class:'collab-trend-grid'}),node('text',{x:axisWidth-5,y:y(n)+4,'text-anchor':'end'},fmt(n)));}
        const ticks=[...new Set(Array.from({length:Math.min(4,days.length)},(_,i)=>Math.round(i*(days.length-1)/Math.max(1,Math.min(4,days.length)-1))))];
        for(const i of ticks)svg.append(node('text',{x:x(i),y:168,'text-anchor':days.length===1?'middle':i===0?'start':i===days.length-1?'end':'middle'},this.#dateDisplay(days[i].day)));
        for(const [i,[label,key,tone]] of series.entries()){
            const g=node('g',{'data-tone':tone,'data-series':key});svg.append(g);
            const path=node('path',{d:days.map((d,j)=>(j?'L':'M')+x(j)+' '+y(value(d,key))).join(' '),fill:'none',stroke:'var(--tone)','stroke-width':2,'stroke-dasharray':['none','6 3','none','3 3','8 3 2 3'][i],'vector-effect':'non-scaling-stroke'});g.append(path);
            if(days.length===1)g.append(node('circle',{cx:x(0),cy:y(value(days[0],key)),r:3,fill:'var(--tone)'}));
            checks[i].addEventListener('change',()=>{g.style.display=checks[i].checked?'':'none';});
        }
    }
    #serviceActivityDaily(parent,a,series){
        const details=this.#el('details','','collab-service-activity-disclosure collab-service-daily');details.open=a.dailyOpen!==false;details.append(this.#el('summary',this.#t('activityDaily')+' · UTC'));details.addEventListener('toggle',()=>{a.dailyOpen=details.open;});parent.append(details);
        if(!a.detail){this.#p(details,this.#t('serviceTrendUnavailable'),'hint');return;}
        this.#localActivityTable(details,['workspaceNotificationDate',...series.map(([k])=>k)],a.detail.report.days.map(d=>[this.#dateDisplay(d.day),...series.map(([,k])=>this.#serviceActivityValue(d,k).toLocaleString(this.#lang))]),a);
    }
    #serviceActivityRanking(parent,a){
        const r=a.report;if(r.scope!=='service')return;
        const section=this.#el('details','','collab-service-activity-disclosure collab-service-ranking');section.open=a.rankingOpen!==false;const summary=this.#el('summary'),line=this.#el('span','','collab-service-ranking-summary'),title=this.#el('span',this.#t('serviceContributorActivity'),'collab-service-ranking-label'),help=this.#info('serviceRankingHelp');help.addEventListener('click',e=>{e.stopPropagation();});title.append(help);line.append(title);summary.append(line);section.append(summary);section.addEventListener('toggle',()=>{a.rankingOpen=section.open;});parent.append(section);
        const counts=this.#el('span','','collab-service-contributor-counts');line.append(counts);
        for(const [key,n] of [['activityEligible',r.eligible],['activityZero',r.zero]]){const item=this.#el('span');item.append(this.#el('span',this.#t(key)),this.#el('strong',n.toLocaleString(this.#lang)));counts.append(item);}
        if(r.eligible>0){const track=this.#el('span','','collab-service-contributor-ratio'),part=this.#el('span');track.setAttribute('role','img');track.setAttribute('aria-label',this.#t('activityZero')+' : '+r.zero.toLocaleString(this.#lang)+' / '+r.eligible.toLocaleString(this.#lang));part.style.width=(r.zero/r.eligible*100)+'%';track.append(part);counts.append(track);}
        const host=this.#el('div','','collab-service-ranking-table');section.append(host);
        const size=5,total=r.eligible,limit=Math.min(total,10000+PAGE),last=Math.max(1,Math.ceil(limit/size));let page=Math.min(last,Math.max(Math.floor(a.offset/size)+1,a.rankPage??1));
        const paint=()=>{
            host.replaceChildren();const start=(page-1)*size-a.offset;
            this.#dataTable(host,['workspaceContributor','orgActivityShortFirst','orgActivityShortResubmit'],r.rows.slice(Math.max(0,start),Math.max(0,start)+size).map(row=>[row.display_name||row.user_id,row.first_submissions.toLocaleString(this.#lang),(row.submissions-row.first_submissions).toLocaleString(this.#lang)]));
            host.querySelector(':scope > .collab-workspace-table-wrap').dataset.numberedRows='';
            if(limit<total)this.#p(host,this.#t('activityPage')+' : '+limit.toLocaleString(this.#lang)+' / '+total.toLocaleString(this.#lang),'hint');
            const request=n=>{const offset=Math.floor((n-1)*size/PAGE)*PAGE;return offset===a.offset?null:this.#serviceReadRequest(a.scope,this.#workspaceContext,[['collab_service_activity',this.#activityRequests(a.scope,a.period,offset,this.#emptyActivityFilters())[0][1]]]);};
            if(limit>size)this.#numberedPage(host,page,limit,n=>{const offset=Math.floor((n-1)*size/PAGE)*PAGE;if(offset===a.offset){page=n;a.rankPage=n;paint();}else return this.#run(()=>this.#loadActivityRank(a,offset,n),{quiet:true,workspaceOnly:true,navigationRead:true,navigationRequest:request(n),loadingHost:host,retainTable:true,serviceTab:true});},size,true,request,'service-ranking');
        };paint();
    }
    #activityView(body){
        const a=this.#activity;if(!a||a.scope!==this.#workspace?.scope)return;
        const stats=this.#el('section','','card collab-workspace-card collab-service-activity-dashboard');body.append(stats);const heading=this.#sectionTitle(stats,'activity','serviceActivityIntro');heading.classList.add('collab-service-activity-heading','collab-activity-main-head');
        const r=a.report,series=this.#serviceActivitySeries(),filters=a.detail?.filters??{},filtered=Object.values(filters).some(Boolean);
        this.#periodForm(stats,a.period,(p,form)=>{
            const f=Object.fromEntries(['target_lot','target_member','current_status','event_action'].map(k=>[k,form.elements.namedItem(k)?.value||null]));
            return p.from===a.period.from&&p.to===a.period.to?this.#loadActivityDetail(f):this.#loadActivity(p,0,f);
        },'service-detail',form=>this.#serviceActivityFilters(form,a),heading);
        const refresh=this.#iconButton(heading.querySelector('.collab-activity-head-actions'),'refresh','refresh',()=>void this.#run(()=>this.#loadActivity(a.period,a.offset,a.detail?.filters??null,a.rankPage),{quiet:true,workspaceOnly:true,serviceTab:true}));refresh.classList.add('collab-service-activity-refresh');
        if(r.scope==='self')heading.querySelector('h3').textContent=this.#t('activitySelf');
        if(filtered){const chips=this.#el('div','','collab-service-active-filters');stats.append(chips);chips.setAttribute('aria-label',this.#t('serviceFiltered'));for(const [key,v] of Object.entries(filters)){if(!v)continue;const label=key==='target_lot'||key==='target_member'?(a.detail.captions[key]??v):key==='current_status'?this.#t(v):this.#t(({submit:'activityAllSubmissions',validate:'activityValidate',refuse:'activityRefuse',request_correction:'activityCorrection'})[v]);chips.append(this.#el('span',this.#t(key)+' : '+label));}}
        const source=a.detail?.report.metrics??r,analysis=this.#el('div','','collab-service-analysis-grid');stats.append(analysis);
        this.#serviceActivityTrend(analysis,a,series,source);this.#serviceActivityDaily(analysis,a,series);this.#serviceActivityRanking(stats,a);
    }
    async #loadNotifications(days=7,after=null,expectedPreference=null,trail=[null],page=1,verified=null){
        const scope=this.#workspace?.scope,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        this.#notifications=null;
        if(!scope||this.#lot)throw coded('invalid_input');this.#notificationPeriod(days);
        const current=()=>this.#workspace?.scope===scope&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId&&!this.#lot;
        // A caller may pass only the just-verified context from this same read-only operation.
        const ctx=verified?.scope===scope&&verified.context===this.#workspaceContext?verified.context:await this.#freshContext();
        if(!current()||!ctx.permissions.read_own)throw coded('forbidden');
        const params=this.#notificationParams(scope,days,after),review=ctx.permissions.review&&ctx.permissions.read_all;
        const reads=[this.#notificationRequest(scope,days,after)],prefetched=this.#cachedServiceNavigation(scope,ctx,reads);
        const [raw]=await (prefetched??this.#readNavigation(this.#serviceReadRequest(scope,ctx,reads)));
        const feed=typeof days==='number'?window.CollaborationObservation.safeServiceNotificationPage(raw,scope,params,review):window.CollaborationObservation.safeServiceNotificationRange(raw,scope,params,review);
        if(expectedPreference!==null&&feed.only_unread!==expectedPreference)throw coded('revision_conflict');
        if(!current())throw coded('forbidden');
        // Recheck rights before rendering review counters or decisions.
        const latest=prefetched?ctx:await this.#freshContext();
        if(!current()||!latest.permissions.read_own||review!==(latest.permissions.review&&latest.permissions.read_all))throw coded('forbidden');
        this.#notifications={scope,days,feed,after,trail,page:notificationWindow(feed.items,feed.truncated,trail.length-1,page).local};this.#rememberServicePane('notifications',this.#notifications);this.#perf('panel.notifications-ready',started);
    }
    async #changeNotificationRead(item){
        const n=this.#notifications,scope=n?.scope;
        if(!n||scope!==this.#workspace?.scope||!n.feed.items.includes(item)||typeof item.read!=='boolean')throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(this.#notifications!==n||this.#workspace?.scope!==scope||!ctx.permissions.read_own)throw coded('forbidden');
        const wanted=!item.read;
        const result=await this.#client.rpc('collab_set_service_notification_read',{...this.#params(),event_kind:item.kind,event_object:item.object_id,event_revision:item.revision,mark_read:wanted});
        if(result!==wanted)throw coded('invalid_response');
        if(this.#notifications!==n||this.#workspace?.scope!==scope)throw coded('forbidden');
        await this.#loadNotifications(n.days);
    }
    async #changeNotificationPreference(wanted=null,days=null){
        const n=this.#notifications,scope=n?.scope;
        if(!n||scope!==this.#workspace?.scope)throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(this.#notifications!==n||this.#workspace?.scope!==scope||!ctx.permissions.read_own)throw coded('forbidden');
        wanted=wanted??!n.feed.only_unread;if(wanted===n.feed.only_unread){await this.#loadNotifications(days??n.days,null,wanted,[null],1,{scope,context:ctx});return;}
        const result=await this.#client.rpc('collab_set_service_notification_preference',{...this.#params(),only_unread:wanted});
        if(result!==wanted)throw coded('invalid_response');
        if(this.#notifications!==n||this.#workspace?.scope!==scope)throw coded('forbidden');
        await this.#loadNotifications(days??n.days,null,wanted);
    }
    #notificationsView(body){
        const n=this.#notifications;if(!n||n.scope!==this.#workspace?.scope)return;
        const area=this.#el('section','','card collab-workspace-card collab-service-notifications');body.append(area);
        const heading=this.#sectionTitle(area,'notifications','notificationsSafetyHelp');heading.classList.add('collab-service-panel-heading','collab-activity-main-head','collab-notification-heading');
        const f=n.feed,period={from:f.from_date,to:f.to_date??this.#notificationPeriod(n.days).to};
        this.#periodForm(area,period,(p,form)=>{
            if(p.to>activityPeriod('day').to)throw coded('invalid_input');
            const days=[1,7,30].find(d=>p.from===notificationFromDate(d)&&p.to===activityPeriod('day').to)??p;
            return this.#changeNotificationPreference(form.elements.namedItem('notificationMode').value==='unread',days);
        },'service-notifications',form=>{
            const label=this.#el('label',this.#t('notificationMode'),'collab-field collab-notification-mode'),select=this.#el('select');select.name='notificationMode';
            for(const [value,key] of [['all','notificationAll'],['unread','notificationOnlyUnread']]){const option=this.#el('option',this.#t(key));option.value=value;select.append(option);}label.append(select);form.append(label);
            select.value=f.only_unread?'unread':'all';return reset=>{select.value=reset?'all':f.only_unread?'unread':'all';};
        },heading);
        const refresh=this.#iconButton(heading.querySelector('.collab-activity-head-actions'),'refresh','refresh',()=>void this.#run(()=>this.#loadNotifications(n.days),{quiet:true,workspaceOnly:true,serviceTab:true}));refresh.classList.add('collab-service-activity-refresh');
        const metrics=[[(f.read_state_from&&f.from_date<f.read_state_from)?'notificationKnownUnread':'notificationUnread',f.unread_count,'mail']];if(f.pending_transfers!==null)metrics.push(['notificationPendingTransfers',f.pending_transfers,'folder'],['notificationPendingContributions',f.pending_contributions,'clipboard']);
        const summary=this.#el('dl','','collab-notification-summary');for(const [key,count,icon] of metrics){const group=this.#el('div','','collab-notification-summary-item');const term=this.#el('dt');term.append(this.#glyph(icon),this.#el('span',this.#t(key)));group.append(term,this.#el('dd',count.toLocaleString(this.#lang)));summary.append(group);}area.append(summary);
        if(f.read_state_from&&f.from_date<f.read_state_from)this.#p(area,this.#t('notificationArchiveNote'),'hint');
        const host=this.#el('div','','collab-notification-table');area.append(host);
        const paint=()=>{
            host.replaceChildren();
            const view=notificationWindow(f.items,f.truncated,n.trail.length-1,n.page);n.page=view.local;
            const rows=view.rows.map(item=>{const actions=this.#el('div','','collab-workspace-toolbar');if(typeof item.read==='boolean')this.#button(actions,item.read?'notificationMarkUnread':'notificationMarkRead',()=>void this.#run(()=>this.#changeNotificationRead(item),{workspaceOnly:true,serviceTab:true}));const date=new Date(item.created_at),state=this.#el('span',this.#t(item.read===null?'notificationUnknownRead':item.read?'notificationRead':'notificationUnreadState'),'collab-notification-state');state.dataset.unread=String(item.read===false);return [this.#t(item.kind),this.#timestamp(date),state,item.revision.toLocaleString(this.#lang),actions];});
            this.#dataTable(host,['workspaceNotificationEvent','workspaceNotificationDate','workspaceNotificationState','revision','workspaceActions'],rows);
            if(!view.previous&&!view.next)return;
            const bar=this.#el('div','','collab-numbered-page'),fmt=v=>v.toLocaleString(this.#lang);
            const range=view.rows.length?this.#t(view.total===null?'receiptRangePartial':'numberedRange').replace('{from}',fmt(view.from)).replace('{to}',fmt(view.to)).replace('{total}',view.total===null?'':fmt(view.total)):'';
            bar.append(this.#el('span',range,'hint'));host.append(bar);
            const nav=this.#el('nav','','collab-numbered-nav');nav.setAttribute('aria-label',this.#t('numberedNavigation'));bar.append(nav);
            const request=after=>this.#serviceReadRequest(n.scope,this.#workspaceContext,[this.#notificationRequest(n.scope,n.days,after)]);
            const load=(trail,page)=>{const after=trail.at(-1);return this.#run(()=>this.#loadNotifications(n.days,after,after?f.only_unread:null,trail,page),{quiet:true,workspaceOnly:true,navigationRead:true,navigationRequest:request(after),loadingHost:host,retainTable:true,serviceTab:true});};
            const go=direction=>{
                if(this.#busy||this.#notifications!==n)return;
                const local=n.page+direction;
                if(local>=1&&local<=view.last){n.page=local;paint();host.querySelector('[data-page-control="'+(direction<0?'previous':'next')+'"]:not(:disabled)')?.focus({preventScroll:true});return;}
                if(direction<0&&n.trail.length>1)return load(n.trail.slice(0,-1),NOTIFICATION_BATCH_SIZE/NOTIFICATION_PAGE_SIZE);
                if(direction>0&&f.truncated&&f.items.length)return load([...n.trail,f.items.at(-1)],1);
            };
            const rtl=this.#lang==='ar',previous=this.#button(nav,'numberedPrevious',()=>go(-1));previous.dataset.pageControl='previous';previous.textContent=rtl?'›':'‹';previous.title=this.#t('numberedPrevious');previous.setAttribute('aria-label',previous.title);previous.disabled=this.#busy||!view.previous;
            const current=this.#button(nav,'numberedPage',()=>{});current.textContent=fmt(view.number);current.setAttribute('aria-current','page');current.setAttribute('aria-label',this.#t('numberedPage').replace('{page}',fmt(view.number)));current.disabled=true;
            const next=this.#button(nav,'numberedNext',()=>go(1));next.dataset.pageControl='next';next.textContent=rtl?'‹':'›';next.title=this.#t('numberedNext');next.setAttribute('aria-label',next.title);next.disabled=this.#busy||!view.next;
            const warm=(button,direction)=>{const ahead=()=>{if(button.disabled||this.#notifications!==n||this.#busy)return;const local=n.page+direction;if(local>=1&&local<=view.last)return;if(direction<0&&n.trail.length>1)this.#warmNavigation(request(n.trail.at(-2)??null));if(direction>0&&f.truncated&&f.items.length)this.#warmNavigation(request(f.items.at(-1)));};button.addEventListener('pointerenter',ahead);button.addEventListener('focus',ahead);};warm(previous,-1);warm(next,1);
        };paint();
    }
    #updateProfessionalPane(){
        const d=this.#dialog,w=this.#workspace,ctx=this.#workspaceContext;
        if(d!==this.#pageDialog||this.#client.state.phase!=='ready'||this.#view!=='workspace'||!w||!ctx||this.#lot||w.scope.accountId!==this.#client.state.accountId)return false;
        const nav=d.querySelector('.collab-service-tabs'),pane=d.querySelector('.collab-org-pane.collab-professional-body');
        if(!nav||!pane||nav.dataset.serviceId!==w.scope.serviceId)return false;
        this.#closeHistoryMenu();this.#hideInfo();nav.replaceChildren();pane.replaceChildren();this.#workspaceView(pane,nav);this.#syncDesktopHeader();return true;
    }
    async #reloadWorkspaceLots(after=this.#lotCursor){
        const w=this.#workspace,scope=w?.scope;
        if(!scope||this.#lot)throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(!canReadLots(ctx))throw coded('forbidden');
        const reads=[['collab_list_shared_lots',{...this.#params(),after_id:after,page_size:PAGE}]],prefetched=this.#cachedServiceNavigation(scope,ctx,reads);
        const [raw]=await (prefetched??this.#readNavigation(this.#serviceReadRequest(scope,ctx,reads)));const rows=safeSharedLots(raw,after);
        const latest=prefetched?ctx:await this.#freshContext();if(JSON.stringify(latest)!==JSON.stringify(ctx)||!canReadLots(latest))throw coded('forbidden');
        if(this.#workspace!==w||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        this.#lots=rows;this.#lotCursor=after;this.#rememberServicePane('lots',{rows,cursor:after});
    }
    #workspaceView(body,nav){
        const w=this.#workspace,ctx=this.#workspaceContext;
        if(!w||!ctx||this.#client.state.accountId!==w.scope.accountId){this.#clearWorkspace();this.#view='spaces';return;}
        const {org,service,scope}=w;body.classList.add('collab-professional-body');const activityOnly=!!this.#activity&&this.#view!=='contributions'&&ctx.synthetic&&canReadLots(ctx),lotsOnly=!this.#activity&&!this.#backup&&!this.#notifications&&this.#view==='workspace'&&ctx.synthetic&&canReadLots(ctx);
        const contextInDestination=ctx.synthetic&&canReadLots(ctx)&&(this.#view==='contributions'||!!this.#backup||!!this.#notifications);
        const head=this.#el('div','','collab-workspace-heading collab-professional-heading'),identity=this.#el('div','','collab-workspace-identity'),destination=this.#el('strong',service.name);destination.dir='auto';identity.append(destination);const roles=this.#el('div','','collab-workspace-roles');roles.append(this.#el('span',org.name+' · '+this.#t(ctx.orgRole)+' · '+this.#t(ctx.serviceRole)));if(!activityOnly&&!lotsOnly&&!contextInDestination)roles.append(this.#info('workspaceSafetyInfo'));identity.append(roles);head.append(identity);body.append(head);if((activityOnly||lotsOnly||contextInDestination)&&this.#pageHost?.isConnected&&document.getElementById('collaboration-header-account')&&document.getElementById('collaboration-header-context'))head.classList.add('collab-activity-context-heading');
        const headActions=this.#el('div','','collab-workspace-toolbar');head.append(headActions);
        nav.classList.add('collab-service-tabs');nav.dataset.serviceId=scope.serviceId;nav.setAttribute('aria-label',this.#t('serviceContext'));
        if(!nav.classList.contains('collab-tree-service-nav')){const leave=this.#button(nav,'serviceNavBack',async()=>{if(!await this.#canSwitchOrganization())return;this.#clearWorkspace();this.#orgPane='services';this.#switch('spaces');});leave.title=this.#t('workspaceBackOrg');leave.setAttribute('aria-label',this.#t('workspaceBackOrg'));leave.classList.add('collab-workspace-return');leave.prepend(this.#glyph('back'));}
        const active=this.#workspaceOpening??(this.#backup?'backup':this.#activity?'activity':this.#notifications?'notifications':'lots'),inLot=this.#view==='contributions';
        nav.dataset.workspaceMode=inLot?'contributions':active;
        const open=async (key,trigger)=>{
            if(this.#busy||key===active&&!inLot||!await this.#mayLeaveClinical()||this.#busy||this.#workspace!==w)return;
            const cached=!inLot?this.#servicePane(key):null;
            if(cached&&key!=='backup'){
                const restoreFocus=document.activeElement===trigger;
                this.#invalidateNavigationAhead();this.#rememberServicePresentation();this.#stopAutomaticBackup();
                this.#backup=null;this.#activity=null;this.#notifications=null;this.#message='';
                if(key==='activity')this.#activity=cached;
                else if(key==='notifications')this.#notifications=cached;
                else {this.#lots=cached.rows;this.#lotCursor=cached.cursor;}
                if(!this.#updateProfessionalPane())this.#render();this.#scheduleProfessionalAhead();
                if(restoreFocus)this.#dialog.querySelector('[data-workspace-pane='+key+']')?.focus({preventScroll:true});
                return;
            }
            for(const tab of nav.querySelectorAll('[data-workspace-pane]'))tab.setAttribute('aria-pressed',String(tab.dataset.workspacePane===key));
            void this.#run(async()=>{
                if(inLot){this.#clearLot();this.#view='workspace';}
                this.#rememberServicePresentation();this.#stopAutomaticBackup();this.#backup=null;this.#activity=null;this.#notifications=null;
                try{
                    // A read-only trip into a lot need not discard validated service presentation.
                    // Recheck the exact service rights before reuse; mutations and errors already clear memory.
                    if(inLot&&key!=='backup'){
                        await this.#freshContext();
                        if(this.#workspace!==w||this.#client.state.phase!=='ready')throw coded('forbidden');
                        const prepared=this.#servicePane(key);
                        if(prepared){if(key==='activity')this.#activity=prepared;else if(key==='notifications')this.#notifications=prepared;else{this.#lots=prepared.rows;this.#lotCursor=prepared.cursor;}return;}
                    }
                    if(key==='backup')await this.#openBackup(cached===true);
                    else if(key==='activity'){const a=this.#servicePresentation.activity;await this.#loadActivity(a?.period??activityPeriod('week'),a?.offset??0,a?.filters??null,a?.rankPage??1);if(a&&this.#activity)for(const k of ['trendOpen','dailyOpen','dailyPage','rankingOpen'])this.#activity[k]=a[k];}
                    else if(key==='notifications')await this.#loadNotifications(this.#servicePresentation.notifications?.days??7);
                    else await this.#reloadWorkspaceLots();
                }catch(e){if(inLot&&this.#workspace===w){this.#clearWorkspace();this.#view='spaces';}throw e;}
            },{quiet:true,workspaceOnly:!inLot,navigationRead:!inLot&&key!=='backup',navigationRequest:!inLot?this.#professionalAheadRequest(key,w):null,replacePane:!inLot,trigger:key==='backup'&&!inLot?null:trigger,serviceTab:true,silentPane:key==='backup'&&!inLot});
        };
        // Each professional destination owns its refresh action; no duplicate header refresh.
        if(!ctx.synthetic)this.#p(body,this.#t('workspaceClosed'),'notice');
        else if(!canReadLots(ctx))this.#p(body,this.#t('workspaceNoRights'),'notice');
        else{
            const tab=(key,label,glyph,allowed)=>{if(!allowed)return;const b=this.#button(nav,label,()=>open(key,b));b.dataset.workspacePane=key;b.dataset.collabPendingLabel=this.#t('loadingSection');b.setAttribute('aria-pressed',String(active===key));b.prepend(this.#glyph(glyph));if(!inLot&&key!==active&&key!=='backup'){const warm=()=>{const request=this.#professionalAheadRequest(key,w);if(request)this.#warmNavigation(request);};b.addEventListener('pointerenter',warm);b.addEventListener('focus',warm);}};
            tab('lots','workspaceLotsTab','folder',true);tab('activity','serviceNavActivity','activity',ctx.permissions.read_own||ctx.permissions.read_all);tab('notifications','serviceNavNotifications','mail',ctx.permissions.read_own);tab('backup','serviceNavBackup','lock',!this.#sessionRecovery.forAccount(scope.accountId)&&(this.#backupAllowed(ctx,'export')||this.#backupAllowed(ctx,'restore')));
            const panel=this.#el('div','','collab-professional-panel');body.append(panel);
            if(this.#workspaceOpening){
                const area=this.#el('section','','card collab-workspace-card');panel.append(area);
                this.#sectionTitle(area,active==='activity'?'activity':'sharedLots');
                this.#localLoading(area);return;
            }
            if(inLot){this.#contributionView(panel);return;}
            if(this.#backup){this.#backupView(panel);return;}
            if(this.#activity){this.#activityView(panel);return;}
            if(this.#notifications){this.#notificationsView(panel);return;}
            const area=this.#el('section','','card collab-workspace-card');panel.append(area);const title=this.#sectionTitle(area,'sharedLots');title.title=this.#t('workspaceSafetyInfo');title.classList.add('collab-lots-heading');const refresh=this.#iconButton(title,'refresh','refresh',()=>void this.#run(()=>this.#reloadWorkspaceLots(),{quiet:true,workspaceOnly:true,serviceTab:true}));refresh.classList.add('collab-service-activity-refresh');
            if(ctx.permissions.contribute){
                const create=this.#el('dialog','','collab-lot-modal');create.setAttribute('aria-label',this.#t('workspaceCreateLot'));const openCreate=this.#button(title,'workspaceCreateLot',()=>{if(!this.#busy&&!create.open){create.showModal();create.querySelector('input[name=lotName]')?.focus();}},true);openCreate.setAttribute('aria-haspopup','dialog');area.append(create);this.#sectionTitle(create,'workspaceCreateLot','workspaceSafetyInfo');create.addEventListener('cancel',e=>{if(this.#busy)e.preventDefault();});
                const form=this.#form(create,'createLot',[['lotName','text','',true,150]],async d=>{
                    if(this.#workspace?.scope!==scope||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
                    try{const result=await this.#mutate('collab_create_shared_lot',{target_org:scope.organizationId,target_service:scope.serviceId,lot_name:d.lotName.trim()},'shared-lot:'+scope.key);if(!isUuid(result))throw coded('invalid_response');this.#message='lotCreated';}finally{await this.#openWorkspace(org,service,null);}
                });form.classList.add('collab-lot-modal-form');const actions=this.#el('div','','collab-workspace-toolbar collab-lot-modal-actions'),submit=form.querySelector('button[type=submit]');if(submit){submit.before(actions);actions.append(submit);}else form.append(actions);this.#button(actions,'cancel',()=>{if(!this.#busy)create.close();});
            }
            const rows=this.#lots.map(lot=>{const actions=this.#el('div','','collab-workspace-toolbar');if(this.#clinicalUI&&(ctx.permissions.read_own||ctx.permissions.read_all))this.#readButton(actions,'openLot',()=>this.#loadLot(lot),{loadingHost:area,serviceTab:true,retainTable:true});return [lot.name,this.#timestamp(lot.createdAt,false),actions];});
            this.#dataTable(area,['lotName','workspaceDateCreated','workspaceActions'],rows);const pager=this.#el('div','','collab-workspace-toolbar');if(this.#lotCursor||this.#lots.length===PAGE)area.append(pager);const page=(label,after)=>{const request=()=>this.#serviceReadRequest(scope,this.#workspaceContext,[['collab_list_shared_lots',{...this.#params(),after_id:after,page_size:PAGE}]]);const b=this.#button(pager,label,()=>void this.#run(()=>this.#reloadWorkspaceLots(after),{quiet:true,workspaceOnly:true,navigationRead:true,navigationRequest:request(),loadingHost:area,retainTable:true,serviceTab:true}));const warm=()=>{if(this.#workspace!==w)return;this.#warmNavigation(request());};b.addEventListener('pointerenter',warm);b.addEventListener('focus',warm);};if(this.#lotCursor)page('first',null);if(this.#lots.length===PAGE)page('next',this.#lots.at(-1).id);
        }
    }
    #params(){
        const w=this.#workspace;if(!w||this.#client.state.phase!=='ready'||this.#client.state.accountId!==w.scope.accountId)throw coded('forbidden');
        return {target_org:w.scope.organizationId,target_service:w.scope.serviceId};
    }
    async #freshContext(...verified){
        const scope=this.#workspace?.scope,params=this.#params(),ctx=safeWorkspaceContext(verified.length?verified[0]:await this.#client.rpc('collab_service_workspace_context',params),scope);
        if(this.#workspace?.scope!==scope||this.#client.state.accountId!==scope.accountId||!ctx.synthetic||!(ctx.permissions.read_own||ctx.permissions.read_all))throw coded('forbidden');
        if(JSON.stringify(this.#workspaceContext)!==JSON.stringify(ctx))this.#servicePaneMemory.clear();
        this.#workspaceContext=ctx;return ctx;
    }
    async #loadLot(lot,after=null){
        if(!this.#lots.some(x=>x.id===lot.id))throw coded('forbidden');
        // Clear displayed data before fetching; preserve live replay keys only for the same lot.
        if(this.#lot?.id!==lot.id)this.#clearLot();
        this.#transferInbox=null;this.#transferPreview=null;this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#contributions=[];this.#view='workspace';
        const scope=this.#workspace?.scope,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        await this.#freshContext();
        if(!scope||this.#workspace?.scope!==scope||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        const recovery=window.CollaborationObservation.DurableClinicalRecovery,queue=window.CollaborationObservation.DurableClinicalQueue;
        const durableStatus=settleLocalStatus(()=>recovery.using(store=>recovery.status(store,scope,lot.id))),queueStatus=settleLocalStatus(()=>queue.using(store=>queue.status(store,scope,lot.id)));
        const rows=safeContributions(await this.#client.rpc('collab_list_shared_contributions',{...this.#params(),target_lot:lot.id,after_id:after,page_size:PAGE}),after,window.CollaborationObservation.shape);
        if(this.#workspace?.scope!==scope||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope?.accountId)throw coded('forbidden');
        this.#lot=lot;this.#contributionCursor=after;this.#contributions=rows;this.#lotRefreshPending=false;this.#view='contributions';
        await Promise.all([this.#readDurableStatus(this.#workspace.scope,lot.id,durableStatus),this.#readQueueStatus(this.#workspace.scope,lot.id,queueStatus)]);this.#perf('panel.lot-ready',started);
    }
    async #refreshConfirmedContribution(lot,success,acknowledge=true){
        const scope=this.#workspace?.scope;
        const current=()=>!!scope&&this.#workspace?.scope===scope&&this.#lot===lot&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId;
        this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#contributions=[];this.#lotRefreshPending=true;
        const started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        // The caller has validated the exact receipt. Acknowledge that fact
        // independently of the list refresh, while keeping all editing locked.
        const announced=acknowledge&&current()&&this.#busy;
        if(announced){this.#notify(success,'success');this.#render();}
        const state=await confirmedWriteRefresh(()=>this.#loadLot(lot),current);this.#perf('panel.write-readback',started);
        if(state==='fresh'){if(!announced)this.#message=success;return;}
        if(state==='refresh_required'){
            this.#view='contributions';this.#lotRefreshPending=true;this.#message='writeRefresh';return;
        }
        this.#clearWorkspace();
        if(this.#client.state.phase==='signed_out')this.#afterSignout();
        else this.#view='spaces';
        this.#message='writeAccessChanged';
    }
    #newEditor(row=null){
        if(this.#lotRefreshPending||this.#clinicalRequests.active)throw coded('forbidden');
        const ctx=this.#workspaceContext,actor=this.#workspace.scope.accountId;
        if(!ctx.synthetic||!ctx.permissions.contribute||row&&!contributionControls(ctx,actor,row).includes('edit'))throw coded('forbidden');
        this.#preview=null;this.#contributionHistory=null;
        const raw=row?{...this.#clinicalUI.empty(),...Object.fromEntries(Object.entries(row.observation).filter(([k])=>k!=='schemaVersion').map(([k,v])=>[k,String(v)]))}:this.#clinicalUI.empty();
        this.#editor={row,raw,subject:row?.subject??crypto.randomUUID(),visit:row?.visit??crypto.randomUUID(),newSubject:!row,reason:'',computed:null};
        if(!this.#busy)this.#render();
    }
    #showStoredObservation(parent,observation){
        this.#p(parent,this.#t('noHistoricalResult'),'notice');
        this.#observationValues(parent,observation);
    }
    #observationValues(parent,observation){
        const details=this.#el('details'),summary=this.#el('summary',this.#t('storedObservation')),list=this.#el('dl');details.append(summary,list);
        const units={weight:'g',height:'cm',muac:'mm',headCircumference:'cm',tricepsSkinfold:'mm',subscapularSkinfold:'mm'};
        for(const [key,value] of Object.entries(observation)){
            const label=this.#el('dt',key+(units[key]?' ('+units[key]+')':'')),item=this.#el('dd',String(value));item.dir='auto';list.append(label,item);
        }
        parent.append(details);
    }
    #showClinical(parent,entry,observation){
        this.#p(parent,this.#t('newCalculation'),'notice');
        const target=this.#el('div');target.append(this.#clinicalUI.result(entry));
        // Use static help text rather than routing controls to personal-workspace handlers.
        for(const b of target.querySelectorAll('[data-action]')){const key=b.dataset.info;if(key){const details=this.#el('details'),summary=this.#el('summary',b.getAttribute('aria-label')||this.#clinicalUI.label(key));details.append(summary,this.#el('p',this.#clinicalUI.label(key)));b.replaceWith(details);}else b.remove();}
        for(const el of target.querySelectorAll('[id]'))el.removeAttribute('id');
        parent.append(target);
        const scope=this.#workspace?.scope,account=this.#client.state.accountId,proof=this.#p(parent,'','hint');
        const current=()=>proof.isConnected&&this.#workspace?.scope===scope&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account;
        Promise.resolve().then(()=>this.#clinicalUI.proof(observation,entry)).then(hash=>{
            if(current())proof.textContent=this.#t('currentEvidence')+' : '+hash.digest;
        }).catch(()=>{if(current())proof.textContent=this.#t('evidenceUnavailable');});
    }
    #contributionEditor(body){
        const e=this.#editor,ui=this.#clinicalUI,lot=this.#lot,ctx=this.#workspaceContext;
        if(!e||!ctx.synthetic||!ctx.permissions.contribute)return;
        const editor=this.#el('section','','collab-lot-editor'),stepNav=this.#el('nav','','collab-lot-steps'),layout=this.#el('div','','collab-lot-editor-grid'),main=this.#el('div','','collab-lot-editor-main'),side=this.#el('aside','','collab-lot-visit-summary');body.append(editor);editor.append(stepNav,layout);layout.append(main,side);stepNav.setAttribute('aria-label',this.#t('newContribution'));
        const identity=this.#el('div','','collab-lot-subject');
        if(!e.row){
            const label=this.#el('label',this.#t('subject')),select=this.#el('select');select.id='collab-subject';label.htmlFor=select.id;
            const option=(value,text)=>{const o=this.#el('option',text);o.value=value;select.append(o);};
            option('new',this.#t('newSubject'));
            for(const id of [...new Set(this.#contributions.map(r=>r.subject))])option(id,id);
            select.value=e.newSubject?'new':e.subject;
            select.addEventListener('change',()=>{if(select.value==='new'){e.subject=crypto.randomUUID();e.newSubject=true;}else{e.subject=select.value;e.newSubject=false;}invalidate();});
            identity.append(label,select,this.#info('noSubjectMatch','info','subject'));
        }
        if(e.row)this.#p(identity,this.#t('revision')+' '+e.row.revision,'hint');
        const holder=this.#el('div','','collab-clinical-entry');holder.append(ui.form(e.raw));
        const form=holder.querySelector('form');if(!form||form.id!=='collab-entry-form')throw coded('invalid_response');
        const steps=['lotVisit','lotMeasures','lotReferences','lotClinical','lotExtras','lotVerify'];const panels=steps.map((key,i)=>{const p=this.#el('section','','collab-lot-step-panel');p.id='collab-lot-step-'+i;p.append(this.#el('h3',this.#t(key)));return p;});
        const visitGrid=this.#el('div','','form-grid'),measureGrid=this.#el('div','','form-grid');panels[0].append(identity,visitGrid);panels[1].append(measureGrid);
        const measures=new Set(['weight','height','headCircumference','muac','oedema','position']);
        for(const grid of [...form.querySelectorAll(':scope > .form-grid')]){for(const node of [...grid.children]){if(node.classList.contains('entry-group-title'))continue;(measures.has(node.dataset.field)?measureGrid:visitGrid).append(node);}grid.remove();}
        for(const [i,selector] of [[2,'.reference-profile'],[3,'.clinical-fields'],[4,'.additional-fields']]){const section=form.querySelector(':scope > '+selector);if(section){section.open=true;panels[i].append(section);}else if(i===4)this.#p(panels[i],this.#t('lotOptional'),'hint');}
        for(const node of [...form.children])if(!node.matches('.notice.error'))panels[0].append(node);
        form.append(...panels);main.append(holder);
        // All input events belong to this ephemeral editor, not the individual workspace.
        const capture=()=>{e.raw={...e.raw,...ui.read(form)};ui.syncEntryScope?.(form,e.raw);};
        ui.syncEntryScope?.(form,e.raw);
        const invalidate=()=>{const hadResult=!!e.computed;e.computed=null;if(hadResult||resultBox.childNodes.length)resultBox.replaceChildren();save.disabled=true;queueSummary();};
        const change=event=>{
            event.stopPropagation();const field=event.target;
            if(field.matches('[data-calendar-native]')){
                const text=field.closest('.calendar-control').querySelector('[data-calendar-date]'),value=ui.calendarValue(field.value,text.dataset.calendarDate);
                if(value!==null){text.value=value;text.dispatchEvent(new Event('input',{bubbles:true}));text.dispatchEvent(new Event('change',{bubbles:true}));}
                return;
            }
            if(['weightUnit','heightUnit'].includes(field.name)){
                const key=field.name==='weightUnit'?'weight':'height',input=form.elements.namedItem(key),old=e.raw[field.name]||(key==='weight'?'g':'cm'),next=field.value;
                if(old!==next&&input.value.trim()){
                    try{const places=u=>u==='kg'?3:u==='m'?2:0,amount=ui.decimal(input.value),converted=ui.convert(amount,places(old)-places(next));if(!Number.isFinite(converted)||ui.convert(amount,places(old))!==ui.convert(converted,places(next)))throw Error('invalid_input');input.value=String(converted);}
                    catch(_){field.value=old;invalidate();error.hidden=false;error.textContent=this.#t('contributionError');return;}
                }
            }
            if(field.name==='fentonAgeFormat'){ui.syncFentonAgeFields(form);capture();invalidate();return;}
            capture();invalidate();
            if(field.name==='growthProfile'){
                e.raw=ui.profile({...e.raw,growthProfile:form.dataset.entryProfile},field.value);
                if(field.value!=='who')e.raw.careProtocol='';
                if(field.value==='intergrowth'){e.raw.tricepsSkinfold='';e.raw.subscapularSkinfold='';}
                this.#render();
            }else if(field.name==='ageMode'){e.raw=ui.age(e.raw,field.value);this.#render();}
            else if(field.name==='careProtocol')this.#render();
        };
        form.addEventListener('input',event=>{event.stopPropagation();if(!['weightUnit','heightUnit'].includes(event.target.name)){capture();invalidate();}});
        form.addEventListener('change',change);
        holder.addEventListener('click',event=>{
            const calendar=event.target.closest('[data-calendar-open]');if(calendar){event.preventDefault();event.stopPropagation();ui.openCalendar(calendar);return;}
            const b=event.target.closest('[data-action]');if(!b)return;
            event.preventDefault();event.stopPropagation();
            if(b.dataset.action==='show-info'){
                const detail=this.#el('details'),summary=this.#el('summary',b.getAttribute('aria-label')||ui.label(b.dataset.info));detail.open=true;detail.append(summary,this.#el('p',ui.label(b.dataset.info)));b.replaceWith(detail);
            }else if(b.dataset.action==='clear-unsupported-skinfolds'){capture();e.raw.tricepsSkinfold='';e.raw.subscapularSkinfold='';e.computed=null;this.#render();}
        });
        if(e.row){const reason=this.#field(panels[5],'reason','text',e.reason,true,500);reason.removeAttribute('name');reason.addEventListener('input',event=>{event.stopPropagation();e.reason=reason.value;});reason.addEventListener('change',event=>event.stopPropagation());}
        const error=this.#p(main,'','notice error');error.setAttribute('role','alert');error.hidden=true;
        const resultBox=this.#el('div');panels[5].append(resultBox);this.#p(panels[5],this.#t('lotReviewFirst'),'hint');
        const summaryTitle=this.#el('h3',this.#t('lotSummary')),summaryList=this.#el('dl'),summaryState=this.#el('p','','collab-lot-summary-state');side.append(summaryTitle,summaryList,summaryState);
        const summaryRows=[];
        const updateSummary=()=>{let index=0;const field=k=>{const f=form.elements.namedItem(k);return f?.tagName==='SELECT'?f.selectedOptions[0]?.textContent:f?.value;};const pair=(label,value)=>{let row=summaryRows[index++];if(!row){const node=this.#el('div'),term=this.#el('dt'),description=this.#el('dd');node.append(term,description);summaryList.append(node);row={node,term,description};summaryRows.push(row);}const shown=String(value||'—');if(row.term.textContent!==label)row.term.textContent=label;if(row.description.textContent!==shown)row.description.textContent=shown;};pair(this.#t('lot'),lot.name);pair(this.#t('services'),this.#workspace.service.name);pair(this.#t('subject'),e.newSubject?this.#t('newSubject'):e.subject);pair(this.#t('visit'),e.visit);const mode=form.elements.namedItem('ageMode')?.value,profileVal=form.elements.namedItem('growthProfile')?.value||e.raw.growthProfile,isFenton=profileVal==='fenton-growth'||profileVal==='fenton-birthsize';const keys=isFenton?['postmenstrualDays','measurementDate','gender','weight','height','headCircumference','growthProfile']:['ageMode',...(mode==='months'?['ageYears','ageMonths']:mode==='dates'?['birthDate']:mode==='totalMonths'?['ageTotalMonths']:mode==='pma'?['postmenstrualDays']:['ageDays']),'measurementDate','gender','weight','height',...(profileVal==='intergrowth'?[]:['muac']),'position','oedema','growthProfile',...(profileVal==='who'?['careProtocol']:[])];for(const k of keys){const value=k==='postmenstrualDays'&&form.elements.namedItem('fentonAgeFormat')?ui.read(form).postmenstrualDays:field(k);const labelKey=k==='postmenstrualDays'&&profileVal==='fenton-birthsize'?'fentonBirthAgeDays':k;pair(ui.label(labelKey),value&&['weight','height'].includes(k)?value+' '+field(k+'Unit'):value);}while(summaryRows.length>index)summaryRows.pop().node.remove();const state=this.#t(e.computed?'lotComputed':'lotDraftLocal');if(summaryState.textContent!==state)summaryState.textContent=state;};
        const queueSummary=frameCoalescer(fn=>requestAnimationFrame(fn),updateSummary,()=>this.#editor===e&&editor.isConnected&&this.#lot===lot);
        const footer=this.#el('div','','collab-lot-editor-footer'),movement=this.#el('div','','collab-lot-inline-actions'),actions=this.#el('div','','collab-lot-inline-actions');editor.append(footer);footer.append(movement,actions);
        const previous=this.#button(movement,'lotPrevious',()=>go(e.step-1)),next=this.#button(movement,'lotNext',()=>go(e.step+1));
        const tabs=steps.map((key,i)=>{const b=this.#button(stepNav,key,()=>go(i));b.textContent=(i+1)+' · '+this.#t(key);b.setAttribute('aria-controls',panels[i].id);return b;});
        const go=(i,focus=false)=>{e.step=Math.max(0,Math.min(5,Number.isInteger(i)?i:0));panels.forEach((p,n)=>p.hidden=n!==e.step);tabs.forEach((b,n)=>{b.setAttribute('aria-pressed',String(n===e.step));if(n===e.step)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});previous.disabled=e.step===0||this.#busy;next.disabled=e.step===5||this.#busy;if(focus)panels[e.step].querySelector('h3')?.scrollIntoView({block:'nearest'});};
        const calculate=async()=>{
            capture();invalidate();error.hidden=true;
            try{
                const observation=ui.project(ui.read(form));
                if(observation.growthProfile==='fenton-growth'||observation.growthProfile==='fenton-birthsize'){
                    if(typeof ui.calculateFenton!=='function')throw coded('fenton_shared_unsupported');
                    if(!await this.#confirm(ui.label('fentonConfirmOnline')))return;
                    const {entry,provenance}=await ui.calculateFenton(ui.read(form),observation);
                    if(this.#editor!==e||this.#lot!==lot)return;
                    e.computed=Object.freeze({observation,entry,fentonProvenance:provenance});
                    this.#showClinical(resultBox,entry,observation);
                    this.#p(resultBox,ui.label('fentonCollabUnverifiedNotice'),'hint');
                }else{
                    const entry=ui.calculate(observation);
                    e.computed=Object.freeze({observation,entry,fentonProvenance:null});
                    this.#showClinical(resultBox,entry,observation);
                }
                save.disabled=false;updateSummary();go(5,true);
            }
            catch(err){const code=typeof ui.errorKey==='function'?ui.errorKey(err):String(err?.code||err?.message||'calculationInvalid').split(':',1)[0];const text=ui.label(code);const safeMsg=text===code?ui.label('calculationInvalid'):text;error.hidden=false;error.textContent=safeMsg;globalThis.ZScoreNotices?.push(safeMsg,{kind:'error',scope:'collaboration'});}
        };
        form.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();void calculate();});
        this.#button(actions,'cancel',async()=>{if(await this.#confirm('draftUnsaved')){this.#editor=null;this.#render();}});
        this.#button(actions,'previewCalculation',()=>void calculate());
        const save=this.#button(actions,'saveContribution',async()=>{
            if(!e.computed||this.#editor!==e||!await this.#confirm('checkContribution'))return;
            const computed=e.computed,payload=computed.observation,subject=e.subject,visit=e.visit,reason=e.reason.trim();
            if(e.row&&!reason){error.hidden=false;error.textContent=this.#t('invalid');return;}
            void this.#run(async()=>{
                const current=await this.#freshContext();
                if(!current.permissions.contribute||this.#editor!==e||this.#lot!==lot||e.computed!==computed||e.subject!==subject||e.visit!==visit||e.reason.trim()!==reason)throw coded('forbidden');
                const scope=this.#workspace.scope;
                if(e.row&&!contributionControls(current,scope.accountId,e.row).includes('edit'))throw coded('forbidden');
                if(computed.fentonProvenance){
                    const checked=await this.#freshContext();
                    if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#editor!==e||e.computed!==computed||e.subject!==subject||e.visit!==visit||e.reason.trim()!==reason||!checked.permissions.contribute||!checked.permissions.read_own||e.row&&!contributionControls(checked,scope.accountId,e.row).includes('edit'))throw coded('forbidden');
                    await this.#clinicalMutation('collab_write_fenton_observation',{...this.#params(),target_lot:lot.id,target_contribution:e.row?.id??null,subject_key:e.row?null:subject,visit_key:e.row?null:visit,observation:payload,expected_revision:e.row?.revision??0,reason:e.row?reason:null,fenton_result:computed.fentonProvenance});
                    await this.#refreshConfirmedContribution(lot,'savedContribution');
                    return;
                }
                const proofStarted=globalThis.ZScorePerformanceAudit===true?performance.now():null;const proof=await ui.proof(payload,computed.entry);this.#perf('panel.write-proof',proofStarted);
                if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#editor!==e||e.computed!==computed||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
                const checked=await this.#freshContext();
                if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#editor!==e||e.computed!==computed||e.subject!==subject||e.visit!==visit||e.reason.trim()!==reason||!checked.permissions.contribute||!checked.permissions.read_own||e.row&&!contributionControls(checked,scope.accountId,e.row).includes('edit'))throw coded('forbidden');
                await this.#clinicalMutation('collab_write_evidenced_observation',{...this.#params(),target_lot:lot.id,target_contribution:e.row?.id??null,subject_key:e.row?null:subject,visit_key:e.row?null:visit,observation:payload,expected_revision:e.row?.revision??0,reason:e.row?reason:null,evidence_text:proof.serialized,evidence_digest:proof.digest});
                await this.#refreshConfirmedContribution(lot,'savedContribution');
            });
        },true);
        save.disabled=!e.computed;
        if(e.computed)this.#showClinical(resultBox,e.computed.entry,e.computed.observation);
        go(e.step??0);updateSummary();
    }
    async #readQueueStatus(scope,lot,prepared=null){
        try{
            const Q=window.CollaborationObservation.DurableClinicalQueue;
            const status=prepared?await prepared:null;if(prepared&&!status?.ok)throw coded('recovery_storage');
            const pending=prepared?status.value:await Q.using(store=>Q.status(store,scope,lot));
            if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)return;
            this.#queuePending=pending;this.#queueAvailable=true;
        }catch(_){
            if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)return;
            this.#queueAvailable=false;this.#queueHead=null;this.#queuePassword=null;
        }
    }
    #queueCurrent(scope,lot){
        return this.#dialog.open&&this.#workspace?.scope===scope&&this.#lot===lot&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId;
    }
    async #queueOpen(file,password){
        const scope=this.#workspace?.scope,lot=this.#lot,Q=window.CollaborationObservation.DurableClinicalQueue;
        if(!scope||!lot||this.#clinicalRequests.active||this.#transferWrite.active||this.#sessionRecovery.forAccount(scope.accountId)||this.#lotRefreshPending)throw coded('forbidden');
        await this.#readDurableStatus(scope,lot.id);
        if(!this.#queueCurrent(scope,lot)||!this.#durableAvailable||this.#durablePending)throw coded('pending_request');
        this.#queueHead=null;this.#queuePassword=null;
        const ctx=await this.#freshContext();
        if(!this.#queueCurrent(scope,lot)||!(ctx.permissions.contribute&&ctx.permissions.read_own||ctx.permissions.review&&ctx.permissions.read_all))throw coded('forbidden');
        if(file){
            const item=await window.CollaborationObservation.openClinicalRecovery(scope,lot.id,file,password);
            if(!this.#queueCurrent(scope,lot)||!queueOperationAllowed(await this.#freshContext(),item)||!this.#queueCurrent(scope,lot))throw coded('forbidden');
            await Q.using(store=>Q.enqueue(store,scope,lot.id,item,password));
            this.#queuePending=true;this.#message='queueQueued';
        }
        const head=await Q.using(store=>Q.peek(store,scope,lot.id,password));
        if(!this.#queueCurrent(scope,lot))throw coded('forbidden');
        this.#queuePending=!!head;
        if(head){
            if(!queueOperationAllowed(await this.#freshContext(),head.item)||!this.#queueCurrent(scope,lot))throw coded('forbidden');
            this.#queueHead=head;this.#queuePassword=password;
        }else{Q.password(password);this.#queuePassword=password;this.#message='queueReady';}
    }
    async #authorizeQueued(scope,lot,item){
        const current=()=>this.#queueCurrent(scope,lot);
        await this.#readDurableStatus(scope,lot.id);
        if(!current()||!this.#durableAvailable||this.#durablePending)return false;
        return queueOperationAllowed(await this.#freshContext(),item)&&await checkQueuedLot(this.#client,scope,lot.id,item,window.CollaborationObservation.shape,current)&&current();
    }
    async #dispatchNewQueued(scope,lot,item,pending){
        const Q=window.CollaborationObservation.DurableClinicalQueue,password=this.#queuePassword;
        const current=()=>this.#queueCurrent(scope,lot);
        let stored=false,confirmed=false;
        try{
            if(!password||!current())throw coded('queue_unlock_required');
            if(!await this.#authorizeQueued(scope,lot,item))throw coded('forbidden');
            const enqueueStarted=globalThis.ZScorePerformanceAudit===true?performance.now():null;const entry=await Q.using(store=>Q.enqueue(store,scope,lot.id,item,password,{requireEmpty:true}));this.#perf('panel.write-queue-enqueue',enqueueStarted);
            stored=true;
            if(!current())throw coded('forbidden');
            this.#queuePending=true;pending.clear();
            this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#transferPreview=null;this.#transferInbox=null;
            const replayStarted=globalThis.ZScorePerformanceAudit===true?performance.now():null;const result=await Q.using(store=>Q.replayNext(store,this.#client,scope,lot.id,password,{confirmed:true,expectedToken:entry.token,
                active:current,authorize:queued=>this.#authorizeQueued(scope,lot,queued),
                dispatch:queued=>window.CollaborationObservation.scopedClinicalTransport(this.#client,scope,lot.id,queued),
                verify:(response,queued)=>verifyQueuedReply(scope,lot.id,queued,response,window.CollaborationObservation.validateQueueOperation)}));
            if(!result||result.requestKey!==item.payload.request_key)throw coded('invalid_response');
            this.#perf('panel.write-queue-replay',replayStarted);confirmed=true;return result.response;
        }finally{
            // An unconfirmed write is never removed. Re-read storage even
            // when enqueue threw after an uncertain local commit.
            if(current()){
                pending.clear();this.#queueHead=null;
                await this.#readQueueStatus(scope,lot.id);
                if(current()){
                    if(stored||this.#queuePending){this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#transferPreview=null;this.#transferInbox=null;}
                    if(!confirmed||!this.#queueAvailable||this.#queuePending)this.#queuePassword=null;
                }
            }
        }
    }
    async #queueReplay(){
        const scope=this.#workspace?.scope,lot=this.#lot,head=this.#queueHead,password=this.#queuePassword;
        if(!scope||!lot||!head||!password||this.#clinicalRequests.active||this.#transferWrite.active||this.#sessionRecovery.forAccount(scope.accountId))throw coded('forbidden');
        const Q=window.CollaborationObservation.DurableClinicalQueue;
        const ctx=await this.#freshContext();
        if(!this.#queueCurrent(scope,lot)||!queueOperationAllowed(ctx,head.item))throw coded('forbidden');
        await this.#readDurableStatus(scope,lot.id);
        if(!this.#queueCurrent(scope,lot)||!this.#durableAvailable||this.#durablePending)throw coded('pending_request');
        try{
            const result=await Q.using(store=>Q.replayNext(store,this.#client,scope,lot.id,password,{confirmed:true,expectedToken:head.token,
                active:()=>this.#queueCurrent(scope,lot),
                authorize:item=>this.#authorizeQueued(scope,lot,item),
                dispatch:item=>window.CollaborationObservation.scopedClinicalTransport(this.#client,scope,lot.id,item),
                verify:(response,item)=>verifyQueuedReply(scope,lot.id,item,response,window.CollaborationObservation.validateQueueOperation)}));
            if(!result)throw coded('queue_changed');
        }finally{this.#queueHead=null;this.#queuePassword=null;await this.#readQueueStatus(scope,lot.id);}
        // Never resend a confirmed operation because refreshing failed.
        await this.#refreshConfirmedContribution(lot,'queueDone');
    }
    #queueView(body){
        if(!this.#queueAvailable){this.#p(body,this.#t('queueUnavailable'),'hint');return;}
        const area=this.#el('details','','collab-lot-recovery-card');area.open=this.#queuePending;
        const summary=this.#el('summary',this.#t('queueTitle')),info=this.#info('lotQueueInfo','info','queue');info.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});summary.append(info);area.append(summary);
        if(this.#queuePending)this.#p(area,this.#t('queuePending'),'notice');
        if(this.#queuePassword&&!this.#queuePending){
            this.#p(area,this.#t('queueReady'),'hint');
            this.#button(area,'queueLock',()=>{this.#queuePassword=null;this.#queueHead=null;this.#render();});
        }else if(!this.#queuePending)this.#p(area,this.#t('queueRequired'),'hint');
        const form=this.#el('form','','collab-form collab-lot-queue-form'),file=this.#field(form,'recoveryFile','file','',false),password=this.#field(form,'durablePassword','password','',true,1024,'off');
        file.accept='.enc';password.minLength=12;
        for(const [input,suffix] of [[file,'queue-file'],[password,'queue-password']]){const label=form.querySelector('label[for="'+input.id+'"]');input.id='collab-'+suffix;if(label)label.htmlFor=input.id;}
        const confirmation=this.#queuePending?null:this.#field(form,'durableConfirm','password','',false,1024,'off');
        if(confirmation){const label=form.querySelector('label[for="'+confirmation.id+'"]');confirmation.id='collab-queue-confirm';if(label)label.htmlFor=confirmation.id;confirmation.addEventListener('input',()=>confirmation.setCustomValidity(''));}
        const actions=this.#el('div','','collab-lot-inline-actions');form.append(actions);
        for(const key of ['queueAdd','queueUnlock']){
            const button=this.#el('button',this.#t(key),'btn'+(key==='queueUnlock'?' primary':''));button.type='submit';button.value=key;actions.append(button);
        }
        form.addEventListener('submit',event=>{
            event.preventDefault();if(this.#busy)return;
            const add=event.submitter?.value==='queueAdd',selected=add?file.files?.[0]:null,secret=password.value;
            if(add&&!selected)return;
            if(!add&&confirmation&&confirmation.value!==secret){confirmation.setCustomValidity(this.#t('passwordMismatch'));confirmation.reportValidity();return;}
            password.value='';file.value='';if(confirmation)confirmation.value='';
            void this.#run(()=>this.#queueOpen(selected,secret));
        });
        area.append(form);
        const h=this.#queueHead;
        if(h){
            const item=h.item,p=item.payload;
            this.#p(area,'#'+h.sequence+' · '+p.request_key,'hint');
            if(item.name==='collab_submit_personal_transfer')for(const row of p.items)this.#observationValues(area,row.observation);
            else if(item.name==='collab_review_personal_transfer'){this.#p(area,this.#t('sessionTransferReview')+' : '+(p.accepted_ordinals.join(', ')||'0'));this.#p(area,p.reason);}
            else if(p.observation){this.#observationValues(area,p.observation);if(p.evidence_digest)this.#p(area,'SHA-256 : '+p.evidence_digest,'hint');}
            else{this.#p(area,this.#t(p.operation)+' · '+p.target_contribution+' · '+this.#t('revision')+' '+p.expected_revision);if(p.reason)this.#p(area,p.reason);}
            this.#button(area,'queueSend',async()=>{if(await this.#confirm('queueConfirm'))void this.#run(()=>this.#queueReplay());},true);
        }
        body.append(area);
    }
    async #readDurableStatus(scope,lot,prepared=null){
        const helper=window.CollaborationObservation.DurableClinicalRecovery;
        try{
            const status=prepared?await prepared:null;if(prepared&&!status?.ok)throw coded('recovery_storage');
            const pending=prepared?status.value:await helper.using(store=>helper.status(store,scope,lot));
            if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)return;
            this.#durablePending=pending;this.#durableAvailable=true;
        }catch(_){
            if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)return;
            if(this.#durablePassword!==null)this.#durablePending=true;
            this.#durableAvailable=false;this.#durablePassword=null;
        }
    }
    async #guardNewDurable(scope,lot){
        // Re-read immediately before creating a new request, including in a
        // second tab. A known unresolved operation must never be replaced.
        await this.#readDurableStatus(scope,lot);
        if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)throw coded('forbidden');
        if(!this.#durableAvailable)throw coded('recovery_storage');
        if(this.#durablePending)throw coded('pending_request');
        await this.#readQueueStatus(scope,lot);
        if(this.#workspace?.scope!==scope||this.#lot?.id!==lot)throw coded('forbidden');
        if(!this.#queueAvailable)throw coded('recovery_storage');
        if(this.#queuePending)throw coded('pending_request');
        if(!this.#queuePassword)throw coded('queue_unlock_required');
    }
    async #prepareDurable(scope,lot,item){
        if(!this.#durableAvailable)throw coded('recovery_storage');
        const helper=window.CollaborationObservation.DurableClinicalRecovery;
        const token=await helper.using(store=>helper.prepare(store,scope,lot,item,this.#durablePassword));
        this.#durablePending=token!==null;
        return token;
    }
    async #ackDurable(scope,lot,token){
        if(!token)return;
        const helper=window.CollaborationObservation.DurableClinicalRecovery;
        // Never report a confirmed remote write as failed due to local cleanup.
        try{this.#durableCleanup=!await helper.using(store=>helper.acknowledge(store,scope,lot,token));}
        catch(_){this.#durableCleanup=true;}
        this.#durablePending=this.#durableCleanup;
    }
    async #unlockDurable(password,discard=false){
        const scope=this.#workspace?.scope,lot=this.#lot;
        if(!scope||!lot||!this.#durableAvailable||typeof password!=='string'||password.length<12||new TextEncoder().encode(password).length>1024)throw coded('recovery_invalid');
        const allowed=(ctx,review)=>review?ctx.permissions.review&&ctx.permissions.read_all:ctx.permissions.contribute&&ctx.permissions.read_own;
        const current=()=>this.#workspace?.scope===scope&&this.#lot===lot&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId;
        const ctx=await this.#freshContext();
        if(!current()||!(allowed(ctx,false)||allowed(ctx,true)))throw coded('forbidden');
        const helper=window.CollaborationObservation.DurableClinicalRecovery;
        const saved=await helper.using(store=>helper.load(store,scope,lot.id,password));
        const latest=await this.#freshContext();
        if(!current()||!(allowed(latest,false)||allowed(latest,true)))throw coded('forbidden');
        if(saved){
            const item=saved.item,review=item.name==='collab_review_personal_transfer';
            if(!allowed(latest,review))throw coded('forbidden');
            const active=this.#transferWrite.active?this.#transferWrite:this.#clinicalRequests.active?this.#clinicalRequests:null;
            const validate=window.CollaborationObservation.sessionRecoveryItem;
            if(active){
                const live=active.forScope(scope,lot.id);
                if(!helper.sameItem(scope,lot.id,live,item))throw coded('pending_request');
            }
            if(discard){
                if(active||!await this.#confirm('durableDiscardConfirm'))return;
                if(!await helper.using(store=>helper.acknowledge(store,scope,lot.id,saved.token)))throw coded('pending_request');
                this.#durablePending=false;this.#durableCleanup=false;this.#message='durableDiscarded';
                return;
            }
            if(!active){
                if(['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item.name))this.#transferWrite.restore(scope,lot.id,item,validate);
                else this.#clinicalRequests.restore(scope,lot.id,item,validate);
                this.#editor=null;this.#preview=null;this.#contributionHistory=null;this.#transferPreview=null;this.#transferInbox=null;
            }
            this.#durablePending=true;this.#message='recoveryLoaded';
        }else{
            if(discard)throw coded('recovery_invalid');
            this.#durablePending=false;this.#message='durableEnabled';
        }
        this.#durablePassword=password;
    }
    #durableForm(body){
        if(!this.#durableAvailable){this.#p(body,this.#t('durableUnavailable'),'hint');return;}
        if(this.#durableCleanup)this.#p(body,this.#t('durableCleanup'),'notice');
        if(this.#durablePassword!==null&&(!this.#durablePending||this.#clinicalRequests.active||this.#transferWrite.active)){this.#p(body,this.#t('durableEnabled'),'hint');return;}
        const pending=this.#durablePending;
        const details=this.#el('details');details.open=pending;
        details.append(this.#el('summary',this.#t(pending?'durablePending':'durableEnable')));
        const form=this.#el('form','','collab-form');
        this.#p(form,this.#t('durableHelp'),'hint');
        const password=this.#field(form,'durablePassword','password','',true,1024,'new-password');password.minLength=12;
        const confirm=pending?null:this.#field(form,'durableConfirm','password','',true,1024,'new-password');
        if(confirm)confirm.minLength=12;
        const submit=this.#el('button',this.#t(pending?'durableRecover':'durableEnable'),'btn primary');submit.type='submit';form.append(submit);
        if(pending&&!this.#clinicalRequests.active&&!this.#transferWrite.active){
            const discard=this.#el('button',this.#t('durableDiscard'),'btn');discard.type='submit';discard.value='discard';form.append(discard);
        }
        form.addEventListener('submit',event=>{
            event.preventDefault();if(this.#busy)return;
            if(confirm&&password.value!==confirm.value){confirm.setCustomValidity(this.#t('passwordMismatch'));confirm.reportValidity();return;}
            const secret=password.value,discard=event.submitter?.value==='discard';password.value='';if(confirm)confirm.value='';
            void this.#run(()=>this.#unlockDurable(secret,discard));
        });
        if(confirm)confirm.addEventListener('input',()=>confirm.setCustomValidity(''));
        details.append(form);body.append(details);
    }
    async #clinicalMutation(name,args){
        const scope=this.#workspace.scope,lot=this.#lot;
        if(this.#sessionRecovery.forAccount(scope.accountId))throw coded('pending_request');
        await this.#guardNewDurable(scope,lot.id);
        if(!this.#queueCurrent(scope,lot))throw coded('forbidden');
        const item=this.#clinicalRequests.begin(scope,lot.id,name,args);
        return this.#dispatchNewQueued(scope,lot,item,this.#clinicalRequests);
    }
    async #retryClinicalWrite(){
        const scope=this.#workspace.scope,lot=this.#lot,item=this.#clinicalRequests.forScope(scope,lot.id);
        const ctx=await this.#freshContext();
        await this.#readQueueStatus(scope,lot.id);
        if(this.#workspace?.scope!==scope||this.#lot!==lot)throw coded('forbidden');
        if(!this.#queueAvailable)throw coded('recovery_storage');
        if(this.#queuePending)throw coded('pending_request');
        const op=item.payload.operation,creation=isCreationWrite(item.name,item.payload),evidenced=item.name==='collab_write_evidenced_observation'||item.name==='collab_write_fenton_observation',allowed=creation||evidenced||['edit','submit'].includes(op)?ctx.permissions.contribute&&ctx.permissions.read_own:ctx.permissions.review&&ctx.permissions.read_all;
        if(!allowed)throw coded('forbidden');
        // Server performs the original revision/role checks and returns the original
        // acknowledgement for an identical request that already committed.
        if(recoverableClinicalWrite(item.name)&&!this.#sessionRecovery.matchesItem(scope,lot.id,item))await this.#sessionRecovery.seal(scope,lot.id,item,window.CollaborationObservation.sessionRecoveryItem);
        const durable=recoverableClinicalWrite(item.name)?await this.#prepareDurable(scope,lot.id,item):null;
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        if(item.name==='collab_change_shared_contribution'){
            this.#clinicalRequests.accept(item,await this.#client.rpc('collab_change_shared_contribution_in_lot',{...item.payload,target_lot:lot.id}));
        }else this.#clinicalRequests.accept(item,await this.#client.rpc(item.name,item.payload));
        await this.#ackDurable(scope,lot.id,durable);
        if(recoverableClinicalWrite(item.name))this.#sessionRecovery.clear();
        await this.#refreshConfirmedContribution(lot,creation||evidenced||op==='edit'?'savedContribution':'actionSaved');
    }
    async #writeContribution(row,operation,observation,reason){
        if(operation==='edit')throw coded('invalid_input'); // Content edits require evidenced writes.
        const ctx=await this.#freshContext();
        if(!this.#contributions.includes(row)||!contributionControls(ctx,this.#workspace.scope.accountId,row).includes(operation))throw coded('forbidden');
        const result=await this.#clinicalMutation('collab_change_shared_contribution',{...this.#params(),target_contribution:row.id,operation,expected_revision:row.revision,new_observation:observation,reason},'change:'+row.id);
        if(result.id!==row.id||result.revision!==row.revision+1)throw coded('invalid_response');
        return result;
    }
    async #loadContributionHistory(row,after=0){
        const scope=this.#workspace?.scope,lot=this.#lot;
        this.#preview=null;this.#contributionHistory=null;await this.#freshContext();
        if(!this.#contributions.includes(row)||this.#workspace?.scope!==scope||this.#lot!==lot)throw coded('forbidden');
        const rows=safeContributionHistory(await this.#client.rpc('collab_list_shared_contribution_history',{...this.#params(),target_contribution:row.id,after_revision:after,page_size:PAGE}),after,window.CollaborationObservation.shape);
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId||!this.#contributions.includes(row))throw coded('forbidden');
        this.#contributionHistory={row,after,rows,evidence:null};
    }
    async #loadHistoricalEvidence(h,ev){
        const scope=this.#workspace?.scope,lot=this.#lot;
        if(this.#contributionHistory!==h||!h.rows.includes(ev)||!ev.observation)throw coded('forbidden');
        h.evidence=null;await this.#freshContext();
        const current=()=>this.#contributionHistory===h&&this.#workspace?.scope===scope&&this.#lot===lot&&this.#client.state.phase==='ready'&&this.#client.state.accountId===scope.accountId&&this.#contributions.includes(h.row);
        if(!current())throw coded('forbidden');
        if(ev.observation.growthProfile==='fenton-growth'||ev.observation.growthProfile==='fenton-birthsize'){
            const raw=await this.#client.rpc('collab_read_fenton_result',{...this.#params(),target_lot:lot.id,target_contribution:h.row.id,target_revision:ev.revision});
            if(!current())throw coded('forbidden');
            h.evidence={revision:ev.revision,proof:raw?Object.freeze({serialized:JSON.stringify(raw.result_payload),digest:raw.result_digest,appVersion:'Fenton-API',engineVersion:raw.api_version||'2.1.3.0',referenceFamily:raw.reference_family||'FENTON2025',referenceVersion:raw.reference_version||'Fenton 2025'}):null};
            return;
        }
        const raw=await this.#client.rpc('collab_read_scientific_evidence',{...this.#params(),target_lot:lot.id,target_contribution:h.row.id,target_revision:ev.revision});
        const proof=await window.CollaborationObservation.safeStoredEvidence(raw,ev.observation,ev.revision,ev.actor);
        if(!current())throw coded('forbidden');
        h.evidence={revision:ev.revision,proof};
    }
    async #restoreSessionCreation(){
        const scope=this.#workspace?.scope,lot=this.#lot;
        if(!scope||!lot||this.#clinicalRequests.active||this.#transferWrite.active||!this.#sessionRecovery.matches(scope,lot.id))throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(this.#workspace?.scope!==scope||this.#lot!==lot)throw coded('forbidden');
        const validate=window.CollaborationObservation.sessionRecoveryItem;
        const item=await this.#sessionRecovery.open(scope,lot.id,validate);
        const latest=await this.#freshContext(),review=item.name==='collab_review_personal_transfer';
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId||!this.#sessionRecovery.matchesItem(scope,lot.id,item)||!(review?latest.permissions.review&&latest.permissions.read_all:latest.permissions.contribute&&latest.permissions.read_own))throw coded('forbidden');
        if(['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item.name))this.#transferWrite.restore(scope,lot.id,item,validate);
        else this.#clinicalRequests.restore(scope,lot.id,item,validate);
        this.#editor=null;this.#preview=null;this.#transferPreview=null;this.#transferInbox=null;this.#message='sessionRecoveryLoaded';
    }
    async #sendTransfer(){
        const state=this.#transferPreview;
        if(!state?.plan||this.#transferWrite.active||this.#clinicalRequests.active||this.#sessionRecovery.forAccount(state.scope.accountId)||!await this.#confirm('transferSendConfirm'))return;
        const ctx=await this.#freshContext();
        if(this.#transferPreview!==state||this.#workspace?.scope!==state.scope||this.#lot!==state.lot||!ctx.permissions.contribute||!ctx.permissions.read_own)throw coded('forbidden');
        const payload=await window.CollaborationObservation.transferSubmission(state.scope,state.lot.id,state.plan,crypto.randomUUID());
        if(this.#transferPreview!==state||this.#workspace?.scope!==state.scope||this.#lot!==state.lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==state.scope.accountId)throw coded('forbidden');
        await this.#guardNewDurable(state.scope,state.lot.id);
        if(this.#workspace?.scope!==state.scope||this.#lot!==state.lot||this.#transferPreview!==state)throw coded('forbidden');
        const item=this.#transferWrite.begin(state.scope,state.lot.id,'collab_submit_personal_transfer',payload,state.plan.items.length);
        await this.#dispatchNewQueued(state.scope,state.lot,item,this.#transferWrite);
        await this.#refreshConfirmedContribution(state.lot,'transferSent');
    }
    async #decideTransfer(box,row,ordinals,reason){
        if(this.#transferInbox!==box||box.detail?.row!==row||row.status!=='pending'||row.submitter===box.scope.accountId||this.#transferWrite.active||this.#clinicalRequests.active||this.#sessionRecovery.forAccount(box.scope.accountId))throw coded('forbidden');
        if(!reason.trim()||reason.length>500)throw coded('invalid_input');
        if(!await this.#confirm('transferReviewConfirm'))return;
        const ctx=await this.#freshContext();
        if(this.#transferInbox!==box||this.#workspace?.scope!==box.scope||this.#lot!==box.lot||!ctx.permissions.review||!ctx.permissions.read_all)throw coded('forbidden');
        await this.#guardNewDurable(box.scope,box.lot.id);
        if(this.#workspace?.scope!==box.scope||this.#lot!==box.lot||this.#transferInbox!==box)throw coded('forbidden');
        const item=this.#transferWrite.begin(box.scope,box.lot.id,'collab_review_personal_transfer',{...this.#params(),target_lot:box.lot.id,target_transfer:row.id,accepted_ordinals:[...ordinals].sort((a,b)=>a-b),reason:reason.trim(),request_key:crypto.randomUUID()},row.count);
        await this.#dispatchNewQueued(box.scope,box.lot,item,this.#transferWrite);
        await this.#refreshConfirmedContribution(box.lot,'transferDecided');
    }
    async #retryTransferWrite(){
        const scope=this.#workspace?.scope,lot=this.#lot,item=this.#transferWrite.forScope(scope,lot?.id);
        const ctx=await this.#freshContext(),sending=item.name==='collab_submit_personal_transfer';
        await this.#readQueueStatus(scope,lot.id);
        if(this.#workspace?.scope!==scope||this.#lot!==lot||!(sending?ctx.permissions.contribute&&ctx.permissions.read_own:ctx.permissions.review&&ctx.permissions.read_all))throw coded('forbidden');
        if(!this.#queueAvailable)throw coded('recovery_storage');
        if(this.#queuePending)throw coded('pending_request');
        if(!this.#sessionRecovery.matchesItem(scope,lot.id,item))await this.#sessionRecovery.seal(scope,lot.id,item,window.CollaborationObservation.sessionRecoveryItem);
        const durable=await this.#prepareDurable(scope,lot.id,item);
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        this.#transferWrite.accept(item,await this.#client.rpc(item.name,item.payload));
        await this.#ackDurable(scope,lot.id,durable);
        this.#sessionRecovery.clear();
        // Acknowledgement is independent of subsequent reads. Never resend on refresh.
        this.#transferPreview=null;this.#transferInbox=null;
        await this.#refreshConfirmedContribution(lot,sending?'transferSent':'transferDecided');
    }
    async #loadTransferInbox(after=null){
        const scope=this.#workspace?.scope,lot=this.#lot,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        this.#transferInbox=null;this.#preview=null;this.#contributionHistory=null;
        if(!scope||!lot||this.#editor||this.#transferPreview||this.#clinicalRequests.active||this.#lotRefreshPending)throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(this.#workspace?.scope!==scope||this.#lot!==lot)throw coded('forbidden');
        const rows=safeTransferRows(await this.#client.rpc('collab_list_personal_transfers',{...this.#params(),target_lot:lot.id,after_id:after,page_size:PAGE}),after,scope.accountId,ctx.permissions.review&&ctx.permissions.read_all);
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId)throw coded('forbidden');
        this.#transferInbox={scope,lot,rows,after,detail:null};this.#perf('panel.transfer-inbox-ready',started);
    }
    async #readTransferInbox(row){
        const box=this.#transferInbox,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        if(!box||!box.rows.includes(row))throw coded('forbidden');
        box.detail=null;
        const ctx=await this.#freshContext();
        if(this.#transferInbox!==box||this.#workspace?.scope!==box.scope||this.#lot!==box.lot||!(row.submitter===box.scope.accountId&&ctx.permissions.read_own||ctx.permissions.review&&ctx.permissions.read_all))throw coded('forbidden');
        const params={...this.#params(),target_lot:box.lot.id,target_transfer:row.id};
        const items=safeTransferItems(await this.#client.rpc('collab_read_personal_transfer',params),row,window.CollaborationObservation.shape);
        const receipt=safeTransferReceipt(await this.#client.rpc('collab_personal_transfer_receipt',params),row);
        if(this.#transferInbox!==box||this.#workspace?.scope!==box.scope||this.#lot!==box.lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==box.scope.accountId)throw coded('forbidden');
        box.detail={row,items,receipt};this.#perf('panel.transfer-detail-ready',started);
    }
    #transferInboxView(body){
        const box=this.#transferInbox,ctx=this.#workspaceContext;
        if(!box||box.scope!==this.#workspace?.scope||box.lot!==this.#lot||!ctx?.synthetic){this.#transferInbox=null;return;}
        const actions=this.#el('div','','collab-workspace-toolbar collab-transfer-inbox-actions');body.append(actions);
        this.#button(actions,'transferReturn',()=>{this.#transferInbox=null;this.#render();});
        this.#readButton(actions,'refresh',()=>this.#loadTransferInbox(box.after),{loadingHost:body});
        const groups=this.#el('div','','collab-lot-transfer-grid');body.append(groups);const received=this.#el('section','','collab-lot-transfer-group'),sent=this.#el('section','','collab-lot-transfer-group');groups.append(received,sent);
        for(const [group,key,own] of [[received,'lotReceived',false],[sent,'lotSent',true]]){const h=this.#el('h3',this.#t(key)+' ('+box.rows.filter(r=>(r.submitter===box.scope.accountId)===own).length.toLocaleString(this.#lang)+')');h.append(this.#info('lotTransferScope','info',key));group.append(h);}
        const stateKey={pending:'transferPending',accepted:'transferAccepted',partial:'transferPartial',refused:'transferRefused'};
        for(const row of box.rows){
            const section=this.#el('section','','card');
            section.append(this.#el('strong',this.#t(stateKey[row.status])+' · '+this.#t('transferCount')+' : '+row.count));
            this.#p(section,this.#t('transferSubmitter')+' : '+row.submitter,'hint');
            this.#p(section,this.#timestamp(row.createdAt)+' · '+row.id,'hint');
            this.#p(section,this.#t('transferOriginalUnknown'),'hint');
            const read=this.#readButton(section,'transferRead',()=>this.#readTransferInbox(row),{loadingHost:section});read.classList.add('collab-transfer-request-open');read.dataset.transferId=row.id;read.setAttribute('aria-haspopup','dialog');
            if(box.detail?.row===row){
                const dialog=this.#el('dialog','','collab-transfer-detail-modal');dialog.setAttribute('aria-label',this.#t('transferDetailTitle'));dialog.dataset.transferDetail='true';
                const header=this.#el('div','','collab-transfer-detail-head');header.append(this.#el('h3',this.#t('transferDetailTitle')));dialog.append(header);
                const modalBody=this.#el('div','','collab-transfer-detail-body');dialog.append(modalBody);
                const close=()=>{if(this.#busy||this.#transferInbox!==box||box.detail?.row!==row)return;box.detail=null;this.#hideInfo();dialog.close();dialog.remove();const list=this.#dialog.querySelectorAll('.collab-transfer-request-open');[...list].find(b=>b.dataset.transferId===row.id)?.focus({preventScroll:true});};
                const footer=this.#el('div','','collab-transfer-detail-footer');this.#button(footer,'close',close);dialog.append(footer);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
                body.append(dialog);const {items,receipt}=box.detail;
                if(receipt){
                    this.#p(modalBody,this.#t('transferReceipt'),'notice');
                    this.#p(modalBody,this.#t('transferReviewer')+' : '+receipt.reviewer,'hint');
                    this.#p(modalBody,this.#t('transferReviewReason')+' : '+receipt.reason);
                }
                const reviewing=!receipt&&row.status==='pending'&&row.submitter!==box.scope.accountId&&ctx.permissions.review&&ctx.permissions.read_all;
                const choices=new Map(),draft=box.detail.draft??={selected:new Set(),reason:''};
                for(const item of items){
                    const detail=this.#el('section','','card');
                    const accepted=receipt?.accepted.find(a=>a.ordinal===item.ordinal);
                    detail.append(this.#el('strong',this.#t('visit')+' '+item.ordinal+(receipt?' · '+this.#t(accepted?'transferImportedDraft':'transferRejectedVisit'):'')));
                    if(reviewing){const label=this.#el('label',this.#t('visit')+' '+item.ordinal),check=this.#el('input');check.type='checkbox';check.disabled=this.#busy;check.checked=draft.selected.has(item.ordinal);check.addEventListener('change',()=>{if(check.checked)draft.selected.add(item.ordinal);else draft.selected.delete(item.ordinal);});label.prepend(check);detail.append(label);choices.set(item.ordinal,check);}
                    if(accepted)this.#p(detail,accepted.contribution,'hint');
                    this.#observationValues(detail,item.observation);modalBody.append(detail);
                }
                if(reviewing){
                    this.#p(modalBody,this.#t('transferPick'),'notice');
                    const form=this.#el('form','','collab-form'),reason=this.#field(form,'transferReviewReason','text',draft.reason,true,500);reason.addEventListener('input',()=>{draft.reason=reason.value;});
                    const button=this.#el('button',this.#t('transferReview'),'btn primary');button.type='submit';button.disabled=this.#busy;form.append(button);
                    form.addEventListener('submit',e=>{e.preventDefault();if(this.#busy)return;const accepted=[...choices].filter(([,c])=>c.checked).map(([n])=>n);void this.#run(()=>this.#decideTransfer(box,row,accepted,reason.value));});modalBody.append(form);
                }
            }
            section.classList.add('collab-lot-transfer-row');(row.submitter===box.scope.accountId?sent:received).append(section);
        }
        this.#page(body,box.rows,box.after,a=>this.#loadTransferInbox(a));
    }
    async #openTransferPreview(offset=0){
        const scope=this.#workspace?.scope,lot=this.#lot,started=globalThis.ZScorePerformanceAudit===true?performance.now():null;
        if(!lot||this.#editor||this.#clinicalRequests.active||this.#lotRefreshPending||typeof this.#clinicalUI?.personalSelection!=='function')throw coded('forbidden');
        const ctx=await this.#freshContext();
        if(this.#workspace?.scope!==scope||this.#lot!==lot||!ctx.permissions.contribute||!ctx.permissions.read_own)throw coded('forbidden');
        this.#preview=null;this.#contributionHistory=null;
        const page=this.#clinicalUI.personalSelection(offset);
        this.#transferPreview={scope,lot,page,selected:new Set(),plan:null};this.#perf('panel.personal-selection-ready',started);
    }
    async #prepareTransferPreview(){
        const state=this.#transferPreview;
        if(!state||!state.selected.size||state.plan)throw coded('invalid_input');
        const ctx=await this.#freshContext();
        if(this.#transferPreview!==state||this.#workspace?.scope!==state.scope||this.#lot!==state.lot||!ctx.permissions.contribute||!ctx.permissions.read_own)throw coded('forbidden');
        const plan=await state.page.prepare(state.scope,state.lot.id,[...state.selected].sort((a,b)=>a-b));
        if(this.#transferPreview!==state||this.#workspace?.scope!==state.scope||this.#lot!==state.lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==state.scope.accountId)throw coded('forbidden');
        state.plan=plan;state.selected.clear();
    }
    #personalTransferView(body){
        const state=this.#transferPreview;
        if(!state||state.scope!==this.#workspace?.scope||state.lot!==this.#lot||!this.#workspaceContext?.synthetic||!this.#workspaceContext.permissions.contribute||!this.#workspaceContext.permissions.read_own){
            this.#transferPreview=null;return;
        }
        this.#heading(body,state.plan?'transferPlan':'transferChoose','transferLocal');
        this.#p(body,this.#t('transferSource'),'hint');
        this.#button(body,'transferReturn',()=>{this.#transferPreview=null;this.#render();});
        if(state.plan){
            this.#p(body,this.#t('transferMinimized'),'notice');
            this.#p(body,this.#t('transferSelected')+' : '+state.plan.items.length,'hint');
            this.#p(body,this.#t('transferFingerprint')+' : '+state.plan.fingerprint,'hint');
            state.plan.items.forEach((item,i)=>{
                const section=this.#el('section','','card');
                section.append(this.#el('strong',this.#t('visit')+' '+(i+1)));
                this.#p(section,item.visit_key,'hint');this.#observationValues(section,item.observation);body.append(section);
            });
            this.#button(body,'transferSend',()=>void this.#run(()=>this.#sendTransfer()),true);return;
        }
        if(!state.page.total){this.#p(body,this.#t('transferEmpty'),'hint');return;}
        this.#p(body,this.#t('transferPageHelp'),'hint');
        const count=this.#p(body,this.#t('transferSelected')+' : '+state.selected.size,'hint');
        const list=this.#el('div','','collab-form');
        const confirm=this.#button(body,'transferPreview',()=>void this.#run(()=>this.#prepareTransferPreview()),true);
        confirm.disabled=this.#busy||!state.selected.size;
        for(const row of state.page.rows){
            const label=this.#el('label','','collab-list-row'),check=this.#el('input');check.type='checkbox';check.checked=state.selected.has(row.index);check.disabled=this.#busy;
            const descriptor=[this.#t(row.kind==='single'?'transferFromSingle':'transferFromBatch')+' #'+(row.index+1),row.caseId,row.name,row.date].filter(Boolean).join(' · ');
            const name=this.#el('span',descriptor);name.dir='auto';
            check.addEventListener('change',()=>{
                if(this.#transferPreview!==state||this.#busy)return;
                if(check.checked)state.selected.add(row.index);else state.selected.delete(row.index);
                count.textContent=this.#t('transferSelected')+' : '+state.selected.size;confirm.disabled=!state.selected.size;
            });
            label.append(check,name);list.append(label);
        }
        body.insertBefore(list,confirm);
        this.#p(body,this.#t('transferPage')+' : '+(state.page.offset+1)+'–'+(state.page.offset+state.page.rows.length)+' / '+state.page.total,'hint');
        if(state.page.offset>0)this.#button(body,'transferPrevious',()=>void this.#run(()=>this.#openTransferPreview(Math.max(0,state.page.offset-25)),{quiet:true}));
        if(state.page.offset+state.page.rows.length<state.page.total)this.#button(body,'transferNext',()=>void this.#run(()=>this.#openTransferPreview(state.page.offset+25),{quiet:true}));
    }
    #recoveryForm(parent,opening){
        const form=this.#el('form','','collab-form');
        this.#p(form,this.#t('lotScopeNotice'),'notice collab-lot-scope-notice');form.classList.add('collab-lot-file-form');
        let file=null,confirm=null;
        if(opening){
            const label=this.#el('label',this.#t('recoveryFile')),input=this.#el('input');
            input.type='file';input.id='collab-recovery-file';input.accept='.enc';input.required=true;label.htmlFor=input.id;form.append(label,input);file=input;
        }
        const password=this.#field(form,'recoveryPassword','password','',true,1024,opening?'off':'new-password');
        password.minLength=12;
        if(!opening){confirm=this.#field(form,'recoveryConfirm','password','',true,1024,'new-password');confirm.minLength=12;confirm.addEventListener('input',()=>confirm.setCustomValidity(''));}
        const submit=this.#el('button',this.#t(opening?'recoveryInspect':'recoverySeal'),'btn primary');submit.type='submit';submit.disabled=this.#busy;form.append(submit);
        form.addEventListener('submit',event=>{
            event.preventDefault();if(this.#busy)return;
            if(confirm&&password.value!==confirm.value){confirm.setCustomValidity(this.#t('passwordMismatch'));confirm.reportValidity();return;}
            const secret=password.value,selected=file?.files?.[0];password.value='';if(confirm)confirm.value='';if(file)file.value='';
            void this.#run(()=>opening?this.#restoreClinicalRecovery(selected,secret):this.#saveClinicalRecovery(secret));
        });
        const details=this.#el('details','','collab-lot-recovery-card'),summary=this.#el('summary',this.#t(opening?'recoveryOpen':'recoverySeal')),info=this.#info('recoveryNote','info',opening?'open':'seal');info.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});summary.append(info);details.append(summary,form);parent.append(details);
    }
    async #saveClinicalRecovery(password){
        const scope=this.#workspace?.scope,lot=this.#lot;
        if(!scope||!lot)throw coded('forbidden');
        const pending=this.#transferWrite.active?this.#transferWrite:this.#clinicalRequests;
        const item=pending.forScope(scope,lot.id),review=item.name==='collab_review_personal_transfer';
        const ctx=await this.#freshContext();
        if(this.#workspace?.scope!==scope||this.#lot!==lot||!(review?ctx.permissions.review&&ctx.permissions.read_all:ctx.permissions.contribute&&ctx.permissions.read_own))throw coded('forbidden');
        const file=await window.CollaborationObservation.sealClinicalRecovery(scope,lot.id,item,password);
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId||pending.forScope(scope,lot.id)!==item)throw coded('forbidden');
        const url=URL.createObjectURL(file),a=this.#el('a');a.href=url;a.download='zscore-operation-recovery.zscore-recovery.enc';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        this.#message='recoveryPrepared';
    }
    async #restoreClinicalRecovery(file,password){
        const scope=this.#workspace?.scope,lot=this.#lot;
        if(!scope||!lot||this.#editor||this.#transferPreview||this.#clinicalRequests.active||this.#transferWrite.active||this.#lotRefreshPending||this.#sessionRecovery.forAccount(scope.accountId))throw coded('forbidden');
        await this.#guardNewDurable(scope,lot.id);
        const first=await this.#freshContext();
        if(!(first.permissions.contribute&&first.permissions.read_own||first.permissions.review&&first.permissions.read_all))throw coded('forbidden');
        const item=await window.CollaborationObservation.openClinicalRecovery(scope,lot.id,file,password);
        const current=await this.#freshContext(),review=item.name==='collab_review_personal_transfer';
        if(this.#workspace?.scope!==scope||this.#lot!==lot||this.#client.state.phase!=='ready'||this.#client.state.accountId!==scope.accountId||!(review?current.permissions.review&&current.permissions.read_all:current.permissions.contribute&&current.permissions.read_own))throw coded('forbidden');
        // Import only stages the original operation. A separate explicit retry is required.
        const validate=window.CollaborationObservation.sessionRecoveryItem;
        if(['collab_submit_personal_transfer','collab_review_personal_transfer'].includes(item.name))this.#transferWrite.restore(scope,lot.id,item,validate);
        else this.#clinicalRequests.restore(scope,lot.id,item,validate);
        this.#preview=null;this.#contributionHistory=null;this.#transferInbox=null;this.#message='recoveryLoaded';
    }
    #contributionView(body){
        const lot=this.#lot,ctx=this.#workspaceContext;
        if(!lot||!ctx?.synthetic||this.#workspace?.scope.accountId!==this.#client.state.accountId){this.#clearWorkspace();this.#view='spaces';this.#render();return;}
        body.classList.add('collab-lot-view');
        const head=this.#el('div','','collab-lot-heading');body.append(head);
        const title=this.#heading(head,this.#editor?(this.#editor.row?'edit':'newContribution'):this.#transferInbox?'lotTransfers':'contributions');title.classList.add('collab-contribution-heading');title.append(this.#info('lotSafety','info','contributions'));
        const lotContext=this.#p(body,lot.name,'hint collab-contribution-context');lotContext.dir='auto';
        if(this.#pageHost?.isConnected&&document.getElementById('collaboration-header-account')&&document.getElementById('collaboration-header-context'))lotContext.classList.add('collab-context-in-desktop-header');
        const canRecover=ctx.permissions.contribute&&ctx.permissions.read_own||ctx.permissions.review&&ctx.permissions.read_all;
        if(canRecover&&this.#durablePending&&!this.#editor&&!this.#transferPreview&&!this.#transferInbox)this.#durableForm(body);
        if(this.#durablePending&&!this.#clinicalRequests.active&&!this.#transferWrite.active){
            this.#p(body,this.#t('durablePending'),'notice');
            this.#button(body,'backLots',()=>{this.#clearLot();this.#switch('workspace');});return;
        }
        if(this.#clinicalRequests.active){
            this.#p(body,this.#t('writeUnknown'),'notice');this.#p(body,this.#t('writeMemory'),'hint');
            const pending=this.#clinicalRequests.forScope(this.#workspace.scope,lot.id);
            if(isCreationWrite(pending.name,pending.payload)){
                this.#p(body,this.#t('visit')+' : '+pending.payload.visit_key,'hint');this.#observationValues(body,pending.payload.observation);
                if(ctx.permissions.contribute)this.#recoveryForm(body,false);
            }else if(pending.name==='collab_write_evidenced_observation'){
                this.#observationValues(body,pending.payload.observation);this.#p(body,'SHA-256 : '+pending.payload.evidence_digest,'hint');
                if(ctx.permissions.contribute&&ctx.permissions.read_own)this.#recoveryForm(body,false);
            }
            this.#button(body,'writeRetry',()=>void this.#run(()=>this.#retryClinicalWrite()),true);return;
        }
        if(this.#transferWrite.active){
            this.#p(body,this.#t('transferUnknown'),'notice');
            const item=this.#transferWrite.forScope(this.#workspace.scope,lot.id),p=item.payload;
            this.#p(body,this.#t('transferCount')+' : '+item.count,'hint');
            if(item.name==='collab_submit_personal_transfer'){
                for(const [i,v] of p.items.entries()){this.#p(body,this.#t('visit')+' '+(i+1),'hint');this.#observationValues(body,v.observation);}
            }else{
                this.#p(body,this.#t('sessionTransferReview')+' : '+(p.accepted_ordinals.join(', ')||'0'),'hint');
                this.#p(body,this.#t('transferReviewReason')+' : '+p.reason);
            }
            if(item.name==='collab_review_personal_transfer'?ctx.permissions.review&&ctx.permissions.read_all:ctx.permissions.contribute&&ctx.permissions.read_own)this.#recoveryForm(body,false);
            this.#button(body,'writeRetry',()=>void this.#run(()=>this.#retryTransferWrite()),true);return;
        }
        if(this.#sessionRecovery.forAccount(this.#workspace.scope.accountId)){
            this.#p(body,this.#t(this.#sessionRecovery.matches(this.#workspace.scope,lot.id)?'sessionRecoveryNotice':'sessionRecoveryScope'),'notice');
            if(this.#sessionRecovery.matches(this.#workspace.scope,lot.id)&&(ctx.permissions.contribute&&ctx.permissions.read_own||ctx.permissions.review&&ctx.permissions.read_all))this.#button(body,'sessionRecover',()=>void this.#run(()=>this.#restoreSessionCreation()),true);
            this.#button(body,'sessionRecoveryDiscard',async()=>{if(await this.#confirm('sessionRecoveryConfirm')){this.#sessionRecovery.clear();this.#render();}});
            this.#button(body,'backLots',()=>{this.#clearLot();this.#switch('workspace');});return;
        }
        if(canRecover&&this.#queuePending&&!this.#editor&&!this.#transferPreview&&!this.#transferInbox){
            this.#queueView(body);this.#button(body,'backLots',()=>{this.#clearLot();this.#switch('workspace');});return;
        }
        if(this.#editor){this.#contributionEditor(body);return;}
        if(this.#transferPreview){this.#personalTransferView(body);return;}
        if(this.#transferInbox){this.#transferInboxView(body);return;}
        const toolbar=this.#el('div','','collab-workspace-toolbar collab-contribution-actions');head.append(toolbar);
        this.#button(toolbar,'backLots',()=>{this.#clearLot();this.#switch('workspace');});
        this.#button(toolbar,'refresh',()=>void this.#run(async()=>{
            if(this.#lotRefreshPending)await this.#refreshConfirmedContribution(lot,'savedContribution',false);
            else await this.#loadLot(lot,this.#contributionCursor);
        }));
        if(this.#lotRefreshPending){this.#p(body,this.#t(this.#busy?'writeRefreshing':'writeRefresh'),'notice');return;}
        if(ctx.permissions.contribute&&ctx.permissions.read_own)this.#button(toolbar,'newContribution',()=>this.#newEditor(),true);
        const nav=this.#el('nav','','collab-lot-nav');nav.setAttribute('aria-label',this.#t('contributions'));body.append(nav);
        const overview=this.#el('span',this.#t('lotOverview'),'collab-lot-active');overview.setAttribute('aria-current','page');nav.append(overview);
        this.#readButton(nav,'transferInbox',()=>this.#loadTransferInbox(),{loadingHost:body,serviceTab:true,retainTable:true});
        if(ctx.permissions.contribute&&ctx.permissions.read_own&&this.#clinicalUI?.personalSelection)this.#readButton(nav,'transferPrepare',()=>this.#openTransferPreview(),{loadingHost:body,serviceTab:true,retainTable:true});
        const ribbon=this.#el('div','','collab-lot-ribbon');body.append(ribbon);
        const stat=(label,value)=>{const block=this.#el('div');block.append(this.#el('small',label),this.#el('strong',String(value)));ribbon.append(block);};
        stat(this.#t('lot'),lot.name);stat(this.#t('lotRows'),this.#contributions.length.toLocaleString(this.#lang));
        if(canRecover){stat(this.#t('queueTitle'),this.#t(!this.#queueAvailable?'lotQueueUnavailable':this.#queuePending?'lotQueuePending':this.#queuePassword?'lotQueueReady':'lotQueueLocked'));const recovery=this.#el('div','','collab-lot-recovery-grid');body.append(recovery);this.#queueView(recovery);this.#recoveryForm(recovery,true);}
        const list=this.#el('section','','collab-lot-records');list.append(this.#el('h3',this.#t('contributions')));body.append(list);
        for(const row of this.#contributions){
            const section=this.#el('section','','card'),record=this.#el('div','','collab-lot-record-meta');record.append(this.#el('strong',this.#t(row.status)+' · '+this.#t('revision')+' '+row.revision));
            for(const [k,v] of [['subject',row.subject],['visit',row.visit],['transferCustodian',row.author]]){const cell=this.#el('div');cell.append(this.#el('small',this.#t(k)),this.#el('span',v));record.append(cell);}
            record.append(this.#el('span',this.#timestamp(row.updatedAt)));section.append(record);
            const rowActions=this.#el('div','','collab-workspace-toolbar collab-contribution-row-actions');section.append(rowActions);
            this.#button(rowActions,'showObservation',()=>void this.#run(async()=>{
                this.#preview=null;this.#contributionHistory=null;await this.#freshContext();
                // Read the current row again before showing measurements, even if its revision changed.
                const found=safeContributions(await this.#client.rpc('collab_list_shared_contributions',{...this.#params(),target_lot:lot.id,after_id:this.#contributionCursor,page_size:PAGE}),this.#contributionCursor,window.CollaborationObservation.shape).find(x=>x.id===row.id&&x.revision===row.revision);
                if(!found)throw coded('revision_conflict');
                if(found.observation.growthProfile==='fenton-growth'||found.observation.growthProfile==='fenton-birthsize'){
                    const stored=await this.#client.rpc('collab_read_fenton_result',{...this.#params(),target_lot:lot.id,target_contribution:row.id,target_revision:row.revision});
                    if(!stored||stored.verification!=='client_unverified'||stored.attested_by_server!==false||stored.recalculate_locally!==false)throw coded('invalid_response');
                    this.#preview={id:row.id,observation:found.observation,entry:this.#clinicalUI.fentonResultEntry(found.observation,stored)};
                }else{
                    this.#preview={id:row.id,observation:found.observation,entry:this.#clinicalUI.calculate(found.observation)};
                }
            }));
            this.#button(rowActions,'history',()=>void this.#run(()=>this.#loadContributionHistory(row),{quiet:true}));
            const controls=contributionControls(ctx,this.#workspace.scope.accountId,row);
            if(controls.includes('edit'))this.#button(rowActions,'edit',()=>void this.#run(async()=>{await this.#freshContext();if(!contributionControls(this.#workspaceContext,this.#workspace.scope.accountId,row).includes('edit'))throw coded('forbidden');const current=safeContributions(await this.#client.rpc('collab_list_shared_contributions',{...this.#params(),target_lot:lot.id,after_id:this.#contributionCursor,page_size:PAGE}),this.#contributionCursor,window.CollaborationObservation.shape).find(x=>x.id===row.id&&x.revision===row.revision);if(!current)throw coded('revision_conflict');this.#newEditor(row);}));
            if(controls.includes('submit'))this.#button(rowActions,'submit',async()=>{if(await this.#confirm('checkContribution'))void this.#run(async()=>{await this.#writeContribution(row,'submit',null,null);await this.#refreshConfirmedContribution(lot,'actionSaved');});},true);
            const decisions=controls.filter(k=>!['edit','submit'].includes(k));
            if(decisions.length){
                const form=this.#el('form','','collab-form collab-contribution-decision'),reason=this.#field(form,'reason','text','',true,500);reason.id='collab-reason-'+row.id;form.querySelector('label').htmlFor=reason.id;
                const decisionActions=this.#el('div','','collab-workspace-toolbar collab-contribution-decision-actions');form.append(decisionActions);
                for(const op of decisions)this.#button(decisionActions,op,async()=>{if(reason.reportValidity()&&await this.#confirm('checkContribution'))void this.#run(async()=>{await this.#writeContribution(row,op,null,reason.value.trim());await this.#refreshConfirmedContribution(lot,'actionSaved');});},op==='validate');
                form.addEventListener('submit',event=>event.preventDefault());section.append(form);
            }
            if(this.#preview?.id===row.id)this.#showClinical(section,this.#preview.entry,this.#preview.observation);
            if(this.#contributionHistory?.row===row){
                const h=this.#contributionHistory;this.#p(section,this.#t('historyNotice'),'hint');
                for(const ev of h.rows){
                    const entry=this.#el('details'),summary=this.#el('summary',this.#t('revision')+' '+ev.revision+' · '+this.#t(ev.action));entry.append(summary);
                    this.#p(entry,this.#t('eventActor')+' : '+ev.actor,'hint');this.#p(entry,this.#timestamp(ev.createdAt),'hint');if(ev.reason)this.#p(entry,ev.reason);
                    if(ev.observation)this.#showStoredObservation(entry,ev.observation);
                    if(ev.observation){
                        this.#button(entry,'loadStoredEvidence',()=>void this.#run(()=>this.#loadHistoricalEvidence(h,ev)));
                        if(h.evidence?.revision===ev.revision){
                            entry.open=true;
                            const p=h.evidence.proof;
                            if(!p)this.#p(entry,this.#t('storedEvidenceMissing'),'hint');
                            else{
                                this.#p(entry,this.#t('storedEvidenceUnverified'),'notice');
                                this.#p(entry,p.appVersion+' · '+p.engineVersion+' · '+p.referenceFamily+' · '+p.referenceVersion,'hint');
                                this.#p(entry,'SHA-256 : '+p.digest,'hint');
                                const raw=this.#el('textarea');raw.readOnly=true;raw.rows=5;raw.value=p.serialized;raw.setAttribute('aria-label',this.#t('storedEvidenceRaw'));entry.append(raw);
                            }
                        }
                    }
                    section.append(entry);
                }
                if(h.after)this.#button(section,'first',()=>void this.#run(()=>this.#loadContributionHistory(row,0),{quiet:true}));
                if(h.rows.length===PAGE)this.#button(section,'next',()=>void this.#run(()=>this.#loadContributionHistory(row,h.rows.at(-1).revision),{quiet:true}));
            }
            section.classList.add('collab-lot-record');list.append(section);
        }
        this.#page(list,this.#contributions,this.#contributionCursor,a=>this.#loadLot(lot,a));
    }
    #dateFormat(){
        let pref='auto';try{pref=JSON.parse(localStorage.getItem('zscore-ui-v2')||'{}').dateFormat;}catch{}
        return collaborationDateFormat(this.#lang,pref);
    }
    #dateDisplay(value){return collaborationDateDisplay(value,this.#dateFormat());}
    #timestamp(value,withTime=true){
        let zone='system';try{zone=JSON.parse(localStorage.getItem('zscore-ui-v2')||'{}')?.timeZone??'system';}catch{}
        return collaborationTimestamp(value,this.#lang,this.#dateFormat(),zone,withTime);
    }
    #dateField(form,key,value,suffix){
        const input=this.#field(form,key,'text',this.#dateDisplay(value),true,10),wrap=input.closest('.collab-field'),label=wrap.querySelector('label'),control=input.parentElement;
        input.id='collab-'+suffix;label.htmlFor=input.id;input.dir='ltr';input.inputMode='numeric';const format=this.#dateFormat();
        input.placeholder=format==='dmy'?(this.#lang==='fr'?'JJ/MM/AAAA':'DD/MM/YYYY'):format==='mdy'?'MM/DD/YYYY':'YYYY-MM-DD';input.title=input.placeholder;
        input.dataset.collabDate=format;control.classList.add('collab-date-control');
        const native=this.#el('input','','collab-date-native');native.type='date';native.tabIndex=-1;native.setAttribute('aria-label',this.#t(key));native.value=value;
        const picker=this.#button(control,'workspaceDatePicker',()=>{try{native.value=collaborationDateParse(input.value,format);}catch{native.value='';}try{if(typeof native.showPicker==='function')native.showPicker();else native.focus();}catch{native.focus();}});picker.classList.add('collab-date-picker');picker.replaceChildren(this.#glyph('calendar'));picker.setAttribute('aria-label',this.#t('workspaceDatePicker')+' · '+this.#t(key));picker.title=this.#t('workspaceDatePicker');
        native.addEventListener('change',()=>{if(native.value)input.value=collaborationDateDisplay(native.value,format);input.setCustomValidity('');input.dispatchEvent(new Event('input',{bubbles:true}));});input.addEventListener('input',()=>input.setCustomValidity(''));control.append(native);return input;
    }
    #periodForm(parent,period,onApply,kind='service',extra=null,head=null){
        let panel=null,trigger=null;
        if(head){
            const tools=this.#el('div','','collab-activity-head-actions');head.append(tools);
            const current=this.#el('span',this.#t('activityPeriodLabel')+' : '+this.#dateDisplay(period.from)+' – '+this.#dateDisplay(period.to),'collab-active-period');current.dir='auto';tools.append(current);
            trigger=this.#button(tools,'memberFilterButton',()=>{});trigger.classList.add('collab-activity-filter-trigger');trigger.prepend(this.#glyph('filter'));trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
            panel=this.#el('div','','collab-directory-filter-popover collab-period-filter-popover');panel.id='collab-'+kind+'-period-filter';if(kind==='service-detail'||kind==='service-notifications')panel.classList.add('collab-service-period-filter');if(kind==='service-notifications')panel.classList.add('collab-notification-filters');panel.setAttribute('role','dialog');panel.setAttribute('aria-label',this.#t('activityPeriodLabel'));trigger.setAttribute('aria-controls',panel.id);parent.append(panel);
            const top=this.#el('div','','collab-filter-head');top.append(this.#glyph('calendar'),this.#el('strong',this.#t('activityPeriodLabel')));const close=this.#button(top,'close',()=>this.#closeHistoryMenu(true));close.textContent='×';close.setAttribute('aria-label',this.#t('close'));panel.append(top);
        }
        const form=this.#el('form','','collab-form collab-org-activity-form collab-workspace-period');(panel||parent).append(form);
        const restoreExtra=extra?extra(form):null;
        const from=this.#dateField(form,'activityFrom',period.from,kind+'-activity-from'),to=this.#dateField(form,'activityTo',period.to,kind+'-activity-to');
        const submit=this.#el('button',this.#t('activityApply'),'btn primary');submit.type='submit';form.append(submit);
        const clearValidity=()=>{from.setCustomValidity('');to.setCustomValidity('');};form.addEventListener('input',clearValidity);form.addEventListener('change',clearValidity);
        if(panel){
            const actions=this.#el('div','','collab-filter-actions');submit.before(actions);this.#button(actions,'filterReset',()=>{const p=kind==='service-notifications'?this.#notificationPeriod(7):activityPeriod('week');from.value=this.#dateDisplay(p.from);to.value=this.#dateDisplay(p.to);if(typeof restoreExtra==='function')restoreExtra(true);clearValidity();});actions.append(submit);
            const serviceSelect=form.elements.namedItem('activityServiceChoice'),serviceDefault=serviceSelect?.value;
            trigger.addEventListener('click',()=>{
                if(this.#historyMenu?.menu===panel){this.#closeHistoryMenu(true);return;}if(this.#busy||!trigger.isConnected)return;
                this.#closeHistoryMenu();from.value=this.#dateDisplay(period.from);to.value=this.#dateDisplay(period.to);if(serviceSelect)serviceSelect.value=serviceDefault;if(typeof restoreExtra==='function')restoreExtra(false);clearValidity();
                let layered=false;if(typeof panel.showPopover==='function'){try{panel.setAttribute('popover','auto');panel.showPopover();layered=panel.matches(':popover-open');}catch{}}
                if(!layered){panel.removeAttribute('popover');panel.classList.add('is-fallback-open');}
                this.#historyMenu={menu:panel,trigger,layered};trigger.setAttribute('aria-expanded','true');
                const a=trigger.getBoundingClientRect(),r=panel.getBoundingClientRect(),margin=8,gap=6,vw=document.documentElement.clientWidth,vh=window.innerHeight,x=this.#lang==='ar'?a.left:a.right-r.width,y=a.bottom+gap+r.height<=vh-margin?a.bottom+gap:a.top-gap-r.height;
                panel.style.left=Math.max(margin,Math.min(x,vw-r.width-margin))+'px';panel.style.top=Math.max(margin,Math.min(y,vh-r.height-margin))+'px';from.focus({preventScroll:true});
            });
            panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.#closeHistoryMenu(true);}});
            panel.addEventListener('toggle',()=>{if(this.#historyMenu?.menu===panel&&this.#historyMenu.layered&&!panel.matches(':popover-open'))this.#closeHistoryMenu();});
        }
        form.addEventListener('submit',e=>{e.preventDefault();if(this.#busy||panel&&this.#historyMenu?.menu!==panel)return;let next;try{next={from:collaborationDateParse(from.value,from.dataset.collabDate),to:collaborationDateParse(to.value,to.dataset.collabDate)};activityBounds(next.from,next.to);if(kind==='service-notifications'&&next.to>activityPeriod('day').to)throw coded('invalid_input');}catch{to.setCustomValidity(this.#t('workspaceDateInvalid'));to.reportValidity();return;}if(panel)this.#closeHistoryMenu(true);void this.#run(()=>onApply(next,form),{quiet:true,paneOnly:kind==='org'||kind==='member',workspaceOnly:kind==='service-detail'||kind==='service-notifications',serviceTab:kind==='service-detail'||kind==='service-notifications'});});return form;
    }
    #metrics(parent,metrics){
        const grid=this.#el('dl','','collab-metric-grid');for(const [key,n] of metrics){const cell=this.#el('div','','collab-metric');cell.append(this.#el('dt',this.#t(key)),this.#el('dd',n.toLocaleString(this.#lang)));grid.append(cell);}parent.append(grid);return grid;
    }
    #activityMetrics(r){return [['activityFirst',r.first_submissions],['activityResubmit',r.submissions-r.first_submissions],['activityValidate',r.validations],['activityRefuse',r.refusals],['activityCorrection',r.correction_requests],['activityEligible',r.eligible],['activityZero',r.zero]];}
    #dataTable(parent,keys,rows,groups=null){
        const wrap=this.#el('div','','collab-history-wrap collab-workspace-table-wrap'),table=this.#el('table','','collab-history-table'),head=this.#el('thead'),tr=this.#el('tr');
        if(groups){
            table.classList.add('collab-activity-unified');
            const groupRow=this.#el('tr','','collab-activity-group-row');let index=0;
            for(const [label,size] of groups){const th=this.#el('th',this.#t(label));th.colSpan=size;th.scope='colgroup';th.dataset.group=String(index++);groupRow.append(th);}head.append(groupRow);
        }
        for(const key of keys){const th=this.#el('th',this.#t(key));th.scope='col';tr.append(th);}head.append(tr);table.append(head);
        const body=this.#el('tbody');for(const row of rows){const line=this.#el('tr');for(const [i,value] of row.entries()){const td=this.#el('td');if(groups){td.dataset.label=this.#t(keys[i]);td.dataset.group=i===0?'service':i<=5?'events':i===keys.length-1?'actions':'current';}if(value instanceof Node)td.append(value);else{td.textContent=String(value);td.dir='auto';}line.append(td);}body.append(line);}table.append(body);wrap.append(table);parent.append(wrap);if(!rows.length)this.#p(parent,this.#t('empty'),'hint');
    }
    #localActivityTable(parent,keys,rows,presentation=null){
        const content=this.#el('div','','collab-local-table-page');parent.append(content);
        const size=6;let page=1;let fullHeight=0,fullWidth=0;
        if(presentation)page=Math.min(Math.max(1,presentation.dailyPage??1),Math.max(1,Math.ceil(rows.length/size)));
        const paint=()=>{
            content.replaceChildren();if(presentation)presentation.dailyPage=page;const start=(page-1)*size,visible=rows.slice(start,start+size);this.#dataTable(content,keys,visible);
            const headers=content.querySelectorAll('thead th');for(const [index,key] of [[1,'orgActivityShortFirst'],[5,'orgActivityShortCorrection']]){const th=headers[index];if(th&&keys[index]===key){const words=th.textContent.split(' ');if(words.length>1){th.replaceChildren(this.#el('span',words.slice(0,-1).join(' ')),this.#el('span',words.at(-1)));}}}
            const wrap=content.querySelector('.collab-workspace-table-wrap'),width=content.clientWidth;
            if(wrap&&rows.length>size){
                if(visible.length===size){fullHeight=wrap.getBoundingClientRect().height;fullWidth=width;}
                else if(fullHeight>0&&width>0&&Math.abs(width-fullWidth)<=1){wrap.style.minBlockSize=fullHeight+'px';if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(!wrap.isConnected||Math.abs(content.clientWidth-width)>1){wrap.style.removeProperty('min-block-size');observer.disconnect();}});observer.observe(content);}}
            }
            if(rows.length>size)this.#numberedPage(content,page,rows.length,n=>{if(wrap&&visible.length===size&&content.clientWidth>0){fullHeight=wrap.getBoundingClientRect().height;fullWidth=content.clientWidth;}page=n;paint();},size,true);
        };paint();
    }
    #sectionTitle(parent,key,help){const head=this.#el('div','','collab-workspace-section-title');head.append(this.#el('h3',this.#t(key)));if(help)head.append(this.#info(help));parent.append(head);return head;}
    async #loadMemberActivity(org,period,serviceId=null){
        const account=this.#client.state.accountId,services=this.#servicePageData?.rows??[],service=services.find(s=>s.id===serviceId&&s.role&&!s.archived)??services.find(s=>s.role&&!s.archived);
        const current=()=>this.#org===org&&org.role==='member'&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&this.#servicePageData?.rows===services;
        if(!current()&&this.#servicePageData)throw coded('forbidden');if(this.#org!==org||org.role!=='member')throw coded('forbidden');
        const state={org,account,period:{...period},member:true,serviceId:service?.id??null,report:null};this.#orgActivity=null;
        if(!service){this.#orgActivity=state;return;}
        const scope=window.WorkspaceScope.organization(account,org.id,service.id),params={target_org:org.id,target_service:service.id};
        const args={...params,...activityBounds(period.from,period.to),page_offset:0,page_size:PAGE},opening=await readMemberActivityOpening(this.#client,params,args);
        const ctx=safeWorkspaceContext(opening.context,scope);
        if(!current()||ctx.orgRole!=='member')throw coded('forbidden');
        if(ctx.synthetic&&(ctx.permissions.read_own||ctx.permissions.read_all)){const group=ctx.permissions.read_all&&ctx.serviceRole==='manager';state.report=safeActivity(opening.hasActivity?opening.activity:await this.#client.rpc('collab_service_activity',args),args,account,group);}
        if(!current())throw coded('forbidden');this.#orgActivity=state;
    }
    #memberActivityView(body,org){
        const area=this.#el('section','','card collab-workspace-card');body.append(area);const head=this.#sectionTitle(area,'orgActivity','workspaceActivityMemberInfo');head.classList.add('collab-activity-main-head');
        const a=this.#orgActivity,services=(this.#servicePageData?.rows??[]).filter(s=>s.role&&!s.archived);if(!services.length){this.#p(area,this.#t('workspaceActivityNoServices'),'hint');if(this.#servicePageData?.total)this.#numberedPage(area,this.#servicePageData.page,this.#servicePageData.total,async p=>{await this.#loadServiceDisplay(org,p);await this.#loadMemberActivity(org,a?.period??activityPeriod('week'));},ADMIN_PAGE_SIZE,false,p=>this.#catalogPageRequest(org,p));return;}
        const period=a?.member?a.period:activityPeriod('week');
        this.#periodForm(area,period,(p,f)=>this.#loadMemberActivity(org,p,f.elements.namedItem('activityServiceChoice').value),'member',form=>{const label=this.#el('label',this.#t('workspaceActivityService'),'collab-field'),select=this.#el('select');select.name='activityServiceChoice';for(const service of services){const o=this.#el('option',service.name);o.value=service.id;select.append(o);}select.value=a?.serviceId??services[0].id;label.append(select);form.append(label);form.classList.add('collab-member-activity-period');},head);
        if(this.#servicePageData?.total>ADMIN_PAGE_SIZE)this.#numberedPage(area,this.#servicePageData.page,this.#servicePageData.total,async p=>{await this.#loadServiceDisplay(org,p);await this.#loadMemberActivity(org,period);},ADMIN_PAGE_SIZE,false,p=>this.#catalogPageRequest(org,p));
        if(!a?.report){this.#p(area,this.#t('workspaceActivityNoRights'),'hint');return;}
        this.#sectionTitle(area,a.report.scope==='service'?'activityService':'activitySelf');this.#metrics(area,this.#activityMetrics(a.report));
        const service=services.find(s=>s.id===a.serviceId);if(service)this.#button(area,'workspaceOpen',()=>void this.#run(()=>this.#openWorkspace(org,service),{quiet:true}));
    }
    #organizationActivityRequest(org,period,after){
        const account=this.#client.state.accountId,catalog=this.#services,baseCursor=this.#serviceCursor;
        const params={target_org:org.id,...activityBounds(period.from,period.to),after_id:after,page_size:PAGE};
        const current=()=>this.#org===org&&this.#services===catalog&&this.#serviceCursor===baseCursor&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account&&['owner','admin'].includes(org.role)&&this.#view==='spaces'&&this.#orgPane==='activity'&&this.#dialog===this.#pageDialog&&this.#dialog.open&&!document.hidden&&navigator.onLine!==false;
        const read=async signal=>{
            let page=after===baseCursor?catalog:null,raw;
            if(page){raw=signal?(await this.#client.rpcReadGroup([['collab_organization_management_overview',params]],{signal,leaseOnly:true}))[0]:await this.#client.rpc('collab_organization_management_overview',params);}
            else{const [rows,report]=await this.#client.rpcReadGroup([['collab_service_catalog',{target_org:org.id,after_id:after,page_size:PAGE}],['collab_organization_management_overview',params]],{signal,leaseOnly:!!signal});page=safeRows(rows,'service');raw=report;}
            signal?.throwIfAborted();return {page,result:safeOrganizationOverview(raw,params,account,page)};
        };
        return {key:JSON.stringify(['org-activity',account,org.id,org.role,baseCursor,params]),current,read};
    }
    async #loadOrganizationActivity(org,period,requestedCursor=undefined){
        const old=this.#orgActivity,account=this.#client.state.accountId,catalog=this.#services,baseCursor=this.#serviceCursor;
        const after=requestedCursor===undefined?(old?.org===org?old.after??baseCursor:baseCursor):requestedCursor;
        const current=()=>this.#org===org&&this.#services===catalog&&this.#serviceCursor===baseCursor&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account;
        if(!current()||!['owner','admin'].includes(org.role))throw coded('forbidden');
        const {page,result}=await this.#readNavigation(this.#organizationActivityRequest(org,period,after));
        if(!current())throw coded('forbidden');
        this.#orgActivity={org,page,catalog,after,account,period:{...period},result,detailsOpen:old?.org===org&&old.account===account?old.detailsOpen:undefined,localPage:old?.org===org&&old.account===account&&old.after===after?old.localPage:undefined};
    }
    #activityStatusBar(counts,tones){
        const graph=this.#el('div','','collab-activity-status-track');
        graph.setAttribute('aria-hidden','true');
        for(const p of collaborationStatusSegments(counts)){
            const part=this.#el('span','','collab-activity-status-part');part.dataset.tone=tones[p.index];part.style.flexGrow=String(p.length);graph.append(part);
        }
        return graph;
    }
    #organizationActivityView(body,org){
        const section=this.#el('section','','card collab-org-activity-dashboard');body.append(section);
        const head=this.#sectionTitle(section,'orgActivity','orgActivityScopeHelp');head.classList.add('collab-activity-main-head');
        const a=this.#orgActivity,period=a?.org===org?a.period:activityPeriod('week');
        this.#periodForm(section,period,p=>this.#loadOrganizationActivity(org,p,null),'org',null,head);
        if(!a||a.org!==org||(a.catalog??a.page)!==this.#services||a.account!==this.#client.state.accountId){this.#p(section,this.#t('selectPeriod'),'hint');return;}
        const v=a.result,fmt=n=>n.toLocaleString(this.#lang);head.querySelector('h3').title=this.#t('orgActivityHelp');
        const activity=[['orgActivityShortFirst','first_submissions'],['orgActivityShortResubmit','resubmissions'],['orgActivityShortValidated','validations'],['orgActivityShortRefused','refusals'],['orgActivityShortCorrection','correction_requests']];
        const workload=[['activityNonDraft','contributions'],['managementLots','lots'],['activityServiceSplit','distribution'],['orgActivityShortTransfers','pending_transfers']];
        const states=[['activityReviewPending','submitted'],['managementCorrection','correction'],['managementValidated','validated'],['managementRefused','refused'],['managementArchived','archived']],tones=['info','warning','success','danger','neutral'];
        const number=(m,f)=>f==='resubmissions'?m.submissions-m.first_submissions:m[f];
        const pairs=(m,keys)=>keys.map(([k,f])=>[k,number(m,f)]);
        const metadata=this.#el('section','','collab-activity-context');this.#sectionTitle(metadata,'activityOrgContext');
        const metaGrid=this.#metrics(metadata,[['activityCovered',fmt(v.accessible_services)+' / '+fmt(v.total_services)],['activityContextMembers',v.active_members],['managementInvites',v.pending_invitations]]);metaGrid.classList.add('collab-activity-context-grid');for(const [i,cell] of [...metaGrid.children].entries()){const icon=this.#glyph(['folder','people','mail'][i]);icon.classList.add('collab-activity-context-icon');cell.prepend(icon);}
        metaGrid.firstElementChild.querySelector('dt').append(this.#info('activityCoveredHelp'));
        if(v.metrics){
            const events=this.#metrics(section,pairs(v.metrics,activity));events.classList.add('collab-activity-event-grid');events.setAttribute('aria-label',this.#t('activityPeriodTitle'));
            for(const [i,cell] of [...events.children].entries()){cell.dataset.tone=['info','neutral','success','danger','warning'][i];const icon=this.#glyph(['clipboard','refresh','activity','history','pencil'][i]);icon.classList.add('collab-activity-metric-icon');cell.append(icon);}
            const current=this.#el('div','','collab-activity-current');section.append(current);
            const summaryBox=this.#el('section','','collab-activity-current-summary');current.append(summaryBox);this.#sectionTitle(summaryBox,'activityCurrent');
            const totals=this.#metrics(summaryBox,pairs(v.metrics,workload.filter(([,k])=>['contributions','lots','pending_transfers'].includes(k))));totals.classList.add('collab-activity-current-grid');
            for(const [i,cell] of [...totals.children].entries()){cell.dataset.tone=['success','info','warning'][i];const icon=this.#glyph(['people','folder','history'][i]);icon.classList.add('collab-activity-metric-icon');cell.append(icon);}
            const distribution=this.#el('section','','collab-activity-status-chart');distribution.append(this.#el('h4',this.#t('activityStatusSplit')));current.append(distribution);
            const total=v.metrics.contributions,counts=states.map(([,key])=>v.metrics[key]);
            distribution.append(this.#activityStatusBar(counts,tones));
            const legend=this.#el('ul','','collab-activity-status-legend');distribution.append(legend);
            const percentage=new Intl.NumberFormat(this.#lang,{style:'percent',maximumFractionDigits:1});
            for(const [i,[label,key]] of states.entries()){const n=v.metrics[key],li=this.#el('li'),dot=this.#el('span','','collab-activity-status-dot');dot.dataset.tone=tones[i];dot.setAttribute('aria-hidden','true');li.append(dot,this.#el('span',this.#t(label)),this.#el('strong',fmt(n)+(total?' ('+percentage.format(n/total)+')':'')));legend.append(li);}
            current.append(metadata);
        }else{this.#p(section,this.#t('orgActivityDenied'),'hint');section.append(metadata);}
        const statusDetail=(m,name,id)=>{
            const trigger=this.#el('button','','collab-service-status-detail collab-service-status-trigger');trigger.type='button';
            const title=this.#t('activityStatusSplit')+' · '+name;
            trigger.setAttribute('aria-label',title);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
            trigger.append(this.#activityStatusBar(states.map(([,k])=>m[k]),tones));
            const panel=this.#el('div','','collab-directory-filter-popover collab-service-status-popover');panel.id='collab-service-status-'+id;
            panel.setAttribute('role','dialog');panel.setAttribute('aria-label',title);trigger.setAttribute('aria-controls',panel.id);
            const top=this.#el('div','','collab-service-status-heading'),heading=this.#el('strong',this.#t('activityStatusSplit')),serviceLabel=this.#el('span',name,'collab-service-status-name');serviceLabel.dir='auto';serviceLabel.title=name;top.append(heading,serviceLabel);panel.append(top);panel.tabIndex=-1;
            const list=this.#el('ul','','collab-service-status-values');for(const [i,[label,key]] of states.entries()){const li=this.#el('li'),dot=this.#el('span','','collab-activity-status-dot');dot.dataset.tone=tones[i];dot.setAttribute('aria-hidden','true');const separator=this.#el('span','—','collab-service-status-separator');separator.setAttribute('aria-hidden','true');li.append(dot,this.#el('span',this.#t(label)),separator,this.#el('strong',fmt(m[key])));list.append(li);}panel.append(list);tableHost.append(panel);
            trigger.addEventListener('click',()=>{
                if(this.#historyMenu?.menu===panel){this.#closeHistoryMenu(true);return;}if(this.#busy||!trigger.isConnected||this.#org!==org)return;
                this.#closeHistoryMenu();let layered=false;if(typeof panel.showPopover==='function'){try{panel.setAttribute('popover','auto');panel.showPopover();layered=panel.matches(':popover-open');}catch{}}
                if(!layered){panel.removeAttribute('popover');panel.classList.add('is-fallback-open');}
                this.#historyMenu={menu:panel,trigger,layered};trigger.setAttribute('aria-expanded','true');
                const a=trigger.getBoundingClientRect(),r=panel.getBoundingClientRect(),margin=8,gap=6,vw=document.documentElement.clientWidth,vh=window.innerHeight,x=this.#lang==='ar'?a.left:a.right-r.width,y=a.bottom+gap+r.height<=vh-margin?a.bottom+gap:a.top-gap-r.height;
                panel.style.left=Math.max(margin,Math.min(x,vw-r.width-margin))+'px';panel.style.top=Math.max(margin,Math.min(y,vh-r.height-margin))+'px';panel.focus({preventScroll:true});
            });
            panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.#closeHistoryMenu(true);}});
            trigger.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.#historyMenu?.menu===panel){e.preventDefault();e.stopPropagation();this.#closeHistoryMenu(true);}});
            panel.addEventListener('toggle',()=>{if(this.#historyMenu?.menu===panel&&this.#historyMenu.layered&&!panel.matches(':popover-open'))this.#closeHistoryMenu();});
            return trigger;
        };
        const byService=this.#el('details','','collab-org-activity-services');section.append(byService);byService.open=a.detailsOpen!==false;const tableHead=this.#el('summary',this.#t('activityTableTitle'),'collab-activity-table-head');byService.append(tableHead);
        const tableHost=this.#el('div','','collab-org-activity-table');byService.append(tableHost);
        byService.addEventListener('toggle',()=>{a.detailsOpen=byService.open;if(!byService.open&&this.#historyMenu&&tableHost.contains(this.#historyMenu.menu))this.#closeHistoryMenu();});
        const size=3;let localPage=Math.min(a.localPage??1,Math.max(1,Math.ceil(v.rows.length/size)));
        const paint=()=>{
            if(this.#historyMenu&&tableHost.contains(this.#historyMenu.menu))this.#closeHistoryMenu();
            tableHost.replaceChildren();
            const keys=[...activity,...workload];
            const start=(localPage-1)*size,count=v.rows.length;
            const serviceById=new Map(a.page.map(s=>[s.id,s]));
            const rows=v.rows.slice(start,start+size).map(row=>{const service=serviceById.get(row.service),actions=this.#el('div','','collab-workspace-toolbar');if(row.metrics&&service?.role&&!service.archived)this.#button(actions,'orgActivityShortOpen',()=>void this.#run(async()=>{await this.#openWorkspace(org,service,null,a.period);}));else actions.append(this.#el('span',this.#t('orgActivityShortDenied'),'hint'));return [service.name,...keys.map(([,f])=>row.metrics?(f==='distribution'?statusDetail(row.metrics,service.name,row.service):fmt(number(row.metrics,f))):'—'),actions];});
            this.#dataTable(tableHost,['workspaceActivityService',...keys.map(([k])=>k),'workspaceActions'],rows,[['workspaceActivityService',1],['activityPeriodTitle',activity.length],['activityCurrent',workload.length],['workspaceActions',1]]);
            tableHost.querySelector(':scope > .collab-workspace-table-wrap').dataset.numberedRows='';
            if(count>size)this.#numberedPage(tableHost,localPage,count,n=>{localPage=n;a.localPage=n;paint();},size,true,null,'org-activity-services');
        };
        paint();
        const after=a.after??this.#serviceCursor;if(after||v.rows.length===PAGE&&v.total_services>PAGE){
            const pager=this.#el('div','','collab-workspace-toolbar collab-org-activity-server-page');byService.append(pager);
            const targets=[],add=(label,cursor)=>{const request=()=>this.#organizationActivityRequest(org,a.period,cursor);const button=this.#button(pager,label,()=>void this.#run(()=>this.#loadOrganizationActivity(org,a.period,cursor),{quiet:true,paneOnly:true,navigationRead:true,navigationRequest:request(),loadingHost:tableHost,retainTable:true}));const warm=()=>{if(!button.disabled&&button.isConnected)this.#warmNavigation(request());};button.addEventListener('pointerenter',warm);button.addEventListener('focus',warm);targets.push(request);};
            if(v.rows.length===PAGE&&v.total_services>PAGE)add('orgActivityPageNext',v.rows.at(-1).service);
            if(after)add('orgActivityPageFirst',null);
            if(after&&targets.length===2)pager.prepend(pager.lastElementChild);
            const epoch=this.#aheadEpoch,timer=setTimeout(async()=>{this.#paginationTimers.delete(timer);const current=()=>epoch===this.#aheadEpoch&&!this.#busy&&pager.isConnected&&byService.open&&this.#orgActivity===a&&this.#canSpeculate();for(const request of targets){if(!current())return;await this.#warmScheduledNavigation(request(),current);}},SPECULATION_IDLE_MS);this.#paginationTimers.add(timer);
        }
    }
    async selectNavigationRoot(kind){
        if(!['orgs','inbox'].includes(kind)||this.#client?.state.phase!=='ready'||this.#busy||this.#actionDialog.open||!['spaces','workspace','contributions'].includes(this.#view))return false;
        if(kind==='inbox'){
            if(!await this.#canSwitchOrganization()||this.#busy)return false;
            this.#clearWorkspace();this.#view='spaces';this.#treeInbox=true;this.#myInvitationsOpen=true;this.#message='';this.#render();return true;
        }
        if(this.#treeInbox){this.#treeInbox=false;this.#myInvitationsOpen=false;this.#view='spaces';this.#orgPane='services';}
        this.#orgListCollapsed=false;this.#mobileOrgListCollapsed=false;this.#render();return true;
    }
    async #treeNavigateOrg(key,org,kind=null){
        if(this.#org!==org||this.#busy&&!this.#paneReading||this.#orgLoading||!organizationPanes(org.role).includes(key))return;
        if(key==='members'&&kind==='members'&&(this.#inviteDelivery||this.#inviteAttempt.organization)){this.#notify('pendingInviteGuard','warning',9000);return;}
        if(key==='members'&&kind==='members'&&this.#inviteFormOpen){if(!await this.#confirm('draftUnsaved')||this.#org!==org||this.#busy)return;this.#inviteFormOpen=false;}
        if(this.#workspace||this.#treeInbox){
            if(!await this.#canSwitchOrganization()||this.#busy||this.#org!==org)return;
            this.#clearWorkspace();this.#treeInbox=false;this.#myInvitationsOpen=false;this.#view='spaces';this.#orgPane=key;
            if(key==='members'&&kind)this.#directoryKind=kind;if(key==='history'&&kind)this.#historyKind=kind;
            this.#render();
        }
        if(key==='members'&&kind)this.#directoryKind=kind;if(key==='history'&&kind)this.#historyKind=kind;
        this.#navigateOrgPane(key,org);this.#syncTreeSelection();this.#scheduleAdminFit();
    }
    async #treeOpenService(org,service,trigger){
        if(this.#busy||this.#org!==org||!service.role||service.archived)return;
        if(this.#workspace?.scope.serviceId===service.id){this.#dialog.querySelector('[data-workspace-pane=lots]')?.click();return;}
        if(!await this.#canSwitchOrganization()||this.#busy||this.#org!==org)return;
        void this.#run(()=>this.#openWorkspace(org,service),{quiet:true,trigger});
    }
    #syncTreeSelection(){
        const tree=this.#dialog.querySelector('.collab-org-tree');
        if(tree){
            for(const b of tree.querySelectorAll('[data-org-pane]'))b.setAttribute('aria-pressed',String(!this.#treeInbox&&this.#orgPane===b.dataset.orgPane));
            if(this.#view==='spaces'&&tree.dataset.catalog!==this.#treeCatalogKey()){
                const parent=tree.parentElement;tree.remove();this.#organizationTree(parent,this.#org,false);return this.#syncTreeSelection();
            }
            this.#syncHistoryMenu();
            if(this.#treeInbox)for(const b of tree.querySelectorAll('[data-history-kind],[data-directory-kind]'))b.setAttribute('aria-checked','false');
        }
    }
    #treeCatalogKey(){return JSON.stringify([this.#servicePageData?.page??0,(this.#servicePageData?.rows??[]).map(s=>[s.id,s.name,s.role,s.archived])]);}
    #organizationTree(parent,org,serviceMode){
        const tree=this.#el('nav','','collab-org-tabs collab-org-tree');tree.dataset.catalog=this.#treeCatalogKey();tree.setAttribute('aria-label',this.#t('dashboardOrgNav'));parent.append(tree);
        let serviceNav=null;
        for(const [key,label,glyph] of [['services','services','folder'],['activity','tabActivity','activity'],['members','membersInvitations','people'],['ownership','tabSettings','settings'],['history','tabHistory','history']]){
            if(!organizationPanes(org.role).includes(key))continue;
            if(key==='services'){
                const group=this.#el('div','','collab-tree-group'),head=this.#el('div','','collab-tree-service-heading'),children=this.#el('div','','collab-tree-children collab-tree-services');children.id='collab-tree-services';group.append(head,children);tree.append(group);
                const disclose=this.#button(head,'services',()=>{this.#treeServicesOpen=!this.#treeServicesOpen;children.hidden=!this.#treeServicesOpen;disclose.setAttribute('aria-expanded',String(this.#treeServicesOpen));});disclose.classList.add('collab-tree-disclose');disclose.replaceChildren(this.#glyph('chevron'));disclose.setAttribute('aria-controls',children.id);disclose.setAttribute('aria-expanded',String(this.#treeServicesOpen));children.hidden=!this.#treeServicesOpen;
                const b=this.#button(head,label,()=>void this.#treeNavigateOrg(key,org));b.dataset.orgPane=key;b.prepend(this.#glyph(glyph));head.append(disclose);
                const listed=[...(this.#servicePageData?.rows??[])],active=this.#workspace?.service;if(active&&!listed.some(s=>s.id===active.id))listed.unshift(active);
                for(const s of listed){
                    if(!s.role||s.archived)continue;
                    const item=this.#button(children,'workspaceOpen',()=>void this.#treeOpenService(org,s,item));item.dataset.treeService=s.id;item.classList.add('collab-tree-service');item.replaceChildren(this.#glyph('folder'),this.#el('span',s.name));item.title=s.name;item.setAttribute('aria-expanded',String(serviceMode&&active?.id===s.id));
                    if(serviceMode&&active?.id===s.id){item.classList.add('is-active-service');serviceNav=this.#el('nav','','collab-service-tabs collab-tree-children collab-tree-service-nav');children.append(serviceNav);}
                }
                const catalog=this.#servicePageData;
                if(catalog&&catalog.total>ADMIN_PAGE_SIZE){const pages=this.#el('div','','collab-tree-catalog-pages');children.append(pages);for(const [delta,k] of [[-1,'numberedPrevious'],[1,'numberedNext']]){const request=()=>this.#catalogPageRequest(org,catalog.page+delta);const page=this.#button(pages,k,()=>void this.#run(()=>this.#loadServiceDisplay(org,catalog.page+delta),{quiet:true,serviceTab:serviceMode,navigationRead:true,navigationRequest:request(),retainTable:true,loadingHost:children}));page.textContent=(delta<0)!==(this.#lang==='ar')?'‹':'›';page.disabled=this.#busy||(delta<0?catalog.page<=1:catalog.page*ADMIN_PAGE_SIZE>=catalog.total);const warm=()=>{if(page.isConnected&&!page.disabled)this.#warmNavigation(request());};page.addEventListener('pointerenter',warm);page.addEventListener('focus',warm);}}
            }else{
                const group=this.#el('div','','collab-tree-group');tree.append(group);
                const b=this.#button(group,label,()=>{if(!['members','history'].includes(key))void this.#treeNavigateOrg(key,org);});b.dataset.orgPane=key;
                b.replaceChildren(this.#glyph(glyph),this.#el('span',this.#t(label),'collab-tree-label'));
                if(key==='members'||key==='history')this.#historyMenuControl(b,group,org,key==='members');
            }
        }
        return serviceNav;
    }
    async #checkMyInvitations(after=null){
        this.#pendingInvites=null;
        const account=this.#client.state.accountId;
        if(this.#client.state.phase!=='ready'||!account)throw coded('forbidden');
        const [count,data]=await this.#client.rpcReadGroup([['collab_my_pending_invitation_count',{}],['collab_my_pending_invitation_details',{after_id:after,page_size:PAGE}]]);
        const rows=safeInboxRows(data,after);
        if(this.#client.state.phase!=='ready'||this.#client.state.accountId!==account)throw coded('forbidden');
        if(!Number.isSafeInteger(count)||count<0)throw coded('invalid_response');
        this.#pendingInvites={account,count,rows,cursor:after};
    }
    #spaces(body){
        const serviceMode=['workspace','contributions'].includes(this.#view)&&this.#workspace?.org===this.#org&&this.#workspace?.scope.accountId===this.#client.state.accountId;
        if(!serviceMode&&['workspace','contributions'].includes(this.#view)){this.#clearWorkspace();this.#view='spaces';}
        const dashboardGrid=this.#el('div','','collab-overview-grid collab-split-layout');body.append(dashboardGrid);
        const collapsed=this.#listCollapsed();dashboardGrid.classList.toggle('is-list-collapsed',collapsed);dashboardGrid.classList.toggle('is-inbox-destination',this.#treeInbox);
        const left=this.#el('aside','','collab-list-panel');left.hidden=collapsed;dashboardGrid.append(left);if(this.#treeInbox)left.hidden=true;
        const listToolbar=this.#el('div','','collab-list-toolbar');
        const toggle=this.#button(listToolbar,collapsed?'showOrgList':'hideOrgList',()=>this.#toggleOrgList());toggle.classList.add('collab-list-toggle');toggle.replaceChildren(this.#glyph('panel'),this.#el('span',this.#t(collapsed?'treeExpand':'treeCollapse'),'collab-list-toggle-label'));toggle.setAttribute('aria-label',this.#t(collapsed?'showOrgList':'hideOrgList'));toggle.setAttribute('aria-expanded',String(!collapsed));toggle.setAttribute('aria-controls','collab-organization-list');
        if(collapsed&&this.#org){const selected=this.#el('span','','collab-list-selected');const name=this.#el('strong',this.#org.name);name.dir='auto';selected.append(name,this.#el('small',this.#t(this.#org.role)+' · '+this.#t(this.#org.verification)));toggle.append(selected);dashboardGrid.classList.add('has-selection');}
        const organizations=this.#el('section','','collab-dashboard-section collab-organizations-section');organizations.id='collab-organization-list';organizations.hidden=collapsed;left.append(organizations);
        const listHead=this.#el('div','','collab-list-heading'),h=this.#el('h2',this.#t('orgsAndInvitations')+(this.#loaded?' ('+this.#orgs.length.toLocaleString(this.#lang)+(this.#orgCursor||this.#orgs.length===PAGE?'+':'')+')':''),'collab-list-title');listHead.append(h);organizations.append(listHead);
        if(collapsed)left.append(listToolbar);else listHead.append(listToolbar);
        toggle.title=this.#t(collapsed?'treeExpand':'treeCollapse');toggle.setAttribute('aria-label',toggle.title);
        let serviceNav=null;
        const detailHost=this.#el('div','','collab-detail-host');dashboardGrid.append(detailHost);
        const q=this.#accountQuota;if(q&&Number.isSafeInteger(q.organizations_created)&&Number.isSafeInteger(q.organizations_limit))h.title=this.#t('orgLimit')+': '+q.organizations_created.toLocaleString(this.#lang)+' / '+q.organizations_limit.toLocaleString(this.#lang);
        const orgActions=this.#el('div','','collab-org-actions collab-org-create-actions');
        const refresh=this.#iconButton(listToolbar,'refresh','refresh',async()=>{if(!await this.#canSwitchOrganization())return;refresh.classList.add('is-spinning');void this.#run(async()=>{const id=this.#org?.id;await this.#loadOrgs(this.#orgCursor);const fresh=this.#orgs.find(o=>o.id===id);if(fresh)await this.#loadServices(fresh,null);},{quiet:true});});refresh.classList.add('collab-org-refresh');refresh.hidden=collapsed;listToolbar.prepend(refresh);
        if(accountCanCreateOrganization(this.#accountQuota,this.#org?.role??(this.#orgs.length&&this.#orgs.every(o=>o.role==='member')?'member':null))){const create=this.#iconButton(orgActions,'createOrg','plus',async()=>{if(!await this.#canSwitchOrganization())return;this.#switch('createOrganization');this.#dialog.querySelector('input[name=name]')?.focus();});create.setAttribute('aria-haspopup','dialog');create.classList.add('primary');organizations.append(orgActions);}
        const orgList=this.#el('div','','collab-org-cards');organizations.append(orgList);
        if(!this.#loaded)this.#localLoading(orgList);
        for(const o of this.#orgs){
            const selected=this.#org?.id===o.id,row=this.#el('button','','collab-org-card');row.type='button';row.disabled=this.#busy;row.setAttribute('aria-pressed',String(selected));
            const symbol=this.#el('span',Array.from(o.name.trim())[0]?.toLocaleUpperCase()||'•','collab-org-symbol');symbol.setAttribute('aria-hidden','true');
            const info=this.#el('span','','collab-org-card-info'),name=this.#el('strong',o.name);name.dir='auto';name.title=o.name;info.append(name);
            const details=this.#el('span','','collab-org-meta');details.append(this.#el('span',this.#t(o.role),'collab-role-label'),this.#el('span',this.#t(o.verification),'collab-verification-label'));info.append(details);
            const arrow=this.#glyph('chevron');arrow.classList.add('collab-org-disclose');row.setAttribute('aria-expanded',String(selected&&!this.#treeInbox));row.append(symbol,info,arrow);row.addEventListener('click',async()=>{if(this.#busy||!row.isConnected||!await this.#canSwitchOrganization()||this.#busy||!row.isConnected)return;if(this.#org?.id===o.id&&!this.#treeInbox){this.#closeOrganization();this.#dialog.querySelector('.collab-org-card')?.focus({preventScroll:true});return;}const landingWarm=this.#warmFlight&&matchingLandingWarm(this.#warmTarget,o,this.#client.state.accountId)?this.#warmTarget:null;void this.#run(()=>this.#openOrganization(o),{quiet:true,navigationRead:!!landingWarm,landingWarm});});const wrapper=this.#el('div','','collab-org-card-row');wrapper.append(row);if(o.role==='owner'){const edit=this.#iconButton(wrapper,'renameOrganization','pencil',async()=>{if(this.#busy||!await this.#canSwitchOrganization())return;this.#metadataTarget={account:this.#client.state.accountId,org:o};this.#switch('renameOrganization');});edit.classList.add('collab-org-rename');edit.setAttribute('aria-haspopup','dialog');}orgList.append(wrapper);if(selected)serviceNav=this.#organizationTree(orgList,this.#org,serviceMode);
        }
        if(this.#orgCursor||this.#orgs.length===PAGE)this.#page(organizations,this.#orgs,this.#orgCursor,async a=>await this.#canSwitchOrganization()?this.#loadOrgs(a):undefined);
        if(this.#org){
            const o=this.#org,section=this.#el('section','','collab-dashboard-section collab-org-detail');detailHost.append(section);
            const canManage=['owner','admin'].includes(o.role);
            const title=this.#el('div','','collab-org-detail-heading'),titleText=this.#el('div');
            const orgName=this.#el('h3',o.name);orgName.dir='auto';orgName.title=o.name;const orgToggle=this.#el('button',o.name,'collab-org-heading-toggle');orgToggle.type='button';orgToggle.setAttribute('aria-expanded',String(!collapsed));orgToggle.setAttribute('aria-controls','collab-organization-list');orgToggle.title=this.#t(collapsed?'showOrgList':'hideOrgList');orgToggle.addEventListener('click',()=>this.#toggleOrgList());orgName.replaceChildren(orgToggle);titleText.append(orgName);title.append(titleText,this.#el('span',this.#t(o.role)+' · '+this.#t(o.verification),'collab-context-role'));
            section.append(title);
            if(!organizationPanes(o.role).includes(this.#orgPane))this.#orgPane='services';
            if(this.#treeInbox)section.hidden=true;
            else{
                const pane=this.#el('div','','collab-org-pane');section.append(pane);
                if(serviceMode&&serviceNav)this.#workspaceView(pane,serviceNav);else if(!serviceMode)this.#renderOrgPane(pane,o,canManage);
            }
        }else{const empty=this.#el('section','','collab-dashboard-section collab-empty-state collab-select-empty');empty.append(this.#glyph('folder'),this.#el('strong',this.#t('chooseOrg')));this.#p(empty,this.#t(this.#landingPreview()?'restoringSession':'chooseOrgHelp'),'hint');if(!this.#treeInbox)detailHost.append(empty);}
        if(this.#platform&&!serviceMode&&!this.#treeInbox)this.#button(body,'platform',()=>void this.#run(async()=>{this.#view='platform';await this.#loadAccounts(null);}));
        const invitations=this.#el('section','','collab-dashboard-section collab-my-invitations collab-inbox-pane');
        const inbox=this.#pendingInvites?.account===this.#client.state.accountId?this.#pendingInvites:null,inboxTitle=this.#t('myInvitations')+(inbox?' ('+inbox.count.toLocaleString(this.#lang)+')':'');
        const inviteHead=this.#el('div','','collab-inbox-heading'),inviteHeaderActions=this.#el('div','','collab-inbox-actions');inviteHead.append(this.#el('h3',inboxTitle),inviteHeaderActions);invitations.append(inviteHead);
        const accept=this.#button(inviteHeaderActions,'inviteAccept',()=>{this.#joinTarget=null;this.#switch('joinInvitation');});accept.textContent=this.#t('dashboardInviteCode');
        const inviteActions=this.#el('div','','collab-invitation-content');
        const inviteRefresh=this.#iconButton(inviteHeaderActions,'refresh','refresh',()=>{this.#myInvitationsOpen=true;inviteRefresh.classList.add('is-spinning');void this.#run(()=>this.#checkMyInvitations(),{quiet:true});});
        inviteRefresh.classList.add('collab-invitation-refresh');inviteRefresh.setAttribute('aria-label',this.#t('invitationCheck'));inviteRefresh.title=this.#t('invitationCheck');
        if(inbox){
            
            for(const item of inbox.rows){
                const card=this.#el('div','','collab-received-invitation'),info=this.#el('div','','collab-received-info'),rowActions=this.#el('div','','collab-received-actions'),title=this.#el('strong',item.orgName);title.dir='auto';info.append(title);card.append(info,rowActions);
                this.#p(info,this.#t('inboxInvitedBy')+' : '+(item.inviter||this.#t('inboxUnknownInviter')),'hint');
                this.#p(info,this.#t('memberRoleColumn')+' : '+this.#t(item.orgRole),'hint');
                this.#p(info,this.#t('inviteScope')+' : '+(item.serviceName?item.serviceName+' · '+this.#t(item.serviceRole):this.#t('orgOnly')),'hint');
                this.#p(info,this.#t('expires')+' '+this.#timestamp(item.expiresAt),'hint');
                this.#button(rowActions,'inviteAcceptShort',()=>{if(this.#busy||this.#pendingInvites!==inbox||this.#client.state.accountId!==inbox.account)return;this.#joinTarget={...item,account:inbox.account};this.#switch('joinInvitation');},true);this.#button(rowActions,'declineInvitation',async()=>{if(this.#busy||this.#pendingInvites!==inbox||this.#client.state.accountId!==inbox.account||!await this.#confirm('declineConfirm'))return;void this.#run(async()=>{if(await this.#client.rpc('collab_decline_invitation',{invitation_id:item.id})!==true)throw coded('forbidden');await this.#checkMyInvitations();this.#message='declineDone';});});inviteActions.append(card);
            }
            this.#page(inviteActions,inbox.rows,inbox.cursor,after=>this.#checkMyInvitations(after));
        }else if(this.#landingPreview())this.#p(inviteActions,this.#t('loadingSection'),'hint');else this.#p(inviteActions,this.#t('inboxUnavailable'),'hint');
        invitations.append(inviteActions);if(this.#treeInbox)detailHost.append(invitations);this.#syncTreeSelection();
        const accountOpen=this.#button(this.#dialog.querySelector('.collab-top'),'myAccount',()=>this.#openAccount());accountOpen.classList.add('collab-account-open');
        this.#paintAccountIdentity(accountOpen);accountOpen.setAttribute('aria-haspopup','dialog');
    }
    #renderOrgPane(pane,o,canManage){
        if(!organizationPanes(o.role).includes(this.#orgPane))return;
        if(this.#orgLoading){this.#localLoading(pane);return;}
        if(this.#paneReading&&!this.#paneLoaded(this.#orgPane)){this.#localLoading(pane);return;}
            if(this.#orgPane==='services'){
                const serviceHead=this.#el('div','','collab-service-heading'),serviceTitle=this.#el('div');
                serviceTitle.classList.add('collab-service-title');serviceTitle.append(this.#el('h4',this.#t('services')));const q=this.#quota;if(q&&Number.isSafeInteger(q.services_created)&&Number.isSafeInteger(q.services_limit)){const quota=this.#el('span',q.services_created.toLocaleString(this.#lang)+' / '+q.services_limit.toLocaleString(this.#lang),'collab-service-quota');quota.title=this.#t('svcLimit');serviceTitle.append(quota);}serviceHead.append(serviceTitle);
                if(canManage){const add=this.#button(serviceHead,'dashboardCreateService',async()=>{if(!await this.#canSwitchOrganization())return;this.#switch('createService');this.#dialog.querySelector('input[name=serviceName]')?.focus();},true);add.setAttribute('aria-haspopup','dialog');}
                pane.append(serviceHead);

                const serviceList=this.#el('div','','collab-service-cards');pane.append(serviceList);
                const shown=this.#servicePageData?.rows??[];if(!shown.length){const empty=this.#el('div','','collab-empty-state collab-service-empty');empty.append(this.#glyph('folder'),this.#el('strong',this.#t('dashboardNoService')));if(canManage)this.#p(empty,this.#t('serviceHelp'),'hint');serviceList.append(empty);}
                for(const s of shown){
                    const r=this.#el('div','','collab-service-card'),identity=this.#el('div','','collab-service-identity'),name=this.#el('strong',s.name);r.dataset.status=s.archived?'archived':'active';name.dir='auto';identity.append(name);if(s.description){const desc=this.#el('span',s.description,'collab-service-description hint');desc.dir='auto';identity.append(desc);}const meta=this.#el('div','','collab-service-meta-line');if(s.role)meta.append(this.#el('span',this.#t(s.role),'collab-service-role-label'));if(s.memberCount!==null){const count=this.#el('span','','collab-service-member-count hint');count.append(this.#glyph('people'),this.#el('span',this.#t('serviceMemberCount')+' : '+s.memberCount.toLocaleString(this.#lang)));meta.append(count);}if(s.archived)meta.append(this.#el('span',this.#t('serviceArchived'),'collab-archived-status'));if(meta.childNodes.length)identity.append(meta);r.append(identity);
                    const actions=this.#el('div','','collab-service-actions');r.append(actions);
                    if(canManage){const edit=this.#iconButton(actions,'editServiceMetadata','ellipsis',async()=>{if(this.#busy||!await this.#canSwitchOrganization())return;this.#metadataTarget={account:this.#client.state.accountId,org:o,service:s};this.#switch('editServiceMetadata');});edit.setAttribute('aria-haspopup','dialog');edit.classList.add('collab-service-edit');r.classList.add('has-service-edit');}
                    if(s.role&&!s.archived){const open=this.#el('button',s.name,'collab-service-open collab-service-name-link');open.type='button';open.disabled=this.#busy;open.dir='auto';open.title=this.#t('workspaceOpen')+' : '+s.name;open.setAttribute('aria-label',open.title);open.addEventListener('click',()=>void this.#treeOpenService(o,s,open));name.replaceChildren(open);const access=this.#button(actions,'serviceAccess',()=>void this.#treeOpenService(o,s,access));access.classList.add('collab-service-access');actions.prepend(access);r.classList.add('has-service-access');}
                    serviceList.append(r);
                }
                if(this.#servicePageData)this.#numberedPage(pane,this.#servicePageData.page,this.#servicePageData.total,async a=>await this.#canSwitchOrganization()?this.#loadServiceDisplay(o,a):undefined,ADMIN_PAGE_SIZE,false,p=>this.#catalogPageRequest(o,p));
            }else if(canManage&&this.#orgPane==='activity')this.#organizationActivityView(pane,o);
            else if(o.role==='member'&&this.#orgPane==='activity')this.#memberActivityView(pane,o);
            else if(canManage&&this.#orgPane==='members'){if(this.#directoryKind==='invitations')this.#invitationSection(pane,o);else this.#memberSection(pane,o);}
            else if(canManage&&this.#orgPane==='history')this.#historyView(pane,o);
            else if(canManage&&this.#orgPane==='ownership'){const info=this.#el('section','','collab-org-information'),head=this.#el('div','','collab-org-information-head');head.append(this.#el('h3',this.#t('orgInformation')));this.#iconButton(head,'refresh','refresh',()=>void this.#run(()=>this.#loadOwnership(o),{quiet:true,paneOnly:true}));info.append(head);const identity=this.#el('div','','collab-org-verification-row'),name=this.#el('span',o.name);name.dir='auto';identity.append(name,this.#el('span','·'),this.#el('span',this.#t(o.verification)));if(o.verification==='unverified')identity.append(this.#info('verificationNotAvailable'));info.append(identity);pane.append(info);this.#ownershipSection(pane,o);}
    }
    async #loadAccounts(after){this.#accounts=safeRows(await this.#client.rpc('collab_platform_list_accounts',{after_user:after,page_size:PAGE}),'account');this.#accountCursor=after;this.#target=null;}
    async #loadPlatformOverview(){
        this.#platformOverview=null;
        const account=this.#client.state.accountId;
        const current=()=>this.#platform&&this.#view==='platform'&&this.#client.state.phase==='ready'&&this.#client.state.accountId===account;
        if(!current())throw coded('forbidden');
        const report=safePlatformOverview(await this.#client.rpc('collab_platform_management_overview'),account);
        if(!current()||(await this.#client.rpc('collab_platform_is_admin'))!==true||!current())throw coded('forbidden');
        this.#platformOverview=report;
    }
    #admin(body){
        body.append(this.#el('h3',this.#t('platform')));
        this.#button(body,'platformOverview',()=>void this.#run(()=>this.#loadPlatformOverview(),{quiet:true}));
        const report=this.#platformOverview;
        if(report?.account_id===this.#client.state.accountId){
            const section=this.#el('section','','card');section.append(this.#el('h4',this.#t('platformOverview')));
            this.#p(section,this.#t('platformOverviewHelp'),'hint');
            const keys=['platformAccounts','platformConfirmed','platformOrganizations','platformVerified','platformUnverified','platformSuspended','platformServices','managementInvites','platformOverrides','platformBytes'];
            const dl=this.#el('dl');platformMetricKeys.forEach((k,i)=>dl.append(this.#el('dt',this.#t(keys[i])),this.#el('dd',report[k].toLocaleString(this.#lang))));section.append(dl);body.append(section);
        }
        this.#button(body,'refresh',()=>void this.#run(()=>this.#loadAccounts(this.#accountCursor),{quiet:true}));
        if(!this.#accounts.length)this.#p(body,this.#t('empty'));
        for(const a of this.#accounts){const row=this.#el('div','','collab-list-row');const b=this.#el('button',(a.name||a.id)+' — '+a.created+' / '+a.orgLimit+' · '+a.serviceLimit,'btn');b.type='button';b.disabled=a.id===this.#client.state.accountId;b.addEventListener('click',()=>{this.#target=a;this.#render();});row.append(b);body.append(row);}
        this.#page(body,this.#accounts,this.#accountCursor,a=>this.#loadAccounts(a));
        if(this.#target){const a=this.#target;this.#p(body,a.name||a.id);
            this.#form(body,'saveQuota',[['limitOrgs','number',String(a.orgLimit),false,5],['limitServices','number',String(a.serviceLimit),false,5],['reason','text','',true,500]],async d=>{
                const limit=v=>{if(v==='')return null;const n=Number(v);if(!Number.isInteger(n)||n<1||n>10000)throw coded('invalid_input');return n;};
                await this.#mutate('collab_platform_set_quota',{target:a.id,org_limit:limit(d.limitOrgs),service_limit:limit(d.limitServices),expected_revision:a.revision,reason:d.reason.trim()},'quota:'+a.id);
                this.#message='quotaSaved';await this.#loadAccounts(this.#accountCursor);
            });
        }
        this.#button(body,'back',()=>this.#switch('spaces'));
    }
    #render(){
        this.#closeHistoryMenu();
        const overlay=this.#client.state.phase==='ready'&&this.#pageDialog.open&&this.#pageDialog.classList.contains('collab-page-mode')&&['password','emailChange','mfaSetup','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view);
        this.#hideInfo();
        if(overlay){this.#dialog=this.#actionDialog;this.#accountSecurityOpen=false;const security=this.#desktopTop?.querySelector('.collab-security-more')||this.#pageDialog.querySelector('.collab-security-more');if(security)security.open=false;}
        else{this.#dialog=this.#pageDialog;if(this.#actionDialog.open)this.#actionDialog.close();this.#actionDialog.replaceChildren();this.#clearDesktopHeader();}
        const d=this.#dialog,orgId=this.#org?.id??null,keepScroll=!overlay&&this.#renderedOrg===orgId&&this.#renderedPane===this.#orgPane&&((d.querySelector('.collab-service-tabs')?.dataset.serviceId??null)===((['workspace','contributions'].includes(this.#view)?this.#workspace?.scope.serviceId:null)??null))&&(!this.#workspace||d.querySelector('.collab-service-tabs')?.dataset.workspaceMode===(this.#view==='contributions'?'contributions':this.#backup?'backup':this.#activity?'activity':this.#notifications?'notifications':'lots')),oldDetail=keepScroll?(d.querySelector('.collab-detail-host')?.scrollTop||0):0,oldList=d.querySelector('.collab-list-panel')?.scrollTop||0;d.classList.remove('collab-status-fallback');this.#backdropPointer=false;clearInterval(this.#resendTimer);this.#resendTimer=null;this.#authCaptcha?.dispose();this.#authCaptcha=null;d.replaceChildren();d.lang=this.#lang;d.dir=this.#lang==='ar'?'rtl':'ltr';d.classList.toggle('collab-auth-compact',overlay||this.#client.state.phase!=='ready'||['password','emailChange','mfaSetup','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view));d.classList.toggle('collab-member-wide',this.#client.state.phase==='ready'&&this.#view==='memberEdit');d.classList.toggle('collab-metadata-dialog',this.#client.state.phase==='ready'&&['renameOrganization','editServiceMetadata','createService','joinInvitation','createOrganization'].includes(this.#view));d.classList.toggle('collab-email-change',this.#client.state.phase==='ready'&&this.#view==='emailChange');
        const current=this.#client.state,accountMode=!!this.#accountReturn&&current.phase==='ready'&&ACCOUNT_VIEWS.includes(this.#view),serviceWorkspace=current.phase==='ready'&&['workspace','contributions'].includes(this.#view)&&!!this.#workspace,dashboard=current.phase==='ready'&&(this.#view==='spaces'||serviceWorkspace);
        d.classList.toggle('collab-account-dialog',accountMode);d.classList.toggle('collab-dashboard',dashboard);d.classList.toggle('collab-professional',serviceWorkspace);
        const top=this.#el('div','','dialog-top collab-top');
        const brand=this.#el('div','','collab-brand'),name=this.#el('div');
        const actions=this.#el('div','','collab-header-actions');
        if(dashboard){
            const h=this.#el('h2',this.#t(this.#pageHost?.isConnected?'dashboardAccount':'brandSub'));h.id='collaboration-dialog-title';if(!this.#pageHost?.isConnected){const reopen=this.#el('button',h.textContent,'collab-page-title-toggle');reopen.type='button';reopen.addEventListener('click',()=>{if(this.#listCollapsed())this.#toggleOrgList();});h.replaceChildren(reopen);}
            const identity=this.#el('div','','collab-account-identity');
            identity.append(h);
            const email=this.#client.accountEmail;
            const accountLine=this.#el('div','','collab-account-line');
            if(email){const address=this.#el('span',email,'collab-account-address');address.dir='ltr';accountLine.append(address);}
            if(!this.#pageHost?.isConnected){const roots=this.#el('div','','collab-modal-roots');for(const kind of ['orgs','inbox']){const root=this.#button(roots,kind==='orgs'?'orgs':'myInvitations',()=>void this.selectNavigationRoot(kind));root.dataset.action='collaboration-root';root.dataset.kind=kind;root.setAttribute('aria-pressed',String(kind===(this.#treeInbox?'inbox':'orgs')));}identity.append(roots);}
            {const listOpen=!this.#listCollapsed()&&!this.#treeInbox,listMenu=this.#iconButton(accountLine,listOpen?'closeOrgMenu':'openOrgMenu','menu',()=>this.#toggleOrgList());listMenu.classList.add('collab-mobile-org-menu');listMenu.hidden=this.#treeInbox;listMenu.setAttribute('aria-expanded',String(listOpen));listMenu.setAttribute('aria-controls','collab-organization-list');}
            this.#iconButton(accountLine,'logout','logout',()=>this.#signOutLocal()).classList.add('collab-dashboard-logout');
            identity.append(accountLine);top.append(identity);
            const close=this.#button(actions,'close',async()=>{if(!this.#busy&&!this.#enrollment&&await this.#mayLeaveClinical())d.close();});
            close.textContent='×';close.classList.add('collab-close','collab-dashboard-close');if(this.#pageHost?.isConnected)close.hidden=true;close.setAttribute('aria-label',this.#t('close'));close.title=this.#t('close');top.append(actions);
        }else if(current.phase==='ready'&&this.#view==='memberEdit'&&this.#memberTarget){
            const summary=this.#el('div','','collab-member-header-summary'),title=this.#el('h2',this.#t('manageMember'),'collab-heading');title.id='collaboration-dialog-title';title.tabIndex=-1;
            const pending=this.#el('small',this.#t('batchSelected')+' : '+memberDraftCount(this.#memberTarget).toLocaleString(this.#lang));pending.dataset.memberPending='';pending.setAttribute('aria-live','polite');summary.append(title,pending);
            const m=this.#memberTarget.member,identity=this.#el('div','','collab-member-edit-identity'),memberName=this.#el('strong',m.name||m.id),email=this.#el('small',m.email||(m.id===this.#client.state.accountId?this.#client.accountEmail:null)||this.#t('memberEmailUnavailable')),organization=this.#el('small',this.#t('memberOrganization')+' : '+this.#org.name);memberName.dir='auto';email.dir='ltr';organization.dir='auto';identity.append(memberName,email,organization);top.append(summary,identity);
        }else if(current.phase==='ready'&&['renameOrganization','editServiceMetadata'].includes(this.#view)&&this.#metadataTarget){
            const summary=this.#el('div','','collab-metadata-header'),title=this.#el('h2',this.#t(this.#view));title.id='collaboration-dialog-title';summary.append(title);if(this.#view==='editServiceMetadata'){const context=this.#el('div','','collab-service-header-context'),org=this.#el('small',this.#metadataTarget.org.name,'hint'),status=this.#el('span',this.#t(this.#metadataTarget.service.archived?'serviceArchived':'active'),'collab-service-meta-status');org.dir='auto';context.append(org,status);top.append(summary,context);}else top.append(summary);
        }else if(current.phase==='ready'&&['createService','joinInvitation','createOrganization'].includes(this.#view)){
            const summary=this.#el('div','','collab-metadata-header'),title=this.#el('h2',this.#t(this.#view==='createService'?'dashboardCreateService':this.#view==='createOrganization'?'createOrg':'inviteAccept'));title.id='collaboration-dialog-title';summary.append(title);if(this.#view==='joinInvitation'){summary.classList.add('collab-join-heading');summary.append(this.#info('inviteJoinHelp'));}top.append(summary);if(this.#view==='createService'&&this.#org){const context=this.#el('div','','collab-service-header-context'),org=this.#el('small',this.#org.name,'hint');org.dir='auto';context.append(org);top.append(context);}
        }else if(accountMode){
            const h=this.#el('h2',this.#t('myAccount'));h.id='collaboration-dialog-title';const identity=this.#el('div','','collab-account-summary'),copy=this.#el('div'),profile=this.#profileSnapshot;if(profile?.account===this.#client.state.accountId&&profile.name){const label=this.#el('strong',profile.name);label.dir='auto';copy.append(label);}const email=this.#el('span',this.#client.accountEmail||this.#t('account'),'collab-account-summary-email');email.dir='ltr';copy.append(email);identity.append(copy);top.append(h,identity);
        }else{
            const mark=this.#el('span','Z','brand-mark collab-mark'),h=this.#el('h2','Z-Score Niger');h.id='collaboration-dialog-title';mark.setAttribute('aria-hidden','true');name.append(h,this.#el('small',this.#t('brandSub')));brand.append(mark,name);top.append(brand,actions);
            if(current.phase==='signed_out'){const close=this.#button(actions,'close',()=>d.close());close.textContent='×';close.classList.add('collab-close');close.setAttribute('aria-label',this.#t('close'));close.title=this.#t('close');}
            else if(!this.#enrollment&&!['mfaSetup','password','emailChange','joinInvitation','createOrganization','createService','memberEdit','renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view)&&current.phase!=='recovery'){if(current.aal==='aal2')actions.append(this.#info('ready','lock'));else if(this.#factorsLoaded&&!this.#factors.length)actions.append(this.#info('verifiedNoMfa','lockOff'));this.#iconButton(actions,'logout','logout',()=>this.#signOutLocal());}
        }
        if(overlay){const heading=top.querySelector('#collaboration-dialog-title');if(heading)heading.id='collaboration-action-dialog-title';}
        d.append(top);
        const body=this.#el('div','','dialog-body collab-body');d.append(body);

        const state=this.#client.state;
        this.#sessionRecovery.discardOtherAccount(state.accountId);
        if(state.phase!=='ready'||(this.#workspace&&state.accountId!==this.#workspace.scope.accountId))this.#clearWorkspace();
        if(state.phase!=='ready'||this.#pendingInvites?.account!==state.accountId)this.#pendingInvites=null;if(state.phase!=='ready'||this.#joinTarget?.account!==state.accountId)this.#joinTarget=null;
        if(state.phase!=='ready'||this.#platformOverview?.account_id!==state.accountId)this.#platformOverview=null;
        if(state.phase==='signed_out')this.#signedOut(body);
        else{
            if(state.phase!=='ready')this.#mfa(body,state);
            else if(accountMode&&this.#view==='accountSecurity'){this.#accountTabs(body);this.#accountSecurityView(body);}
            else if(this.#view==='mfaSetup'){if(accountMode)this.#accountTabs(body);if(this.#enrollment)this.#mfa(body,state);else{this.#mfaHeading(body,'mfaIntro');if(this.#busy)this.#localLoading(body);else{this.#button(body,'setup',()=>{this.#view=accountMode?'accountSecurity':'spaces';void this.#run(()=>this.#startOptionalMfa(),{quiet:true});},true);this.#button(body,'cancel',()=>{if(accountMode){this.#view='accountSecurity';this.#render();}else this.#switch('spaces');});}}}
            else if(this.#view==='password'){if(accountMode)this.#accountTabs(body);this.#password(body);}
            else if(this.#view==='emailChange'){if(accountMode)this.#accountTabs(body);this.#emailChangeView(body);}
            else if(this.#view==='joinInvitation')this.#joinInvitation(body);
            else if(this.#view==='createOrganization')this.#createOrganization(body);
            else if(this.#view==='createService')this.#createService(body);
            else if(this.#view==='memberEdit')this.#memberEditor(body);
            else if(this.#view==='mfaManage'){if(accountMode)this.#accountTabs(body);this.#manageMfa(body);}
            else if(['renameOrganization','editServiceMetadata','editProfileName','mfaManage','accountSecurity'].includes(this.#view)){if(accountMode)this.#accountTabs(body);this.#metadataEditor(body);}
            else if(serviceWorkspace)this.#spaces(body);
            else if(this.#view==='platform'&&this.#platform)this.#admin(body);
            else this.#spaces(body);

        }
        if(accountMode){const footer=this.#el('div','','collab-account-footer');this.#button(footer,'close',()=>this.#closeAccount()).classList.add('collab-account-close');d.append(footer);}
        const status=this.#el('p','','collab-operation-progress');status.dataset.collabStatus='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
        this.#syncPageEntry();this.#present();if(!overlay){this.#syncDesktopHeader();this.#renderedOrg=orgId;this.#renderedPane=this.#orgPane;const detail=d.querySelector('.collab-detail-host'),list=d.querySelector('.collab-list-panel');if(detail)detail.scrollTop=oldDetail;if(list)list.scrollTop=oldList;}
        const transferDetail=d.querySelector('.collab-transfer-detail-modal');if(transferDetail?.isConnected&&!transferDetail.open)transferDetail.showModal();
        d.append(status);const landingPreview=this.#landingPreview(),wasLandingPreview=d.hasAttribute('data-landing-preview');d.toggleAttribute('data-landing-preview',landingPreview);if(landingPreview){
            d.setAttribute('aria-busy','true');
            // The verified organization list is visible, but no interaction can compete with the second identity-checked group.
            for(const control of [...d.querySelectorAll('button,input,select,textarea'),...(this.#desktopTop?.querySelectorAll('button,input,select,textarea')||[])])control.disabled=true;
        }else if(wasLandingPreview)d.removeAttribute('aria-busy');
        status.classList.toggle('zs-progress-sr',this.#quietBusy||landingPreview);status.textContent=landingPreview?this.#t('restoringSession'):this.#busy?this.#t(this.#quietBusy?'loadingSection':'busy'):'';
        if(!this.#busy&&!landingPreview&&this.#message){
            const key=this.#message;this.#message='';
            const success=['sent','passwordCodeSent','created','quotaSaved','changed','memberSaved','inviteSent','inviteCreatedCopied','inviteAccepted','inviteRevoked','inviteCopied','ownerOffered','ownerAccepted','ownerCancelled','clinicalSaved','lotCreated','savedContribution','actionSaved','recoveryPrepared','recoveryLoaded','sessionRecoveryLoaded','transferSent','transferDecided','emailChangeSent','emailChangePartial','emailChangeDone','emailChangeCancelled','autoBackupDone','inviteEmailSent','serviceArchiveDone','declineDone','mfaRemoved','v2SafetyReady','backupV2Done','v2Ready','v2Published','v2Abandoned','v2Clean','queueReady','queueQueued','durableDiscarded','durableEnabled'];
            const warning=['writeUnknown','transferUnknown','writeRefresh','writeAccessChanged','transferRefresh','backupV2Cancelled','v2More','inviteEmailUnknown','inviteEmailUnavailable','inviteEmailRate','remote','emailChangeRemote','emailChangeUncertain'];
            this.#notify(key,success.includes(key)?'success':warning.includes(key)?'warning':'error');
        }
        globalThis.ZScoreNotices?.refresh();
    }
}
if(typeof module!=='undefined'&&module.exports)module.exports={matchingLandingWarm,settleLocalStatus,matchingOrgWarm,completeDirectoryPages,frameCoalescer,readMemberActivityOpening,readServiceOpening,paginationWarmOrder,nextLandingCatalog,adminDisplaySize,readAdminDisplayPage,notificationWindow,readAccountLandingMetadata,NavigationReadAhead,ServicePaneMemory,CollaborationAccountPanel,accountPasswordStrength,RequestKeys,safeRows,safeMemberRows,safeMemberDirectory,safeInboxRows,safeServiceCatalogPageRows,safeAssignmentMatrixRows,servicePickerOptions,partitionInvitations,safeNumberedPage,numberedPageLinks,memberDraftChange,memberDraftCount,safeIntegratedAssignmentRows,memberClinicalProjection,memberClinicalEntries,memberClinicalDraftValid,projectedClinicalCeilings,serviceRoleDefaults,applyServiceRoleDefaults,editClinicalPermission,clinicalDraftAgainstBaseline,reconcileClinicalDrafts,safeMembershipHistory,memberEditOptions,canManageServiceAssignments,safeServiceRoster,serviceEditOptions,parseInvitationCode,safeInvitationRows,safeRecentInvitationHistory,InvitationAttempt,canOfferOwnership,safeOwnershipContext,safeOwnershipOffers,clinicalEditable,safeClinicalContext,checkedPermissions,safeWorkspaceContext,safeSharedLots,canReadLots,safeContributions,safeContributionHistory,contributionControls,boundedFetch,confirmedWriteRefresh,PendingClinicalWrite,PendingTransferWrite,SessionCreationRecovery,safeTransferRows,safeTransferItems,safeTransferReceipt,activityPeriod,activityBounds,notificationFromDate,safeActivity,organizationPanes,accountCanCreateOrganization,collaborationDateFormat,collaborationDateDisplay,collaborationDateParse,collaborationTimestamp,collaborationStatusSegments,organizationActivitySummary,safeOrganizationOverview,safePlatformOverview,queueOperationAllowed,verifyQueuedReply,uuidPredecessor,checkQueuedLot};
else window.CollaborationAccountPanel=CollaborationAccountPanel;
})();
