-- Sayım: sorumlu üç ayda (veya yılda) bir pano, dolap ve çekmecelerin fotoğrafını çeker; listede olup
-- hiçbir fotoğrafta görülmeyen aletler çıkar.
--   * Alet tek tek değil tür olarak sayılır: aynı iki penseden hangisinin görüldüğü anlaşılmaz.
--   * Sayım aletin durumunu ve geçmişini değiştirmez, yeni olay türü eklemez (eski sürümler tanımadığı türde
--     kapanırdı). Görülmeyen alet kendiliğinden kayıp olmaz; sorumlu isterse report_tool ile bildirir.
--   * Görülen/görülmeyen hesabı uygulamadadır (src/lib/count.ts); burada fotoğraflar ve biten sayım durur.

alter table public.recognitions
  drop constraint recognitions_kind_check,
  add constraint recognitions_kind_check check (kind in ('take', 'return', 'count'));

alter table public.workshops
  add column count_months smallint not null default 3 check (count_months in (3, 12));

-- Tek fotoğrafa sığan kısım: "Pano 1", "Çekmece 2". Sonraki sayımda aynı yerler yeniden çekilir.
create table public.count_places (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null default public.my_workshop() references public.workshops (id),
  name text not null check (length(name) between 2 and 40),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (workshop_id, id)
);
create unique index count_places_name
  on public.count_places (workshop_id, public.fold_text(name)) where removed_at is null;

create table public.counts (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null default public.my_workshop() references public.workshops (id),
  started_by uuid not null,
  started_at timestamptz not null default now(),
  -- Fotoğrafta çıkmayıp yerinde görülenler: tür kimliği → adet.
  by_hand jsonb not null default '{}',
  finished_by uuid,
  finished_at timestamptz,
  expected integer,
  seen integer,
  -- [{type_id, name, size, units, unsure}]; ad burada da durur, tür sonra silinse bile sonuç okunur.
  unseen jsonb,
  unique (workshop_id, id),
  foreign key (workshop_id, started_by) references public.profiles (workshop_id, id),
  foreign key (workshop_id, finished_by) references public.profiles (workshop_id, id),
  check (seen between 0 and expected),
  check (num_nulls(finished_by, finished_at, expected, seen, unseen) in (0, 5))
);
create unique index counts_one_open on public.counts (workshop_id) where finished_at is null;
create index counts_finished on public.counts (workshop_id, finished_at desc);

create table public.count_photos (
  workshop_id uuid not null default public.my_workshop(),
  count_id uuid not null,
  place_id uuid not null,
  photo_path text not null unique,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  -- count fonksiyonunun cevabı: [{name, size, options, typeId, open, box}]
  items jsonb not null,
  taken_at timestamptz not null default now(),
  primary key (count_id, place_id),
  foreign key (workshop_id, count_id) references public.counts (workshop_id, id) on delete cascade,
  foreign key (workshop_id, place_id) references public.count_places (workshop_id, id)
);
create index count_photos_place on public.count_photos (place_id, taken_at desc);

-- Okuma kuralı bilerek yok: sayımı yalnızca aşağıdaki işlemler, sorumlunun kendi atölyesi için okur.
alter table public.count_places enable row level security;
alter table public.counts enable row level security;
alter table public.count_photos enable row level security;
revoke all on public.count_places, public.counts, public.count_photos from anon, authenticated;

-- ------------------------------------------------------------------- işlemler

