-- Private employee avatar upload. The profile stores only the Storage path;
-- clients display a short-lived signed URL and never a Base64 image payload.

create or replace function public.update_my_avatar_path(avatar_path text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare normalized_path text := lower(trim(coalesce(avatar_path, '')));
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if normalized_path !~ ('^' || auth.uid()::text || '/profile\\.(jpg|jpeg|png|webp)$') then
    raise exception 'Invalid avatar storage path.';
  end if;
  update public.profiles set avatar_url = normalized_path, updated_at = now() where id = auth.uid();
  return normalized_path;
end;
$$;

revoke all on function public.update_my_avatar_path(text) from public;
grant execute on function public.update_my_avatar_path(text) to authenticated;

drop policy if exists "users upload own files" on storage.objects;
create policy "private avatar upload by owner or administrator"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_privileged())
);

drop policy if exists "users change own files" on storage.objects;
create policy "private avatar update by owner or administrator"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_privileged())
)
with check (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_privileged())
);

drop policy if exists "users delete own files" on storage.objects;
create policy "private avatar delete by owner or administrator"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_privileged())
);

drop policy if exists "users read own files" on storage.objects;
create policy "private avatar read by owner or administrator"
on storage.objects for select to authenticated
using (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_privileged())
);

-- Preserve the existing private task/leave attachment workflow while applying
-- the stricter administrator-aware policy only to the avatars bucket.
create policy "users upload own task and leave files"
on storage.objects for insert to authenticated
with check (
  bucket_id in ('task-attachments', 'leave-attachments')
  and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "users update own task and leave files"
on storage.objects for update to authenticated
using (
  bucket_id in ('task-attachments', 'leave-attachments')
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id in ('task-attachments', 'leave-attachments')
  and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "users delete own task and leave files"
on storage.objects for delete to authenticated
using (
  bucket_id in ('task-attachments', 'leave-attachments')
  and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "users read own task and leave files"
on storage.objects for select to authenticated
using (
  bucket_id in ('task-attachments', 'leave-attachments')
  and (storage.foldername(name))[1] = auth.uid()::text
);
