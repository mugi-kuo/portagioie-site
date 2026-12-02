-- Portagioie draft/publish migration for an existing installation.
-- Back up the database and list every existing site-assets object first.
-- This migration creates draft-assets; copy existing objects there with the
-- same relative paths before deploying the new site. Do not delete old files.
-- This migration never deletes database rows or Storage objects.

-- Existing rows remain published to preserve their current public behavior.
-- New rows default to draft after the backfill column is added.
-- The existing is_site_admin() helper is intended for authenticated RLS checks only.
revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

do $$
declare v_table text;
begin
  foreach v_table in array array['members','gallery_images','events','diary_posts'] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_table and column_name = 'is_published'
    ) then
      execute format('alter table public.%I add column is_published boolean not null default false', v_table);
      execute format('update public.%I set is_published = true', v_table);
    end if;
    execute format('alter table public.%I alter column is_published set default false', v_table);

    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_table and column_name = 'published_image_path'
    ) then
      execute format('alter table public.%I add column published_image_path text', v_table);
      execute format('update public.%I set published_image_path = image_path where is_published = true', v_table);
      execute format($sql$update public.%I set published_image_path = '' where published_image_path is null$sql$, v_table);
      execute format($sql$alter table public.%I alter column published_image_path set default ''$sql$, v_table);
      execute format('alter table public.%I alter column published_image_path set not null', v_table);
    end if;
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_table and column_name = 'draft_data'
    ) then
      execute format('alter table public.%I add column draft_data jsonb', v_table);
    end if;
  end loop;
end $$;

alter table public.gallery_images alter column image_path set default '';
alter table public.gallery_images add column if not exists updated_at timestamptz not null default now();

-- Keep the existing announcement publication flag and all its values.
alter table public.announcements alter column is_active set default false;
alter table public.announcements add column if not exists draft_data jsonb;

-- Keep unpublished edits out of rows readable by visitors. Preserve any
-- previously staged JSON before removing the legacy columns.
create table if not exists public.content_drafts (
  content_table text not null check (content_table in ('members','gallery_images','events','diary_posts','announcements')),
  content_id uuid not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (content_table, content_id)
);
do $$
declare v_table text;
begin
  foreach v_table in array array['members','gallery_images','events','diary_posts','announcements'] loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_table and column_name = 'draft_data'
    ) then
      execute format(
        'insert into public.content_drafts (content_table, content_id, payload) select %L, id, draft_data from public.%I where draft_data is not null on conflict (content_table, content_id) do nothing',
        v_table, v_table
      );
      execute format('alter table public.%I drop column draft_data', v_table);
    end if;
  end loop;
end $$;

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

-- Keep old files in place but make the legacy bucket private. A new public
-- bucket receives only files referenced by published rows during migration.
update storage.buckets set public = false where id = 'site-assets';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('draft-assets', 'draft-assets', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('published-assets', 'published-assets', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Rebuild every policy on the five content tables. This removes legacy SELECT
-- and ALL policies that could otherwise combine permissively with these rules.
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

-- Rebuild Storage policies as a complete set so an old broad policy cannot
-- make draft-assets readable. Existing objects are not removed.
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

-- Legacy objects stay private and are retained for backup/manual recovery.
drop policy if exists "Admins can access legacy site assets" on storage.objects;
create policy "Admins can access legacy site assets" on storage.objects
  for all to authenticated using (bucket_id = 'site-assets' and (select public.is_site_admin()))
  with check (bucket_id = 'site-assets' and (select public.is_site_admin()));

create table if not exists public.asset_cleanup_queue (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null check (bucket_id in ('draft-assets','published-assets','site-assets')),
  object_path text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (bucket_id, object_path)
);
alter table public.asset_cleanup_queue drop constraint if exists asset_cleanup_queue_bucket_id_check;
alter table public.asset_cleanup_queue add constraint asset_cleanup_queue_bucket_id_check
  check (bucket_id in ('draft-assets','published-assets','site-assets'));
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