create function public.open_count(p_count_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  perform 1 from public.counts
   where id = p_count_id and workshop_id = public.my_workshop() and finished_at is null for update;
  if not found then perform public.fail('count_gone'); end if;
end $$;

create function public.count_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ws uuid;
  v_open public.counts;
begin
  perform public.require_manager();
  v_ws := public.my_workshop();
  select * into v_open from public.counts where workshop_id = v_ws and finished_at is null;
  return jsonb_build_object(
    'months', (select count_months from public.workshops where id = v_ws),
    'places', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'photo_path', (
               select f.photo_path from public.count_photos f
                where f.place_id = p.id order by f.taken_at desc limit 1))
             order by p.created_at, p.id)
        from public.count_places p where p.workshop_id = v_ws and p.removed_at is null), '[]'),
    'open', case when v_open.id is not null then jsonb_build_object(
      'id', v_open.id, 'started_at', v_open.started_at, 'by_hand', v_open.by_hand,
      'started_by', (select full_name from public.profiles where id = v_open.started_by),
      'photos', coalesce((
        select jsonb_agg(jsonb_build_object('place_id', f.place_id, 'photo_path', f.photo_path,
                 'width', f.width, 'height', f.height, 'items', f.items, 'taken_at', f.taken_at)
               order by f.taken_at)
          from public.count_photos f where f.count_id = v_open.id), '[]'),
      -- Sayım sürerken eklenen, bulunan veya geri gelen alet atölyededir; yeri daha önce çekilmiş olabilir.
      -- Geri gelen ancak bırakma fotoğrafında görüldüyse sayılır: notu olan bırakma, görülmemiş demektir.
      'moved', coalesce((
        select jsonb_agg(distinct e.tool_id) from public.tool_events e
         where e.workshop_id = v_ws and e.created_at > v_open.started_at
           and (e.kind in ('added', 'restored') or e.kind = 'returned' and e.note is null)), '[]'))
    end,
    'last', (
      select jsonb_build_object('finished_at', c.finished_at, 'expected', c.expected, 'seen', c.seen,
               'unseen', c.unseen)
        from public.counts c where c.workshop_id = v_ws and c.finished_at is not null
       order by c.finished_at desc limit 1));
end $$;

-- Süren sayım varsa onu döndürür: iki sorumlu aynı anda başlatsa da sayım tektir.
create function public.start_count() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_manager();
  v_id uuid;
begin
  insert into public.counts (started_by) values (v_user)
  on conflict (workshop_id) where finished_at is null do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.counts
     where workshop_id = public.my_workshop() and finished_at is null;
  end if;
  return v_id;
end $$;

