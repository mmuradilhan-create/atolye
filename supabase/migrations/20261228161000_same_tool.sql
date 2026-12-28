-- "Matkap 18V" ile "Matkap" + "18 V" aynı alettir. Ölçü ada da yazılabildiği için ikisi
-- ayrı karşılaştırılınca aynı alet iki kez kaydoluyordu; artık birleşik karşılaştırılır.

-- Bir kaydın aletlerini ötekine taşır, boşalan kaydı siler. Yetkiye çağıran bakar.
create function public.absorb_type(p_from uuid, p_into uuid) returns void
language plpgsql set search_path = '' as $$
declare v_base integer;
begin
  select coalesce(max(unit_no), 0) into v_base from public.tools where type_id = p_into;
  update public.tools t set type_id = p_into, unit_no = v_base + n.rn
    from (select id, row_number() over (order by unit_no) as rn
            from public.tools where type_id = p_from) n
   where t.id = n.id;
  delete from public.tool_types where id = p_from;
end $$;
revoke all on function public.absorb_type(uuid, uuid) from public, anon, authenticated;

drop index public.tool_types_key;
create or replace function public.type_key(p_name text, p_size text) returns text
language sql immutable set search_path = '' as $$
  select public.fold_text(p_name || coalesce(p_size, ''))
$$;

-- Yeni kurala göre aynı olan eski kayıtlar: ölçüsü ayrı yazılmış olan, yoksa eskisi kalır.
do $$
declare v_pair record;
begin
  for v_pair in
    select id, kept from (
      select id, first_value(id) over (
        partition by workshop_id, public.type_key(name, size)
        order by (size is null), created_at, id) as kept
        from public.tool_types) t
     where id <> kept
  loop
    perform public.absorb_type(v_pair.id, v_pair.kept);
  end loop;
end $$;

create unique index tool_types_key
  on public.tool_types (workshop_id, public.type_key(name, size));

create or replace function public.update_tool_type(
  p_type_id uuid, p_name text, p_size text, p_category text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_workshop uuid := public.my_workshop();
  v_size text := nullif(btrim(coalesce(p_size, '')), '');
  v_same uuid;
begin
  perform public.require_manager();
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 or length(v_size) > 40 then
    perform public.fail('name_invalid');
  end if;
  perform 1 from public.tool_types
   where id = p_type_id and workshop_id = v_workshop for update;
  if not found then perform public.fail('type_gone'); end if;

  select id into v_same from public.tool_types
   where id <> p_type_id and workshop_id = v_workshop
     and public.type_key(name, size) = public.type_key(p_name, v_size) for update;
  if found then
    if exists (select 1 from public.tools where type_id = v_same and status <> 'removed') then
      perform public.fail('type_exists');
    end if;
    -- Bütün aletleri kaldırılmış kayıt uygulamada görünmez; adı boşuna tutmasın.
    perform public.absorb_type(v_same, p_type_id);
  end if;
  update public.tool_types
     set name = btrim(p_name), size = v_size,
         category = coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'Diğer')
   where id = p_type_id;
end $$;

create or replace function public.merge_tool_types(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_manager();
  if p_from = p_into then perform public.fail('items_invalid'); end if;
  perform 1 from public.tool_types where id in (p_from, p_into) order by id for update;
  if (select count(*) from public.tool_types
       where id in (p_from, p_into) and workshop_id = public.my_workshop()) <> 2 then
    perform public.fail('type_gone');
  end if;
  perform public.absorb_type(p_from, p_into);
end $$;
