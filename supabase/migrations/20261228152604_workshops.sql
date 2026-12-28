-- Birden çok atölye. Her kişi tek bir atölyeye bağlıdır ve yalnızca onun kayıtlarını görür.
-- Yalıtım iki kattır: işlemler kaydı kendi atölyesinde arar (my_workshop), bileşik yabancı
-- anahtarlar da iki atölyenin kaydının birbirine bağlanmasını veritabanı düzeyinde reddeder.
-- Fonksiyon imzaları değişmedi; eski uygulama sürümleri çalışmayı sürdürür.

create table public.workshops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now()
);

-- ------------------------------------------- mevcut kayıtlar ilk atölyeye geçer

alter table public.profiles add column workshop_id uuid references public.workshops (id);
alter table public.invites drop constraint invites_pkey;
alter table public.invites
  add column id uuid primary key default gen_random_uuid(),
  add column workshop_id uuid references public.workshops (id),
  add column workshop_name text;
alter table public.tool_types add column workshop_id uuid references public.workshops (id);
alter table public.tools add column workshop_id uuid;
alter table public.recognitions add column workshop_id uuid;
alter table public.checkouts add column workshop_id uuid;
alter table public.loans add column workshop_id uuid;
alter table public.tool_events add column workshop_id uuid;

do $$
declare v_workshop uuid;
begin
  if not exists (select 1 from public.profiles) then
    -- Kurulumu yarım kalmış boş proje: ilk sorumlunun daveti kendi atölyesini açsın.
    update public.invites set workshop_name = 'Atölye';
    return;
  end if;
  insert into public.workshops (name) values ('Atölye') returning id into v_workshop;
  update public.profiles set workshop_id = v_workshop;
  update public.invites set workshop_id = v_workshop;
  update public.tool_types set workshop_id = v_workshop;
  update public.tools set workshop_id = v_workshop;
  update public.recognitions set workshop_id = v_workshop;
  update public.checkouts set workshop_id = v_workshop;
  update public.loans set workshop_id = v_workshop;
  update public.tool_events set workshop_id = v_workshop;
end $$;

create function public.my_workshop() returns uuid
language sql stable security definer set search_path = '' as $$
  select workshop_id from public.profiles where id = auth.uid() and active
$$;

-- İşlemler atölyeyi tek tek yazmaz; kayıt, işlemi yapanın atölyesine düşer.
alter table public.profiles alter column workshop_id set not null;
alter table public.tool_types alter column workshop_id set not null,
  alter column workshop_id set default public.my_workshop();
alter table public.tools alter column workshop_id set not null,
  alter column workshop_id set default public.my_workshop();
alter table public.recognitions alter column workshop_id set not null;
alter table public.checkouts alter column workshop_id set not null,
  alter column workshop_id set default public.my_workshop();
alter table public.loans alter column workshop_id set not null,
  alter column workshop_id set default public.my_workshop();
alter table public.tool_events alter column workshop_id set not null,
  alter column workshop_id set default public.my_workshop();

-- --------------------------------------------------- atölyeler arası bağ olmaz

alter table public.profiles add unique (workshop_id, id);
alter table public.tool_types add unique (workshop_id, id);
alter table public.tools add unique (workshop_id, id);
alter table public.checkouts add unique (workshop_id, id);

-- Eskileri kalırsa API iki tablo arasında hangi bağı izleyeceğini bilemez.
alter table public.tools
  drop constraint tools_type_id_fkey,
  add constraint tools_type_id_fkey
    foreign key (workshop_id, type_id) references public.tool_types (workshop_id, id);
alter table public.recognitions
  drop constraint recognitions_user_id_fkey,
  add constraint recognitions_user_id_fkey
    foreign key (workshop_id, user_id) references public.profiles (workshop_id, id);
alter table public.checkouts
  drop constraint checkouts_user_id_fkey,
  add constraint checkouts_user_id_fkey
    foreign key (workshop_id, user_id) references public.profiles (workshop_id, id);
alter table public.loans
  drop constraint loans_checkout_id_fkey,
  drop constraint loans_tool_id_fkey,
  drop constraint loans_user_id_fkey,
  add constraint loans_checkout_id_fkey
    foreign key (workshop_id, checkout_id) references public.checkouts (workshop_id, id),
  add constraint loans_tool_id_fkey
    foreign key (workshop_id, tool_id) references public.tools (workshop_id, id),
  add constraint loans_user_id_fkey
    foreign key (workshop_id, user_id) references public.profiles (workshop_id, id);
