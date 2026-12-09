-- Contact form enquiries (matches src/app/api/contact/route.ts)
create table if not exists public.enquiries (
  id bigint generated always as identity primary key,
  name text not null,
  email text not null,
  company text,
  message text not null,
  created_at timestamptz not null default now()
);

-- Service role bypasses RLS; enable RLS for defense in depth if anon access is added later.
alter table public.enquiries enable row level security;
