\set ON_ERROR_STOP on
insert into public.customer_designs values ('SK-0000000000000001'),('SK-0000000000000002'),('SK-0000000000000003');
set role service_role;
do $$
declare
  receipt jsonb:='{"shop_id":1,"receipt_id":101,"etsy_status":"paid","is_paid":true,"is_canceled":false,"has_refunds":false,"updated_at_etsy":"2026-12-30T10:00:00Z"}';
  items jsonb:='[{"transaction_id":11,"listing_id":4615287450,"quantity":1,"title":"Synthetic","reference_state":"missing","candidate_design_id":null}]';
  other jsonb;
  result jsonb;
begin
  perform public.m2_ingest_etsy_receipt(receipt,items,null,null);
  if exists(select 1 from public.production_jobs) then raise exception 'Unmatched order created job'; end if;
  result:=public.m2_correct_etsy_design(receipt,items,11,'SK-0000000000000001');
  if result->>'corrected'<>'true' then raise exception 'Correction failed'; end if;
  perform public.m2_ingest_etsy_receipt(receipt,items,null,null);
  if not exists(select 1 from public.etsy_order_items where receipt_id=101 and design_id='SK-0000000000000001' and match_state='matched') then raise exception 'Sync lost correction'; end if;
  result:=public.m2_correct_etsy_design(receipt,items,11,'SK-0000000000000001');
  if result->>'alreadyCorrected'<>'true' then raise exception 'Retry not idempotent'; end if;
  begin
    perform public.m2_correct_etsy_design(receipt,items,11,'SK-0000000000000002');
    raise exception 'Unexpected reassignment' using errcode='ZZ999';
  exception when raise_exception then null; end;
  other:=jsonb_set(receipt,'{receipt_id}','102');
  perform public.m2_ingest_etsy_receipt(other,jsonb_set(jsonb_set(items,'{0,reference_state}','"candidate"'),'{0,candidate_design_id}','"SK-0000000000000001"'),null,null);
  if exists(select 1 from public.production_jobs where receipt_id=102) then raise exception 'Duplicate design job'; end if;
  begin
    perform public.m2_correct_etsy_design(other,items,11,'SK-0000000000000001');
    raise exception 'Duplicate correction accepted' using errcode='ZZ999';
  exception when raise_exception then null; end;
  perform public.m2_ingest_etsy_receipt(jsonb_set(jsonb_set(receipt,'{has_refunds}','true'),'{updated_at_etsy}','"2026-12-30T11:00:00Z"'),items,null,null);
  perform public.m2_ingest_etsy_receipt(receipt,items,null,null);
  if not exists(select 1 from public.production_jobs where receipt_id=101 and status='hold') or
     not exists(select 1 from public.etsy_receipts where receipt_id=101 and has_refunds) then raise exception 'Stale paid snapshot revived refunded job'; end if;
  begin
    perform public.m2_correct_etsy_design(receipt,items,11,'SK-0000000000000001');
    raise exception 'Stale correction accepted' using errcode='ZZ999';
  exception when raise_exception then null; end;
  other:=jsonb_set(receipt,'{receipt_id}','103');
  begin
    perform public.m2_correct_etsy_design(other,jsonb_set(items,'{0,quantity}','2'),11,'SK-0000000000000002');
    raise exception 'Multi-unit correction accepted' using errcode='ZZ999';
  exception when raise_exception then null; end;
  raise notice 'PASS: correction, repeated sync, idempotent retry, no reassignment, duplicate, refund, stale snapshot, quantity';
end $$;
reset role;
do $$ begin
  if has_table_privilege('anon','public.etsy_design_corrections','select') or has_function_privilege('authenticated','public.m2_correct_etsy_design(jsonb,jsonb,bigint,text)','execute') then raise exception 'Browser access granted';end if;
end $$;
