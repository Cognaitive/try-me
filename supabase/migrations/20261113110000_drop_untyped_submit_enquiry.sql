-- The site now always sends an enquiry type (20261113100000); remove the untyped overload.
drop function if exists public.site_submit_enquiry(text, text, text, text, text, text);
