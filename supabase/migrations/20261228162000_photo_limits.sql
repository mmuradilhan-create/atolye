-- Tanıma masrafının sınırı. Yer Claude'a sorulmadan önce ayrılır; sonra yazılsaydı aynı anda
-- gelen istekler birbirini görmez, sınır aşılırdı.

-- Son 30 günde atölyenin yapabileceği tanıma ve bırakma kontrolü.
alter table public.workshops add column monthly_photos integer not null default 1500
  check (monthly_photos >= 0);

create function public.start_recognition(p_user uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_workshop public.workshops;
  v_id uuid;
begin
  -- Aynı atölyenin istekleri sıraya girer.
  select w.* into v_workshop from public.workshops w
    join public.profiles p on p.workshop_id = w.id
   where p.id = p_user and p.active for update of w;
  if not found then perform public.fail('not_member'); end if;
  if (select count(*) from public.recognitions
       where user_id = p_user and created_at > now() - interval '1 day') >= 80 then
    perform public.fail('daily_limit');
  end if;
  if (select count(*) from public.recognitions
       where workshop_id = v_workshop.id and created_at > now() - interval '30 days')
     >= v_workshop.monthly_photos then
    perform public.fail('monthly_limit');
  end if;
  -- Sonuç gelmeden yarıda kalan istek de sayılır.
  insert into public.recognitions (user_id, workshop_id, kind, error)
  values (p_user, v_workshop.id, p_kind, 'pending') returning id into v_id;
  return v_id;
end $$;

revoke all on function public.start_recognition(uuid, text) from public, anon, authenticated;
grant execute on function public.start_recognition(uuid, text) to service_role;
