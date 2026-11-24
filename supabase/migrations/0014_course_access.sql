-- 0014: paid access to the online course (docs/app/go-live-checklist.md, stage 3).
--
-- Until now any signed-in user could read every course_content row (0012's
-- course_content_read used `true`). From here a learner reads a mission only
-- when its level is a free level, or they hold an active entitlement that
-- covers its course, or they are staff. The rule lives in the database, so a
-- page-only paywall cannot be walked around with the public API key.
--
-- What is sold (per track, per block, everything) is not decided yet, so an
-- entitlement names the course codes it covers, or '*' for all of them. A
-- purchase of one track is one row covering spine0, the track and spine2.
--
-- Nothing here takes money. Rows are written by the service role only: the
-- payment webhook later, scripts/course/grant-access.ts today.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

-- The free preview: levels any signed-in user may read (the /app layout
-- still asks for a profile before the course pages). Data, not code,
-- so the free boundary can move without a deploy.
create table if not exists public.course_free_level (
  course text not null,
  level smallint not null check (level between 1 and 12),
  primary key (course, level)
);

insert into public.course_free_level (course, level)
values ('spine0', 1)
on conflict do nothing;

-- One row per grant of access. Never updated except to end it (revoked_at);
-- a refund or a cancelled plan sets revoked_at, a renewal adds a row.
create table if not exists public.course_entitlement (
  id bigint generated always as identity primary key,
  -- Kept when the account is deleted (user_id becomes null and the row opens
  -- nothing), so a purchase and its refund stay on record.
  user_id uuid references auth.users (id) on delete set null,
  -- Course codes covered ('spine0', 'spine2', a track code), or '*' for all.
  courses text[] not null check (cardinality(courses) between 1 and 20),
  source text not null check (source in ('purchase', 'grant', 'coupon', 'org')),
  -- The payment provider's order id for a purchase; free text otherwise.
  order_ref text check (order_ref is null or char_length(order_ref) <= 200),
  note text check (note is null or char_length(note) <= 500),
  granted_by text check (granted_by is null or char_length(granted_by) <= 200),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,                 -- null: no end date
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index if not exists course_entitlement_user_idx on public.course_entitlement (user_id);
-- A provider order grants once, however often its webhook is replayed. A
-- plain unique index (nulls stay distinct) so an insert can name it in ON
-- CONFLICT; the webhook must use DO NOTHING, never a merge, or a replay would
-- clear revoked_at after a refund.
create unique index if not exists course_entitlement_order_idx
  on public.course_entitlement (source, order_ref);

-- ---------------------------------------------------------------------------
-- 2. The access rule
-- ---------------------------------------------------------------------------

-- True when the caller may read this course level. Security definer so the
-- policy on course_content can read the entitlement table whatever the
-- caller's own rights are; it only ever answers for auth.uid().
create or replace function public.has_course_access(p_course text, p_level integer)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select
    exists (
      select 1 from public.course_free_level f
      where f.course = p_course and f.level = p_level
    )
    or public.staff_role() is not null
    or exists (
      select 1 from public.course_entitlement e
      where e.user_id = auth.uid()
        and e.revoked_at is null
        and e.starts_at <= now()
        and (e.ends_at is null or e.ends_at > now())
        and (e.courses @> array['*'] or e.courses @> array[p_course])
    )
$$;

revoke execute on function public.has_course_access(text, integer) from public, anon;
grant execute on function public.has_course_access(text, integer) to authenticated;

-- Where a mission sits and whether the caller may open it, without its text.
-- The pages and routes use it to tell "does not exist" from "not bought".
-- Returns no row for an unknown mission.
create or replace function public.course_mission_gate(p_mission_id text)
returns table (course text, level smallint, allowed boolean)
language sql stable security definer
set search_path = public
as $$
  select c.course, c.level, public.has_course_access(c.course, c.level)
  from public.course_content c
  where c.mission_id = p_mission_id
$$;

revoke execute on function public.course_mission_gate(text) from public, anon;
grant execute on function public.course_mission_gate(text) to authenticated;

-- What a locked level holds, for the end-of-preview screen: titles and
-- minutes only, never screens or answers.
create or replace function public.course_level_preview(p_course text, p_level integer)
returns table (mission_id text, ord smallint, title text, minutes integer, boss boolean, level_title text, level_goal text)
language sql stable security definer
set search_path = public
as $$
  select
    c.mission_id,
    c.ord,
    left(coalesce(c.data ->> 'title', ''), 120),
    case when (c.data ->> 'minutes') ~ '^[0-9]{1,3}$' then (c.data ->> 'minutes')::integer else null end,
    coalesce(c.data -> 'boss' = 'true'::jsonb, false),
    left(coalesce(c.data ->> 'levelTitle', ''), 120),
    left(coalesce(c.data ->> 'levelGoal', ''), 300)
  from public.course_content c
  where c.course = p_course
    and c.level = p_level
    and coalesce(c.data ->> 'kind', '') <> 'skip_test'
  order by c.ord
$$;

revoke execute on function public.course_level_preview(text, integer) from public, anon;
grant execute on function public.course_level_preview(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Row-level security
-- ---------------------------------------------------------------------------
alter table public.course_free_level enable row level security;
alter table public.course_entitlement enable row level security;

drop policy if exists course_free_level_read on public.course_free_level;
create policy course_free_level_read
  on public.course_free_level for select
  to authenticated
  using (true);

drop policy if exists course_entitlement_own on public.course_entitlement;
create policy course_entitlement_own
  on public.course_entitlement for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists course_entitlement_staff on public.course_entitlement;
create policy course_entitlement_staff
  on public.course_entitlement for select
  to authenticated
  using (public.staff_role() is not null);

-- The change that closes the leak: mission content follows the access rule.
drop policy if exists course_content_read on public.course_content;
create policy course_content_read
  on public.course_content for select
  to authenticated
  using (public.has_course_access(course, level));

-- ---------------------------------------------------------------------------
-- 4. Privileges (the 0010 rule): anon nothing; authenticated SELECT only (RLS
--    decides which rows); all writes are the service role's.
-- ---------------------------------------------------------------------------
revoke all on public.course_free_level, public.course_entitlement from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.course_free_level, public.course_entitlement from authenticated;
grant select on public.course_free_level, public.course_entitlement to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Post-apply checks (run by hand; expected results in the comments)
-- ---------------------------------------------------------------------------
-- select table_name, privilege_type, grantee from information_schema.role_table_grants
--  where table_name in ('course_free_level','course_entitlement') and grantee in ('anon','authenticated') order by 1,3,2;
--   -> only SELECT for authenticated, nothing for anon
-- select policyname, qual from pg_policies where tablename = 'course_content';
--   -> course_content_read, has_course_access(course, (level)::integer)
-- select * from public.course_free_level;
--   -> spine0, 1
