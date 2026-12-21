begin;
create table public.ss_estimates(
 id uuid primary key,
 business_id uuid not null references public.business_profiles(id),
 author_id uuid not null default auth.uid() references auth.users(id),
 number bigint generated always as identity,
 previous uuid references public.ss_estimates(id),
 shop text not null,
 details jsonb not null check(octet_length(details::text)<=131072),
 total numeric(18,2) not null,
 created_at timestamptz not null default now(),
 accepted_at timestamptz,
 accepted_by uuid references auth.users(id)
);
create index ss_estimates_history on public.ss_estimates(business_id,created_at desc);
alter table public.ss_estimates enable row level security;
revoke all on public.ss_estimates from public,anon,authenticated;
grant select on public.ss_estimates to authenticated;
create policy estimate_read on public.ss_estimates for select to authenticated using(
 public.is_business_member(business_id) and public.has_business_role(business_id,array['owner','admin','staff'])
);

create function public.ss_finalize_estimate(p_id uuid,p_business uuid,p_previous uuid,p_details jsonb,p_expected numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare l jsonb; w numeric; r numeric; m numeric; subtotal numeric:=0; gst numeric; amount numeric; title text;
begin
 if auth.uid() is null or public.is_business_member(p_business) is not true or
 public.has_business_role(p_business,array['owner','admin','staff']) is not true then raise insufficient_privilege; end if;
 if exists(select from public.ss_estimates where id=p_id and author_id=auth.uid() and business_id=p_business
   and previous is not distinct from p_previous and details=p_details and total=p_expected) then return p_id; end if;
 if p_previous is not null and not exists(select from public.ss_estimates where id=p_previous and business_id=p_business)
 then raise insufficient_privilege; end if;
 if coalesce(p_details->>'valid','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or (p_details->>'valid')::date<(now() at time zone 'Asia/Kolkata')::date
 or coalesce(p_details->>'gst','')!~'^(10|[1-9])$' or coalesce(jsonb_array_length(p_details->'lines'),0) not between 1 and 100
 then raise exception 'invalid estimate'; end if;
 gst:=(p_details->>'gst')::numeric;
 for l in select value from jsonb_array_elements(p_details->'lines') loop
   if coalesce(l->>'metal','') not in ('gold','silver') or coalesce(trim(l->>'description'),'')=''
     or coalesce(trim(l->>'purity'),'')='' or coalesce(l->>'grams','')!~'^[0-9]{1,10}([.][0-9]{1,4})?$'
     or coalesce(l->>'rate','')!~'^[0-9]{1,10}([.][0-9]{1,4})?$'
     or coalesce(l->>'making','')!~'^[0-9]{1,3}([.][0-9]{1,2})?$'
   then raise exception 'invalid line'; end if;
   w:=(l->>'grams')::numeric; r:=(l->>'rate')::numeric; m:=(l->>'making')::numeric;
   if w<=0 or r<=0 or m>100 or (l->>'metal'='silver' and m<>0) then raise exception 'invalid price'; end if;
   subtotal:=subtotal+round(w*r+round(w*r*m/100,2),2);
 end loop;
 amount:=subtotal+round(subtotal*gst/100,2);
 if amount is distinct from p_expected then raise exception 'total mismatch'; end if;
 select business_name into strict title from public.business_profiles where id=p_business;
 insert into public.ss_estimates(id,business_id,previous,shop,details,total)
 values(p_id,p_business,p_previous,title,p_details,amount);
 return p_id;
end $$;
create function public.ss_accept_estimate(p_id uuid,p_business uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.is_business_member(p_business) is not true or
 public.has_business_role(p_business,array['owner','admin','staff']) is not true then raise insufficient_privilege; end if;
 update public.ss_estimates set accepted_at=coalesce(accepted_at,now()),accepted_by=coalesce(accepted_by,auth.uid())
 where id=p_id and business_id=p_business and (details->>'valid')::date>=(now() at time zone 'Asia/Kolkata')::date;
 if not found then raise exception 'expired or missing estimate'; end if;
end $$;
revoke all on function public.ss_finalize_estimate(uuid,uuid,uuid,jsonb,numeric),public.ss_accept_estimate(uuid,uuid) from public,anon,authenticated;
grant execute on function public.ss_finalize_estimate(uuid,uuid,uuid,jsonb,numeric),public.ss_accept_estimate(uuid,uuid) to authenticated;
commit;
