-- Bir atölyede yazan işlemler sıraya girer. Bırakma ile devralma ya da aynı aletleri ters sırayla
-- alan iki kişi birbirini kilitliyor, biri "Beklenmeyen bir sorun" görüyordu; tam o anda alet alan
-- kişinin hesabı da üstünde aletle kapanabiliyordu. Her işlem yetkiyi en başta sorduğu için sıra
-- burada beklenir; bir işlem milisaniyeler sürer, atölyeler birbirini beklemez.

create function public.lock_workshop() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- Yalnız okuyan işlem (Özet) kimseyi bekletmesin.
  if current_setting('transaction_read_only') = 'off' then
    perform pg_advisory_xact_lock(hashtextextended(public.my_workshop()::text, 0));
  end if;
end $$;
revoke all on function public.lock_workshop() from public, anon, authenticated;

-- volatile: yetkiye sıra geldikten sonraki kayda göre bakılsın, beklerken hesap kapanmış olabilir.
create or replace function public.require_member() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.lock_workshop();
  if not public.is_member() then perform public.fail('not_member'); end if;
  return auth.uid();
end $$;

create or replace function public.require_manager() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.lock_workshop();
  if not public.is_manager() then perform public.fail('not_manager'); end if;
  return auth.uid();
end $$;

create or replace function public.require_admin() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.lock_workshop();
  if not public.is_admin() then perform public.fail('not_admin'); end if;
  return auth.uid();
end $$;
