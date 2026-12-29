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

revoke all on function public.app_requirements() from public, anon, authenticated;
grant execute on function public.app_requirements() to anon, authenticated;
