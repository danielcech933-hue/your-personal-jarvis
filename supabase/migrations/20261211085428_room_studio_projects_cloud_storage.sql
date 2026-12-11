-- Private cloud persistence for ROOM AI STUDIO.
-- Every row belongs to the authenticated user; no public or anonymous access.

create table public.room_studio_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_project_id text not null default 'default'
    check (char_length(client_project_id) between 1 and 80),
  project_name text not null default 'Můj pokoj'
    check (char_length(project_name) between 1 and 60),
  scene jsonb not null
    check (jsonb_typeof(scene) = 'object' and pg_column_size(scene) <= 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint room_studio_projects_owner_key unique (user_id, client_project_id)
);

alter table public.room_studio_projects enable row level security;

create policy room_studio_projects_owner_select
  on public.room_studio_projects
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy room_studio_projects_owner_insert
  on public.room_studio_projects
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy room_studio_projects_owner_update
  on public.room_studio_projects
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy room_studio_projects_owner_delete
  on public.room_studio_projects
  for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.room_studio_projects from public, anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.room_studio_projects to authenticated;
