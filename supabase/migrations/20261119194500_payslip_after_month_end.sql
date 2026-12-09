-- Payslips may only be issued/paid after the calendar month has ended (IST).
-- Draft slips for the current month remain allowed for prep.

create or replace function public.site_admin_upsert_payslip(
  p_application_id uuid,
  p_month text,
  p_gross_inr integer,
  p_deductions_inr integer,
  p_status text,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  net integer;
  sid uuid;
  a site.job_applications;
  current_ym text;
begin
  perform site.require_admin();
  if p_month is null or p_month !~ '^\d{4}-\d{2}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_gross_inr is null or p_gross_inr < 0 or p_gross_inr > 10000000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  p_deductions_inr := coalesce(p_deductions_inr, 0);
  if p_deductions_inr < 0 or p_deductions_inr > p_gross_inr then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('draft', 'issued', 'paid') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  current_ym := to_char((now() at time zone 'Asia/Kolkata'), 'YYYY-MM');
  if p_status in ('issued', 'paid') and p_month >= current_ym then
    raise exception 'month_not_ended' using errcode = 'P0001';
  end if;

  select * into a from site.job_applications where id = p_application_id;
  if a.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if a.status not in ('joined', 'offer_accepted') then
    raise exception 'not_available' using errcode = 'P0001';
  end if;
  net := p_gross_inr - p_deductions_inr;

  insert into site.payslips as p (application_id, month, gross_inr, deductions_inr, net_inr, status, notes,
                                  issued_at, paid_at)
  values (p_application_id, p_month, p_gross_inr, p_deductions_inr, net, p_status,
          nullif(btrim(coalesce(p_notes, '')), ''),
          case when p_status in ('issued', 'paid') then now() else null end,
          case when p_status = 'paid' then now() else null end)
  on conflict (application_id, month) do update
    set gross_inr = excluded.gross_inr,
        deductions_inr = excluded.deductions_inr,
        net_inr = excluded.net_inr,
        status = excluded.status,
        notes = excluded.notes,
        issued_at = case
          when excluded.status in ('issued', 'paid') and p.issued_at is null then now()
          when excluded.status = 'draft' then null
          else p.issued_at end,
        paid_at = case
          when excluded.status = 'paid' then coalesce(p.paid_at, now())
          else null end
  returning id into sid;
  return sid;
end $$;

-- Pull back premature current-month issued slips (demo / early tests).
update site.payslips
   set status = 'draft',
       issued_at = null,
       paid_at = null
 where status in ('issued', 'paid')
   and month >= to_char((now() at time zone 'Asia/Kolkata'), 'YYYY-MM');