alter table public.tool_events
  drop constraint tool_events_tool_id_fkey,
  drop constraint tool_events_actor_id_fkey,
  add constraint tool_events_tool_id_fkey
    foreign key (workshop_id, tool_id) references public.tools (workshop_id, id),
  add constraint tool_events_actor_id_fkey
    foreign key (workshop_id, actor_id) references public.profiles (workshop_id, id);

-- Aynı alet adı ve aynı davetli e-posta başka bir atölyede de olabilir.
drop index public.tool_types_key;
create unique index tool_types_key
  on public.tool_types (workshop_id, public.type_key(name, size));
create unique index profiles_one_admin on public.profiles (workshop_id) where is_admin;
-- Bağlantı koparsa telefon aynı kaydı yeniden gönderir; aynı fotoğrafla ikinci alış yazılmaz.
-- request: ilk gönderilenin özeti, liste bu arada değiştiyse fark edilsin diye.
alter table public.checkouts add column request text;
create unique index checkouts_photo on public.checkouts (photo_path);
create index recognitions_by_workshop on public.recognitions (workshop_id, created_at desc);

-- -------------------------------------------------------------- okuma yetkileri

alter table public.workshops enable row level security;
create policy "kendi atolyesi" on public.workshops for select to authenticated
  using (id = (select public.my_workshop()));

alter policy "ekip okur" on public.profiles
  using (workshop_id = (select public.my_workshop()) or id = (select auth.uid()));
alter policy "ekip okur" on public.tool_types using (workshop_id = (select public.my_workshop()));
alter policy "ekip okur" on public.tools using (workshop_id = (select public.my_workshop()));
alter policy "ekip okur" on public.checkouts using (workshop_id = (select public.my_workshop()));
alter policy "ekip okur" on public.loans using (workshop_id = (select public.my_workshop()));
alter policy "ekip okur" on public.tool_events using (workshop_id = (select public.my_workshop()));
-- Sorumlu davetinin kodunu gören onunla hesap açabilir; onu yalnızca admin görür.
alter policy "sorumlu okur" on public.invites
  using ((select public.is_manager()) and workshop_id = (select public.my_workshop())
    and created_at > now() - interval '14 days'
    and (role = 'member' or (select public.is_admin())));
alter policy "sorumlu okur" on public.recognitions
  using ((select public.is_manager()) and workshop_id = (select public.my_workshop()));

-- Fotoğrafın ilk klasörü çekenin kimliğidir; yalnızca onun atölyesindekiler açabilir.
alter policy "ekip fotografi gorur" on storage.objects
  using (bucket_id = 'photos' and (storage.foldername(name))[1] in (
    select id::text from public.profiles where workshop_id = (select public.my_workshop())));

-- ------------------------------------------------------- atölye açma ve kayıt

-- Uygulamadan atölye açma. Kapalıyken yeni atölye yalnızca buradan davetle açılır (README).
create table public.app_settings (
  id boolean primary key default true check (id),
  signup_open boolean not null default false
);
insert into public.app_settings default values;
alter table public.app_settings enable row level security;

create function public.workshop_signup_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select signup_open from public.app_settings
$$;

-- Atölyesi boş davet yeni bir atölye açar; kodu kullanan onun ilk sorumlusu ve admini olur.
alter table public.invites
  add constraint invites_one_per_email unique nulls not distinct (workshop_id, email),
  add constraint invites_open_workshop
    check (workshop_id is not null
      or (role = 'manager' and length(btrim(coalesce(workshop_name, ''))) between 2 and 80));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_invite public.invites;
begin
  if v_meta ->> 'workshop_name' is not null and public.workshop_signup_open() then
    v_invite.full_name := v_meta ->> 'full_name';
    v_invite.role := 'manager';
    v_invite.workshop_name := v_meta ->> 'workshop_name';
  else
    update public.invites set used_at = now()
     where email = lower(new.email)
       and used_at is null
       and code = upper(btrim(coalesce(v_meta ->> 'invite_code', '')))
       and created_at > now() - interval '14 days'
    returning * into v_invite;
    if not found then perform public.fail('invite_invalid'); end if;
  end if;

  if v_invite.workshop_id is null then
    insert into public.workshops (name) values (btrim(v_invite.workshop_name))
    returning id into v_invite.workshop_id;
  end if;
  insert into public.profiles (id, workshop_id, full_name, role, is_admin)
  values (new.id, v_invite.workshop_id, btrim(v_invite.full_name), v_invite.role,
          v_invite.role = 'manager' and not exists (
            select 1 from public.profiles where workshop_id = v_invite.workshop_id and is_admin));
  return new;
end $$;

