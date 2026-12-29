-- Kod harcandı ama oturum açılamadı. Aynı kod bir gün giriş kodu olarak geçer: davetin hesabı
-- açılmıştır, davet olarak ikinci kez kullanılamaz.
create function public.give_code_back(p_code text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.login_codes set used_at = null where code = p_code;
  if found then return; end if;
  insert into public.login_codes (user_id, code)
  select p.id, p_code from public.invites i
    join auth.users u on lower(u.email) = i.email
    join public.profiles p on p.id = u.id and p.workshop_id = i.workshop_id
   where i.code = p_code and i.used_at is not null
  on conflict do nothing;
end $$;

revoke all on function public.give_code_back(text) from public, anon, authenticated;
grant execute on function public.give_code_back(text) to service_role;
