-- Disposable test database only. Use two seeded test accounts.
begin;
do $$
declare u uuid; v uuid; p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); r uuid; receipt jsonb; files jsonb; spec jsonb;
begin
 select id into strict u from auth.users order by id limit 1;
 select id into strict v from auth.users order by id offset 1 limit 1;
 insert into public.video_projects(id,user_id,title) values(p,u,'Fixture A'),(q,v,'Fixture B');
 files:=jsonb_build_array(jsonb_build_object('name','final.mp4','role','master','sha256',repeat('a',64),'bytes',12));
 spec:='{"brand":"Fixture","brief":"Product reveal","fps":24,"frames":24,"shots":[{"source":"supplied","start":0,"end":24,"direction":"hold"}],"deliverables":[{"name":"final.mp4","width":1920,"height":1080}]}';
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',u::text,true);
 receipt:=public.avt_save_brand_run_v1(p,'fixture/v1',spec,files);
 r:=(receipt->>'run_id')::uuid;
 if r is null or receipt->>'state'<>'incomplete' then raise exception 'receipt missing'; end if;
 if public.avt_save_brand_run_v1(p,'fixture/v1',spec,files) is distinct from receipt then raise exception 'replay failed'; end if;
 perform set_config('request.jwt.claim.sub',v::text,true);
 if exists(select 1 from public.avt_brand_run_status where run_id=r) then raise exception 'cross account read'; end if;
 begin
   perform public.avt_save_brand_run_v1(p,'foreign',spec,files);
   raise exception 'cross account write';
 exception when raise_exception then if sqlerrm<>'Project unavailable' then raise; end if; end;
 if public.avt_save_brand_run_v1(q,'fixture/v1',spec,files)->>'run_id'=r::text then raise exception 'shared run'; end if;
end $$;
rollback;