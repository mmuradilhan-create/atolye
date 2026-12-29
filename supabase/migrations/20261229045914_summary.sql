-- Özet ekranı: hangi alet yetişmiyor, hangisi geç dönüyor? Kişi adı ve kimliği bilerek dönmez,
-- özet aletler içindir, insanları karşılaştırmak için değil.
--   * Aletler tür olarak sayılır: aynı aletten birkaç tane varsa hangisinin alındığı rastlantıdır.
--   * İş günü: atölyede en az bir hareket olan gün. O günün ilk ve son hareketi arası mesaidir.
--   * Yetişmeyen: mesainin yarısından çoğunda türün hepsi dışarıdaydı. Geciken süre sayılmaz, o ayrı satırda.
--   * Geç: süresi dolduktan sonra dönen ya da süresi dolduktan sonra uzatılan.
create function public.workshop_summary(p_days int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_since timestamptz := now() - make_interval(days => p_days);
  v_result jsonb;
begin
  perform public.require_manager();
  v_ws := public.my_workshop();
  if p_days is null or p_days not between 1 and 366 then perform public.fail('items_invalid'); end if;

  with units as (
    select id, type_id, unit_no from public.tools
     where workshop_id = v_ws and status in ('available', 'out')
  ),
  types as (
    select u.type_id, ty.name, ty.size, count(*) as units,
           (array_agg(u.id order by u.unit_no))[1] as tool_id
      from units u join public.tool_types ty on ty.id = u.type_id
     group by u.type_id, ty.name, ty.size
  ),
  -- Uzatma eski süreyi siler; süresi dolduktan sonra uzatılanı olay kaydı gösterir.
  dues as (
    select e.tool_id, e.kind, e.created_at,
           lag(e.due_at) over (partition by e.tool_id order by e.id) as was_due
      from public.tool_events e
     where e.workshop_id = v_ws and e.kind in ('taken', 'transferred', 'extended')
       and e.created_at >= v_since - make_interval(days => p_days) - interval '1 year'
  ),
  loans as (
    select l.id, l.tool_id, t.type_id, l.taken_at, l.due_at, l.ended_at, l.end_reason,
           l.ended_at > l.due_at or exists (
             select 1 from dues d
              where d.tool_id = l.tool_id and d.kind = 'extended' and d.created_at > d.was_due
                and d.created_at between l.taken_at and l.ended_at) as late
      from public.loans l
      join public.tools t on t.id = l.tool_id
     where l.workshop_id = v_ws
       and (l.ended_at is null or l.ended_at >= v_since - make_interval(days => p_days))
  ),
  returns as (
    select * from loans where end_reason in ('returned', 'transferred')
  ),
  moves as (
    select taken_at as at from loans where taken_at >= v_since
    union all
    select ended_at from loans where ended_at >= v_since
  ),
  days as (
    select tstzrange(min(at), max(at), '[]') as hours from moves
     group by (at at time zone 'Europe/Istanbul')::date
  ),
  -- Her tanenin söz verilen süreye kadar dışarıda olduğu zaman; hepsinin kesişimi "hiç kalmadı" demek.
  busy as (
    select u.type_id, u.id,
           range_agg(tstzrange(l.taken_at,
             greatest(l.taken_at, least(coalesce(l.ended_at, now()), l.due_at))))
             filter (where l.id is not null) as away
      from units u
      left join loans l on l.tool_id = u.id and coalesce(l.ended_at, now()) >= v_since
     group by u.type_id, u.id
  ),
  none_left as (
    select type_id, range_intersect_agg(coalesce(away, '{}'::tstzmultirange)) as away
      from busy group by type_id
  ),
  short as (
    select n.type_id, count(*) as days
      from none_left n
      cross join days d
      cross join lateral (
        select sum(upper(r) - lower(r)) as time from unnest(n.away * tstzmultirange(d.hours)) r) k
     where k.time > (upper(d.hours) - lower(d.hours)) / 2
     group by n.type_id
  ),
  per_type as (
    select type_id, count(*) as total, count(*) filter (where late) as late,
           count(*) filter (where end_reason = 'transferred') as handovers
      from returns where ended_at >= v_since group by type_id
  ),
  idle as (
    select y.*, (select max(l.taken_at) from public.loans l
                   join public.tools t on t.id = l.tool_id where t.type_id = y.type_id) as last_taken
      from types y
  )
  select jsonb_build_object(
    'days', (select count(*) from days),
    'returns', (select count(*) from returns where ended_at >= v_since),
    'on_time', (select count(*) from returns where ended_at >= v_since and not late),
    'returns_before', (select count(*) from returns where ended_at < v_since),
    'on_time_before', (select count(*) from returns where ended_at < v_since and not late),
    'short', coalesce((
      select jsonb_agg(jsonb_build_object('tool_id', y.tool_id, 'name', y.name, 'size', y.size,
               'units', y.units, 'days', s.days, 'handovers', coalesce(p.handovers, 0))
             order by s.days desc, y.name)
        from short s join types y using (type_id) left join per_type p using (type_id)
       where s.days >= 2), '[]'),
    'late', coalesce((
      select jsonb_agg(jsonb_build_object('tool_id', y.tool_id, 'name', y.name, 'size', y.size,
               'returns', p.total, 'late', p.late)
             order by p.late::numeric / p.total desc, p.late desc, y.name)
        from per_type p join types y using (type_id)
       where p.late >= 2), '[]'),
    'idle', coalesce((
      select jsonb_agg(jsonb_build_object('tool_id', i.tool_id, 'name', i.name, 'size', i.size,
               'last_taken', i.last_taken)
             order by i.last_taken, i.name)
        from idle i where i.last_taken < now() - interval '60 days'), '[]'))
  into v_result;
  return v_result;
end $$;

revoke all on function public.workshop_summary(int) from public, anon, authenticated;
grant execute on function public.workshop_summary(int) to authenticated;
