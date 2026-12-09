-- Expose saved offer letter HTML to the candidate session when an offer is open or accepted.
create or replace function public.site_candidate_data(p_gate text, p_token text, p_session text, p_ip_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a site.job_applications; st text; r site.application_references; v site.application_verification; out jsonb;
begin
  a := site.candidate_app(p_gate, p_token, p_session, p_ip_hash);
  st := case when a.status = 'joined' then 'joined' else site.effective_stage(a) end;
  out := jsonb_build_object('stage', st);

  if a.status in ('offered', 'offer_accepted', 'joined') then
    out := out || jsonb_build_object(
      'offerHtml', a.offer_html,
      'stipendInr', a.stipend_inr
    );
  end if;

  if st in ('shortlisted', 'offered', 'offer_accepted', 'joined') then
    select * into r from site.application_references where application_id = a.id;
    out := out || jsonb_build_object('references', case when r.application_id is null then null else
      jsonb_build_object('details', r.details, 'hasUan', r.uan_enc is not null, 'submittedAt', r.submitted_at,
        'locked', r.locked_at is not null) end);
  end if;
  if st in ('offer_accepted', 'joined') then
    select * into v from site.application_verification where application_id = a.id;
    out := out || jsonb_build_object(
      'verification', case when v.application_id is null then null else jsonb_build_object(
        'details', v.details, 'aadhaarLast4', v.aadhaar_last4,
        'has', jsonb_build_object('pan', v.pan_enc is not null, 'passport', v.passport_enc is not null,
          'voterId', v.voter_id_enc is not null, 'dl', v.dl_enc is not null),
        'submittedAt', v.submitted_at, 'locked', v.locked_at is not null) end,
      'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind,
          'ext', split_part(d.path, '.', 2), 'sizeBytes', d.size_bytes, 'uploadedAt', d.created_at) order by d.created_at)
        from site.application_documents d where d.application_id = a.id and d.confirmed_at is not null), '[]'));
  end if;
  return out;
end $$;

revoke all on function public.site_candidate_data(text, text, text, text) from public, anon, authenticated;
grant execute on function public.site_candidate_data(text, text, text, text) to anon;
