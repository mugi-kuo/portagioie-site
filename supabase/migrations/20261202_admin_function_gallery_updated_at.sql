-- Safe, repeatable delta for a database where schema.sql is already installed.
-- This file changes only the is_site_admin() execute grants and gallery_images.updated_at.
-- It does not change Storage policies, rows, or existing tables beyond adding one column.

begin;

-- Keep the helper available to authenticated RLS checks, but not to anon/PUBLIC.
revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

-- The admin UI updates this field when publishing, reverting, or deleting gallery items.
-- Existing rows receive the current timestamp through the NOT NULL DEFAULT.
alter table public.gallery_images
  add column if not exists updated_at timestamptz not null default now();

commit;
