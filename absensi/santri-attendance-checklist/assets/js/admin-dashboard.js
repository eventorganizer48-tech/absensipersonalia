
import { supabase } from "./supabase.js";

const $ = s => document.querySelector(s);

let importRows = [];
let reportRows = [];

const say = t => {
  $("#message").textContent = t;
};

const esc = v =>
  String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

async function init() {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    location.href = "../login.html";
    return;
  }

  const { data: p, error } = await supabase
    .from("profiles")
    .select("role,approval_status")
    .eq("id", user.id)
    .single();

  if (
    error ||
    p.approval_status !== "approved" ||
    !["admin", "super_admin"].includes(p.role)
  ) {
    await supabase.auth.signOut();
    location.href = "../login.html";
    return;
  }

  await loadMembers();
  await loadSettings();
  await loadTasks();
    // Menu khusus Super Admin
  if (p.role === "super_admin") {
    $("#adminApprovalTab").hidden = false;
    await loadAdminRequests();
  }
}

// =====================================
// NAVIGASI
// =====================================

document.querySelectorAll("[data-tab]").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach(x =>
      x.classList.toggle("active", x === b)
    );

    document.querySelectorAll(".section").forEach(x =>
      x.classList.toggle("active", x.id === b.dataset.tab)
    );
  });
});

// =====================================
// LOGOUT
// =====================================

$("#logout").addEventListener("click", async () => {
  await supabase.auth.signOut();
  location.href = "../login.html";
});

// =====================================
// MANAJEMEN PANITIA
// =====================================

async function loadMembers() {
  const { data, error } = await supabase
    .from("committee_members")
    .select("id,committee_id,full_name,room,is_active")
    .order("committee_id");

  if (error) {
    $("#membersBody").innerHTML =
      `<tr><td colspan="5">${esc(error.message)}</td></tr>`;

    say(error.message);
    return;
  }

  $("#membersBody").innerHTML = data.length
    ? data.map(m => `
      <tr>
        <td>${esc(m.committee_id)}</td>
        <td>${esc(m.full_name)}</td>
        <td>${esc(m.room)}</td>
        <td>${m.is_active ? "Aktif" : "Nonaktif"}</td>
        <td>
          ${
            m.is_active
              ? `<button
                  class="btn danger"
                  type="button"
                  data-delete-member="${esc(m.id)}"
                  data-member-name="${esc(m.full_name)}">
                  Hapus
                </button>`
              : "—"
          }
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="5">Belum ada data panitia.</td></tr>`;

  // Daftar panitia untuk penugasan
  $("#taskAssignees").innerHTML = data
    .filter(m => m.is_active)
    .map(m => `
      <option value="${m.id}">
        ${esc(m.committee_id)} — ${esc(m.full_name)}
      </option>
    `)
    .join("");

  // Tombol hapus satu panitia
  document.querySelectorAll("[data-delete-member]").forEach(button => {
    button.addEventListener("click", async () => {
      const memberName =
        button.dataset.memberName || "panitia ini";

      if (!confirm(
        `Nonaktifkan ${memberName}? Data absensi dan riwayat tugas tetap disimpan.`
      )) {
        return;
      }

      button.disabled = true;

      const { error } = await supabase
        .from("committee_members")
        .update({ is_active: false })
        .eq("id", button.dataset.deleteMember);

      if (error) {
        say("Gagal menghapus panitia: " + error.message);
        button.disabled = false;
        return;
      }

      say(
        `${memberName} berhasil dihapus dari daftar aktif. Riwayat tetap tersimpan.`
      );

      await loadMembers();
    });
  });
}

// =====================================
// HAPUS SEMUA PANITIA
// =====================================

$("#deleteAllMembers").addEventListener("click", async () => {
  const { count, error: countError } = await supabase
    .from("committee_members")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true);

  if (countError) {
    say("Gagal memeriksa data panitia: " + countError.message);
    return;
  }

  if (!count) {
    say("Tidak ada panitia aktif untuk dihapus.");
    return;
  }

  const confirmed = confirm(
    `Yakin ingin menghapus semua ${count} panitia aktif? Data absensi dan riwayat tugas tidak akan dihapus; semua panitia hanya dinonaktifkan.`
  );

  if (!confirmed) return;

  const { error } = await supabase
    .from("committee_members")
    .update({ is_active: false })
    .eq("is_active", true);

  if (error) {
    say("Gagal menghapus semua panitia: " + error.message);
    return;
  }

  say(
    `${count} panitia berhasil dinonaktifkan. Riwayat tetap tersimpan.`
  );

  await loadMembers();
});

