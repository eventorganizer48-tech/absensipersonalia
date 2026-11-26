
-- =========================================================
-- DIREKTORI PANITIA (admin-only) + IMPORT EXCEL
-- Jalankan setelah schema.sql utama.
-- =========================================================

create table if not exists public.committee_members (
  id uuid primary key default gen_random_uuid(),
  committee_id text not null unique,
  full_name text not null,
  room text not null default '',
  photo_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.committee_members enable row level security;

drop policy if exists "committee admin read" on public.committee_members;
create policy "committee admin read"
on public.committee_members for select to authenticated
using (public.current_role() in ('admin','super_admin'));

drop policy if exists "committee admin insert" on public.committee_members;
create policy "committee admin insert"
on public.committee_members for insert to authenticated
with check (public.current_role() in ('admin','super_admin'));

drop policy if exists "committee admin update" on public.committee_members;
create policy "committee admin update"
on public.committee_members for update to authenticated
using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

drop policy if exists "committee admin delete" on public.committee_members;
create policy "committee admin delete"
on public.committee_members for delete to authenticated
using (public.current_role() in ('admin','super_admin'));

-- Import bulk: upsert by committee_id; photo_path kosong mempertahankan foto lama.
create or replace function public.admin_import_committee_members(p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  row_item jsonb;
  inserted_count integer := 0;
  updated_count integer := 0;
  existing_id uuid;
  normalized_id text;
begin
  if auth.uid() is null or public.current_role() not in ('admin','super_admin') then
    raise exception 'Akses admin diperlukan';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Format import harus berupa array';
  end if;

  for row_item in select value from jsonb_array_elements(p_rows)
  loop
    normalized_id := upper(trim(coalesce(row_item->>'committee_id','')));
    if normalized_id = '' or trim(coalesce(row_item->>'full_name','')) = '' then
      raise exception 'Setiap baris wajib memiliki ID Panitia dan Nama';
    end if;

    select id into existing_id
    from public.committee_members
    where committee_id = normalized_id;

    insert into public.committee_members
      (committee_id, full_name, room, photo_path, is_active, updated_at)
    values (
      normalized_id,
      trim(row_item->>'full_name'),
      trim(coalesce(row_item->>'room','')),
      nullif(trim(coalesce(row_item->>'photo_path','')),''),
      coalesce((row_item->>'is_active')::boolean,true),
      now()
    )
    on conflict (committee_id) do update set
      full_name = excluded.full_name,
      room = excluded.room,
      photo_path = coalesce(excluded.photo_path, committee_members.photo_path),
      is_active = excluded.is_active,
      updated_at = now();

    if existing_id is null then inserted_count := inserted_count + 1;
    else updated_count := updated_count + 1;
    end if;
  end loop;

  return jsonb_build_object('inserted',inserted_count,'updated',updated_count);
end;
$$;

revoke all on function public.admin_import_committee_members(jsonb) from public, anon;
grant execute on function public.admin_import_committee_members(jsonb) to authenticated;

-- Pencarian publik hanya mengembalikan identitas minimum; tidak membuka seluruh direktori.
create or replace function public.lookup_committee_member(p_committee_id text)
returns table(committee_id text, full_name text, room text, photo_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.committee_id, m.full_name, m.room, m.photo_path
  from public.committee_members m
  where m.committee_id = upper(trim(p_committee_id))
    and m.is_active = true
  limit 1
$$;

revoke all on function public.lookup_committee_member(text) from public;
grant execute on function public.lookup_committee_member(text) to anon, authenticated;

-- Foto panitia disimpan di bucket privat. Akses foto publik nanti diberikan
-- melalui signed URL dari endpoint yang dibatasi; jangan jadikan bucket publik.
insert into storage.buckets (id, name, public)
values ('committee-photos','committee-photos',false)
on conflict (id) do nothing;

drop policy if exists "committee photos admin upload" on storage.objects;
create policy "committee photos admin upload"
on storage.objects for insert to authenticated
with check (bucket_id='committee-photos' and public.current_role() in ('admin','super_admin'));

drop policy if exists "committee photos admin manage" on storage.objects;
create policy "committee photos admin manage"
on storage.objects for all to authenticated
using (bucket_id='committee-photos' and public.current_role() in ('admin','super_admin'))
with check (bucket_id='committee-photos' and public.current_role() in ('admin','super_admin'));
