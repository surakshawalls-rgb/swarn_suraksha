begin;
alter table public.ss_estimates add column sale_id uuid unique references public.ss_sales(id),
 add column converted_by uuid references auth.users(id),add column converted_at timestamptz;

create function public.ss_convert_estimate(p_estimate uuid,p_business_id uuid,p_customer_id uuid,
 p_idempotency_key uuid,p_lines jsonb,p_exchanges jsonb,p_payments jsonb,p_excess_action text,p_excess_refund_method text)
returns uuid language plpgsql security definer set search_path='' as $$
declare q public.ss_estimates; result uuid; item jsonb; source jsonb; i integer:=0;
begin
 if auth.uid() is null or public.is_business_member(p_business_id) is not true or
 public.has_business_role(p_business_id,array['owner','admin']) is not true then raise insufficient_privilege; end if;
 select * into q from public.ss_estimates where business_id=p_business_id and id=p_estimate for update;
 if not found or q.accepted_at is null then raise exception 'accepted estimate required'; end if;
 if q.sale_id is not null then
   if exists(select from public.ss_sales where id=q.sale_id and idempotency_key=p_idempotency_key)
   then return q.sale_id; end if;
   raise exception 'estimate already converted';
 end if;
 if (q.details->>'valid')::date<(now() at time zone 'Asia/Kolkata')::date
 or jsonb_array_length(p_lines) is distinct from jsonb_array_length(q.details->'lines') then raise exception 'expired or changed estimate'; end if;
 for item in select value from jsonb_array_elements(p_lines) loop
   source:=q.details->'lines'->i;
   if item->>'metal' is distinct from source->>'metal'
    or item->>'item_description' is distinct from trim(source->>'description')
    or (item->>'metal'='gold' and item->>'purity' is distinct from source->>'purity')
    or (item->>'net_weight_g')::numeric is distinct from (source->>'grams')::numeric
    or (item->>'making_charge_percent')::numeric is distinct from (source->>'making')::numeric
    or (item->>'gst_percent')::numeric is distinct from (q.details->>'gst')::numeric
    or not exists(select from public.ss_metal_rate_snapshots r where r.business_id=p_business_id
       and r.id=(item->>'rate_snapshot_id')::uuid and r.shop_sell_rate=(source->>'rate')::numeric)
   then raise exception 'revise estimate before changing items or rates'; end if;
   i:=i+1;
 end loop;
 -- Never associate an independently posted sale with a quote.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':'||p_idempotency_key::text,0));
 if exists(select from public.ss_sales where business_id=p_business_id and idempotency_key=p_idempotency_key)
 then raise exception 'sale key already used'; end if;
 result:=public.ss_post_sale_with_exchange(p_business_id,p_customer_id,p_idempotency_key,p_lines,p_exchanges,p_payments,p_excess_action,p_excess_refund_method);
 if not exists(select from public.ss_sales where id=result and business_id=p_business_id and subtotal=q.total
   and idempotency_key=p_idempotency_key) then raise exception 'estimate total mismatch'; end if;
 update public.ss_estimates set sale_id=result,converted_by=auth.uid(),converted_at=now() where id=q.id;
 return result;
end $$;
revoke all on function public.ss_convert_estimate(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.ss_convert_estimate(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb,text,text) to authenticated;
commit;
