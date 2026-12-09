-- Allow cancelled cheque / bank passbook uploads on the joining pack.
alter table site.application_documents
  drop constraint if exists application_documents_kind_check;

alter table site.application_documents
  add constraint application_documents_kind_check
  check (kind in (
    'photo', 'address_current', 'aadhaar_masked', 'address_permanent', 'pan',
    'education', 'passport', 'employment', 'bank_passbook'
  ));
