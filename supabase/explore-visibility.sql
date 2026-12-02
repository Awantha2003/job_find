alter table public.jf_applications add column if not exists hidden_from_explore boolean not null default false;
