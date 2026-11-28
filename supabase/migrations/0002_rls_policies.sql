-- ============================================================================
-- SME Anchor — Row-Level Security (RLS) Policies
-- Enforces strict tenant isolation by business_id for authenticated users.
-- Server-side webhooks, cron jobs, and token-based supplier submissions use
-- the Supabase Service Role key after verifying Meta HMAC / token expiry.
-- ============================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select business_id
  from public.users
  where auth.uid() is not null
    and auth_user_id = (select auth.uid())
    and is_active = true
  limit 1;
$$;

revoke all on function private.current_business_id() from public, anon;
grant execute on function private.current_business_id() to authenticated;

-- Enable RLS on all 33 tables
do $$
declare
  tbl text;
  tables text[] := array[
    'businesses', 'users', 'whatsapp_connections', 'customers', 'suppliers',
    'products', 'materials', 'inventory_items', 'inventory_transactions',
    'enquiries', 'jobs', 'bom_items', 'job_materials', 'purchase_requisitions',
    'purchase_requisition_items', 'rfqs', 'rfq_recipients', 'supplier_quotations',
    'quotation_revisions', 'quotation_comparisons', 'supplier_scores', 'approvals',
    'purchase_orders', 'purchase_order_items', 'goods_receipts', 'goods_receipt_items',
    'invoices', 'invoice_matches', 'payments', 'supplier_performance_events',
    'follow_ups', 'whatsapp_messages', 'audit_events'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end;
$$;

-- businesses: users can view/update only their own business
drop policy if exists "business_select_own" on public.businesses;
create policy "business_select_own" on public.businesses
  for select to authenticated
  using (id = private.current_business_id());

drop policy if exists "business_update_own" on public.businesses;
create policy "business_update_own" on public.businesses
  for update to authenticated
  using (id = private.current_business_id())
  with check (id = private.current_business_id());

-- All business_id-scoped tables: authenticated tenant isolation
do $$
declare
  tbl text;
  tenant_tables text[] := array[
    'users', 'whatsapp_connections', 'customers', 'suppliers',
    'products', 'materials', 'inventory_items', 'inventory_transactions',
    'enquiries', 'jobs', 'bom_items', 'job_materials', 'purchase_requisitions',
    'purchase_requisition_items', 'rfqs', 'rfq_recipients', 'supplier_quotations',
    'quotation_revisions', 'quotation_comparisons', 'supplier_scores', 'approvals',
    'purchase_orders', 'purchase_order_items', 'goods_receipts', 'goods_receipt_items',
    'invoices', 'invoice_matches', 'payments', 'supplier_performance_events',
    'follow_ups', 'whatsapp_messages', 'audit_events'
  ];
begin
  foreach tbl in array tenant_tables loop
    execute format('drop policy if exists "tenant_select_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "tenant_select_%I" on public.%I for select to authenticated using (business_id = private.current_business_id());',
      tbl, tbl
    );

    execute format('drop policy if exists "tenant_insert_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "tenant_insert_%I" on public.%I for insert to authenticated with check (business_id = private.current_business_id());',
      tbl, tbl
    );

    execute format('drop policy if exists "tenant_update_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "tenant_update_%I" on public.%I for update to authenticated using (business_id = private.current_business_id()) with check (business_id = private.current_business_id());',
      tbl, tbl
    );
  end loop;
end;
$$;

-- Storage buckets for sample photos, supplier quote PDFs, and invoices
insert into storage.buckets (id, name, public)
values
  ('SME-Anchor', 'SME-Anchor', false),
  ('sme-anchor-files', 'sme-anchor-files', false)
on conflict (id) do nothing;
