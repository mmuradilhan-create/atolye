-- Kod girişinde yanlış denemenin sınırı yoktu. Adresin kendisi değil özeti durur (enter), bir saat
-- sonra silinir. Okuma kuralı bilerek yok.
create table public.code_tries (
  source text primary key,
  failed integer not null,
  since timestamptz not null default now()
);
alter table public.code_tries enable row level security;
revoke all on public.code_tries from anon, authenticated;

-- peek_code gibidir; bir adresten saatte 60 yanlış koddan sonra bakmayı keser. Aynı atölyenin
-- telefonları aynı adresten çıktığı için sınır geniştir ve doğru kod sayılmaz.
create function public.try_code(p_code text, p_source text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_failed integer;
  v_found jsonb;
begin
  delete from public.code_tries where since < now() - interval '1 hour';
  -- Deneme bakmadan önce yazılır; sonra yazılsaydı aynı anda gelenler birbirini görmezdi.
  insert into public.code_tries as t (source, failed) values (p_source, 1)
  on conflict (source) do update set failed = t.failed + 1
  returning t.failed into v_failed;
  if v_failed > 60 then return jsonb_build_object('state', 'too_many_tries'); end if;
  v_found := public.peek_code(p_code);
  if v_found is not null then
    update public.code_tries set failed = failed - 1 where source = p_source;
  end if;
  return v_found;
end $$;

revoke all on function public.try_code(text, text) from public, anon, authenticated;
grant execute on function public.try_code(text, text) to service_role;
