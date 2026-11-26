
import { supabase } from "./supabase.js";

const $ = (selector) => document.querySelector(selector);

let currentMember = null;
let currentAttendance = null;
let busy = false;
let taskBusy = false;

// ================================
// PESAN STATUS
// ================================

const setStatus = (text, isError = false) => {
  const el = $("#statusMessage");
  if (!el) return;

  el.textContent = text;
  el.style.color = isError ? "#b83c3c" : "";
};

// ================================
// AMANKAN TEKS HTML
// ================================

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

// ================================
// JAM DAN TANGGAL
// ================================

function updateClock() {
  const now = new Date();

  $("#clock").textContent = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(now);

  $("#dateText").textContent = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(now);
}

// ================================
// RESET DATA PANITIA
// ================================

function clearMember() {
  currentMember = null;
  currentAttendance = null;

  $("#personCard")?.classList.remove("visible");

  $("#taskList").innerHTML =
    '<div class="task-empty">Masukkan ID panitia dan tekan Cari ID untuk melihat tugas.</div>';

  $("#taskTotal").textContent = "0 Tugas";
  $("#taskDone").textContent = "0";
  $("#taskPending").textContent = "0";
  $("#taskProgress").textContent = "0%";
  $("#taskMessage").textContent = "";

  const photo = $("#personPhoto");

  if (photo) {
    photo.innerHTML = "Foto";
    photo.className = "person-photo";
  }

  $("#checkIn").disabled = true;
  $("#checkOut").disabled = true;
}

// ================================
// TOMBOL ABSENSI
// ================================

function updateButtons() {
  const found = Boolean(currentMember);

  $("#checkIn").disabled =
    !found || busy || Boolean(currentAttendance?.check_in_at);

  $("#checkOut").disabled =
    !found ||
    busy ||
    !currentAttendance?.check_in_at ||
    Boolean(currentAttendance?.check_out_at);

  if (currentAttendance?.check_out_at) {
    setStatus("Absensi hari ini sudah lengkap. Terima kasih.");
  } else if (currentAttendance?.check_in_at) {
    setStatus("Absen masuk sudah tercatat. Silakan absen keluar sesuai jadwal.");
  } else if (found) {
    setStatus("Identitas ditemukan. Silakan lakukan absensi sesuai jadwal.");
  }
}

// ================================
// MENCARI DATA PANITIA
// ================================

async function lookupMember() {
  const committeeId = $("#committeeId").value.trim().toUpperCase();

  clearMember();

  if (!committeeId) {
    setStatus("Silakan masukkan ID panitia terlebih dahulu.", true);
    return;
  }

  $("#findButton").disabled = true;
  setStatus("Sedang mencari data panitia...");

  try {
    const { data, error } = await supabase.rpc(
      "lookup_committee_member",
      {
        p_committee_id: committeeId
      }
    );

    if (error) throw error;

    const member = Array.isArray(data) ? data[0] : data;

    if (!member) {
      setStatus("ID panitia tidak ditemukan atau sudah nonaktif.", true);
      return;
    }

    currentMember = member;

    console.log("DATA PANITIA:", member);
    console.log("LOKASI FOTO:", member.photo_path);

    $("#personName").textContent =
      member.full_name || "Nama tidak tersedia";

    $("#personRoom").textContent =
      `Kamar: ${member.room || "—"}`;

    $("#personId").textContent =
      `ID: ${member.committee_id}`;

    $("#personCard").classList.add("visible");

    // ================================
    // MENAMPILKAN FOTO PANITIA
    // ================================

    const photo = $("#personPhoto");

    if (photo) {
      const initial = (member.full_name || "?")
        .charAt(0)
        .toUpperCase();

      photo.innerHTML = initial;

      if (member.photo_path) {
        const {
          data: photoData,
          error: photoError
        } = await supabase.storage
          .from("committee-photos")
          .createSignedUrl(member.photo_path, 3600);

        if (photoError) {
          console.error("Gagal mengambil foto:", photoError);
        } else if (photoData?.signedUrl) {
          const img = document.createElement("img");

          img.src = photoData.signedUrl;
          img.alt = `Foto ${member.full_name}`;
          img.className = "person-photo-img";

          img.onerror = () => {
            img.remove();
            photo.textContent = initial;
          };

          photo.innerHTML = "";
          photo.appendChild(img);
        }
      }
    }

    // Ambil status absensi dan tugas
    await loadTodayAttendance();
    await loadMyTasks();

    updateButtons();

  } catch (error) {
    console.error(error);

    setStatus(
      `Pencarian gagal: ${error.message || "Terjadi kesalahan."}`,
      true
    );

  } finally {
    $("#findButton").disabled = false;
  }
}

// ================================
// MEMUAT STATUS ABSENSI
// ================================

async function loadTodayAttendance() {
  currentAttendance = null;

  const { data, error } = await supabase.rpc(
    "get_committee_attendance_status",
    {
      p_committee_id: currentMember.committee_id
    }
  );

  if (error) throw error;

  currentAttendance = data || {};
}


// ================================
// MEMUAT PEKERJAAN PANITIA
// ================================

