begin;
create table public.ss_spot_hourly (
  bucket bigint primary key,
  "time" bigint not null,
  gold double precision not null check(gold>0),
  silver double precision not null check(silver>0)
);
alter table public.ss_spot_hourly enable row level security;
revoke all on public.ss_spot_hourly from public, anon, authenticated;
grant select,insert,update,delete on public.ss_spot_hourly to service_role;

-- Last observed quote per IST hour. Never manufacture quotes for unobserved periods.
create function public.ss_record_spot() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  insert into public.ss_spot_hourly
    select distinct on (bucket) bucket,t,g,s from (
      select ((p->>'time')::bigint+19800000)/3600000 bucket,
        (p->>'time')::bigint t,(p->>'gold')::float8 g,(p->>'silver')::float8 s
      from jsonb_array_elements(new.points) p
    ) q order by bucket,t desc
    on conflict(bucket) do update set "time"=excluded."time",gold=excluded.gold,silver=excluded.silver
    where excluded."time">public.ss_spot_hourly."time";
  delete from public.ss_spot_hourly where "time"<extract(epoch from now()-interval '31 days')*1000;
  return new;
end $$;
revoke execute on function public.ss_record_spot() from public, anon, authenticated;
create trigger spot_history after update of points on public.ss_spot_cache
for each row execute function public.ss_record_spot();
update public.ss_spot_cache set points=points where id;
commit;