// =====================================
// SIMPAN PANITIA
// =====================================

$
$("#memberForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const form = e.currentTarget;
  const submitButton = form.querySelector('button[type="submit"], button:not([type])');
  const photoFile = $("#memberPhoto")?.files?.[0] || null;

  const committeeId = $("#committeeId").value.trim().toUpperCase();
  const fullName = $("#fullName").value.trim();
  const room = $("#room").value.trim();

  if (!committeeId || !fullName) {
    say("ID dan nama panitia wajib diisi.");
    return;
  }

  // Validasi foto
  if (photoFile) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(photoFile.type)) {
      say("Foto harus berformat JPG, PNG, atau WEBP.");
      return;
    }

    if (photoFile.size > 5 * 1024 * 1024) {
      say("Ukuran foto maksimal 5 MB.");
      return;
    }
  }

  if (submitButton) submitButton.disabled = true;
  say("Sedang menyimpan data panitia...");

  let uploadedPath = null;

  try {
    // Ambil data lama agar foto lama tidak hilang
    const { data: oldMember, error: oldError } = await supabase
      .from("committee_members")
      .select("photo_path")
      .eq("committee_id", committeeId)
      .maybeSingle();

    if (oldError) throw oldError;

    let photoPath = oldMember?.photo_path || null;

    // Upload foto baru jika admin memilih file
    if (photoFile) {
      const extension = photoFile.type === "image/jpeg"
        ? "jpg"
        : photoFile.type === "image/png"
          ? "png"
          : "webp";

      const safeId = committeeId.replace(/[^A-Z0-9_-]/g, "_");

      const fileName = `${Date.now()}.${extension}`;
      uploadedPath = `${safeId}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("committee-photos")
        .upload(uploadedPath, photoFile, {
          cacheControl: "3600",
          contentType: photoFile.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      photoPath = uploadedPath;
    }

    // Simpan data panitia ke database
    const row = {
      committee_id: committeeId,
      full_name: fullName,
      room: room || null,
      photo_path: photoPath,
      is_active: true
    };

    const { error: saveError } = await supabase
      .from("committee_members")
      .upsert(row, {
        onConflict: "committee_id"
      });

    if (saveError) throw saveError;

    say(
      photoFile
        ? "Data panitia dan foto berhasil disimpan."
        : "Data panitia berhasil disimpan."
    );

    form.reset();
    await loadMembers();

  } catch (error) {
    console.error("Gagal menyimpan panitia:", error);

    // Hapus foto baru jika penyimpanan database gagal
    if (uploadedPath) {
      const { error: removeError } = await supabase.storage
        .from("committee-photos")
        .remove([uploadedPath]);

      if (removeError) {
        console.error("Gagal membersihkan foto:", removeError);
      }
    }

    say("Gagal menyimpan panitia: " + error.message);

  } finally {
    if (submitButton) submitButton.disabled = false;
  }
});


// =====================================
// IMPORT EXCEL
// =====================================

$("#excelFile").addEventListener("change", async e => {
  const file = e.target.files[0];

  importRows = [];
  $("#importBtn").disabled = true;

  if (!file) return;

  try {
    const wb = XLSX.read(
      await file.arrayBuffer(),
      { type: "array" }
    );

    const rows = XLSX.utils.sheet_to_json(
      wb.Sheets[wb.SheetNames[0]],
      { defval: "" }
    );

    importRows = rows.map(r => {
      const x = {};

      Object.entries(r).forEach(([k, v]) => {
        x[String(k).trim().toLowerCase()] = v;
      });

      return {
        committee_id: String(
          x["id panitia"] ?? x["id"] ?? ""
        ).trim().toUpperCase(),

        full_name: String(x["nama"] ?? "").trim(),

        room: String(x["kamar"] ?? "").trim(),

        photo_path:
          String(x["foto"] ?? "").trim() || null,

        is_active:
          String(x["aktif"] ?? "ya").toLowerCase() !== "tidak"
      };
    }).filter(r => r.committee_id || r.full_name);

    if (importRows.some(r => !r.committee_id || !r.full_name)) {
      throw Error("Ada baris yang tidak memiliki ID atau Nama.");
    }

    $("#importPreview").textContent =
      `${importRows.length} baris siap diimpor.`;

    $("#importBtn").disabled = !importRows.length;

  } catch (err) {
    say(err.message);
  }
});

$("#importBtn").addEventListener("click", async () => {
  if (!confirm(
    `Import ${importRows.length} baris? ID yang sama akan diperbarui.`
  )) return;

  const { data, error } = await supabase.rpc(
    "admin_import_committee_members",
    { p_rows: importRows }
  );

  if (error) {
    say(error.message);
    return;
  }

  say(
    `Import selesai: ${data.inserted} ditambahkan, ${data.updated} diperbarui.`
  );

  importRows = [];
  $("#excelFile").value = "";
  $("#importPreview").textContent = "Belum ada file dipilih.";
  $("#importBtn").disabled = true;

  await loadMembers();
});

$("#templateBtn").addEventListener("click", () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ["ID Panitia", "Nama", "Kamar", "Foto", "Aktif"],
    ["PNT-001", "Ahmad", "Kamar A1", "", "Ya"]
  ]);

  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, "Panitia");

  XLSX.writeFile(wb, "template-panitia.xlsx");
});

// =====================================
// PENGATURAN ABSENSI
// =====================================

async function loadSettings() {
  const { data, error } = await supabase
    .from("attendance_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    say(error.message);
    return;
  }

  if (data) {
    $("#inStart").value = data.check_in_start?.slice(0, 5);
    $("#inEnd").value = data.check_in_end?.slice(0, 5);
    $("#outStart").value = data.check_out_start?.slice(0, 5);
    $("#outEnd").value = data.check_out_end?.slice(0, 5);
  }
}

$("#saveSettings").addEventListener("click", async () => {
  const row = {
    id: 1,
    check_in_start: $("#inStart").value,
    check_in_end: $("#inEnd").value,
    check_out_start: $("#outStart").value,
    check_out_end: $("#outEnd").value,
    timezone: "Asia/Jakarta",
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase
    .from("attendance_settings")
    .upsert(row, { onConflict: "id" });

  say(
    error
      ? error.message
      : "Jam absensi berhasil diperbarui."
  );
});

// =====================================
// LAPORAN ABSENSI
// =====================================

$("#loadAttendance").addEventListener("click", async () => {
  const { data, error } = await supabase
    .from("committee_attendance")
    .select(`
      attendance_date,
      check_in_at,
      check_out_at,
      committee_members(committee_id,full_name)
    `)
    .order("attendance_date", { ascending: false })
    .limit(300);

  if (error) {
    say(error.message);
    return;
  }

  $("#attendanceBody").innerHTML = data.length
    ? data.map(a => `
      <tr>
        <td>${esc(a.attendance_date)}</td>
        <td>${esc(a.committee_members?.committee_id)}</td>
        <td>${esc(a.committee_members?.full_name)}</td>
        <td>
          ${
            a.check_in_at
              ? new Date(a.check_in_at).toLocaleString("id-ID")
              : "—"
          }
        </td>
        <td>
          ${
            a.check_out_at
              ? new Date(a.check_out_at).toLocaleString("id-ID")
              : "—"
          }
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="5">Belum ada catatan absensi.</td></tr>`;
});

// =====================================
// PEKERJAAN HARIAN
// =====================================

$("#taskStart").value = new Date().toISOString().slice(0, 10);
$("#taskDue").value = new Date().toISOString().slice(0, 10);

$("#taskForm").addEventListener("submit", async e => {
  e.preventDefault();

  const selected = [
    ...$("#taskAssignees").selectedOptions
  ].map(o => o.value);

  if (!selected.length) {
    say("Pilih minimal satu panitia untuk pekerjaan ini.");
    return;
  }

  const { data: { user } } = await supabase.auth.getUser();

  const { data: task, error } = await supabase
    .from("committee_tasks")
    .insert({
      title: $("#taskTitle").value.trim(),
      description: $("#taskDescription").value.trim(),
      location: $("#taskLocation").value.trim(),
      starts_on: $("#taskStart").value,
      due_on: $("#taskDue").value,
      created_by: user.id
    })
    .select()
    .single();

  if (error) {
    say(error.message);
    return;
  }

  const rows = selected.map(id => ({
    task_id: task.id,
    committee_member_id: id
  }));

  const result = await supabase
    .from("committee_task_assignments")
    .insert(rows);

  if (result.error) {
    say(
      "Pekerjaan dibuat, tetapi penugasan gagal: " +
      result.error.message
    );
    return;
  }

  say("Pekerjaan berhasil ditambahkan dan ditugaskan.");

  e.target.reset();

  $("#taskStart").value = new Date().toISOString().slice(0, 10);
  $("#taskDue").value = new Date().toISOString().slice(0, 10);

  await loadTasks();
});

// =====================================
// MEMUAT DAFTAR PEKERJAAN
// =====================================

async function loadTasks() {
  const { data, error } = await supabase
    .from("committee_tasks")
    .select(`
      id,
      title,
      starts_on,
      due_on,
      committee_task_assignments (
        status,
        committee_members:committee_members!committee_task_assignments_committee_member_id_fkey (
          committee_id,
          full_name
        )
      )
    `)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Gagal memuat pekerjaan:", error);

    $("#tasksBody").innerHTML =
      `<tr><td colspan="5">${esc(error.message)}</td></tr>`;

    return;
  }

  $("#tasksBody").innerHTML = data.map(t => {
    const assignments = t.committee_task_assignments || [];

    const names = assignments
      .map(a => a.committee_members?.full_name)
      .filter(Boolean)
      .join(", ");

    const done = assignments.filter(
      a => a.status === "completed"
    ).length;

    return `
      <tr>
        <td><b>${esc(t.title)}</b></td>
        <td>${esc(t.starts_on)} – ${esc(t.due_on)}</td>
        <td>${esc(names || "—")}</td>
        <td>${done}/${assignments.length} selesai</td>
        <td>
          <button
            class="btn danger"
            type="button"
            data-delete-task="${t.id}">
            Arsipkan
          </button>
        </td>
      </tr>
    `;
  }).join("");

  document.querySelectorAll("[data-delete-task]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm(
        "Arsipkan pekerjaan ini? Riwayat checklist tetap disimpan."
      )) return;

      const { error } = await supabase
        .from("committee_tasks")
        .update({
          deleted_at: new Date().toISOString(),
          is_active: false
        })
        .eq("id", button.dataset.deleteTask);

      say(
        error
          ? error.message
          : "Pekerjaan diarsipkan; riwayat tetap tersimpan."
      );

      if (!error) await loadTasks();
    });
  });
}

// =====================================
// LAPORAN CHECKLIST
// =====================================

$("#runReport").addEventListener("click", async () => {
  say("Sedang mengambil data laporan...");

  const { data, error } = await supabase
    .from("committee_task_assignments")
    .select(`
      id,
      status,
      completed_at,
      created_at,
      committee_members:committee_members!committee_task_assignments_committee_member_id_fkey (
        committee_id,
        full_name
      ),
      committee_tasks:committee_tasks!committee_task_assignments_task_id_fkey (
        title,
        due_on,
        starts_on,
        deleted_at
      )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Laporan checklist gagal:", error);
    say("Gagal mengambil laporan: " + error.message);
    return;
  }

  const from = $("#reportFrom").value;
  const to = $("#reportTo").value;

  reportRows = (data || []).filter(r => {
    const task = r.committee_tasks;

    if (!task || task.deleted_at) return false;

    const date = task.starts_on || "";

    return (!from || date >= from) &&
           (!to || date <= to);
  });

  const isDone = s => s === "completed";

  const isProgress = s =>
    ["in_progress", "processing", "dikerjakan"].includes(
      String(s || "").toLowerCase()
    );

  const done = reportRows.filter(
    r => isDone(r.status)
  ).length;

  const progress = reportRows.filter(
    r => isProgress(r.status)
  ).length;

  const pending = reportRows.length - done - progress;

  $("#rTotal").textContent = reportRows.length;
  $("#rDone").textContent = done;
  $("#rProgress").textContent = progress;
  $("#rPending").textContent = pending;

  $("#reportBody").innerHTML = reportRows.length
    ? reportRows.map(r => {
        const status = isDone(r.status)
          ? "Selesai"
          : isProgress(r.status)
            ? "Dikerjakan"
            : "Belum selesai";

        return `
          <tr>
            <td>${esc(r.committee_members?.committee_id)}</td>
            <td>${esc(r.committee_members?.full_name)}</td>
            <td>${esc(r.committee_tasks?.title)}</td>
            <td>${esc(r.committee_tasks?.due_on)}</td>
            <td>${status}</td>
            <td>
              ${
                r.completed_at
                  ? new Date(r.completed_at).toLocaleString("id-ID")
                  : "—"
              }
            </td>
          </tr>
        `;
      }).join("")
    : `<tr><td colspan="6">Belum ada data penugasan.</td></tr>`;

  say(
    `Laporan berhasil dimuat: ${reportRows.length} penugasan.`
  );
});

