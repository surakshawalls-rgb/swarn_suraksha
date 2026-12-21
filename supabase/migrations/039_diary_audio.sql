begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ss-diary-audio','ss-diary-audio',false,20971520,array['audio/webm','audio/mp4','audio/ogg']);

create table public.ss_diary_audio(
 id uuid primary key,
 note_id uuid not null references public.ss_diary(id),
 uploader uuid not null default auth.uid() references auth.users(id),
 path text not null unique,
 ready boolean not null default false,
 created_at timestamptz not null default now()
);
create index ss_audio_parent on public.ss_diary_audio(note_id);
alter table public.ss_diary_audio enable row level security;
revoke all on public.ss_diary_audio from public,anon,authenticated;
grant select on public.ss_diary_audio to authenticated;
create policy audio_read on public.ss_diary_audio for select to authenticated using(
 (ready or uploader=auth.uid()) and exists(
 select from public.ss_diary n where n.id=note_id and n.content->>'folder'<>'trash')
);

create function public.ss_audio_action(p_note uuid,p_id uuid,p_action text,p_ext text)
returns text language plpgsql security definer set search_path='' as $$
declare n public.ss_diary; a public.ss_diary_audio; actor uuid:=auth.uid(); target text;
begin
 select * into n from public.ss_diary where id=p_note for update;
 if not found or actor is null or n.content->>'folder' is not distinct from 'trash'
 or (n.business_id is null and n.author_id<>actor)
 or (n.business_id is not null and (
   public.is_business_member(n.business_id) is not true or
   public.has_business_role(n.business_id,array['admin','owner','staff']) is not true or
   (n.author_id<>actor and public.has_business_role(n.business_id,array['admin','owner']) is not true)
 )) then raise insufficient_privilege; end if;
 if p_ext is null or p_ext not in ('webm','mp4','ogg') then raise exception 'invalid format'; end if;
 target:=coalesce('business/'||n.business_id,'personal/'||actor)||'/'||n.id||'/'||p_id||'.'||p_ext;
 select * into a from public.ss_diary_audio where id=p_id and note_id=n.id and path=target;
 if p_action='reserve' then
   if not found then
     if (select count(*) from public.ss_diary_audio where note_id=n.id)>=5 then raise exception 'attachment limit'; end if;
     insert into public.ss_diary_audio(id,note_id,path) values(p_id,n.id,target);
   elsif a.uploader<>actor then raise insufficient_privilege;
   end if;
 elsif a.id is null then raise insufficient_privilege;
 elsif p_action='confirm' and a.uploader=actor and exists(
   select from storage.objects where bucket_id='ss-diary-audio' and name=target
 ) then update public.ss_diary_audio set ready=true where id=p_id;
 elsif p_action='forget' and not exists(
   select from storage.objects where bucket_id='ss-diary-audio' and name=target
 ) then delete from public.ss_diary_audio where id=p_id;
 else raise exception 'unexpected attachment state';
 end if;
 return target;
end $$;
revoke all on function public.ss_audio_action(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.ss_audio_action(uuid,uuid,text,text) to authenticated;

create policy diary_audio_download on storage.objects for select to authenticated using(
 bucket_id='ss-diary-audio' and exists(select from public.ss_diary_audio a where a.path=name)
);
create policy diary_audio_upload on storage.objects for insert to authenticated with check(
 bucket_id='ss-diary-audio' and exists(
 select from public.ss_diary_audio a join public.ss_diary n on n.id=a.note_id
 where a.path=name and not a.ready and a.uploader=auth.uid() and
 (n.business_id is null or public.has_business_role(n.business_id,array['owner','admin','staff'])))
);
create policy diary_audio_remove on storage.objects for delete to authenticated using(
 bucket_id='ss-diary-audio' and exists(
 select from public.ss_diary_audio a join public.ss_diary n on n.id=a.note_id
 where a.path=name and (n.business_id is null or
 public.has_business_role(n.business_id,array['owner','admin']) or
 (n.author_id=auth.uid() and public.has_business_role(n.business_id,array['staff']))))
);
commit;
