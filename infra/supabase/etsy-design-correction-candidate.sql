-- Additive correction ledger and atomic receipt reconciliation. Apply only after synthetic CI.
-- No customer data in this migration. Service-role-only, invoker functions.
create table public.etsy_design_corrections (
  shop_id bigint not null, receipt_id bigint not null, transaction_id bigint not null,
  listing_id bigint not null check(listing_id>0),
  original_reference_state text not null check(original_reference_state in ('candidate','missing','invalid','ambiguous')),
  original_candidate_id text check(original_candidate_id is null or original_candidate_id ~ '^SK-[0-9A-F]{16}$'),
  corrected_design_id text not null references public.customer_designs(design_id) on delete restrict,
  confirmed_at timestamptz not null default now(),
  primary key(shop_id,receipt_id,transaction_id),
  unique(corrected_design_id),
  foreign key(shop_id,receipt_id,transaction_id) references public.etsy_order_items(shop_id,receipt_id,transaction_id) on delete restrict
);
alter table public.etsy_design_corrections enable row level security;
revoke all on public.etsy_design_corrections from public,anon,authenticated;
grant select,insert on public.etsy_design_corrections to service_role;

CREATE OR REPLACE FUNCTION public.m2_ingest_etsy_receipt(p_receipt jsonb, p_items jsonb, p_webhook_id text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  shop_id_value bigint;
  receipt_id_value bigint;
  paid_value boolean;
  canceled_value boolean;
  refund_value boolean;
  v_item jsonb;
  v_candidate text;
  v_design text;
  v_match text;
  v_quantity integer;
  v_transaction_id bigint;
  v_matched integer := 0;
  v_needs_review integer := 0;
  v_jobs integer := 0;
  v_corrected text;
  v_original_state text;
  v_original_candidate text;
  v_prior public.etsy_receipts%rowtype;
begin
  if jsonb_typeof(p_receipt) <> 'object' or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) > 100 then
    raise exception 'Invalid receipt input';
  end if;

  shop_id_value := (p_receipt->>'shop_id')::bigint;
  receipt_id_value := (p_receipt->>'receipt_id')::bigint;
  paid_value := (p_receipt->>'is_paid')::boolean;
  canceled_value := (p_receipt->>'is_canceled')::boolean;
  refund_value := coalesce((p_receipt->>'has_refunds')::boolean,false);
  if shop_id_value is null or shop_id_value < 1 or receipt_id_value is null or
     receipt_id_value < 1 or paid_value is null or canceled_value is null or
     length(coalesce(p_receipt->>'etsy_status','')) > 80 then
    raise exception 'Invalid verified receipt fields';
  end if;

  -- Serialize all receipt ingest and correction operations, across API replicas.
  perform pg_advisory_xact_lock(734281, 20261230);
  select * into v_prior from public.etsy_receipts where shop_id=shop_id_value and receipt_id=receipt_id_value;
  -- A late paid snapshot must never revive a previously canceled/refunded order.
  if found and ((v_prior.updated_at_etsy is not null and
      ((p_receipt->>'updated_at_etsy') is null or
       (p_receipt->>'updated_at_etsy')::timestamptz < v_prior.updated_at_etsy))
      or ((v_prior.is_canceled or v_prior.has_refunds) and paid_value and not canceled_value and not refund_value)) then
    return jsonb_build_object('receipt_id',receipt_id_value,'matched_items',0,
      'needs_review_items',1,'production_jobs',0,'payment_verified',false,'stale_snapshot',true);
  end if;

  if p_webhook_id is not null then
    if length(p_webhook_id) not between 1 and 128 or
       p_event_type not in ('order.paid','order.canceled','order.shipped','order.delivered') then
      raise exception 'Invalid verified webhook fields';
    end if;
    insert into public.etsy_webhook_deliveries(webhook_id,shop_id,receipt_id,event_type)
      values(p_webhook_id,shop_id_value,receipt_id_value,p_event_type)
      on conflict (webhook_id) do nothing;
    -- Even duplicate events re-check current Etsy state; ingestion is idempotent.
  end if;

  insert into public.etsy_receipts (
    shop_id,receipt_id,etsy_status,is_paid,is_canceled,has_refunds,
    grandtotal_amount,grandtotal_divisor,currency_code,
    created_at_etsy,updated_at_etsy,last_synced_at)
  values (
    shop_id_value,receipt_id_value,p_receipt->>'etsy_status',paid_value,canceled_value,refund_value,
    (p_receipt->>'grandtotal_amount')::bigint,
    (p_receipt->>'grandtotal_divisor')::int,
    p_receipt->>'currency_code',
    (p_receipt->>'created_at_etsy')::timestamptz,
    (p_receipt->>'updated_at_etsy')::timestamptz,now())
  on conflict (shop_id,receipt_id) do update set
    etsy_status=excluded.etsy_status,is_paid=excluded.is_paid,
    is_canceled=excluded.is_canceled,has_refunds=excluded.has_refunds,
    grandtotal_amount=excluded.grandtotal_amount,grandtotal_divisor=excluded.grandtotal_divisor,
    currency_code=excluded.currency_code,created_at_etsy=excluded.created_at_etsy,
    updated_at_etsy=excluded.updated_at_etsy,last_synced_at=now();

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_transaction_id := (v_item->>'transaction_id')::bigint;
    v_quantity := (v_item->>'quantity')::integer;
    v_candidate := v_item->>'candidate_design_id';
    if v_transaction_id is null or v_transaction_id < 1 or
       v_quantity is null or v_quantity not between 1 and 1000 then
      raise exception 'Invalid Etsy transaction';
    end if;

    v_design := null;
    v_original_state := v_item->>'reference_state';
    v_original_candidate := v_candidate;
    v_match := v_original_state;
    -- Durable correction is valid only for the exact Etsy transaction and
    -- original reference, or when Etsy itself now supplies the corrected ID.
    select c.corrected_design_id into v_corrected from public.etsy_design_corrections c
      where c.shop_id=shop_id_value and c.receipt_id=receipt_id_value and c.transaction_id=v_transaction_id
      and c.listing_id=(v_item->>'listing_id')::bigint and v_quantity=1
      and ((c.original_reference_state=v_original_state and c.original_candidate_id is not distinct from v_original_candidate)
          or (v_original_state='candidate' and v_original_candidate=c.corrected_design_id));
    if found then
      v_candidate:=v_corrected;
      v_match:='candidate';
    elsif exists(select 1 from public.etsy_design_corrections c where c.shop_id=shop_id_value
       and c.receipt_id=receipt_id_value and c.transaction_id=v_transaction_id) then
      v_candidate:=null;
      v_match:='invalid';
    end if;
    if v_match not in ('candidate','missing','ambiguous','invalid') or v_match is null then
      raise exception 'Invalid personalization match status';
    end if;
    if v_match = 'candidate' then
      if v_candidate is null or v_candidate !~ '^SK-[0-9A-F]{16}$' then
        v_match := 'invalid';
      elsif exists (select 1 from public.customer_designs d where d.design_id=v_candidate) then
        v_design := v_candidate;
        if not paid_value or canceled_value or refund_value or
           (p_receipt->>'etsy_status') not in ('paid','completed') then
          v_match := 'payment_review';
        elsif v_quantity > 1 then
          v_match := 'multiple_units_review';
        elsif exists(select 1 from public.etsy_order_items i where i.design_id=v_candidate
          and (i.shop_id,i.receipt_id,i.transaction_id)<>(shop_id_value,receipt_id_value,v_transaction_id)
          and i.match_state='matched')
          or exists(select 1 from public.production_jobs j where j.design_id=v_candidate
          and (j.shop_id,j.receipt_id,j.transaction_id)<>(shop_id_value,receipt_id_value,v_transaction_id))
          or exists(select 1 from public.production_jobs j where j.shop_id=shop_id_value
          and j.receipt_id=receipt_id_value and j.transaction_id=v_transaction_id
          and j.design_id<>v_candidate) then
          v_design:=null;
          v_match:='ambiguous';
        else
          v_match := 'matched';
        end if;
      else
        v_match := 'design_not_found';
      end if;
    end if;

    insert into public.etsy_order_items(
      shop_id,receipt_id,transaction_id,listing_id,title,quantity,
      design_id,reference_state,match_state,last_synced_at)
    values(shop_id_value,receipt_id_value,v_transaction_id,
      (v_item->>'listing_id')::bigint,left(coalesce(v_item->>'title','Untitled'),180),
      v_quantity,v_design,v_original_state,v_match,now())
    on conflict (shop_id,receipt_id,transaction_id) do update set
      listing_id=excluded.listing_id,title=excluded.title,
      quantity=excluded.quantity,design_id=excluded.design_id,
      reference_state=excluded.reference_state,match_state=excluded.match_state,
      last_synced_at=now();

    if v_match <> 'matched' then
      -- A previously matched design may later be invalidated or canceled.
      -- Never leave an old production job ready for fabrication.
      update public.production_jobs set status='hold',updated_at=now()
      where shop_id=shop_id_value and receipt_id=receipt_id_value
        and transaction_id=v_transaction_id and status<>'hold';
    end if;

    if v_match='matched' then
      v_matched:=v_matched+1;
      insert into public.production_jobs(shop_id,receipt_id,transaction_id,design_id)
        values(shop_id_value,receipt_id_value,v_transaction_id,v_design)
        on conflict (shop_id,receipt_id,transaction_id) do nothing;
    else
      v_needs_review:=v_needs_review+1;
    end if;
  end loop;

  -- Do not fabricate any production readiness after a refund/cancellation.
  -- Existing jobs must be held, even if they were previously in progress.
  if canceled_value or refund_value or not paid_value or
     (p_receipt->>'etsy_status') not in ('paid','completed') then
    update public.production_jobs set status='hold',updated_at=now()
    where shop_id=shop_id_value and receipt_id=receipt_id_value
      and status <> 'hold';
  end if;

  select count(*) into v_jobs from public.production_jobs
  where shop_id=shop_id_value and receipt_id=receipt_id_value;

  return jsonb_build_object(
    'receipt_id',receipt_id_value,'matched_items',v_matched,
    'needs_review_items',v_needs_review,'production_jobs',v_jobs,
    'payment_verified',paid_value and not canceled_value and not refund_value and
       (p_receipt->>'etsy_status') in ('paid','completed'));
