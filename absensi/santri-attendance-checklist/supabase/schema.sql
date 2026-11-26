-- SANTRI ATTENDANCE: skema fondasi
-- Jalankan melalui Supabase Dashboard > SQL Editor.
-- Zona waktu aplikasi: Asia/Jakarta.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  role text not null default 'pending' check (role in ('pending','admin','super_admin','committee')),
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger membuat profil dengan role pending. Metadata browser tidak dapat memilih role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email, role, approval_status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    'pending',
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.attendance_settings (
  id integer primary key default 1 check (id = 1),
  check_in_start time not null default '05:00',
  check_in_end time not null default '07:00',
  check_out_start time not null default '15:00',
  check_out_end time not null default '23:00',
  timezone text not null default 'Asia/Jakarta',
  updated_at timestamptz not null default now()
);
insert into public.attendance_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  attendance_date date not null default (now() at time zone 'Asia/Jakarta')::date,
  check_in_at timestamptz,
  check_in_photo_path text,
  check_out_at timestamptz,
  check_out_photo_path text,
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, attendance_date)
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text,
  starts_on date not null default (now() at time zone 'Asia/Jakarta')::date,
  due_on date not null,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on >= starts_on)
);

create table if not exists public.task_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id),
  assignee_id uuid not null references public.profiles(id),
  status text not null default 'assigned' check (status in ('assigned','in_progress','completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (task_id, assignee_id)
);

create table if not exists public.task_activity_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks(id),
  assignment_id uuid references public.task_assignments(id),
  actor_id uuid references public.profiles(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  request_type text not null check (request_type in ('izin','sakit')),
  request_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Helper untuk pemeriksaan role di policy RLS.
create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid()
$$;

alter table public.profiles enable row level security;
alter table public.attendance_settings enable row level security;
alter table public.attendance enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.task_activity_logs enable row level security;
alter table public.leave_requests enable row level security;

-- Profil: pengguna melihat profil sendiri; admin yang sudah disetujui dapat melihat seluruh profil.
create policy "profiles read own or admin" on public.profiles
for select to authenticated
using (id = auth.uid() or public.current_role() in ('admin','super_admin'));

-- Pengguna boleh memperbarui nama sendiri, bukan role/status persetujuan.
create policy "profiles update own basic" on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid())
  and approval_status = (select p.approval_status from public.profiles p where p.id = auth.uid()));

create policy "settings read authenticated" on public.attendance_settings
for select to authenticated using (true);
create policy "settings admin manage" on public.attendance_settings
for all to authenticated using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

create policy "attendance read own or admin" on public.attendance
for select to authenticated
using (user_id = auth.uid() or public.current_role() in ('admin','super_admin'));
create policy "attendance insert own" on public.attendance
for insert to authenticated with check (user_id = auth.uid());
create policy "attendance update own or admin" on public.attendance
for update to authenticated
using (user_id = auth.uid() or public.current_role() in ('admin','super_admin'))
with check (user_id = auth.uid() or public.current_role() in ('admin','super_admin'));

create policy "tasks read authenticated" on public.tasks
for select to authenticated using (deleted_at is null or public.current_role() in ('admin','super_admin'));
create policy "tasks admin manage" on public.tasks
for all to authenticated using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

create policy "assignments read own or admin" on public.task_assignments
for select to authenticated
using (assignee_id = auth.uid() or public.current_role() in ('admin','super_admin'));
create policy "assignments admin manage" on public.task_assignments
for all to authenticated using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));
create policy "assignee completes own task" on public.task_assignments
for update to authenticated
using (assignee_id = auth.uid())
with check (assignee_id = auth.uid() and status = 'completed');

create policy "logs read own assignment or admin" on public.task_activity_logs
for select to authenticated
using (
  public.current_role() in ('admin','super_admin')
  or exists (select 1 from public.task_assignments a where a.id = assignment_id and a.assignee_id = auth.uid())
);
create policy "logs insert authenticated actor" on public.task_activity_logs
for insert to authenticated with check (actor_id = auth.uid());

create policy "leave read own or admin" on public.leave_requests
for select to authenticated
using (user_id = auth.uid() or public.current_role() in ('admin','super_admin'));
create policy "leave create own" on public.leave_requests
for insert to authenticated with check (user_id = auth.uid());
create policy "leave admin update" on public.leave_requests
for update to authenticated
using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

-- Buat bucket privat untuk foto absensi. Jalankan juga jika bucket belum ada.
insert into storage.buckets (id, name, public)
values ('attendance-photos', 'attendance-photos', false)
on conflict (id) do nothing;

-- Pengguna hanya dapat membaca/mengunggah foto di folder dengan nama UID miliknya.
create policy "attendance photo upload own folder" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'attendance-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "attendance photo read own or admin" on storage.objects
for select to authenticated
using (
  bucket_id = 'attendance-photos'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.current_role() in ('admin','super_admin')
  )
);

-- CATATAN PENTING:
-- 1) Buat admin utama pertama secara terkontrol setelah akun mendaftar:
--    UPDATE public.profiles SET role='super_admin', approval_status='approved'
--    WHERE email='EMAIL_ADMIN_UTAMA';
-- 2) Setelah itu admin utama dapat menyetujui akun admin lain melalui dashboard tahap berikutnya.
-- 3) Soft delete tugas: isi deleted_at, jangan hapus row agar riwayat tetap ada.
-- 4) Sebelum produksi, RPC/server-side function perlu dipakai untuk mengunci perubahan status,
--    check-in/check-out satu kali, serta menyimpan audit log secara atomik.
