-- ============================================================================
-- Amirnet 134 — cross-device sync schema
-- Migration name: amirnet_sync_v1
--
-- ADDITIVE ONLY. This file may only create objects whose names start with
-- `amirnet_`. It must never drop, truncate, delete, or alter anything that
-- belongs to another project sharing this database. Every statement is
-- `create ... if not exists` or `create or replace` so re-running is safe.
--
-- Access model:
--   * `amirnet_sync` has RLS enabled and NO policies and NO grants to anon or
--     authenticated. Direct select/insert/update/delete via PostgREST is denied.
--   * The only way in is through `amirnet_pull` / `amirnet_push`, which are
--     SECURITY DEFINER and require a valid 128-bit sync id.
--   * The anon key therefore cannot enumerate or modify anyone's state; it can
--     only ask for a sync id it already knows (the link code acts as a password).
-- ============================================================================

-- ------------------------------------------------------------------ table
create table if not exists public.amirnet_sync (
  sync_id     text        primary key,
  state       jsonb       not null default '{}'::jsonb,
  version     bigint      not null default 0,      -- optimistic concurrency
  updated_at  timestamptz not null default now(),
  -- guards against a default/empty device creating a "newer" empty state
  -- that would later beat the real device's state
  is_seeded   boolean     not null default false,
  constraint amirnet_sync_id_format check (sync_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  constraint amirnet_sync_state_is_object check (jsonb_typeof(state) = 'object')
);

-- RLS on, and deliberately no policies: denies everything except SECURITY DEFINER
alter table public.amirnet_sync enable row level security;

-- Belt and braces: make sure no role got table grants by default.
revoke all on table public.amirnet_sync from anon, authenticated;

-- ------------------------------------------------------------------ pull
create or replace function public.amirnet_pull(p_sync_id text)
returns table (version bigint, state jsonb, is_seeded boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_sync_id is null or p_sync_id !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'invalid sync id' using errcode = '22023';
  end if;

  return query
    select s.version, s.state, s.is_seeded, s.updated_at
    from public.amirnet_sync s
    where s.sync_id = p_sync_id;
end;
$$;

-- ------------------------------------------------------------------ push
-- Semantics (merge-never-overwrite lives on the client; the server's job is to
-- make a lost-update impossible and to refuse destructive pushes):
--   * p_base_version must equal the stored version, else CONFLICT (409).
--   * an empty state can never overwrite a non-empty remote.
--   * an oversized state is rejected.
--   * the very first push (row absent) creates the row and marks it seeded.
create or replace function public.amirnet_push(
  p_sync_id       text,
  p_base_version  bigint,
  p_state         jsonb
)
returns table (version bigint, is_seeded boolean, created boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current_version bigint;
  v_current_is_seeded boolean;
  v_current_size int;
  v_new_size int;
  v_created boolean := false;
begin
  if p_sync_id is null or p_sync_id !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'invalid sync id' using errcode = '22023';
  end if;

  if p_state is null or jsonb_typeof(p_state) <> 'object' then
    raise exception 'state must be a json object' using errcode = '22023';
  end if;

  v_new_size := octet_length(p_state::text);
  -- 2 MB ceiling: a full 1,276-card history is well under this; anything
  -- bigger is a bug or an abuse attempt, not a legitimate state.
  if v_new_size > 2097152 then
    raise exception 'state too large: % bytes (max 2097152)', v_new_size
      using errcode = '54000';
  end if;

  -- Serialise concurrent pushes for the same sync id.
  perform pg_advisory_xact_lock(hashtext(p_sync_id));

  select s.version, s.is_seeded, octet_length(s.state::text)
    into v_current_version, v_current_is_seeded, v_current_size
    from public.amirnet_sync s
   where s.sync_id = p_sync_id
   for update;

  if not found then
    -- First ever push for this sync id: only a non-empty state may create it.
    if v_new_size <= 2 then            -- '{}' is 2 bytes
      raise exception 'refusing to create a remote from empty state'
        using errcode = '22023';
    end if;
    insert into public.amirnet_sync (sync_id, state, version, is_seeded, updated_at)
    values (p_sync_id, p_state, 1, true, now());
    return query select 1::bigint, true, true;
    return;
  end if;

  -- Optimistic concurrency.
  if coalesce(p_base_version, -1) <> v_current_version then
    raise exception 'conflict: base version % does not match current version %',
      coalesce(p_base_version, -1), v_current_version
      using errcode = '40001';
  end if;

  -- Never let emptiness destroy real progress.
  if v_new_size <= 2 and v_current_is_seeded and v_current_size > 2 then
    raise exception 'refusing to overwrite a non-empty remote with empty state'
      using errcode = '22023';
  end if;

  update public.amirnet_sync s
     set state = p_state,
         version = v_current_version + 1,
         is_seeded = v_current_is_seeded or v_new_size > 2,
         updated_at = now()
   where s.sync_id = p_sync_id;

  return query select v_current_version + 1, true, false;
end;
$$;

-- Neither function is callable by a role that could bypass the checks above.
revoke all on function public.amirnet_pull(text) from public;
revoke all on function public.amirnet_push(text, bigint, jsonb) from public;
grant execute on function public.amirnet_pull(text) to anon, authenticated;
grant execute on function public.amirnet_push(text, bigint, jsonb) to anon, authenticated;

-- ------------------------------------------------------------------ meta
-- Lets the app show "last synced" without reading the table directly.
create or replace function public.amirnet_meta(p_sync_id text)
returns table (version bigint, is_seeded boolean, updated_at timestamptz, bytes int)
language sql
security definer
set search_path = public, pg_temp
as $$
  select s.version, s.is_seeded, s.updated_at, octet_length(s.state::text)
    from public.amirnet_sync s
   where s.sync_id = p_sync_id
     and p_sync_id ~ '^[A-Za-z0-9_-]{16,64}$';
$$;

revoke all on function public.amirnet_meta(text) from public;
grant execute on function public.amirnet_meta(text) to anon, authenticated;
