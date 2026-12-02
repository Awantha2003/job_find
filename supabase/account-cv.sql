create table public.jf_account_cvs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  filename text not null check (length(filename) between 1 and 255),
  pdf text not null check (pdf like 'JVBERi0%' and length(pdf) <= 2796204 and octet_length(decode(pdf, 'base64')) <= 2097152)
);
alter table public.jf_account_cvs enable row level security;
revoke all on public.jf_account_cvs from public, anon, authenticated;
grant select, insert, update, delete on public.jf_account_cvs to authenticated;
create policy "Manage own CV" on public.jf_account_cvs for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
