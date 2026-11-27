-- OpenXBL anahtarı iki türlü gelebilir: uygulama girişinden (app) ya da kullanıcının kendi kişisel API anahtarı (personal).
alter table xbox_tokens add column key_type text not null default 'app' check (key_type in ('app', 'personal'));
