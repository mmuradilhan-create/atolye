-- "Bitti" düğmesi yalnızca kullanıldıkça biten malzemede çıkar, sunucu ise her alette kabul ediyordu:
-- kullanıcı yetkisiyle matkap da listeden kaldırılabiliyordu. İşlevde başka değişen bir şey yok.

create or replace function public.finish_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_holder uuid;
begin
  perform 1 from public.tools
   where id = p_tool_id and workshop_id = public.my_workshop() and status in ('available', 'out')
     for update;
  if not found then perform public.fail('type_gone'); end if;
  -- Aynı liste uygulamada da var: supabase/functions/_shared/categories.ts → CONSUMABLE.
  if not public.is_manager() and not exists (
    select 1 from public.tools t join public.tool_types ty on ty.id = t.type_id
     where t.id = p_tool_id and ty.category in ('Yapıştırıcı ve sprey', 'Sarf malzeme')) then
    perform public.fail('not_manager');
  end if;
  select user_id into v_holder from public.loans where tool_id = p_tool_id and ended_at is null;
  if v_holder is not null and v_holder <> v_user and not public.is_manager() then
    perform public.fail('not_yours');
  end if;
  update public.loans set ended_at = now(), end_reason = 'finished'
   where tool_id = p_tool_id and ended_at is null;
  update public.tools set status = 'removed', finished_at = now(), finished_by = v_user
   where id = p_tool_id;
  insert into public.tool_events (tool_id, actor_id, kind, note)
  values (p_tool_id, v_user, 'removed', 'Bitti');
end $$;
