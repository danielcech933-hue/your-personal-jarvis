-- Private model storage for ROOM AI STUDIO (.glb only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'room-studio-models',
  'room-studio-models',
  false,
  10485760,
  array['model/gltf-binary', 'application/octet-stream']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = excluded.allowed_mime_types;

create policy room_studio_models_owner_select
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'room-studio-models'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy room_studio_models_owner_insert
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'room-studio-models'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy room_studio_models_owner_update
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'room-studio-models'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'room-studio-models'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy room_studio_models_owner_delete
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'room-studio-models'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
