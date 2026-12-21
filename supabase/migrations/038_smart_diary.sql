begin;
create table public.ss_diary (
 id uuid primary key,
 author_id uuid not null default auth.uid() references auth.users(id),
 business_id uuid references public.business_profiles(id),
 content jsonb not null check (
   jsonb_typeof(content)='object' and content @> '{"format":1}' and
   jsonb_typeof(content->'blocks') is not distinct from 'array' and
   octet_length(content::text)<=262144
 ),
 version integer not null default 1,
 mutation uuid not null,
 updated_at timestamptz not null default now()
);
create index ss_diary_personal on public.ss_diary(author_id,updated_at desc) where business_id is null;
create index ss_diary_business on public.ss_diary(business_id,updated_at desc) where business_id is not null;
alter table public.ss_diary enable row level security;
revoke all on public.ss_diary from public,anon,authenticated;
grant select on public.ss_diary to authenticated;
create policy diary_read on public.ss_diary for select to authenticated using (
 (business_id is null and author_id=auth.uid()) or
 (business_id is not null and public.is_business_member(business_id))
);

-- Only this function writes. Lock the current row before comparing versions.
create function public.ss_save_diary(p_id uuid,p_business uuid,p_content jsonb,p_version integer,p_mutation uuid,p_actor uuid)
returns public.ss_diary language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); r public.ss_diary;
begin
 if actor is null or actor is distinct from p_actor or (p_business is not null and
   (public.is_business_member(p_business) is not true or
    public.has_business_role(p_business,array['owner','admin','staff']) is not true))
 then raise insufficient_privilege; end if;
 if p_version=0 then
   insert into public.ss_diary(id,author_id,business_id,content,mutation)
   values(p_id,actor,p_business,p_content,p_mutation)
   on conflict(id) do nothing returning * into r;
   if found then return r; end if;
 end if;
 select * into r from public.ss_diary where id=p_id and business_id is not distinct from p_business for update;
 if not found or (r.author_id<>actor and (p_business is null or
   public.has_business_role(p_business,array['owner','admin']) is not true))
 then raise insufficient_privilege; end if;
 if r.mutation=p_mutation and r.content=p_content then return r; end if;
 if r.version is distinct from p_version then raise exception 'diary_conflict'; end if;
 update public.ss_diary set content=p_content,version=version+1,mutation=p_mutation,updated_at=clock_timestamp()
 where id=p_id returning * into r;
 return r;
end $$;
revoke all on function public.ss_save_diary(uuid,uuid,jsonb,integer,uuid,uuid) from public,anon,authenticated;
grant execute on function public.ss_save_diary(uuid,uuid,jsonb,integer,uuid,uuid) to authenticated;
commit;
