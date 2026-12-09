-- Storage policies use the object key directly. This is resilient to
-- foldername() differences and permits a private signed URL only for its owner
-- or a designated company administrator.

drop policy if exists "private avatar upload by owner or administrator" on storage.objects;
drop policy if exists "private avatar update by owner or administrator" on storage.objects;
drop policy if exists "private avatar delete by owner or administrator" on storage.objects;
drop policy if exists "private avatar read by owner or administrator" on storage.objects;

create policy "private avatar upload by owner or administrator"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (name like auth.uid()::text || '/%' or public.is_privileged())
);

create policy "private avatar update by owner or administrator"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and (name like auth.uid()::text || '/%' or public.is_privileged())
)
with check (
  bucket_id = 'avatars'
  and (name like auth.uid()::text || '/%' or public.is_privileged())
);

create policy "private avatar delete by owner or administrator"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and (name like auth.uid()::text || '/%' or public.is_privileged())
);

create policy "private avatar read by owner or administrator"
on storage.objects for select to authenticated
using (
  bucket_id = 'avatars'
  and (name like auth.uid()::text || '/%' or public.is_privileged())
);
