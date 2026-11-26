-- Jalankan setelah schema.sql, committee-import.sql, dan admin-modules.sql.
grant select, insert, update, delete on public.committee_members to authenticated;
grant select, insert, update, delete on public.attendance_settings to authenticated;
grant select, insert, update, delete on public.committee_attendance to authenticated;
grant select, insert, update, delete on public.committee_tasks to authenticated;
grant select, insert, update, delete on public.committee_task_assignments to authenticated;

create or replace function public.get_committee_attendance_status(p_committee_id text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_member_id uuid;
  v_result jsonb;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select id into v_member_id from public.committee_members
  where committee_id = upper(trim(p_committee_id)) and is_active = true limit 1;
  if v_member_id is null then raise exception 'ID panitia tidak ditemukan atau nonaktif'; end if;
  select jsonb_build_object('check_in_at', a.check_in_at, 'check_out_at', a.check_out_at,
    'attendance_date', a.attendance_date)
  into v_result from public.committee_attendance a
  where a.committee_member_id = v_member_id and a.attendance_date = v_today;
  return coalesce(v_result, '{}'::jsonb);
end;
$$;

create or replace function public.record_committee_attendance(p_committee_id text, p_action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_member_id uuid;
  v_now timestamptz := now();
  v_local_time time := (now() at time zone 'Asia/Jakarta')::time;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_settings public.attendance_settings%rowtype;
  v_attendance public.committee_attendance%rowtype;
begin
  if p_action not in ('check_in','check_out') then raise exception 'Jenis absensi tidak valid'; end if;
  select id into v_member_id from public.committee_members
  where committee_id = upper(trim(p_committee_id)) and is_active = true limit 1;
  if v_member_id is null then raise exception 'ID panitia tidak ditemukan atau nonaktif'; end if;
  select * into v_settings from public.attendance_settings where id = 1;
  if not found then raise exception 'Pengaturan jadwal absensi belum tersedia'; end if;
  insert into public.committee_attendance(committee_member_id, attendance_date)
  values (v_member_id, v_today)
  on conflict (committee_member_id, attendance_date) do nothing;
  select * into v_attendance from public.committee_attendance
  where committee_member_id = v_member_id and attendance_date = v_today for update;

  if p_action = 'check_in' then
    if v_local_time < v_settings.check_in_start or v_local_time > v_settings.check_in_end then
      raise exception 'Absen masuk hanya tersedia pukul % sampai %', v_settings.check_in_start, v_settings.check_in_end;
    end if;
    if v_attendance.check_in_at is not null then raise exception 'Absen masuk hari ini sudah tercatat'; end if;
    update public.committee_attendance set check_in_at = v_now, updated_at = v_now where id = v_attendance.id;
    return jsonb_build_object('ok', true, 'message', 'Absen masuk berhasil dicatat.');
  end if;

  if v_local_time < v_settings.check_out_start or v_local_time > v_settings.check_out_end then
    raise exception 'Absen keluar hanya tersedia pukul % sampai %', v_settings.check_out_start, v_settings.check_out_end;
  end if;
  if v_attendance.check_in_at is null then raise exception 'Kamu harus absen masuk terlebih dahulu'; end if;
  if v_attendance.check_out_at is not null then raise exception 'Absen keluar hari ini sudah tercatat'; end if;
  update public.committee_attendance set check_out_at = v_now, updated_at = v_now where id = v_attendance.id;
  return jsonb_build_object('ok', true, 'message', 'Absen keluar berhasil dicatat.');
end;
$$;

revoke all on function public.get_committee_attendance_status(text) from public;
revoke all on function public.record_committee_attendance(text,text) from public;
grant execute on function public.get_committee_attendance_status(text) to anon, authenticated;
grant execute on function public.record_committee_attendance(text,text) to anon, authenticated;
grant execute on function public.lookup_committee_member(text) to anon, authenticated;
