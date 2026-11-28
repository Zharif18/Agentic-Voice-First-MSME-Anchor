-- ============================================================================
-- SME Anchor — Baileys & Channel Adapter Metadata Columns
-- Adds provider, message_id, chat_id, message_timestamp, and typed relation IDs
-- to whatsapp_messages, plus provider on whatsapp_connections.
-- ============================================================================

alter table public.whatsapp_connections
  add column if not exists provider text not null default 'simulation'
  check (provider in ('simulation', 'meta', 'baileys'));

alter table public.whatsapp_messages
  add column if not exists provider text not null default 'simulation'
  check (provider in ('simulation', 'meta', 'baileys'));

alter table public.whatsapp_messages
  add column if not exists message_id text;

alter table public.whatsapp_messages
  add column if not exists chat_id text;

alter table public.whatsapp_messages
  add column if not exists message_timestamp timestamptz not null default now();

alter table public.whatsapp_messages
  add column if not exists related_enquiry_id uuid references public.enquiries(id) on delete set null;

alter table public.whatsapp_messages
  add column if not exists related_job_id uuid references public.jobs(id) on delete set null;

alter table public.whatsapp_messages
  add column if not exists related_rfq_id uuid references public.rfqs(id) on delete set null;

alter table public.whatsapp_messages
  add column if not exists related_approval_id uuid references public.approvals(id) on delete set null;

create index if not exists idx_wa_messages_provider_time
  on public.whatsapp_messages(business_id, provider, created_at desc);

create index if not exists idx_wa_messages_message_id
  on public.whatsapp_messages(message_id);

-- Backfill existing rows cleanly
update public.whatsapp_messages
set
  message_id = coalesce(message_id, wa_message_id),
  chat_id = coalesce(chat_id, counterparty_phone || '@s.whatsapp.net'),
  message_timestamp = coalesce(message_timestamp, created_at);