-- p_place_id boşsa yeni yer ekler, doluysa adını değiştirir.
create function public.save_count_place(p_name text, p_place_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  perform public.require_manager();
  if length(v_name) not between 2 and 40 then perform public.fail('name_invalid'); end if;
  if p_place_id is null then
    insert into public.count_places (name) values (v_name) returning id into v_id;
  else
    update public.count_places set name = v_name
     where id = p_place_id and workshop_id = public.my_workshop() and removed_at is null
    returning id into v_id;
    if v_id is null then perform public.fail('not_found'); end if;
  end if;
  return v_id;
exception when unique_violation then
  perform public.fail('place_exists');
end $$;

create function public.remove_count_place(p_place_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  update public.count_places set removed_at = now()
   where id = p_place_id and workshop_id = public.my_workshop() and removed_at is null;
  if not found then return; end if;
  delete from public.count_photos f using public.counts c
   where f.place_id = p_place_id and c.id = f.count_id and c.finished_at is null;
end $$;

-- Görülenler telefondan gelmez, tanımanın kaydından okunur. Yer yeniden çekilirse yenisi eskinin yerine geçer.
create function public.save_count_photo(
  p_count_id uuid, p_place_id uuid, p_photo_path text, p_width int, p_height int, p_recognition_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_items jsonb;
begin
  perform public.open_count(p_count_id);
  perform public.check_photo(p_photo_path, auth.uid());
  perform 1 from public.count_places
   where id = p_place_id and workshop_id = public.my_workshop() and removed_at is null;
  if not found then perform public.fail('not_found'); end if;
  select result into v_items from public.recognitions
   where id = p_recognition_id and user_id = auth.uid() and kind = 'count' and error is null;
  if v_items is null then perform public.fail('not_found'); end if;
  insert into public.count_photos (count_id, place_id, photo_path, width, height, items)
  values (p_count_id, p_place_id, p_photo_path, p_width, p_height, v_items)
  on conflict (count_id, place_id) do update
    set photo_path = excluded.photo_path, width = excluded.width, height = excluded.height,
        items = excluded.items, taken_at = now()
    -- Cevabı ulaşmayan kayıt yeniden gelirse bu arada verilen cevapları silmesin.
    where public.count_photos.photo_path <> excluded.photo_path;
end $$;

-- p_type_id boşsa "hiçbiri". Fotoğraf bu arada yeniden çekildiyse cevap eskisine aittir, reddedilir.
create function public.answer_count_item(p_photo_path text, p_item int, p_type_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  update public.count_photos f
     set items = jsonb_set(f.items, array[p_item::text],
           f.items -> p_item || jsonb_build_object('typeId', p_type_id, 'open', false))
    from public.counts c
   where c.id = f.count_id and c.finished_at is null and f.workshop_id = public.my_workshop()
     and f.photo_path = p_photo_path and p_item between 0 and jsonb_array_length(f.items) - 1
     and (p_type_id is null or f.items -> p_item -> 'options' ? p_type_id::text);
  if not found then perform public.fail('count_gone'); end if;
end $$;

create function public.set_count_by_hand(p_count_id uuid, p_type_id uuid, p_units int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.open_count(p_count_id);
  perform 1 from public.tool_types where id = p_type_id and workshop_id = public.my_workshop();
  if not found then perform public.fail('type_gone'); end if;
  if p_units is null or p_units not between 0 and 1000 then perform public.fail('items_invalid'); end if;
  update public.counts set by_hand = by_hand || jsonb_build_object(p_type_id, p_units) where id = p_count_id;
end $$;

-- p_unseen: [{type_id, units, unsure}]
create function public.finish_count(p_count_id uuid, p_expected int, p_seen int, p_unseen jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  -- Cevabı ulaşmayan bitirme yeniden gönderilirse sonuç değişmez.
  perform 1 from public.counts
   where id = p_count_id and workshop_id = public.my_workshop() and finished_at is not null;
  if found then return; end if;
  perform public.open_count(p_count_id);
  if p_expected is null or p_seen is null or p_seen not between 0 and p_expected
     or jsonb_typeof(p_unseen) is distinct from 'array'
     or not exists (select 1 from public.count_photos where count_id = p_count_id) then
    perform public.fail('items_invalid');
  end if;
  update public.counts
     set finished_at = now(), finished_by = auth.uid(), expected = p_expected, seen = p_seen,
         unseen = coalesce((
           select jsonb_agg(jsonb_build_object('type_id', y.id, 'name', y.name, 'size', y.size,
                    'units', u.units, 'unsure', coalesce(u.unsure, false)) order by y.name, y.size)
             from jsonb_to_recordset(p_unseen) as u (type_id uuid, units int, unsure boolean)
             join public.tool_types y on y.id = u.type_id and y.workshop_id = public.my_workshop()), '[]')
   where id = p_count_id;
end $$;

create function public.cancel_count(p_count_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  delete from public.counts
   where id = p_count_id and workshop_id = public.my_workshop() and finished_at is null;
end $$;

create function public.set_count_months(p_months int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  if p_months is null or p_months not in (3, 12) then perform public.fail('items_invalid'); end if;
  update public.workshops set count_months = p_months where id = public.my_workshop();
end $$;

-- Sayım sürerken iki kayıt birleştirilirse (absorb_type) görülenler yeni türe geçer.
create function public.move_count_type() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.count_photos f
     set items = replace(f.items::text, old.type_id::text, new.type_id::text)::jsonb
    from public.counts c
   where c.id = f.count_id and c.finished_at is null and c.workshop_id = new.workshop_id
     and strpos(f.items::text, old.type_id::text) > 0;
  update public.counts set by_hand = replace(by_hand::text, old.type_id::text, new.type_id::text)::jsonb
   where finished_at is null and workshop_id = new.workshop_id and by_hand ? old.type_id::text;
  return null;
end $$;
create trigger tools_move_count_type after update of type_id on public.tools
  for each row when (old.type_id <> new.type_id) execute function public.move_count_type();

revoke all on function
  public.open_count(uuid), public.count_status(), public.start_count(),
  public.save_count_place(text, uuid), public.remove_count_place(uuid),
  public.save_count_photo(uuid, uuid, text, int, int, uuid),
  public.answer_count_item(text, int, uuid), public.set_count_by_hand(uuid, uuid, int),
  public.finish_count(uuid, int, int, jsonb), public.cancel_count(uuid), public.set_count_months(int),
  public.move_count_type()
  from public, anon, authenticated;
grant execute on function
  public.count_status(), public.start_count(),
  public.save_count_place(text, uuid), public.remove_count_place(uuid),
  public.save_count_photo(uuid, uuid, text, int, int, uuid),
  public.answer_count_item(text, int, uuid), public.set_count_by_hand(uuid, uuid, int),
  public.finish_count(uuid, int, int, jsonb), public.cancel_count(uuid), public.set_count_months(int)
  to authenticated;
