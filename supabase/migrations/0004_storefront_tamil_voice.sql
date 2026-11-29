-- ============================================================================
-- SME Anchor — Storefront, Tamil Support & Voice Command Extensions
-- Adds tamil_caption & photo_url to products; source, consent, language, finish
-- and awaiting_owner_followup status to enquiries.
-- ============================================================================

alter table public.products
  add column if not exists tamil_caption text,
  add column if not exists photo_url text;

alter table public.enquiries
  add column if not exists source text not null default 'whatsapp' check (source in ('whatsapp', 'storefront')),
  add column if not exists consent_given boolean not null default false,
  add column if not exists consent_timestamp timestamptz,
  add column if not exists language text not null default 'en',
  add column if not exists finish text;

-- Update status check constraint to include awaiting_owner_followup
alter table public.enquiries drop constraint if exists enquiries_status_check;
alter table public.enquiries
  add constraint enquiries_status_check check (status in (
    'enquiry_received',
    'qualifying',
    'awaiting_owner_followup',
    'awaiting_owner_review',
    'quotation_sent',
    'negotiation',
    'order_confirmed',
    'cancelled'
  ));

-- Backfill photo_url from sample_image_url where present
update public.products
set photo_url = coalesce(photo_url, sample_image_url)
where photo_url is null;
