-- "Alet listesi doldu. Sorumlu, kullanılmayan aletleri kaldırsın." deniyor, ama kaldırılanlar da
-- sayıldığı için kaldırmak yer açmıyordu. take_tools içinde yalnızca bu sayım değişti.

create or replace function public.take_tools(
  p_photo_path text, p_due_at timestamptz, p_items jsonb, p_recognition_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_workshop uuid := public.my_workshop();
  v_checkout uuid;
  v_item jsonb;
  v_kind text;
  v_photo text;
  v_type uuid;
  v_tool uuid;
  v_old public.loans;
  v_size text;
  v_request text := md5(concat(p_due_at, p_items));
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 50
     or length(p_items::text) > 100000 then
    perform public.fail('items_invalid');
  end if;
  perform public.check_photo(p_photo_path, v_user);

  insert into public.checkouts (user_id, photo_path, request)
  values (v_user, p_photo_path, v_request)
  on conflict (photo_path) do nothing returning id into v_checkout;
  if v_checkout is null then
    -- Önceki denemenin cevabı telefona ulaşmamış; kayıt tamam.
    select id into v_checkout from public.checkouts
     where photo_path = p_photo_path and request = v_request;
    if not found then perform public.fail('already_saved'); end if;
    return v_checkout;
  end if;

  update public.recognitions set confirmed = p_items
   where id = p_recognition_id and user_id = v_user and confirmed is null;
  if found then
    update public.checkouts set recognition_id = p_recognition_id where id = v_checkout;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := v_item ->> 'kind';
    v_photo := v_item ->> 'photo_path';
    v_old := null;
    if v_photo is not null then perform public.check_photo(v_photo, v_user); end if;

    if v_kind = 'existing' then
      -- Aynı aletten birkaç tane varsa en son görülmeyen veya eksik olan verilir: elindeki büyük
      -- olasılıkla o değildir, uyarısı boşuna kalkmasın.
      select t.id into v_tool from public.tools t
       where t.type_id = (v_item ->> 'type_id')::uuid and t.workshop_id = v_workshop
         and t.status = 'available'
       order by exists (select 1 from public.tool_overview o
                         where o.tool_id = t.id and o.unseen_note is not null), t.unit_no
       limit 1 for update of t skip locked;
      if not found then
        perform public.fail('none_available',
          (select name from public.tool_types
            where id = (v_item ->> 'type_id')::uuid and workshop_id = v_workshop));
      end if;

    elsif v_kind = 'new_unit' then
      v_tool := public.add_unit((v_item ->> 'type_id')::uuid, v_photo, v_user);

    elsif v_kind = 'new_type' then
      v_size := nullif(btrim(coalesce(v_item ->> 'size', '')), '');
      if length(btrim(coalesce(v_item ->> 'name', ''))) not between 2 and 80
         or length(v_size) > 40 then
        perform public.fail('name_invalid');
      end if;
      -- Bütün liste her tanımada Claude'a gider; biri onu sınırsız büyütemesin. Aletleri kaldırılmış
      -- tür gitmez, onun için sayılmaz; listede duran ada bir tane daha eklemek de listeyi büyütmez.
      if (select count(*) from public.tool_types ty where ty.workshop_id = v_workshop and exists (
            select 1 from public.tools t
             where t.type_id = ty.id and (t.status <> 'removed' or t.finished_at is not null))) >= 1000
         and not exists (
           select 1 from public.tool_types ty join public.tools t on t.type_id = ty.id
            where ty.workshop_id = v_workshop
              and public.type_key(ty.name, ty.size) = public.type_key(btrim(v_item ->> 'name'), v_size)
              and (t.status <> 'removed' or t.finished_at is not null)) then
        perform public.fail('list_full');
      end if;
      insert into public.tool_types (name, size, category, created_by)
      values (btrim(v_item ->> 'name'), v_size,
              coalesce(nullif(btrim(coalesce(v_item ->> 'category', '')), ''), 'Diğer'), v_user)
      on conflict (workshop_id, public.type_key(name, size)) do update set name = public.tool_types.name
      returning id into v_type;
      v_tool := public.add_unit(v_type, v_photo, v_user);

    elsif v_kind = 'transfer' then
      select id into v_tool from public.tools
       where id = (v_item ->> 'tool_id')::uuid and workshop_id = v_workshop
         and status <> 'removed' for update;
      if not found then perform public.fail('type_gone'); end if;
      update public.loans set ended_at = now(), end_reason = 'transferred'
       where tool_id = v_tool and ended_at is null returning * into v_old;
      if v_old.user_id = v_user then perform public.fail('already_yours'); end if;

    else
      perform public.fail('items_invalid');
    end if;

    insert into public.loans (checkout_id, tool_id, user_id, due_at)
    values (v_checkout, v_tool, v_user, p_due_at);
    update public.tools set status = 'out', photo_path = coalesce(v_photo, photo_path)
     where id = v_tool;
    insert into public.tool_events (tool_id, actor_id, kind, due_at, photo_path, note)
    values (v_tool, v_user,
            case when v_old.id is null then 'taken' else 'transferred' end,
            p_due_at, p_photo_path,
            (select full_name from public.profiles where id = v_old.user_id));
  end loop;
  return v_checkout;
end $$;
