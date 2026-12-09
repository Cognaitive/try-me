-- Buyer GST detail columns + invoice tax-split / snapshot fields (CATM-10 v1).
-- Per-client claim/signup tokens so MMC pricing binds to the correct billing_clients row.
-- GSTIN format remains 15 A–Z/0–9; checksum is enforced in app code.

-- ---------------------------------------------------------------- clients: buyer GST + claim token

alter table public.billing_clients
  add column if not exists gst_legal_name text
    check (gst_legal_name is null or length(gst_legal_name) between 1 and 200),
  add column if not exists gst_trade_name text
    check (gst_trade_name is null or length(gst_trade_name) between 1 and 200),
  add column if not exists gst_address_line1 text
    check (gst_address_line1 is null or length(gst_address_line1) between 1 and 200),
  add column if not exists gst_address_line2 text
    check (gst_address_line2 is null or length(gst_address_line2) between 1 and 200),
  add column if not exists gst_city text
    check (gst_city is null or length(gst_city) between 1 and 100),
  add column if not exists gst_pincode text
    check (gst_pincode is null or gst_pincode ~ '^[1-9][0-9]{5}$'),
  add column if not exists gst_state text
    check (gst_state is null or length(gst_state) between 1 and 80),
  add column if not exists gst_state_code text
    check (gst_state_code is null or gst_state_code ~ '^[0-9]{2}$'),
  add column if not exists gst_pan text
    check (gst_pan is null or gst_pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  add column if not exists gst_reg_type text
    check (gst_reg_type is null or gst_reg_type in ('regular', 'composition')),
  add column if not exists gstin_verify_status text
    not null default 'unverified'
    check (gstin_verify_status in ('unverified', 'format_ok', 'manual_ok')),
  add column if not exists gstin_verified_at timestamptz,
  add column if not exists claim_token text,
  add column if not exists claim_token_created_at timestamptz;

create unique index if not exists billing_clients_claim_token_uidx
  on public.billing_clients (claim_token)
  where claim_token is not null;

comment on column public.billing_clients.gst_legal_name is
  'Buyer legal name as on GST registration; required with full address/state before GST applies.';
comment on column public.billing_clients.gstin_verify_status is
  'v1: format_ok after checksum; manual_ok when admin confirms via GST portal.';

-- ---------------------------------------------------------------- invoices: tax split + snapshots

alter table public.billing_invoices
  add column if not exists cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  add column if not exists sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  add column if not exists igst_paise bigint not null default 0 check (igst_paise >= 0),
  add column if not exists gst_rate_percent numeric(5,2)
    check (gst_rate_percent is null or (gst_rate_percent >= 0 and gst_rate_percent <= 100)),
  add column if not exists tax_split text
    not null default 'none'
    check (tax_split in ('none', 'cgst_sgst', 'igst')),
  add column if not exists place_of_supply_state text,
  add column if not exists place_of_supply_code text
    check (place_of_supply_code is null or place_of_supply_code ~ '^[0-9]{2}$'),
  add column if not exists sac text
    check (sac is null or sac ~ '^[0-9]{4,8}$'),
  add column if not exists seller_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists buyer_snapshot jsonb not null default '{}'::jsonb;

comment on column public.billing_invoices.tax_split is
  'none = no GST; cgst_sgst = intra-state; igst = inter-state.';
comment on column public.billing_invoices.seller_snapshot is
  'Frozen seller GST block at issue time.';
comment on column public.billing_invoices.buyer_snapshot is
  'Frozen buyer GST details at issue time (empty when B2C / no GST).';

-- Keep tax_paise consistent with split when present
alter table public.billing_invoices
  drop constraint if exists billing_invoices_tax_split_sum;
alter table public.billing_invoices
  add constraint billing_invoices_tax_split_sum
  check (tax_paise = cgst_paise + sgst_paise + igst_paise);

comment on column public.billing_clients.claim_token is
  'Opaque signup/claim token for /login?claim=… — binds Auth user to this client (and its MMC rate). Cleared after claim.';

-- ---------------------------------------------------------------- claim by token (preferred over email-only)

create or replace function public.claim_billing_client_by_token(p_token text)
returns public.billing_clients
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_row public.billing_clients;
  v_token text := nullif(trim(p_token), '');
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if v_token is null or length(v_token) < 16 then
    raise exception 'invalid claim token';
  end if;

  -- Already linked to a client — return that row (do not switch via token).
  select * into v_row
    from public.billing_clients
   where auth_user_id = v_uid
   limit 1;
  if found then
    return v_row;
  end if;

  update public.billing_clients
     set auth_user_id = v_uid,
         billing_email = case
           when v_email <> '' then v_email
           else billing_email
         end,
         claim_token = null,
         updated_at = now()
   where claim_token = v_token
     and auth_user_id is null
  returning * into v_row;

  if found then
    return v_row;
  end if;

  if exists (
    select 1 from public.billing_clients where claim_token = v_token
  ) then
    raise exception 'claim token already used or linked';
  end if;

  raise exception 'claim token not found';
end;
$$;

revoke all on function public.claim_billing_client_by_token(text) from public;
grant execute on function public.claim_billing_client_by_token(text) to authenticated;

comment on function public.claim_billing_client_by_token(text) is
  'Links auth.uid() to the billing_clients row matching an unused claim_token; clears token; sets billing_email from JWT when present.';

-- Backfill claim tokens for existing unclaimed clients (admin can rotate later).
update public.billing_clients
   set claim_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
       claim_token_created_at = now()
 where auth_user_id is null
   and claim_token is null;
