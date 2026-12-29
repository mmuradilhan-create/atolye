-- Uygulamadan hesap silme, atölyeyi devretme ve atölyeyi silme.
--   * Kişi silinince satırı adsız kalır: ödünç kayıtları atölyenindir ve ona bağlıdır.
--   * Dosyayı ve giriş hesabını veritabanı silemez. Silinecekler trash tablosuna yazılır, empty-trash
--     siler; yarıda kalan iş ertesi gece tamamlanır.
--   * profiles ile workshops arasına ikinci bir bağ (yabancı anahtar) konmaz: API hangisini
--     izleyeceğini bilemez, eski sürümler açılmaz. Devir önerisi bu yüzden ayrı tabloda durur.

alter table public.profiles
  add column deleted_at timestamptz,
  add constraint profiles_deleted_is_closed check (deleted_at is null or not active),
  -- Silinen kişinin giriş hesabı gider, adsız satırı kalır.
  drop constraint profiles_id_fkey;
alter table public.workshops add column delete_at timestamptz;
alter table public.app_settings add column functions_url text;

-- Satır silinirken bağlı satırlar aranır; bunlar olmadan büyük atölyenin silinmesi dakikalar sürer.
create index loans_by_checkout on public.loans (checkout_id);
create index checkouts_by_recognition on public.checkouts (recognition_id);

create table public.trash (
  kind text not null check (kind in ('login', 'photo')),
  ref text primary key
);
create table public.workshop_offers (
  workshop_id uuid primary key,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (workshop_id, user_id) references public.profiles (workshop_id, id)
);
-- trash için okuma kuralı bilerek yok: yalnızca sunucu görür.
alter table public.trash enable row level security;
alter table public.workshop_offers enable row level security;
revoke all on public.trash, public.workshop_offers from anon, authenticated;
create policy "sahip ve onerilen okur" on public.workshop_offers for select to authenticated
  using (workshop_id = (select public.my_workshop())
    and (user_id = (select auth.uid()) or (select public.is_admin())));
grant select on public.workshop_offers to authenticated;
grant select on public.trash to service_role;

-- Kaldırılan yabancı anahtarın öteki işi: çalışan kişinin giriş hesabı panelden yanlışlıkla silinemesin.
create function public.keep_member_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = old.id and deleted_at is null) then
    raise exception 'Bu hesap bir atölyede kayıtlı, önce public.delete_person çalışmalı';
  end if;
  return old;
end $$;
create trigger keep_member_login before delete on auth.users
  for each row execute function public.keep_member_login();

-- -------------------------------------------------------------- kişinin silinmesi

