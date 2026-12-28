-- Bırakma fotoğrafında görülmeyen (veya takımında eksik olan) alet Yönetim ekranında çıkar.
-- Ayrı bir işaret tutulmaz: aletin son olayı böyle bir bırakmaysa sorulmayı bekliyordur. Alet yeniden
-- alınınca, kayıp/bozuk bildirilince veya sorumlu "yerinde" deyince son olay değişir, uyarı kalkar.

create or replace view public.tool_overview with (security_invoker = true) as
  select t.id as tool_id, t.type_id, ty.name, ty.size, ty.category, t.unit_no,
         t.status, t.photo_path,
         l.id as loan_id, l.user_id as holder_id, p.full_name as holder_name,
         l.taken_at, l.due_at,
         u.note as unseen_note, u.full_name as unseen_by, u.created_at as unseen_at
    from public.tools t
    join public.tool_types ty on ty.id = t.type_id
    left join public.loans l on l.tool_id = t.id and l.ended_at is null
    left join public.profiles p on p.id = l.user_id
    left join lateral (
      select last.note, a.full_name, last.created_at
        from (select e.kind, e.note, e.actor_id, e.created_at from public.tool_events e
               where e.tool_id = t.id order by e.created_at desc, e.id desc limit 1) last
        join public.profiles a on a.id = last.actor_id
       where last.kind = 'returned'
         and (last.note = 'Fotoğrafta yok' or last.note like 'Takımda eksik: %')
    ) u on t.status = 'available'
   where t.status <> 'removed';

-- "Yerinde, gördüm" de aynı olaydır: sorumlu aletin kullanılabilir olduğunu söyler.
create or replace function public.restore_tool(p_tool_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public.require_manager();
begin
  update public.tools t set status = 'available'
   where t.id = p_tool_id and t.workshop_id = public.my_workshop()
     and (t.status in ('lost', 'broken') or exists (
       select 1 from public.tool_overview o where o.tool_id = t.id and o.unseen_note is not null));
  if not found then perform public.fail('type_gone'); end if;
  insert into public.tool_events (tool_id, actor_id, kind) values (p_tool_id, v_user, 'restored');
end $$;
