
-- =========================================================
-- MODUL ADMIN: KONTROL ABSENSI, TUGAS HARIAN, LAPORAN CHECKLIST
-- Jalankan SETELAH schema.sql dan committee-import.sql.
-- =========================================================

create table if not exists public.committee_attendance (
  id uuid primary key default gen_random_uuid(),
  committee_member_id uuid not null references public.committee_members(id),
  attendance_date date not null default (now() at time zone 'Asia/Jakarta')::date,
  check_in_at timestamptz,
  check_out_at timestamptz,
  check_in_photo_path text,
  check_out_photo_path text,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (committee_member_id, attendance_date)
);

create table if not exists public.committee_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text,
  starts_on date not null default (now() at time zone 'Asia/Jakarta')::date,
  due_on date not null,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on >= starts_on)
);

create table if not exists public.committee_task_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.committee_tasks(id),
  committee_member_id uuid not null references public.committee_members(id),
  status text not null default 'assigned' check (status in ('assigned','in_progress','completed')),
  completed_at timestamptz,
  completed_by_member_id uuid references public.committee_members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, committee_member_id)
);

alter table public.committee_attendance enable row level security;
alter table public.committee_tasks enable row level security;
alter table public.committee_task_assignments enable row level security;

drop policy if exists "committee attendance admin all" on public.committee_attendance;
create policy "committee attendance admin all" on public.committee_attendance
for all to authenticated
using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

drop policy if exists "committee tasks admin all" on public.committee_tasks;
create policy "committee tasks admin all" on public.committee_tasks
for all to authenticated
using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

drop policy if exists "committee task assignments admin all" on public.committee_task_assignments;
create policy "committee task assignments admin all" on public.committee_task_assignments
for all to authenticated
using (public.current_role() in ('admin','super_admin'))
with check (public.current_role() in ('admin','super_admin'));

grant select, insert, update, delete on public.committee_attendance to authenticated;
grant select, insert, update, delete on public.committee_tasks to authenticated;
grant select, insert, update, delete on public.committee_task_assignments to authenticated;
grant select on public.committee_members to authenticated;
