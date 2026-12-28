-- Owner-only read-only aggregate review. Run with an authorized SQL session.
-- No deletes, no asset paths, no customer identifiers in the aggregate output.
-- A lack of linked receipts is NOT proof that an order is unpaid.
select count(*) as saved_designs,
       count(*) filter(where d.created_at <= now() - interval '90 days') as age_eligible,
       count(*) filter(where exists(select 1 from public.etsy_order_items i where i.design_id=d.design_id)
                          or exists(select 1 from public.production_jobs j where j.design_id=d.design_id)
                          or exists(select 1 from public.job_material_plans p where p.design_id=d.design_id)) as order_linked
from public.customer_designs d;
