-- ============================================================================
-- SME Anchor — Initial PostgreSQL Schema (33 Core Tables)
-- Zero-cost Supabase Free Tier compatible: PostgreSQL + Auth + Storage + RLS
-- ============================================================================

create extension if not exists "pgcrypto";

-- Shared updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. businesses
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text not null default 'Manufacturing MSME',
  gstin text,
  city text not null default 'Pune',
  state text not null default 'Maharashtra',
  address text,
  owner_phone text not null,
  currency text not null default 'INR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- 2. users
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  role text not null check (role in ('owner', 'sales', 'procurement', 'store')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_users_business on public.users(business_id);
create index if not exists idx_users_auth_user on public.users(auth_user_id);

-- 3. whatsapp_connections
create table if not exists public.whatsapp_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  phone_number_id text not null,
  waba_id text,
  display_phone_number text not null,
  status text not null default 'connected' check (status in ('connected', 'simulation', 'disconnected', 'error')),
  webhook_verified boolean not null default false,
  last_webhook_at timestamptz,
  last_health_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_wa_conn_business on public.whatsapp_connections(business_id);
create unique index if not exists idx_wa_conn_phone_id on public.whatsapp_connections(phone_number_id);

-- 4. customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  company_name text,
  whatsapp_phone text not null,
  email text,
  city text,
  gstin text,
  last_inbound_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_customers_business on public.customers(business_id);
create unique index if not exists idx_customers_biz_phone on public.customers(business_id, whatsapp_phone);

-- 5. suppliers
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  contact_person text not null,
  whatsapp_phone text not null,
  email text,
  city text not null,
  distance_km numeric(10, 2) not null default 25,
  gstin text,
  categories text[] not null default '{}',
  reliability_score numeric(5, 2) not null default 80.0,
  past_experience_score numeric(5, 2) not null default 80.0,
  avg_lead_time_days integer not null default 5,
  on_time_rate numeric(5, 2) not null default 85.0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_suppliers_business on public.suppliers(business_id);

-- 6. products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sku text not null,
  name text not null,
  category text not null,
  description text,
  unit_price numeric(12, 2) not null default 0,
  standard_lead_days integer not null default 10,
  sample_available boolean not null default true,
  sample_image_url text,
  specs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_products_business on public.products(business_id);
create unique index if not exists idx_products_biz_sku on public.products(business_id, sku);

-- 7. materials
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null,
  category text not null,
  unit text not null default 'pcs',
  standard_unit_cost numeric(12, 2) not null default 0,
  reorder_level numeric(12, 2) not null default 10,
  hsn_code text,
  gst_rate numeric(5, 2) not null default 18.0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_materials_business on public.materials(business_id);
create unique index if not exists idx_materials_biz_code on public.materials(business_id, code);

-- 8. inventory_items
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  on_hand_qty numeric(12, 2) not null default 0,
  reserved_qty numeric(12, 2) not null default 0,
  incoming_qty numeric(12, 2) not null default 0,
  warehouse_location text default 'Main Store',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (business_id, material_id)
);
create index if not exists idx_inventory_business on public.inventory_items(business_id);

-- 9. inventory_transactions
create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  job_id uuid,
  tx_type text not null check (tx_type in ('receipt', 'issue', 'reserve', 'release', 'adjustment')),
  quantity numeric(12, 2) not null,
  reference_type text,
  reference_id uuid,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_inv_tx_business_mat on public.inventory_transactions(business_id, material_id);