-- Çektiği fotoğrafları ve adını siler. Üstünde alet varken adı bekler, en çok 30 gün: kimde olduğu
-- bilinmeyen alet bulunamaz. Her gece yeniden çalışır, bu yüzden yarıda kalması sorun olmaz.
-- Kalan fotoğraflar: aletin şu anki fotoğrafı, son görüldüğü an ve ondan sonrakiler
-- (src/lib/history.ts içindeki isSeen ile aynı). Yenisi çekilince onlar da silinir.
create function public.erase_person(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_person public.profiles;
begin
  select * into v_person from public.profiles
   where id = p_user and deleted_at is not null for update;
  if not found then return; end if;
  if v_person.deleted_at <= now() - interval '30 days' or not exists (
    select 1 from public.loans where user_id = p_user and ended_at is null) then
    update public.profiles set full_name = 'Ayrılan kişi' where id = p_user;
    -- Devralma kaydının notunda aletin eski sahibinin adı yazar; iki satırın saati aynıdır.
    update public.tool_events e set note = 'Ayrılan kişi'
      from public.loans l
     where l.user_id = p_user and l.end_reason = 'transferred'
       and e.tool_id = l.tool_id and e.kind = 'transferred' and e.created_at = l.ended_at;
  end if;

  insert into public.trash (kind, ref)
  with seen as (
    select tool_id, max(id) as id from public.tool_events
     where workshop_id = v_person.workshop_id and photo_path is not null
       and (kind in ('taken', 'transferred')
         or (kind = 'returned' and (note is null or note like 'Takımda%')))
     group by tool_id
  ),
  kept as materialized (
    select photo_path from public.tools
     where workshop_id = v_person.workshop_id and photo_path is not null
       and (status <> 'removed' or finished_at is not null)
    union
    select e.photo_path from public.tool_events e
      join public.tools t on t.id = e.tool_id and t.status <> 'removed'
      left join seen on seen.tool_id = e.tool_id
     where e.workshop_id = v_person.workshop_id and e.photo_path is not null
       and e.id >= coalesce(seen.id, 0)
  )
  select 'photo', o.name from storage.objects o
   where o.bucket_id = 'photos' and o.name like p_user || '/%'
     and not exists (select 1 from kept where photo_path = replace(o.name, '-tam.jpg', '.jpg'))
  on conflict do nothing;
  update public.tool_events set photo_path = null
   where workshop_id = v_person.workshop_id
     and photo_path in (select ref from public.trash where kind = 'photo');
  delete from public.count_photos
   where workshop_id = v_person.workshop_id
     and photo_path in (select ref from public.trash where kind = 'photo');
end $$;

create function public.delete_person(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean;
  v_login auth.users;
begin
  select is_admin into v_admin from public.profiles where id = p_user for update;
  -- Sahibi giden atölyeyi kimse yönetemez; önce devredilir ya da silinir.
  if v_admin then perform public.fail('owner_first'); end if;
  select * into v_login from auth.users where id = p_user;
  delete from public.login_codes where user_id = p_user;
  delete from public.workshop_offers where user_id = p_user;
  -- Kullanılmış davette adı ve e-postası durur.
  delete from public.invites where used_at is not null
    and (email = lower(v_login.email) or code = upper(btrim(v_login.raw_user_meta_data ->> 'invite_code')));
  update public.invites set created_by = null where created_by = p_user;
  update public.profiles
     set deleted_at = now(), active = false, role = 'member',
         full_name = left(full_name, 70) || ' (ayrıldı)'
   where id = p_user and deleted_at is null;
  insert into public.trash (kind, ref) values ('login', p_user::text) on conflict do nothing;
  perform public.erase_person(p_user);
end $$;

-- ---------------------------------------------------------------- atölyenin devri

-- Sahip birini önerir; null öneriyi geri alır, önerilen kişi de böyle reddeder. Öneri 14 gün geçerlidir.
create function public.offer_workshop(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_member();
begin
  if p_user_id is null then
    delete from public.workshop_offers
     where workshop_id = public.my_workshop() and (user_id = v_user or public.is_admin());
    return;
  end if;
  perform public.require_admin();
  if p_user_id = v_user then perform public.fail('cannot_change_self'); end if;
  if not exists (select 1 from public.profiles
                  where id = p_user_id and workshop_id = public.my_workshop() and active) then
    perform public.fail('not_found');
  end if;
  insert into public.workshop_offers (workshop_id, user_id) values (public.my_workshop(), p_user_id)
  on conflict (workshop_id) do update set user_id = excluded.user_id, created_at = now();
end $$;

-- take-over önce bunu sorar: öneri geçmiyorsa ya da e-posta başkasınınsa kişinin girişi değişmesin.
create function public.check_take_over(p_user uuid, p_email text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.workshop_offers
                  where user_id = p_user and created_at > now() - interval '14 days') then
    perform public.fail('offer_gone');
  end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email) and id <> p_user) then
    perform public.fail('email_taken');
  end if;
end $$;

-- Sonra e-postayı ve şifreyi yazıp bunu çağırır. Eski sahip sorumlu kalır.
create function public.accept_workshop(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_workshop uuid;
begin
  delete from public.workshop_offers o using public.profiles p
   where o.user_id = p_user and o.created_at > now() - interval '14 days'
     and p.id = o.user_id and p.active
  returning o.workshop_id into v_workshop;
  if not found then perform public.fail('offer_gone'); end if;
  update public.profiles set is_admin = false where workshop_id = v_workshop and is_admin;
  update public.profiles set is_admin = true, role = 'manager' where id = p_user;
  update public.workshops set delete_at = null where id = v_workshop;
end $$;

-- --------------------------------------------------------------- atölyenin silinmesi

create function public.schedule_workshop_deletion(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  update public.workshops
     set delete_at = case when p_on then coalesce(delete_at, now() + interval '30 days') end
   where id = public.my_workshop();
end $$;

-- Atölyenin her şeyini siler. workshop_id taşıyan yeni bir tablo buraya da eklenmelidir
-- (tests/server.test.ts eksik kalanı söyler).
create function public.drop_workshop(p_workshop uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Fotoğraf klasörünün adı kişinin kimliğidir; kişiler silinince kimin olduğu bulunamaz.
  insert into public.trash (kind, ref)
  select 'photo', o.name from public.profiles p
    join storage.objects o on o.bucket_id = 'photos' and split_part(o.name, '/', 1) = p.id::text
   where p.workshop_id = p_workshop
  union all
  select 'login', u.id::text from public.profiles p join auth.users u on u.id = p.id
   where p.workshop_id = p_workshop
  on conflict do nothing;
  delete from public.invites i using public.profiles p join auth.users u on u.id = p.id
   where p.workshop_id = p_workshop and i.used_at is not null and i.email = lower(u.email);

  delete from public.count_photos where workshop_id = p_workshop;
  delete from public.counts where workshop_id = p_workshop;
  delete from public.count_places where workshop_id = p_workshop;
  delete from public.tool_events where workshop_id = p_workshop;
  delete from public.loans where workshop_id = p_workshop;
  delete from public.checkouts where workshop_id = p_workshop;
  delete from public.recognitions where workshop_id = p_workshop;
  delete from public.tools where workshop_id = p_workshop;
  delete from public.tool_types where workshop_id = p_workshop;
  delete from public.invites where workshop_id = p_workshop;
  delete from public.workshop_offers where workshop_id = p_workshop;
  delete from public.login_codes
   where user_id in (select id from public.profiles where workshop_id = p_workshop);
  delete from public.profiles where workshop_id = p_workshop;
  delete from public.workshops where id = p_workshop;
end $$;

-- Beklemeden silme. Yanlışlıkla olmasın diye atölyenin adı yazılır.
create function public.delete_workshop(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare v_workshop public.workshops;
begin
  select w.* into v_workshop from public.workshops w
    join public.profiles p on p.workshop_id = w.id
   where p.id = p_user and p.is_admin for update of w;
  if not found then perform public.fail('not_admin'); end if;
  if public.fold_text(p_name) <> public.fold_text(v_workshop.name) then
    perform public.fail('name_mismatch');
  end if;
  perform public.drop_workshop(v_workshop.id);
end $$;

-- ------------------------------------------------------------------- her gece

-- Silinen dosya ve hesapları listeden düşer. Giriş sisteminin günlüğünde ad ve e-posta kalır, o da silinir.
create function public.clear_trash(p_refs text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.audit_log_entries
   where payload ->> 'actor_id' = any (p_refs) or payload -> 'traits' ->> 'user_id' = any (p_refs);
  delete from public.trash where ref = any (p_refs);
end $$;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create function public.finish_deletions() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_url text;
begin
  -- Birinde hata çıkarsa ötekiler beklemesin.
  for v_id in select id from public.workshops where delete_at <= now() loop
    begin
      perform public.drop_workshop(v_id);
    exception when others then raise warning 'atölye silinemedi %: %', v_id, sqlerrm;
    end;
  end loop;
  for v_id in select id from public.profiles where deleted_at is not null loop
    begin
      perform public.erase_person(v_id);
    exception when others then raise warning 'kişi silinemedi %: %', v_id, sqlerrm;
    end;
  end loop;
  select functions_url into v_url from public.app_settings;
  if v_url is not null and exists (select 1 from public.trash) then
    -- Kendi süresi 5 saniyedir, çok fotoğrafa yetmez.
    perform net.http_post(url := v_url || '/empty-trash', timeout_milliseconds := 110000);
  end if;
end $$;

-- Türkiye saatiyle 03:17.
select cron.schedule('silmeleri-tamamla', '17 0 * * *', 'select public.finish_deletions()');

revoke all on function public.keep_member_login(), public.erase_person(uuid), public.delete_person(uuid),
  public.offer_workshop(uuid), public.check_take_over(uuid, text), public.accept_workshop(uuid),
  public.schedule_workshop_deletion(boolean),
  public.drop_workshop(uuid), public.delete_workshop(uuid, text), public.clear_trash(text[]),
  public.finish_deletions() from public, anon, authenticated;
grant execute on function public.offer_workshop(uuid), public.schedule_workshop_deletion(boolean)
  to authenticated;
grant execute on function public.delete_person(uuid), public.check_take_over(uuid, text), public.accept_workshop(uuid),
  public.delete_workshop(uuid, text), public.clear_trash(text[]) to service_role;
