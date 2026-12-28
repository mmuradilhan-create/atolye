-- Atölye alet takibi: tablolar, yetkiler ve işlemler.
-- İstemci hiçbir tabloya doğrudan yazamaz; bütün değişiklikler aşağıdaki
-- fonksiyonlardan geçer. Böylece bir alet aynı anda iki kişide görünemez.

create type public.user_role as enum ('member', 'manager');
create type public.tool_status as enum ('available', 'out', 'lost', 'broken', 'removed');

-- ---------------------------------------------------------------- tablolar

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text not null check (length(btrim(full_name)) between 2 and 80),
  role public.user_role not null default 'member',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.invites (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  full_name text not null check (length(btrim(full_name)) between 2 and 80),
  role public.user_role not null default 'member',
  code text not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  used_at timestamptz
);

-- Aynı aleti "Pense", "pense " ve "PENSE" diye üç kere kaydetmemek için.
-- Türkçe karakterler sadeleşir: "Avuç taşlama" ile "avuc taslama" aynı sayılır.
-- src/lib/tools.ts içindeki typeKey ile aynı kalmalı.
create function public.fold_text(p_text text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
    lower(translate(coalesce(p_text, ''), 'İIıĞğÜüŞşÖöÇç', 'iiigguussoocc')), '\s+', '', 'g')
$$;

create function public.type_key(p_name text, p_size text) returns text
language sql immutable set search_path = '' as $$
  select public.fold_text(p_name) || '|' || public.fold_text(p_size)
$$;

-- Alet türü: "Kombine anahtar 13 mm". Aynı türden birden çok alet olabilir.
create table public.tool_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  size text check (size is null or length(btrim(size)) between 1 and 40),
  category text not null default 'Diğer' check (length(btrim(category)) between 2 and 40),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create unique index tool_types_key on public.tool_types (public.type_key(name, size));

-- Tek bir fiziksel alet: "Pense #2".
create table public.tools (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.tool_types (id),
  unit_no integer not null check (unit_no > 0),
  status public.tool_status not null default 'available',
  photo_path text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (type_id, unit_no)
);

create table public.recognitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  result jsonb,
  confirmed jsonb,
  input_tokens integer,
  output_tokens integer,
  error text,
  created_at timestamptz not null default now()
);
create index recognitions_user_day on public.recognitions (user_id, created_at desc);

-- Tek fotoğrafla yapılan alış.
create table public.checkouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  photo_path text not null,
  recognition_id uuid references public.recognitions (id),
  created_at timestamptz not null default now()
);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  checkout_id uuid not null references public.checkouts (id),
  tool_id uuid not null references public.tools (id),
  user_id uuid not null references public.profiles (id),
  taken_at timestamptz not null default now(),
  due_at timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason in ('returned', 'transferred', 'lost', 'broken')),
  return_photo_path text,
  check ((ended_at is null) = (end_reason is null))
);
create unique index loans_one_open_per_tool on public.loans (tool_id) where ended_at is null;
create index loans_open_by_user on public.loans (user_id) where ended_at is null;

create table public.tool_events (
  id bigint generated always as identity primary key,
  tool_id uuid not null references public.tools (id),
  actor_id uuid not null references public.profiles (id),
  kind text not null check (kind in
    ('added', 'taken', 'returned', 'extended', 'transferred', 'lost', 'broken', 'restored', 'removed')),
  due_at timestamptz,
  note text,
  photo_path text,
  created_at timestamptz not null default now()
);
create index tool_events_by_tool on public.tool_events (tool_id, created_at desc);

-- -------------------------------------------------------- yetki yardımcıları

create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and active and role = 'manager')
$$;

-- Hata kodları istemcide Türkçe mesaja çevrilir (src/lib/errors.ts).
create function public.fail(p_code text, p_detail text default null) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_code using errcode = 'P0001', detail = coalesce(p_detail, '');
end $$;

create function public.require_member() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then perform public.fail('not_member'); end if;
  return auth.uid();
end $$;

create function public.require_manager() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_manager() then perform public.fail('not_manager'); end if;
  return auth.uid();
end $$;

-- ------------------------------------------------------------ davetle kayıt

