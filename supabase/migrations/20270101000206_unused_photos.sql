-- Hiçbir yerde görünmeyen fotoğraflar: yenisi gelince yerinden kalkan alet fotoğrafı, kaydı
-- tamamlanmamış yükleme ve bunların asılları. Yalnızca listeler; silmek geri alınamaz, Storage
-- üzerinden ayrıca yapılır. 30 gün: telefon yarım kalan kaydı aynı fotoğrafla yeniden gönderebilir.
create function public.unused_photos(p_limit integer default 1000) returns setof text
language plpgsql stable security definer set search_path = '' as $$
declare v_used text;
begin
  -- Adı photo_path ile biten her sütun kullanılmış sayılır; sonradan eklenen tablo burada unutulup
  -- fotoğrafları silinmesin.
  select string_agg(format('select %I as path from public.%I', a.attname, c.relname), ' union all ')
    into v_used
    from pg_attribute a join pg_class c on c.oid = a.attrelid
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and a.attname like '%photo\_path' and not a.attisdropped;
  return query execute format($q$
    select o.name from storage.objects o
     where o.bucket_id = 'photos' and o.created_at < now() - interval '30 days'
       and not exists (select 1 from (%s) u where u.path = replace(o.name, '-tam.jpg', '.jpg'))
     order by o.created_at limit $1$q$, v_used) using p_limit;
end $$;
revoke all on function public.unused_photos(integer) from public, anon, authenticated;
grant execute on function public.unused_photos(integer) to service_role;
