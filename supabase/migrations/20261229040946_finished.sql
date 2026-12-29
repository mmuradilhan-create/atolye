-- Biten malzeme ("Bitti"): kişinin üstünden düşer, listeden kalkar ve sorumlunun Alınacaklar
-- listesine yazılır. Yenisi alınınca aynı kayıt geri gelir.
-- Yeni bir durum veya olay türü eklenmez, eski uygulama sürümleri tanımadığı türde kapanırdı:
-- alet onlara "listeden kaldırıldı, not: Bitti" diye görünür.

alter table public.tools
  add column finished_at timestamptz,
  add column finished_by uuid,
  add constraint tools_finished_by_fkey
    foreign key (workshop_id, finished_by) references public.profiles (workshop_id, id),
  add constraint tools_finished_check check (
    (finished_at is null) = (finished_by is null) and (finished_at is null or status = 'removed'));

alter table public.loans
  drop constraint loans_end_reason_check,
  add constraint loans_end_reason_check
    check (end_reason in ('returned', 'transferred', 'lost', 'broken', 'finished'));

create view public.shopping_list with (security_invoker = true) as
  select t.id as tool_id, ty.name, ty.size, ty.category, t.photo_path,
         p.full_name as finished_by, t.finished_at
    from public.tools t
    join public.tool_types ty on ty.id = t.type_id
    join public.profiles p on p.id = t.finished_by
   where t.finished_at is not null;

create function public.finish_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_holder uuid;
begin
  perform 1 from public.tools
   where id = p_tool_id and workshop_id = public.my_workshop() and status in ('available', 'out')
     for update;
  if not found then perform public.fail('type_gone'); end if;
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

-- p_bought: yenisi alındı, malzeme yeniden atölyede. Değilse alınmayacak, listeden düşer.
create function public.settle_finished(p_tool_id uuid, p_bought boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools
     set finished_at = null, finished_by = null,
         status = case when p_bought then 'available'::public.tool_status else status end
   where id = p_tool_id and workshop_id = public.my_workshop() and finished_at is not null;
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind)
  values (p_tool_id, v_user, case when p_bought then 'restored' else 'removed' end);
end $$;

-- Yenisi "Alındı" denmeden önce fotoğraflanabilir. O zaman ikinci bir kayıt açılmaz, biten geri gelir.
create or replace function public.add_unit(p_type_id uuid, p_photo_path text, p_actor uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_tool uuid;
begin
  -- Tür satırını kilitle: iki kişi aynı anda eklerse numaralar çakışmasın.
  perform 1 from public.tool_types where id = p_type_id and workshop_id = public.my_workshop() for update;
  if not found then perform public.fail('type_gone'); end if;
  update public.tools
     set status = 'available', finished_at = null, finished_by = null,
         photo_path = coalesce(p_photo_path, photo_path)
   where id = (select id from public.tools
                where type_id = p_type_id and finished_at is not null
                order by finished_at limit 1 for update)
  returning id into v_tool;
  if found then
    insert into public.tool_events (tool_id, actor_id, kind) values (v_tool, p_actor, 'restored');
    return v_tool;
  end if;
  insert into public.tools (type_id, unit_no, photo_path, created_by)
  select p_type_id, coalesce(max(unit_no), 0) + 1, p_photo_path, p_actor
    from public.tools where type_id = p_type_id
  returning id into v_tool;
  insert into public.tool_events (tool_id, actor_id, kind, photo_path)
  values (v_tool, p_actor, 'added', p_photo_path);
  return v_tool;
end $$;

revoke all on public.shopping_list from anon, authenticated;
grant select on public.shopping_list to authenticated;
revoke all on function public.finish_tool(uuid), public.settle_finished(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.finish_tool(uuid), public.settle_finished(uuid, boolean) to authenticated;
