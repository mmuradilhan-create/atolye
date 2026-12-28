-- Bırakma fotoğrafı da kontrol edilir: görünmeyen alet kişinin üstünde kalır; kişi yine de
-- "bıraktım" derse bu, aletin geçmişine yazılır.

alter table public.recognitions
  add column kind text not null default 'take' check (kind in ('take', 'return'));

-- check-return fonksiyonu neyin geri gelmesi gerektiğini buradan okur.
grant select on public.loans, public.checkouts to service_role;

-- p_check_id isteğe bağlıdır: eski sürüm uygulamalar iki parametreyle çağırmayı sürdürür.
drop function public.return_tools(uuid[], text);
create function public.return_tools(
  p_loan_ids uuid[], p_photo_path text, p_check_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.require_member();
  v_loan public.loans;
  v_count integer := 0;
  v_check jsonb;
  v_note text;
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
    update public.tools set status = 'available' where id = v_loan.tool_id;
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
revoke all on function public.return_tools(uuid[], text, uuid) from public, anon;
grant execute on function public.return_tools(uuid[], text, uuid) to authenticated;
