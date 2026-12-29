-- Uygulama tanımadığımız kişilerin elindeyken iki şey gerekir: çok eski kalan sürümü durdurmak ve
-- telefonda çıkan beklenmeyen hatayı görmek.

-- ------------------------------------------------------- en eski kabul edilen sürüm

-- Karşılaştırılan app.json'daki "version" değeridir. Bir sürüm ancak yenisi mağazada
-- indirilebilir olduktan sonra kapatılmalı, yoksa kişi güncelleyecek bir şey bulamaz.
alter table public.app_settings
  add column min_version text not null default '0'
    check (min_version ~ '^\d{1,4}(\.\d{1,4}){0,2}$'),
  -- Boşsa Android'de `install` fonksiyonu kullanılır. Play'e geçince mağaza sayfası yazılmalı.
  add column android_url text check (android_url ~ '^https://'),
  add column ios_url text check (ios_url ~ '^https://');

create function public.app_requirements() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'min_version', min_version, 'android_url', android_url, 'ios_url', ios_url)
    from public.app_settings
$$;

-- --------------------------------------------------------------------- hata kaydı

-- Kişi, atölye ve alet bilerek yazılmaz. Aynı hata günde tek satırdır, seen sayısı artar.
create table public.app_errors (
  day date not null default current_date,
  fingerprint text not null,
  version text not null,
  platform text not null,
  kind text not null,
  screen text not null,
  message text not null,
  stack text not null,
  -- Hatayı ilk bildiren telefonun Android/iOS sürümü ve modeli.
  os text not null,
  device text not null,
  seen int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, fingerprint)
);
-- Okuma kuralı bilerek yok: tabloyu yalnızca uygulamanın sahibi, Supabase ekranından okur.
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

-- Giriş yapamayan kişinin hatası da görülsün diye oturumsuz çağrılabilir. Dışarıdan
-- doldurulamasın diye yazılar kısaltılır, günde en çok 200 ayrı hata tutulur, 90 gün sonra silinir.
create function public.report_error(p_report jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_errors;
begin
  r.version := left(coalesce(p_report ->> 'version', ''), 20);
  r.platform := left(coalesce(p_report ->> 'platform', ''), 20);
  r.kind := left(coalesce(p_report ->> 'kind', ''), 20);
  r.screen := left(coalesce(p_report ->> 'screen', ''), 80);
  r.message := left(coalesce(p_report ->> 'message', ''), 300);
  r.fingerprint := md5(concat_ws('|', r.version, r.platform, r.kind, r.screen, r.message));
  if r.message = '' then return; end if;

  update public.app_errors set seen = seen + 1, last_at = now()
   where day = current_date and fingerprint = r.fingerprint;
  if found or (select count(*) from public.app_errors where day = current_date) >= 200 then
    return;
  end if;
  delete from public.app_errors where day < current_date - 90;
  insert into public.app_errors
    (fingerprint, version, platform, kind, screen, message, stack, os, device)
  values (r.fingerprint, r.version, r.platform, r.kind, r.screen, r.message,
          left(coalesce(p_report ->> 'stack', ''), 800), left(coalesce(p_report ->> 'os', ''), 20),
          left(coalesce(p_report ->> 'device', ''), 60))
  on conflict (day, fingerprint) do update
    set seen = public.app_errors.seen + 1, last_at = now();
end $$;

revoke all on function public.app_requirements(), public.report_error(jsonb)
  from public, anon, authenticated;
grant execute on function public.app_requirements(), public.report_error(jsonb)
  to anon, authenticated;
