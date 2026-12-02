-- Portagioie: run this in the Supabase SQL Editor after creating a Free project.
-- Never add a Supabase service_role/secret key to browser files.

create extension if not exists pgcrypto;

create table if not exists public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.site_admins enable row level security;
revoke all on table public.site_admins from public, anon, authenticated;
grant select on public.site_admins to authenticated;
do $$
declare policy_record record;
begin
  for policy_record in select policyname from pg_policies where schemaname = 'public' and tablename = 'site_admins' loop
    execute format('drop policy if exists %I on public.site_admins', policy_record.policyname);
  end loop;
end $$;
create policy "Admins can read their own role" on public.site_admins
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.is_site_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.site_admins
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  character_name text not null,
  main_job text not null default '',
  bio text not null default '',
  note text not null default '',
  -- Private master image in draft-assets. Keep image_path for legacy rows.
  image_path text not null default '',
  published_image_path text not null default '',
  is_published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  caption text not null default '',
  image_path text not null default '',
  published_image_path text not null default '',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz,
  summary text not null default '',
  details text not null default '',
  status text not null default '募集中' check (status in ('募集中','締切','終了')),
  image_path text not null default '',
  published_image_path text not null default '',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  image_path text not null default '',
  published_image_path text not null default '',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  id text primary key check (id = 'main'),
  recruiting boolean not null default true,
  hero_image_path text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.site_settings (id, recruiting) values ('main', true)
on conflict (id) do nothing;

-- Draft revisions live separately so anonymous SELECTs on published rows can
-- never expose unpublished edits.
create table if not exists public.content_drafts (
  content_table text not null check (content_table in ('members','gallery_images','events','diary_posts','announcements')),
  content_id uuid not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (content_table, content_id)
);
alter table public.content_drafts enable row level security;
revoke all on table public.content_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.content_drafts to authenticated;
do $$
declare policy_record record;
begin
  for policy_record in select policyname from pg_policies where schemaname = 'public' and tablename = 'content_drafts' loop
    execute format('drop policy if exists %I on public.content_drafts', policy_record.policyname);
  end loop;
end $$;
create policy "Admins manage content drafts" on public.content_drafts
  for all to authenticated using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));

-- Private image originals are never served by public URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('draft-assets', 'draft-assets', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The public bucket contains only deliberately published copies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('published-assets', 'published-assets', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Content read and write policies are rebuilt as a known set so an old broad
-- SELECT or ALL policy cannot remain and override the publication checks.
do $$
declare
  table_name text;
  policy_record record;
begin
  foreach table_name in array array['members','gallery_images','events','diary_posts','announcements'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to anon, authenticated', table_name);
    execute format('grant insert, update, delete on public.%I to authenticated', table_name);
    for policy_record in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = table_name
    loop
      execute format('drop policy if exists %I on public.%I', policy_record.policyname, table_name);
    end loop;
    if table_name = 'announcements' then
      execute 'create policy "Public can read active announcements" on public.announcements for select to anon, authenticated using (is_active = true)';
    else
      execute format('create policy "Public can read published %1$s" on public.%1$I for select to anon, authenticated using (is_published = true)', table_name);
    end if;
    execute format('create policy "Admins can read all %1$s" on public.%1$I for select to authenticated using ((select public.is_site_admin()))', table_name);
    execute format('create policy "Admins can insert %1$s" on public.%1$I for insert to authenticated with check ((select public.is_site_admin()))', table_name);
    execute format('create policy "Admins can update %1$s" on public.%1$I for update to authenticated using ((select public.is_site_admin())) with check ((select public.is_site_admin()))', table_name);
    execute format('create policy "Admins can delete %1$s" on public.%1$I for delete to authenticated using ((select public.is_site_admin()))', table_name);
  end loop;
end $$;

-- Recruitment status remains public. Only admins can change it.
alter table public.site_settings enable row level security;
revoke all on table public.site_settings from public, anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;
drop policy if exists "Public can read site_settings" on public.site_settings;
create policy "Public can read site_settings" on public.site_settings
  for select to anon, authenticated using (true);
drop policy if exists "Admins can insert site_settings" on public.site_settings;
create policy "Admins can insert site_settings" on public.site_settings
  for insert to authenticated with check ((select public.is_site_admin()));
drop policy if exists "Admins can update site_settings" on public.site_settings;
create policy "Admins can update site_settings" on public.site_settings
  for update to authenticated using ((select public.is_site_admin())) with check ((select public.is_site_admin()));
drop policy if exists "Admins can delete site_settings" on public.site_settings;
create policy "Admins can delete site_settings" on public.site_settings
  for delete to authenticated using ((select public.is_site_admin()));

-- This site's Storage authorization is defined here as a complete policy set;
-- removing older broad policies prevents permissive OR rules from bypassing it.
do $$
declare policy_record record;
begin
  for policy_record in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy if exists %I on storage.objects', policy_record.policyname);
  end loop;
end $$;

drop policy if exists "Site assets are readable" on storage.objects;
create policy "Site assets are readable" on storage.objects
  for select to anon, authenticated using (bucket_id = 'published-assets');
drop policy if exists "Admins can upload site assets" on storage.objects;
create policy "Admins can upload site assets" on storage.objects
  for insert to authenticated with check (bucket_id = 'published-assets' and (select public.is_site_admin()));
drop policy if exists "Admins can update site assets" on storage.objects;
create policy "Admins can update site assets" on storage.objects
  for update to authenticated using (bucket_id = 'published-assets' and (select public.is_site_admin()))
  with check (bucket_id = 'published-assets' and (select public.is_site_admin()));
drop policy if exists "Admins can delete site assets" on storage.objects;
create policy "Admins can delete site assets" on storage.objects
  for delete to authenticated using (bucket_id = 'published-assets' and (select public.is_site_admin()));

drop policy if exists "Admins can read draft assets" on storage.objects;
create policy "Admins can read draft assets" on storage.objects
  for select to authenticated using (bucket_id = 'draft-assets' and (select public.is_site_admin()));
drop policy if exists "Admins can upload draft assets" on storage.objects;
create policy "Admins can upload draft assets" on storage.objects
  for insert to authenticated with check (bucket_id = 'draft-assets' and (select public.is_site_admin()));
drop policy if exists "Admins can update draft assets" on storage.objects;
create policy "Admins can update draft assets" on storage.objects
  for update to authenticated using (bucket_id = 'draft-assets' and (select public.is_site_admin()))
  with check (bucket_id = 'draft-assets' and (select public.is_site_admin()));
drop policy if exists "Admins can delete draft assets" on storage.objects;
create policy "Admins can delete draft assets" on storage.objects
  for delete to authenticated using (bucket_id = 'draft-assets' and (select public.is_site_admin()));

create table if not exists public.asset_cleanup_queue (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null check (bucket_id in ('draft-assets','published-assets','site-assets')),
  object_path text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (bucket_id, object_path)
);
alter table public.asset_cleanup_queue enable row level security;
revoke all on table public.asset_cleanup_queue from public, anon, authenticated;
grant select, insert, update, delete on public.asset_cleanup_queue to authenticated;
do $$
declare policy_record record;
begin
  for policy_record in select policyname from pg_policies where schemaname = 'public' and tablename = 'asset_cleanup_queue' loop
    execute format('drop policy if exists %I on public.asset_cleanup_queue', policy_record.policyname);
  end loop;
end $$;
create policy "Admins manage asset cleanup queue" on public.asset_cleanup_queue
  for all to authenticated
  using ((select public.is_site_admin()))
  with check ((select public.is_site_admin()));
