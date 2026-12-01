-- Gan Nahum Sports Day - Supabase setup. Run once in the Supabase SQL Editor.
-- Data is stored in a table that is closed to the public API (RLS on, no policies).
-- Access goes only through the functions below, which require the server secret
-- (stored as STORE_SECRET in Vercel). Only its SHA-256 hash is stored here.

create table if not exists public.sportsday_docs (
  id text primary key,
  data jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.sportsday_config (
  id integer primary key default 1 check (id = 1),
  secret_hash text not null
);
alter table public.sportsday_docs enable row level security;
alter table public.sportsday_config enable row level security;
revoke all on public.sportsday_docs from anon, authenticated;
revoke all on public.sportsday_config from anon, authenticated;

insert into public.sportsday_config (id, secret_hash)
values (1, '6e90f3f856270798bf927bb26375f7ce12242c382e804ddcec325accf4300592')
on conflict (id) do update set secret_hash = excluded.secret_hash;

create or replace function public.sd_check(p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is null or not exists (
    select 1 from public.sportsday_config
    where secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public.sd_get(p_secret text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public.sd_check(p_secret);
  select jsonb_build_object('data', data, 'version', version) into r
  from public.sportsday_docs where id = p_id;
  return r;
end $$;

create or replace function public.sd_put(p_secret text, p_id text, p_data jsonb, p_version integer, p_expected integer default null)
returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public.sd_check(p_secret);
  if p_expected is null then
    insert into public.sportsday_docs (id, data, version, updated_at)
    values (p_id, p_data, p_version, now())
    on conflict (id) do update set data = excluded.data, version = excluded.version, updated_at = now();
  else
    update public.sportsday_docs
    set data = p_data, version = p_version, updated_at = now()
    where id = p_id and version = p_expected;
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'version_conflict';
    end if;
  end if;
end $$;

-- Public, read-only: just the current version number (used for live-update polling).
create or replace function public.sd_version(p_id text) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select version from public.sportsday_docs where id = p_id), 0);
$$;

revoke execute on function public.sd_check(text) from public, anon, authenticated;
grant execute on function public.sd_get(text, text) to anon, authenticated;
grant execute on function public.sd_put(text, text, jsonb, integer, integer) to anon, authenticated;
grant execute on function public.sd_version(text) to anon, authenticated;
