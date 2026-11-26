-- CHECKLIST PANITIA: RPC baca tugas dan tandai selesai.
-- Jalankan setelah schema.sql, committee-import.sql, dan admin-modules.sql.
-- Catatan: ID saja bukan bukti identitas; tambahkan PIN/QR unik sebelum produksi.

create or replace function public.get_committee_tasks(p_committee_id text)
returns table (
  assignment_id uuid,
  task_id uuid,
  title text,
  description text,
  location text,
  starts_on date,
  due_on date,
  status text,
  completed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member_id uuid;
begin
  select m.id into v_member_id
  from public.committee_members m
  where m.committee_id = upper(trim(p_committee_id))
    and m.is_active = true
  limit 1;

  if v_member_id is null then
    raise exception 'ID panitia tidak ditemukan atau nonaktif';
  end if;

  return query
  select a.id, t.id, t.title, t.description, t.location,
         t.starts_on, t.due_on, a.status, a.completed_at
  from public.committee_task_assignments a
  join public.committee_tasks t on t.id = a.task_id
  where a.committee_member_id = v_member_id
    and t.deleted_at is null
    and t.is_active = true
  order by t.due_on asc, t.created_at desc;
end;
$$;

create or replace function public.complete_committee_task(
  p_committee_id text,
  p_assignment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid;
  v_status text;
begin
  select m.id into v_member_id
  from public.committee_members m
  where m.committee_id = upper(trim(p_committee_id))
    and m.is_active = true
  limit 1;

  if v_member_id is null then
    raise exception 'ID panitia tidak ditemukan atau nonaktif';
  end if;

  update public.committee_task_assignments a
  set status = 'completed',
      completed_at = coalesce(a.completed_at, now()),
      completed_by_member_id = v_member_id,
      updated_at = now()
  from public.committee_tasks t
  where a.id = p_assignment_id
    and a.committee_member_id = v_member_id
    and t.id = a.task_id
    and t.deleted_at is null
    and t.is_active = true
  returning a.status into v_status;

  if not found then
    raise exception 'Tugas tidak ditemukan atau bukan tugas milik ID panitia ini';
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_status,
    'message', 'Pekerjaan berhasil ditandai selesai.'
  );
end;
$$;

revoke all on function public.get_committee_tasks(text) from public;
revoke all on function public.complete_committee_task(text,uuid) from public;
grant execute on function public.get_committee_tasks(text) to anon, authenticated;
grant execute on function public.complete_committee_task(text,uuid) to anon, authenticated;
