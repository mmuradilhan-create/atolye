-- Bırakma uyarıları kısaldı: alet geçmişinde yanda fotoğraf durduğu için uzun yazı alt satıra
-- taşıyordu. İşlevde uyarı metinlerinden başka değişen bir şey yok; eski kayıtlar da kısaltılır.

create or replace function public.return_tools(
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
  -- Telefonun söylediği kontrolden sonra bir tane daha yapıldıysa o geçerlidir; işine gelen seçilemez.
  select r.result into v_check from public.recognitions r
   where r.user_id = v_user and r.kind = 'return' and r.result is not null
     and r.created_at >= (select c.created_at from public.recognitions c
                           where c.id = p_check_id and c.user_id = v_user and c.kind = 'return')
   order by r.created_at desc limit 1;
  for v_loan in
    select * from public.loans
     where id = any (p_loan_ids) and workshop_id = public.my_workshop() and ended_at is null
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
             when c ->> 'seen' = 'no' then 'Fotoğrafta yok'
             when c ->> 'missing' is not null then 'Takımda eksik: ' || (c ->> 'missing')
             when c ->> 'seen' = 'unsure' then 'Fotoğrafta net değil'
           end
      into v_note
      from jsonb_array_elements(coalesce(v_check, '[]')) c
     where c ->> 'loan_id' = v_loan.id::text;
    if not found then v_note := 'Fotoğraf kontrol edilmedi'; end if;
    insert into public.tool_events (tool_id, actor_id, kind, photo_path, note)
    values (v_loan.tool_id, v_user, 'returned', p_photo_path, v_note);
    v_count := v_count + 1;
  end loop;
  -- Cevabı telefona ulaşmamış bırakma aynı fotoğrafla yeniden gelir; iş zaten bitmiştir.
  if v_count = 0 and not exists (
    select 1 from unnest(p_loan_ids) x left join public.loans l
      on l.id = x and l.return_photo_path = p_photo_path where l.id is null) then
    return;
  end if;
  -- Biri bile başkasına geçmişse hepsi geri alınır, kullanıcı listeyi yeniler.
  if v_count <> (select count(distinct x) from unnest(p_loan_ids) x) then
    perform public.fail('loan_gone');
  end if;
end $$;

update public.tool_events set note = case
    when note = 'Bırakma fotoğrafında görünmüyordu' then 'Fotoğrafta yok'
    when note = 'Bırakma fotoğrafında net görünmüyordu' then 'Fotoğrafta net değil'
    when note = 'Fotoğraf kontrol edilmeden bırakıldı' then 'Fotoğraf kontrol edilmedi'
    else replace(note, 'Fotoğrafta eksik görünen: ', 'Takımda eksik: ')
  end
 where kind = 'returned' and (note in ('Bırakma fotoğrafında görünmüyordu',
         'Bırakma fotoğrafında net görünmüyordu', 'Fotoğraf kontrol edilmeden bırakıldı')
       or note like 'Fotoğrafta eksik görünen: %');