// =====================================
// EKSPOR LAPORAN EXCEL
// =====================================

$("#exportReport").addEventListener("click", () => {
  if (!reportRows.length) {
    say("Tampilkan laporan terlebih dahulu.");
    return;
  }

  const rows = [
    [
      "ID Panitia",
      "Nama",
      "Pekerjaan",
      "Batas",
      "Status",
      "Waktu Selesai"
    ],

    ...reportRows.map(r => [
      r.committee_members?.committee_id || "",
      r.committee_members?.full_name || "",
      r.committee_tasks?.title || "",
      r.committee_tasks?.due_on || "",
      r.status || "",
      r.completed_at || ""
    ])
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, "Checklist");

  XLSX.writeFile(
    wb,
    "laporan-checklist-panitia.xlsx"
  );
});

// =====================================
// JALANKAN SISTEM
// =====================================


// =====================================
// PERSETUJUAN ADMIN - SUPER ADMIN SAJA
// =====================================

async function loadAdminRequests() {
  const body = $("#adminRequestsBody");

  body.innerHTML = `
    <tr><td colspan="3">Memuat permintaan...</td></tr>
  `;

  const { data, error } = await supabase.rpc(
    "get_pending_admin_requests"
  );

  if (error) {
    body.innerHTML = `
      <tr><td colspan="3">${esc(error.message)}</td></tr>
    `;
    return;
  }

  if (!data || !data.length) {
    body.innerHTML = `
      <tr><td colspan="3">Tidak ada permintaan admin.</td></tr>
    `;
    return;
  }

  body.innerHTML = data.map(user => `
    <tr>
      <td>${esc(user.email)}</td>
      <td>
        ${user.registered_at
          ? new Date(user.registered_at).toLocaleString("id-ID")
          : "—"}
      </td>
      <td>
        <div class="actions">
          <button
            class="btn primary"
            type="button"
            data-review-user="${esc(user.user_id)}"
            data-decision="approved">
            Setujui
          </button>

          <button
            class="btn danger"
            type="button"
            data-review-user="${esc(user.user_id)}"
            data-decision="rejected">
            Tolak
          </button>
        </div>
      </td>
    </tr>
  `).join("");
}

// Muat ulang permintaan
$("#reloadAdminRequests").addEventListener(
  "click",
  loadAdminRequests
);

// Proses persetujuan atau penolakan
$("#adminRequestsBody").addEventListener(
  "click",
  async (event) => {
    const button = event.target.closest("[data-review-user]");

    if (!button) return;

    const userId = button.dataset.reviewUser;
    const decision = button.dataset.decision;

    const actionText = decision === "approved"
      ? "menyetujui"
      : "menolak";

    if (!confirm(`Yakin ingin ${actionText} permintaan admin ini?`)) {
      return;
    }

    button.disabled = true;

    const { error } = await supabase.rpc(
      "review_admin_request",
      {
        p_user_id: userId,
        p_decision: decision
      }
    );

    if (error) {
      say("Gagal memproses permintaan: " + error.message);
      button.disabled = false;
      return;
    }

    say(
      decision === "approved"
        ? "Admin berhasil disetujui."
        : "Permintaan admin berhasil ditolak."
    );

    await loadAdminRequests();
  }
);

init();
