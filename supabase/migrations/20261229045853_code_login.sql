-- Davetli e-posta ve şifre olmadan, yalnız kodla girer. Karekod da aynı kodu taşır.
-- Hesap yine Supabase Auth'ta durur; e-postası yazılmayan davete var olmayan bir adres verilir
-- (.invalid alan adı kimseye ait olamaz). Kodu `enter` fonksiyonu doğrular ve oturumu o açar.

create or replace function public.create_invite(
  p_email text, p_full_name text, p_role public.user_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_manager();
  v_email text := coalesce(
    nullif(lower(btrim(p_email)), ''), gen_random_uuid() || '@kod.atolye.invalid');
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

create index invites_code on public.invites (code);

-- Telefonu değişen kişinin bir günlük, tek kullanımlık giriş kodu. Kişi başına bir tane durur.
create table public.login_codes (
  user_id uuid primary key references public.profiles (id),
  code text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
-- Okuma kuralı bilerek yok: kodu yalnızca aşağıdaki işlemler görür.
alter table public.login_codes enable row level security;
revoke all on public.login_codes from anon, authenticated;

create function public.create_login_code(p_user_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := public.new_invite_code();
begin
  perform public.require_admin();
  if not exists (
    select 1 from public.profiles
     where id = p_user_id and workshop_id = public.my_workshop() and active) then
    perform public.fail('not_found');
  end if;
  insert into public.login_codes (user_id, code) values (p_user_id, v_code)
  on conflict (user_id) do update set code = excluded.code, created_at = now(), used_at = null;
  return v_code;
end $$;

-- Kod kimin ve ne durumda? Kodu değiştirmez. opens: yeni atölye açan davet, sahibi e-posta ve
-- şifreyle girer.
create function public.peek_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'kind', c.kind, 'email', c.email, 'opens', c.opens, 'name', c.name, 'role', c.role,
      'workshop', c.workshop, 'by', c.by,
      'state', case when c.used_at is not null then 'code_used'
                    when c.until <= now() then 'code_expired' else 'ok' end)
    from (
      select 'invite' as kind, i.email, i.workshop_id is null as opens, i.full_name as name, i.role,
             coalesce(w.name, i.workshop_name) as workshop, p.full_name as by, i.used_at,
             i.created_at, i.created_at + interval '14 days' as until
        from public.invites i
        left join public.workshops w on w.id = i.workshop_id
        left join public.profiles p on p.id = i.created_by
       where i.code = p_code
      union all
      select 'login', u.email, false, p.full_name, p.role, w.name, null, l.used_at,
             l.created_at, l.created_at + interval '1 day'
        from public.login_codes l
        join public.profiles p on p.id = l.user_id and p.active
        join public.workshops w on w.id = p.workshop_id
        join auth.users u on u.id = l.user_id
       where l.code = p_code
    ) c
   order by (c.used_at is null) desc, c.created_at desc limit 1
$$;

-- Giriş kodunu harcar; aynı kodla ikinci kişi giremez. Kod geçmiyorsa null döner.
create function public.use_login_code(p_code text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid;
begin
  update public.login_codes set used_at = now()
   where code = p_code and used_at is null and created_at > now() - interval '1 day'
  returning user_id into v_user;
  return (select u.email from auth.users u join public.profiles p on p.id = u.id and p.active
           where u.id = v_user);
end $$;

revoke all on function public.create_login_code(uuid), public.peek_code(text),
  public.use_login_code(text) from public, anon, authenticated;
grant execute on function public.create_login_code(uuid) to authenticated;
grant execute on function public.peek_code(text), public.use_login_code(text) to service_role;
