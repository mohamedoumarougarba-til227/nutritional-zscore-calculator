# Supabase Auth email configuration — Z-Score Niger

The owner saved the dedicated Brevo SMTP credential. Do not regenerate or expose that credential. Before a controlled test, configure the dedicated project's Auth settings: verified email confirmations, password minimum 12, TOTP, secure email change, no anonymous/phone/social sign-in, exact Site URL https://zscore.tilniger.com/ and exact allowed test redirect (if required), conservative send limits and anti-abuse/CAPTCHA before public rollout. The default 30 emails/hour is shared against Brevo Free capacity; verify the operational quota. Do not change other projects.

The account UI deliberately uses typed six-digit OTPs rather than automatically consumed links. In Authentication > Emails, configure Confirm signup, Reset password and Reauthentication to use the template variable `{{ .Token }}`. These are proposed templates, not applied server settings.

## Confirm signup

Subject: Z-Score Niger | Confirmation / Verification / تأكيد

```html
<h2>Z-Score Niger</h2>
<p>Votre code de confirmation / Your verification code / رمز التأكيد :</p>
<p><strong>{{ .Token }}</strong></p>
<p>Ne partagez pas ce code. / Do not share this code. / لا تشارك هذا الرمز.</p>
<p>Si vous n'êtes pas à l'origine de la demande, ignorez ce message. / If you did not request this, ignore this message. / إذا لم تطلب ذلك، تجاهل هذه الرسالة.</p>
```

## Reset password

Subject: Z-Score Niger | Réinitialisation / Password reset / إعادة تعيين

```html
<h2>Z-Score Niger</h2>
<p>Code de réinitialisation du mot de passe / Password reset code / رمز إعادة تعيين كلمة المرور :</p>
<p><strong>{{ .Token }}</strong></p>
<p>Ne partagez pas ce code. / Do not share this code. / لا تشارك هذا الرمز.</p>
<p>Si vous n'êtes pas à l'origine de la demande, ignorez ce message. / If you did not request this, ignore this message. / إذا لم تطلب ذلك، تجاهل هذه الرسالة.</p>
```

## Reauthentication

Subject: Z-Score Niger | Code de sécurité / Security code / رمز الأمان

```html
<h2>Z-Score Niger</h2>
<p>Code de sécurité / Security code / رمز الأمان :</p>
<p><strong>{{ .Token }}</strong></p>
<p>Ne partagez pas ce code. / Do not share this code. / لا تشارك هذا الرمز.</p>
```

Keep secure email-change templates and settings unchanged until the complete old/new email confirmation flow has been qualified. Do not expose a partial email-change UI. Final language-specific layouts and notifications remain open. Never include patient data or tracking links. Verify delivery from zscore@tilniger.com via a controlled test signup, TOTP challenge, recovery and logout. Use only authorized test inboxes. This configuration requires manual dashboard access; it is not performed by the connector.

Documentation: https://supabase.com/docs/guides/auth/auth-email-templates .
