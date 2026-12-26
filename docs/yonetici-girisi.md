# Yönetici hesabında iki adımlı giriş

- **Kural:** `is_admin()` bütün yönetici tablolarının ve fonksiyonlarının tek kapısı. Doğrulama uygulaması kurmuş
  yönetici, o oturumda kodu girmeden (`aal2`) yönetici sayılmaz. Kurmamış yönetici yalnızca şifreyle girebilir.
- **Kurulum:** Ayarlar → Yönetim → İki adımlı giriş. Gösterilen anahtar parola yöneticisinde saklanır.
- **Kod girilince** hesabın kod girilmemiş öteki oturumları kapanır (Supabase davranışı).
- **Şifre / e-posta değiştirmek** de kod girilmiş oturum ister; "şifremi unuttum" bağlantısı tek başına yetmez.
- **Supabase ayarı:** Authentication → Multi-Factor → TOTP açık olmalı. Kapalıysa kurulum ekranı bunu söyler.

## Telefon kaybolursa

1. Saklanan anahtarla kodu yeni telefonda yeniden kur; uygulamada bir şey değişmez.
2. Anahtar da yoksa Supabase panelinde SQL Editor'da (yalnızca proje sahibi yapabilir) doğrulama kaydını sil, sonra
   uygulamadan yeniden kur:

   ```sql
   delete from auth.mfa_factors where user_id = (select id from profiles where username = '<kullanıcı adı>');
   ```
