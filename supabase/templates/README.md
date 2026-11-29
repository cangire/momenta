# E-posta şablonları

Supabase barındırılan projelerde şablonlar panelden düzenleniyor (özel SMTP kurulu olmalı):
**Authentication → Emails → Templates**.

| Şablon | Dosya | Konu |
|---|---|---|
| Confirm sign up | `confirm-signup.html` | `Momenta doğrulama kodun: {{ .Token }}` |
| Reset password | `reset-password.html` | `Momenta şifre sıfırlama kodun: {{ .Token }}` |

`{{ .Token }}` doğrulama kodunu, `{{ .ConfirmationURL }}` uygulamayı açan bağlantıyı üretir.
Uygulamadaki kayıt ekranı ikisini de destekliyor (`supabase.auth.verifyOtp({ type: "signup" })`); şifre sıfırlama da
(`type: "recovery"`; bağlantı `auth-callback?type=recovery` → yeni şifre ekranı).

## SMTP (Brevo)

Authentication → Emails → SMTP Settings:

| Alan | Değer |
|---|---|
| Host | `smtp-relay.brevo.com` |
| Port | `587` |
| Username | Brevo → SMTP & API → SMTP sekmesindeki **Login** (`…@smtp-brevo.com`) |
| Password | Aynı sayfada oluşturulan **SMTP key** |
| Sender email | Brevo'da doğrulanmış gönderen adresi |
| Sender name | `Momenta` |
