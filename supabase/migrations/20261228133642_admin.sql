-- Admin: hesap kapatma/açma ve geçici şifre yalnızca onda. Ayrı bir rol değil, sorumlunun
-- üstüne eklenen bir işaret; böylece eski uygulama sürümleri de çalışmaya devam eder.
alter table public.profiles
  add column is_admin boolean not null default false,
  add constraint admin_is_active_manager check (not is_admin or (role = 'manager' and active));

-- İlk sorumlu admin olur.
update public.profiles set is_admin = true
 where id = (select id from public.profiles
              where role = 'manager' and active order by created_at limit 1);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and is_admin)
$$;
revoke all on function public.is_admin() from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_invite public.invites;
begin
  update public.invites set used_at = now()
   where email = lower(new.email)
     and used_at is null
     and code = upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')))
  returning * into v_invite;
  if not found then perform public.fail('invite_invalid'); end if;

  insert into public.profiles (id, full_name, role, is_admin)
  values (new.id, btrim(v_invite.full_name), v_invite.role,
          v_invite.role = 'manager' and not exists (select 1 from public.profiles where is_admin));
  return new;
end $$;

create or replace function public.set_member(
  p_user_id uuid, p_role public.user_role, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_manager();
  v_target public.profiles;
begin
  -- Sorumlu kendini kilitleyip atölyeyi sahipsiz bırakamaz.
  if p_user_id = v_actor then perform public.fail('cannot_change_self'); end if;
  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then perform public.fail('not_found'); end if;
  -- Diğer sorumlular rol değiştirebilir, ama hesap kapatamaz ve admine dokunamaz.
  if (v_target.is_admin or p_active is distinct from v_target.active) and not public.is_admin() then
    perform public.fail('not_admin');
  end if;
  if not p_active and exists (
    select 1 from public.loans where user_id = p_user_id and ended_at is null) then
    perform public.fail('member_has_tools');
  end if;
  update public.profiles set role = p_role, active = p_active where id = p_user_id;
end $$;
