-- Juno's server settings (the key of the online brain). Row level security without any policy: only the server's own functions can read or write it.
create table if not exists public.juno_config (
  name text primary key,
  value text not null,
  by uuid references auth.users(id) on delete set null,
  at timestamptz not null default now()
);
alter table public.juno_config enable row level security;
revoke all on public.juno_config from anon, authenticated;
