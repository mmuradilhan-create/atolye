-- Rol değiştirmek ve sorumlu davet etmek de yalnızca adminde. Diğer sorumlular
-- yalnızca kullanıcı davet eder.
create function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('not_admin'); end if;
  return auth.uid();
end $$;
revoke all on function public.require_admin() from public, anon, authenticated;

create or replace function public.set_member(
  p_user_id uuid, p_role public.user_role, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.require_admin();
begin
  -- Admin kendini kilitleyip atölyeyi sahipsiz bırakamaz.
  if p_user_id = v_actor then perform public.fail('cannot_change_self'); end if;
  if not p_active and exists (
    select 1 from public.loans where user_id = p_user_id and ended_at is null) then
    perform public.fail('member_has_tools');
  end if;
  update public.profiles set role = p_role, active = p_active where id = p_user_id;
  if not found then perform public.fail('not_found'); end if;
end $$;

create or replace function public.create_invite(
  p_email text, p_full_name text, p_role public.user_role)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_manager();
  v_email text := lower(btrim(p_email));
  v_code text := public.new_invite_code();
begin
  if p_role <> 'member' then perform public.require_admin(); end if;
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