end;
$function$;
revoke all on function public.m2_ingest_etsy_receipt(jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.m2_ingest_etsy_receipt(jsonb,jsonb,text,text) to service_role;

-- Only the server calls this after verifying proof and fetching Etsy's CURRENT
-- receipt and transactions. A previously created job is never reassigned.
create function public.m2_correct_etsy_design(p_receipt jsonb,p_items jsonb,p_transaction_id bigint,p_design_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  s bigint:=(p_receipt->>'shop_id')::bigint;
  r bigint:=(p_receipt->>'receipt_id')::bigint;
  t jsonb;
  existing public.etsy_design_corrections%rowtype;
  result jsonb;
begin
  perform pg_advisory_xact_lock(734281,20261230);
  if s is null or s<1 or r is null or r<1 or p_transaction_id is null or p_transaction_id<1
     or p_design_id is null or p_design_id !~ '^SK-[0-9A-F]{16}$'
     or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)<>1
     or (p_receipt->>'is_paid') is distinct from 'true'
     or (p_receipt->>'is_canceled') is distinct from 'false'
     or (p_receipt->>'has_refunds') is distinct from 'false'
     or coalesce(p_receipt->>'etsy_status','') not in ('paid','completed')
     or p_receipt->>'updated_at_etsy' is null then
    raise exception 'Correction requires current verified single-item paid receipt';
  end if;
  t:=p_items->0;
  if (t->>'transaction_id')::bigint is distinct from p_transaction_id
     or (t->>'listing_id')::bigint is distinct from 4615287450::bigint
     or (t->>'quantity')::int is distinct from 1 then
    raise exception 'Correction requires supported listing and single unit';
  end if;
  result:=public.m2_ingest_etsy_receipt(p_receipt,p_items,null,null);
  if coalesce((result->>'stale_snapshot')::boolean,false) then raise exception 'Stale receipt'; end if;
  select * into existing from public.etsy_design_corrections c where c.shop_id=s and c.receipt_id=r and c.transaction_id=p_transaction_id;
  if found then
    if existing.corrected_design_id=p_design_id and exists(select 1 from public.etsy_order_items i join public.production_jobs j using(shop_id,receipt_id,transaction_id)
       where i.shop_id=s and i.receipt_id=r and i.transaction_id=p_transaction_id and i.match_state='matched'
       and i.design_id=p_design_id and j.design_id=p_design_id and j.status in ('awaiting_review','in_progress','complete')) then
      return jsonb_build_object('corrected',true,'designId',p_design_id,'alreadyCorrected',true);
    end if;
    raise exception 'Existing correction requires separate owner review';
  end if;
  if not exists(select 1 from public.etsy_order_items i where i.shop_id=s and i.receipt_id=r and i.transaction_id=p_transaction_id
        and i.match_state in ('missing','invalid','ambiguous','design_not_found'))
     or exists(select 1 from public.production_jobs j where j.shop_id=s and j.receipt_id=r and j.transaction_id=p_transaction_id)
     or exists(select 1 from public.etsy_order_items i where i.design_id=p_design_id)
     or exists(select 1 from public.production_jobs j where j.design_id=p_design_id)
     or not exists(select 1 from public.customer_designs d where d.design_id=p_design_id) then
    raise exception 'Correction blocked: existing job, reused design or ineligible reference';
  end if;
  insert into public.etsy_design_corrections(shop_id,receipt_id,transaction_id,listing_id,original_reference_state,original_candidate_id,corrected_design_id)
    values(s,r,p_transaction_id,4615287450,t->>'reference_state',t->>'candidate_design_id',p_design_id);
  result:=public.m2_ingest_etsy_receipt(p_receipt,p_items,null,null);
  if not exists(select 1 from public.etsy_order_items i join public.production_jobs j using(shop_id,receipt_id,transaction_id)
      where i.shop_id=s and i.receipt_id=r and i.transaction_id=p_transaction_id and i.match_state='matched'
      and i.design_id=p_design_id and j.design_id=p_design_id and j.status='awaiting_review') then
    raise exception 'Correction could not create matching review job';
  end if;
  return jsonb_build_object('corrected',true,'designId',p_design_id,'alreadyCorrected',false);
end; $$;
revoke all on function public.m2_correct_etsy_design(jsonb,jsonb,bigint,text) from public,anon,authenticated;
grant execute on function public.m2_correct_etsy_design(jsonb,jsonb,bigint,text) to service_role;