-- 10. enquiries
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  enquiry_code text not null,
  status text not null default 'enquiry_received' check (status in (
    'enquiry_received', 'qualifying', 'awaiting_owner_review', 'quotation_sent', 'negotiation', 'order_confirmed', 'cancelled'
  )),
  raw_message text not null,
  product_name text,
  quantity integer,
  specifications text,
  deadline date,
  delivery_location text,
  budget_inr numeric(12, 2),
  sample_requested boolean not null default false,
  sample_sent boolean not null default false,
  missing_fields text[] not null default '{}',
  estimated_quote_inr numeric(12, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_enquiries_business on public.enquiries(business_id);
create index if not exists idx_enquiries_customer on public.enquiries(customer_id);

-- 11. jobs (with all 22 lifecycle states)
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  enquiry_id uuid references public.enquiries(id) on delete set null,
  customer_id uuid not null references public.customers(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  job_code text not null,
  title text not null,
  quantity integer not null check (quantity > 0),
  specifications text,
  delivery_location text,
  target_delivery_date date,
  agreed_price_inr numeric(12, 2),
  status text not null default 'order_confirmed' check (status in (
    'enquiry_received',
    'qualifying',
    'awaiting_owner_review',
    'quotation_sent',
    'negotiation',
    'order_confirmed',
    'planning',
    'material_shortage_detected',
    'purchase_requisition_pending',
    'procurement_pending',
    'rfq_pending_approval',
    'rfq_sent',
    'quotations_received',
    'supplier_selection_pending',
    'po_pending_approval',
    'po_created',
    'material_in_transit',
    'material_received',
    'production_in_progress',
    'ready_for_dispatch',
    'completed',
    'cancelled'
  )),
  production_start_date date,
  production_end_date date,
  timeline jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_jobs_business_status on public.jobs(business_id, status);
create unique index if not exists idx_jobs_biz_code on public.jobs(business_id, job_code);

-- 12. bom_items
create table if not exists public.bom_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  qty_per_unit numeric(12, 4) not null check (qty_per_unit > 0),
  wastage_pct numeric(5, 2) not null default 5.0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_bom_items_job on public.bom_items(job_id);
create index if not exists idx_bom_items_product on public.bom_items(product_id);

-- 13. job_materials
create table if not exists public.job_materials (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  required_qty numeric(12, 2) not null,
  available_atp_qty numeric(12, 2) not null default 0,
  reserved_qty numeric(12, 2) not null default 0,
  shortage_qty numeric(12, 2) not null default 0,
  status text not null default 'checked' check (status in ('sufficient', 'shortage', 'pr_raised', 'ordered', 'received')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_job_materials_job on public.job_materials(job_id);

-- 14. purchase_requisitions
create table if not exists public.purchase_requisitions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  pr_number text not null,
  status text not null default 'pending_approval' check (status in ('draft', 'pending_approval', 'approved', 'rejected', 'converted_to_rfq')),
  estimated_total_inr numeric(12, 2) not null default 0,
  required_by_date date,
  justification text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_pr_business_job on public.purchase_requisitions(business_id, job_id);

-- 15. purchase_requisition_items
create table if not exists public.purchase_requisition_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  pr_id uuid not null references public.purchase_requisitions(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  shortage_qty numeric(12, 2) not null check (shortage_qty > 0),
  unit text not null,
  estimated_unit_cost numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_pr_items_pr on public.purchase_requisition_items(pr_id);

-- 16. rfqs
create table if not exists public.rfqs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  pr_id uuid not null references public.purchase_requisitions(id) on delete cascade,
  rfq_number text not null,
  title text not null,
  status text not null default 'pending_approval' check (status in ('draft', 'pending_approval', 'approved', 'sent', 'responses_received', 'closed', 'cancelled')),
  quote_deadline timestamptz,
  delivery_city text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_rfqs_business_job on public.rfqs(business_id, job_id);

-- 17. rfq_recipients
create table if not exists public.rfq_recipients (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  rfq_id uuid not null references public.rfqs(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  secure_token text not null unique,
  token_expires_at timestamptz not null,
  dispatch_status text not null default 'pending' check (dispatch_status in ('pending', 'sent', 'delivered', 'opened', 'quoted', 'declined')),
  sent_at timestamptz,
  whatsapp_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_rfq_recipients_rfq on public.rfq_recipients(rfq_id);
create unique index if not exists idx_rfq_recipients_token on public.rfq_recipients(secure_token);

-- 18. supplier_quotations
create table if not exists public.supplier_quotations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  rfq_id uuid not null references public.rfqs(id) on delete cascade,
  rfq_recipient_id uuid not null references public.rfq_recipients(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  status text not null default 'submitted' check (status in ('submitted', 'revised', 'shortlisted', 'selected', 'rejected')),
  items jsonb not null default '[]'::jsonb,
  subtotal_inr numeric(12, 2) not null,
  freight_inr numeric(12, 2) not null default 0,
  tax_pct numeric(5, 2) not null default 18.0,
  tax_inr numeric(12, 2) not null default 0,
  total_landed_inr numeric(12, 2) not null,
  moq_units numeric(12, 2) not null default 1,
  delivery_date date not null,
  lead_time_days integer not null,
  payment_terms text default '50% advance, 50% on delivery',
  validity_days integer not null default 15,
  attachment_url text,
  notes text,
  submitted_via text not null default 'web_link' check (submitted_via in ('web_link', 'simulation', 'whatsapp_media')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_supplier_quotations_rfq on public.supplier_quotations(rfq_id);

-- 19. quotation_revisions
create table if not exists public.quotation_revisions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  quotation_id uuid not null references public.supplier_quotations(id) on delete cascade,
  revision_number integer not null,
  previous_total_inr numeric(12, 2) not null,
  revised_total_inr numeric(12, 2) not null,
  reason text,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_quote_revisions_quote on public.quotation_revisions(quotation_id);

-- 20. quotation_comparisons
create table if not exists public.quotation_comparisons (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  rfq_id uuid not null references public.rfqs(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  recommended_supplier_id uuid references public.suppliers(id) on delete set null,
  recommended_quotation_id uuid references public.supplier_quotations(id) on delete set null,
  weights jsonb not null default '{}'::jsonb,
  normalized_rows jsonb not null default '[]'::jsonb,
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_quote_comparisons_rfq on public.quotation_comparisons(rfq_id);

-- 21. supplier_scores
create table if not exists public.supplier_scores (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  comparison_id uuid not null references public.quotation_comparisons(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  quotation_id uuid not null references public.supplier_quotations(id) on delete cascade,
  price_score numeric(5, 2) not null,
  delivery_score numeric(5, 2) not null,
  moq_score numeric(5, 2) not null,
  reliability_score numeric(5, 2) not null,
  distance_score numeric(5, 2) not null,
  experience_score numeric(5, 2) not null,
  total_weighted_score numeric(6, 2) not null,
  rank integer not null,
  rationale text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_supplier_scores_comp on public.supplier_scores(comparison_id);

-- 22. approvals
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete cascade,
  approval_type text not null check (approval_type in (
    'order_confirmation',
    'purchase_requisition',
    'rfq_send',
    'supplier_reminder',
    'supplier_negotiation',
    'supplier_selection',
    'purchase_order',
    'goods_acceptance',
    'payment_release',
    'customer_commitment'
  )),
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  summary text not null,
  recommended_action text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'revise_requested', 'rejected')),
  idempotency_key text not null unique,
  decided_by uuid references public.users(id) on delete set null,
  decision_channel text check (decision_channel in ('dashboard', 'whatsapp')),
  decision_notes text,
  decided_at timestamptz,
  whatsapp_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_approvals_business_status on public.approvals(business_id, status);
create index if not exists idx_approvals_entity on public.approvals(entity_type, entity_id);

-- 23. purchase_orders
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  rfq_id uuid references public.rfqs(id) on delete set null,
  quotation_id uuid references public.supplier_quotations(id) on delete set null,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  po_number text not null,
  status text not null default 'pending_approval' check (status in ('draft', 'pending_approval', 'approved', 'sent', 'partially_received', 'received', 'cancelled')),
  subtotal_inr numeric(12, 2) not null,
  freight_inr numeric(12, 2) not null default 0,
  tax_inr numeric(12, 2) not null default 0,
  total_inr numeric(12, 2) not null,
  expected_delivery_date date not null,
  payment_terms text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_po_business_job on public.purchase_orders(business_id, job_id);
create unique index if not exists idx_po_biz_number on public.purchase_orders(business_id, po_number);

-- 24. purchase_order_items
create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  quantity numeric(12, 2) not null,
  unit text not null,
  unit_price_inr numeric(12, 2) not null,
  line_total_inr numeric(12, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_po_items_po on public.purchase_order_items(po_id);

-- 25. goods_receipts
create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  grn_number text not null,
  received_date date not null default current_date,
  inspection_status text not null default 'pending' check (inspection_status in ('pending', 'passed', 'partial', 'rejected')),
  inspector_notes text,
  accepted_by_owner boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_grn_po on public.goods_receipts(po_id);

-- 26. goods_receipt_items
create table if not exists public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  grn_id uuid not null references public.goods_receipts(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  ordered_qty numeric(12, 2) not null,
  received_qty numeric(12, 2) not null,
  accepted_qty numeric(12, 2) not null,
  rejected_qty numeric(12, 2) not null default 0,
  defect_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_grn_items_grn on public.goods_receipt_items(grn_id);

-- 27. invoices
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  invoice_number text not null,
  invoice_date date not null,
  subtotal_inr numeric(12, 2) not null,
  tax_inr numeric(12, 2) not null,
  total_inr numeric(12, 2) not null,
  status text not null default 'received' check (status in ('received', 'matched', 'discrepancy', 'approved_for_payment', 'paid')),
  attachment_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_invoices_po on public.invoices(po_id);

-- 28. invoice_matches
create table if not exists public.invoice_matches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  grn_id uuid not null references public.goods_receipts(id) on delete cascade,
  match_status text not null check (match_status in ('full_match', 'tolerance_match', 'mismatch')),
  po_amount_inr numeric(12, 2) not null,
  grn_accepted_value_inr numeric(12, 2) not null,
  invoice_amount_inr numeric(12, 2) not null,
  variance_inr numeric(12, 2) not null default 0,
  discrepancies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_invoice_matches_inv on public.invoice_matches(invoice_id);

-- 29. payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  amount_inr numeric(12, 2) not null,
  status text not null default 'pending_approval' check (status in ('pending_approval', 'approved', 'paid', 'rejected')),
  payment_mode text default 'NEFT/UPI',
  reference_utr text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_payments_business on public.payments(business_id);

-- 30. supplier_performance_events
create table if not exists public.supplier_performance_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  po_id uuid references public.purchase_orders(id) on delete set null,
  event_type text not null check (event_type in ('on_time_delivery', 'late_delivery', 'quality_pass', 'quality_defect', 'quote_responsive')),
  score_delta numeric(5, 2) not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_supp_perf_supplier on public.supplier_performance_events(supplier_id);

-- 31. follow_ups
create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entity_type text not null check (entity_type in ('enquiry', 'job', 'rfq', 'po')),
  entity_id uuid not null,
  recipient_phone text not null,
  recipient_name text not null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'dashboard')),
  scheduled_for timestamptz not null,
  message_text text not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled', 'failed')),
  requires_owner_approval boolean not null default false,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_follow_ups_due on public.follow_ups(business_id, status, scheduled_for);

-- 32. whatsapp_messages
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  counterparty_phone text not null,
  counterparty_role text not null default 'customer' check (counterparty_role in ('customer', 'owner', 'supplier')),
  wa_message_id text,
  message_type text not null default 'text' check (message_type in ('text', 'template', 'interactive', 'image', 'document')),
  body text not null,
  template_name text,
  interactive_payload jsonb,
  within_24h_window boolean not null default true,
  status text not null default 'received' check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'simulated')),
  error_message text,
  related_entity_type text,
  related_entity_id uuid,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_wa_messages_biz_phone on public.whatsapp_messages(business_id, counterparty_phone, created_at desc);
create index if not exists idx_wa_messages_wa_id on public.whatsapp_messages(wa_message_id);

-- 33. audit_events
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  actor_type text not null check (actor_type in ('owner', 'sales_user', 'customer', 'supplier', 'sales_agent', 'planning_agent', 'inventory_agent', 'procurement_agent', 'approval_agent', 'system')),
  actor_id text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  from_state text,
  to_state text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists idx_audit_events_biz_time on public.audit_events(business_id, created_at desc);
create index if not exists idx_audit_events_job on public.audit_events(job_id);

-- Attach updated_at triggers across all 33 tables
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
    execute format(
      'drop trigger if exists trg_%I_updated_at on public.%I;
       create trigger trg_%I_updated_at before update on public.%I
       for each row execute function public.set_updated_at();',
      tbl, tbl, tbl, tbl
    );
  end loop;
end;
$$;
