-- Add the published hero image path without replacing rows or changing RLS/Storage policies.
begin;

alter table public.site_settings
  add column if not exists hero_image_path text not null default '';

commit;
