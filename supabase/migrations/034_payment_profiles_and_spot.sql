begin;
-- One receiving profile per shop. Only QR images and receiving details belong here.
create table public.ss_payment_profiles (
  business_id uuid primary key references public.business_profiles(id) on delete cascade,
  qr text not null default '' check (qr = '' or (length(qr) <= 1400000 and qr ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$')),
  upi text not null default '' check (length(upi)<=120),
  beneficiary text not null default '' check(length(beneficiary)<=100),
  bank text not null default '' check(length(bank)<=100),
  account_no text not null default '' check(account_no='' or account_no ~ '^[0-9]{6,24}$'),
  ifsc text not null default '' check(ifsc='' or ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
);
alter table public.ss_payment_profiles enable row level security;
revoke all on public.ss_payment_profiles from public, anon, authenticated;
grant select, insert, update on public.ss_payment_profiles to authenticated;
create policy read_receiving_details on public.ss_payment_profiles for select to authenticated
using (public.is_business_member(business_id) and exists (
  select 1 from public.business_members m where m.business_id=ss_payment_profiles.business_id
  and m.user_id=auth.uid() and m.status='active' and m.role in ('owner','admin','staff')
));
create policy owner_edits_receiving_details on public.ss_payment_profiles for all to authenticated
using (public.is_business_member(business_id) and exists (
  select 1 from public.business_members m where m.business_id=ss_payment_profiles.business_id
  and m.user_id=auth.uid() and m.status='active' and m.role='owner'
));

-- A single atomic lease across all edge instances. No client writes or direct reads.
create table public.ss_spot_cache (
  id boolean primary key default true check(id),
  next_fetch timestamptz not null default '-infinity',
  points jsonb not null default '[]'::jsonb
);
alter table public.ss_spot_cache enable row level security;
revoke all on public.ss_spot_cache from public, anon, authenticated;
grant select,update on public.ss_spot_cache to service_role;
insert into public.ss_spot_cache default values;
create function public.ss_claim_spot() returns jsonb language plpgsql security invoker set search_path='' as $$
declare claimed boolean; snapshot public.ss_spot_cache;
begin
  update public.ss_spot_cache set next_fetch=clock_timestamp()+interval '35 seconds'
    where id and next_fetch<=clock_timestamp() returning * into snapshot;
  claimed:=found;
  if not claimed then select * into snapshot from public.ss_spot_cache where id; end if;
  return jsonb_build_object('claimed',claimed,'lease',snapshot.next_fetch,'points',snapshot.points);
end $$;
revoke execute on function public.ss_claim_spot() from public, anon, authenticated;
grant execute on function public.ss_claim_spot() to service_role;
commit;
