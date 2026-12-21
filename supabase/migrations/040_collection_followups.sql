begin;
create table public.ss_collection_followups(
 business_id uuid not null references public.business_profiles(id),
 customer_id uuid not null references public.customers(id) on delete cascade,
 due date not null,
 changed_by uuid not null references auth.users(id),
 changed_at timestamptz not null default now(),
 primary key(business_id,customer_id)
);
alter table public.ss_collection_followups enable row level security;
revoke all on public.ss_collection_followups from public,anon,authenticated;

-- A date is an explicit follow-up, never a payment allocation or contractual deadline.
create function public.ss_follow_up(p_business uuid,p_customer uuid,p_due date)
returns void language plpgsql security definer set search_path='' as $$
declare balance numeric;
begin
 if auth.uid() is null or public.is_business_member(p_business) is not true or
 public.has_business_role(p_business,array['owner','admin','staff']) is not true
 then raise insufficient_privilege; end if;
 balance:=(public.ss_customer_ledger_page(p_business,p_customer,null,null,0,1)->'totals'->>'closing_balance')::numeric;
 if p_due is null then
   delete from public.ss_collection_followups where business_id=p_business and customer_id=p_customer;
 elsif balance is null or balance<=0 then raise exception 'no outstanding balance';
 else
   insert into public.ss_collection_followups(business_id,customer_id,due,changed_by)
   values(p_business,p_customer,p_due,auth.uid())
   on conflict(business_id,customer_id) do update set due=excluded.due,changed_by=auth.uid(),changed_at=now()
   where ss_collection_followups.due<>excluded.due;
 end if;
end $$;

create function public.ss_follow_up_agenda(p_business uuid,p_through date)
returns table(customer_id uuid,customer_name text,due date,balance text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.is_business_member(p_business) is not true
 then raise insufficient_privilege; end if;
 return query with current_balances as materialized (
 select f.customer_id,c.full_name::text,f.due,
 (public.ss_customer_ledger_page(f.business_id,f.customer_id,null,null,0,1)->'totals'->>'closing_balance')::numeric as amount
 from public.ss_collection_followups f join public.customers c on c.id=f.customer_id and c.business_id=f.business_id
 where f.business_id=p_business and f.due<=p_through
 )
 select b.customer_id,b.full_name,b.due,b.amount::text from current_balances b where b.amount>0 order by b.due,b.customer_id;
end $$;
revoke all on function public.ss_follow_up(uuid,uuid,date),public.ss_follow_up_agenda(uuid,date) from public,anon,authenticated;
grant execute on function public.ss_follow_up(uuid,uuid,date),public.ss_follow_up_agenda(uuid,date) to authenticated;
commit;