create function public.rename_workshop(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 then
    perform public.fail('name_invalid');
  end if;
  update public.workshops set name = btrim(p_name) where id = public.my_workshop();
end $$;

-- -------------------------------------- kişiler: yalnızca kendi atölyesinde

create or replace function public.create_invite(
  p_email text, p_full_name text, p_role public.user_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_manager();
  v_email text := lower(btrim(p_email));
  v_code text := public.new_invite_code();
begin
  if p_role <> 'member' or exists (
    select 1 from public.invites
     where email = v_email and workshop_id = public.my_workshop() and role <> 'member'
       and used_at is null) then
    perform public.require_admin();
  end if;
  if v_email not like '%_@_%._%' then perform public.fail('email_invalid'); end if;
  if length(btrim(p_full_name)) < 2 then perform public.fail('name_invalid'); end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform public.fail('already_member');
  end if;
  insert into public.invites (workshop_id, email, full_name, role, code, created_by)
  values (public.my_workshop(), v_email, btrim(p_full_name), p_role, v_code, v_actor)
  on conflict (workshop_id, email) do update
    set full_name = excluded.full_name, role = excluded.role, code = excluded.code,
        created_by = excluded.created_by, created_at = now(), used_at = null;
  return v_code;
end $$;

create or replace function public.cancel_invite(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  delete from public.invites
   where email = lower(btrim(p_email)) and workshop_id = public.my_workshop() and used_at is null
     and (role = 'member' or public.is_admin());
end $$;

create or replace function public.set_member(
  p_user_id uuid, p_role public.user_role, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.require_admin();
begin
  -- Admin kendini kilitleyip atölyeyi sahipsiz bırakamaz.
  if p_user_id = v_actor then perform public.fail('cannot_change_self'); end if;
  if not p_active and exists (
    select 1 from public.loans
     where user_id = p_user_id and workshop_id = public.my_workshop() and ended_at is null) then
    perform public.fail('member_has_tools');
  end if;
  update public.profiles set role = p_role, active = p_active
   where id = p_user_id and workshop_id = public.my_workshop();
  if not found then perform public.fail('not_found'); end if;
end $$;

-- ------------------------------------------------ al / bırak: kendi atölyesinde

create or replace function public.add_unit(p_type_id uuid, p_photo_path text, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tool uuid;
begin
  -- Tür satırını kilitle: iki kişi aynı anda eklerse numaralar çakışmasın.
  perform 1 from public.tool_types where id = p_type_id and workshop_id = public.my_workshop() for update;
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tools (type_id, unit_no, photo_path, created_by)
  select p_type_id, coalesce(max(unit_no), 0) + 1, p_photo_path, p_actor
    from public.tools where type_id = p_type_id
  returning id into v_tool;
  insert into public.tool_events (tool_id, actor_id, kind, photo_path)
  values (v_tool, p_actor, 'added', p_photo_path);
  return v_tool;
end $$;

create or replace function public.take_tools(
  p_photo_path text, p_due_at timestamptz, p_items jsonb, p_recognition_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_workshop uuid := public.my_workshop();
  v_checkout uuid;
  v_item jsonb;
  v_kind text;
  v_photo text;
  v_type uuid;
  v_tool uuid;
  v_old public.loans;
  v_size text;
  v_request text := md5(concat(p_due_at, p_items));
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 50
     or length(p_items::text) > 100000 then
    perform public.fail('items_invalid');
  end if;
  perform public.check_photo(p_photo_path, v_user);

  insert into public.checkouts (user_id, photo_path, request)
  values (v_user, p_photo_path, v_request)
  on conflict (photo_path) do nothing returning id into v_checkout;
  if v_checkout is null then
    -- Önceki denemenin cevabı telefona ulaşmamış; kayıt tamam.
    select id into v_checkout from public.checkouts
     where photo_path = p_photo_path and request = v_request;
    if not found then perform public.fail('already_saved'); end if;
    return v_checkout;
  end if;

  update public.recognitions set confirmed = p_items
   where id = p_recognition_id and user_id = v_user and confirmed is null;
  if found then
    update public.checkouts set recognition_id = p_recognition_id where id = v_checkout;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := v_item ->> 'kind';
    v_photo := v_item ->> 'photo_path';
    v_old := null;
    if v_photo is not null then perform public.check_photo(v_photo, v_user); end if;

    if v_kind = 'existing' then
      select id into v_tool from public.tools
       where type_id = (v_item ->> 'type_id')::uuid and workshop_id = v_workshop
         and status = 'available'
       order by unit_no limit 1 for update skip locked;
      if not found then
        perform public.fail('none_available',
          (select name from public.tool_types
            where id = (v_item ->> 'type_id')::uuid and workshop_id = v_workshop));
      end if;

    elsif v_kind = 'new_unit' then
      v_tool := public.add_unit((v_item ->> 'type_id')::uuid, v_photo, v_user);

    elsif v_kind = 'new_type' then
      v_size := nullif(btrim(coalesce(v_item ->> 'size', '')), '');
      if length(btrim(coalesce(v_item ->> 'name', ''))) not between 2 and 80
         or length(v_size) > 40 then
        perform public.fail('name_invalid');
      end if;
      -- Bütün liste her tanımada Claude'a gider; biri onu sınırsız büyütemesin.
      if (select count(*) from public.tool_types where workshop_id = v_workshop) >= 1000 then
        perform public.fail('list_full');
      end if;
      insert into public.tool_types (name, size, category, created_by)
      values (btrim(v_item ->> 'name'), v_size,
              coalesce(nullif(btrim(coalesce(v_item ->> 'category', '')), ''), 'Diğer'), v_user)
      on conflict (workshop_id, public.type_key(name, size)) do update set name = public.tool_types.name
      returning id into v_type;
      v_tool := public.add_unit(v_type, v_photo, v_user);

    elsif v_kind = 'transfer' then
      select id into v_tool from public.tools
       where id = (v_item ->> 'tool_id')::uuid and workshop_id = v_workshop
         and status <> 'removed' for update;
      if not found then perform public.fail('type_gone'); end if;
      update public.loans set ended_at = now(), end_reason = 'transferred'
       where tool_id = v_tool and ended_at is null returning * into v_old;
      if v_old.user_id = v_user then perform public.fail('already_yours'); end if;

    else
      perform public.fail('items_invalid');
    end if;

    insert into public.loans (checkout_id, tool_id, user_id, due_at)
    values (v_checkout, v_tool, v_user, p_due_at);
    update public.tools set status = 'out', photo_path = coalesce(v_photo, photo_path)
     where id = v_tool;
    insert into public.tool_events (tool_id, actor_id, kind, due_at, photo_path, note)
    values (v_tool, v_user,
            case when v_old.id is null then 'taken' else 'transferred' end,
            p_due_at, coalesce(v_photo, p_photo_path),
            (select full_name from public.profiles where id = v_old.user_id));
  end loop;
  return v_checkout;
end $$;

create or replace function public.return_tools(
  p_loan_ids uuid[], p_photo_path text, p_check_id uuid default null,
  p_crops jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_loan public.loans;
  v_count integer := 0;
  v_check jsonb;
  v_note text;
  v_crop text;
begin
  if coalesce(cardinality(p_loan_ids), 0) = 0 then perform public.fail('items_invalid'); end if;
  perform public.check_photo(p_photo_path, v_user);
  -- Telefonun söylediği kontrolden sonra bir tane daha yapıldıysa o geçerlidir; işine gelen seçilemez.
  select r.result into v_check from public.recognitions r
   where r.user_id = v_user and r.kind = 'return' and r.result is not null
     and r.created_at >= (select c.created_at from public.recognitions c
                           where c.id = p_check_id and c.user_id = v_user and c.kind = 'return')
   order by r.created_at desc limit 1;
  for v_loan in
    select * from public.loans
     where id = any (p_loan_ids) and workshop_id = public.my_workshop() and ended_at is null
       and (user_id = v_user or public.is_manager())
     order by tool_id for update
  loop
    update public.loans
       set ended_at = now(), end_reason = 'returned', return_photo_path = p_photo_path
     where id = v_loan.id;
    v_crop := p_crops ->> v_loan.id::text;
    if v_crop is not null then perform public.check_photo(v_crop, v_user); end if;
    update public.tools set status = 'available', photo_path = coalesce(v_crop, photo_path)
     where id = v_loan.tool_id;
    select case
             when c ->> 'seen' = 'no' then 'Bırakma fotoğrafında görünmüyordu'
             when c ->> 'missing' is not null then 'Fotoğrafta eksik görünen: ' || (c ->> 'missing')
             when c ->> 'seen' = 'unsure' then 'Bırakma fotoğrafında net görünmüyordu'
           end
      into v_note
      from jsonb_array_elements(coalesce(v_check, '[]')) c
     where c ->> 'loan_id' = v_loan.id::text;
    if not found then v_note := 'Fotoğraf kontrol edilmeden bırakıldı'; end if;
    insert into public.tool_events (tool_id, actor_id, kind, photo_path, note)
    values (v_loan.tool_id, v_user, 'returned', p_photo_path, v_note);
    v_count := v_count + 1;
  end loop;
  -- Cevabı telefona ulaşmamış bırakma aynı fotoğrafla yeniden gelir; iş zaten bitmiştir.
  if v_count = 0 and not exists (
    select 1 from unnest(p_loan_ids) x left join public.loans l
      on l.id = x and l.return_photo_path = p_photo_path where l.id is null) then
    return;
  end if;
  -- Biri bile başkasına geçmişse hepsi geri alınır, kullanıcı listeyi yeniler.
  if v_count <> (select count(distinct x) from unnest(p_loan_ids) x) then
    perform public.fail('loan_gone');
  end if;
end $$;

create or replace function public.extend_loan(p_loan_id uuid, p_due_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_tool uuid;
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  update public.loans set due_at = p_due_at
   where id = p_loan_id and workshop_id = public.my_workshop() and ended_at is null
     and (user_id = v_user or public.is_manager())
  returning tool_id into v_tool;
  if not found then perform public.fail('loan_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind, due_at)
  values (v_tool, v_user, 'extended', p_due_at);
end $$;

create or replace function public.report_tool(p_tool_id uuid, p_status public.tool_status, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_holder uuid;
begin
  if p_status not in ('lost', 'broken') then perform public.fail('items_invalid'); end if;
  perform 1 from public.tools
   where id = p_tool_id and workshop_id = public.my_workshop() and status <> 'removed' for update;
  if not found then perform public.fail('type_gone'); end if;
  select user_id into v_holder from public.loans where tool_id = p_tool_id and ended_at is null;
  if v_holder is not null and v_holder <> v_user and not public.is_manager() then
    perform public.fail('not_yours');
  end if;
  update public.loans set ended_at = now(), end_reason = p_status::text
   where tool_id = p_tool_id and ended_at is null;
  update public.tools set status = p_status where id = p_tool_id;
  insert into public.tool_events (tool_id, actor_id, kind, note)
  values (p_tool_id, v_user, p_status::text, nullif(left(btrim(coalesce(p_note, '')), 500), ''));
end $$;

-- -------------------------------------------- liste düzenleme: kendi atölyesinde

create or replace function public.restore_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools set status = 'available'
   where id = p_tool_id and workshop_id = public.my_workshop() and status in ('lost', 'broken');
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind) values (p_tool_id, v_user, 'restored');
end $$;

create or replace function public.remove_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools set status = 'removed'
   where id = p_tool_id and workshop_id = public.my_workshop()
     and status in ('available', 'lost', 'broken');
  if not found then perform public.fail('tool_is_out'); end if;
  insert into public.tool_events (tool_id, actor_id, kind) values (p_tool_id, v_user, 'removed');
end $$;

create or replace function public.update_tool_type(
  p_type_id uuid, p_name text, p_size text, p_category text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_workshop uuid := public.my_workshop();
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
begin
  perform public.require_manager();
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or length(v_size) > 40 then
    perform public.fail('name_invalid');
  end if;
  if exists (select 1 from public.tool_types
              where id <> p_type_id and workshop_id = v_workshop
                and public.type_key(name, size) = public.type_key(p_name, v_size)) then
    perform public.fail('type_exists');
  end if;
  update public.tool_types
     set name = btrim(p_name), size = v_size,
         category = coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'Diğer')
   where id = p_type_id and workshop_id = v_workshop;
  if not found then perform public.fail('type_gone'); end if;
end $$;

create or replace function public.merge_tool_types(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_base integer;
begin
  perform public.require_manager();
  if p_from = p_into then perform public.fail('items_invalid'); end if;
  perform 1 from public.tool_types where id in (p_from, p_into) order by id for update;
  if (select count(*) from public.tool_types
       where id in (p_from, p_into) and workshop_id = public.my_workshop()) <> 2 then
    perform public.fail('type_gone');
  end if;
  select coalesce(max(unit_no), 0) into v_base from public.tools where type_id = p_into;
  update public.tools t set type_id = p_into, unit_no = v_base + n.rn
    from (select id, row_number() over (order by unit_no) as rn
            from public.tools where type_id = p_from) n
   where t.id = n.id;
  delete from public.tool_types where id = p_from;
end $$;

-- ----------------------------------------------------------------- yetkiler

revoke all on public.workshops, public.app_settings from anon, authenticated;
grant select on public.workshops to authenticated;
revoke all on function public.my_workshop(), public.workshop_signup_open(),
  public.rename_workshop(text) from public, anon, authenticated;
grant execute on function public.my_workshop(), public.is_admin(), public.rename_workshop(text)
  to authenticated;
grant execute on function public.workshop_signup_open() to anon, authenticated;
