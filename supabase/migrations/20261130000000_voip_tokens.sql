-- Birebir sesli sohbet için iOS VoIP push anahtarları (PushKit). Gelen arama uygulama kapalıyken de telefon araması
-- gibi çalar (CallKit). Geliştirme derlemeleri Apple'ın test (sandbox) sunucusunu kullanır: anahtarla birlikte tutulur.
-- Gönderimi voice fonksiyonu yapar (APNs, .p8 anahtarıyla).
create table voip_tokens (
  token text primary key check (char_length(token) between 32 and 200),
  user_id uuid not null references profiles on delete cascade,
  sandbox boolean not null default false,
  updated_at timestamptz not null default now()
);
create index on voip_tokens (user_id);
alter table voip_tokens enable row level security;
create policy "kendi VoIP anahtarını yaz" on voip_tokens for insert with check (auth.uid() = user_id);
create policy "kendi VoIP anahtarını güncelle" on voip_tokens for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "kendi VoIP anahtarını sil" on voip_tokens for delete using (auth.uid() = user_id);
create policy "kendi VoIP anahtarını gör" on voip_tokens for select using (auth.uid() = user_id);
