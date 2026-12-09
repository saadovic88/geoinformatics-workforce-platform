-- Fix the path validator used by 0035. This explicit comparison avoids
-- PostgreSQL regular-expression escaping differences in SQL editors.

create or replace function public.update_my_avatar_path(avatar_path text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare normalized_path text := lower(trim(coalesce(avatar_path, '')));
declare owner_prefix text;
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  owner_prefix := auth.uid()::text || '/';
  if normalized_path not in (
    owner_prefix || 'profile.jpg',
    owner_prefix || 'profile.jpeg',
    owner_prefix || 'profile.png',
    owner_prefix || 'profile.webp'
  ) then
    raise exception 'Invalid avatar storage path.';
  end if;
  update public.profiles set avatar_url = normalized_path, updated_at = now() where id = auth.uid();
  return normalized_path;
end;
$$;

revoke all on function public.update_my_avatar_path(text) from public;
grant execute on function public.update_my_avatar_path(text) to authenticated;
