-- Özet, sorun yokken boş kalıyordu ve atölyenin asıl sorusuna, kaybın ne olduğuna cevap vermiyordu.
-- Eski anahtarlar aynı durur (12-14. sürümler onları okur), yenileri eklenir:
--   * daily: her günün alışı. used: en çok alınan aletler.
--   * lost, broken, unseen: dönemde kayıp veya bozuk bildirilen, bırakma fotoğrafında eksik çıkan alet
--     sayısı (tools) ve bunlardan bulunan ya da onarılan (solved). Kayıp bildirilip listeden kaldırılan
--     alet kayıp sayılmaya devam eder; öbürlerinde kaydı silinen alet sayılmaz.
--   * unchecked: fotoğrafı kontrol edilememiş dönüş; "eksik yok" denirken gizli kalmasın.
--   * late_all: tek kez geç dönen de içinde. Az kaydı olan atölyede hangi aletin geç döndüğü ancak böyle görünür.
-- "60 gündür alınmayanlar" artık kaldırılan taneye ve son kullanıma bakar: hâlâ birinde olan ya da yeni
-- dönen alet "yerinde duruyor mu" diye sorulmaz.
create or replace function public.workshop_summary(p_days int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_since timestamptz := now() - make_interval(days => p_days);
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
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
      join public.tools t on t.id = l.tool_id and t.status <> 'removed'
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
    select y.*, u.last_taken, u.last_used from types y join (
      select t.type_id, max(l.taken_at) as last_taken, max(coalesce(l.ended_at, now())) as last_used
        from public.loans l join public.tools t on t.id = l.tool_id and t.status <> 'removed'
       where l.workshop_id = v_ws group by t.type_id) u using (type_id)
  ),
  used as (
    select type_id, count(*) as times from loans where taken_at >= v_since group by type_id
  ),
  -- Aletin dönemdeki son kayıp, bozuk veya eksik uyarısı; sonradan kapandı mı?
  alerts as (
    select a.kind, count(*) as tools, count(*) filter (where exists (
             select 1 from public.tool_events x
              where x.tool_id = a.tool_id and x.id > a.id
                and (x.kind = 'restored' or (a.kind = 'returned' and x.kind = 'broken')
                  or (a.note = 'Fotoğrafta yok' and x.kind in ('taken', 'transferred'))))) as solved
      from (
        select distinct on (e.tool_id, e.kind) e.id, e.tool_id, e.kind, e.note
          from public.tool_events e join public.tools t on t.id = e.tool_id
         where e.workshop_id = v_ws and e.created_at >= v_since
           and (e.kind = 'lost' or t.status <> 'removed' and (e.kind = 'broken' or e.kind = 'returned'
             and (e.note = 'Fotoğrafta yok' or e.note like 'Takımda eksik: %')))
         order by e.tool_id, e.kind, e.id desc) a
     group by a.kind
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
        from idle i where i.last_used < now() - interval '60 days'), '[]'),
    'late_all', coalesce((
      select jsonb_agg(jsonb_build_object('tool_id', y.tool_id, 'name', y.name, 'size', y.size,
               'returns', p.total, 'late', p.late)
             order by p.late::numeric / p.total desc, p.late desc, y.name)
        from per_type p join types y using (type_id)
       where p.late >= 1), '[]'),
    'used', coalesce((
      select jsonb_agg(jsonb_build_object('tool_id', u.tool_id, 'name', u.name, 'size', u.size,
               'units', u.units, 'times', u.times)
             order by u.times desc, u.name)
        from (select * from used join types using (type_id) order by times desc, name limit 10) u), '[]'),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'taken', d.taken) order by d.day)
        from (select g::date as day, count(l.id) as taken
                from generate_series(v_today - (p_days - 1), v_today, interval '1 day') g
                left join loans l on (l.taken_at at time zone 'Europe/Istanbul')::date = g::date
               group by g) d),
    'unchecked', (
      select count(*) from public.tool_events e join public.tools t on t.id = e.tool_id
       where e.workshop_id = v_ws and e.created_at >= v_since and t.status <> 'removed'
         and e.kind = 'returned' and e.note = 'Fotoğraf kontrol edilmedi'))
    || (select jsonb_object_agg(k.key, jsonb_build_object(
                 'tools', coalesce(a.tools, 0), 'solved', coalesce(a.solved, 0)))
          from (values ('lost', 'lost'), ('broken', 'broken'), ('unseen', 'returned')) k (key, kind)
          left join alerts a using (kind))
  into v_result;
  return v_result;
end $$;

-- Özet artık Yönetim her açıldığında da sorulur; bütün atölyelerin olayları baştan sona okunmasın.
create index tool_events_by_workshop on public.tool_events (workshop_id, created_at);