async function loadMyTasks() {
  const list = $("#taskList");

  list.innerHTML =
    '<div class="task-empty">Memuat daftar pekerjaan...</div>';

  $("#taskMessage").textContent = "";

  const { data, error } = await supabase.rpc(
    "get_committee_tasks",
    {
      p_committee_id: currentMember.committee_id
    }
  );

  if (error) {
    list.innerHTML =
      '<div class="task-empty">Daftar pekerjaan belum dapat dimuat.</div>';

    $("#taskMessage").textContent = error.message;
    $("#taskMessage").style.color = "#b83c3c";
    return;
  }

  const tasks = Array.isArray(data) ? data : [];

  const done = tasks.filter(
    task => task.status === "completed"
  ).length;

  const pending = tasks.length - done;

  const progress = tasks.length
    ? Math.round((done / tasks.length) * 100)
    : 0;

  $("#taskTotal").textContent = `${tasks.length} Tugas`;
  $("#taskDone").textContent = String(done);
  $("#taskPending").textContent = String(pending);
  $("#taskProgress").textContent = `${progress}%`;

  if (!tasks.length) {
    list.innerHTML =
      '<div class="task-empty">Belum ada pekerjaan yang ditugaskan kepada kamu.</div>';
    return;
  }

  list.innerHTML = tasks.map(task => {
    const completed = task.status === "completed";

    return `
      <article class="task-item">

        <div class="task-item-top">
          <h3>${escapeHtml(task.title)}</h3>

          <span class="task-status ${completed ? "completed" : ""}">
            ${completed ? "Selesai" : "Belum selesai"}
          </span>
        </div>

        ${
          task.description
            ? `<div class="task-description">${escapeHtml(task.description)}</div>`
            : ""
        }

        <div class="task-meta">
          ${
            task.location
              ? `<span>Lokasi: ${escapeHtml(task.location)}</span>`
              : ""
          }

          <span>Mulai: ${escapeHtml(task.starts_on || "—")}</span>
          <span>Batas: ${escapeHtml(task.due_on || "—")}</span>
        </div>

        ${
          completed
            ? `
              <div class="completion-note">
                <strong>Keterangan penyelesaian:</strong>
                <p>${escapeHtml(task.completion_note || "Belum ada keterangan.")}</p>
              </div>
              <button class="task-complete" type="button" disabled>
                Sudah diselesaikan
              </button>
            `
            : `
              <div class="completion-form">
                <label for="note-${escapeHtml(task.assignment_id)}">
                  Keterangan pekerjaan
                </label>

                <textarea
                  id="note-${escapeHtml(task.assignment_id)}"
                  class="completion-input"
                  rows="3"
                  maxlength="1000"
                  placeholder="Jelaskan pekerjaan yang sudah dilakukan..."
                ></textarea>

                <button
                  class="task-complete"
                  type="button"
                  data-complete-task="${escapeHtml(task.assignment_id)}"
                >
                  Tandai selesai
                </button>
              </div>
            `
        }

      </article>
    `;
  }).join("");

  list.querySelectorAll("[data-complete-task]").forEach(button => {
    button.addEventListener("click", async () => {

      if (taskBusy || !currentMember) return;

      const assignmentId = button.dataset.completeTask;

      const noteInput = document.getElementById(
        `note-${assignmentId}`
      );

      const completionNote = noteInput?.value.trim();

      if (!completionNote) {
        $("#taskMessage").textContent =
          "Isi keterangan pekerjaan terlebih dahulu.";
        $("#taskMessage").style.color = "#b83c3c";
        noteInput?.focus();
        return;
      }

      if (!confirm("Kirim checklist dan keterangan pekerjaan?")) {
        return;
      }

      taskBusy = true;
      button.disabled = true;
      button.textContent = "Menyimpan...";

      try {
        const { data: result, error: updateError } =
          await supabase.rpc("complete_committee_task", {
            p_committee_id: currentMember.committee_id,
            p_assignment_id: assignmentId,
            p_completion_note: completionNote
          });

        if (updateError) throw updateError;

        if (result?.ok === false) {
          throw new Error(
            result.message || "Tidak dapat menyelesaikan pekerjaan."
          );
        }

        $("#taskMessage").style.color = "";
        $("#taskMessage").textContent =
          result?.message || "Checklist berhasil disimpan.";

        await loadMyTasks();

      } catch (error) {
        console.error(error);

        $("#taskMessage").style.color = "#b83c3c";
        $("#taskMessage").textContent = error.message;

        button.disabled = false;
        button.textContent = "Tandai selesai";

      } finally {
        taskBusy = false;
      }
    });
  });
}
// ================================
// MENCATAT ABSENSI
// ================================

async function recordAttendance(action) {

  if (!currentMember || busy) return;

  busy = true;

  updateButtons();

  setStatus(
    action === "check_in"
      ? "Mencatat absen masuk..."
      : "Mencatat absen keluar..."
  );

  try {
    const { data, error } = await supabase.rpc(
      "record_committee_attendance",
      {
        p_committee_id: currentMember.committee_id,
        p_action: action
      }
    );

    if (error) throw error;

    if (data?.ok === false) {
      throw new Error(
        data.message || "Absensi tidak dapat dicatat."
      );
    }

    await loadTodayAttendance();
    await loadMyTasks();

    updateButtons();

    if (data?.message) {
      setStatus(data.message);
    }

  } catch (error) {

    console.error(error);

    setStatus(
      error.message || "Gagal mencatat absensi.",
      true
    );

  } finally {
    busy = false;
    updateButtons();
  }
}

// ================================
// EVENT LISTENER
// ================================

$("#findButton").addEventListener(
  "click",
  lookupMember
);

$("#committeeId").addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Enter") {
      lookupMember();
    }
  }
);

$("#committeeId").addEventListener(
  "input",
  () => {
    clearMember();
    setStatus("Tekan Cari ID untuk memeriksa identitas panitia.");
  }
);

$("#checkIn").addEventListener(
  "click",
  () => recordAttendance("check_in")
);

$("#checkOut").addEventListener(
  "click",
  () => recordAttendance("check_out")
);

// ================================
// JALANKAN SISTEM
// ================================

updateClock();

setInterval(updateClock, 1000);

clearMember();
