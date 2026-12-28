-- Aletin ana fotoğrafı en son çekilenden kesilir: hem alırken hem bırakırken yenilenir.
-- Önceden ilk kayıttaki fotoğraf hiç değişmiyordu.

create or replace function public.take_tools(
  p_photo_path text, p_due_at timestamptz, p_items jsonb, p_recognition_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_checkout uuid;
  v_item jsonb;
  v_kind text;
  v_photo text;
  v_type uuid;
  v_tool uuid;
  v_old public.loans;
  v_size text;
begin
  if p_due_at is null or p_due_at <= now() or p_due_at > now() + interval '1 year' then
    perform public.fail('due_invalid');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 50 then
    perform public.fail('items_invalid');
  end if;
  perform public.check_photo(p_photo_path, v_user);

  update public.recognitions set confirmed = p_items
   where id = p_recognition_id and user_id = v_user and confirmed is null;
  if not found then p_recognition_id := null; end if;

  insert into public.checkouts (user_id, photo_path, recognition_id)
  values (v_user, p_photo_path, p_recognition_id) returning id into v_checkout;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_kind := v_item ->> 'kind';
    v_photo := v_item ->> 'photo_path';
    v_old := null;
    if v_photo is not null then perform public.check_photo(v_photo, v_user); end if;

    if v_kind = 'existing' then
      select id into v_tool from public.tools
       where type_id = (v_item ->> 'type_id')::uuid and status = 'available'
       order by unit_no limit 1 for update skip locked;
      if not found then
        perform public.fail('none_available',
          (select name from public.tool_types where id = (v_item ->> 'type_id')::uuid));
      end if;

    elsif v_kind = 'new_unit' then
      v_tool := public.add_unit((v_item ->> 'type_id')::uuid, v_photo, v_user);

    elsif v_kind = 'new_type' then
      v_size := nullif(btrim(coalesce(v_item ->> 'size', '')), '');
      if length(btrim(coalesce(v_item ->> 'name', ''))) not between 2 and 80
         or length(v_size) > 40 then
        perform public.fail('name_invalid');
      end if;
      insert into public.tool_types (name, size, category, created_by)
      values (btrim(v_item ->> 'name'), v_size,
              coalesce(nullif(btrim(coalesce(v_item ->> 'category', '')), ''), 'Diğer'), v_user)
      on conflict (public.type_key(name, size)) do update set name = public.tool_types.name
      returning id into v_type;
      v_tool := public.add_unit(v_type, v_photo, v_user);

    elsif v_kind = 'transfer' then
      select id into v_tool from public.tools
       where id = (v_item ->> 'tool_id')::uuid and status <> 'removed' for update;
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
            p_due_at, coalesce(v_photo, p_photo_path),
            (select full_name from public.profiles where id = v_old.user_id));
  end loop;
  return v_checkout;
end $$;

-- p_crops: ödünç kimliği → aletin bırakma fotoğrafından kesilmiş hali.
drop function public.return_tools(uuid[], text, uuid);
create function public.return_tools(
  p_loan_ids uuid[], p_photo_path text, p_check_id uuid default null,
  p_crops jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_loan public.loans;
  v_count integer := 0;
  v_check jsonb;
  v_note text;
  v_crop text;
begin
  if coalesce(cardinality(p_loan_ids), 0) = 0 then perform public.fail('items_invalid'); end if;
  perform public.check_photo(p_photo_path, v_user);
  select result into v_check from public.recognitions
   where id = p_check_id and user_id = v_user and kind = 'return';
  for v_loan in
    select * from public.loans
     where id = any (p_loan_ids) and ended_at is null
       and (user_id = v_user or public.is_manager())
     order by tool_id for update
  loop
    update public.loans
       set ended_at = now(), end_reason = 'returned', return_photo_path = p_photo_path
     where id = v_loan.id;
    v_crop := p_crops ->> v_loan.id::text;
    if v_crop is not null then perform public.check_photo(v_crop, v_user); end if;
    update public.tools set status = 'available', photo_path = coalesce(v_crop, photo_path)
     where id = v_loan.tool_id;
    select case
             when c ->> 'seen' = 'no' then 'Bırakma fotoğrafında görünmüyordu'
             when c ->> 'missing' is not null then 'Fotoğrafta eksik görünen: ' || (c ->> 'missing')
           end
      into v_note
      from jsonb_array_elements(coalesce(v_check, '[]')) c
     where c ->> 'loan_id' = v_loan.id::text;
    insert into public.tool_events (tool_id, actor_id, kind, photo_path, note)
    values (v_loan.tool_id, v_user, 'returned', p_photo_path, v_note);
    v_count := v_count + 1;
  end loop;
  -- Biri bile başkasına geçmişse hepsi geri alınır, kullanıcı listeyi yeniler.
  if v_count <> (select count(distinct x) from unnest(p_loan_ids) x) then
    perform public.fail('loan_gone');
  end if;
end $$;
revoke all on function public.return_tools(uuid[], text, uuid, jsonb) from public, anon;
grant execute on function public.return_tools(uuid[], text, uuid, jsonb) to authenticated;
