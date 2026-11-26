
import { supabase } from "./supabase.js";

const metricCards = document.querySelectorAll(".metric");
const totalPanitia = metricCards[0]?.querySelector("strong");
const totalTugas = metricCards[1]?.querySelector("strong");

const panitiaNote = metricCards[0]?.querySelector("small");
const tugasNote = metricCards[1]?.querySelector("small");

function showDefaultSummary() {
  if (totalPanitia) totalPanitia.textContent = "—";
  if (totalTugas) totalTugas.textContent = "—";

  if (panitiaNote) {
    panitiaNote.textContent = "Login admin untuk melihat data";
  }

  if (tugasNote) {
    tugasNote.textContent = "Monitoring pekerjaan";
  }
}

async function loadHomeSummary() {
  showDefaultSummary();

  try {
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();

    if (authError) throw authError;

    if (!user) return;

    const { data, error } = await supabase.rpc(
      "get_home_dashboard_summary"
    );

    if (error) throw error;

    const summary = data?.[0];

    if (!summary) {
      throw new Error("Data ringkasan tidak ditemukan.");
    }

    if (totalPanitia) {
      totalPanitia.textContent = summary.total_members;
    }

    if (totalTugas) {
      totalTugas.textContent = summary.active_tasks;
    }

    if (panitiaNote) {
      panitiaNote.textContent = "Panitia aktif terdaftar";
    }

    if (tugasNote) {
      tugasNote.textContent = "Pekerjaan yang masih aktif";
    }

  } catch (error) {
    console.error("Gagal memuat ringkasan:", error);

    if (panitiaNote) {
      panitiaNote.textContent = "Gagal memuat data panitia";
    }

    if (tugasNote) {
      tugasNote.textContent = "Gagal memuat data tugas";
    }
  }
}

// Kedua menu membuka halaman sistem panitia
document.querySelectorAll(".preview-task").forEach((item) => {
  item.style.cursor = "pointer";
  item.setAttribute("role", "link");
  item.setAttribute("tabindex", "0");

  const openPage = () => {
    window.location.href = "absensi.html";
  };

  item.addEventListener("click", openPage);

  item.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPage();
    }
  });
});

loadHomeSummary();

supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
    loadHomeSummary();
  }
});