-- Hesap ancak sorumlunun verdiği e-posta + kod çifti tutarsa açılır.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_invite public.invites;
begin
  update public.invites set used_at = now()
   where email = lower(new.email)
     and used_at is null
     and code = upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')))
  returning * into v_invite;
  if not found then perform public.fail('invite_invalid'); end if;

  insert into public.profiles (id, full_name, role)
  values (new.id, btrim(v_invite.full_name), v_invite.role);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  -- Karışan harfler (0/O, 1/I/L) yok. 32 karakter olduğu için dağılım eşit.
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ?';
  v_bytes bytea;
  v_code text := '';
  v_char text;
begin
  while length(v_code) < 8 loop
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_char := substr(v_alphabet, (get_byte(v_bytes, 0) & 31) + 1, 1);
    if v_char <> '?' then v_code := v_code || v_char; end if;
  end loop;
  return v_code;
end $$;

create function public.create_invite(p_email text, p_full_name text, p_role public.user_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_manager();
  v_email text := lower(btrim(p_email));
  v_code text := public.new_invite_code();
begin
  if v_email not like '%_@_%._%' then perform public.fail('email_invalid'); end if;
  if length(btrim(p_full_name)) < 2 then perform public.fail('name_invalid'); end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform public.fail('already_member');
  end if;
  insert into public.invites (email, full_name, role, code, created_by)
  values (v_email, btrim(p_full_name), p_role, v_code, v_actor)
  on conflict (email) do update
    set full_name = excluded.full_name, role = excluded.role, code = excluded.code,
        created_by = excluded.created_by, created_at = now(), used_at = null;
  return v_code;
end $$;

create function public.cancel_invite(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  delete from public.invites where email = lower(btrim(p_email)) and used_at is null;
end $$;

create function public.set_member(p_user_id uuid, p_role public.user_role, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.require_manager();
begin
  -- Sorumlu kendini kilitleyip atölyeyi sahipsiz bırakamaz.
  if p_user_id = v_actor then perform public.fail('cannot_change_self'); end if;
  if not p_active and exists (
    select 1 from public.loans where user_id = p_user_id and ended_at is null) then
    perform public.fail('member_has_tools');
  end if;
  update public.profiles set role = p_role, active = p_active where id = p_user_id;
  if not found then perform public.fail('not_found'); end if;
end $$;

-- ----------------------------------------------------------- al / bırak

create function public.check_photo(p_path text, p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_path is null or split_part(p_path, '/', 1) <> p_user::text
     or not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p_path) then
    perform public.fail('photo_missing');
  end if;
end $$;

create function public.add_unit(p_type_id uuid, p_photo_path text, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tool uuid;
begin
  -- Tür satırını kilitle: iki kişi aynı anda eklerse numaralar çakışmasın.
  perform 1 from public.tool_types where id = p_type_id for update;
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tools (type_id, unit_no, photo_path, created_by)
  select p_type_id, coalesce(max(unit_no), 0) + 1, p_photo_path, p_actor
    from public.tools where type_id = p_type_id
  returning id into v_tool;
  insert into public.tool_events (tool_id, actor_id, kind, photo_path)
  values (v_tool, p_actor, 'added', p_photo_path);
  return v_tool;
end $$;

-- p_items elemanları:
--   {"kind":"existing","type_id":…}                   atölyedeki bir taneyi al
--   {"kind":"new_unit","type_id":…}                   aynı türden yeni bir tane
--   {"kind":"new_type","name":…,"size":…,"category":…} listede olmayan alet
--   {"kind":"transfer","tool_id":…}                   başkasından devral
-- Hepsinde isteğe bağlı "photo_path": fotoğraftan kesilen parça.
create function public.take_tools(
  p_photo_path text, p_due_at timestamptz, p_items jsonb, p_recognition_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_checkout uuid;
  v_item jsonb;
  v_kind text;
  v_photo text;
  v_type uuid;
  v_tool uuid;
  v_old public.loans;
  v_size text;
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 50 then
    perform public.fail('items_invalid');
  end if;
  perform public.check_photo(p_photo_path, v_user);

  update public.recognitions set confirmed = p_items
   where id = p_recognition_id and user_id = v_user and confirmed is null;
  if not found then p_recognition_id := null; end if;

  insert into public.checkouts (user_id, photo_path, recognition_id)
  values (v_user, p_photo_path, p_recognition_id) returning id into v_checkout;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := v_item ->> 'kind';
    v_photo := v_item ->> 'photo_path';
    v_old := null;
    if v_photo is not null then perform public.check_photo(v_photo, v_user); end if;

    if v_kind = 'existing' then
      select id into v_tool from public.tools
       where type_id = (v_item ->> 'type_id')::uuid and status = 'available'
       order by unit_no limit 1 for update skip locked;
      if not found then
        perform public.fail('none_available',
          (select name from public.tool_types where id = (v_item ->> 'type_id')::uuid));
      end if;

    elsif v_kind = 'new_unit' then
      v_tool := public.add_unit((v_item ->> 'type_id')::uuid, v_photo, v_user);

    elsif v_kind = 'new_type' then
      v_size := nullif(btrim(coalesce(v_item ->> 'size', '')), '');
      if length(btrim(coalesce(v_item ->> 'name', ''))) not between 2 and 80
         or length(v_size) > 40 then
        perform public.fail('name_invalid');
      end if;
      insert into public.tool_types (name, size, category, created_by)
      values (btrim(v_item ->> 'name'), v_size,
              coalesce(nullif(btrim(coalesce(v_item ->> 'category', '')), ''), 'Diğer'), v_user)
      on conflict (public.type_key(name, size)) do update set name = public.tool_types.name
      returning id into v_type;
      v_tool := public.add_unit(v_type, v_photo, v_user);

    elsif v_kind = 'transfer' then
      select id into v_tool from public.tools
       where id = (v_item ->> 'tool_id')::uuid and status <> 'removed' for update;
      if not found then perform public.fail('type_gone'); end if;
      update public.loans set ended_at = now(), end_reason = 'transferred'
       where tool_id = v_tool and ended_at is null returning * into v_old;
      if v_old.user_id = v_user then perform public.fail('already_yours'); end if;

    else
      perform public.fail('items_invalid');
    end if;

    insert into public.loans (checkout_id, tool_id, user_id, due_at)
    values (v_checkout, v_tool, v_user, p_due_at);
    update public.tools set status = 'out', photo_path = coalesce(photo_path, v_photo)
     where id = v_tool;
    insert into public.tool_events (tool_id, actor_id, kind, due_at, photo_path, note)
    values (v_tool, v_user,
            case when v_old.id is null then 'taken' else 'transferred' end,
            p_due_at, coalesce(v_photo, p_photo_path),
            (select full_name from public.profiles where id = v_old.user_id));
  end loop;
  return v_checkout;
end $$;

create function public.return_tools(p_loan_ids uuid[], p_photo_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_loan public.loans;
  v_count integer := 0;
begin
  if coalesce(cardinality(p_loan_ids), 0) = 0 then perform public.fail('items_invalid'); end if;
  perform public.check_photo(p_photo_path, v_user);
  for v_loan in
    select * from public.loans
     where id = any (p_loan_ids) and ended_at is null
       and (user_id = v_user or public.is_manager())
     order by tool_id for update
  loop
    update public.loans
       set ended_at = now(), end_reason = 'returned', return_photo_path = p_photo_path
     where id = v_loan.id;
    update public.tools set status = 'available' where id = v_loan.tool_id;
    insert into public.tool_events (tool_id, actor_id, kind, photo_path)
    values (v_loan.tool_id, v_user, 'returned', p_photo_path);
    v_count := v_count + 1;
  end loop;
  -- Biri bile başkasına geçmişse hepsi geri alınır, kullanıcı listeyi yeniler.
  if v_count <> (select count(distinct x) from unnest(p_loan_ids) x) then
    perform public.fail('loan_gone');
  end if;
end $$;

create function public.extend_loan(p_loan_id uuid, p_due_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_tool uuid;
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  update public.loans set due_at = p_due_at
   where id = p_loan_id and ended_at is null and (user_id = v_user or public.is_manager())
  returning tool_id into v_tool;
  if not found then perform public.fail('loan_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind, due_at)
  values (v_tool, v_user, 'extended', p_due_at);
end $$;

create function public.report_tool(p_tool_id uuid, p_status public.tool_status, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_holder uuid;
begin
  if p_status not in ('lost', 'broken') then perform public.fail('items_invalid'); end if;
  perform 1 from public.tools where id = p_tool_id and status <> 'removed' for update;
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

-- ------------------------------------------------- sorumlu: liste düzenleme

create function public.restore_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools set status = 'available'
   where id = p_tool_id and status in ('lost', 'broken');
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind) values (p_tool_id, v_user, 'restored');
end $$;

create function public.remove_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools set status = 'removed'
   where id = p_tool_id and status in ('available', 'lost', 'broken');
  if not found then perform public.fail('tool_is_out'); end if;
  insert into public.tool_events (tool_id, actor_id, kind) values (p_tool_id, v_user, 'removed');
end $$;

create function public.update_tool_type(
  p_type_id uuid, p_name text, p_size text, p_category text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_size text := nullif(btrim(coalesce(p_size, '')), '');
begin
  perform public.require_manager();
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or length(v_size) > 40 then
    perform public.fail('name_invalid');
  end if;
  if exists (select 1 from public.tool_types
              where id <> p_type_id
                and public.type_key(name, size) = public.type_key(p_name, v_size)) then
    perform public.fail('type_exists');
  end if;
  update public.tool_types
     set name = btrim(p_name), size = v_size,
         category = coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'Diğer')
   where id = p_type_id;
  if not found then perform public.fail('type_gone'); end if;
end $$;

-- Aynı alet iki farklı adla kaydolduysa birleştir.
create function public.merge_tool_types(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_base integer;
begin
  perform public.require_manager();
  if p_from = p_into then perform public.fail('items_invalid'); end if;
  perform 1 from public.tool_types where id in (p_from, p_into) order by id for update;
  if (select count(*) from public.tool_types where id in (p_from, p_into)) <> 2 then
    perform public.fail('type_gone');
  end if;
  select coalesce(max(unit_no), 0) into v_base from public.tools where type_id = p_into;
  update public.tools t set type_id = p_into, unit_no = v_base + n.rn
    from (select id, row_number() over (order by unit_no) as rn
            from public.tools where type_id = p_from) n
   where t.id = n.id;
  delete from public.tool_types where id = p_from;
end $$;

-- ------------------------------------------------------------- tek liste

create view public.tool_overview with (security_invoker = true) as
  select t.id as tool_id, t.type_id, ty.name, ty.size, ty.category, t.unit_no,
         t.status, t.photo_path,
         l.id as loan_id, l.user_id as holder_id, p.full_name as holder_name,
         l.taken_at, l.due_at
    from public.tools t
    join public.tool_types ty on ty.id = t.type_id
    left join public.loans l on l.tool_id = t.id and l.ended_at is null
    left join public.profiles p on p.id = l.user_id
   where t.status <> 'removed';

-- ----------------------------------------------------------------- yetkiler

alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.tool_types enable row level security;
alter table public.tools enable row level security;
alter table public.recognitions enable row level security;
alter table public.checkouts enable row level security;
alter table public.loans enable row level security;
alter table public.tool_events enable row level security;

create policy "ekip okur" on public.profiles for select to authenticated
  using ((select public.is_member()) or id = (select auth.uid()));
create policy "ekip okur" on public.tool_types for select to authenticated
  using ((select public.is_member()));
create policy "ekip okur" on public.tools for select to authenticated
  using ((select public.is_member()));
create policy "ekip okur" on public.checkouts for select to authenticated
  using ((select public.is_member()));
create policy "ekip okur" on public.loans for select to authenticated
  using ((select public.is_member()));
create policy "ekip okur" on public.tool_events for select to authenticated
  using ((select public.is_member()));
create policy "sorumlu okur" on public.invites for select to authenticated
  using ((select public.is_manager()));
create policy "sorumlu okur" on public.recognitions for select to authenticated
  using ((select public.is_manager()));

-- Supabase yeni nesnelere geniş yetki verir; hepsini alıp gerekeni geri ver.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.profiles, public.tool_types, public.tools, public.checkouts,
  public.loans, public.tool_events, public.invites, public.recognitions,
  public.tool_overview to authenticated;
grant select, insert, update on public.recognitions to service_role;
grant select on public.profiles, public.tool_types, public.tools to service_role;

grant execute on function
  public.is_member(), public.is_manager(),
  public.create_invite(text, text, public.user_role), public.cancel_invite(text),
  public.set_member(uuid, public.user_role, boolean),
  public.take_tools(text, timestamptz, jsonb, uuid),
  public.return_tools(uuid[], text), public.extend_loan(uuid, timestamptz),
  public.report_tool(uuid, public.tool_status, text),
  public.restore_tool(uuid), public.remove_tool(uuid),
  public.update_tool_type(uuid, text, text, text), public.merge_tool_types(uuid, uuid)
to authenticated;

-- --------------------------------------------------------------- fotoğraflar

-- Kapalı depo: bağlantısı olan değil, yalnızca giriş yapmış ekip üyesi açabilir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg']);

create policy "ekip fotografi gorur" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_member()));
create policy "herkes kendi klasorune yukler" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select public.is_member())
    and (storage.foldername(name))[1] = (select auth.uid())::text);
